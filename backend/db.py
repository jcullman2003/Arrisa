"""SQLite gallery, history and albums."""
import json, sqlite3, time
from config import DB_FILE

SCHEMA_VERSION = 2
KINDS = ("gen", "img2img", "inpaint", "face", "hands", "upscale")   # kind is free text; no migration needed

SCHEMA = """
CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file TEXT NOT NULL,
  created REAL NOT NULL,
  prompt TEXT, negative TEXT, model TEXT, loras TEXT,
  width INTEGER, height INTEGER, seed INTEGER, steps INTEGER,
  cfg REAL, sampler TEXT, scheduler TEXT,
  favorite INTEGER DEFAULT 0,
  parent_id INTEGER,          -- source image for upscale / img2img / inpaint / face / hands copies
  kind TEXT DEFAULT 'gen',    -- 'gen', 'img2img', 'inpaint', 'face', 'hands' or 'upscale'
  extra TEXT                  -- JSON: denoise, pose, face / hand fix, mask grow ...
);
CREATE TABLE IF NOT EXISTS albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS image_albums (
  image_id INTEGER NOT NULL,
  album_id INTEGER NOT NULL,
  added REAL NOT NULL,
  PRIMARY KEY (image_id, album_id)
);
"""
INDEXES = """
CREATE INDEX IF NOT EXISTS idx_created ON images(created);
CREATE INDEX IF NOT EXISTS idx_kind ON images(kind);
CREATE INDEX IF NOT EXISTS idx_ia_album ON image_albums(album_id);
"""
# Columns added after v1. Old gallery.db files get them via ALTER TABLE (existing rows are kept).
MIGRATIONS = [("parent_id", "INTEGER"), ("kind", "TEXT DEFAULT 'gen'"), ("extra", "TEXT")]


def conn():
    DB_FILE.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB_FILE)
    c.row_factory = sqlite3.Row
    return c


def init():
    with conn() as c:
        c.executescript(SCHEMA)
        have = {r["name"] for r in c.execute("PRAGMA table_info(images)")}
        for col, typ in MIGRATIONS:
            if col not in have:
                c.execute(f"ALTER TABLE images ADD COLUMN {col} {typ}")
        c.execute("UPDATE images SET kind='gen' WHERE kind IS NULL")
        c.executescript(INDEXES)
        c.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")


def add(file, p, kind="gen", parent_id=None, extra=None):
    with conn() as c:
        cur = c.execute(
            """INSERT INTO images (file, created, prompt, negative, model, loras, width, height,
               seed, steps, cfg, sampler, scheduler, parent_id, kind, extra)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (file, time.time(), p.get("prompt"), p.get("negative"), p.get("model"),
             json.dumps(p.get("loras", [])), p.get("width"), p.get("height"), p.get("seed"),
             p.get("steps"), p.get("cfg"), p.get("sampler"), p.get("scheduler"), parent_id, kind,
             json.dumps(extra or {})))
        return cur.lastrowid


def _row(r):
    d = dict(r)
    d["loras"] = json.loads(d["loras"] or "[]")
    d["favorite"] = bool(d["favorite"])
    d["kind"] = d.get("kind") or "gen"
    try:
        d["extra"] = json.loads(d.get("extra") or "{}")
    except ValueError:
        d["extra"] = {}
    d["albums"] = []
    return d


def _attach_albums(c, rows):
    if not rows:
        return rows
    by_id = {r["id"]: r for r in rows}
    marks = ",".join("?" * len(by_id))
    for m in c.execute(f"SELECT image_id, album_id FROM image_albums WHERE image_id IN ({marks})",
                       list(by_id)):
        by_id[m["image_id"]]["albums"].append(m["album_id"])
    return rows


def get(image_id):
    with conn() as c:
        r = c.execute("SELECT * FROM images WHERE id=?", (image_id,)).fetchone()
        return _attach_albums(c, [_row(r)])[0] if r else None


def search(q="", model="", lora="", favorites=False, limit=60, offset=0, album=0, kind=""):
    sql, args = "SELECT * FROM images WHERE 1=1", []
    for word in q.split():
        sql += " AND (prompt LIKE ? OR negative LIKE ?)"
        args += [f"%{word}%", f"%{word}%"]
    if model:
        sql += " AND model = ?"; args.append(model)
    if lora:
        sql += " AND loras LIKE ?"; args.append(f"%{lora}%")
    if favorites:
        sql += " AND favorite = 1"
    if kind:
        sql += " AND kind = ?"; args.append(kind)
    if album:
        sql += " AND id IN (SELECT image_id FROM image_albums WHERE album_id = ?)"; args.append(album)
    sql += " ORDER BY created DESC LIMIT ? OFFSET ?"
    args += [limit, offset]
    with conn() as c:
        return _attach_albums(c, [_row(r) for r in c.execute(sql, args).fetchall()])


def set_favorite(image_id, fav):
    with conn() as c:
        c.execute("UPDATE images SET favorite=? WHERE id=?", (1 if fav else 0, image_id))


def delete(image_id):
    with conn() as c:
        r = c.execute("SELECT file FROM images WHERE id=?", (image_id,)).fetchone()
        c.execute("DELETE FROM images WHERE id=?", (image_id,))
        c.execute("DELETE FROM image_albums WHERE image_id=?", (image_id,))
        return r["file"] if r else None


# ---------- albums ----------
def list_albums():
    with conn() as c:
        rows = c.execute("""
            SELECT a.id, a.name, a.created, COUNT(ia.image_id) AS count,
              (SELECT i.file FROM image_albums x JOIN images i ON i.id = x.image_id
                WHERE x.album_id = a.id ORDER BY x.added DESC LIMIT 1) AS cover
            FROM albums a LEFT JOIN image_albums ia ON ia.album_id = a.id
            GROUP BY a.id ORDER BY a.name COLLATE NOCASE""").fetchall()
        return [dict(r) for r in rows]


def get_album(album_id):
    with conn() as c:
        r = c.execute("SELECT * FROM albums WHERE id=?", (album_id,)).fetchone()
        return dict(r) if r else None


def create_album(name):
    """Returns the new id. Raises ValueError if the name is taken."""
    try:
        with conn() as c:
            return c.execute("INSERT INTO albums (name, created) VALUES (?, ?)",
                             (name, time.time())).lastrowid
    except sqlite3.IntegrityError:
        raise ValueError(f"An album called '{name}' already exists")


def rename_album(album_id, name):
    try:
        with conn() as c:
            return c.execute("UPDATE albums SET name=? WHERE id=?", (name, album_id)).rowcount > 0
    except sqlite3.IntegrityError:
        raise ValueError(f"An album called '{name}' already exists")


def delete_album(album_id):
    """Deletes the album only; its images stay in the gallery."""
    with conn() as c:
        c.execute("DELETE FROM image_albums WHERE album_id=?", (album_id,))
        return c.execute("DELETE FROM albums WHERE id=?", (album_id,)).rowcount > 0


def add_to_album(album_id, image_ids):
    now = time.time()
    with conn() as c:
        before = c.total_changes
        for iid in image_ids:
            c.execute("""INSERT OR IGNORE INTO image_albums (image_id, album_id, added)
                         SELECT id, ?, ? FROM images WHERE id = ?""", (album_id, now, iid))
        return c.total_changes - before


def remove_from_album(album_id, image_id):
    with conn() as c:
        return c.execute("DELETE FROM image_albums WHERE album_id=? AND image_id=?",
                         (album_id, image_id)).rowcount > 0
