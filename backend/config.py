"""Arrisa settings. Edit these if your paths change (e.g. after a drive upgrade)."""
from pathlib import Path

COMFY_URL = "http://127.0.0.1:8188"   # ComfyUI, localhost only
OLLAMA_URL = "http://127.0.0.1:11434" # Ollama (prompt translator), localhost only
HOST = "127.0.0.1"                    # Arrisa binds to localhost only
PORT = 7861

ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = ROOT / "workflows"
FRONTEND = ROOT / "frontend"
PRESETS_FILE = ROOT / "presets.json"
TEMPLATES_FILE = ROOT / "templates.json"
FAMILIES_FILE = ROOT / "model_families.json"   # per-model engine-family overrides (set from the UI)
DATA = ROOT / "data"
OUTPUTS = DATA / "images"
DB_FILE = DATA / "gallery.db"

DEFAULTS = {
    "steps": 28, "cfg": 5.5, "sampler": "euler_ancestral", "scheduler": "normal",
    "width": 832, "height": 1216,
    "negative": "worst quality, low quality, bad anatomy, bad hands, extra fingers, blurry, jpeg artifacts, watermark, signature, text",
    "quality_prefix": "masterpiece, best quality, very aesthetic, ",
    "upscaler": "4x-AnimeSharp.pth", "upscale_denoise": 0.3,
    "img2img_denoise": 0.6,            # 0 = keep source, 1 = ignore source
    "img2img_megapixels": 1.0,         # source is resized to ~1 MP (SDXL native), aspect kept
    "inpaint_denoise": 0.9, "inpaint_grow": 8,
    "face_denoise": 0.4,
    "hand_denoise": 0.5,               # hands need a bit more change than faces
    "pose_strength": 0.8, "pose_end": 1.0,
    "region_overlap": 0.10,            # Regions: how far each area reaches into its neighbour (fraction of the image)
    "region_strength": 1.0,
}
I2P = {"tagger": "wd-eva02-large-tagger-v3", "tag_threshold": 0.35,
       "captioner": "microsoft/Florence-2-large",
       "strip_tags": "general, sensitive, questionable, explicit"}
FACE = {"bbox_model": "bbox/face_yolov8m.pt",   # models/ultralytics/bbox/face_yolov8m.pt
        "guide_size": 768, "max_size": 1024, "bbox_threshold": 0.5,
        "bbox_dilation": 10, "crop_factor": 3.0, "feather": 5, "steps": 20}
HAND = {"bbox_model": "bbox/hand_yolov8s.pt",   # models/ultralytics/bbox/hand_yolov8s.pt
        "guide_size": 512, "max_size": 1024, "bbox_threshold": 0.4,
        "bbox_dilation": 10, "crop_factor": 3.0, "feather": 5, "steps": 20}
POSE = {"resolution": 1024, "hands": True, "face": True}
MAX_LORAS = 4
MAX_BATCH = 8
MAX_UPLOAD_MB = 30

# ---------- prompt translator (local LLM through Ollama) ----------
# model: any chat model you've pulled with `ollama pull <name>`. 7-8B models translate well;
#        if ComfyUI runs out of VRAM, try a smaller one such as "qwen2.5:3b-instruct".
# keep_alive: how long Ollama keeps the model in VRAM after a translation. Short = more VRAM for ComfyUI,
#             but the next translation reloads it (a few seconds). "0" unloads at once.
TRANSLATOR = {
    "model": "qwen2.5:7b-instruct",
    "timeout": 120,          # seconds (first call loads the model)
    "temperature": 0.2,
    "num_ctx": 4096,
    "keep_alive": "2m",
    "escape_parens": True,   # fern (sousou no frieren) -> fern \(sousou no frieren\) so ComfyUI doesn't read it as weighting
}

# ---------- model engine families ----------
# Which graph a model needs. Auto-detect: the first substring (lowercase) found in the file name wins;
# no match = "sdxl" for checkpoints, "lumina2" for split files in models/diffusion_models.
# Anima files are recognised separately, in families.py ("anima" is also the start of "animagine", an SDXL model).
# The Family dropdown next to the Model picker saves per-model overrides in model_families.json.
MODEL_FAMILIES = {
    "netayume": "lumina2",
    "neta-lumina": "lumina2",
    "neta_lumina": "lumina2",
    "lumina": "lumina2",
    "vpred": "sdxl_vpred",
    "v-pred": "sdxl_vpred",
    "v_pred": "sdxl_vpred",
}
_ALL = {"regions": True, "pose": True, "face": True, "hands": True, "img2img": True, "inpaint": True,
        "quality_prefix": True, "upscale": True}
FAMILIES = {
    "sdxl": {"label": "SDXL tags", "supports": dict(_ALL),
             "defaults": {"steps": 28, "cfg": 5.5, "sampler": "euler_ancestral", "scheduler": "normal"}},
    # NoobAI-XL v-pred and other v-prediction SDXL checkpoints: same graphs + ModelSamplingDiscrete + RescaleCFG
    "sdxl_vpred": {"label": "SDXL v-pred (NoobAI)", "supports": dict(_ALL),
                   "defaults": {"steps": 28, "cfg": 4.5, "sampler": "euler", "scheduler": "normal"}},
    # Neta Lumina / NetaYume Lumina (Lumina-Image 2.0 based): plain-sentence prompts, Gemma text encoder
    "lumina2": {"label": "Natural-language (Lumina 2)",
                "supports": dict(_ALL, regions=False, pose=False, quality_prefix=False),
                "defaults": {"steps": 50, "cfg": 5.2, "sampler": "res_multistep", "scheduler": "simple"},
                "negative": "low quality, worst quality, blurry, jpeg artifacts, watermark, signature, text, "
                            "bad anatomy, deformed hands, extra fingers, missing fingers, extra limbs, "
                            "distorted face, cropped"},
    # Anima (circlestone-labs): sentences and/or tags, Qwen3 0.6B text encoder, split files only. Two versions, two sets of settings.
    "anima": {"label": "Anima Base",
              "supports": dict(_ALL, regions=False, pose=False),
              "defaults": {"steps": 50, "cfg": 4.5, "sampler": "euler", "scheduler": "simple"},
              "quality_prefix": "masterpiece, best quality, score_7, ",
              "negative": "worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, sepia"},
    # The Aesthetic version should get no score_ tags, in the prompt or the negative (its model page says so)
    "anima_aesthetic": {"label": "Anima Aesthetic",
                        "supports": dict(_ALL, regions=False, pose=False),
                        "defaults": {"steps": 50, "cfg": 4.5, "sampler": "euler", "scheduler": "simple"},
                        "quality_prefix": "masterpiece, best quality, ",
                        "negative": "worst quality, low quality, blurry, jpeg artifacts, sepia"},
}
ANIMA_FAMILIES = ("anima", "anima_aesthetic")
VPRED = {"zsnr": True, "rescale_cfg": 0.7}     # rescale_cfg 0 = leave RescaleCFG out
# Lumina 2 settings. File names change between releases: check the model page and edit these.
LUMINA2 = {
    "text_encoder": "gemma_2_2b_fp16.safetensors",   # models/text_encoders (split-file models only)
    "vae": "ae.safetensors",                          # models/vae (split-file models only)
    "clip_type": "lumina2",                           # CLIPLoader type
    "shift": 6.0,                                     # ModelSamplingAuraFlow; 4-6 is typical
    # Neta Lumina expects a system prompt in front of the text. Set to "" if your model's page says otherwise.
    "prompt_prefix": "You are an assistant designed to generate anime images based on textual prompts. <Prompt Start>\n",
    "negative_prefix": "You are an assistant designed to generate low-quality images based on textual prompts. <Prompt Start>\n",
}
# Anima settings (file names from huggingface.co/circlestone-labs/Anima). No shift node: ComfyUI has the right value built in.
ANIMA = {
    "text_encoder": "qwen_3_06b_base.safetensors",    # models/text_encoders
    "vae": "qwen_image_vae.safetensors",              # models/vae
    "clip_type": "stable_diffusion",                  # CLIPLoader type (ComfyUI recognises the file itself)
}
