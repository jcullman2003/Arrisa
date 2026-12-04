# Project Arrisa: Setup Guide

From a freshly built PC to your first image. Do the steps in order and don't skip Phase 0.

Target: Windows 11, RTX 5080 16 GB. Time: about 1–2 hours, mostly waiting on downloads.

---

## Phase 0: Prep the PC

1. **Update Windows.** Settings → Windows Update → install everything → reboot.
2. **Install the NVIDIA driver.** Get the latest **Game Ready** or **Studio** driver for the RTX 5080 from nvidia.com (or the NVIDIA App). Reboot.
   - Check it: open Command Prompt, run `nvidia-smi`. You should see the RTX 5080 and about 16 GB of memory.
3. **Install 7-Zip** (7-zip.org). It's needed to extract ComfyUI.
4. **Install Python 3.11 or newer** (python.org). This one is for Arrisa's backend.
   - On the first installer screen, tick **"Add python.exe to PATH"**.
5. **Make the folders** on your 2 TB drive:
   ```
   D:\AI\
   D:\AI\Arrisa\        <- the Arrisa package goes here
   ```
   *(If your big drive isn't D:, use its letter everywhere below and update the `COMFY_DIR` line at the top of the three .bat files.)*

## Phase 1: Install ComfyUI

1. Go to the ComfyUI GitHub releases page (github.com/comfyanonymous/ComfyUI → Releases).
2. Download the newest **Windows portable for NVIDIA** build, the `.7z` file.
   - **RTX 50-series:** use a recent release built with **CUDA 12.8 or newer** (the release notes say which). Older builds and old guides will give "no kernel image" CUDA errors on the 5080.
3. Extract it to `D:\AI\`. You should end up with:
   ```
   D:\AI\ComfyUI_windows_portable\
       ComfyUI\
       python_embeded\
       run_nvidia_gpu.bat
   ```
4. Double-click `run_nvidia_gpu.bat`. A browser tab opens at `http://127.0.0.1:8188`. If it loads without red errors in the console window, the engine is working. Close it.
5. **Optional, recommended: ComfyUI-Manager**, for adding and updating extensions. Newer ComfyUI builds include it. If yours doesn't, follow the install steps in the ComfyUI-Manager GitHub README.

## Phase 2: Download models

All models go under `D:\AI\ComfyUI_windows_portable\ComfyUI\models\`.

| What | Where it goes | Notes |
|---|---|---|
| **Checkpoint** (the main model) | `models\checkpoints\` | An **Illustrious XL fine-tune**, e.g. WAI-Illustrious or a NoobAI-based model, from Civitai or Hugging Face. `.safetensors`, about 6–7 GB. |
| **Upscaler** | `models\upscale_models\` | **4x-AnimeSharp** or **4x-UltraSharp** (OpenModelDB). If you pick UltraSharp, change the upscaler in Arrisa's Advanced drawer. |
| **LoRAs** (optional) | `models\loras\` | Character or style add-ons, 50–200 MB each. Check the model card says it's for **Illustrious/SDXL**, not SD 1.5. |

Tips:
- Only download **`.safetensors`** files. Avoid `.ckpt` and `.pt` from unknown sources, since they can contain code.
- Read each model card's **recommended settings** (sampler, CFG, quality tags). Arrisa's defaults (28 steps, CFG 5.5, euler_ancestral) suit most Illustrious models.
- If a model card says it needs a separate VAE, put it in `models\vae\`. Most Illustrious models have one built in.


### Image → Prompt (custom nodes)
Arrisa's Image → Prompt feature needs three ComfyUI custom node packs. Install them from **ComfyUI-Manager → Custom Nodes Manager**, then restart ComfyUI:
- **ComfyUI-WD14-Tagger** (pythongosssss): booru tags. Downloads `wd-eva02-large-tagger-v3` (~300 MB) on first use.
- **ComfyUI-Florence2** (kijai): natural-language descriptions. Downloads `Florence-2-large` (~1.5 GB) on first use.
- **ComfyUI-Custom-Scripts** (pythongosssss): provides the text output node.

The first Image → Prompt run is slow because the models download once. After that it's offline and takes about 1–3 seconds.

### Face detailer, Hand detailer and Pose (custom nodes + models)
Install these from **ComfyUI-Manager → Custom Nodes Manager**, then restart ComfyUI:
- **ComfyUI-Impact-Pack** (ltdrdata): provides the `FaceDetailer` node (the Hand detailer uses the same node with a hand detector).
- **ComfyUI-Impact-Subpack** (ltdrdata): provides `UltralyticsDetectorProvider`, the face and hand finder. Newer Impact Pack versions moved it here, so you need both.
- **comfyui_controlnet_aux** (Fannovel16): provides the `OpenposePreprocessor` that turns a reference photo into a pose skeleton. It downloads its pose models (~200 MB) on first use.

Then download three models:

| What | Where it goes | Notes |
|---|---|---|
| **Face detector** `face_yolov8m.pt` | `models\ultralytics\bbox\` | From the Bingsu/adetailer page on Hugging Face. Impact Subpack only loads files listed in its model whitelist, and `face_yolov8m.pt` is on that list. Create the folders if they don't exist. |
| **Hand detector** `hand_yolov8s.pt` | `models\ultralytics\bbox\` | Same Bingsu/adetailer page on Hugging Face, same folder as the face detector (full path `ComfyUI\models\ultralytics\bbox\hand_yolov8s.pt`). Also on the Impact Subpack whitelist. About 22 MB. |
| **OpenPose ControlNet** for SDXL/Illustrious | `models\controlnet\` | For Illustrious/NoobAI checkpoints, use **NoobAI-XL OpenPose ControlNet** (Laxhar). For general SDXL, use **xinsir controlnet-openpose-sdxl-1.0**: rename `diffusion_pytorch_model.safetensors` to something like `xinsir_openpose_sdxl.safetensors`. Keep "pose" in the file name so Arrisa picks it automatically. **SD 1.5 ControlNets won't work.** |

Arrisa checks for these nodes when it starts. If they're missing, the sidebar shows a yellow warning under **Pose**, **Face detailer** or **Hand detailer** (the hand warning also appears when `hand_yolov8s.pt` is missing).

### Prompt translator: Ollama (optional, recommended)
The **✨ Translate** button turns a plain-English description into Danbooru tags for Illustrious/NoobAI models. It uses a small language model that runs on your PC through **Ollama**. Nothing is sent anywhere.

1. Download **Ollama for Windows** from ollama.com and run the installer. It starts automatically and sits in the system tray (the llama icon). It listens on `http://127.0.0.1:11434`, localhost only.
2. Open Command Prompt and download the translator model (about 4.7 GB):
   ```
   ollama pull qwen2.5:7b-instruct
   ```
3. Test it: `ollama run qwen2.5:7b-instruct "say hi"`. Type `/bye` to leave.
4. Want a different model? Pull it (for example `ollama pull llama3.1:8b`), then type its name in the **Model** box of the Translate window (Arrisa remembers it), or change `TRANSLATOR["model"]` in `backend\config.py`.

**VRAM:** Ollama runs on the GPU too, so it shares the 5080's 16 GB with ComfyUI. A 7B model takes about 5–6 GB while it's loaded. Arrisa asks Ollama to unload it 2 minutes after the last translation (`TRANSLATOR["keep_alive"]` in `config.py`; `"0"` unloads straight away). If ComfyUI reports **out of memory** right after translating, wait a moment, quit Ollama from the tray icon, or switch to a smaller model such as `qwen2.5:3b-instruct`.

**Privacy:** don't set the `OLLAMA_HOST` environment variable to `0.0.0.0`; that would open Ollama to your network. If you don't want Ollama running all the time, untick it in Task Manager → Startup apps and start it from the Start menu when you need it.

### Natural-language models: Neta Lumina / NetaYume Lumina (optional)
Arrisa can also drive **Lumina 2** based anime models (Neta Lumina, NetaYume Lumina). They understand whole sentences, so you can prompt them in your own prose style. They need a **recent ComfyUI** (built-in Lumina 2 support).

File names and packaging change between releases, so **check the model page (Hugging Face or Civitai) for the current file names and which text encoder and VAE it needs.** They come in two layouts:

| Layout | File | Where it goes |
|---|---|---|
| **All-in-one** (one file) | the model, e.g. `netaYumeLumina_….safetensors` | `models\checkpoints\` |
| **Split files** | the diffusion model, e.g. `neta-lumina-….safetensors` | `models\diffusion_models\` |
| | the text encoder (Gemma 2 2B), usually `gemma_2_2b_fp16.safetensors` | `models\text_encoders\` |
| | the VAE, usually `ae.safetensors` (the Flux VAE) | `models\vae\` |

Then in Arrisa:
1. Pick the model in **Model**. Split-file models are listed under "Diffusion models (split files)", and two extra boxes appear for the **text encoder** and **VAE**.
2. The **Family** dropdown next to the model should say **Auto (Natural-language (Lumina 2))**. Auto-detect looks for "lumina" or "neta" in the file name. If yours is named differently, pick **Natural-language (Lumina 2)** yourself; Arrisa remembers it per model in `model_families.json`.
3. Write plain sentences. Arrisa switches to ~30 steps, CFG 4.5, `res_multistep`, adds the model's system prompt in front of your text, uses a natural-language negative and turns quality tags off. Check the model page's recommended settings: if it suggests a different sampler, shift (`LUMINA2["shift"]`, 4–6) or system prompt (`LUMINA2["prompt_prefix"]`), change them in `backend\config.py`.
4. **LoRAs must match the family.** SDXL/Illustrious LoRAs don't work on Lumina models and vice versa; Arrisa warns when a LoRA name looks wrong.
5. Not available for Lumina 2: **Regions** and **Pose (ControlNet)** (greyed out). Image → Image, Inpaint, Upscale and the face/hand fixes work; the face/hand fixes are experimental on this family.

### NoobAI v-pred checkpoints
Some NoobAI-XL checkpoints are trained with **v-prediction** instead of the usual noise prediction. Loaded like a normal SDXL model they give grey, washed-out or burnt images. The **SDXL v-pred (NoobAI)** family fixes that: Arrisa adds `ModelSamplingDiscrete` (v_prediction, zsnr) after the LoRAs plus `RescaleCFG` 0.7 to stop over-saturation, and switches to CFG 4.5 and the `euler` sampler.
- File names containing `vpred`, `v-pred` or `v_pred` are detected automatically. Otherwise pick **SDXL v-pred (NoobAI)** in the Family dropdown.
- Only use it for models whose page says "v-prediction" or "v-pred". Normal (eps) Illustrious/NoobAI models stay on **SDXL tags**.
- Good range: CFG 3.5–5, 28–35 steps, `euler`. Regions, Pose and every other feature work as usual.

## Phase 3: Install Arrisa

1. Copy the Arrisa package into `D:\AI\Arrisa\`. It should look like this:
   ```
   D:\AI\Arrisa\
       backend\  frontend\  workflows\
       presets.json  templates.json  model_families.json  SETUP_GUIDE.md
       install_check.bat  start_arrisa.bat  stop_arrisa.bat
   ```
2. If ComfyUI is **not** at `D:\AI\ComfyUI_windows_portable`, open each `.bat` in Notepad and fix the `COMFY_DIR` line at the top.
3. Double-click **`install_check.bat`**. It checks your driver, GPU, CUDA, models and files, and installs the backend's packages.
4. Keep going until it says **ALL GOOD**. Fixes for the common failures:

| FAIL line | Fix |
|---|---|
| nvidia-smi not found | Reinstall the NVIDIA driver and reboot. |
| ComfyUI not found | Wrong `COMFY_DIR` path in the .bat file. |
| GPU not visible / old CUDA | Your ComfyUI build is too old for the 50-series. Download the newest portable build. |
| No checkpoints | Put a `.safetensors` model in `models\checkpoints\`. |
| Python not found | Reinstall Python and tick "Add to PATH". Then open a new Command Prompt window. |
| WARN no ControlNet models | Pose won't work until you add an SDXL/Illustrious OpenPose ControlNet to `models\controlnet\`. Everything else still works. |
| WARN face_yolov8m.pt missing | Face detailer won't work. Put the file in `models\ultralytics\bbox\`. |
| WARN hand_yolov8s.pt missing | Hand detailer won't work. Put the file in `models\ultralytics\bbox\`. |
| WARN Ollama not reachable | Only the ✨ Translate button needs it. Install/start Ollama (Phase 2) or ignore. |
| INFO 0 diffusion models / text encoders | Fine unless you use split-file Lumina 2 models (Phase 2). |

## Phase 4: First launch and first image

1. Double-click **`start_arrisa.bat`**. Two minimized windows start (ComfyUI Engine and Arrisa Backend), and your browser opens `http://127.0.0.1:7861`.
   - The first launch can take 1–2 minutes.
2. Check that the sidebar says **● Engine online** in green.
3. Pick your checkpoint in **Model**.
4. Click the **Frieren** character preset and type:
   `sitting by a campfire at night in a quiet forest, soft warm firelight, stars overhead`
5. Choose **Portrait**, leave Batch at 1, and click **Generate**. The first image takes longer because the model has to load into GPU memory. After that, expect a few seconds per image.
6. Try the other features: hover a card → **↻ Remix**, **⤢ Upscale**, **☆ Favorite**. Search the gallery for "campfire".
7. Try the v2 tools:
   - **⇄ Image → Image:** hover a card and click ⇄ (or use the **Image → Image** tab to upload one). Set **Denoise** to about 0.5 and change the prompt, e.g. add `snowy night`. Then click **Transform**.
   - **🖌 Inpaint:** hover a card and click 🖌. Paint over the hands or the face, describe what should be there, then click **Inpaint**. **Blend** keeps the original colors. **Fill** draws brand-new content.
   - **☺ Fix face:** click it on any card, or switch on **Face detailer** in the sidebar so every new image gets the fix.
   - **✋ Fix hands:** same idea for hands. Click ✋ on a card, or switch on **Hand detailer** so every new image gets it (it runs after the face fix when both are on). Denoise 0.4–0.6 works best. It can't fix everything: hands that overlap each other, hands holding objects, and very small hands are often missed or come out wrong. For those, use 🖌 Inpaint on the hand.
   - **Pose:** switch on **Pose (ControlNet)**, drop in a photo of the pose you want, then Generate. Strength 0.6–0.9 is a good range.
   - **📋 Templates:** pick "Character in a scene", fill in the fields, then click **Insert at cursor**.
   - **📁 Albums:** click **📁 Albums** above the gallery to create one, then use 📁 on any card. Pick the album in the filter dropdown to see only its images.
8. Try the v3 tools:
   - **✨ Translate:** write a sentence such as `Fern from Frieren sitting on a log at night, smiling, her hands not visible, seen from a low angle` and click **✨ Translate**. The left side shows your text, the right side the tags (edit them if you like). **Replace** swaps your prompt for the tags, **Append** adds them at the end. Absences like "hands not visible" become a positive tag (`hands out of frame`) plus a negative (`hands`). Select part of the prompt first to translate only that part.
   - **Regions:** see "Regional prompting" below.
   - **Family:** pick a Lumina or v-pred model and watch the Family dropdown and settings change (see Phase 2).

## Regional prompting (two or three characters)
One prompt has trouble keeping two characters apart: hair colours and outfits "bleed" between them. **Regions** gives each part of the image its own prompt, while the main prompt becomes the **shared scene** that covers the whole picture.

1. Switch on **Regions** in the sidebar and pick a layout: **Left · Right**, **L · M · R** (three characters) or **Top · Bottom**.
2. **Overlap** (default 10%) is how far each area reaches into its neighbour so the seam blends. 5–15% is a good range.
3. The prompt box now shows **🌄 Shared scene** plus one box per region. Each region box has its own **strength** slider (×1.00) and an optional region negative (it's added to the main negative, since negatives can't be per area).
4. Use a **landscape** size (3:2 or 16:9) for side-by-side characters, portrait for Top · Bottom.

**Example: Frieren and Fern by a campfire** (Left · Right, overlap 10%, Landscape 3:2):

| Box | Prompt |
|---|---|
| Shared scene | `2girls, sitting next to each other, arm hug, campfire, night, forest, starry sky, firelight, warm lighting, cowboy shot` |
| ◧ Left | `frieren, sousou no frieren, holding book, open book, reading` |
| ◨ Right | `fern \(sousou no frieren\), sousou no frieren, hugging arm, smile` |

Faster ways to get there: **✨ Translate → Split into regions** writes all three boxes from one sentence (then **Send to regions**), and **📋 Templates → Two characters by a campfire** fills them with placeholders you can change.

Tips:
- **Put interactions like arm hugs in the shared prompt; for exact contact use Pose (ControlNet) with a 2-person reference.** Regions decide *who is where*, not exactly how they touch.
- Put the count tag (`2girls`, `1girl, 1boy`) in the shared prompt, and each character's name, look and own pose in their region.
- A character keeps leaking into the other side: raise that region's strength to 1.2–1.4, lower the overlap, or use a wider image.
- **LoRAs apply to the whole image**, not to one region. Two character LoRAs at once will still mix; prefer characters the model knows by name.
- The face/hand fixes use the shared prompt, so keep their denoise at 0.3–0.35 to avoid swapping faces.
- Regions work with Text → Image and Image → Image (not Inpaint), on SDXL and SDXL v-pred models (not Lumina 2). The lightbox lists each region, and ↻ Remix restores them.

**Make a desktop shortcut:** right-click `start_arrisa.bat` → Show more options → Send to → Desktop (create shortcut). Rename it "Arrisa".

**Shut down:** run `stop_arrisa.bat` to free the GPU before gaming.

## Phase 5: Keep it private

- Everything listens on **127.0.0.1 only**. Never add `--listen 0.0.0.0` to the launch command, because that would open it to your network.
- **Optional extra lock:** Windows Firewall → Advanced settings → Inbound Rules → New Rule → Port → TCP `8188, 7861` → **Block** → all profiles.
- Your images, gallery and albums live in `D:\AI\Arrisa\data\`, and nothing gets uploaded. **Back up that folder** (plus `presets.json`, `templates.json` and `model_families.json`) now and then.
- The translator (Ollama) also runs locally on `127.0.0.1:11434`. Add `11434` to the optional firewall block rule above if you like.
- After setup, nothing needs the internet. You only need it to download new models or update.

## Day-to-day reference

| Task | How |
|---|---|
| Add a model or LoRA | Drop the file in the right `models\` folder, then refresh Arrisa. |
| Add a character or style preset | Sidebar → Presets → **Edit** (JSON), or edit `presets.json`. |
| Add a prompt template | **📋 Templates** → **+ New template**. Use `{name}` for fields and `{name=default}` for a field with a default value. Templates are saved in `templates.json`. |
| Recreate an image exactly | **Remix** it. The seed is locked, so set Seed to -1 for new variations. |
| Images look washed out or broken | Check the model card's settings. Try CFG 4–7 and confirm the LoRA is for SDXL/Illustrious. |
| "Out of memory" | Lower the batch size, use a smaller size, or stack fewer LoRAs. |
| Update ComfyUI | Run `update\update_comfyui.bat` in the ComfyUI folder, or use ComfyUI-Manager. |
| Image → Prompt fails | Check the three custom node packs are installed (Phase 2), then restart ComfyUI. |
| Image → Image looks identical / ignores the prompt | Raise Denoise (0.6–0.75). If it drifts too far from the source, lower it. |
| Inpaint leaves a visible seam or a blurry patch | Raise **Grow mask** (12–24), paint a little past the edges, or switch to **Fill** for new objects. |
| Inpaint error about the mask size | The mask must match the image size. Re-open 🖌 and repaint (Arrisa sizes it automatically). |
| Fix face does nothing | No face was found (common for tiny or side-on faces). Use 🖌 Inpaint on the face instead. |
| Fix face changes the character too much | Lower its Denoise to 0.25–0.35. |
| Face detailer error "FaceDetailer" / "UltralyticsDetectorProvider" not found | Install **ComfyUI-Impact-Pack** and **ComfyUI-Impact-Subpack**, then restart ComfyUI. |
| Face detailer error about `face_yolov8m.pt` | The file must be at `models\ultralytics\bbox\face_yolov8m.pt`. |
| Fix hands does nothing | No hand was found. Tiny hands, hands in gloves or hands hidden behind objects are often missed. Use 🖌 Inpaint on the hand instead. |
| Fix hands makes fingers worse or merges two hands | Overlapping hands and hands holding things (cups, swords, phones) confuse the detector. Lower its Denoise to 0.3–0.4, or Inpaint that area. |
| Fix hands changes the pose or sleeve too much | Lower its Denoise to 0.3–0.4. |
| Hand detailer error about `hand_yolov8s.pt` | The file must be at `models\ultralytics\bbox\hand_yolov8s.pt` (download it from Bingsu/adetailer on Hugging Face). Restart ComfyUI after adding it. |
| Pose error "OpenposePreprocessor" not found | Install **comfyui_controlnet_aux** and restart. The first run downloads the pose models. |
| Pose is ignored or the image turns to noise | Use an **SDXL/Illustrious** OpenPose ControlNet, not SD 1.5. Strength 0.6–0.9. If your upload already is a skeleton, untick **Detect pose**. |
| A custom node was renamed after an update | ComfyUI's error names the node. Update its `class_type` in `workflows\*.json` (see `workflows\README.md`). |
| Pose preset gives the wrong pose | Click the pose chip, then turn on Pose (ControlNet) with a reference photo. Edit the pose's tags under Presets → Edit. |
| Changed drives | Update `COMFY_DIR` in the three .bat files. Arrisa's own paths are relative, so nothing else changes. |
| Upgraded the GPU | Install the latest driver, then rerun `install_check.bat`. |
| ✨ Translate says "Ollama isn't running" | Start Ollama from the Start menu (tray icon appears), or install it (Phase 2). The sidebar line under the engine status shows whether the translator is ready. |
| Translate says "doesn't have the model" | Run `ollama pull <name>` with the name shown, or type a model you already have in the Translate window's Model box (`ollama list` shows them). |
| First translation is slow | The model loads into memory first (10–30 s). Later ones take a few seconds until it unloads again. |
| Out of memory right after translating | Ollama is still holding VRAM. Wait 2 minutes, quit Ollama from the tray, set `TRANSLATOR["keep_alive"]` to `"0"`, or use a smaller model (`qwen2.5:3b-instruct`). |
| Translation adds or drops details | Edit the tags before using them, translate again, or try a bigger model. Arrisa asks the model to stay faithful but small models slip. |
| Regions: both characters look the same | Make sure each region names its character and the shared prompt has the count tag (`2girls`). Raise the region strengths to 1.2–1.4 and use a landscape size. |
| Regions: a third person appears in the middle | Lower the overlap (5%), add `3girls, multiple girls` to the negative, or switch to Pose with a 2-person reference. |
| Regions toggle is greyed out | The current model's family is Lumina 2, or you're in Inpaint mode. |
| Lumina model: "lumina2" / "ModelSamplingAuraFlow" not found | ComfyUI is too old. Update it (`update\update_comfyui.bat`). |
| Lumina model: value not in list (unet_name / clip_name / vae_name) | The file is in the wrong folder or has a different name. Split files: diffusion model in `models\diffusion_models`, Gemma in `models\text_encoders`, `ae.safetensors` in `models\vae`. Pick the right ones in the sidebar boxes. |
| Lumina model gives noise, black or garbled images | Wrong family or wrong text encoder/VAE. Check the Family dropdown says Natural-language (Lumina 2) and the files match the model page. |
| Grey, washed-out or burnt images from a NoobAI model | It's a v-pred model: pick **SDXL v-pred (NoobAI)** in the Family dropdown. If a normal model looks burnt after you set v-pred, set it back to Auto. |
| A LoRA errors or does nothing on a Lumina model | LoRAs must be made for the same family. Use Lumina 2 / Neta LoRAs only. |
| "Add quality tags" is greyed out | Natural-language models don't use quality tags. |

## Testing the workflows without Arrisa

If something breaks and you want to know whether it's the engine or the app, see `workflows\README.md`. It explains how to load the workflow JSONs straight into ComfyUI.
