"""Arrisa backend: run with  python server.py"""
import base64, hashlib, json, queue, random, re, struct, threading, time, uuid, zlib
from pathlib import Path
from typing import List, Optional

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import comfy_client as comfy
import db
import families
import translator
from config import (ANIMA_FAMILIES, DEFAULTS, FAMILIES, FRONTEND, HOST, I2P, MAX_BATCH, MAX_UPLOAD_MB,
                    MODEL_FAMILIES, OUTPUTS, PORT, PRESETS_FILE, TEMPLATES_FILE, TRANSLATOR)

app = FastAPI(title="Arrisa")
jobs = {}                 # job_id -> status dict
work_q = queue.Queue()    # one GPU, one job at a time
file_lock = threading.Lock()   # presets.json / templates.json writes

PREFIX = {"gen": "gen", "img2img": "i2i", "inpaint": "inp", "face": "face", "hands": "hand", "upscale": "up",
          "imported": "imp"}
EXTRA_KEYS = ("denoise", "megapixels", "grow", "inpaint_mode", "face", "face_denoise", "hands", "hand_denoise",
              "controlnet", "source", "regions", "family", "loader", "text_encoder", "vae", "presets", "typed")
FAMILY_KEYS = ("family", "loader", "text_encoder", "vae")
COPY_KEYS = FAMILY_KEYS + ("presets", "typed")   # what an upscale or face / hand fix copy keeps from its original


class Lora(BaseModel):
    name: str
    strength: float = 0.8


class ControlNet(BaseModel):
    image_b64: str                      # pose reference (photo, render or skeleton), data URL ok
    model: str                          # file in models/controlnet
    strength: float = Field(DEFAULTS["pose_strength"], ge=0.0, le=2.0)
    start: float = Field(0.0, ge=0.0, le=1.0)
    end: float = Field(DEFAULTS["pose_end"], ge=0.0, le=1.0)
    preprocess: bool = True             # False = image already is an OpenPose skeleton


class Region(BaseModel):
    prompt: str = ""                    # this area's prompt (one character: name, look, own pose)
    strength: float = Field(DEFAULTS["region_strength"], ge=0.0, le=3.0)
    negative: str = ""                  # appended to the main negative (negatives can't be per-area)


class Regions(BaseModel):
    layout: str = "left_right"          # left_right | left_middle_right | top_bottom
    overlap: float = Field(DEFAULTS["region_overlap"], ge=0.0, le=0.4)
    regions: List[Region] = []


class Presets(BaseModel):
    """Names of the sidebar presets that were on. Shown in the details; their wording is already in the prompt."""
    characters: List[str] = []
    poses: List[str] = []
    styles: List[str] = []


class Typed(BaseModel):
    """What was in the prompt boxes, without preset wording. Kept for the details panel; not used for the image."""
    prompt: str = ""
    negative: str = ""


class GenRequest(BaseModel):
    prompt: str
    negative: Optional[str] = None
    model: str
    family: Optional[str] = None        # a key of config.FAMILIES; None/"auto" = model_families.json, then file name
    loader: str = "checkpoint"          # checkpoint (models/checkpoints) | unet (models/diffusion_models, split files)
    text_encoder: Optional[str] = None  # split files only (models/text_encoders); default config.LUMINA2 / ANIMA
    vae: Optional[str] = None           # split files only (models/vae)
    loras: List[Lora] = []
    width: int = DEFAULTS["width"]
    height: int = DEFAULTS["height"]
    seed: int = -1                      # -1 = random
    steps: int = DEFAULTS["steps"]
    cfg: float = DEFAULTS["cfg"]
    sampler: str = DEFAULTS["sampler"]
    scheduler: str = DEFAULTS["scheduler"]
    batch: int = Field(1, ge=1, le=MAX_BATCH)
    quality_prefix: bool = True
    controlnet: Optional[ControlNet] = None
    face: bool = False                  # run Face Detailer on every result
    face_denoise: float = Field(DEFAULTS["face_denoise"], ge=0.05, le=1.0)
    hands: bool = False                 # run the hand detailer after the face pass
    hand_denoise: float = Field(DEFAULTS["hand_denoise"], ge=0.05, le=1.0)
    regions: Optional[Regions] = None   # regional prompting; the main prompt becomes the shared scene
    presets: Optional[Presets] = None   # kept in extra.presets for the details panel only
    typed: Optional[Typed] = None       # kept in extra.typed, same reason


class Img2ImgRequest(GenRequest):
    source_id: Optional[int] = None     # gallery image ...
    image_b64: Optional[str] = None     # ... or an uploaded one
    denoise: float = Field(DEFAULTS["img2img_denoise"], ge=0.0, le=1.0)
    megapixels: float = Field(DEFAULTS["img2img_megapixels"], ge=0.25, le=4.0)


class InpaintRequest(Img2ImgRequest):
    mask_b64: str                       # white = repaint, black = keep; same size as the image
    denoise: float = Field(DEFAULTS["inpaint_denoise"], ge=0.0, le=1.0)
    grow: int = Field(DEFAULTS["inpaint_grow"], ge=0, le=64)
    inpaint_mode: str = "blend"         # blend (SetLatentNoiseMask) | fill (VAEEncodeForInpaint)


class UpscaleRequest(BaseModel):
    upscaler: str = DEFAULTS["upscaler"]
    denoise: float = DEFAULTS["upscale_denoise"]


class FaceRequest(BaseModel):
    denoise: float = Field(DEFAULTS["face_denoise"], ge=0.05, le=1.0)


class HandRequest(BaseModel):
    denoise: float = Field(DEFAULTS["hand_denoise"], ge=0.05, le=1.0)


class I2PRequest(BaseModel):
    mode: str = "both"            # tags | caption | both
    image_b64: Optional[str] = None  # data URL or raw base64 (for uploaded images)


class FamilyIn(BaseModel):
    name: str = Field(..., min_length=1)
    family: Optional[str] = None        # None or "auto" = back to auto-detect
    loader: str = "checkpoint"          # checkpoint | unet (only changes what auto-detect falls back to)


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    target: str = "tags"                # tags | regions
    model: Optional[str] = None         # Ollama model; default config.TRANSLATOR["model"]
    layout: Optional[str] = None        # regions only: left_right | left_middle_right | top_bottom


class Template(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    text: str = Field(..., min_length=1)   # e.g. "{character} in {setting}, {mood=soft} lighting"
    negative: str = ""
    category: str = ""
    layout: str = ""                       # optional Regions layout: left_right | left_middle_right | top_bottom
    regions: List[str] = []                # optional per-region texts ({placeholders} allowed)
    note: str = ""


class AlbumIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)


class AlbumImages(BaseModel):
    image_ids: List[int]


class AlbumMove(BaseModel):
    image_ids: List[int]
    where: str = "before"                  # before | after | top | bottom
    target_id: Optional[int] = None        # the image to drop before / after


class AlbumOrder(BaseModel):
    image_ids: List[int]                   # the full new order (missing ones keep their order at the end)


class AlbumSettings(BaseModel):
    sort: Optional[str] = None             # custom | newest | oldest | favorites
    cover_id: Optional[int] = None         # image to use as the album cover
    clear_cover: bool = False              # back to "first image"


class AlbumTransfer(BaseModel):
    image_ids: List[int]
    to_album: int
    move: bool = False                     # False = copy (stays in this album too)


class ImportIn(BaseModel):
    image_b64: str                         # data URL or raw base64
    name: str = ""                         # original file name (shown in the details)
    modified: Optional[float] = None       # file's last-modified time in seconds; kept in extra.file_date
    album_id: Optional[int] = None         # also add it to this album


def _clean_tags(t):
    drop = {x.strip() for x in I2P["strip_tags"].split(",")}
    return ", ".join(x.strip() for x in t.split(",") if x.strip() and x.strip() not in drop)


def _decode(b64, what="image"):
    data = (b64 or "").split(",", 1)[-1]
    try:
        raw = base64.b64decode(data, validate=False)
    except Exception:
        raise HTTPException(400, f"Bad {what} data")
    if not raw:
        raise HTTPException(400, f"No {what}")
    if len(raw) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"{what.capitalize()} too large ({MAX_UPLOAD_MB} MB max)")
    return raw


def _png_size(png):
    if png[:8] == b"\x89PNG\r\n\x1a\n" and len(png) >= 24:
        return struct.unpack(">II", png[16:24])
    return None, None


def _interrogate(uploaded, mode):
    if mode not in ("tags", "caption", "both"):
        raise HTTPException(400, "mode must be tags, caption or both")
    if not comfy.is_up():
        raise HTTPException(503, "ComfyUI is not running")
    try:
        out = comfy.run_text(comfy.build_img2prompt(uploaded, mode, I2P))
    except Exception as e:
        raise HTTPException(502, str(e))
    tags = _clean_tags(out.get("3", ""))
    caption = out.get("6", "").strip()
    prompt = ", ".join(x for x in (caption.rstrip("."), tags) if x)
    return {"tags": tags, "caption": caption, "prompt": prompt}


# ---------- import (v3) ----------
IMPORT_EXT = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpg", b"GIF8": "gif", b"RIFF": "webp"}


def _sniff(raw):
    for magic, ext in IMPORT_EXT.items():
        if raw.startswith(magic):
            if ext == "webp" and raw[8:12] != b"WEBP":
                return None
            return ext
    return None


def _img_size(raw, ext):
    try:
        if ext == "png":
            return _png_size(raw)
        if ext == "gif":
            return struct.unpack("<HH", raw[6:10])
        if ext == "webp":
            ch = raw[12:16]
            if ch == b"VP8 ":
                w, h = struct.unpack("<HH", raw[26:30]); return w & 0x3FFF, h & 0x3FFF
            if ch == b"VP8L":
                b = raw[21:25]
                return 1 + (((b[1] & 0x3F) << 8) | b[0]), 1 + (((b[3] & 0xF) << 10) | (b[2] << 2) | ((b[1] & 0xC0) >> 6))
            if ch == b"VP8X":
                return 1 + int.from_bytes(raw[24:27], "little"), 1 + int.from_bytes(raw[27:30], "little")
        if ext == "jpg":
            i = 2
            while i + 9 < len(raw):
                if raw[i] != 0xFF:
                    i += 1; continue
                m = raw[i + 1]
                if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
                    i += 2; continue
                ln = struct.unpack(">H", raw[i + 2:i + 4])[0]
                if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    h, w = struct.unpack(">HH", raw[i + 5:i + 9]); return w, h
                i += 2 + ln
    except Exception:
        pass
    return None, None


def _png_text(raw):
    """All tEXt / zTXt / iTXt chunks of a PNG as {keyword: text}."""
    out, i = {}, 8
    while i + 8 <= len(raw):
        ln = struct.unpack(">I", raw[i:i + 4])[0]
        typ, data = raw[i + 4:i + 8], raw[i + 8:i + 8 + ln]
        i += 12 + ln
        try:
            if typ == b"tEXt":
                k, v = data.split(b"\0", 1); out[k.decode("latin-1")] = v.decode("latin-1")
            elif typ == b"zTXt":
                k, v = data.split(b"\0", 1); out[k.decode("latin-1")] = zlib.decompress(v[1:]).decode("latin-1")
            elif typ == b"iTXt":
                k, rest = data.split(b"\0", 1)
                comp, rest = rest[0], rest[2:]
                _lang, rest = rest.split(b"\0", 1); _tk, text = rest.split(b"\0", 1)
                out[k.decode("latin-1")] = (zlib.decompress(text) if comp else text).decode("utf-8", "replace")
        except Exception:
            continue
        if typ == b"IEND":
            break
    return out


def _parse_a1111(text):
    """'prompt\nNegative prompt: ...\nSteps: 28, Sampler: Euler a, CFG scale: 5, Seed: 1, Size: 832x1216, Model: x'"""
    p = {}
    lines = text.strip().split("\n")
    settings = lines.pop() if lines and re.match(r"^\s*Steps:", lines[-1]) else ""
    body = "\n".join(lines)
    if "Negative prompt:" in body:
        pos, neg = body.split("Negative prompt:", 1); p["prompt"], p["negative"] = pos.strip(), neg.strip()
    else:
        p["prompt"] = body.strip()
    kv = dict(m.groups() for m in re.finditer(r"([A-Za-z][A-Za-z0-9 ]*?):\s*(\"[^\"]*\"|[^,]+)", settings))
    num = lambda k, f: (lambda v: f(v) if v is not None else None)(kv.get(k, "").strip() or None)
    try:
        p["steps"] = num("Steps", int); p["cfg"] = num("CFG scale", float); p["seed"] = num("Seed", int)
    except ValueError:
        pass
    if kv.get("Sampler"): p["sampler"] = kv["Sampler"].strip()
    if kv.get("Schedule type"): p["scheduler"] = kv["Schedule type"].strip()
    if kv.get("Model"): p["model"] = kv["Model"].strip()
    return {k: v for k, v in p.items() if v not in (None, "")}


def _parse_comfy(text):
    """Best effort for a ComfyUI 'prompt' graph: positive / negative text and the first sampler's settings."""
    try:
        g = json.loads(text)
    except ValueError:
        return {}
    p = {}
    for node in g.values():
        if not isinstance(node, dict):
            continue
        ins, ct = node.get("inputs", {}), node.get("class_type", "")
        if "KSampler" in ct and "seed" not in p:
            for k_in, k_out in (("seed", "seed"), ("noise_seed", "seed"), ("steps", "steps"), ("cfg", "cfg"),
                                ("sampler_name", "sampler"), ("scheduler", "scheduler")):
                if isinstance(ins.get(k_in), (int, float, str)):
                    p.setdefault(k_out, ins[k_in])
            for k_in, k_out in (("positive", "prompt"), ("negative", "negative")):
                ref = ins.get(k_in)
                if isinstance(ref, list) and ref:
                    t = g.get(str(ref[0]), {}).get("inputs", {}).get("text")
                    if isinstance(t, str):
                        p.setdefault(k_out, t)
        if "CheckpointLoader" in ct and isinstance(ins.get("ckpt_name"), str):
            p.setdefault("model", ins["ckpt_name"])
    return p


def _read_meta(raw, ext):
    if ext != "png":
        return {}
    t = _png_text(raw)
    if t.get("parameters"):
        return _parse_a1111(t["parameters"])
    if t.get("prompt"):
        return _parse_comfy(t["prompt"])
    return {}


def import_image(raw, name="", modified=None):
    """Copy one picture into the gallery. Returns (image_id, duplicate?)."""
    ext = _sniff(raw)
    if not ext:
        raise HTTPException(415, f"{name or 'File'}: not a PNG, JPG, WebP or GIF")
    digest = hashlib.sha256(raw).hexdigest()
    dup = db.find_by_hash(digest)
    if dup:
        return dup, True
    w, h = _img_size(raw, ext)
    meta = _read_meta(raw, ext)
    OUTPUTS.mkdir(parents=True, exist_ok=True)
    fname = f"imp_{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}.{ext}"
    (OUTPUTS / fname).write_bytes(raw)
    params = dict(meta, width=w, height=h)
    extra = {"source": "import", "original_name": name[:200]} if name else {"source": "import"}
    if meta:
        extra["metadata"] = True
    if modified and 0 < modified < time.time() + 86400:
        extra["file_date"] = modified      # for reference only; the image date is the import time, so imports land on top
    return db.add(fname, params, kind="imported", extra=extra, file_hash=digest), False


# ---------- worker ----------
def _save(png, prefix):
    OUTPUTS.mkdir(parents=True, exist_ok=True)
    name = f"{prefix}_{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}.png"
    (OUTPUTS / name).write_bytes(png)
    return name


def _store(png, params, kind, parent_id=None):
    w, h = _png_size(png)
    params = dict(params, width=w or params.get("width"), height=h or params.get("height"))
    extra = {k: params[k] for k in EXTRA_KEYS if params.get(k) not in (None, False, "")}
    return db.add(_save(png, PREFIX[kind]), params, kind=kind, parent_id=parent_id, extra=extra)


def _upload_all(files):
    """files: {'image'|'mask'|'pose': Path (gallery file) or bytes (upload)} -> ComfyUI input names"""
    return {k: comfy.upload_image(v) if isinstance(v, Path) else comfy.upload_bytes(v)
            for k, v in files.items()}


def _do_generate(job, mode, p, batch, files, parent_id=None):
    names = _upload_all(files)
    base_seed = p["seed"] if p["seed"] >= 0 else random.randint(0, 2**32 - 1)
    for i in range(batch):
        job["progress"] = f"{i + 1}/{batch}"
        params = dict(p, seed=(base_seed + i) % (2**32))
        if mode == "img2img":
            graph = comfy.build_img2img(params, names["image"], names.get("pose"))
        elif mode == "inpaint":
            graph = comfy.build_inpaint(params, names["image"], names["mask"], names.get("pose"))
        else:
            graph = comfy.build_txt2img(params, names.get("pose"))
        for png in comfy.run(graph):
            job["image_ids"].append(_store(png, params, mode, parent_id))


def _do_upscale(job, src, req):
    uploaded = comfy.upload_image(OUTPUTS / src["file"])
    p = _fix_params(src, upscaler=req["upscaler"], denoise=req["denoise"])
    for png in comfy.run(comfy.build_upscale(p, uploaded)):
        params = dict(src, width=(src["width"] or 0) * 2, height=(src["height"] or 0) * 2,
                      **{k: p[k] for k in COPY_KEYS if p.get(k)})
        job["image_ids"].append(_store(png, params, "upscale", src["id"]))


def _fix_params(src, **kw):
    """Gallery row -> params for a one-image pass (face / hands / upscale)."""
    p = dict(src, **kw)
    x = src.get("extra") or {}
    for k in COPY_KEYS:        # the copy was made from the same prompt and presets
        if x.get(k):
            p[k] = x[k]
    p["loader"] = p.get("loader") or "checkpoint"
    p["family"] = p.get("family") if p.get("family") in FAMILIES else families.resolve(p.get("model") or "", None, p["loader"])
    for k in ("steps", "cfg", "seed"):          # very old rows may lack these
        p[k] = p.get(k) if p.get(k) is not None else (DEFAULTS.get(k) or 0)
    p["sampler"] = p.get("sampler") or DEFAULTS["sampler"]
    p["scheduler"] = p.get("scheduler") or DEFAULTS["scheduler"]
    p["negative"] = p.get("negative") or DEFAULTS["negative"]
    return p


def _do_face(job, src, req):
    uploaded = comfy.upload_image(OUTPUTS / src["file"])
    p = _fix_params(src, face=True, face_denoise=req["denoise"])
    for png in comfy.run(comfy.build_face(p, uploaded)):
        job["image_ids"].append(_store(png, p, "face", src["id"]))


def _do_hands(job, src, req):
    uploaded = comfy.upload_image(OUTPUTS / src["file"])
    p = _fix_params(src, hands=True, hand_denoise=req["denoise"])
    for png in comfy.run(comfy.build_hand_detail(p, uploaded)):
        job["image_ids"].append(_store(png, p, "hands", src["id"]))


def worker():
    while True:
        job_id, fn, args = work_q.get()
        job = jobs[job_id]
        job["state"] = "running"
        try:
            fn(job, *args)
            job["state"] = "done"
        except Exception as e:  # report to UI instead of crashing the worker
            job["state"], job["error"] = "error", str(e)
        finally:
            work_q.task_done()


def _new_job(kind, fn, args, total):
    job_id = uuid.uuid4().hex
    jobs[job_id] = {"id": job_id, "kind": kind, "state": "queued", "progress": f"0/{total}",
                    "image_ids": [], "error": None}
    work_q.put((job_id, fn, args))
    return jobs[job_id]


def _prep(req):
    """Common prompt/LoRA/extras handling for generate, img2img and inpaint."""
    p = req.model_dump()
    batch = p.pop("batch")
    p["loader"] = "unet" if p.get("loader") == "unet" else "checkpoint"
    fam = p["family"] = families.resolve(p["model"], p.pop("family", None), p["loader"])
    F = FAMILIES[fam]
    sup = F["supports"]
    if p["loader"] == "unet":
        if fam != "lumina2" and fam not in ANIMA_FAMILIES:
            raise HTTPException(400, "Only Lumina 2 and Anima models load from models/diffusion_models. "
                                     "SDXL models must be full checkpoints in models/checkpoints.")
        split = comfy.split_files(fam)
        p["text_encoder"] = p.get("text_encoder") or split["text_encoder"]
        p["vae"] = p.get("vae") or split["vae"]
    elif fam in ANIMA_FAMILIES:
        raise HTTPException(400, "Anima models go in models/diffusion_models. This one is in models/checkpoints; "
                                 "if it isn't an Anima model, set the Family dropdown back to Auto.")
    else:
        p.pop("text_encoder", None); p.pop("vae", None)
    qp = p.pop("quality_prefix") and sup["quality_prefix"]   # not for Lumina 2: plain sentences only
    prefix = F.get("quality_prefix", DEFAULTS["quality_prefix"]) if qp else ""
    p["prompt"] = prefix + p["prompt"]
    p["negative"] = p["negative"] if p["negative"] is not None else F.get("negative", DEFAULTS["negative"])
    for key, what in (("regions", "Regions"), ("controlnet", "Pose (ControlNet)")):
        if p.get(key) and not sup["pose" if key == "controlnet" else key]:
            raise HTTPException(400, f"{what} isn't available for {F['label']} models")
    for key, what in (("face", "Face detailer"), ("hands", "Hand detailer")):
        if p.get(key) and not sup[key]:
            raise HTTPException(400, f"{what} isn't available for {F['label']} models")
    regions = _check_regions(p.pop("regions", None))
    if regions:
        p["regions"] = regions
        p["region_prefix"] = prefix
        p["negative"] = _join_tags(p["negative"], *(r["negative"] for r in regions["regions"]))
    p["loras"] = [l for l in p["loras"] if l["name"]]
    p["presets"] = {k: v for k, v in (p.get("presets") or {}).items() if v} or None
    files = {}
    cn = p.pop("controlnet", None)
    if cn:
        if not cn.get("model"):
            raise HTTPException(400, "Pick a ControlNet model (models/controlnet)")
        files["pose"] = _decode(cn.pop("image_b64"), "pose image")
        p["controlnet"] = cn
    if not p.get("face"):
        p.pop("face_denoise", None)
    if not p.get("hands"):
        p.pop("hand_denoise", None)
    return p, batch, files


def _need(p, feature, what):
    F = FAMILIES[p["family"]]
    if not F["supports"].get(feature, True):
        raise HTTPException(400, f"{what} isn't available for {F['label']} models")


def _join_tags(*parts):
    """Join comma lists, skipping empties and repeats (case-insensitive)."""
    seen, out = set(), []
    for part in parts:
        for t in (part or "").split(","):
            t = t.strip()
            if t and t.lower() not in seen:
                seen.add(t.lower())
                out.append(t)
    return ", ".join(out)


def _check_regions(r):
    """Validate a Regions dict. Returns None when it's empty (all prompts blank)."""
    if not r:
        return None
    if r["layout"] not in comfy.REGION_LAYOUTS:
        raise HTTPException(400, "Regions layout must be left_right, left_middle_right or top_bottom")
    n = len(comfy.REGION_LAYOUTS[r["layout"]][1])
    regs = [dict(x, prompt=x["prompt"].strip(), negative=x["negative"].strip()) for x in r["regions"][:n]]
    regs += [{"prompt": "", "strength": DEFAULTS["region_strength"], "negative": ""}] * (n - len(regs))
    if not any(x["prompt"] for x in regs):
        return None
    return {"layout": r["layout"], "overlap": round(float(r["overlap"]), 3), "regions": regs}


def _source(p, files):
    """Resolve the img2img/inpaint start image. Returns parent_id (None for uploads)."""
    sid, b64 = p.pop("source_id", None), p.pop("image_b64", None)
    if sid:
        src = db.get(sid)
        if not src or not (OUTPUTS / src["file"]).exists():
            raise HTTPException(404, "Source image not found")
        files["image"] = OUTPUTS / src["file"]
        p["source"] = sid
        return sid
    if b64:
        files["image"] = _decode(b64, "source image")
        p["source"] = "upload"
        return None
    raise HTTPException(400, "No source image (pick one from the gallery or upload one)")


# ---------- API ----------
@app.get("/api/status")
def status():
    return {"comfy": comfy.is_up(), "ollama": translator.is_up(), "translator_model": TRANSLATOR["model"],
            "queue": work_q.qsize(), "defaults": dict(DEFAULTS, families=FAMILIES, max_upload_mb=MAX_UPLOAD_MB)}


@app.get("/api/models")
def models():
    if not comfy.is_up():
        raise HTTPException(503, "ComfyUI is not running")
    return comfy.list_options()


@app.get("/api/model_families")
def model_families():
    return {"families": FAMILIES, "rules": MODEL_FAMILIES, "overrides": families.overrides()}


@app.put("/api/model_families")
def model_family_set(body: FamilyIn):
    fam = None if body.family in (None, "", "auto") else body.family
    if fam is not None and fam not in FAMILIES:
        raise HTTPException(400, f"family must be auto or one of: {', '.join(FAMILIES)}")
    families.set_override(body.name, fam)
    return families.info(body.name, "unet" if body.loader == "unet" else "checkpoint")


@app.post("/api/generate")
def generate(req: GenRequest):
    p, batch, files = _prep(req)
    return _new_job("gen", _do_generate, ("gen", p, batch, files), batch)


@app.post("/api/img2img")
def img2img(req: Img2ImgRequest):
    p, batch, files = _prep(req)
    _need(p, "img2img", "Image → Image")
    parent = _source(p, files)
    return _new_job("img2img", _do_generate, ("img2img", p, batch, files, parent), batch)


@app.post("/api/inpaint")
def inpaint(req: InpaintRequest):
    if req.inpaint_mode not in ("blend", "fill"):
        raise HTTPException(400, "inpaint_mode must be blend or fill")
    if req.regions:
        raise HTTPException(400, "Regions work with Text → Image and Image → Image, not Inpaint")
    p, batch, files = _prep(req)
    _need(p, "inpaint", "Inpaint")
    p.pop("megapixels", None)               # inpaint keeps the source size so the mask lines up
    if p["inpaint_mode"] == "fill":
        p["denoise"] = 1.0                  # VAEEncodeForInpaint needs a full denoise
    files["mask"] = _decode(p.pop("mask_b64"), "mask")
    parent = _source(p, files)
    return _new_job("inpaint", _do_generate, ("inpaint", p, batch, files, parent), batch)


@app.post("/api/gallery/{image_id}/upscale")
def upscale(image_id: int, req: UpscaleRequest):
    src = db.get(image_id)
    if not src:
        raise HTTPException(404, "Image not found")
    return _new_job("upscale", _do_upscale, (src, req.model_dump()), 1)


@app.post("/api/gallery/{image_id}/face")
def face_fix(image_id: int, req: FaceRequest):
    src = db.get(image_id)
    if not src:
        raise HTTPException(404, "Image not found")
    return _new_job("face", _do_face, (src, req.model_dump()), 1)


@app.post("/api/gallery/{image_id}/hands")
def hand_fix(image_id: int, req: HandRequest):
    src = db.get(image_id)
    if not src:
        raise HTTPException(404, "Image not found")
    return _new_job("hands", _do_hands, (src, req.model_dump()), 1)


@app.post("/api/img2prompt")
def img2prompt(req: I2PRequest):
    if not req.image_b64:
        raise HTTPException(400, "No image")
    return _interrogate(comfy.upload_bytes(_decode(req.image_b64)), req.mode)


@app.post("/api/gallery/{image_id}/img2prompt")
def gallery_img2prompt(image_id: int, req: I2PRequest):
    src = db.get(image_id)
    if not src:
        raise HTTPException(404, "Image not found")
    return _interrogate(comfy.upload_image(OUTPUTS / src["file"]), req.mode)


# ---------- prompt translator (Ollama) ----------
@app.get("/api/translator")
def translator_info():
    up = translator.is_up()
    return {"available": up, "models": translator.list_models() if up else [], "default": TRANSLATOR["model"]}


@app.post("/api/translate")
def translate(req: TranslateRequest):
    if req.target not in ("tags", "regions"):
        raise HTTPException(400, "target must be tags or regions")
    try:
        return translator.translate(req.text, req.target, req.model, req.layout)
    except translator.TranslatorError as e:
        raise HTTPException(e.status, str(e))


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Unknown job")
    return jobs[job_id]


@app.get("/api/gallery")
def gallery(q: str = "", model: str = "", lora: str = "", favorites: bool = False,
            limit: int = 60, offset: int = 0, album: int = 0, kind: str = "", sort: str = "",
            unsorted: bool = False, notes: str = ""):
    return db.search(q, model, lora, favorites, min(limit, 200), offset, album, kind, sort, unsorted, notes)


@app.post("/api/import")
def import_one(req: ImportIn):
    """One picture per call (the page sends a folder file by file and shows progress)."""
    if req.album_id and not db.get_album(req.album_id):
        raise HTTPException(404, "Album not found")
    image_id, dup = import_image(_decode(req.image_b64), req.name, req.modified)
    if req.album_id:
        db.add_to_album(req.album_id, [image_id])
    return {"id": image_id, "duplicate": dup}


@app.get("/api/gallery/{image_id}")
def gallery_item(image_id: int):
    item = db.get(image_id)
    if not item:
        raise HTTPException(404, "Image not found")
    return item


class EditText(BaseModel):
    prompt: Optional[str] = Field(None, max_length=20000)
    negative: Optional[str] = Field(None, max_length=20000)
    notes: Optional[str] = Field(None, max_length=5000)


@app.post("/api/gallery/{image_id}/edit")
def edit_text(image_id: int, req: EditText):
    """Edit the saved prompt, negative prompt and note of an image (works on any image, e.g. imports)."""
    if not db.update_text(image_id, req.prompt, req.negative, req.notes):
        raise HTTPException(404, "Image not found")
    return db.get(image_id)


@app.post("/api/gallery/{image_id}/favorite")
def favorite(image_id: int, fav: bool = True):
    db.set_favorite(image_id, fav)
    return {"ok": True}


@app.delete("/api/gallery/{image_id}")
def delete(image_id: int):
    f = db.delete(image_id)
    if f and (OUTPUTS / f).exists():
        (OUTPUTS / f).unlink()
    return {"ok": True}


@app.get("/images/{name}")
def image_file(name: str):
    path = (OUTPUTS / name).resolve()
    if path.parent != OUTPUTS.resolve() or not path.exists():
        raise HTTPException(404)
    return FileResponse(path)


# ---------- albums ----------
@app.get("/api/albums")
def albums():
    return db.list_albums()


@app.post("/api/albums")
def album_create(a: AlbumIn):
    name = a.name.strip()
    if not name:
        raise HTTPException(400, "Album name can't be empty")
    try:
        return db.get_album(db.create_album(name))
    except ValueError as e:
        raise HTTPException(409, str(e))


@app.put("/api/albums/{album_id}")
def album_rename(album_id: int, a: AlbumIn):
    name = a.name.strip()
    if not name:
        raise HTTPException(400, "Album name can't be empty")
    try:
        if not db.rename_album(album_id, name):
            raise HTTPException(404, "Album not found")
    except ValueError as e:
        raise HTTPException(409, str(e))
    return db.get_album(album_id)


@app.delete("/api/albums/{album_id}")
def album_delete(album_id: int):
    if not db.delete_album(album_id):
        raise HTTPException(404, "Album not found")
    return {"ok": True}


@app.post("/api/albums/{album_id}/images")
def album_add(album_id: int, body: AlbumImages):
    if not db.get_album(album_id):
        raise HTTPException(404, "Album not found")
    return {"ok": True, "added": db.add_to_album(album_id, body.image_ids)}


@app.delete("/api/albums/{album_id}/images/{image_id}")
def album_remove(album_id: int, image_id: int):
    db.remove_from_album(album_id, image_id)
    return {"ok": True}


def _album_or_404(album_id):
    a = db.get_album(album_id)
    if not a:
        raise HTTPException(404, "Album not found")
    return a


@app.post("/api/albums/{album_id}/remove")
def album_remove_many(album_id: int, body: AlbumImages):
    _album_or_404(album_id)
    return {"ok": True, "removed": db.remove_many_from_album(album_id, body.image_ids)}


@app.post("/api/albums/{album_id}/move")
def album_move(album_id: int, body: AlbumMove):
    """Drag-and-drop and Move to top / bottom inside one album."""
    _album_or_404(album_id)
    if body.where not in ("before", "after", "top", "bottom"):
        raise HTTPException(400, "where must be before, after, top or bottom")
    return {"ok": True, "order": db.move_in_album(album_id, body.image_ids, body.where, body.target_id)}


@app.put("/api/albums/{album_id}/order")
def album_order(album_id: int, body: AlbumOrder):
    _album_or_404(album_id)
    db.set_album_order(album_id, body.image_ids)
    return {"ok": True}


@app.patch("/api/albums/{album_id}")
def album_settings(album_id: int, body: AlbumSettings):
    """Sort choice and cover image."""
    _album_or_404(album_id)
    try:
        db.set_album_settings(album_id, body.sort, body.cover_id, body.clear_cover)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return db.get_album(album_id)


@app.post("/api/albums/{album_id}/transfer")
def album_transfer(album_id: int, body: AlbumTransfer):
    """Copy or move selected images to another album."""
    _album_or_404(album_id); _album_or_404(body.to_album)
    return {"ok": True, "added": db.transfer(album_id, body.to_album, body.image_ids, body.move)}


# ---------- presets ----------
@app.get("/api/presets")
def get_presets():
    if PRESETS_FILE.exists():
        return json.loads(PRESETS_FILE.read_text(encoding="utf-8"))
    return {"styles": [], "characters": []}


@app.put("/api/presets")
def put_presets(data: dict):
    with file_lock:
        PRESETS_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    return {"ok": True}


# ---------- prompt templates ----------
PLACEHOLDER = re.compile(r"\{([A-Za-z0-9_][A-Za-z0-9_ ]*?)(?:=([^{}]*))?\}")


def template_fields(text):
    """'{character} in {setting=a forest}' -> [{'name':'character','default':''}, {'name':'setting','default':'a forest'}]"""
    seen, out = set(), []
    for m in PLACEHOLDER.finditer(text or ""):
        name = m.group(1).strip()
        if name not in seen:
            seen.add(name)
            out.append({"name": name, "default": (m.group(2) or "").strip()})
    return out


def render_template(text, values):
    return PLACEHOLDER.sub(lambda m: str(values.get(m.group(1).strip()) or (m.group(2) or "").strip()), text)


def _read_templates():
    if TEMPLATES_FILE.exists():
        data = json.loads(TEMPLATES_FILE.read_text(encoding="utf-8"))
        return data.get("templates", []) if isinstance(data, dict) else data
    return []


def _write_templates(items):
    TEMPLATES_FILE.write_text(json.dumps({"templates": items}, indent=2, ensure_ascii=False),
                              encoding="utf-8")


def _with_fields(t):
    return dict(t, fields=template_fields(" ".join([t.get("text", ""), *t.get("regions", [])])))


@app.get("/api/templates")
def templates():
    return [_with_fields(t) for t in _read_templates()]


def _check_tpl(t):
    if t.layout and t.layout not in comfy.REGION_LAYOUTS:
        raise HTTPException(400, "layout must be empty, left_right, left_middle_right or top_bottom")
    t.regions = [r.strip() for r in t.regions if r.strip()][:3]
    if t.regions and not t.layout:
        t.layout = "left_middle_right" if len(t.regions) >= 3 else "left_right"


@app.post("/api/templates")
def template_create(t: Template):
    _check_tpl(t)
    with file_lock:
        items = _read_templates()
        new = dict(t.model_dump(), id=uuid.uuid4().hex[:8])
        items.append(new)
        _write_templates(items)
    return _with_fields(new)


@app.put("/api/templates/{tid}")
def template_update(tid: str, t: Template):
    _check_tpl(t)
    with file_lock:
        items = _read_templates()
        for i, old in enumerate(items):
            if old.get("id") == tid:
                items[i] = dict(t.model_dump(), id=tid)
                _write_templates(items)
                return _with_fields(items[i])
    raise HTTPException(404, "Template not found")


@app.delete("/api/templates/{tid}")
def template_delete(tid: str):
    with file_lock:
        items = _read_templates()
        keep = [t for t in items if t.get("id") != tid]
        if len(keep) == len(items):
            raise HTTPException(404, "Template not found")
        _write_templates(keep)
    return {"ok": True}


@app.post("/api/templates/{tid}/render")
def template_render(tid: str, values: dict):
    t = next((t for t in _read_templates() if t.get("id") == tid), None)
    if not t:
        raise HTTPException(404, "Template not found")
    return {"prompt": render_template(t["text"], values), "negative": t.get("negative", ""),
            "layout": t.get("layout", ""), "regions": [render_template(r, values) for r in t.get("regions", [])]}


if FRONTEND.exists():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="ui")


if __name__ == "__main__":
    db.init()
    threading.Thread(target=worker, daemon=True).start()
    print(f"Arrisa running at http://{HOST}:{PORT}  (ComfyUI up: {comfy.is_up()})")
    uvicorn.run(app, host=HOST, port=PORT, log_level="warning")
