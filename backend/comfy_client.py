"""Thin wrapper around the ComfyUI HTTP API."""
import copy, json, time, uuid
import requests
import families
from config import (ANIMA, ANIMA_FAMILIES, COMFY_URL, WORKFLOWS, MAX_LORAS, FACE, HAND, POSE, FAMILIES, LUMINA2,
                    VPRED)

CLIENT_ID = str(uuid.uuid4())
LORA_NODES = ["2", "3", "4", "5"]  # slot ids shared by txt2img/img2img/inpaint/face_detail/hand_detail
# Custom node classes Arrisa uses, so the UI can show what's installed
FEATURE_NODES = {
    "face": ["FaceDetailer", "UltralyticsDetectorProvider"],    # Impact Pack + Impact Subpack
    "hands": ["FaceDetailer", "UltralyticsDetectorProvider"],   # same nodes, hand_yolov8s.pt detector
    "pose": ["OpenposePreprocessor", "ControlNetApplyAdvanced"],  # comfyui_controlnet_aux + core
}


def _load(name):
    return json.loads((WORKFLOWS / name).read_text(encoding="utf-8"))


def is_up():
    try:
        return requests.get(f"{COMFY_URL}/system_stats", timeout=3).ok
    except requests.RequestException:
        return False


def list_options():
    """Models ComfyUI can see, for the UI dropdowns."""
    info = requests.get(f"{COMFY_URL}/object_info", timeout=15).json()
    def opts(node, field):
        # Older ComfyUI: [["a", "b"], {...}].  Newer ComfyUI: ["COMBO", {"options": ["a", "b"]}].
        try:
            spec = info[node]["input"]["required"][field]
            first = spec[0]
        except (KeyError, IndexError, TypeError):
            return []
        if isinstance(first, list):
            return first
        if first == "COMBO" and len(spec) > 1 and isinstance(spec[1], dict):
            return list(spec[1].get("options") or [])
        return []
    bbox = opts("UltralyticsDetectorProvider", "model_name")
    ckpts, unets = opts("CheckpointLoaderSimple", "ckpt_name"), opts("UNETLoader", "unet_name")
    ov = families.overrides()
    model_info = {n: families.info(n, "unet", ov) for n in unets}
    model_info.update({n: families.info(n, "checkpoint", ov) for n in ckpts})
    return {
        "checkpoints": ckpts,
        "unets": unets,                                     # models/diffusion_models (split Lumina 2 files)
        "text_encoders": opts("CLIPLoader", "clip_name"),
        "vaes": opts("VAELoader", "vae_name"),
        "model_info": model_info,                           # name -> {auto, override, family, loader}
        "families": FAMILIES,
        "loras": opts("LoraLoader", "lora_name"),
        "upscalers": opts("UpscaleModelLoader", "model_name"),
        "samplers": opts("KSampler", "sampler_name"),
        "schedulers": opts("KSampler", "scheduler"),
        "controlnets": opts("ControlNetLoader", "control_net_name"),
        "bbox_models": bbox,
        "features": dict({k: all(n in info for n in v) for k, v in FEATURE_NODES.items()},
                         lumina2=all(n in info for n in ("ModelSamplingAuraFlow", "EmptySD3LatentImage"))
                         and "lumina2" in opts("CLIPLoader", "type"),
                         vpred=all(n in info for n in ("ModelSamplingDiscrete", "RescaleCFG"))),
        "detectors": {"face": _has_model(bbox, FACE["bbox_model"]),
                      "hands": _has_model(bbox, HAND["bbox_model"])},
    }


def _has_model(names, wanted):
    """'bbox/hand_yolov8s.pt' vs ComfyUI's list (Windows may report 'bbox\\hand_yolov8s.pt')."""
    norm = lambda s: str(s).replace("\\", "/").lower()
    return norm(wanted) in {norm(n) for n in names or []}


# ---------- graph helpers ----------
CKPT = {"model": ["1", 0], "clip": ["1", 1], "vae": ["1", 2]}       # CheckpointLoaderSimple (one file)
NO_CLIP_SKIP = ("lumina2",) + ANIMA_FAMILIES
SPLIT = {"model": ["60", 0], "clip": ["61", 0], "vae": ["62", 0]}    # UNETLoader + CLIPLoader + VAELoader


def _family(p):
    fam = p.get("family")
    return fam if fam in FAMILIES else families.resolve(p.get("model", ""), None, p.get("loader", "checkpoint"))


def _retarget(g, old, new):
    """Point every input that reads `old` ([node, slot]) at `new` instead."""
    for node in g.values():
        for k, v in node["inputs"].items():
            if isinstance(v, list) and len(v) == 2 and v[0] == old[0] and v[1] == old[1]:
                node["inputs"][k] = list(new)


def split_files(fam):
    """Text encoder / VAE / CLIPLoader type for a split-file model of this family."""
    return ANIMA if fam in ANIMA_FAMILIES else LUMINA2


def _split_nodes(p):
    files = split_files(_family(p))
    return {
        "60": {"class_type": "UNETLoader", "_meta": {"title": "Diffusion model (models/diffusion_models)"},
               "inputs": {"unet_name": p["model"], "weight_dtype": "default"}},
        "61": {"class_type": "CLIPLoader", "_meta": {"title": "Text encoder (models/text_encoders)"},
               "inputs": {"clip_name": p.get("text_encoder") or files["text_encoder"], "type": files["clip_type"]}},
        "62": {"class_type": "VAELoader", "_meta": {"title": "VAE (models/vae)"},
               "inputs": {"vae_name": p.get("vae") or files["vae"]}},
    }


def _set_loader(g, p):
    """One-file checkpoint ('1') or split diffusion model + text encoder + VAE ('60'-'62').
    Rewires the graph to whichever p['loader'] asks for and returns {model, clip, vae} refs."""
    if p.get("loader") == "unet":
        if "1" in g:
            for k in CKPT:
                _retarget(g, CKPT[k], SPLIT[k])
            del g["1"]
        for nid, node in _split_nodes(p).items():
            g[nid] = node
        return {k: list(v) for k, v in SPLIT.items()}
    if any(n in g for n in ("60", "61", "62")):          # the split-file graphs, given a one-file checkpoint
        for k in SPLIT:
            _retarget(g, SPLIT[k], CKPT[k])
        for nid in ("60", "61", "62"):
            g.pop(nid, None)
    g.setdefault("1", {"class_type": "CheckpointLoaderSimple", "_meta": {"title": "Checkpoint"}, "inputs": {}})
    g["1"]["inputs"]["ckpt_name"] = p["model"]
    return {k: list(v) for k, v in CKPT.items()}


def _patch_model(g, fam, model):
    """Model patches after the LoRAs: v-prediction (+ RescaleCFG) for NoobAI v-pred, AuraFlow shift for Lumina 2."""
    for nid in ("63", "64", "65"):
        g.pop(nid, None)
    if fam == "lumina2":
        g["63"] = {"class_type": "ModelSamplingAuraFlow", "_meta": {"title": "Shift (Lumina 2)"},
                   "inputs": {"model": model, "shift": float(LUMINA2["shift"])}}
        return ["63", 0]
    if fam == "sdxl_vpred":
        g["64"] = {"class_type": "ModelSamplingDiscrete", "_meta": {"title": "v-prediction"},
                   "inputs": {"model": model, "sampling": "v_prediction", "zsnr": bool(VPRED["zsnr"])}}
        model = ["64", 0]
        if VPRED.get("rescale_cfg"):
            g["65"] = {"class_type": "RescaleCFG", "_meta": {"title": "Rescale CFG"},
                       "inputs": {"model": model, "multiplier": float(VPRED["rescale_cfg"])}}
            model = ["65", 0]
    return model


def _texts(p, fam):
    """Final positive / negative text. Lumina 2 models get their system prompt in front."""
    pos, neg = p["prompt"], p["negative"]
    if fam == "lumina2":
        if LUMINA2.get("prompt_prefix") and "<Prompt Start>" not in pos:
            pos = LUMINA2["prompt_prefix"] + pos
        if LUMINA2.get("negative_prefix") and "<Prompt Start>" not in neg:
            neg = LUMINA2["negative_prefix"] + neg
    return pos, neg


def _apply_base(g, p):
    """Loader -> LoRA chain -> clip skip (SDXL only) -> model patches -> prompts.
    Returns refs {model, clip, vae, family}: model after LoRAs + patches, clip as used by the prompts."""
    fam = _family(p)
    refs = _set_loader(g, p)
    model, clip = refs["model"], refs["clip"]
    loras = [l for l in p.get("loras", []) if l.get("name")][:MAX_LORAS]
    for i, nid in enumerate(LORA_NODES):
        if i < len(loras):
            l = loras[i]
            g[nid]["inputs"].update({
                "model": model, "clip": clip, "lora_name": l["name"],
                "strength_model": float(l.get("strength", 0.8)),
                "strength_clip": float(l.get("strength", 0.8)),
            })
            model, clip = [nid, 0], [nid, 1]
        else:
            del g[nid]  # unused slot: remove and rewire around it
    if fam in NO_CLIP_SKIP and "12" in g:    # clip skip is an SD/SDXL thing; Gemma and Qwen don't use it
        del g["12"]
        _retarget(g, ["12", 0], clip)
    if "12" in g:
        g["12"]["inputs"]["clip"] = clip
        enc = ["12", 0]
    else:
        enc = clip
    model = _patch_model(g, fam, model)
    pos, neg = _texts(p, fam)
    g["6"]["inputs"].update({"clip": list(enc), "text": pos})
    g["7"]["inputs"].update({"clip": list(enc), "text": neg})
    return {"model": model, "clip": list(enc), "vae": refs["vae"], "family": fam}


def _sampler(g, p, model, denoise=None):
    g["9"]["inputs"].update({
        "model": model, "seed": int(p["seed"]), "steps": int(p["steps"]),
        "cfg": float(p["cfg"]), "sampler_name": p["sampler"], "scheduler": p["scheduler"],
    })
    if denoise is not None:
        g["9"]["inputs"]["denoise"] = float(denoise)


def _cn_model_flag(name):
    return "enable" if "xinsir" in (name or "").lower() else "disable"


def add_controlnet(g, cn, pose_name, vae=None):
    """Insert LoadImage -> OpenPose -> ControlNetApplyAdvanced between the prompts and KSampler '9'.
    cn = {model, strength, start, end, preprocess}"""
    frag = _load("controlnet_pose.json")
    for nid, node in frag.items():
        g[nid] = copy.deepcopy(node)
    g["30"]["inputs"]["image"] = pose_name
    g["32"]["inputs"]["control_net_name"] = cn["model"]
    if cn.get("preprocess", True):
        g["31"]["inputs"].update({
            "resolution": int(POSE["resolution"]),
            "detect_hand": "enable" if POSE["hands"] else "disable",
            "detect_face": "enable" if POSE["face"] else "disable",
            "scale_stick_for_xinsr_cn": _cn_model_flag(cn["model"]),
        })
    else:  # the upload already is a skeleton image
        del g["31"]
        g["33"]["inputs"]["image"] = ["30", 0]
    g["33"]["inputs"].update({
        "positive": g["9"]["inputs"]["positive"], "negative": g["9"]["inputs"]["negative"],
        "strength": float(cn.get("strength", 0.8)),
        "start_percent": float(cn.get("start", 0.0)), "end_percent": float(cn.get("end", 1.0)),
        "vae": list(vae or CKPT["vae"]),
    })
    g["9"]["inputs"]["positive"], g["9"]["inputs"]["negative"] = ["33", 0], ["33", 1]
    return g


def add_face_detail(g, p, refs):
    """Insert detector + FaceDetailer right before SaveImage '11' (works on any of our graphs)."""
    frag = _load("face_detail.json")
    g["20"], g["21"] = copy.deepcopy(frag["20"]), copy.deepcopy(frag["21"])
    _fill_face(g, p, refs, image=g["11"]["inputs"]["images"])
    g["11"]["inputs"]["images"] = ["21", 0]
    return g


def _fill_face(g, p, refs, image):
    g["20"]["inputs"]["model_name"] = FACE["bbox_model"]
    g["21"]["inputs"].update({
        "image": image, "model": refs["model"], "clip": list(refs["clip"]), "vae": list(refs["vae"]),
        "positive": ["6", 0], "negative": ["7", 0], "bbox_detector": ["20", 0],
        "seed": int(p["seed"]), "steps": int(FACE["steps"]), "cfg": float(p["cfg"]),
        "sampler_name": p["sampler"], "scheduler": p["scheduler"],
        "denoise": float(p.get("face_denoise", 0.4)),
        "guide_size": FACE["guide_size"], "max_size": FACE["max_size"],
        "bbox_threshold": FACE["bbox_threshold"], "bbox_dilation": FACE["bbox_dilation"],
        "bbox_crop_factor": FACE["crop_factor"], "feather": FACE["feather"],
    })


def add_hand_detail(g, p, refs):
    """Insert hand detector + FaceDetailer (hand settings) right before SaveImage '11'.
    Called after add_face_detail, so the chain becomes decode -> face -> hands -> save."""
    frag = _load("hand_detail.json")
    g["22"], g["23"] = copy.deepcopy(frag["22"]), copy.deepcopy(frag["23"])
    _fill_hand(g, p, refs, image=g["11"]["inputs"]["images"])
    g["11"]["inputs"]["images"] = ["23", 0]
    return g


def _fill_hand(g, p, refs, image):
    g["22"]["inputs"]["model_name"] = HAND["bbox_model"]
    g["23"]["inputs"].update({
        "image": image, "model": refs["model"], "clip": list(refs["clip"]), "vae": list(refs["vae"]),
        "positive": ["6", 0], "negative": ["7", 0], "bbox_detector": ["22", 0],
        "seed": int(p["seed"]), "steps": int(HAND["steps"]), "cfg": float(p["cfg"]),
        "sampler_name": p["sampler"], "scheduler": p["scheduler"],
        "denoise": float(p.get("hand_denoise", 0.5)),
        "guide_size": HAND["guide_size"], "max_size": HAND["max_size"],
        "bbox_threshold": HAND["bbox_threshold"], "bbox_dilation": HAND["bbox_dilation"],
        "bbox_crop_factor": HAND["crop_factor"], "feather": HAND["feather"],
    })


# ---------- regional prompting (core nodes only) ----------
# Each region: CLIPTextEncode -> ConditioningSetAreaPercentage, then ConditioningCombine'd onto the shared
# prompt '6', which still covers the whole image. LoRAs stay global (they patch the whole model).
REGION_LAYOUTS = {                       # name -> (axis, positions in order)
    "left_right": ("x", ["left", "right"]),
    "left_middle_right": ("x", ["left", "middle", "right"]),
    "top_bottom": ("y", ["top", "bottom"]),
}
REGION_TEXT, REGION_AREA, REGION_COMBINE = ["40", "41", "42"], ["43", "44", "45"], ["46", "47", "48"]


def region_boxes(layout, overlap=0.1):
    """Area of each region as fractions of the image. Neighbours overlap by `overlap` so the seam blends."""
    axis, names = REGION_LAYOUTS[layout]
    n, o = len(names), max(0.0, min(0.4, float(overlap)))
    out = []
    for i, name in enumerate(names):
        a, b = max(0.0, i / n - o / 2), min(1.0, (i + 1) / n + o / 2)
        start, span = round(a, 4), round(b - a, 4)
        out.append({"position": name,
                    "x": start if axis == "x" else 0.0, "y": start if axis == "y" else 0.0,
                    "width": span if axis == "x" else 1.0, "height": span if axis == "y" else 1.0})
    return out


def add_regions(g, p, clip):
    """Replace KSampler '9' positive with shared prompt + area-conditioned region prompts.
    p['regions'] = {layout, overlap, regions:[{prompt, strength, negative}]} (negatives are already in p['negative'])."""
    r = p.get("regions")
    if not r or r.get("layout") not in REGION_LAYOUTS:
        return g
    frag = _load("regions.json")
    cond, prefix = g["9"]["inputs"]["positive"], p.get("region_prefix", "")
    for i, (reg, box) in enumerate(zip(r.get("regions", []), region_boxes(r["layout"], r.get("overlap", 0.1)))):
        text = (reg.get("prompt") or "").strip()
        if not text:
            continue
        t, a, c = REGION_TEXT[i], REGION_AREA[i], REGION_COMBINE[i]
        pos = box.pop("position")
        g[t] = copy.deepcopy(frag["40"])
        g[t]["_meta"] = {"title": f"Region {i + 1} prompt ({pos})"}
        g[t]["inputs"].update({"clip": clip, "text": prefix + text})
        g[a] = copy.deepcopy(frag["43"])
        g[a]["_meta"] = {"title": f"Region {i + 1} area ({pos})"}
        g[a]["inputs"].update(dict(box, conditioning=[t, 0], strength=float(reg.get("strength", 1.0))))
        g[c] = copy.deepcopy(frag["46"])
        g[c]["inputs"].update({"conditioning_1": cond, "conditioning_2": [a, 0]})
        cond = [c, 0]
    g["9"]["inputs"]["positive"] = cond
    return g


def _extras(g, p, refs, pose_name=None):
    sup = FAMILIES[refs["family"]]["supports"]
    if p.get("regions") and sup["regions"]:
        add_regions(g, p, refs["clip"])     # before ControlNet, so the pose applies to the combined conditioning
    if p.get("controlnet") and pose_name and sup["pose"]:
        add_controlnet(g, p["controlnet"], pose_name, refs["vae"])
    if p.get("face") and sup["face"]:
        add_face_detail(g, p, refs)
    if p.get("hands") and sup["hands"]:
        add_hand_detail(g, p, refs)   # after the face pass: decode -> face -> hands -> save
    return g


# ---------- builders ----------
def build_txt2img(p, pose_name=None):
    """Fill the txt2img workflow. p = dict of generation params (p['family'] picks the graph)."""
    fam = _family(p)
    g = copy.deepcopy(_load("txt2img_lumina2.json" if fam == "lumina2" else
                            "txt2img_anima.json" if fam in ANIMA_FAMILIES else "txt2img_lora.json"))
    refs = _apply_base(g, p)
    g["8"]["inputs"].update({"width": int(p["width"]), "height": int(p["height"]), "batch_size": 1})
    _sampler(g, p, refs["model"])
    return _extras(g, p, refs, pose_name)


def build_img2img(p, uploaded_name, pose_name=None):
    g = copy.deepcopy(_load("img2img.json"))
    refs = _apply_base(g, p)
    g["13"]["inputs"]["image"] = uploaded_name
    g["14"]["inputs"]["megapixels"] = float(p.get("megapixels", 1.0))
    _sampler(g, p, refs["model"], p.get("denoise", 0.6))
    return _extras(g, p, refs, pose_name)


def build_inpaint(p, uploaded_name, mask_name, pose_name=None):
    """mode 'blend' = SetLatentNoiseMask (any denoise), 'fill' = VAEEncodeForInpaint (denoise 1.0)."""
    g = copy.deepcopy(_load("inpaint.json"))
    refs = _apply_base(g, p)
    g["13"]["inputs"]["image"] = uploaded_name
    g["16"]["inputs"]["image"] = mask_name
    g["17"]["inputs"]["expand"] = int(p.get("grow", 8))
    denoise = p.get("denoise", 0.9)
    if p.get("inpaint_mode") == "fill":
        del g["18"]
        g["15"] = {"class_type": "VAEEncodeForInpaint", "_meta": {"title": "Encode for inpaint"},
                   "inputs": {"pixels": ["13", 0], "vae": list(refs["vae"]), "mask": ["16", 0],
                              "grow_mask_by": int(p.get("grow", 8))}}
        g["9"]["inputs"]["latent_image"] = ["15", 0]
        denoise = 1.0
    _sampler(g, p, refs["model"], denoise)
    return _extras(g, p, refs, pose_name)


def build_face(p, uploaded_name):
    g = copy.deepcopy(_load("face_detail.json"))
    refs = _apply_base(g, p)
    g["13"]["inputs"]["image"] = uploaded_name
    _fill_face(g, p, refs, image=["13", 0])
    return g


def build_hand_detail(p, uploaded_name):
    """Standalone hand fix for a gallery image (POST /api/gallery/{id}/hands)."""
    g = copy.deepcopy(_load("hand_detail.json"))
    refs = _apply_base(g, p)
    g["13"]["inputs"]["image"] = uploaded_name
    _fill_hand(g, p, refs, image=["13", 0])
    return g


def build_upscale(p, uploaded_name):
    fam = _family(p)
    g = copy.deepcopy(_load("upscale.json"))
    refs = _set_loader(g, p)
    if fam in NO_CLIP_SKIP:
        del g["12"]
        _retarget(g, ["12", 0], refs["clip"])
        enc = refs["clip"]
    else:
        g["12"]["inputs"]["clip"] = refs["clip"]
        enc = ["12", 0]
    g["9"]["inputs"]["model"] = _patch_model(g, fam, refs["model"])
    g["2"]["inputs"]["image"] = uploaded_name
    g["3"]["inputs"]["model_name"] = p["upscaler"]
    pos, neg = _texts(p, fam)
    g["7"]["inputs"].update({"clip": list(enc), "text": pos})
    g["8"]["inputs"].update({"clip": list(enc), "text": neg})
    g["9"]["inputs"].update({"seed": int(p["seed"]), "denoise": float(p["denoise"])})
    if fam != "sdxl":            # v-pred / Lumina / Anima: the detail pass uses the image's own sampler settings
        d = FAMILIES[fam]["defaults"]
        g["9"]["inputs"].update({"cfg": float(p.get("cfg") or d["cfg"]),
                                 "sampler_name": p.get("sampler") or d["sampler"],
                                 "scheduler": p.get("scheduler") or d["scheduler"]})
    return g


def build_img2prompt(uploaded_name, mode, cfg):
    """mode: tags | caption | both"""
    g = copy.deepcopy(_load("img2prompt.json"))
    g["1"]["inputs"]["image"] = uploaded_name
    g["2"]["inputs"].update({"model": cfg["tagger"], "threshold": cfg["tag_threshold"]})
    g["4"]["inputs"]["model"] = cfg["captioner"]
    if mode == "tags":
        for n in ("4", "5", "6"): del g[n]
    elif mode == "caption":
        for n in ("2", "3"): del g[n]
    return g


# ---------- transport ----------
def upload_bytes(data, name=None):
    """Upload raw image bytes. Unique names by default so queued jobs never overwrite each other."""
    name = name or f"arrisa_{uuid.uuid4().hex[:10]}.png"
    r = requests.post(f"{COMFY_URL}/upload/image",
                      files={"image": (name, data, "image/png")},
                      data={"overwrite": "true"}, timeout=60)
    r.raise_for_status()
    return r.json()["name"]


def run_text(graph, timeout=300):
    """Queue a graph, return {node_id: text} from ShowText-style outputs."""
    r = requests.post(f"{COMFY_URL}/prompt",
                      json={"prompt": graph, "client_id": CLIENT_ID}, timeout=30)
    if not r.ok:
        raise RuntimeError(f"ComfyUI rejected the job (are the custom nodes installed?): {r.text[:500]}")
    pid = r.json()["prompt_id"]
    start = time.time()
    while time.time() - start < timeout:
        h = requests.get(f"{COMFY_URL}/history/{pid}", timeout=30).json()
        if pid in h:
            entry = h[pid]
            if entry.get("status", {}).get("status_str") == "error":
                raise RuntimeError(f"ComfyUI error: {json.dumps(entry['status'].get('messages', []))[:500]}")
            out = {}
            for nid, o in entry.get("outputs", {}).items():
                vals = o.get("text") or o.get("tags") or o.get("string") or []
                flat = []
                for v in vals:
                    flat.extend(v if isinstance(v, list) else [v])
                if flat:
                    out[nid] = " ".join(str(x) for x in flat).strip()
            return out
        time.sleep(0.4)
    raise TimeoutError("ComfyUI took too long")


def upload_image(path):
    with open(path, "rb") as f:
        r = requests.post(f"{COMFY_URL}/upload/image",
                          files={"image": (path.name, f, "image/png")},
                          data={"overwrite": "true"}, timeout=60)
    r.raise_for_status()
    return r.json()["name"]


def run(graph, timeout=600, save_node="11"):
    """Queue a graph, wait for it, return list of PNG bytes from the SaveImage node."""
    r = requests.post(f"{COMFY_URL}/prompt",
                      json={"prompt": graph, "client_id": CLIENT_ID}, timeout=30)
    if not r.ok:
        raise RuntimeError(f"ComfyUI rejected the job (missing model or custom node?): {r.text[:500]}")
    pid = r.json()["prompt_id"]
    start = time.time()
    while time.time() - start < timeout:
        h = requests.get(f"{COMFY_URL}/history/{pid}", timeout=30).json()
        if pid in h:
            entry = h[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI error: {json.dumps(status.get('messages', []))[:500]}")
            outputs = entry.get("outputs", {})
            # only the final SaveImage: FaceDetailer/preview nodes can emit extra images
            nodes = [outputs[save_node]] if save_node in outputs else outputs.values()
            images = []
            for out in nodes:
                for img in out.get("images", []):
                    if img.get("type", "output") != "output":
                        continue
                    v = requests.get(f"{COMFY_URL}/view", params=img, timeout=60)
                    v.raise_for_status()
                    images.append(v.content)
            return images
        time.sleep(0.5)
    raise TimeoutError("ComfyUI took too long")
