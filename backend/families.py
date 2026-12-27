"""Model engine families: which graph a model needs (SDXL tags, SDXL v-pred, Lumina 2 natural language)."""
import json, re, threading
from config import FAMILIES, FAMILIES_FILE, MODEL_FAMILIES

_lock = threading.Lock()


def _read():
    try:
        data = json.loads(FAMILIES_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def overrides():
    data = _read()
    o = data.get("overrides", data if "overrides" not in data else {})
    return {k: v for k, v in (o or {}).items() if not k.startswith("_") and v in FAMILIES}


def set_override(name, family):
    """family None/'auto' removes the override."""
    with _lock:
        data = _read()
        o = data.get("overrides") if isinstance(data.get("overrides"), dict) else {}
        if family in FAMILIES:
            o[name] = family
        else:
            o.pop(name, None)
        data["overrides"] = o
        FAMILIES_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


# "anima" as its own word, or directly followed by a version name. Never matches "animagine".
ANIMA_NAME = re.compile(r"(?<![a-z])anima(?![a-z])|(?<![a-z])anima(?=base|aesthetic)")


def auto_family(name, loader="checkpoint"):
    low = str(name or "").lower()
    if loader == "unet" and ANIMA_NAME.search(low):
        return "anima_aesthetic" if "aesthetic" in low else "anima"
    for sub, fam in MODEL_FAMILIES.items():
        if sub.lower() in low and fam in FAMILIES:
            return fam
    return "lumina2" if loader == "unet" else "sdxl"


def resolve(name, requested=None, loader="checkpoint"):
    if requested in FAMILIES:
        return requested
    o = overrides().get(name)
    return o if o in FAMILIES else auto_family(name, loader)


def info(name, loader="checkpoint", ov=None):
    ov = overrides() if ov is None else ov
    auto = auto_family(name, loader)
    return {"auto": auto, "override": ov.get(name), "family": ov.get(name) or auto, "loader": loader}
