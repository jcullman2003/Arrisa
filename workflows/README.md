# Arrisa workflows (ComfyUI API format)

All generation graphs share the same node ids for the common part, so the backend fills them the same way:
`1` checkpoint (or `60`–`62` split loaders), `2`–`5` LoRA slots, `12` clip skip 2 (SDXL only), `6` positive, `7` negative, `9` KSampler, `10` decode, `11` save.
Unused LoRA slots are removed by the backend, which rewires the chain around them.

## txt2img_lora.json
Checkpoint -> 4 chained LoRA slots -> clip skip 2 -> prompts -> KSampler -> Save.
Arrisa's backend fills in: ckpt_name, prompts, width/height, batch_size, seed, steps, cfg, sampler.
Defaults for Illustrious: 28 steps, CFG 5.5, euler_ancestral, 832x1216 portrait.

## img2img.json  (Image → Image)
Source image (`13`) -> ImageScaleToTotalPixels ~1 MP (`14`, keeps the aspect ratio) -> VAEEncode (`15`) -> KSampler with **denoise** (default 0.6) -> Save.
Lower denoise = closer to the source; 0.3–0.5 restyles, 0.6–0.75 redraws, 0.8+ only keeps the rough layout.

## inpaint.json  (Inpaint)
Source image (`13`) + mask (`16`, LoadImageMask on the red channel: white = repaint) -> GrowMask (`17`, default 8 px, tapered)
-> VAEEncode (`15`) -> SetLatentNoiseMask (`18`) -> KSampler (denoise 0.9) -> decode -> ImageCompositeMasked (`19`) pastes the result back
into the original so pixels outside the mask stay identical -> Save.
**Fill mode:** the backend swaps `15`+`18` for one `VAEEncodeForInpaint` node (grow_mask_by) and forces denoise 1.0. Use it to add brand-new
things; Blend (default) keeps the original colours under the mask.
The mask must be the same size as the image (Arrisa's mask painter does this). Inpaint keeps the source size, no resizing.

## face_detail.json  (Face detailer)
Source image (`13`) -> **FaceDetailer** (`21`, Impact Pack) with **UltralyticsDetectorProvider** (`20`, Impact Subpack) loading
`bbox/face_yolov8m.pt` -> Save. Settings live in `config.py` → `FACE` (guide size 768, denoise 0.4, 20 steps).
When "Fix faces" is on for a generation, the backend copies nodes `20` and `21` into that graph between decode and Save.

## hand_detail.json  (Hand detailer)
Same structure as face_detail.json: source image (`13`) -> **FaceDetailer** (`23`, Impact Pack) with **UltralyticsDetectorProvider** (`22`)
loading `bbox/hand_yolov8s.pt` -> Save. Settings live in `config.py` → `HAND` (guide size 512, bbox threshold 0.4, crop factor 3.0,
dilation 10, denoise 0.5, 20 steps). The node ids differ from the face file (`22`/`23` vs `20`/`21`) so both can sit in one graph:
when "Fix hands" is on, the backend copies `22` and `23` in after the face pass, giving decode -> face -> hands -> Save.

## controlnet_pose.json  (fragment, not a full workflow)
Nodes `30` LoadImage (pose reference) -> `31` **OpenposePreprocessor** (comfyui_controlnet_aux) -> `33` **ControlNetApplyAdvanced**
with `32` ControlNetLoader. When Pose is on, the backend merges these nodes into txt2img / img2img / inpaint and rewires KSampler's
positive/negative through `33`. "Detect pose" off = the upload already is a skeleton, so `31` is removed.
`scale_stick_for_xinsr_cn` is switched on automatically when the ControlNet file name contains "xinsir".
To test it in ComfyUI, paste these four nodes into txt2img_lora.json by hand and wire `33` into the KSampler.

## regions.json  (fragment: regional prompting, core nodes only)
Per region: `CLIPTextEncode` (`40`–`42`) -> **ConditioningSetAreaPercentage** (`43`–`45`, x / y / width / height as fractions of the
image, plus strength) -> **ConditioningCombine** (`46`–`48`) chained onto the shared prompt `6`, which still covers the whole image.
The last combine replaces KSampler `9`'s positive. The file holds a 2-region Left/Right example; the backend uses nodes `40`, `43`
and `46` as templates and writes one set per region (empty regions are skipped, ids stay fixed per position).
Layouts: Left/Right, Left/Middle/Right, Top/Bottom. Each area is widened by half the **overlap** (default 10%) on each inner edge,
e.g. Left/Right at 10% = left 0–55%, right 45–100%. Regions are added before ControlNet, so the pose applies to the combined
conditioning. Region negatives are simply appended to `7` (area-limited negatives aren't worth the complexity). LoRAs stay global.
Regions run on txt2img and img2img, SDXL and SDXL v-pred families. To try it in ComfyUI, paste the six nodes into
txt2img_lora.json and wire `47` into the KSampler's positive.

## txt2img_lumina2.json  (Natural-language family: Neta Lumina / NetaYume Lumina)
`60` **UNETLoader** (models/diffusion_models) + `61` **CLIPLoader** (type `lumina2`, Gemma 2 2B in models/text_encoders) + `62`
**VAELoader** (`ae.safetensors`) -> LoRA slots `2`–`5` -> `63` **ModelSamplingAuraFlow** (shift 6) -> prompts `6`/`7` (no clip skip)
-> `8` **EmptySD3LatentImage** -> KSampler `9` (30 steps, CFG 4.5, `res_multistep`, `simple`) -> decode `10` -> Save `11`.
For an all-in-one checkpoint the backend swaps `60`–`62` for a `1` CheckpointLoaderSimple and rewires every link.
The positive and negative start with the Neta system prompt (`LUMINA2["prompt_prefix"]` / `["negative_prefix"]` in config.py).
img2img, inpaint, face/hand fix and upscale for this family reuse the SDXL graphs: the backend swaps the loader, deletes clip skip
`12` and inserts `63`. ControlNet and Regions are not used for this family.
**File names, sampler and shift are the published defaults at the time of writing: check your model's page.**

## txt2img_anima.json  (Anima Base / Anima Aesthetic)
`60` **UNETLoader** + `61` **CLIPLoader** (type `stable_diffusion`, `qwen_3_06b_base.safetensors`) + `62` **VAELoader**
(`qwen_image_vae.safetensors`) -> LoRA slots `2`–`5` -> prompts `6`/`7` (no clip skip) -> `8` **EmptyLatentImage** -> KSampler `9`
(50 steps, CFG 4.5, `euler`, `simple`) -> decode `10` -> Save `11`. Built-in nodes only, and no shift node (ComfyUI has it built in).
img2img, inpaint, face/hand fix and upscale reuse the SDXL graphs with the loader swapped and clip skip removed.

## Engine families and extra node ids
| Family | Graph change | Node ids |
|---|---|---|
| `sdxl` (SDXL tags) | none | — |
| `sdxl_vpred` (NoobAI v-pred) | `ModelSamplingDiscrete` (v_prediction, zsnr) + `RescaleCFG` 0.7 after the LoRAs | `64`, `65` |
| `lumina2` (Natural-language) | split or one-file loader, no clip skip, `ModelSamplingAuraFlow`, SD3 latent | `60`–`63` |
| `anima`, `anima_aesthetic` | split loader, no clip skip; the two differ only in quality words and negative | `60`–`62` |
The family comes from the request (Family dropdown), else `model_families.json`, else a file-name match in `config.MODEL_FAMILIES`.

## upscale.json
Source image -> 4x-AnimeSharp -> scaled back to 2x -> light img2img pass (denoise 0.3) -> Save.
Net result: 2x size with sharpened detail, same composition.

## img2prompt.json
Source image -> WD14 tagger (booru tags) and Florence-2 (sentence caption) -> ShowText nodes.
Arrisa removes the branch you don't need (Tags / Description / Both).
Needs 3 custom node packs (install via ComfyUI-Manager): ComfyUI-WD14-Tagger, ComfyUI-Florence2, ComfyUI-Custom-Scripts.

## Custom nodes used (class_type names)
| Feature | class_type | Pack |
|---|---|---|
| Face / hand detailer | `FaceDetailer` | ComfyUI-Impact-Pack |
| Face / hand detector | `UltralyticsDetectorProvider` | ComfyUI-Impact-Subpack |
| Pose | `OpenposePreprocessor` | comfyui_controlnet_aux |
| Image → Prompt | `WD14Tagger|pysssss`, `DownloadAndLoadFlorence2Model`, `Florence2Run`, `ShowText|pysssss` | WD14-Tagger, Florence2, Custom-Scripts |
Everything else (ImageScaleToTotalPixels, LoadImageMask, GrowMask, SetLatentNoiseMask, VAEEncodeForInpaint, ImageCompositeMasked,
ControlNetLoader, ControlNetApplyAdvanced, ConditioningSetAreaPercentage, ConditioningCombine, ModelSamplingDiscrete, RescaleCFG,
UNETLoader, CLIPLoader, VAELoader, ModelSamplingAuraFlow, EmptySD3LatentImage) is built into ComfyUI. Lumina 2 needs a recent ComfyUI.
Node names and inputs are the packs' published ones at the time of writing. **If a pack renames a node or adds a required input**,
ComfyUI rejects the job with a message naming it: update `class_type` / `inputs` in the JSON here (the backend reads these files every job).

## Testing at home (without Arrisa)
1. In ComfyUI: Settings -> enable Dev mode options.
2. Workflow menu -> Open -> pick the JSON.
3. Replace the placeholder names (YOUR_ILLUSTRIOUS_MODEL, YOUR_NETA_LUMINA_MODEL, LORA_1-4, 4x-AnimeSharp.pth, SOURCE_IMAGE.png, MASK_IMAGE.png) with your real files,
   or bypass LoRA slots with Ctrl+B.
4. Queue Prompt. Images land in ComfyUI/output/arrisa/.
