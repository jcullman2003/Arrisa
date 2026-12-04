# Project Arrisa: Blueprint v1

A private, offline, PixAI-style anime image generator for Jeremy's home PC.

## Target hardware
- GPU: RTX 5080 16 GB (Blackwell; needs CUDA 12.8+ / recent PyTorch)
- CPU: Ryzen 7 7800X3D | RAM: 64 GB DDR5-6000
- Storage: 1 TB Gen5 (OS/apps), 2 TB Gen4 (`D:\AI\` for engine, models, outputs)

## Architecture
```
[Arrisa web UI (browser, localhost:7861)]
        |  HTTP + WebSocket
[Arrisa backend (Python, FastAPI)]  -- gallery DB (SQLite), presets.json  --> [Ollama (localhost:11434), prompt translator]
        |  ComfyUI API (/prompt, /history, /view, /ws, /object_info)
[ComfyUI engine (localhost:8188)]  -- models on D:\AI\ComfyUI\models
```
Everything binds to 127.0.0.1 only. No accounts, no telemetry, no content filtering.

## v1 features
1. **Prompt box (core)**: positive prompt, negative prompt, Generate button, seed (random/fixed), steps, CFG, sampler/scheduler (advanced drawer).
2. **Aspect-ratio presets**: SDXL-native sizes: Square 1024×1024, Portrait 832×1216, Tall 768×1344, Landscape 1216×832, Wide 1344×768.
3. **Model and LoRA picker**: checkpoint dropdown auto-filled from ComfyUI's `/object_info`; stack up to 4 LoRAs with a strength slider each.
4. **Style and character presets**: one-click chips stored in `presets.json` (prompt fragments, negatives, recommended LoRAs and strengths). Add, edit and delete them from the UI.
5. **Searchable gallery with history**: every image is saved with its full settings in SQLite. Search by prompt text, model, LoRA, date, and favorites. "Remix" reloads all the settings into the prompt panel.
6. **Batch generation**: batch count 1–8, queued with live progress.
7. **Upscale button**: one-click 2× upscale (an ESRGAN model plus a light img2img pass) on any gallery image.

## v2 features
8. **Image → Prompt**: WD14 tags and/or a Florence-2 description from any uploaded or gallery image.
9. **Image → Image**: start from an uploaded or gallery image. A denoise slider (0.05–1) controls how far the result moves from the source, and the model, LoRA and prompt settings are reused. The source is resized to about 1 MP and keeps its shape.
10. **Inpainting**: a canvas mask painter (brush, eraser, size, undo, invert, clear) over a gallery or uploaded image. **Blend** (SetLatentNoiseMask) or **Fill** (VAEEncodeForInpaint) mode, a grow-mask setting, and pixels outside the mask stay untouched.
11. **Face detailer**: an optional "fix faces" toggle on every generation, plus a one-click ☺ button on gallery images. It uses Impact Pack's FaceDetailer with face_yolov8m.
12. **ControlNet poses**: upload a pose reference. It goes through the OpenPose preprocessor and an SDXL/Illustrious OpenPose ControlNet, with strength and end-at sliders. It's an optional add-on to txt2img, img2img and inpaint.
13. **Prompt templates**: reusable prompts with `{placeholders}` and `{name=default}` values, stored in `templates.json`. Pick a template, fill in the fields, then insert at the cursor or replace the prompt. Create, edit and delete templates in the UI.
14. **Albums**: create, rename and delete albums, then add or remove images from the card hover menu or the lightbox. Filter the gallery by album, and by type (generated, img2img, inpaint, face, hands, upscale).
15. **Safe DB migrations**: older `gallery.db` files are upgraded in place (new columns plus the albums tables), and existing images are kept.
16. **Hand detailer**: an optional "fix hands" toggle with its own denoise slider (default 0.5), plus a one-click ✋ button on gallery images. It uses Impact Pack's FaceDetailer with the hand_yolov8s bbox detector and runs after the face pass (decode → face → hands → save). Results are saved as kind `hands` (badge HAND). Limits: overlapping hands, hands holding objects and tiny hands are better fixed with Inpaint.

## v3 features
17. **Prompt translator**: a ✨ Translate button by the prompt box sends plain English to a local LLM (Ollama, default `qwen2.5:7b-instruct`, `POST /api/translate`). It returns Danbooru/Illustrious tags in a fixed order (count → characters with series qualifiers, e.g. `fern \(sousou no frieren\)` → appearance → pose → expression → scene → lighting → style), turns absences ("hands not visible") into a positive tag plus a negative, and can split a scene into a shared prompt + one prompt per character for Regions. Modal: original vs editable result, Replace / Append / Send to regions. Strict-JSON prompt with forgiving parsing; a clear message when Ollama isn't running. `/api/status` reports `ollama`.
18. **Regional prompting**: Left/Right, Left/Middle/Right and Top/Bottom layouts with an overlap slider (default 10%) and a strength per region. Core nodes only (ConditioningSetAreaPercentage + ConditioningCombine over the shared prompt). The main prompt becomes the "Shared scene"; region negatives are added to the main negative; LoRAs stay global. txt2img and img2img, SDXL families. Saved in `extra.regions`, shown in the lightbox and restored by Remix. Templates can carry region prompts (e.g. "Two characters by a campfire").
19. **Engine families**: a Family dropdown next to the Model picker (Auto / SDXL tags / SDXL v-pred (NoobAI) / Natural-language (Lumina 2)). Auto-detect by file name (`MODEL_FAMILIES` in config.py), per-model overrides in `model_families.json` (`GET/PUT /api/model_families`). Lumina 2 (Neta Lumina / NetaYume Lumina) uses `txt2img_lumina2.json` (UNETLoader + Gemma CLIPLoader + VAELoader, or one all-in-one checkpoint; ModelSamplingAuraFlow; EmptySD3LatentImage), adds the model's system prompt, disables quality tags, Regions and Pose, and warns about LoRA family mismatches.
20. **NoobAI v-pred switch**: the `sdxl_vpred` family inserts ModelSamplingDiscrete (v_prediction, zsnr) + RescaleCFG 0.7 after the LoRAs in every graph.

## Look: close to PixAI
- Dark theme (#0f1117 background, #1a1d27 panels, accent violet #8b5cf6 → pink #ec4899 gradient).
- Left sidebar: model, LoRAs, presets, aspect ratio, advanced settings.
- Top center: large prompt box with a gradient Generate button.
- Prompt bar: ✨ Translate next to Templates; with Regions on, the prompt becomes "Shared scene" with one box per region beside it.
- Main area: masonry card gallery with hover actions (favorite, remix, img2img, inpaint, fix face, fix hands, upscale, image→prompt, album, download, delete) and type badges (I2I / INP / FACE / HAND / 2×).
- Lightbox view showing image metadata.

## Package contents (to be written)
```
arrisa/
├── SETUP_GUIDE.md        # Phases 0–4, with exact steps for the RTX 5080
├── install_check.bat     # verifies driver, GPU, Python, ComfyUI
├── start_arrisa.bat      # launches ComfyUI + Arrisa, opens the browser
├── backend/
│   ├── server.py         # FastAPI: generate, img2img, inpaint, face, hands, upscale, queue, gallery, albums, presets, templates, translate, families
│   ├── comfy_client.py   # ComfyUI API wrapper + graph builders (regions, families)
│   ├── translator.py     # Ollama prompt translator (plain English -> tags / regions)
│   ├── families.py       # engine family detection + model_families.json overrides
│   ├── db.py             # SQLite gallery/history + albums (auto-migrating)
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── workflows/
│   ├── txt2img_lora.json # API-format graph with up to 4 chained LoRAs
│   ├── txt2img_lumina2.json  # Natural-language family (Neta Lumina / NetaYume Lumina)
│   ├── regions.json      # fragment: area-conditioned region prompts
│   ├── img2img.json
│   ├── inpaint.json
│   ├── face_detail.json
│   ├── hand_detail.json
│   ├── controlnet_pose.json  # fragment merged into the graph when Pose is on
│   ├── upscale.json
│   └── img2prompt.json
├── presets.json
├── templates.json
└── model_families.json   # per-model family overrides
```

## Build order
1. Workflow JSONs (API format)
2. Backend (ComfyUI client → DB → API routes)
3. Frontend (layout → generate → gallery → presets → upscale)
4. Launcher and check scripts
5. SETUP_GUIDE.md
6. Zip everything for handoff

## Starter model plan
- Checkpoint: an Illustrious XL fine-tune (e.g. a WAI-Illustrious-style or NoobAI-based model)
- Upscaler: 4x-UltraSharp or 4x-AnimeSharp
- Character LoRAs as needed (Frieren is generally known natively by Illustrious models)
