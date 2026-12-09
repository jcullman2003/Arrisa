# ✦ Arrisa

A private, offline, PixAI-style anime image generator for a home PC.
Arrisa is the interface; **ComfyUI** is the engine underneath. It has no accounts, no credits and no cloud. Prompts and images stay on your machine.

---

## Start here

| If you are… | Open this |
|---|---|
| Setting up a new PC for the first time | **[HOME_SETUP.html](HOME_SETUP.html)**: a browser checklist with copy buttons (download it, then open it). The short version is [HOME_SETUP.md](HOME_SETUP.md). |
| Installing ComfyUI, models and add-ons | **[SETUP_GUIDE.md](SETUP_GUIDE.md)**: Phases 0–5, with troubleshooting tables |
| Just wanting to see the interface | **[arrisa_preview.html](arrisa_preview.html)**: a clickable demo with a fake engine (download and open) |
| Looking for the design and feature list | [ARRISA_BLUEPRINT.md](ARRISA_BLUEPRINT.md) |

---

## Requirements

- **Windows 11**
- **NVIDIA GPU**, built for the **RTX 5080 16 GB**. It needs a ComfyUI build with **CUDA 12.8+** for the 50-series.
- **Python 3.11+**, with "Add to PATH" ticked during install
- **ComfyUI Windows portable** at `D:\AI\ComfyUI_windows_portable\`
- At least one **Illustrious / NoobAI / Lumina 2** model
- Optional: **Ollama**, for the prompt translator

---

## Daily use

| Task | How |
|---|---|
| Start | Double-click `start_arrisa.bat`. It opens `http://127.0.0.1:7861` |
| Stop (to free the GPU) | Double-click `stop_arrisa.bat` |
| Check the install | Double-click `install_check.bat` and look for **ALL GOOD** |
| Get updates | `cd D:\AI\arrisa` then `git pull` |
| Add a model or LoRA | Drop the `.safetensors` file into the right `ComfyUI\models\` folder, then refresh Arrisa |

Everything binds to **127.0.0.1 only**, so nothing on the network can reach it.

---

## Features

**Generate**
- Prompt and negative prompt, quality tags, seed, steps, CFG, sampler
- Portrait / Landscape / Square tabs, 5 ratios each, with S / M / L / XL sizes
- Batch 1–8 with a live queue
- Model picker with families: SDXL tags, SDXL v-pred (NoobAI), Natural-language (Lumina 2)
- Up to 4 stacked LoRAs with strength sliders

**Prompt help**
- ✨ **Translator**: plain English to Illustrious tags (local Ollama), or split into regions
- **Regional prompting**: Left/Right, Left/Middle/Right or Top/Bottom, plus a shared scene
- **Image → Prompt**: WD14 tags and/or a Florence-2 description
- **Presets**: styles, characters, and 20 poses (10 yoga, 10 general)
- **Templates** with `{placeholders}`

**Edit and fix**
- Image → Image (denoise slider)
- Inpainting with a mask painter
- Face detailer and hand detailer
- ControlNet pose (OpenPose)
- Upscale 2×

**Gallery**
- Searchable history with full settings, favorites, albums, and filters by model, type or album
- **Import** images from your PC: files, whole folders, or drag-and-drop onto the gallery. Copies are saved, duplicates are skipped, and prompts and settings are read from ComfyUI / A1111 PNGs
- **Organize albums**: drag to rearrange, sort (Custom / Newest / Oldest / Favorites first), choose a cover, and select several images to add, move, send to the top or bottom, or remove
- Remix: reload any image's exact settings
- Lightbox with ← → browsing, plus a full-screen viewer with zoom and pan

**Look**
- Dark, Light, six pastels, a custom color, or your own background image

---

## Folder layout

```
arrisa/
├── backend/         FastAPI server, ComfyUI client, gallery DB, translator, model families
├── frontend/        index.html, style.css, app.js (no external dependencies)
├── workflows/       ComfyUI API-format graphs + README
├── presets.json     styles, characters, poses
├── templates.json   reusable prompts
├── model_families.json
├── install_check.bat · start_arrisa.bat · stop_arrisa.bat
├── SETUP_GUIDE.md · HOME_SETUP.html · HOME_SETUP.md · ARRISA_BLUEPRINT.md
└── arrisa_preview.html
```

The `data/` (images and `gallery.db`) and `.venv/` folders are created on first run and are **never committed**. See `.gitignore`.

---

## Status

- All features are built and tested against a simulated engine (workflow graphs, database, server routes and interface).
- **First real run on the RTX 5080 is still to come.** Expect small fixes: third-party node names and model file names are unconfirmed until then.

---

## Notes

- **Back up `data/`** (your images and gallery) and your `presets.json` / `templates.json` edits now and then.
- **Only use `.safetensors` model files.** `.ckpt` and `.pt` files from unknown sources can contain code.
- This is a private, personal project. Generated images and any LoRAs of existing characters are for personal use only.
