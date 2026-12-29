# CLAUDE.md: Arrisa project handoff

Read this first. It is the short version of what Arrisa is, how it fits together, and the rules for working on it.

## What it is
Arrisa is a private, offline, PixAI-style anime image generator for one person's home PC (Windows 11, RTX 5080 16 GB).
Arrisa is the interface and **ComfyUI** is the engine. It has no accounts, no cloud and no telemetry, and it binds to 127.0.0.1 only.
The owner is Jeremy. He likes to write prompts in natural-language sentences, so the translator and regions features exist to adapt that for tag-based models.

## How the pieces connect
```
browser (frontend/)  →  FastAPI backend (backend/server.py, port 7861)  →  ComfyUI (127.0.0.1:8188)
                                    ↓                                   ↘  Ollama (127.0.0.1:11434, optional prompt translator)
                         SQLite gallery (data/gallery.db) + images (data/images/)
```
- `backend/server.py`: API routes, a single-GPU job queue (one worker thread), image import, and the album endpoints.
- `backend/db.py`: SQLite schema and **migrations** (images, albums, image_albums). Schema version is in `SCHEMA_VERSION`.
- `backend/comfy_client.py`: builds ComfyUI API graphs from `workflows/*.json` and runs them.
- `backend/config.py`: all paths, ports and defaults. Edit paths here, not elsewhere.
- `backend/families.py` + `model_families.json`: model engine families (`sdxl`, `sdxl_vpred`, `lumina2`, `anima`, `anima_aesthetic`).
- `backend/translator.py`: plain English to Illustrious tags or regions through local Ollama.
- `frontend/`: `index.html`, `style.css` and `app.js`. Plain JS with no build step and no external dependencies.
- `workflows/`: ComfyUI API-format graphs. See `workflows/README.md` for node IDs the code relies on.
- `presets.json`, `templates.json`: user-editable content.

## Running it
- Start: `start_arrisa.bat` (creates `.venv`, installs `backend/requirements.txt`, opens http://127.0.0.1:7861)
- Stop: `stop_arrisa.bat`. Check the install: `install_check.bat`
- ComfyUI portable lives at `D:\AI\ComfyUI_windows_portable\`. The repo is cloned at `D:\AI\arrisa`.
- Setup and troubleshooting: `HOME_SETUP.html` / `HOME_SETUP.md`, then `SETUP_GUIDE.md`.

## Rules (important)
1. **Never delete, reset, recreate or "clean up" `data/`.** It holds the real gallery (`gallery.db`) and images. If a fix seems to need a fresh database, stop and ask.
2. **Database changes are migrations only.** Add columns the existing way (`MIGRATIONS` / `TABLE_MIGRATIONS` in `db.py`, applied in `init()`), bump `SCHEMA_VERSION`, and keep old rows working. Never drop or rebuild tables.
3. **Start with `git pull`, and commit small** after each change that works. Never force-push.
4. **Don't commit models or data.** `.gitignore` already blocks `data/`, `.venv/`, `*.safetensors`, `*.ckpt`, `*.pt`, `*.pth`, `*.gguf`, `*.db` and `*.zip`.
5. **Ask before installing anything** into the ComfyUI portable folder or its embedded Python (custom nodes, pip packages, CUDA/torch changes).
6. **Only `.safetensors` model files.** Don't suggest `.ckpt` or `.pt` downloads from unknown sources.
7. Keep everything **localhost-only** and the frontend **dependency-free** (no npm, no CDNs).
8. Ignore the `arrisa/` subfolder if it exists. It's a stale copy from an old unzip, it's gitignored, and it isn't the live code.

## Features (all built)
Generate with ratios, sizes, batches up to 8, up to 4 LoRAs and model families · prompt translator · regional prompting ·
image to prompt (WD14 + Florence-2) · presets and templates · img2img · inpaint with mask painter · face and hand detailers ·
ControlNet pose · 2× upscale · gallery with search, filters, favorites, remix, lightbox and zoom viewer · themes.

**Added Dec 9 2026 (schema v3):**
- **Import** (`POST /api/import`, one file per call). Takes PNG, JPG, WebP and GIF, saved as kind `imported` with an `imp_` file prefix.
  It checks for duplicates by sha256 (`images.hash`) and reads prompt and settings from A1111 `parameters` or ComfyUI `prompt` PNG text chunks.
  The image date is the import time, so new imports land on top. The file's own date is kept in `extra.file_date`. Images imported before Dec 22 2026 still use the file's date.
- **Album organizing:** `image_albums.position` holds the custom order. `albums.sort` is custom, newest, oldest or favorites. `albums.cover_id` is the chosen cover.
  Routes are `/api/albums/{id}/move`, `/order`, `/remove`, `/transfer` and `PATCH /api/albums/{id}`.
  Custom order applies **only inside albums**. The main gallery is always newest first, and that's deliberate.
- Frontend: ☑ Select (or Ctrl/Shift+click, or drag a box over the gallery; in Custom-order albums the box needs Select on), drag to reorder in album view, sort dropdown, import window, and drag-and-drop onto the gallery.
- **Preset groups** in the sidebar fold open and closed (Styles, Characters, Poses, and each pose group). They start closed, open ones are remembered in localStorage `arrisa.presetGroups`, and a closed heading shows the names of presets that are on.
- **Style groups (Dec 29 2026):** a style in `presets.json` can have a `group` (Expressions, Moods); it then shows under its own heading beside Styles, Characters and Poses (`#styleGroups`), which is how Jeremy wants it, not nested in Styles. No group means under Styles. The form calls it Folder.
  Inside a group the button drops a matching prefix ("Expression: Sly" shows as "Sly", `presetLabel` in `frontend/app.js`). The saved name stays whole, so image details and active presets are unaffected.
- **Hover buttons (Dec 27 2026):** a gallery card shows only Favorite, Album, Download and Delete on hover, on purpose (`card` in `frontend/app.js`). Every action is in the details view that opens on click (`.lbBtns` in `index.html`).
- **Notes icon:** 📝 at the bottom right of a gallery card (`hasNotes` in `frontend/app.js`). Imports show it once they have a prompt or a note; images made in Arrisa only when they have a note, because they always have a prompt.
- **Notes filter:** `#fNotes` in the filter bar (All / Has notes / No notes), sent as `notes=yes|no` to `/api/gallery`. The rule is `HAS_NOTES` in `backend/db.py` and must match `hasNotes` in `frontend/app.js`.
- **Find and replace:** Ctrl+H or the 🔁 Replace button (`#frBar`, `replaceInPrompt` in `frontend/app.js`). Changes the main prompt and the region boxes on screen, whole words only, any capitals, with Undo.
  It leaves the negative prompt, presets and saved images alone, on purpose.
- **Anima (Dec 27 2026):** Anima Base and Anima Aesthetic are two families with their own `quality_prefix`, `negative` and defaults in `config.FAMILIES`; file names are in `ANIMA`.
  Aesthetic must never get `score_` tags. Files in `models/diffusion_models` are recognised by `ANIMA_NAME` in `families.py`, which must not match "animagine" (SDXL).
  Anima remembers its own text encoder and VAE (`splitPrefs` in `frontend/app.js`). Regions and Pose are off. Txt2img was run on the real PC in ComfyUI; the other modes, face/hand fix and upscale were only tested against a simulated engine.
- **Remembered negative prompt (Dec 27 2026):** saved per model file in localStorage `arrisa.negatives` (`savedNegs` and friends in `frontend/app.js`). Only his own wording is stored; otherwise the family's built-in negative shows.
  Remix fills the box without saving; editing the box saves it. ↺ Reset (`#negReset`) erases the saved one for that model. Code that adds to the box must go through `setNegative`.
- **Presets in the details (Dec 28 2026):** the names of the presets that were on are saved in `extra.presets` (`activePresetNames` / `presetsSummary` in `frontend/app.js`, `Presets` in `backend/server.py`).
  Upscale and face/hand fix copies keep them. Older images have none. Remix turns presets off on purpose (their wording is already in the prompt), so a remixed image lists none unless they are turned on again.
- **Your prompt in the details (Dec 29 2026):** what he typed, without preset wording, is saved in `extra.typed` (`Typed` in `backend/server.py`) and shown above the full prompt, only when the two differ (`typedText` in `frontend/app.js`).
  Upscale and face/hand fix copies keep it. Older images show it only if their presets' current wording matches the saved prompt exactly; never show a guess.
  "Use this prompt" loads it with the same presets on (`remix(it, typed)`). Plain Remix still loads the full wording with presets off.
- **Preset forms (Dec 2026):** ＋ New adds a style, character or pose; Edit (`openPresetList` in `frontend/app.js`) lists them all, and clicking one opens the same form with Delete (asks first). `saveNewPreset` and `deletePreset` reread `presets.json` first, change only that preset, keep its LoRAs, ratio and tip, refuse duplicate names, and leave the presets that are on alone. The old JSON box is the "Edit as text (JSON)" button in the list.
- **Preset descriptions (Dec 29 2026):** a preset can have a `description`, one short plain line shown when hovering it (`presetHint` in `frontend/app.js`); without one, the start of its prompt shows. It never goes into a prompt or a saved image. ＋ New and Edit have a Description box. When adding a preset for Jeremy, write one. A pose's `tip` is separate.
- **Builds (Dec 29 2026):** Petite, Tall, Muscular, Shortest and Tallest (the last two are for pictures with two or more people, through ＋ Insert), styles with the group Builds, named "Build: ..." the same way as Moods and Expressions.
- **Insert for one character (Dec 29 2026):** presets whose wording says "the character" get a small ＋ on their button (`canInsert` in `frontend/app.js`). It asks for a name and copies the wording into the prompt box with that name in place of "the character", after the sentence the cursor was last in, or at the end.
  It goes into the region box he was last typing in when Regions is on. It never adds the preset's negative or changes the picture shape, and never guesses pronouns. A preset that is on is turned off when inserted, so its wording isn't used twice. The last five names are in localStorage `arrisa.insertNames`.
- **Model descriptions:** hover text for the model dropdown, plus a line under it showing the selected model's description. They live in `MODEL_NOTES` in `frontend/app.js`.
  Each one is matched by a regex against the model file name, and the **first match wins**, so specific patterns (e.g. noob + vpred) must come before general ones (noob).
  When Jeremy says "update X's description", edit the text there. Unmatched models fall back to a generic note based on their engine family.
  The Album filter now has an "Album:" label, and the 📁 Albums window opens an album from its Open button, cover or image count.

## Status / what's NOT verified yet
- Everything has been tested against a **simulated** engine: graph builders, database, routes and UI. The Dec 9 features were also click-tested in a browser with a fake backend.
- **The first real run on the RTX 5080 hasn't happened yet.** Expect small fixes, because third-party ComfyUI node class names and model file names are unconfirmed.
  When something fails, check the ComfyUI console for the missing node or model first, then match the names in `workflows/*.json` or `config.py`.

## Working style
- Explain changes in plain language. Jeremy is learning Git and Python as he goes.
- Make the smallest change that fixes the problem, and say which files changed.
- After a change, tell him the exact commit commands to run:
  `git add .` → `git commit -m "..."` → `git push`
