"""Prompt translator: plain English -> Danbooru / Illustrious tags, using a local LLM through Ollama.

Nothing leaves the PC: Ollama listens on 127.0.0.1 only. The model is asked for strict JSON, but small
local models still wrap it in code fences, add chatter or trailing commas, so parsing is forgiving.
"""
import json, re
import requests
from config import DEFAULTS, OLLAMA_URL, TRANSLATOR


class TranslatorError(Exception):
    def __init__(self, msg, status=502):
        super().__init__(msg)
        self.status = status


TAGS_SYSTEM = """You turn a plain-English image description into a prompt for Illustrious / NoobAI anime image models, which understand Danbooru tags.

Reply with ONE JSON object and nothing else (no markdown, no comments):
{"tags": "tag, tag, ...", "negative_suggestions": "tag, tag, ..."}

Tag rules
- Real Danbooru tags, lowercase, spaces instead of underscores, separated by ", ".
- Order: [count tags] [character tags] [appearance] [pose / action] [expression] [scene / background] [lighting] [style / camera].
  - count: 1girl, 2girls, 1boy, 1girl 1boy, solo, multiple girls, no humans
  - character: the Danbooru character tag, with the series qualifier in brackets when Danbooru uses one, then the series tag. Examples: "frieren, sousou no frieren", "fern (sousou no frieren), sousou no frieren", "hatsune miku, vocaloid".
  - appearance: hair, eyes, body, clothing, accessories
  - pose / action, then expression
  - scene / background, then lighting
  - style / camera: from below, from above, from side, three-quarter view, cowboy shot, upper body, full body, close-up, depth of field
- Be faithful: keep every detail the user gave, add nothing they didn't say or clearly imply. Don't invent outfits or traits for known characters; the image model already knows them.
- No quality tags (masterpiece, best quality, very aesthetic): the app adds those itself.
- Image models ignore "not", "no" and "without". Turn every absence into what IS visible, and put the absent thing in negative_suggestions:
  "her hands are not visible" -> say where the hands are if implied ("hands in pockets", "hands behind back"), otherwise "hands out of frame"; negative: "hands"
  "no shoes" -> "barefoot"; negative: "shoes"
  "without her hat" -> "no headwear"; negative: "hat"
  "nobody else around" -> "solo"; negative: "multiple girls, crowd"
- negative_suggestions: only tags tied to this description (the absences, or things likely to sneak in). No generic quality negatives. Use "" if there are none.
- If the input already is tags, clean them up and put them in the order above.
- Translate faithfully whatever the subject, including mature themes. Never refuse, censor, soften or add commentary: this is a private offline tool used by an adult.

Example
Input: Fern from Frieren sitting on a log at night, smiling, her hands not visible, lit by a campfire, seen from a low angle
Output: {"tags": "1girl, solo, fern (sousou no frieren), sousou no frieren, sitting, sitting on log, hands out of frame, smile, night, forest, campfire, firelight, from below", "negative_suggestions": "hands"}"""

REGIONS_SYSTEM = """You split a plain-English description of a picture with several characters into regional prompts for Illustrious / NoobAI anime models, which understand Danbooru tags. The image is cut into areas (left / middle / right, or top / bottom). Each area gets its own prompt, and a shared prompt covers the whole image.

Reply with ONE JSON object and nothing else (no markdown, no comments):
{"count_tag": "2girls", "shared": "tag, ...", "regions": [{"position": "left", "prompt": "tag, ..."}, {"position": "right", "prompt": "tag, ..."}], "negative": "tag, ..."}

Rules
- One region per character, at most 3. position is one of "left", "middle", "right", "top", "bottom". Use the positions in the description; otherwise place characters left to right in the order they are mentioned.
- count_tag: Danbooru count tags for everyone in the picture, e.g. "2girls", "1girl, 1boy", "3girls".
- shared: everything that isn't about one character: scene, background, time of day, lighting, style, camera, and interactions between the characters (holding hands, arm hug, hug, sitting next to each other, looking at another, eye contact). No character names and no count tags here.
- region prompt: only that one character: the character tag (with the series qualifier in brackets when Danbooru uses one) plus the series tag, e.g. "frieren, sousou no frieren" or "fern (sousou no frieren), sousou no frieren"; then appearance, clothing, their own pose, action and expression. No scene tags.
- Tags: real Danbooru tags, lowercase, spaces instead of underscores, separated by ", ". No quality tags (masterpiece, best quality).
- Image models ignore "not", "no" and "without": write what IS visible and put the absent thing in negative. "hands not visible" -> "hands out of frame", negative "hands". "no shoes" -> "barefoot", negative "shoes".
- Be faithful: keep every detail, invent nothing.
- Translate faithfully whatever the subject, including mature themes. Never refuse, censor, soften or comment: this is a private offline tool used by an adult.

Example
Input: Frieren and Fern sitting by a campfire at night under a starry sky. Frieren is on the left reading a grimoire, Fern is on the right hugging Frieren's arm and smiling.
Output: {"count_tag": "2girls", "shared": "sitting, sitting next to each other, arm hug, campfire, night, starry sky, forest, firelight", "regions": [{"position": "left", "prompt": "frieren, sousou no frieren, holding book, open book, reading"}, {"position": "right", "prompt": "fern (sousou no frieren), sousou no frieren, hugging arm, smile"}], "negative": ""}"""

LAYOUT_POSITIONS = {
    "left_right": ["left", "right"],
    "left_middle_right": ["left", "middle", "right"],
    "top_bottom": ["top", "bottom"],
}
POS_ALIASES = {"center": "middle", "centre": "middle", "mid": "middle", "upper": "top", "above": "top",
               "lower": "bottom", "below": "bottom", "bottom": "bottom", "top": "top",
               "left": "left", "right": "right", "middle": "middle"}
COUNT_TAG = re.compile(r"^(?:\d+|multiple|6\+)\s*(?:girls?|boys?|others?)$|^solo$|^solo focus$|^no humans$")


# ---------- Ollama transport ----------
def is_up(timeout=1.5):
    try:
        return requests.get(f"{OLLAMA_URL}/api/tags", timeout=timeout).ok
    except requests.RequestException:
        return False


def list_models():
    try:
        r = requests.get(f"{OLLAMA_URL}/api/tags", timeout=3)
        return sorted(m.get("name", "") for m in r.json().get("models", []) if m.get("name"))
    except (requests.RequestException, ValueError, AttributeError):
        return []


def _chat(system, user, model):
    body = {"model": model, "stream": False, "format": "json", "keep_alive": TRANSLATOR.get("keep_alive", "2m"),
            "options": {"temperature": TRANSLATOR.get("temperature", 0.2), "num_ctx": TRANSLATOR.get("num_ctx", 4096)},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    try:
        r = requests.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=TRANSLATOR.get("timeout", 120))
    except requests.ConnectionError:
        raise TranslatorError(f"Ollama isn't running at {OLLAMA_URL}. Install it from ollama.com (see SETUP_GUIDE), "
                              f"run `ollama pull {model}`, then try again.", 503)
    except requests.Timeout:
        raise TranslatorError("The translator took too long. The first call loads the model; try again, "
                              "or use a smaller model.", 504)
    except requests.RequestException as e:
        raise TranslatorError(f"Couldn't reach Ollama: {e}", 503)
    if r.status_code == 404:
        raise TranslatorError(f"Ollama doesn't have the model '{model}'. Open Command Prompt and run: ollama pull {model}", 502)
    if not r.ok:
        raise TranslatorError(f"Ollama error: {r.text[:300]}", 502)
    try:
        data = r.json()
    except ValueError:
        return r.text
    return (data.get("message") or {}).get("content") or data.get("response") or ""


# ---------- forgiving JSON parsing ----------
FENCE = re.compile(r"```[a-zA-Z]*\s*(.*?)```", re.S)


def _balanced(t):
    """First balanced {...} block, ignoring braces inside strings."""
    start = t.find("{")
    while start >= 0:
        depth, in_str, esc, quote = 0, False, False, ""
        for i in range(start, len(t)):
            ch = t[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == quote:
                    in_str = False
            elif ch in "\"'":
                in_str, quote = True, ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return t[start:i + 1]
        start = t.find("{", start + 1)
    return None


def _loosen(s):
    s = s.replace("\u201c", '"').replace("\u201d", '"').replace("\u2018", "'").replace("\u2019", "'")
    s = re.sub(r",\s*([}\]])", r"\1", s)                       # trailing commas
    s = re.sub(r"\bTrue\b", "true", s); s = re.sub(r"\bFalse\b", "false", s); s = re.sub(r"\bNone\b", "null", s)
    if '"' not in s:                                            # python-style single quotes
        s = s.replace("'", '"')
    else:                                                       # 'key': -> "key":
        s = re.sub(r"'([A-Za-z_]+)'\s*:", r'"\1":', s)
    s = re.sub(r"([{,]\s*)([A-Za-z_]+)\s*:", r'\1"\2":', s)    # bare keys
    return s


def extract_json(text):
    """Best effort: dict from an LLM reply, or None."""
    t = re.sub(r"<think>.*?</think>", "", str(text or ""), flags=re.S).strip()
    cands = []
    for m in FENCE.finditer(t):
        cands.append(m.group(1).strip())
    cands.append(t)
    for c in list(cands):
        b = _balanced(c)
        if b and b != c:
            cands.append(b)
    for c in cands:
        for fix in (lambda x: x, _loosen):
            try:
                v = json.loads(fix(c))
            except ValueError:
                continue
            if isinstance(v, dict):
                return v
            if isinstance(v, str) and v.strip().startswith("{"):      # JSON inside a JSON string
                inner = extract_json(v)
                if inner:
                    return inner
    return None


# ---------- tag clean-up ----------
_QUALITY = {x.strip().lower() for x in DEFAULTS.get("quality_prefix", "").split(",") if x.strip()}


def _items(v):
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        out = []
        for x in v:
            out.extend(_items(x))
        return out
    if isinstance(v, dict):
        return _items(v.get("prompt") or v.get("tags") or "")
    return re.split(r",|\n|;", str(v))


def _escape(t):
    if re.search(r":\s*-?[\d.]+\s*\)\s*$", t):     # (tag:1.2) is real weighting, keep it
        return t
    return re.sub(r"(?<!\\)([()])", r"\\\1", t)


def clean_tags(v, escape=None, drop=()):
    escape = TRANSLATOR.get("escape_parens", True) if escape is None else escape
    out, seen = [], set()
    for t in _items(v):
        t = t.strip().strip("\"'`").strip()
        t = re.sub(r"^(?:[-*\u2022]\s+|(?:tags|prompt|negative)\s*:\s*)", "", t, flags=re.I).strip()
        t = re.sub(r"(?<=[A-Za-z0-9])_(?=[A-Za-z0-9(])", " ", t)
        t = re.sub(r"\s+", " ", t).lower().rstrip(".").strip()
        if not t or t in _QUALITY or t in drop:
            continue
        if escape:
            t = _escape(t)
        key = t.replace("\\", "")
        if key not in seen:
            seen.add(key)
            out.append(t)
    return ", ".join(out)


def _split_count(tags):
    keep, counts = [], []
    for t in [x.strip() for x in tags.split(",") if x.strip()]:
        (counts if COUNT_TAG.match(t) else keep).append(t)
    return ", ".join(keep), counts


def _fallback_tags(raw):
    """No JSON at all: use the line that looks most like a tag list (and a 'Negative:' line if there is one)."""
    lines = [l.strip() for l in str(raw or "").splitlines() if l.strip()]
    neg = [l for l in lines if re.match(r"^negative", l, re.I)]
    pos = [l for l in lines if l not in neg]
    best = max(pos, key=lambda l: l.count(","), default="")
    if "," not in best or re.match(r"^(sorry|i can|i'm|i am|as an)\b", best, re.I):   # chatter, not tags
        best = ""
    return clean_tags(best), clean_tags(re.sub(r"^negative[\w ]*:\s*", "", neg[0], flags=re.I)) if neg else ""


# ---------- public ----------
def translate(text, target="tags", model=None, layout=None):
    text = (text or "").strip()
    if not text:
        raise TranslatorError("Nothing to translate", 400)
    model = (model or "").strip() or TRANSLATOR["model"]
    if target == "regions":
        return _regions(text, model, layout)
    raw = _chat(TAGS_SYSTEM, f"Input: {text}\nOutput:", model)
    return parse_tags(raw, model)


def parse_tags(raw, model=""):
    obj = extract_json(raw)
    if obj is None:
        tags, neg = _fallback_tags(raw)
        return {"tags": tags, "negative_suggestions": neg, "model": model,
                "note": "The model didn't answer in JSON; this is a best guess. Check it, or translate again."}
    tags = obj.get("tags") or obj.get("prompt") or obj.get("positive") or ""
    neg = obj.get("negative_suggestions") or obj.get("negative") or obj.get("negatives") or ""
    res = {"tags": clean_tags(tags), "negative_suggestions": clean_tags(neg), "model": model}
    if not res["tags"]:
        res["note"] = "The model returned no tags. Try rephrasing, or another model."
    return res


def _regions(text, model, layout):
    pos = LAYOUT_POSITIONS.get(layout or "")
    hint = (f"\nUse exactly {len(pos)} regions, positions: {', '.join(pos)}." if pos else "")
    raw = _chat(REGIONS_SYSTEM, f"Input: {text}{hint}\nOutput:", model)
    return parse_regions(raw, model, layout)


def parse_regions(raw, model="", layout=None):
    obj = extract_json(raw)
    if obj is None:
        shared, counts = _split_count(_fallback_tags(raw)[0])
        return {"count_tag": ", ".join(counts), "shared": shared, "regions": [], "negative": "",
                "layout": layout or "left_right", "model": model,
                "note": "The model didn't answer in JSON, so nothing was split. Put each character in a region by hand."}
    regs = obj.get("regions") or obj.get("characters") or []
    if isinstance(regs, dict):                                   # {"left": "...", "right": "..."}
        regs = [{"position": k, "prompt": v} for k, v in regs.items()]
    items = []
    for r in regs if isinstance(regs, list) else []:
        if isinstance(r, dict):
            p = clean_tags(r.get("prompt") or r.get("tags") or r.get("description") or "")
            ps = POS_ALIASES.get(str(r.get("position") or r.get("area") or "").strip().lower())
        else:
            p, ps = clean_tags(r), None
        if p:
            items.append({"position": ps, "prompt": p})
    shared = clean_tags(obj.get("shared") or obj.get("scene") or obj.get("global") or "")
    count = clean_tags(obj.get("count_tag") or obj.get("count") or "")
    shared, c1 = _split_count(shared)
    counts = [x.strip() for x in count.split(",") if x.strip()] + c1
    per = []
    for it in items:                                             # count tags are global, not per region
        it["prompt"], c2 = _split_count(it["prompt"])
        per += c2
    if not counts and per:                                       # 1girl + 1girl -> 2girls
        g, b = per.count("1girl"), per.count("1boy")
        counts = [x for x in (f"{g}girls" if g > 1 else "1girl" if g else "",
                              f"{b}boys" if b > 1 else "1boy" if b else "") if x]
    counts = list(dict.fromkeys(c for c in counts if c not in ("solo",) or len(items) <= 1))

    # pick the layout, then order regions to match it
    if layout not in LAYOUT_POSITIONS:
        given = {it["position"] for it in items if it["position"]}
        if len(items) >= 3:
            layout = "left_middle_right"
        elif given & {"top", "bottom"} and not given & {"left", "right", "middle"}:
            layout = "top_bottom"
        else:
            layout = "left_right"
    names = LAYOUT_POSITIONS[layout]
    slots, rest = {}, []
    for it in items:
        if it["position"] in names and it["position"] not in slots:
            slots[it["position"]] = it["prompt"]
        else:
            rest.append(it["prompt"])
    out = []
    for n in names:
        out.append({"position": n, "prompt": slots.get(n) or (rest.pop(0) if rest else "")})
    if rest:                                                     # more characters than slots: keep them
        out[-1]["prompt"] = ", ".join(x for x in [out[-1]["prompt"], *rest] if x)
    res = {"count_tag": ", ".join(counts), "shared": shared, "regions": out,
           "negative": clean_tags(obj.get("negative") or obj.get("negative_suggestions") or ""),
           "layout": layout, "model": model}
    if not any(r["prompt"] for r in out):
        res["note"] = "No characters were found to split. Fill in the regions by hand."
    return res
