"""SQLite gallery, history and albums."""
import json, sqlite3, time
from config import DB_FILE

SCHEMA_VERSION = 3
KINDS = ("gen", "img2img", "inpaint", "face", "hands", "upscale", "imported")   # kind is free text; no migration needed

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
  kind TEXT DEFAULT 'gen',    -- 'gen', 'img2img', 'inpaint', 'face', 'hands', 'upscale' or 'imported'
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
CREATE INDEX IF NOT EXISTS idx_hash ON images(hash);
"""
# Columns added after v1. Old gallery.db files get them via ALTER TABLE (existing rows are kept).
MIGRATIONS = [("parent_id", "INTEGER"), ("kind", "TEXT DEFAULT 'gen'"), ("extra", "TEXT"),
              ("hash", "TEXT")]                        # v3: sha256 of imported files (duplicate check)
# v3: per-album custom order, sort choice and cover image. Same ALTER TABLE approach, other tables.
TABLE_MIGRATIONS = {
    "image_albums": [("position", "REAL")],           # smaller = earlier in the album
    "albums": [("sort", "TEXT DEFAULT 'custom'"),    # custom | newest | oldest | favorites
               ("cover_id", "INTEGER")],             # chosen cover image (None = first image)
}
ALBUM_SORTS = ("custom", "newest", "oldest", "favorites")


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
        for table, cols in TABLE_MIGRATIONS.items():
            have = {r["name"] for r in c.execute(f"PRAGMA table_info({table})")}
            for col, typ in cols:
                if col not in have:
                    c.execute(f"ALTER TABLE {table} ADD COLUMN {col} {typ}")
        c.execute("UPDATE images SET kind='gen' WHERE kind IS NULL")
        c.execute("UPDATE albums SET sort='custom' WHERE sort IS NULL")
        # Albums from before v3 have no order yet: number them newest-added first, which is how they
        # were shown, so nothing looks different until something is dragged.
        for (aid,) in c.execute("SELECT DISTINCT album_id FROM image_albums WHERE position IS NULL").fetchall():
            _renumber(c, aid)
        c.executescript(INDEXES)
        c.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")


def add(file, p, kind="gen", parent_id=None, extra=None, file_hash=None, created=None):
    with conn() as c:
        cur = c.execute(
            """INSERT INTO images (file, created, prompt, negative, model, loras, width, height,
               seed, steps, cfg, sampler, scheduler, parent_id, kind, extra, hash)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (file, created or time.time(), p.get("prompt"), p.get("negative"), p.get("model"),
             json.dumps(p.get("loras", [])), p.get("width"), p.get("height"), p.get("seed"),
             p.get("steps"), p.get("cfg"), p.get("sampler"), p.get("scheduler"), parent_id, kind,
             json.dumps(extra or {}), file_hash))
        return cur.lastrowid


def find_by_hash(file_hash):
    with conn() as c:
        r = c.execute("SELECT id FROM images WHERE hash=? LIMIT 1", (file_hash,)).fetchone()
        return r["id"] if r else None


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
    d.pop("hash", None)
    d.pop("album_pos", None)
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


ALBUM_ORDER = {"custom": "ia.position ASC, ia.added DESC",
               "newest": "images.created DESC",
               "oldest": "images.created ASC",
               "favorites": "images.favorite DESC, ia.position ASC"}


# Same rule as the notes icon (hasNotes in frontend/app.js): a note counts on any image,
# a prompt counts only on imports. Keep the two in step.
_BLANKS = "' ' || char(9, 10, 11, 12, 13, 160)"
HAS_NOTES = (f"(trim(COALESCE(CASE WHEN json_valid(extra) THEN json_extract(extra, '$.notes') END, ''), {_BLANKS}) != '' "
             f"OR (kind = 'imported' AND trim(COALESCE(prompt, ''), {_BLANKS}) != ''))")


def search(q="", model="", lora="", favorites=False, limit=60, offset=0, album=0, kind="", sort="", unsorted=False,
           notes=""):
    """Gallery query. Inside an album the order is the album's sort (or `sort` if given);
    the main gallery is always newest first.
    notes: "yes" = only images with the notes icon, "no" = only images without it, "" = all."""
    if album:
        if sort not in ALBUM_SORTS:
            a = get_album(album)
            sort = (a or {}).get("sort") or "custom"
        sql = ("SELECT images.*, ia.position AS album_pos FROM images "
               "JOIN image_albums ia ON ia.image_id = images.id AND ia.album_id = ? WHERE 1=1")
        args = [album]
    else:
        sql, args = "SELECT * FROM images WHERE 1=1", []
        if unsorted:   # only images that are not in any album
            sql += " AND NOT EXISTS (SELECT 1 FROM image_albums x WHERE x.image_id = images.id)"
    for word in q.split():
        sql += (" AND (prompt LIKE ? OR negative LIKE ? OR "
                "CASE WHEN json_valid(extra) THEN json_extract(extra, '$.notes') END LIKE ?)")
        args += [f"%{word}%", f"%{word}%", f"%{word}%"]
    if model:
        sql += " AND model = ?"; args.append(model)
    if lora:
        sql += " AND loras LIKE ?"; args.append(f"%{lora}%")
    if favorites:
        sql += " AND favorite = 1"
    if kind:
        sql += " AND kind = ?"; args.append(kind)
    if notes in ("yes", "no"):
        sql += f" AND {'' if notes == 'yes' else 'NOT '}{HAS_NOTES}"
    sql += f" ORDER BY {ALBUM_ORDER[sort] if album else 'created DESC'} LIMIT ? OFFSET ?"
    args += [limit, offset]
    with conn() as c:
        return _attach_albums(c, [_row(r) for r in c.execute(sql, args).fetchall()])


def set_favorite(image_id, fav):
    with conn() as c:
        c.execute("UPDATE images SET favorite=? WHERE id=?", (1 if fav else 0, image_id))


def update_text(image_id, prompt=None, negative=None, notes=None):
    """Edit an image's saved prompt, negative prompt and personal note. None = leave as it is.
    Returns False if the image doesn't exist."""
    with conn() as c:
        r = c.execute("SELECT extra FROM images WHERE id=?", (image_id,)).fetchone()
        if not r:
            return False
        if prompt is not None:
            c.execute("UPDATE images SET prompt=? WHERE id=?", (prompt, image_id))
        if negative is not None:
            c.execute("UPDATE images SET negative=? WHERE id=?", (negative, image_id))
        if notes is not None:
            try:
                x = json.loads(r["extra"] or "{}")
            except ValueError:
                x = {}
            if notes.strip():
                x["notes"] = notes
            else:
                x.pop("notes", None)
            c.execute("UPDATE images SET extra=? WHERE id=?", (json.dumps(x), image_id))
        return True


def delete(image_id):
    with conn() as c:
        r = c.execute("SELECT file FROM images WHERE id=?", (image_id,)).fetchone()
        c.execute("DELETE FROM images WHERE id=?", (image_id,))
        c.execute("DELETE FROM image_albums WHERE image_id=?", (image_id,))
        return r["file"] if r else None


# ---------- albums ----------
def list_albums():
    """cover = the chosen cover if it is still in the album, else the album's first image."""
    with conn() as c:
        rows = c.execute("""
            SELECT a.id, a.name, a.created, a.sort, a.cover_id, COUNT(ia.image_id) AS count,
              COALESCE(
                (SELECT i.file FROM image_albums x JOIN images i ON i.id = x.image_id
                  WHERE x.album_id = a.id AND x.image_id = a.cover_id),
                (SELECT i.file FROM image_albums x JOIN images i ON i.id = x.image_id
                  WHERE x.album_id = a.id ORDER BY x.position ASC, x.added DESC LIMIT 1)) AS cover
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
    """New images go to the top of the album (same as before custom order existed),
    in the order given."""
    now = time.time()
    with conn() as c:
        top = c.execute("SELECT MIN(position) FROM image_albums WHERE album_id=?", (album_id,)).fetchone()[0]
        top = top if top is not None else 1.0
        new = [i for i in dict.fromkeys(image_ids)
               if not c.execute("SELECT 1 FROM image_albums WHERE album_id=? AND image_id=?",
                                (album_id, i)).fetchone()]
        before = c.total_changes
        for n, iid in enumerate(new):
            c.execute("""INSERT OR IGNORE INTO image_albums (image_id, album_id, added, position)
                         SELECT id, ?, ?, ? FROM images WHERE id = ?""",
                      (album_id, now, top - len(new) + n, iid))
        return c.total_changes - before


def remove_from_album(album_id, image_id):
    return remove_many_from_album(album_id, [image_id]) > 0


def remove_many_from_album(album_id, image_ids):
    with conn() as c:
        n = 0
        for iid in image_ids:
            n += c.execute("DELETE FROM image_albums WHERE album_id=? AND image_id=?", (album_id, iid)).rowcount
        return n


# ---------- album order (v3) ----------
def _ordered_ids(c, album_id):
    return [r[0] for r in c.execute(
        "SELECT image_id FROM image_albums WHERE album_id=? ORDER BY position ASC, added DESC", (album_id,))]


def _write_order(c, album_id, ids):
    c.executemany("UPDATE image_albums SET position=? WHERE album_id=? AND image_id=?",
                  [(float(n + 1), album_id, iid) for n, iid in enumerate(ids)])


def _renumber(c, album_id):
    """Give every image in the album a clean 1..n position (NULLs = older rows, ordered newest-added first)."""
    ids = [r[0] for r in c.execute(
        "SELECT image_id FROM image_albums WHERE album_id=? "
        "ORDER BY position IS NULL, position ASC, added DESC", (album_id,))]
    _write_order(c, album_id, ids)


def move_in_album(album_id, image_ids, where="before", target_id=None):
    """Move image_ids (kept in the given order) to the top, the bottom, or just before / after target_id.
    Returns the album's new order (list of image ids)."""
    with conn() as c:
        order = _ordered_ids(c, album_id)
        moving = [i for i in dict.fromkeys(image_ids) if i in order]
        if not moving:
            return order
        rest = [i for i in order if i not in moving]
        if where == "top":
            at = 0
        elif where == "bottom" or target_id is None or target_id not in rest:
            at = len(rest)
        else:
            at = rest.index(target_id) + (1 if where == "after" else 0)
        order = rest[:at] + moving + rest[at:]
        _write_order(c, album_id, order)
        return order


def set_album_order(album_id, image_ids):
    """Replace the whole order. Images not listed keep their relative order after the listed ones."""
    with conn() as c:
        cur = _ordered_ids(c, album_id)
        listed = [i for i in dict.fromkeys(image_ids) if i in cur]
        _write_order(c, album_id, listed + [i for i in cur if i not in listed])


def set_album_settings(album_id, sort=None, cover_id=None, clear_cover=False):
    with conn() as c:
        if sort is not None:
            if sort not in ALBUM_SORTS:
                raise ValueError(f"sort must be one of {', '.join(ALBUM_SORTS)}")
            c.execute("UPDATE albums SET sort=? WHERE id=?", (sort, album_id))
        if clear_cover:
            c.execute("UPDATE albums SET cover_id=NULL WHERE id=?", (album_id,))
        elif cover_id is not None:
            if not c.execute("SELECT 1 FROM image_albums WHERE album_id=? AND image_id=?",
                             (album_id, cover_id)).fetchone():
                raise ValueError("That image isn't in this album")
            c.execute("UPDATE albums SET cover_id=? WHERE id=?", (cover_id, album_id))


def transfer(src_album, dst_album, image_ids, move=False):
    """Copy (or move) images to another album. Returns how many were newly added to dst."""
    added = add_to_album(dst_album, image_ids)
    if move and src_album and src_album != dst_album:
        remove_many_from_album(src_album, image_ids)
    return added
