// Arrisa frontend
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const api = async (url, opt = {}) => {
  const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opt });
  if (!r.ok) throw new Error((await r.text()).slice(0, 300));
  return r.json();
};
const post = (url, body, method = "POST") => api(url, { method, body: JSON.stringify(body ?? {}) });
const toast = (msg, err = false) => {
  const t = $("#toast"); t.textContent = msg; t.className = err ? "err" : "";
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add("hidden"), 4000);
};
const imgSrc = it => `/images/${encodeURIComponent(it.file)}`;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fileToDataURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
const KIND = { gen: "Generated", img2img: "Image → Image", inpaint: "Inpainted", face: "Face fixed", hands: "Hands fixed", upscale: "Upscaled 2×", imported: "Imported" };
const BADGE = { upscale: "2×", img2img: "I2I", inpaint: "INP", face: "FACE", hands: "HAND", imported: "IMP" };
const MODE_LABEL = { txt2img: "Generate", img2img: "Transform", inpaint: "Inpaint" };

const RATIOS = [{"id": "portrait-4x5", "orient": "portrait", "name": "4:5", "r": "4:5", "sizes": [[704, 832], [896, 1152], [1152, 1408], [1344, 1728]]}, {"id": "portrait-3x4", "orient": "portrait", "name": "3:4", "r": "3:4", "sizes": [[640, 896], [896, 1152], [1088, 1472], [1344, 1792]]}, {"id": "portrait-2x3", "orient": "portrait", "name": "2:3", "r": "2:3", "sizes": [[640, 960], [832, 1280], [1024, 1536], [1280, 1856]]}, {"id": "portrait-9x16", "orient": "portrait", "name": "9:16", "r": "9:16", "sizes": [[576, 1024], [768, 1344], [960, 1728], [1152, 2048]]}, {"id": "portrait-1x2", "orient": "portrait", "name": "1:2", "r": "1:2", "sizes": [[512, 1088], [704, 1472], [896, 1792], [1088, 2176]]}, {"id": "landscape-5x4", "orient": "landscape", "name": "5:4", "r": "5:4", "sizes": [[832, 704], [1152, 896], [1408, 1152], [1728, 1344]]}, {"id": "landscape-4x3", "orient": "landscape", "name": "4:3", "r": "4:3", "sizes": [[896, 640], [1152, 896], [1472, 1088], [1792, 1344]]}, {"id": "landscape-3x2", "orient": "landscape", "name": "3:2", "r": "3:2", "sizes": [[960, 640], [1280, 832], [1536, 1024], [1856, 1280]]}, {"id": "landscape-16x9", "orient": "landscape", "name": "16:9", "r": "16:9", "sizes": [[1024, 576], [1344, 768], [1728, 960], [2048, 1152]]}, {"id": "landscape-2x1", "orient": "landscape", "name": "2:1", "r": "2:1", "sizes": [[1088, 512], [1472, 704], [1792, 896], [2176, 1088]]}, {"id": "square", "orient": "square", "name": "1:1", "r": "1:1", "sizes": [[768, 768], [1024, 1024], [1280, 1280], [1536, 1536]]}];
const TIERS = ["S", "M", "L", "XL"];
const TIER_NAMES = ["Small", "Medium", "Large", "Extra large"];

const S = { defaults: {}, opts: { loras: [], controlnets: [], features: {} }, presets: { styles: [], characters: [] },
            items: {}, active: new Set(), size: [832, 1216], ratio: "portrait-2x3", orient: null, tier: 1, offset: 0, current: null, busy: false,
            mode: "txt2img", src: null, pendingMode: null, pose: null, family: "sdxl",
            albums: [], templates: [], tpl: null, caret: null,
            sel: new Set(), selecting: false, lastSel: null, album: null, dragOK: false, dragIds: null, importing: null,
            edited: new Set() };


// ---------- appearance ----------
const THEME_BASE = {
  dark:  { bg: "#0f1117", panel: "#1a1d27", panel2: "#232736", line: "#2e3346", text: "#e6e8ef", dim: "#8b90a3" },
  light: { bg: "#f4f5f9", panel: "#ffffff", panel2: "#eef0f5", line: "#d9dce6", text: "#1c1f2b", dim: "#6b7085" },
};
const THEME_SWATCHES = [
  ["dark", "Dark", "#0f1117"], ["light", "Light", "#f4f5f9"], ["sky", "Sky blue", "#cfe8fb"],
  ["pink", "Light pink", "#fbdde8"], ["yellow", "Pale yellow", "#fbf3c9"], ["mint", "Mint", "#d4f5e4"],
  ["lavender", "Lavender", "#e6dcfb"], ["peach", "Peach", "#fde2cf"], ["custom", "Custom", null], ["image", "Image", null],
];
const THEME_DEFAULT = { mode: "dark", color: "#cfe8fb", dim: 0.35, blur: 0, panels: "dark" };
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = a => "#" + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (h, t, k) => { const a = hex2rgb(h), b = hex2rgb(t); return rgb2hex(a.map((v, i) => v + (b[i] - v) * k)); };
const lum = h => { const [r, g, b] = hex2rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const rgba = (h, a) => { const [r, g, b] = hex2rgb(h); return `rgba(${r},${g},${b},${a})`; };
function paletteFrom(bg) {
  if (lum(bg) > 0.55) return { bg, panel: mix(bg, "#ffffff", .6), panel2: mix(bg, "#ffffff", .85),
    line: mix(bg, "#000000", .14), text: mix(bg, "#000000", .85), dim: mix(bg, "#000000", .55) };
  return { bg, panel: mix(bg, "#ffffff", .06), panel2: mix(bg, "#ffffff", .12),
    line: mix(bg, "#ffffff", .2), text: "#e6e8ef", dim: mix(bg, "#ffffff", .55) };
}
function loadTheme() {
  try { return { ...THEME_DEFAULT, ...JSON.parse(store.get("arrisa.theme") || "{}") }; }
  catch { return { ...THEME_DEFAULT }; }
}
function applyTheme() {
  const t = S.theme, sw = THEME_SWATCHES.find(s => s[0] === t.mode) || THEME_SWATCHES[0];
  let p;
  if (t.mode === "dark" || t.mode === "light") p = THEME_BASE[t.mode];
  else if (t.mode === "custom") p = paletteFrom(t.color);
  else if (t.mode === "image") p = THEME_BASE[t.panels] || THEME_BASE.dark;
  else p = paletteFrom(sw[2]);
  const img = t.mode === "image" ? S.bgImg : null, root = document.documentElement;
  root.style.setProperty("--bg", p.bg);
  root.style.setProperty("--panel", img ? rgba(p.panel, .82) : p.panel);
  root.style.setProperty("--panel2", img ? rgba(p.panel2, .88) : p.panel2);
  root.style.setProperty("--line", p.line);
  root.style.setProperty("--text", p.text);
  root.style.setProperty("--dim", p.dim);
  root.dataset.tone = lum(p.bg) > 0.55 ? "light" : "dark";
  const L = $("#bgLayer");
  if (img) {
    const ov = t.panels === "light" ? "255,255,255" : "0,0,0";
    L.style.backgroundImage = `linear-gradient(rgba(${ov},${t.dim}),rgba(${ov},${t.dim})), url("${img}")`;
    L.style.filter = t.blur ? `blur(${t.blur}px)` : "";
    L.classList.remove("hidden");
  } else { L.style.backgroundImage = ""; L.classList.add("hidden"); }
  store.set("arrisa.theme", JSON.stringify(t));
  renderThemeUI();
}
function renderThemeUI() {
  const t = S.theme, key = t.mode + "|" + (S.bgImg ? S.bgImg.length : 0) + "|" + t.color;
  if (S._themeKey !== key) {
    S._themeKey = key;
    $("#themeGrid").innerHTML = THEME_SWATCHES.map(([k, n, c]) => {
      const fill = k === "custom" ? `background:${t.color}` : k === "image"
        ? "background:conic-gradient(#8b5cf6,#ec4899,#f59e0b,#10b981,#0ea5e9,#8b5cf6)" : `background:${c}`;
      const icon = k === "custom" ? "✎" : (k === "image" && !S.bgImg ? "🖼" : "");
      return `<button data-th="${k}" class="${k === t.mode ? "on" : ""}" title="${n}"><span class="sw" style="${fill}">${icon}</span><span class="tn">${n}</span></button>`;
    }).join("");
    if (S.bgImg) { const sw = $('#themeGrid [data-th="image"] .sw'); if (sw) sw.style.background = `url("${S.bgImg}") center/cover`; }
    $$("#themeGrid button").forEach(b => b.onclick = () => {
      S.theme.mode = b.dataset.th;
      if (b.dataset.th === "image" && !S.bgImg) $("#bgFile").click();
      applyTheme();
    });
  }
  $("#themeCustom").classList.toggle("hidden", t.mode !== "custom");
  $("#themeImage").classList.toggle("hidden", t.mode !== "image");
  if ($("#themeColor").value !== t.color) $("#themeColor").value = t.color;
  $("#bgDim").value = t.dim; $("#bgBlur").value = t.blur;
  $$("#themeImage [data-pt]").forEach(b => b.classList.toggle("on", b.dataset.pt === t.panels));
  $("#bgClear").classList.toggle("hidden", !S.bgImg);
}
function loadBgFile(f) {
  if (!f || !f.type.startsWith("image/")) return toast("Pick an image file", true);
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {
    const k = Math.min(1, 1920 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    S.bgImg = c.toDataURL("image/jpeg", 0.85);
    store.set("arrisa.bgimg", S.bgImg);
    if (store.get("arrisa.bgimg") !== S.bgImg) toast("Background set, but the browser couldn't save it, so it'll reset on refresh.");
    S.theme.mode = "image"; applyTheme();
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast("Couldn't read that image", true); };
  img.src = url;
}
function initTheme() {
  S.theme = loadTheme(); S.bgImg = store.get("arrisa.bgimg") || null;
  $("#themeColor").oninput = e => { S.theme.color = e.target.value; S.theme.mode = "custom"; applyTheme(); };
  $("#bgPick").onclick = () => $("#bgFile").click();
  $("#bgFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) loadBgFile(f); };
  $("#bgDim").oninput = e => { S.theme.dim = +e.target.value; applyTheme(); };
  $("#bgBlur").oninput = e => { S.theme.blur = +e.target.value; applyTheme(); };
  $$("#themeImage [data-pt]").forEach(b => b.onclick = () => { S.theme.panels = b.dataset.pt; applyTheme(); });
  $("#bgClear").onclick = () => {
    S.bgImg = null; try { localStorage.removeItem("arrisa.bgimg"); } catch {}
    S.theme.mode = "dark"; applyTheme();
  };
  applyTheme();
}

// ---------- setup ----------
async function init() {
  initTheme();
  const st = await api("/api/status").catch(() => null);
  if (st) S.defaults = st.defaults;
  const d = S.defaults;
  $("#steps").value = d.steps ?? 28; $("#cfg").value = d.cfg ?? 5.5;
  loadNegative();
  setRange("#faceDn", d.face_denoise ?? 0.4); setRange("#handDn", d.hand_denoise ?? 0.5);
  setRange("#poseStr", d.pose_strength ?? 0.8);
  setRange("#poseEnd", d.pose_end ?? 1); $("#grow").value = d.inpaint_grow ?? 8;
  S.ollama = !!st?.ollama; S.trDefault = st?.translator_model;
  renderTrState();
  const eng = $("#engine");
  if (st && st.comfy) { eng.textContent = "● Engine online"; eng.className = "engine ok"; await loadModels(); }
  else { eng.textContent = "● ComfyUI offline — start it, then refresh"; eng.className = "engine bad"; }
  await Promise.all([loadPresets(), loadAlbums(), loadTemplates()]);
  bind();
  loadGallery(true);
}

function fill(sel, items, pick) {
  sel.innerHTML = items.map(i => `<option${i === pick ? " selected" : ""}>${esc(i)}</option>`).join("");
}
function setRange(sel, v) { const r = $(sel); r.value = v; const s = $(sel + "Val"); if (s) s.textContent = r.value; }

async function loadModels() {
  try {
    S.opts = await api("/api/models");
    const saved = store.get("arrisa.model");
    fillModels(saved);
    fill($("#sampler"), S.opts.samplers, S.defaults.sampler);
    fill($("#scheduler"), S.opts.schedulers, S.defaults.scheduler);
    fill($("#upscaler"), S.opts.upscalers, S.defaults.upscaler);
    $("#fModel").innerHTML = '<option value="">All models</option>' +
      [...new Set([...S.opts.checkpoints, ...(S.opts.unets || [])])].map(c => `<option>${esc(c)}</option>`).join("");
    if (!S.opts.checkpoints.length && !(S.opts.unets || []).length) toast("No checkpoints found in ComfyUI/models/checkpoints", true);
    // ControlNet models: prefer the saved one, then anything with "pose" in the name
    const cns = S.opts.controlnets || [];
    const savedCn = store.get("arrisa.cn");
    fill($("#poseModel"), cns, cns.includes(savedCn) ? savedCn : cns.find(c => /pose/i.test(c)));
    const f = S.opts.features || {};
    const pw = !f.pose ? "comfyui_controlnet_aux not detected (OpenPose preprocessor). See SETUP_GUIDE."
             : !cns.length ? "No ControlNet models in models/controlnet." : "";
    $("#poseWarn").textContent = pw; $("#poseWarn").classList.toggle("hidden", !pw);
    $("#faceWarn").classList.toggle("hidden", !!f.face);
    const det = S.opts.detectors || {};
    const hw = !f.hands ? "Impact Pack / Subpack not detected in ComfyUI. See SETUP_GUIDE."
             : det.hands === false ? "hand_yolov8s.pt not found in ComfyUI/models/ultralytics/bbox. See SETUP_GUIDE." : "";
    $("#handWarn").textContent = hw; $("#handWarn").classList.toggle("hidden", !hw);
    syncFamilySelect(); applyFamily();
    S.modelsLoaded = true;
  } catch (e) { toast("Couldn't load models: " + e.message, true); }
}

// ---------- negative prompt, remembered per model file ----------
// Only his own wording is stored; a model without an entry shows its family's built-in negative.
// Remix fills the box without saving, so his own negative is back after a refresh or model switch unless he edits the box.
const savedNegs = () => { try { return JSON.parse(store.get("arrisa.negatives")) || {}; } catch { return {}; } };
const negModel = () => $("#model").value || store.get("arrisa.model") || "";     // the list is empty while ComfyUI is offline
const builtinNeg = (f = S.family) => (famDefs()[f]?.negative ?? S.defaults.negative ?? "").trim();
const myNeg = () => savedNegs()[negModel()] ?? builtinNeg();
function loadNegative() { S.negModel = negModel(); $("#negative").value = myNeg(); }
function saveNegative() {
  const all = savedNegs(), v = $("#negative").value;
  if (v.trim() === builtinNeg()) delete all[negModel()]; else all[negModel()] = v;
  store.set("arrisa.negatives", JSON.stringify(all));
}
function setNegative(v) {                // templates and Translate add to the box; saved too, unless it holds a remixed image's negative
  const mine = $("#negative").value === myNeg();
  $("#negative").value = v;
  if (mine) saveNegative();
}
function resetNegative() {
  if (savedNegs()[negModel()] !== undefined && !confirm("Go back to the built-in negative prompt? The one you saved for this model will be erased.")) return;
  $("#negative").value = builtinNeg(); saveNegative();
  toast("Negative prompt is back to the built-in one for this model.");
}

// ---------- model engine families ----------
const FAM_FALLBACK = {
  sdxl: { label: "SDXL tags", supports: {}, defaults: {} },
  sdxl_vpred: { label: "SDXL v-pred (NoobAI)", supports: {}, defaults: {} },
  lumina2: { label: "Natural-language (Lumina 2)", supports: { regions: false, pose: false, quality_prefix: false }, defaults: {} },
  anima: { label: "Anima Base", supports: { regions: false, pose: false }, defaults: {} },
  anima_aesthetic: { label: "Anima Aesthetic", supports: { regions: false, pose: false }, defaults: {} },
};
const isAnima = f => f === "anima" || f === "anima_aesthetic";
// Text encoder + VAE for split-file models. Anima needs its own pair, so each engine remembers its own choice.
const splitPrefs = () => isAnima(S.family)
  ? { te: ["arrisa.textenc.anima", /qwen.?3.?0?.?6b/i], vae: ["arrisa.vae.anima", /qwen.?image.?vae/i] }
  : { te: ["arrisa.textenc", /gemma/i], vae: ["arrisa.vae", /^ae\b|flux|lumina/i] };
function pickSplitFiles() {
  const sp = splitPrefs();
  const pick = (sel, list, [key, like]) => { const s = store.get(key); fill($(sel), list, list.includes(s) ? s : list.find(x => like.test(x)) || list[0]); };
  pick("#textEnc", S.opts.text_encoders || [], sp.te);
  pick("#vaeSel", S.opts.vaes || [], sp.vae);
}
function animaMissing() {                // Anima's two helper files, by the names on its official page
  const out = [], none = (l, re) => !(l || []).some(x => re.test(x)), sp = splitPrefs();
  if (none(S.opts.text_encoders, sp.te[1])) out.push("qwen_3_06b_base.safetensors (models/text_encoders)");
  if (none(S.opts.vaes, sp.vae[1])) out.push("qwen_image_vae.safetensors (models/vae)");
  return out;
}
const famDefs = () => S.opts.families || S.defaults.families || FAM_FALLBACK;
const famLabel = f => famDefs()[f]?.label || f;
function modelInfo(name = $("#model").value) {
  const mi = (S.opts.model_info || {})[name];
  if (mi) return mi;
  const unet = (S.opts.unets || []).includes(name) && !(S.opts.checkpoints || []).includes(name);
  return { auto: unet ? "lumina2" : "sdxl", override: null, loader: unet ? "unet" : "checkpoint" };
}
function currentFamily() {
  const v = $("#family").value, mi = modelInfo();
  return v !== "auto" && famDefs()[v] ? v : (famDefs()[mi.auto] ? mi.auto : "sdxl");
}
function syncFamilySelect() {
  const mi = modelInfo();
  $("#family").value = mi.override && famDefs()[mi.override] ? mi.override : "auto";
  $('#family option[value="auto"]').textContent = `Auto (${famLabel(mi.auto || "sdxl")})`;
}
function setOpt(sel, v) { if (v && [...$(sel).options].some(o => o.value === v)) $(sel).value = v; }
function gateToggle(sel, off, why) {     // grey out a sidebar feature the current family can't do
  const t = $(sel), sec = t.closest("section");
  if (t.dataset.title === undefined) t.dataset.title = t.title;
  sec.classList.toggle("off", off); t.disabled = off;
  t.title = off ? why : t.dataset.title; sec.title = off ? why : "";
}
function applyFamily(fromUser = false) {
  const prev = S.family, fam = currentFamily(), D = famDefs(), F = D[fam] || {}, sup = F.supports || {};
  const can = k => sup[k] !== false;
  S.family = fam;
  pickSplitFiles();
  // quality tags: every family except Lumina 2
  const q = $("#qprefix");
  if (!can("quality_prefix")) { if (!q.disabled) S.qWas = q.checked; q.checked = false; q.disabled = true; }
  else if (q.disabled) { q.disabled = false; q.checked = S.qWas ?? true; }
  $("#qprefixRow").classList.toggle("disabled", q.disabled);
  $("#qprefixRow").title = q.disabled ? "Quality tags are for tag-based SDXL models; Lumina 2 is prompted in plain sentences."
    : isAnima(fam) ? `Adds "${(F.quality_prefix || "").replace(/,\s*$/, "")}" in front of your prompt.` : "";
  // switching family: load that family's recommended settings
  if (prev && prev !== fam) {
    const d = F.defaults || {};
    if (d.steps != null) $("#steps").value = d.steps;
    if (d.cfg != null) $("#cfg").value = d.cfg;
    setOpt("#sampler", d.sampler); setOpt("#scheduler", d.scheduler);
    if (fromUser || S.modelsLoaded) toast(`${F.label || fam}: steps, CFG and sampler set to its defaults.`);
  }
  // each model has its own negative; a new family on the same model only swaps an untouched built-in one
  if (S.negModel !== negModel() || (savedNegs()[negModel()] === undefined && $("#negative").value === builtinNeg(prev))) loadNegative();
  gateToggle("#poseOn", !can("pose"), `Pose (ControlNet) isn't available for ${isAnima(fam) ? "Anima models yet" : "this model family (no OpenPose ControlNet for Lumina 2)"}.`);
  if (!can("pose") && $("#poseOn").checked) { $("#poseOn").checked = false; $("#poseBox").classList.add("hidden"); }
  gateToggle("#regOn", !can("regions"), "Regions need an SDXL tag model; this family isn't set up for area prompts.");
  gateToggle("#faceOn", !can("face"), "Face detailer isn't available for this model family.");
  gateToggle("#handOn", !can("hands"), "Hand detailer isn't available for this model family.");
  if (!can("face")) $("#faceOn").checked = false;
  if (!can("hands")) $("#handOn").checked = false;
  [["img2img", "Image → Image"], ["inpaint", "Inpaint"]].forEach(([m, n]) => {
    const b = $(`#modeTabs [data-mode="${m}"]`); b.disabled = !can(m);
    b.title = can(m) ? "" : `${n} isn't available for ${F.label || fam} models`;
  });
  if (!can(S.mode) && S.mode !== "txt2img") clearSource();
  const mi = modelInfo(), feat = S.opts.features || {};
  $("#luminaFiles").classList.toggle("hidden", mi.loader !== "unet");
  const missing = isAnima(fam) ? animaMissing() : [];
  const hint = isAnima(fam)
    ? (missing.length ? `Anima needs a file ComfyUI can't find: ${missing.join(" and ")}.`
       : "Write at least two full sentences; very short prompts can give odd results. Arrisa adds the quality words. Regions and Pose are off for Anima. Face/hand fix is experimental here.")
    : fam === "lumina2"
    ? (feat.lumina2 === false ? "Your ComfyUI looks too old for Lumina 2 (ModelSamplingAuraFlow / lumina2 text encoder missing). Update ComfyUI."
       : "Natural-language model: describe the picture in plain sentences. Arrisa adds the model's system prompt; quality tags, Regions and Pose are off. Face/hand fix is experimental here.")
    : fam === "sdxl_vpred" ? "v-prediction model: Arrisa adds ModelSamplingDiscrete (v_prediction, zsnr) + RescaleCFG 0.7. CFG 3.5–5 works best."
    : "";
  $("#famHint").textContent = hint; $("#famHint").classList.toggle("hidden", !hint);
  $("#famHint").classList.toggle("warn", (feat.lumina2 === false && fam === "lumina2") || missing.length > 0);
  loraWarn(); renderRegions();
}
function loraWarn() {
  const names = getLoras().map(l => l.name), nl = n => /lumina|neta/i.test(n);
  let w = "";
  if (names.length && isAnima(S.family)) {
    w = "Only LoRAs made for Anima work here. NetaYume, SDXL and Illustrious LoRAs won't.";
  } else if (names.length && S.family === "lumina2") {
    const odd = names.filter(n => !nl(n));
    w = "LoRAs must match the model family: use Lumina 2 (Neta) LoRAs here; SDXL / Illustrious LoRAs won't work." + (odd.length ? ` Check: ${odd.join(", ")}` : "");
  } else if (names.some(nl)) w = `"${names.find(nl)}" looks like a Lumina LoRA; it won't work with SDXL models.`;
  $("#loraWarn").textContent = w; $("#loraWarn").classList.toggle("hidden", !w);
}
async function changeFamily() {
  const name = $("#model").value, v = $("#family").value;
  if (!name) return;
  try {
    const r = await post("/api/model_families", { name, family: v === "auto" ? null : v, loader: modelInfo(name).loader }, "PUT");
    (S.opts.model_info ||= {})[name] = r;
  } catch (e) { toast("Couldn't save the family: " + errText(e), true); }
  syncFamilySelect(); applyFamily(true);
}
// ---------- model descriptions (hover a model in the list; the chosen one shows under the dropdown) ----------
// Matched against the file name, first match wins, so the specific patterns come before the general ones.
// Edit the text freely as you learn what each model is good at.
const MODEL_NOTES = [
  [/(^|[^a-z])anima.*aesthetic/i, "Anima Aesthetic: Anima tuned for a nicer, steadier look with less prompting. Understands full sentences, tags, or a mix. The easier of the two Animas. No Regions or Pose; only Anima LoRAs."],
  [/(^|[^a-z])anima([^a-z]|base)/i, "Anima Base: the plain, most flexible Anima, and the one LoRAs are made from. Needs more description to look its best. Understands full sentences, tags, or a mix. No Regions or Pose; only Anima LoRAs."],
  [/wai/i, "WAI-Illustrious: everyday all-rounder. Clean, polished anime with bright colors and good hands; knows lots of characters. Easiest to get good results with. Start here. Prompt with tags."],
  [/noob.*v.?pred|v.?pred.*noob|v.?pred/i, "NoobAI v-pred: richer color and contrast, deep blacks, great lighting and night scenes. Pickier: low CFG (3.5–5) and the euler sampler (Arrisa sets these). Prompt with tags."],
  [/noob/i, "NoobAI-XL: Illustrious trained on much more art. Knows more characters and artist styles and follows detailed tag prompts closely; a little less polished out of the box. Prompt with tags."],
  [/neta|lumina/i, "Neta / NetaYume Lumina: understands full sentences, closest to how you write for PixAI Tsubaki. Good for whole-scene descriptions, poses and composition. Slower; no Regions or Pose. Prompt in plain sentences."],
  [/illustrious/i, "Illustrious XL (base): the foundation the others are built on. Flexible but plain; needs stronger prompts and quality tags. Mostly a base for LoRAs, not everyday use. Prompt with tags."],
  [/pony/i, "Pony Diffusion: popular SDXL anime/cartoon model with its own score_9-style quality tags. Most Illustrious LoRAs won't match it. Prompt with tags."],
  [/animagine/i, "Animagine XL: older SDXL anime model with clean, classic anime style and good character knowledge. Prompt with tags."],
];
function modelNote(name) {
  const hit = MODEL_NOTES.find(([re]) => re.test(name || ""));
  if (hit) return hit[1];
  const fam = (S.opts.model_info || {})[name]?.auto || ((S.opts.unets || []).includes(name) ? "lumina2" : "sdxl");
  return fam === "lumina2" ? "Natural-language model: prompt in plain sentences." : "SDXL tag model (no description yet): prompt with tags. Check its model page for recommended settings.";
}
function showModelNote() {
  const n = modelNote($("#model").value);
  $("#model").title = n;
  $("#modelNote").textContent = n;
  $("#modelNote").classList.toggle("hidden", !$("#model").value);
}

function fillModels(saved) {
  const ck = S.opts.checkpoints || [], un = (S.opts.unets || []).filter(u => !ck.includes(u));
  const opt = n => `<option title="${esc(modelNote(n))}"${n === saved ? " selected" : ""}>${esc(n)}</option>`;
  $("#model").innerHTML = un.length
    ? `<optgroup label="Checkpoints">${ck.map(opt).join("")}</optgroup><optgroup label="Diffusion models (split files)">${un.map(opt).join("")}</optgroup>`
    : ck.map(opt).join("");
  showModelNote();
}

// ---------- LoRAs ----------
function addLora(name = "", strength = 0.8) {
  if ($("#loras").children.length >= 4) return toast("Max 4 LoRAs");
  const el = document.createElement("div");
  el.className = "lora";
  el.innerHTML = `<div class="top"><select class="ln"><option value="">— pick LoRA —</option>${
    S.opts.loras.map(l => `<option${l === name ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
    <button title="Remove">✕</button></div>
    <div class="str">Strength <input type="range" min="0" max="1.5" step="0.05" value="${strength}"><span>${strength}</span></div>`;
  el.querySelector("button").onclick = () => { el.remove(); loraWarn(); };
  el.querySelector(".ln").onchange = loraWarn;
  const r = el.querySelector("input"); r.oninput = () => el.querySelector("span").textContent = r.value;
  $("#loras").append(el);
  loraWarn();
}
const getLoras = () => $$(".lora")
  .map(l => ({ name: l.querySelector(".ln").value, strength: +l.querySelector("input").value }))
  .filter(l => l.name);

// ---------- presets ----------
async function loadPresets() {
  S.presets = await api("/api/presets").catch(() => ({ styles: [], characters: [], poses: [] }));
  S.presets.poses = S.presets.poses || [];
  renderPresets();
}
function renderPresets() {
  const chip = (p, kind) => {
    const key = `${kind}:${esc(p.name)}`, b = `<button data-k="${key}" class="${S.active.has(kind + ":" + p.name) ? "on" : ""}">${esc(presetLabel(p))}</button>`;
    return canInsert(p) ? `<span class="insChip">${b}<button class="ins" data-ins="${key}" title="Insert into the prompt for one character" aria-label="Insert ${esc(presetLabel(p))} for one character">＋</button></span>` : b;
  };
  const fold = (key, g, chips) => `<details class="pgrp" data-pg="${key}/${esc(g)}"><summary>${esc(g)}<span class="pn"></span></summary><div class="chips">${chips}</div></details>`;
  const { loose, groups: styleGroups } = groupedStyles();
  $("#styles").innerHTML = loose.map(p => chip(p, "s")).join("");
  $("#styleGroups").innerHTML = styleGroups.map(([g, ps]) => fold("styles", g, ps.map(p => chip(p, "s")).join(""))).join("");
  $("#chars").innerHTML = (S.presets.characters || []).map(p => chip(p, "c")).join("");
  const groups = {};
  (S.presets.poses || []).forEach(p => (groups[p.group || "Other"] ||= []).push(p));
  $("#poseGroups").innerHTML = Object.entries(groups).map(([g, ps]) =>
    fold("poses", g, ps.map(p => chip(p, "p")).join(""))).join("");
  syncPresetGroups();
  const tips = [...S.active].filter(k => k[0] === "p").map(k => findPreset(k)).filter(p => p?.tip).map(p => `${p.name}: ${p.tip}`);
  $("#poseTip").textContent = tips.join(" "); $("#poseTip").classList.toggle("hidden", !tips.length);
  $("#activePresets").innerHTML = [...S.active].map(k => `<button data-k="${esc(k)}" class="on">${esc(k.slice(2))} ✕</button>`).join("");
  $$("[data-k]").forEach(b => b.onclick = () => togglePreset(b.dataset.k));
  $$("[data-ins]").forEach(b => b.onclick = () => openInsert(b.dataset.ins, b));
}
// Styles with a group get their own heading beside Styles (Moods, Expressions); the rest sit under Styles.
function groupedStyles() {
  const loose = [], groups = new Map();
  (S.presets.styles || []).forEach(p => p.group ? groups.set(p.group, [...(groups.get(p.group) || []), p]) : loose.push(p));
  return { loose, groups: [...groups] };
}
// What a preset does, shown when hovering it. Display only: a description never goes into a prompt.
function presetHint(p) {
  const d = (p.description || "").trim(); if (d) return d;
  const t = (p.prompt || "").trim().replace(/\s+/g, " ");
  return !t ? p.name : t.length <= 90 ? t : t.slice(0, 90).replace(/\s+\S*$/, "").replace(/[,.;:]$/, "") + "…";
}
function bindPresetHints() {
  const tip = $("#presetHint"), hide = () => tip.classList.add("hidden");
  document.addEventListener("mouseover", e => {
    const b = e.target.closest?.("[data-k]"), p = b && findPreset(b.dataset.k);
    if (!p) return hide();
    tip.textContent = presetHint(p); tip.classList.remove("hidden");
    const r = b.getBoundingClientRect(), below = r.bottom + 6;            // under the preset, or above it when there's no room
    tip.style.left = Math.max(8, Math.min(r.left, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = (below + tip.offsetHeight > innerHeight - 8 ? r.top - 6 - tip.offsetHeight : below) + "px";
  });
  document.addEventListener("mousedown", hide);
  document.addEventListener("scroll", hide, true);
  document.documentElement.addEventListener("mouseleave", hide);
}
// "Expression: Sly" reads "Sly" inside the Expressions group. Only the button text: the saved name never changes.
function presetLabel(p) {
  const m = /^([^:]+):\s*(.+)$/.exec(p.name || "");
  const g = (p.group || "").toLowerCase(), pre = m?.[1].trim().toLowerCase();
  return m && (g === pre || g === pre + "s") ? m[2] : p.name;
}
// Preset groups start closed; the ones left open are remembered in this browser.
function openPresetGroups() {
  try { const v = JSON.parse(store.get("arrisa.presetGroups")); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); }
}
function syncPresetGroups() {
  const open = openPresetGroups();
  $$("details.pgrp").forEach(d => {
    d.open = open.has(d.dataset.pg);
    // names of the presets that are on, shown in the heading while the group is closed
    const names = [...d.querySelectorAll(".chips button.on")].map(b => b.textContent).join(", ");
    const pn = d.querySelector(".pn"); pn.textContent = names; pn.title = names;
    d.ontoggle = () => {
      const now = openPresetGroups();
      if (d.open) now.add(d.dataset.pg); else now.delete(d.dataset.pg);
      store.set("arrisa.presetGroups", JSON.stringify([...now]));
    };
  });
}
function findPreset(key) {
  const [kind, name] = [key[0], key.slice(2)];
  const list = kind === "s" ? S.presets.styles : kind === "p" ? S.presets.poses : S.presets.characters;
  return (list || []).find(p => p.name === name);
}
function togglePreset(key) {
  const p = findPreset(key);
  if (S.active.has(key)) S.active.delete(key);
  else {
    if (key[0] === "p") [...S.active].filter(k => k[0] === "p").forEach(k => S.active.delete(k));
    S.active.add(key);
    if (key[0] === "p" && p?.ratio && S.mode === "txt2img" && typeof setRatio === "function" && RATIOS.some(r => r.id === p.ratio)) setRatio(p.ratio, S.tier); (p?.loras || []).forEach(l => addLora(l.name, l.strength ?? 0.8)); }
  renderPresets();
}
function composePrompt() {
  let pos = $("#prompt").value.trim(), neg = $("#negative").value.trim();
  const chars = [...S.active].filter(k => k[0] === "c"), styles = [...S.active].filter(k => k[0] === "s");
  const poseKeys = [...S.active].filter(k => k[0] === "p");
  const pre = [...chars, ...poseKeys].map(k => findPreset(k)?.prompt).filter(Boolean);
  const post = styles.map(k => findPreset(k)?.prompt).filter(Boolean);
  const negs = [...S.active].map(k => findPreset(k)?.negative).filter(Boolean);
  pos = [...pre, pos, ...post].filter(Boolean).join(", ");
  neg = [neg, ...negs].filter(Boolean).join(", ");
  return { pos, neg };
}

// ---------- insert a preset's wording for one named character ----------
// For presets that say "the character" (poses, expressions). Only copies text into the prompt box: the preset, its negative
// prompt and its picture shape are left alone. "They/their" stays, because the character's pronouns aren't known.
const THE_CHARACTER = /\bthe character\b/gi;
const canInsert = p => (p?.prompt || "").search(THE_CHARACTER) >= 0;
function insertText(p, who) {
  who = who.trim().replace(/\s+/g, " ");
  const low = who.replace(/^(The|A|An)(?= )/, w => w.toLowerCase());     // "the girl on the left", but names as typed
  return p.prompt.trim().replace(THE_CHARACTER, (m, at) => m[0] === "T" || !at ? who[0].toUpperCase() + who.slice(1) : low);
}
function insertNames() {
  try { const v = JSON.parse(store.get("arrisa.insertNames")); return Array.isArray(v) ? v.filter(n => typeof n === "string" && n.trim()) : []; } catch { return []; }
}
// Where it goes: after the sentence the cursor was last in, so a sentence is never split. No cursor yet: the end.
function insertSpot(text, pos) {
  if (pos > 0 && text[pos - 1] !== "\n" && !/[.!?]["')\]]*\s*$/.test(text.slice(0, pos))) {
    const m = /[.!?]+["')\]]*(?=\s|$)|\n/.exec(text.slice(pos));
    pos = !m ? text.length : pos + m.index + (m[0] === "\n" ? 0 : m[0].length);
  }
  let from = pos, to = pos;
  while (from > 0 && /[ \t]/.test(text[from - 1])) from--;
  while (to < text.length && /[ \t]/.test(text[to])) to++;
  const before = text.slice(0, from), after = text.slice(to);
  const lead = !before || before.endsWith("\n") ? "" : /[.!?,;:]["')\]]*$/.test(before) ? " " : ". ";
  return { from, to, lead, tail: !after || after.startsWith("\n") ? "" : " " };
}
function insertPreset(key, who) {
  const p = findPreset(key), at = S.insertAt;
  if (!p || !who.trim()) return;
  const known = at && at.box.isConnected && at.box.offsetParent && at.box.value === at.value;
  const box = known ? at.box : $("#prompt"), s = insertSpot(box.value, known ? at.pos : box.value.length);
  const text = s.lead + insertText(p, who) + s.tail;
  closeInsert();
  box.focus(); box.setSelectionRange(s.from, s.to);
  if (!document.execCommand("insertText", false, text)) {                // keeps Ctrl+Z working in the box
    box.setRangeText(text, s.from, s.to, "end"); box.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const name = who.trim().replace(/\s+/g, " ");
  store.set("arrisa.insertNames", JSON.stringify([name, ...insertNames().filter(n => n.toLowerCase() !== name.toLowerCase())].slice(0, 5)));
  const wasOn = S.active.has(key);
  if (wasOn) togglePreset(key);                                           // or its wording would be in the picture twice
  toast(`Added "${presetLabel(p)}" for ${name}` + (wasOn ? `, and turned the preset off so it isn't used twice` : ""));
}
function openInsert(key, btn) {
  const p = findPreset(key); if (!p) return;
  const pop = $("#insPop"), inp = $("#insName");
  pop.dataset.key = key;
  $("#insTitle").textContent = `Insert "${presetLabel(p)}" for…`;
  $("#insRecent").innerHTML = insertNames().map(n => `<button title="Insert for ${esc(n)}">${esc(n)}</button>`).join("");
  $$("#insRecent button").forEach((b, i) => { const n = insertNames()[i]; b.onclick = () => insertPreset(key, n); });
  $("#insTip").textContent = p.tip || ""; $("#insTip").classList.toggle("hidden", !p.tip);
  inp.value = ""; showInsertPreview();
  pop.classList.remove("hidden");
  const r = btn.closest(".insChip").getBoundingClientRect();              // under the preset, or above it when there's no room
  S.insertChip = { el: btn, top: btn.getBoundingClientRect().top };
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
  pop.style.top = Math.max(8, r.bottom + 6 + pop.offsetHeight > innerHeight ? r.top - 6 - pop.offsetHeight : r.bottom + 6) + "px";
  inp.focus({ preventScroll: true });
}
function showInsertPreview() {
  const p = findPreset($("#insPop").dataset.key), who = $("#insName").value;
  $("#insPreview").textContent = p ? insertText(p, who.trim() || "…") : "";
  $("#insGo").disabled = !who.trim();
}
function closeInsert() { $("#insPop").classList.add("hidden"); }
function bindInsert() {
  $("#promptRow").addEventListener("focusout", e => {                     // remember the cursor when he leaves a prompt box
    if (e.target.matches("#prompt, .rp")) S.insertAt = { box: e.target, value: e.target.value, pos: e.target.selectionEnd };
  });
  $("#insName").oninput = showInsertPreview;
  $("#insGo").onclick = () => insertPreset($("#insPop").dataset.key, $("#insName").value);
  $("#insPop").onkeydown = e => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeInsert(); }
    else if (e.key === "Enter" && e.target.id === "insName" && !e.isComposing) { e.preventDefault(); $("#insGo").click(); }
  };
  document.addEventListener("mousedown", e => { if (!e.target.closest("#insPop, .ins")) closeInsert(); });
  $("#sidebar").addEventListener("scroll", () => {                        // a late scroll event from before the click must not close it
    const c = S.insertChip; if (c && Math.abs(c.el.getBoundingClientRect().top - c.top) > 2) closeInsert();
  });
  window.addEventListener("resize", closeInsert);
}

// ---------- new / edit preset form ----------
// Changes one preset at a time. Every other preset in presets.json, and whichever presets are on, stays as it is.
const PRESET_KIND = { styles: "style", characters: "character", poses: "pose" };
const PRESET_KEY = { styles: "s:", characters: "c:", poses: "p:" };
const PRESET_BOXES = ["#npName", "#npGroup", "#npPrompt", "#npNegative", "#npDesc"];
function setPresetKind(kind) {
  if (S.newKind && S.newKind !== kind) $("#npGroup").value = "";   // pose groups and style groups are separate
  S.newKind = kind;
  $$("#npKinds button").forEach(b => b.classList.toggle("on", b.dataset.kind === kind));
  $("#npGroupWrap").classList.toggle("hidden", kind === "characters");
  $("#npGroupLbl").textContent = kind === "poses" ? "Pose group" : "Folder (optional)";
  $("#npGroup").placeholder = kind === "poses" ? "Other" : "Styles";
  $("#npGroups").innerHTML = presetGroups(kind).map(g => `<option value="${esc(g)}"></option>`).join("");
  presetFormError("");
}
function presetGroups(kind, list = S.presets[kind]) {
  return [...new Set((list || []).map(p => p.group || (kind === "poses" ? "Other" : "")).filter(Boolean))];
}
function presetFormError(msg) { $("#npError").textContent = msg; $("#npError").classList.toggle("hidden", !msg); }
function clearNewPreset() { S.editPreset = S.newKind = null; PRESET_BOXES.forEach(s => $(s).value = ""); presetFormError(""); }
function showPresetForm(kind) {
  setPresetKind(kind);
  const ed = S.editPreset;
  $("#npTitle").textContent = ed ? `Edit ${PRESET_KIND[kind]}` : "New preset";
  $("#npKinds").classList.toggle("hidden", !!ed); $("#npDelete").classList.toggle("hidden", !ed);
  $("#newPresetModal").classList.remove("hidden"); $("#npName").focus();
}
function openNewPreset() {                 // Escape keeps what was typed for a new preset; Cancel and Save clear it
  if (S.editPreset) clearNewPreset();
  showPresetForm(S.newKind || "styles");
}
function openEditPreset(kind, i) {
  const p = S.presets[kind][i];
  S.editPreset = { kind, i, name: p.name };
  PRESET_BOXES.forEach((s, n) => $(s).value = [p.name, p.group, p.prompt, p.negative, p.description][n] || "");
  showPresetForm(kind);
}
function renderPresetList() {
  const row = (k, p) => `<button class="plRow" data-pk="${k}" data-pi="${S.presets[k].indexOf(p)}">${esc(p.name)}<small>${esc(p.prompt)}</small></button>`;
  const part = (k, label, ps) => `<div class="plKind">${esc(label)}</div>` + (ps.map(p => row(k, p)).join("") || `<div class="hint">None yet.</div>`);
  const { loose, groups } = groupedStyles();
  $("#presetList").innerHTML = (loose.length || !groups.length ? part("styles", "Styles", loose) : "") +
    groups.map(([g, ps]) => part("styles", g, ps)).join("") +
    part("characters", "Characters", S.presets.characters || []) + part("poses", "Poses", S.presets.poses || []);
  $$("#presetList .plRow").forEach(b => b.onclick = () => openEditPreset(b.dataset.pk, +b.dataset.pi));
}
async function openPresetList() {
  try { const data = await api("/api/presets"); data.poses ||= []; S.presets = data; }
  catch (e) { return toast("Couldn't read the presets: " + e.message, true); }
  renderPresets(); renderPresetList(); $("#presetListModal").classList.remove("hidden");
}
function presetIndex(list, ed) {           // the preset being edited, also if the file changed since the list was opened
  return list[ed.i]?.name === ed.name ? ed.i : list.findIndex(p => p.name === ed.name);
}
async function putPresets(data) {
  await api("/api/presets", { method: "PUT", body: JSON.stringify(data) });
  data.poses ||= []; S.presets = data;
}
function closePresetForm(msg) {
  renderPresets(); renderPresetList(); clearNewPreset();
  $("#newPresetModal").classList.add("hidden"); toast(msg);
}
async function saveNewPreset() {
  const kind = S.newKind, ed = S.editPreset;
  let [name, typedGroup, prompt, negative, description] = PRESET_BOXES.map(s => $(s).value.trim());
  if (kind === "styles" && typedGroup.toLowerCase() === "styles") typedGroup = "";   // Styles itself is the no-folder place
  if (kind === "styles" && ["characters", "poses"].includes(typedGroup.toLowerCase()))
    return presetFormError(`"${typedGroup}" is already a heading of its own. Pick another folder name.`);
  if (!name) return presetFormError("Give the preset a name.");
  $("#npSave").disabled = $("#npDelete").disabled = true;
  try {
    const data = await api("/api/presets");  // the saved file, not this page's copy; if it can't be read, nothing is written
    const list = data[kind] ||= [];
    const at = ed ? presetIndex(list, ed) : -1;
    if (ed && at < 0) return presetFormError("This preset is no longer in the saved presets, so nothing was changed.");
    const p = ed ? list[at] : {};            // an edited preset keeps its other settings (LoRAs, ratio, tip)
    if (!prompt && !negative && !p.loras?.length) return presetFormError("Write a prompt for the preset.");
    if (list.some((q, i) => i !== at && (q.name || "").toLowerCase() === name.toLowerCase()))
      return presetFormError(`There is already a ${PRESET_KIND[kind]} called "${name}". Pick another name.`);
    // "expressions" joins the existing "Expressions" instead of starting a second group
    const group = presetGroups(kind, list).find(g => g.toLowerCase() === typedGroup.toLowerCase()) || typedGroup;
    const was = p.group || "", label = presetLabel({ name, group }).toLowerCase();
    if (kind === "styles" && group && list.some((q, i) => i !== at && q.group === group && presetLabel(q).toLowerCase() === label))
      return presetFormError(`${group} already has "${presetLabel({ name, group })}". Pick another name.`);
    p.name = name; p.prompt = prompt;
    if (negative || "negative" in p) p.negative = negative;
    if (description) p.description = description; else delete p.description;
    if (kind === "poses") p.group = group || "Other";
    if (kind === "styles") { if (group) p.group = group; else delete p.group; }
    if (!ed) list.push(p);
    await putPresets(data);
    if (ed) {                                // a renamed preset that is on stays on
      S.active = new Set([...S.active].map(k => k === PRESET_KEY[kind] + ed.name ? PRESET_KEY[kind] + name : k));
    }
    if (!ed || (p.group || "") !== was) {    // unfold its group so a new or moved preset is in view
      const open = openPresetGroups();
      if (kind !== "styles" || !p.group) open.add(kind);
      if (p.group) open.add(kind + "/" + p.group);
      store.set("arrisa.presetGroups", JSON.stringify([...open]));
    }
    closePresetForm(`Saved "${name}"`);
  } catch (e) { presetFormError("Couldn't save: " + e.message); }
  finally { $("#npSave").disabled = $("#npDelete").disabled = false; }
}
async function deletePreset() {
  const ed = S.editPreset;
  if (!ed || !confirm(`Delete the ${PRESET_KIND[ed.kind]} "${ed.name}"? This can't be undone. Your images are not affected.`)) return;
  $("#npSave").disabled = $("#npDelete").disabled = true;
  try {
    const data = await api("/api/presets"), list = data[ed.kind] || [];
    const at = presetIndex(list, ed);
    if (at < 0) return presetFormError("This preset is no longer in the saved presets, so nothing was changed.");
    list.splice(at, 1);
    await putPresets(data);
    S.active.delete(PRESET_KEY[ed.kind] + ed.name);
    closePresetForm(`Deleted "${ed.name}"`);
  } catch (e) { presetFormError("Couldn't delete: " + e.message); }
  finally { $("#npSave").disabled = $("#npDelete").disabled = false; }
}

function activePresetNames() {             // saved with the image, for the details panel; null when none are on
  const names = k => [...S.active].filter(a => a[0] === k && findPreset(a)).map(a => a.slice(2));
  const p = { characters: names("c"), poses: names("p"), styles: names("s") };
  return Object.values(p).some(n => n.length) ? p : null;
}
function presetsSummary(p) {
  return [["Characters", p?.characters], ["Pose", p?.poses], ["Styles", p?.styles]]
    .filter(([, n]) => n?.length).map(([label, n]) => `${label}: ${n.join(", ")}`).join("\n");
}

// The prompt as he typed it, without preset wording. Saved in extra.typed. For images made before that existed it is
// worked out only when the wording of every preset listed is found, unchanged, exactly where composePrompt put it; else null.
function typedText(it) {
  const x = it.extra || {}, names = x.presets;
  if (x.typed) return x.typed;
  if (!names) return null;
  const get = (k, list) => (list || []).map(n => findPreset(k + ":" + n));
  const pre = [...get("c", names.characters), ...get("p", names.poses)], post = get("s", names.styles);
  if ([...pre, ...post].some(p => !p)) return null;
  const head = pre.filter(p => p.prompt).map(p => p.prompt + ", ").join(""), tail = post.filter(p => p.prompt).map(p => ", " + p.prompt).join("");
  const qp = famDefs()[x.family]?.quality_prefix ?? S.defaults.quality_prefix;
  let t = it.prompt || "";
  if (qp && t.startsWith(qp)) t = t.slice(qp.length);
  if (t.length <= head.length + tail.length || !t.startsWith(head) || !t.endsWith(tail)) return null;
  let neg = it.negative || "";
  const negs = [...pre, ...post].map(p => p.negative).filter(Boolean);
  while (neg !== null && negs.length) {      // preset negatives sit at the end, in the order they were switched on
    const i = negs.findIndex(n => neg === n || neg.endsWith(", " + n));
    if (i < 0) neg = null; else neg = neg.slice(0, -negs.splice(i, 1)[0].length).replace(/, $/, "");
  }
  return { prompt: t.slice(head.length, t.length - tail.length), negative: neg };
}

// ---------- modes: txt2img / img2img / inpaint ----------
function setMode(m) {
  if (m !== "txt2img" && !S.src) { S.pendingMode = m; $("#srcFile").click(); return; }
  S.mode = m;
  $$("#modeTabs button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
  $("#ratioSec").classList.toggle("dimmed", m !== "txt2img");
  $("#ratioNote").classList.toggle("hidden", m === "txt2img");
  if (m !== "txt2img") setRange("#denoise", m === "inpaint" ? (S.defaults.inpaint_denoise ?? 0.9) : (S.defaults.img2img_denoise ?? 0.6));
  if (!S.busy) $("#generate").textContent = MODE_LABEL[m];
  renderSource();
  renderRegions();
}

function setSource(src, mode) {     // src: {item} (gallery) or {data, name} (upload)
  const url = src.item ? imgSrc(src.item) : src.data;
  const im = new Image();
  im.onload = () => {
    S.src = { ...src, url, w: im.naturalWidth || src.item?.width || 1024, h: im.naturalHeight || src.item?.height || 1024, mask: null, maskPaint: null };
    const m = mode || (S.mode === "txt2img" ? "img2img" : S.mode);
    if (m !== S.mode) setMode(m); else renderSource();
    if (m === "inpaint") openMask();
  };
  im.onerror = () => toast("Couldn't load that image", true);
  im.src = url;
}

function renderSource() {
  const on = S.mode !== "txt2img" && S.src;
  $("#srcPanel").classList.toggle("hidden", !on);
  if (!on) return;
  $("#srcThumb").src = S.src.url;
  const where = S.src.item ? `Gallery #${S.src.item.id}` : (S.src.name || "Uploaded image");
  const out = S.mode === "img2img" ? " → resized to ~1 MP, same shape" : "";
  $("#srcLabel").textContent = `${where} · ${S.src.w} × ${S.src.h}${out}`;
  const inp = S.mode === "inpaint";
  $("#inpOpts").classList.toggle("hidden", !inp);
  $("#maskEdit").classList.toggle("hidden", !inp);
  $("#maskState").textContent = inp ? (S.src.mask ? "✓ mask ready" : "no mask yet") : "";
}

function clearSource() { S.src = null; setMode("txt2img"); }

async function pickSourceFile(f) {
  if (!f || !f.type.startsWith("image/")) return;
  const mode = S.pendingMode || (S.mode === "txt2img" ? "img2img" : S.mode);
  S.pendingMode = null;
  setSource({ data: await fileToDataURL(f), name: f.name }, mode);
}

// ---------- pose (ControlNet) ----------
async function setPose(f) {
  if (!f || !f.type.startsWith("image/")) return;
  S.pose = await fileToDataURL(f);
  $("#posePreview").src = S.pose;
  $("#poseWrap").classList.remove("hidden"); $("#poseDrop").classList.add("hidden");
  $("#poseOn").checked = true; $("#poseBox").classList.remove("hidden");
}
function clearPose() {
  S.pose = null; $("#posePreview").removeAttribute("src");
  $("#poseWrap").classList.add("hidden"); $("#poseDrop").classList.remove("hidden");
}

// ---------- generate ----------
async function generate() {
  if (S.busy) return;
  const model = $("#model").value;
  if (!model) return toast("Pick a model first", true);
  const { pos, neg } = composePrompt();
  const regs = regionsActive() ? regionBody() : null;
  if (regs && !regs.regions.some(r => r.prompt)) return toast("Write at least one region prompt, or switch Regions off", true);
  if (!pos && !regs) return toast("Write a prompt first", true);
  store.set("arrisa.model", model);
  const batch = +$("#batch").value;
  const mi = modelInfo(model);
  const body = {
    prompt: pos, negative: neg, model, family: S.family, loader: mi.loader || "checkpoint", loras: getLoras(),
    width: S.size[0], height: S.size[1], seed: +$("#seed").value,
    steps: +$("#steps").value, cfg: +$("#cfg").value,
    sampler: $("#sampler").value || S.defaults.sampler,
    scheduler: $("#scheduler").value || S.defaults.scheduler,
    batch, quality_prefix: $("#qprefix").checked, presets: activePresetNames(),
    typed: { prompt: $("#prompt").value.trim(), negative: $("#negative").value.trim() },
  };
  if (regs) body.regions = regs;
  if (mi.loader === "unet") { body.text_encoder = $("#textEnc").value || null; body.vae = $("#vaeSel").value || null; }
  if ($("#faceOn").checked) { body.face = true; body.face_denoise = +$("#faceDn").value; }
  if ($("#handOn").checked) { body.hands = true; body.hand_denoise = +$("#handDn").value; }
  if ($("#poseOn").checked) {
    if (!S.pose) return toast("Add a pose reference, or switch Pose off", true);
    const cn = $("#poseModel").value;
    if (!cn) return toast("No ControlNet model found (models/controlnet)", true);
    store.set("arrisa.cn", cn);
    body.controlnet = { image_b64: S.pose, model: cn, strength: +$("#poseStr").value,
                        end: +$("#poseEnd").value, preprocess: $("#posePre").checked };
  }
  let url = "/api/generate", aspect = S.size;
  if (S.mode !== "txt2img") {
    if (!S.src) return setMode(S.mode);
    Object.assign(body, S.src.item ? { source_id: S.src.item.id } : { image_b64: S.src.data });
    body.denoise = +$("#denoise").value;
    aspect = [S.src.w, S.src.h];
    url = "/api/img2img";
    if (S.mode === "inpaint") {
      if (!S.src.mask) { toast("Paint the area to change first"); return openMask(); }
      Object.assign(body, { mask_b64: S.src.mask, grow: +$("#grow").value, inpaint_mode: $("#inpMode").value });
      url = "/api/inpaint";
    }
  }
  try {
    setBusy(true, batch, aspect);
    const job = await post(url, body);
    await track(job.id, batch);
  } catch (e) { toast(`${MODE_LABEL[S.mode]} failed: ` + e.message, true); }
  finally { setBusy(false); }
}

function setBusy(on, n = 1, aspect = S.size) {
  S.busy = on; $("#generate").disabled = on;
  $("#generate").textContent = on ? "Working…" : MODE_LABEL[S.mode];
  $("#progress").classList.toggle("hidden", !on);
  $$(".card.pending").forEach(c => c.remove());
  if (on) {
    $("#bar").style.width = "0"; $("#progText").textContent = "Queued…";
    for (let i = 0; i < n; i++) {
      const c = document.createElement("div"); c.className = "card pending"; c.textContent = "✦";
      c.style.aspectRatio = `${aspect[0]}/${aspect[1]}`;
      $("#gallery").prepend(c);
    }
  }
}

async function track(id, total) {
  let shown = 0;
  while (true) {
    const j = await api(`/api/jobs/${id}`);
    const done = j.image_ids.length;
    $("#bar").style.width = `${(done / total) * 100}%`;
    $("#progText").textContent = j.state === "queued" ? "Queued…" : `Rendering ${j.progress}`;
    for (; shown < done; shown++) {
      const item = await api(`/api/gallery/${j.image_ids[shown]}`);
      document.querySelector(".card.pending")?.remove();
      $("#gallery").prepend(card(item));
    }
    if (j.state === "error") throw new Error(j.error);
    if (j.state === "done") return j;
    await new Promise(r => setTimeout(r, 700));
  }
}

async function runSingle(url, body, it, doneMsg) {   // one-image jobs: upscale, face / hand fix
  if (S.busy) return toast("Wait for the current job to finish");
  setBusy(true, 1, [it.width || 2, it.height || 3]);
  try { const job = await post(url, body); await track(job.id, 1); toast(doneMsg); }
  finally { setBusy(false); }
}

// ---------- gallery ----------
// 📝 on a card: imports count once they have a prompt or a note; images made here always have a prompt, so only a note counts
const hasNotes = it => !!((it.extra || {}).notes || "").trim() || (it.kind === "imported" && !!(it.prompt || "").trim());
// Notes filter (the search itself is HAS_NOTES in backend/db.py, same rule)
const fitsNotes = it => !$("#fNotes").value || ($("#fNotes").value === "yes") === hasNotes(it);

function card(it) {
  S.items[it.id] = it;
  const c = document.createElement("div");
  c.className = "card" + (S.sel.has(it.id) ? " selected" : ""); c.dataset.id = it.id;
  const nAl = (it.albums || []).length;      // how many albums this image is in
  c.innerHTML = `<img loading="lazy" src="${imgSrc(it)}" alt="" draggable="false"><span class="chk">✓</span>
    ${nAl ? `<span class="inAlbum" title="In ${nAl} album${nAl === 1 ? "" : "s"}">📁${nAl > 1 ? nAl : ""}</span>` : ""}
    ${hasNotes(it) ? '<span class="hasNotes">📝</span>' : ""}
    ${BADGE[it.kind] ? `<span class="badge k-${it.kind}">${BADGE[it.kind]}</span>` : ""}
    ${it.favorite ? '<span class="fav">★</span>' : ""}
    <div class="ov"><button data-a="fav" title="Favorite">${it.favorite ? "★" : "☆"}</button>
    <button data-a="album" class="${nAl ? "lit" : ""}" title="${nAl ? `In ${nAl} album${nAl === 1 ? "" : "s"} (click to change)` : "Add to album"}">📁${nAl > 1 ? nAl : ""}</button>
    <button data-a="download" title="Download">⬇</button><button data-a="delete" title="Delete">🗑</button></div>`;
  c.onclick = e => {
    if (S.selecting || e.ctrlKey || e.metaKey || e.shiftKey) {      // pick several
      e.preventDefault(); e.stopPropagation();
      if (!S.selecting) setSelecting(true);
      return toggleSel(it.id, e.shiftKey);
    }
    const b = e.target.closest("button"), a = b?.dataset.a;
    if (a) { e.stopPropagation(); act(a, it, c, b); } else openLightbox(S.items[it.id] || it);
  };
  bindCardDrag(c);
  return c;
}

let searchTimer;
let galleryReq = 0;
async function loadGallery(reset) {
  const req = ++galleryReq;                     // a newer load wins; stops double cards on quick filter changes
  if (reset) { S.offset = 0; $("#gallery").innerHTML = ""; }
  updateAlbumBar();
  const q = new URLSearchParams({ q: $("#search").value, model: $("#fModel").value,
    favorites: $("#fFav").checked, album: ($("#fAlbum").value === "none" ? 0 : $("#fAlbum").value || 0), kind: $("#fKind").value,
    notes: $("#fNotes").value,
    limit: 60, offset: S.offset });
  if ($("#fAlbum").value === "none") q.set("unsorted", "true");
  try {
    const items = await api(`/api/gallery?${q}`);
    if (req !== galleryReq) return;
    items.forEach(i => $("#gallery").append(card(i)));
    S.offset += items.length;
    $("#more").classList.toggle("hidden", items.length < 60);
  } catch (e) { toast("Gallery error: " + e.message, true); }
}

async function act(a, it, cardEl, btn) {
  try {
    if (a === "fav") {
      it.favorite = !it.favorite;
      await api(`/api/gallery/${it.id}/favorite?fav=${it.favorite}`, { method: "POST" });
      cardEl?.replaceWith(card(it));
      if (S.current?.id === it.id) renderLightbox(it);
    } else if (a === "edit") {
      openEdit(it);
    } else if (a === "remix") {
      remix(it); closeLightbox();
    } else if (a === "img2img" || a === "inpaint") {
      closeLightbox(); setSource({ item: it }, a); toTop();
      if (a === "img2img") toast("Source set. Adjust the prompt and denoise, then Transform.");
    } else if (a === "face") {
      await runSingle(`/api/gallery/${it.id}/face`, { denoise: +$("#faceDn").value }, it, "Face fixed ✦");
    } else if (a === "hands") {
      await runSingle(`/api/gallery/${it.id}/hands`, { denoise: +$("#handDn").value }, it, "Hands fixed ✦");
    } else if (a === "upscale") {
      await runSingle(`/api/gallery/${it.id}/upscale`, { upscaler: $("#upscaler").value || S.defaults.upscaler },
                      { width: it.width * 2, height: it.height * 2 }, "Upscaled ✦");
    } else if (a === "album") {
      albumMenu(it, btn || cardEl);
    } else if (a === "i2p") {
      closeLightbox(); img2prompt({ item: it });
    } else if (a === "download") {
      const l = document.createElement("a"); l.href = imgSrc(it);
      l.download = it.file; l.click();
    } else if (a === "delete") {
      if (!confirm("Delete this image permanently?")) return;
      await api(`/api/gallery/${it.id}`, { method: "DELETE" });
      document.querySelector(`.card[data-id="${it.id}"]`)?.remove(); closeLightbox();
      S.sel.delete(it.id); updateSel();
      if (it.albums?.length) loadAlbums();
    }
  } catch (e) { toast(e.message, true); }
}

function toTop() { window.scrollTo(0, 0); $("main").scrollTo(0, 0); }

function remix(it, typed) {                // typed: fill in only his own wording and switch the image's presets back on
  if (it.kind === "imported" && !it.prompt) {
    return toast("This image has no saved prompt yet. Use ✎ Edit prompt / notes to add one (or ✎ Image → Prompt to generate one), then Remix.", true);
  }
  if ([...$("#model").options].some(o => o.value === it.model) && $("#model").value !== it.model) {
    $("#model").value = it.model; showModelNote(); syncFamilySelect(); applyFamily();     // before the settings below, so they win
  }
  let p = it.prompt || "";
  const qp = (famDefs()[it.extra?.family]?.quality_prefix ?? S.defaults.quality_prefix) || "";
  if (qp && p.startsWith(qp)) { p = p.slice(qp.length); $("#qprefix").checked = true; }
  else $("#qprefix").checked = false;
  $("#prompt").value = p; $("#negative").value = remixRegions(it.extra || {}, it.negative || "");
  S.active.clear();
  let gone = [];
  if (typed) {
    $("#prompt").value = typed.prompt;
    if (typed.negative != null) $("#negative").value = typed.negative;
    const n = it.extra?.presets || {};
    const keys = [["c", n.characters], ["p", n.poses], ["s", n.styles]].flatMap(([k, l]) => (l || []).map(v => k + ":" + v));
    gone = keys.filter(k => !findPreset(k)).map(k => k.slice(2));
    keys.filter(k => findPreset(k)).forEach(k => S.active.add(k));   // not togglePreset: the image's own LoRAs and size are set below
  }
  renderPresets();
  if ([...$("#model").options].some(o => o.value === it.model)) $("#model").value = it.model;
  $("#loras").innerHTML = ""; (it.loras || []).forEach(l => addLora(l.name, l.strength));
  if (it.steps != null) $("#steps").value = it.steps;
  if (it.cfg != null) $("#cfg").value = it.cfg;
  if (it.seed != null) $("#seed").value = it.seed;
  if (it.sampler) $("#sampler").value = it.sampler;
  if (it.scheduler) $("#scheduler").value = it.scheduler;
  const x = it.extra || {};
  $("#faceOn").checked = !!x.face; if (x.face_denoise) setRange("#faceDn", x.face_denoise);
  $("#handOn").checked = !!x.hands; if (x.hand_denoise) setRange("#handDn", x.hand_denoise);
  if (x.controlnet) { setRange("#poseStr", x.controlnet.strength ?? 0.8); setRange("#poseEnd", x.controlnet.end ?? 1); }
  if (it.kind === "gen" || it.kind === "upscale") {
    const w = it.kind === "upscale" ? it.width / 2 : it.width, h = it.kind === "upscale" ? it.height / 2 : it.height;
    S.size = [w, h];
    [S.ratio, S.tier] = matchSize(w, h); S.orient = null; renderRatios();
  }
  toTop();
  if (gone.length) return toast(`Your prompt is loaded, but these presets no longer exist: ${gone.join(", ")}`, true);
  toast(x.controlnet ? "Settings loaded (re-add the pose image to reuse it). Seed is fixed; set -1 for variations."
                     : "Settings loaded. Seed is fixed; set it to -1 for new variations.");
}

// ---------- lightbox ----------
function openLightbox(it) { S.current = it; renderLightbox(it); $("#lightbox").classList.remove("hidden"); }
// ---------- browse + full-screen viewer ----------
const galleryIds = () => $$("#gallery .card[data-id]").map(c => +c.dataset.id);
function navInfo() {
  const ids = galleryIds(), i = S.current ? ids.indexOf(S.current.id) : -1;
  return { ids, i };
}
function updateNav() {
  const { ids, i } = navInfo(), more = !$("#more").classList.contains("hidden");
  const txt = i >= 0 ? `${i + 1} / ${ids.length}${more ? "+" : ""}` : "";
  $("#lbCount").textContent = txt; $("#vCount").textContent = txt;
  const noPrev = i <= 0, noNext = i < 0 || (i >= ids.length - 1 && !more);
  ["#lbPrev", "#vPrev"].forEach(s => $(s).classList.toggle("off", noPrev));
  ["#lbNext", "#vNext"].forEach(s => $(s).classList.toggle("off", noNext));
}
let navBusy = false;
async function step(d) {
  if (!S.current || navBusy) return;
  let { ids, i } = navInfo();
  if (i < 0) return;
  let j = i + d;
  if (j >= ids.length && !$("#more").classList.contains("hidden")) {
    navBusy = true;
    try { await loadGallery(false); } finally { navBusy = false; }
    ids = galleryIds();
  }
  if (j < 0 || j >= ids.length) return;
  const it = S.items[ids[j]];
  if (!it) return;
  S.current = it; renderLightbox(it);
  if (!$("#viewer").classList.contains("hidden")) { $("#vImg").src = imgSrc(it); }
  document.querySelector(`#gallery .card[data-id="${it.id}"]`)?.scrollIntoView({ block: "nearest" });
  updateNav();
}
const V = { z: 1, fit: 1, x: 0, y: 0, drag: null };
function vApply() {
  $("#vImg").style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.z})`;
  const pct = Math.round(V.z * 100);
  $("#vZoom").textContent = Math.abs(V.z - V.fit) < 0.001 ? `Fit · ${pct}%` : `${pct}%`;
  $("#vStage").classList.toggle("zoomed", V.z > V.fit + 0.001);
}
function vFit() {
  const img = $("#vImg"), st = $("#vStage");
  const w = img.naturalWidth || 1, h = img.naturalHeight || 1;
  V.fit = Math.min(st.clientWidth / w, st.clientHeight / h, 1);
  V.z = V.fit; V.x = (st.clientWidth - w * V.z) / 2; V.y = (st.clientHeight - h * V.z) / 2; vApply();
}
function vZoomAt(nz, cx, cy) {
  const img = $("#vImg"), st = $("#vStage");
  nz = Math.max(V.fit * 0.5, Math.min(8, nz));
  if (cx === undefined) { cx = st.clientWidth / 2; cy = st.clientHeight / 2; }
  V.x = cx - (cx - V.x) * (nz / V.z); V.y = cy - (cy - V.y) * (nz / V.z); V.z = nz;
  if (nz <= V.fit + 0.001) return vFit();
  vApply();
}
function openViewer() {
  if (!S.current) return;
  const img = $("#vImg");
  img.onload = vFit;
  img.src = imgSrc(S.current);
  $("#viewer").classList.remove("hidden");
  try { $("#viewer").classList.toggle("bare", localStorage.getItem("arrisaViewerBare") === "1"); } catch (e) {}
  if (img.complete && img.naturalWidth) vFit();
  updateNav();
}
function closeViewer() { $("#viewer").classList.add("hidden"); }
function setBars(hide) {                       // H key or the 👁 button: hide / show the zoom bar and hint
  $("#viewer").classList.toggle("bare", hide);
  try { localStorage.setItem("arrisaViewerBare", hide ? "1" : "0"); } catch (e) {}
}
function toggleBars() { setBars(!$("#viewer").classList.contains("bare")); }
function bindViewer() {
  $("#lbImg").onclick = openViewer;
  $("#lbPrev").onclick = e => { e.stopPropagation(); step(-1); };
  $("#lbNext").onclick = e => { e.stopPropagation(); step(1); };
  $("#vPrev").onclick = () => step(-1);
  $("#vNext").onclick = () => step(1);
  $("#vIn").onclick = () => vZoomAt(V.z * 1.25);
  $("#vOut").onclick = () => vZoomAt(V.z / 1.25);
  $("#vFit").onclick = vFit;
  $("#vReal").onclick = () => vZoomAt(1);
  $("#vBack").onclick = closeViewer;
  $("#vEye").onclick = toggleBars;
  const st = $("#vStage");
  st.addEventListener("wheel", e => {
    e.preventDefault(); const r = st.getBoundingClientRect();
    vZoomAt(V.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  st.ondblclick = e => {
    const r = st.getBoundingClientRect();
    if (V.z > V.fit + 0.001) vFit(); else vZoomAt(Math.max(V.fit * 2.5, 1), e.clientX - r.left, e.clientY - r.top);
  };
  st.onpointerdown = e => { V.drag = { x: e.clientX - V.x, y: e.clientY - V.y, moved: false }; st.setPointerCapture(e.pointerId); };
  st.onpointermove = e => { if (!V.drag || V.z <= V.fit + 0.001) return; V.drag.moved = true;
    V.x = e.clientX - V.drag.x; V.y = e.clientY - V.drag.y; vApply(); };
  st.onpointerup = st.onpointercancel = () => { V.drag = null; };
  st.onclick = e => { if (e.target === st && V.z <= V.fit + 0.001) closeViewer(); };
  window.addEventListener("resize", () => { if (!$("#viewer").classList.contains("hidden")) vFit(); });
}
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;

function closeLightbox() {
  // an edited image that no longer fits the Notes filter leaves the gallery now, not while you're still browsing from it
  S.edited.forEach(id => { if (S.items[id] && !fitsNotes(S.items[id])) { cardOf(id)?.remove(); S.sel.delete(id); } });
  if (S.edited.size) { S.edited.clear(); updateSel(); }
  closeViewer(); $("#lightbox").classList.add("hidden"); S.current = null; S.editing = false; hideAlbumMenu();
}

// ---------- edit prompt / negative / notes ----------
function openEdit(it) {
  S.editing = true;
  $("#lbInfo").innerHTML = `<div class="lbEdit">
    <b>Prompt</b><textarea id="edPrompt" placeholder="Paste or type the prompt for this image"></textarea>
    <b>Negative prompt</b><textarea id="edNeg"></textarea>
    <b>Notes</b><textarea id="edNotes" placeholder="Anything you want to remember: model, LoRA, where it came from..."></textarea>
    <div class="edBtns"><button id="edSave" class="primary">Save</button><button id="edCancel">Cancel</button></div></div>`;
  $("#edPrompt").value = it.prompt || "";
  $("#edNeg").value = it.negative || "";
  $("#edNotes").value = (it.extra || {}).notes || "";
  $("#edCancel").onclick = () => renderLightbox(it);
  $("#edSave").onclick = () => saveEdit(it);
  $("#edPrompt").focus();
}
async function saveEdit(it) {
  const btn = $("#edSave"); btn.disabled = true;
  try {
    const r = await post(`/api/gallery/${it.id}/edit`,
      { prompt: $("#edPrompt").value, negative: $("#edNeg").value, notes: $("#edNotes").value });
    const fit = fitsNotes(it);
    it.prompt = r.prompt; it.negative = r.negative; it.extra = r.extra;
    // the edit moved it in or out of the Notes filter: keep "load more" in step so it doesn't skip an image
    if (fit !== fitsNotes(it)) S.offset = Math.max(0, S.offset + (fit ? -1 : 1));
    document.querySelector(`.card[data-id="${it.id}"]`)?.replaceWith(card(it));
    S.edited.add(it.id);
    renderLightbox(it);
    toast("Saved ✦");
  } catch (e) { btn.disabled = false; toast("Couldn't save: " + e.message, true); }
}

function renderLightbox(it) {
  S.editing = false;
  setTimeout(updateNav);
  $("#lbImg").src = imgSrc(it);
  const f = (k, v) => v === undefined || v === null || v === "" ? "" : `<div><b>${k}</b><p>${esc(v)}</p></div>`;
  const x = it.extra || {};
  const cn = x.controlnet ? `${x.controlnet.model} @ ${x.controlnet.strength}${x.controlnet.preprocess === false ? " (skeleton)" : ""}` : "";
  const src = x.source === "upload" ? "Uploaded image" : x.source === "import" ? "Imported from your PC"
    : it.parent_id ? `Gallery #${it.parent_id}` : "";
  const typed = typedText(it);
  const mine = typed ? (typed.prompt && typed.prompt !== it.prompt ? `<div id="lbTyped"><b>Your prompt (without presets)</b><p>${esc(typed.prompt)}</p>
      <span class="chips small"><button id="lbCopy">Copy</button><button id="lbUse" title="Puts this in the prompt box, with the same presets and settings">Use this prompt</button></span></div>` : "")
    : x.presets ? f("Your prompt (without presets)", "Not available for this older image, because a preset it used has changed since.") : "";
  $("#lbInfo").innerHTML = f("Type", KIND[it.kind] || it.kind) + f("Notes", x.notes) + f("Presets", presetsSummary(x.presets)) + mine + f(x.regions ? "Shared scene" : "Prompt", it.prompt) +
    f("Regions", regionsSummary(x.regions)) + f("Negative", it.negative) + f("Model", it.model) +
    f("Engine", x.family && x.family !== "sdxl" ? famLabel(x.family) + (x.loader === "unet" ? `\n${x.text_encoder || ""} · ${x.vae || ""}` : "") : "") +
    f("LoRAs", (it.loras || []).map(l => `${l.name} @ ${l.strength ?? 0.8}`).join("\n")) +
    f("Size", it.width ? `${it.width} × ${it.height}` : "") + f("Seed", it.seed) +
    f("Steps / CFG", it.steps != null ? `${it.steps} / ${it.cfg ?? ""}` : "") +
    f("Sampler", it.sampler ? `${it.sampler}${it.scheduler ? " · " + it.scheduler : ""}` : "") +
    f("Source", src) + f("Original file", x.original_name) +
    f("Settings", it.kind === "imported" ? (x.metadata ? "Read from the file" : "None in the file") : "") +
    f("Denoise", x.denoise) +
    f("Mask", x.grow !== undefined ? `grow ${x.grow}px · ${x.inpaint_mode || "blend"}` : "") +
    f("Pose", cn) + f("Face fix", x.face ? `denoise ${x.face_denoise ?? ""}` : "") +
    f("Hand fix", x.hands ? `denoise ${x.hand_denoise ?? ""}` : "") +
    f("Created", new Date(it.created * 1000).toLocaleString());
  if ($("#lbTyped")) {
    $("#lbUse").onclick = () => { remix(it, typed); closeLightbox(); };
    $("#lbCopy").onclick = () => navigator.clipboard.writeText(typed.prompt).then(() => toast("Copied"), () => toast("Couldn't copy. Select the text and press Ctrl+C.", true));
  }
  $('.lbBtns [data-act="fav"]').textContent = it.favorite ? "★ Favorited" : "☆ Favorite";
  renderLbAlbums(it);
}
function renderLbAlbums(it) {
  const names = (it.albums || []).map(id => S.albums.find(a => a.id === id)).filter(Boolean);
  $("#lbAlbums").innerHTML = names.map(a => `<button data-rm="${a.id}" title="Remove from album">${esc(a.name)} ✕</button>`).join("") +
    `<button class="add" data-addal>+ Add</button>`;
  $$("#lbAlbums [data-rm]").forEach(b => b.onclick = () => toggleAlbum(it, +b.dataset.rm, false));
  $("#lbAlbums [data-addal]").onclick = e => albumMenu(it, e.currentTarget);
}

// ---------- albums ----------
async function loadAlbums() {
  S.albums = await api("/api/albums").catch(() => []);
  const sel = $("#fAlbum"), cur = sel.value;
  sel.innerHTML = '<option value="">All images</option><option value="none">Not in any album</option>' +
    S.albums.map(a => `<option value="${a.id}">📁 ${esc(a.name)} (${a.count})</option>`).join("");
  if (cur === "none" || S.albums.some(a => String(a.id) === cur)) sel.value = cur;
  else if (cur) { sel.value = ""; loadGallery(true); }
  if (!$("#albumModal").classList.contains("hidden")) renderAlbumModal();
  if (S.current) renderLbAlbums(S.current);
  updateAlbumBar();
}

async function toggleAlbum(it, albumId, on) {
  try {
    if (on) await post(`/api/albums/${albumId}/images`, { image_ids: [it.id] });
    else await api(`/api/albums/${albumId}/images/${it.id}`, { method: "DELETE" });
    it.albums = on ? [...new Set([...(it.albums || []), albumId])] : (it.albums || []).filter(x => x !== albumId);
    if (!on && String(albumId) === $("#fAlbum").value) document.querySelector(`.card[data-id="${it.id}"]`)?.remove();
    else refreshCard(it);
    const a = S.albums.find(x => x.id === albumId);
    toast(on ? `Added to ${a?.name ?? "album"}` : `Removed from ${a?.name ?? "album"}`);
    await loadAlbums();
    if (!$("#albumMenu").classList.contains("hidden") && S.menuItem === it) albumMenu(it);
  } catch (e) { toast(e.message, true); }
}

async function createAlbum(name) {
  name = (name || "").trim();
  if (!name) return null;
  try { const a = await post("/api/albums", { name }); await loadAlbums(); return a; }
  catch (e) { toast(e.message.includes("already exists") ? "That album already exists" : e.message, true); return null; }
}

function albumMenu(it, anchor) {
  const m = $("#albumMenu");
  S.menuItem = it;
  m.innerHTML = `<div class="pmTitle">Albums</div>` +
    (S.albums.length ? S.albums.map(a => `<label class="row"><input type="checkbox" data-al="${a.id}"${(it.albums || []).includes(a.id) ? " checked" : ""}>
      ${esc(a.name)}<span>${a.count}</span></label>`).join("") : `<div class="hint">No albums yet.</div>`) +
    `<div class="row"><input id="pmNew" placeholder="New album…" maxlength="60"><button id="pmAdd" class="mini">+</button></div>`;
  m.querySelectorAll("[data-al]").forEach(cb => cb.onchange = () => toggleAlbum(it, +cb.dataset.al, cb.checked));
  const add = async () => { const a = await createAlbum($("#pmNew").value); if (a) await toggleAlbum(it, a.id, true); };
  $("#pmAdd").onclick = add;
  $("#pmNew").onkeydown = e => { if (e.key === "Enter") add(); };
  m.classList.remove("hidden");
  if (anchor) {   // re-renders (after a toggle) keep the current position
    const r = anchor.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - m.offsetHeight - 8)) + "px";
  }
}
function hideAlbumMenu() { $("#albumMenu").classList.add("hidden"); S.menuItem = null; }

function renderAlbumModal() {
  $("#albumList").innerHTML = S.albums.length ? S.albums.map(a => `<div class="albRow" data-id="${a.id}">
      ${a.cover ? `<img data-open src="${imgSrc({ file: a.cover })}" alt="" title="Open album">` : '<div class="noCover" data-open title="Open album"></div>'}
      <input value="${esc(a.name)}" maxlength="60" title="Rename: edit and press Enter">
      <span class="cnt" data-open title="Open album">${a.count} image${a.count === 1 ? "" : "s"}</span>
      ${a.cover_id ? '<button data-rc title="Go back to using the first image as the cover">↺</button>' : ""}
      <button data-v class="gradient" title="Open this album in the gallery">Open</button><button data-d class="danger" title="Delete album (images stay)">🗑</button></div>`).join("")
    : `<div class="hint">No albums yet. Create one below, then use 📁 on any image.</div>`;
  $$("#albumList .albRow").forEach(row => {
    const id = +row.dataset.id, inp = row.querySelector("input"), a = S.albums.find(x => x.id === id);
    const rename = async () => {
      const name = inp.value.trim();
      if (!name || name === a.name) { inp.value = a.name; return; }
      try { await post(`/api/albums/${id}`, { name }, "PUT"); toast("Album renamed"); await loadAlbums(); }
      catch (e) { toast(e.message.includes("already exists") ? "That name is taken" : e.message, true); inp.value = a.name; }
    };
    inp.onkeydown = e => { if (e.key === "Enter") inp.blur(); };
    inp.onblur = rename;
    const open = () => { $("#fAlbum").value = id; $("#albumModal").classList.add("hidden"); setSelecting(false); loadGallery(true); };
    row.querySelector("[data-v]").onclick = open;
    row.querySelectorAll("[data-open]").forEach(el => el.onclick = open);
    const rc = row.querySelector("[data-rc]");
    if (rc) rc.onclick = async () => {
      try { await post(`/api/albums/${id}`, { clear_cover: true }, "PATCH"); toast("Cover reset"); await loadAlbums(); }
      catch (e) { toast(errText(e), true); }
    };
    row.querySelector("[data-d]").onclick = async () => {
      if (!confirm(`Delete album "${a.name}"? The images stay in your gallery.`)) return;
      try { await api(`/api/albums/${id}`, { method: "DELETE" }); toast("Album deleted"); await loadAlbums(); }
      catch (e) { toast(e.message, true); }
    };
  });
}


// ---------- album order, selection, import (v4) ----------
const selIds = () => { const ids = galleryIds(); return [...ids.filter(i => S.sel.has(i)), ...[...S.sel].filter(i => !ids.includes(i))]; };
const cardOf = id => document.querySelector(`#gallery .card[data-id="${id}"]`);

function updateAlbumBar() {
  const id = +($("#fAlbum").value || 0), a = S.albums.find(x => x.id === id) || null;
  S.album = a;
  S.dragOK = !!a && (a.sort || "custom") === "custom";
  $("#albumBar").classList.toggle("hidden", !a);
  $("#gallery").classList.toggle("albumMode", !!a);
  $("#gallery").classList.toggle("dragMode", S.dragOK);
  $("#selBar").classList.toggle("album", !!a);
  $$("#gallery .card[data-id]").forEach(c => c.draggable = S.dragOK);
  if (!a) return;
  $("#abTitle").textContent = `📁 ${a.name} · ${a.count} image${a.count === 1 ? "" : "s"}`;
  $("#abSort").value = a.sort || "custom";
  $("#abHint").textContent = S.dragOK ? "Drag images to rearrange · Press Select, then drag a box to pick several"
                                      : "Choose Custom to arrange images by hand";
}

// selection
function setSelecting(on) {
  S.selecting = on;
  if (!on) { S.sel.clear(); S.lastSel = null; }
  $("#gallery").classList.toggle("selecting", on);
  $("#selBar").classList.toggle("hidden", !on);
  $("#selectBtn").classList.toggle("on", on);
  paintSel();
}
function toggleSel(id, range) {
  const ids = galleryIds();
  if (range && S.lastSel != null && ids.includes(S.lastSel) && ids.includes(id)) {
    const [a, b] = [ids.indexOf(S.lastSel), ids.indexOf(id)].sort((x, y) => x - y);
    ids.slice(a, b + 1).forEach(i => S.sel.add(i));
  } else if (S.sel.has(id)) S.sel.delete(id);
  else S.sel.add(id);
  S.lastSel = id;
  paintSel();
}
function paintSel() {
  $$("#gallery .card[data-id]").forEach(c => c.classList.toggle("selected", S.sel.has(+c.dataset.id)));
  updateSel();
}
function updateSel() {
  const n = S.sel.size;
  $("#selCount").textContent = `${n} selected`;
  $$("#selBar [data-s]").forEach(b => {
    if (["all", "none", "done"].includes(b.dataset.s)) return;
    b.disabled = !n || (b.dataset.s === "cover" && n !== 1);
  });
}
// drag a box over the gallery to pick several images (Esc while dragging cancels)
function bindBoxSelect() {
  const m = $("main"), gal = $("#gallery"), EDGE = 60;
  let B = null;          // the drag in progress: start point (in page-content coordinates), pointer, box element
  const eatClick = e => { e.preventDefault(); e.stopPropagation(); };

  const hits = r => $$("#gallery .card[data-id]").filter(c => {      // ids of every card the box touches, in gallery order
    const k = c.getBoundingClientRect();
    return k.left < r.right && k.right > r.left && k.top < r.bottom && k.bottom > r.top;
  }).map(c => +c.dataset.id);
  const measure = () => {
    const v = m.getBoundingClientRect(), x0 = B.x0 - m.scrollLeft, y0 = B.y0 - m.scrollTop;
    const r = { left: Math.min(x0, B.px), right: Math.max(x0, B.px), top: Math.min(y0, B.py), bottom: Math.max(y0, B.py) };
    const L = Math.max(r.left, v.left), T = Math.max(r.top, v.top);
    Object.assign(B.el.style, { left: L + "px", top: T + "px",
      width: Math.max(0, Math.min(r.right, v.right) - L) + "px", height: Math.max(0, Math.min(r.bottom, v.bottom) - T) + "px" });
    B.ids = hits(r);
    const now = new Set([...S.sel, ...B.ids]);
    $$("#gallery .card[data-id]").forEach(c => c.classList.toggle("selected", now.has(+c.dataset.id)));
  };
  const frame = () => {
    if (!B?.on) return;
    const v = m.getBoundingClientRect(), up = v.top + EDGE - B.py, down = B.py - (v.bottom - EDGE);
    if (up > 0) m.scrollTop -= Math.min(up, EDGE) / 3;               // near an edge: scroll, faster the closer
    else if (down > 0) m.scrollTop += Math.min(down, EDGE) / 3;
    measure();
    B.raf = requestAnimationFrame(frame);
  };
  const finish = keep => {
    const b = B;
    if (b?.on && keep) measure();
    B = null;
    if (!b?.on) return;
    cancelAnimationFrame(b.raf);
    b.el.remove();
    document.body.classList.remove("boxing");
    window.addEventListener("click", eatClick, true);                // letting go must not open or untick an image
    setTimeout(() => window.removeEventListener("click", eatClick, true), 0);
    if (keep && b.ids.length) {
      b.ids.forEach(i => S.sel.add(i));
      S.lastSel = b.ids[b.ids.length - 1];
      if (!S.selecting) return setSelecting(true);
    }
    paintSel();
  };

  m.addEventListener("pointerdown", e => {
    if (B || e.button !== 0 || e.pointerType === "touch" || e.target.closest("button")) return;
    if (!gal.contains(e.target) && e.target !== m) return;
    if (e.clientX >= m.getBoundingClientRect().left + m.clientWidth || e.clientY < gal.getBoundingClientRect().top) return;   // scrollbar, or above the images
    // Custom-order album: dragging rearranges, so the box needs Select on and a start point that isn't a ticked image
    if (S.dragOK && (!S.selecting || S.sel.has(+e.target.closest(".card")?.dataset.id))) return;
    B = { id: e.pointerId, on: false, x0: e.clientX + m.scrollLeft, y0: e.clientY + m.scrollTop,
          sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, ids: [] };
  });
  window.addEventListener("pointermove", e => {
    if (!B || e.pointerId !== B.id) return;
    if (!(e.buttons & 1)) return finish(true);
    B.px = e.clientX; B.py = e.clientY;
    if (B.on || Math.hypot(B.px - B.sx, B.py - B.sy) < 6) return;    // a small wobble is still a click
    B.on = true;
    try { m.setPointerCapture(B.id); } catch (err) {}
    B.el = document.createElement("div"); B.el.id = "selBox";
    document.body.append(B.el);
    document.body.classList.add("boxing");
    hideAlbumMenu();
    frame();
  });
  window.addEventListener("pointerup", e => {
    if (!B || e.pointerId !== B.id) return;
    B.px = e.clientX; B.py = e.clientY;
    finish(true);
  });
  window.addEventListener("pointercancel", () => finish(false));
  window.addEventListener("blur", () => finish(true));
  document.addEventListener("selectstart", e => { if (B) e.preventDefault(); });
  window.addEventListener("keydown", e => {
    if (e.key === "Escape" && B?.on) { e.preventDefault(); e.stopPropagation(); finish(false); }
  }, true);
}

function forgetAlbum(ids, albumId, add) {      // keep the cached items' album lists right
  ids.forEach(id => { const it = S.items[id]; if (!it) return;
    it.albums = add ? [...new Set([...(it.albums || []), albumId])] : (it.albums || []).filter(x => x !== albumId);
    refreshCard(it); });
}

// Redraw one card so its folder icon shows the right album status; in "Not in any album" view it leaves once filed
function refreshCard(it) {
  const el = document.querySelector(`.card[data-id="${it.id}"]`);
  if (!el) return;
  if ($("#fAlbum").value === "none" && (it.albums || []).length) el.remove();
  else el.replaceWith(card(it));
}

// drag to rearrange (album view, Custom order)
function bindCardDrag(c) {
  c.draggable = S.dragOK;
  c.ondragstart = e => {
    const id = +c.dataset.id;
    if (!S.dragOK || (S.selecting && !S.sel.has(id))) { e.preventDefault(); return; }   // Select on: this drag draws a box
    S.dragIds = S.sel.has(id) ? selIds() : [id];
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(id));
    S.dragIds.forEach(i => cardOf(i)?.classList.add("dragging"));
    hideAlbumMenu();
  };
  c.ondragend = () => {
    $$("#gallery .dragging, #gallery .dropA, #gallery .dropB").forEach(x => x.classList.remove("dragging", "dropA", "dropB"));
    S.dragIds = null;
  };
  c.ondragover = e => {
    if (!S.dragIds) return;                     // a file from the PC: let the gallery take it
    e.preventDefault(); e.dataTransfer.dropEffect = "move";
    const r = c.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    c.classList.toggle("dropA", after); c.classList.toggle("dropB", !after);
  };
  c.ondragleave = () => c.classList.remove("dropA", "dropB");
  c.ondrop = async e => {
    if (!S.dragIds) return;
    e.preventDefault(); e.stopPropagation();
    const after = c.classList.contains("dropA"), target = +c.dataset.id;
    c.classList.remove("dropA", "dropB");
    const ids = S.dragIds.filter(i => i !== target);
    if (ids.length) await moveInAlbum(ids, after ? "after" : "before", target);
  };
}
async function ensureCustom() {
  if (!S.album || (S.album.sort || "custom") === "custom") return;
  await post(`/api/albums/${S.album.id}`, { sort: "custom" }, "PATCH");
  S.album.sort = "custom";
  toast("Switched this album to Custom order");
  await loadAlbums();
}
async function moveInAlbum(ids, where, target = null) {
  if (!S.album) return;
  try {
    await ensureCustom();
    const r = await post(`/api/albums/${S.album.id}/move`, { image_ids: ids, where, target_id: target });
    if (where === "top" || where === "bottom") return loadGallery(true);   // the far end may not be loaded yet
    const pos = new Map(r.order.map((id, i) => [id, i])), g = $("#gallery");
    $$("#gallery .card[data-id]").sort((a, b) => (pos.get(+a.dataset.id) ?? 1e9) - (pos.get(+b.dataset.id) ?? 1e9))
      .forEach(c => g.appendChild(c));
    if (S.current) updateNav();
  } catch (e) { toast(errText(e), true); }
}

// album picker (copy / move the selection)
function albumPicker(anchor, title, exclude, onPick) {
  const m = $("#albumMenu"), list = S.albums.filter(a => a.id !== exclude);
  S.menuItem = null;
  m.innerHTML = `<div class="pmTitle">${esc(title)}</div>` +
    (list.length ? list.map(a => `<button class="pick" data-pk="${a.id}">📁 ${esc(a.name)}<span>${a.count}</span></button>`).join("")
                 : `<div class="hint">No other albums yet.</div>`) +
    `<div class="row"><input id="pmNew" placeholder="New album…" maxlength="60"><button id="pmAdd" class="mini">+</button></div>`;
  const pick = async a => { hideAlbumMenu(); await onPick(a); };
  m.querySelectorAll("[data-pk]").forEach(b => b.onclick = () => pick(S.albums.find(a => a.id === +b.dataset.pk)));
  const add = async () => { const a = await createAlbum($("#pmNew").value); if (a) await pick(a); };
  $("#pmAdd").onclick = add;
  $("#pmNew").onkeydown = e => { if (e.key === "Enter") add(); };
  m.classList.remove("hidden");
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + "px";
  m.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - m.offsetHeight - 8)) + "px";
}

async function selAction(s, btn) {
  const ids = selIds(), alb = S.album;
  try {
    if (s === "all") { galleryIds().forEach(i => S.sel.add(i)); return paintSel(); }
    if (s === "none") { S.sel.clear(); return paintSel(); }
    if (s === "done") return setSelecting(false);
    if (!ids.length) return;
    if (s === "copy") return albumPicker(btn, "Add to album", alb?.id, async a => {
      const r = await post(`/api/albums/${a.id}/images`, { image_ids: ids });
      forgetAlbum(ids, a.id, true);
      toast(r.added ? `Added ${r.added} to ${a.name}` + (r.added < ids.length ? ` (${ids.length - r.added} already there)` : "")
                    : `All already in ${a.name}`);
      await loadAlbums();
    });
    if (s === "delete") {
      if (!confirm(`Permanently delete ${ids.length} image${ids.length === 1 ? "" : "s"}? This can't be undone.`)) return;
      let gone = 0, failed = 0;
      for (const id of ids) {
        try { await api(`/api/gallery/${id}`, { method: "DELETE" }); gone++; cardOf(id)?.remove(); S.sel.delete(id); }
        catch (e) { failed++; }
      }
      toast(`Deleted ${gone} image${gone === 1 ? "" : "s"}` + (failed ? ` (${failed} failed)` : ""), !!failed);
      paintSel(); return loadAlbums();
    }
    if (!alb) return;
    if (s === "move") return albumPicker(btn, `Move out of ${alb.name} to…`, alb.id, async a => {
      await post(`/api/albums/${alb.id}/transfer`, { image_ids: ids, to_album: a.id, move: true });
      forgetAlbum(ids, a.id, true); forgetAlbum(ids, alb.id, false);
      ids.forEach(i => { cardOf(i)?.remove(); S.sel.delete(i); });
      toast(`Moved ${ids.length} to ${a.name}`); paintSel(); await loadAlbums();
    });
    if (s === "top" || s === "bottom") return moveInAlbum(ids, s);
    if (s === "cover") {
      await post(`/api/albums/${alb.id}`, { cover_id: ids[0] }, "PATCH");
      toast(`Cover set for ${alb.name}`); return loadAlbums();
    }
    if (s === "remove") {
      if (!confirm(`Take ${ids.length} image${ids.length === 1 ? "" : "s"} out of "${alb.name}"? They stay in your gallery.`)) return;
      await post(`/api/albums/${alb.id}/remove`, { image_ids: ids });
      forgetAlbum(ids, alb.id, false);
      ids.forEach(i => { cardOf(i)?.remove(); S.sel.delete(i); });
      toast(`Removed ${ids.length} from ${alb.name}`); paintSel(); return loadAlbums();
    }
  } catch (e) { toast(errText(e), true); }
}

// import from the PC
const IMG_RE = /\.(png|jpe?g|webp|gif)$/i;
function openImport() {
  $("#impAlbum").innerHTML = '<option value="">(no album)</option>' +
    S.albums.map(a => `<option value="${a.id}">📁 ${esc(a.name)}</option>`).join("");
  $("#impAlbum").value = $("#fAlbum").value || "";
  $("#impModal").classList.remove("hidden");
}
async function walkEntry(entry, out) {
  if (entry.isFile) { try { out.push(await new Promise((res, rej) => entry.file(res, rej))); } catch {} return; }
  if (!entry.isDirectory) return;
  const r = entry.createReader();
  for (;;) {
    const batch = await new Promise((res, rej) => r.readEntries(res, rej)).catch(() => []);
    if (!batch.length) break;
    for (const e of batch) await walkEntry(e, out);
  }
}
async function filesFromDrop(dt) {
  const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);   // before any await
  if (!entries.length) return [...(dt.files || [])];
  const out = [];
  for (const e of entries) await walkEntry(e, out);
  return out;
}
async function importFiles(list) {
  if (S.importing) return toast("An import is already running", true);
  const files = [...list].filter(f => IMG_RE.test(f.name) || /^image\/(png|jpeg|webp|gif)$/.test(f.type))
    .sort((a, b) => a.lastModified - b.lastModified);             // oldest first, so the newest ends up on top
  if (!files.length) return toast("No PNG, JPG, WebP or GIF files found", true);
  const albumId = +$("#impAlbum").value || null, mb = S.defaults.max_upload_mb || 30;
  const job = S.importing = { stop: false };
  let ok = 0, dup = 0; const bad = [];
  $("#impProg").classList.remove("hidden"); $("#impErrs").textContent = ""; $("#impStop").classList.remove("hidden");
  for (let i = 0; i < files.length && !job.stop; i++) {
    const f = files[i], name = f.webkitRelativePath || f.name;
    $("#impText").textContent = `Importing ${i + 1} of ${files.length}: ${name}`;
    $("#impBarFill").style.width = `${(i / files.length) * 100}%`;
    if (f.size > mb * 1048576) { bad.push(`${name}: bigger than ${mb} MB`); continue; }
    try {
      const r = await post("/api/import", { image_b64: await fileToDataURL(f), name, modified: f.lastModified / 1000, album_id: albumId });
      r.duplicate ? dup++ : ok++;
    } catch (e) { bad.push(`${name}: ${errText(e)}`); }
  }
  S.importing = null;
  $("#impBarFill").style.width = "100%"; $("#impStop").classList.add("hidden");
  const msg = `${job.stop ? "Stopped. " : ""}Imported ${ok}` + (dup ? `, skipped ${dup} already in the gallery` : "") +
              (bad.length ? `, ${bad.length} failed` : "");
  $("#impText").textContent = msg;
  $("#impErrs").innerHTML = bad.slice(0, 12).map(esc).join("<br>") + (bad.length > 12 ? `<br>…and ${bad.length - 12} more` : "");
  toast(msg, !!bad.length && !ok);
  await loadAlbums();
  loadGallery(true);
}

function bindOrganize() {
  $("#selectBtn").onclick = () => setSelecting(!S.selecting);
  bindBoxSelect();
  $$("#selBar [data-s]").forEach(b => b.onclick = () => selAction(b.dataset.s, b));
  $("#abSort").onchange = async () => {
    if (!S.album) return;
    try { await post(`/api/albums/${S.album.id}`, { sort: $("#abSort").value }, "PATCH"); await loadAlbums(); loadGallery(true); }
    catch (e) { toast(errText(e), true); }
  };
  // import
  $("#importBtn").onclick = openImport;
  $("#impClose").onclick = () => $("#impModal").classList.add("hidden");
  $("#impModal").onclick = e => { if (e.target.id === "impModal") $("#impModal").classList.add("hidden"); };
  $("#impPickFiles").onclick = () => $("#impFiles").click();
  $("#impPickDir").onclick = () => $("#impDir").click();
  $("#impFiles").onchange = $("#impDir").onchange = e => { const f = [...e.target.files]; e.target.value = ""; importFiles(f); };
  $("#impStop").onclick = () => { if (S.importing) S.importing.stop = true; };
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
  const dz = $("#impDrop");
  dz.onclick = () => $("#impFiles").click();
  dz.ondragover = e => { if (!hasFiles(e)) return; e.preventDefault(); dz.classList.add("drop"); };
  dz.ondragleave = () => dz.classList.remove("drop");
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove("drop"); filesFromDrop(e.dataTransfer).then(importFiles); };
  // drop pictures straight onto the gallery
  const gal = $("#gallery");
  gal.ondragover = e => { if (!hasFiles(e) || S.dragIds) return; e.preventDefault(); gal.classList.add("fileDrop"); };
  gal.ondragleave = e => { if (!gal.contains(e.relatedTarget)) gal.classList.remove("fileDrop"); };
  gal.ondrop = e => {
    if (!hasFiles(e) || S.dragIds) return;
    e.preventDefault(); gal.classList.remove("fileDrop");
    const p = filesFromDrop(e.dataTransfer);
    openImport(); p.then(importFiles);
  };
}

// ---------- prompt templates ----------
const PH = /\{([A-Za-z0-9_][A-Za-z0-9_ ]*?)(?:=([^{}]*))?\}/g;
function tplFields(text) {
  const seen = new Set(), out = [];
  for (const m of String(text || "").matchAll(PH)) {
    const name = m[1].trim();
    if (!seen.has(name)) { seen.add(name); out.push({ name, default: (m[2] || "").trim() }); }
  }
  return out;
}
const tidy = s => s.replace(/\s+,/g, ",").replace(/(,\s*){2,}/g, ", ").replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
const tplRender = (text, vals) => tidy(String(text).replace(PH, (m, n, d) => (vals[n.trim()] || "").trim() || (d || "").trim()));
const tplVals = () => { try { return JSON.parse(store.get("arrisa.tplvals") || "{}"); } catch { return {}; } };

async function loadTemplates() {
  S.templates = await api("/api/templates").catch(() => []);
  if (!$("#tplModal").classList.contains("hidden")) renderTplList();
}
function openTemplates() {
  const p = $("#prompt");
  S.caret = document.activeElement === p || p.selectionStart ? [p.selectionStart, p.selectionEnd] : null;
  $("#tplModal").classList.remove("hidden");
  renderTplList();
  if (S.tpl && S.templates.some(t => t.id === S.tpl.id)) showTpl(S.tpl.id); else showTplPane("empty");
  $("#tplSearch").focus();
}
function renderTplList() {
  const q = $("#tplSearch").value.toLowerCase();
  const list = S.templates.filter(t => !q || (t.name + " " + t.category + " " + t.text).toLowerCase().includes(q));
  $("#tplItems").innerHTML = list.map(t => `<button data-t="${esc(t.id)}" class="${S.tpl?.id === t.id ? "on" : ""}">
      <span>${esc(t.name)}</span><small>${t.category ? esc(t.category) + " · " : ""}${esc(t.text)}</small></button>`).join("")
    || `<div class="hint">${S.templates.length ? "No match." : "No templates yet."}</div>`;
  $$("#tplItems [data-t]").forEach(b => b.onclick = () => showTpl(b.dataset.t));
}
function showTplPane(which) {
  $("#tplEmpty").classList.toggle("hidden", which !== "empty");
  $("#tplUse").classList.toggle("hidden", which !== "use");
  $("#tplForm").classList.toggle("hidden", which !== "form");
}
function showTpl(id) {
  const t = S.templates.find(x => x.id === id); if (!t) return;
  S.tpl = t; renderTplList(); showTplPane("use");
  $("#tplName").textContent = t.name;
  const remembered = tplVals();
  const fields = t.fields || tplFields([t.text, ...(t.regions || [])].join(" "));
  $("#tplNote").textContent = t.note || ""; $("#tplNote").classList.toggle("hidden", !t.note);
  $("#tplFields").innerHTML = fields.length ? fields.map(f => `<label class="lbl">${esc(f.name)}
      <input data-f="${esc(f.name)}" placeholder="${esc(f.default || f.name)}" value="${esc(remembered[f.name] || "")}"
       ${/character/i.test(f.name) ? 'list="tplChars"' : ""}></label>`).join("") +
      `<datalist id="tplChars">${(S.presets.characters || []).map(c => `<option value="${esc(c.prompt || c.name)}">${esc(c.name)}</option>`).join("")}</datalist>`
    : `<div class="hint">This template has no {placeholders}; it inserts as-is.</div>`;
  $$("#tplFields input").forEach(i => i.oninput = updateTplPreview);
  updateTplPreview();
  $("#tplFields input")?.focus();
}
function tplValues() {
  const v = {}; $$("#tplFields [data-f]").forEach(i => v[i.dataset.f] = i.value); return v;
}
function updateTplPreview() {
  if (!S.tpl) return;
  const v = tplValues(), regs = S.tpl.regions || [], pos = LAYOUTS[S.tpl.layout]?.pos || [];
  $("#tplPreview").value = tplRender(S.tpl.text, v);
  $("#tplPreviewRegs").classList.toggle("hidden", !regs.length);
  $("#tplPreviewRegs").innerHTML = regs.map((r, i) => `<label class="lbl">${esc(POS_LABEL[pos[i]] || "Region " + (i + 1))}
    <textarea readonly>${esc(tplRender(r, v))}</textarea></label>`).join("");
}
function useTemplate(replace) {
  const t = S.tpl; if (!t) return;
  const vals = tplValues(), missing = (t.fields || tplFields(t.text)).filter(f => !vals[f.name]?.trim() && !f.default);
  const regs = (t.regions || []).map(r => tplRender(r, vals)).filter(Boolean);
  if (missing.length && !confirm(`Leave ${missing.map(f => f.name).join(", ")} empty?`)) return;
  store.set("arrisa.tplvals", JSON.stringify({ ...tplVals(), ...Object.fromEntries(Object.entries(vals).filter(([, x]) => x.trim())) }));
  let text = tplRender(t.text, vals), toRegions = false;
  const p = $("#prompt");
  if (regs.length && regionsAllowed() && (S.regions.on || confirm("This template has one prompt per character. Switch Regions on and fill them?"))) {
    const pos = LAYOUTS[LAYOUTS[t.layout] ? t.layout : "left_right"].pos;
    applyRegionsFromTranslator({ layout: t.layout, shared: text, count_tag: "",
                                 regions: regs.map((r, i) => ({ position: pos[i], prompt: r })) });
    toRegions = true;
  } else if (regs.length) text = joinTags(text, ...regs);
  if (toRegions) {}                         // applyRegionsFromTranslator already set the shared prompt
  else if (replace) p.value = text;
  else {
    const [s, e] = S.caret || [p.value.length, p.value.length];
    const before = p.value.slice(0, s).replace(/[\s,]+$/, ""), after = p.value.slice(e).replace(/^[\s,]+/, "");
    p.value = [before, text, after].filter(Boolean).join(", ");
  }
  if (t.negative) { const n = $("#negative"); if (!n.value.includes(t.negative)) setNegative([n.value.trim(), t.negative].filter(Boolean).join(", ")); }
  $("#tplModal").classList.add("hidden");
  p.focus(); toast(toRegions ? "Template sent to the shared prompt and Regions" : replace ? "Prompt replaced from template" : "Template inserted");
}
function editTemplate(t) {
  S.editing = t || null; showTplPane("form");
  $("#tfName").value = t?.name || ""; $("#tfCat").value = t?.category || "";
  $("#tfText").value = t?.text || ""; $("#tfNeg").value = t?.negative || "";
  $("#tfRegs").value = (t?.regions || []).join("\n"); $("#tfLayout").value = t?.layout || "";
  $("#tfDelete").classList.toggle("hidden", !t);
  updateTfFields(); $("#tfName").focus();
}
function updateTfFields() {
  const f = tplFields($("#tfText").value + " " + $("#tfRegs").value);
  $("#tfFields").innerHTML = f.length ? "Fields: " + f.map(x => `<code>${esc(x.name)}${x.default ? " = " + esc(x.default) : ""}</code>`).join(" ")
    : "No fields yet. Wrap words in braces to make one: <code>{character}</code>";
}
async function saveTemplate() {
  const body = { name: $("#tfName").value.trim(), category: $("#tfCat").value.trim(),
                 text: $("#tfText").value.trim(), negative: $("#tfNeg").value.trim(),
                 regions: $("#tfRegs").value.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 3),
                 layout: $("#tfLayout").value, note: S.editing?.note || "" };
  if (!body.name || !body.text) return toast("Give the template a name and some text", true);
  try {
    const t = S.editing ? await post(`/api/templates/${S.editing.id}`, body, "PUT") : await post("/api/templates", body);
    await loadTemplates(); showTpl(t.id); toast("Template saved");
  } catch (e) { toast(e.message, true); }
}
async function deleteTemplate() {
  const t = S.editing; if (!t || !confirm(`Delete template "${t.name}"?`)) return;
  try { await api(`/api/templates/${t.id}`, { method: "DELETE" }); S.tpl = null; await loadTemplates(); showTplPane("empty"); toast("Template deleted"); }
  catch (e) { toast(e.message, true); }
}

// ---------- inpaint mask painter ----------
const M = { tool: "brush", size: 40, drawing: false, last: null, undo: [] };
const maskCtx = () => $("#maskCv").getContext("2d");
function openMask() {
  if (!S.src) return toast("Pick a source image first", true);
  const cv = $("#maskCv"), ctx = maskCtx();
  $("#maskImg").src = S.src.url;
  cv.width = S.src.w; cv.height = S.src.h;
  ctx.clearRect(0, 0, cv.width, cv.height);
  M.undo = [];
  if (S.src.maskPaint) { const m = new Image(); m.onload = () => ctx.drawImage(m, 0, 0); m.src = S.src.maskPaint; }
  $("#maskModal").classList.remove("hidden");
}
function closeMask() { $("#maskModal").classList.add("hidden"); $("#brushCursor").classList.add("hidden"); M.drawing = false; }
function maskPos(e) {
  const cv = $("#maskCv"), r = cv.getBoundingClientRect(), k = cv.width / r.width;
  return [(e.clientX - r.left) * k, (e.clientY - r.top) * (cv.height / r.height), k];
}
function pushUndo() {
  const cv = $("#maskCv");
  M.undo.push(maskCtx().getImageData(0, 0, cv.width, cv.height));
  if (M.undo.length > 10) M.undo.shift();
}
function stroke(e) {
  const [x, y, k] = maskPos(e), ctx = maskCtx(), w = M.size * k;
  ctx.globalCompositeOperation = M.tool === "eraser" ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = "#ec4899"; ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  if (M.last) { ctx.moveTo(M.last[0], M.last[1]); ctx.lineTo(x, y); ctx.stroke(); }
  else { ctx.arc(x, y, w / 2, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalCompositeOperation = "source-over";
  M.last = [x, y];
}
function moveCursor(e) {
  const c = $("#brushCursor");
  c.classList.remove("hidden");
  c.style.width = c.style.height = M.size + "px";
  c.style.left = (e.clientX - M.size / 2) + "px"; c.style.top = (e.clientY - M.size / 2) + "px";
  c.style.borderColor = M.tool === "eraser" ? "#f87171" : "#fff";
}
function setTool(t) { M.tool = t; $$("#maskToolBtns button").forEach(b => b.classList.toggle("on", b.dataset.tool === t)); }
function setBrush(v) { M.size = Math.max(4, Math.min(200, +v)); setRange("#brush", M.size); }
function maskIsEmpty() {
  const cv = $("#maskCv"), d = maskCtx().getImageData(0, 0, cv.width, cv.height).data;
  for (let i = 3; i < d.length; i += 16) if (d[i]) return false;
  return true;
}
function exportMask() {   // painted = white (repaint), rest = black; same size as the source image
  const cv = $("#maskCv"), w = cv.width, h = cv.height;
  const white = document.createElement("canvas"); white.width = w; white.height = h;
  const wc = white.getContext("2d");
  wc.drawImage(cv, 0, 0); wc.globalCompositeOperation = "source-in"; wc.fillStyle = "#fff"; wc.fillRect(0, 0, w, h);
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const oc = out.getContext("2d");
  oc.fillStyle = "#000"; oc.fillRect(0, 0, w, h); oc.drawImage(white, 0, 0);
  return out.toDataURL("image/png");
}
function invertMask() {
  const cv = $("#maskCv"), ctx = maskCtx();
  pushUndo();
  const tmp = document.createElement("canvas"); tmp.width = cv.width; tmp.height = cv.height;
  tmp.getContext("2d").drawImage(cv, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#ec4899"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(tmp, 0, 0);
  ctx.globalCompositeOperation = "source-over";
}
function bindMask() {
  const cv = $("#maskCv");
  cv.onpointerdown = e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); pushUndo(); M.drawing = true; M.last = null; stroke(e); };
  cv.onpointermove = e => { moveCursor(e); if (M.drawing) stroke(e); };
  cv.onpointerup = cv.onpointercancel = () => { M.drawing = false; M.last = null; };
  cv.onpointerleave = () => { if (!M.drawing) $("#brushCursor").classList.add("hidden"); };
  $$("#maskToolBtns button").forEach(b => b.onclick = () => setTool(b.dataset.tool));
  $("#brush").oninput = () => setBrush($("#brush").value);
  $("#maskUndo").onclick = () => { const s = M.undo.pop(); if (s) maskCtx().putImageData(s, 0, 0); };
  $("#maskClear").onclick = () => { pushUndo(); maskCtx().clearRect(0, 0, cv.width, cv.height); };
  $("#maskInvert").onclick = invertMask;
  $("#maskCancel").onclick = closeMask;
  $("#maskDone").onclick = () => {
    if (maskIsEmpty()) return toast("Paint over the area you want to change first", true);
    S.src.maskPaint = cv.toDataURL("image/png");
    S.src.mask = exportMask();
    closeMask(); renderSource(); toast("Mask ready. Describe what goes there, then Inpaint.");
    $("#prompt").focus();
  };
  $("#maskEdit").onclick = openMask;
  document.addEventListener("keydown", e => {
    if ($("#maskModal").classList.contains("hidden") || e.target.matches("input,textarea")) return;
    if (e.key === "b" || e.key === "B") setTool("brush");
    else if (e.key === "e" || e.key === "E") setTool("eraser");
    else if (e.key === "[") setBrush(M.size - 8);
    else if (e.key === "]") setBrush(M.size + 8);
    else if (e.key === "z" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#maskUndo").click(); }
  });
}

// ---------- image to prompt ----------
async function img2prompt(src) {   // src: {file: File} or {item: galleryItem}
  const mode = $("#i2pMode").value;
  const m = $("#i2pModal"); m.classList.remove("hidden");
  $("#i2pCap").value = ""; $("#i2pTags").value = "";
  $("#i2pCapWrap").classList.toggle("hidden", mode === "tags");
  $("#i2pTagWrap").classList.toggle("hidden", mode === "caption");
  $("#i2pStatus").textContent = "Reading image… (first run downloads/loads the tagger, give it a moment)";
  $("#i2pUse").disabled = $("#i2pAppend").disabled = true;
  try {
    let r;
    if (src.file) {
      const data = await fileToDataURL(src.file);
      $("#i2pImg").src = data;
      r = await post("/api/img2prompt", { mode, image_b64: data });
    } else {
      $("#i2pImg").src = imgSrc(src.item);
      r = await post(`/api/gallery/${src.item.id}/img2prompt`, { mode });
    }
    $("#i2pCap").value = r.caption || ""; $("#i2pTags").value = r.tags || "";
    $("#i2pStatus").textContent = "Done. Edit below, then use it.";
    $("#i2pUse").disabled = $("#i2pAppend").disabled = false;
  } catch (e) { $("#i2pStatus").textContent = "Failed: " + e.message; }
}
function i2pText() {
  return [$("#i2pCap").value.trim().replace(/\.$/, ""), $("#i2pTags").value.trim()]
    .filter((v, i) => v && !(i === 0 ? $("#i2pCapWrap") : $("#i2pTagWrap")).classList.contains("hidden")).join(", ");
}
function bindI2P() {
  $("#i2pBtn").onclick = () => $("#i2pFile").click();
  $("#i2pFile").onchange = e => { const f = e.target.files[0]; if (f) img2prompt({ file: f }); e.target.value = ""; };
  const bar = $("#promptBar");
  bar.ondragover = e => { e.preventDefault(); bar.classList.add("drop"); };
  bar.ondragleave = () => bar.classList.remove("drop");
  bar.ondrop = e => { e.preventDefault(); bar.classList.remove("drop");
    const f = [...e.dataTransfer.files].find(f => f.type.startsWith("image/")); if (!f) return;
    // in Image → Image / Inpaint mode a dropped image becomes the source; otherwise Image → Prompt
    if (S.mode !== "txt2img") pickSourceFile(f); else img2prompt({ file: f }); };
  document.addEventListener("paste", e => {
    if (!$("#maskModal").classList.contains("hidden")) return;
    const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith("image/"));
    if (f) { e.preventDefault(); img2prompt({ file: f }); } });
  $("#i2pCancel").onclick = () => $("#i2pModal").classList.add("hidden");
  $("#i2pUse").onclick = () => { $("#prompt").value = i2pText(); $("#i2pModal").classList.add("hidden"); toast("Prompt replaced"); };
  $("#i2pAppend").onclick = () => { const p = $("#prompt").value.trim();
    $("#prompt").value = [p, i2pText()].filter(Boolean).join(", "); $("#i2pModal").classList.add("hidden"); toast("Added to prompt"); };
}


// ---------- find and replace in the prompt (Ctrl+H) ----------
// Works on the main prompt plus the region boxes on screen. Never touches the negative prompt, presets or saved images.
const frUndo = [];                         // [{before, after}], newest last
const frSnap = () => ({ prompt: $("#prompt").value, regions: S.regions.items.map(r => r.prompt) });
const frSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function frRegex(find) {                   // whole words, any capitals; "Rukia's" and "rukia_kuchiki" count as the word Rukia
  const W = "[\\p{L}\\p{N}\\p{M}]", isW = c => /[\p{L}\p{N}\p{M}]/u.test(c), ch = [...find];
  const body = find.replace(/[\\^$.*+?()[\]{}|\/]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp((isW(ch[0]) ? `(?<!${W})` : "") + body + (isW(ch[ch.length - 1]) ? `(?!${W})` : ""), "giu");
}
function frPut(s) {
  $("#prompt").value = s.prompt;
  S.regions.items.forEach((r, i) => { r.prompt = s.regions[i]; });
  saveRegions(); renderRegions(true);
}
function frShowUndo() {                    // only offered while the prompt is still as the replace left it
  const u = frUndo[frUndo.length - 1];
  $("#frUndo").classList.toggle("hidden", !u || !frSame(u.after, frSnap()));
}
function replaceInPrompt() {
  const find = $("#frFind").value.trim(), to = $("#frWith").value.trim(), msg = $("#frMsg");
  if (!find) { msg.textContent = "Type the word to find first."; return $("#frFind").focus(); }
  const re = frRegex(find), before = frSnap(), shown = regionsActive() ? LAYOUTS[S.regions.layout].pos.length : 0;
  let n = 0;
  const swap = t => t.replace(re, () => { n++; return to; });
  const after = { prompt: swap(before.prompt), regions: before.regions.map((t, i) => i < shown ? swap(t) : t) };
  if (n && !frSame(before, after)) { frPut(after); frUndo.push({ before, after }); }
  const inPresets = [...S.active].map(findPreset).filter(p => p && (p.prompt || "").search(re) >= 0).map(p => p.name);
  msg.textContent = (!n ? `"${find}" isn't in the prompt.` : to ? `Replaced ${n} × "${find}" with "${to}".` : `Removed ${n} × "${find}".`)
    + (inPresets.length ? ` It's also in a preset that is on (${inPresets.join(", ")}), which wasn't changed.` : "");
  frShowUndo();
}
function openReplace() {
  const a = document.activeElement;         // a word selected in a prompt box goes straight into Find
  const picked = a?.matches("#prompt, .rp") ? a.value.slice(a.selectionStart, a.selectionEnd).trim() : "";
  if (picked && !picked.includes("\n")) $("#frFind").value = picked;
  $("#frMsg").textContent = "";
  $("#frBar").classList.remove("hidden"); frShowUndo();
  const f = picked ? $("#frWith") : $("#frFind"); f.focus(); f.select();
}
function closeReplace() { $("#frBar").classList.add("hidden"); $("#prompt").focus(); }
function bindReplace() {
  $("#frBtn").onmousedown = e => e.preventDefault();       // keep the selection in the prompt box
  $("#frBtn").onclick = () => $("#frBar").classList.contains("hidden") ? openReplace() : closeReplace();
  $("#frAll").onclick = replaceInPrompt;
  $("#frClose").onclick = closeReplace;
  $("#frUndo").onclick = () => {
    const u = frUndo.pop(); if (!u) return;
    if (frSame(u.after, frSnap())) { frPut(u.before); $("#frMsg").textContent = "Undone. The old prompt is back."; }
    else { frUndo.length = 0; $("#frMsg").textContent = "The prompt has changed since then, so there is nothing to undo."; }
    frShowUndo();
  };
  $("#promptRow").addEventListener("input", frShowUndo);
  $("#frBar").onkeydown = e => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeReplace(); }
    else if (e.key === "Enter" && e.target.matches("input") && !e.isComposing) { e.preventDefault(); replaceInPrompt(); }
  };
  window.addEventListener("keydown", e => {  // capture: the browser would open its History, and the viewer uses H
    if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.key.toLowerCase() !== "h") return;
    e.preventDefault(); e.stopPropagation();
    const covered = ["#lightbox", "#viewer", "#presetModal", "#presetListModal", "#newPresetModal", "#i2pModal", ".modal"].some(s => $$(s).some(m => !m.classList.contains("hidden")));
    if (!covered) openReplace();
  }, true);
}

// ---------- regional prompting ----------
const LAYOUTS = {
  left_right: { name: "Left / Right", pos: ["left", "right"] },
  left_middle_right: { name: "Left / Middle / Right", pos: ["left", "middle", "right"] },
  top_bottom: { name: "Top / Bottom", pos: ["top", "bottom"] },
};
const PROMPT_PH = "Describe your image… (Ctrl+Enter to generate)";
const blankRegion = () => ({ prompt: "", strength: 1, negative: "" });
function loadRegions() {
  let r = {};
  try { r = JSON.parse(store.get("arrisa.regions") || "{}"); } catch {}
  const items = Array.from({ length: 3 }, (_, i) => ({ ...blankRegion(), ...((r.items || [])[i] || {}) }));
  return { on: !!r.on, layout: LAYOUTS[r.layout] ? r.layout : "left_right", overlap: r.overlap ?? (S.defaults.region_overlap ?? 0.1), items };
}
const saveRegions = () => store.set("arrisa.regions", JSON.stringify(S.regions));
function famSupports(k) { return famDefs()[S.family]?.supports?.[k] !== false; }
function regionsAllowed() { return S.mode !== "inpaint" && famSupports("regions"); }
function regionsActive() { return !!S.regions?.on && regionsAllowed(); }
function renderRegions(rebuild = false) {
  if (!S.regions) return;                  // before bindRegions()
  const R = S.regions, L = LAYOUTS[R.layout], act = regionsActive();
  $("#regOn").checked = R.on;
  $("#regBox").classList.toggle("hidden", !R.on);
  $$("#regLayouts button").forEach(b => b.classList.toggle("on", b.dataset.layout === R.layout));
  $("#regOverlap").value = R.overlap; $("#regOverlapVal").textContent = Math.round(R.overlap * 100) + "%";
  $("#promptRow").classList.toggle("regions", act);
  $("#sharedLabel").classList.toggle("hidden", !act);
  $("#prompt").placeholder = act ? "Shared scene: count tags (2girls), background, lighting, style, interactions (arm hug, holding hands)…" : PROMPT_PH;
  const box = $("#regionBoxes");
  box.classList.toggle("hidden", !act);
  box.style.gridTemplateColumns = R.layout === "top_bottom" ? "1fr" : `repeat(${L.pos.length}, minmax(0, 1fr))`;
  if (act && (rebuild || box.dataset.layout !== R.layout)) renderRegionCards();
  const why = !R.on || act ? "" : S.mode === "inpaint" ? "Regions are paused in Inpaint mode." : "This model family doesn't support regions (SDXL tag models only).";
  $("#regWarn").textContent = why; $("#regWarn").classList.toggle("hidden", !why);
  if (!$("#trModal").classList.contains("hidden")) $("#trToRegions").classList.toggle("hidden", !canSendRegions());
}
function renderRegionCards() {
  const R = S.regions, L = LAYOUTS[R.layout], box = $("#regionBoxes");
  box.dataset.layout = R.layout;
  box.innerHTML = L.pos.map((pos, i) => { const it = R.items[i]; return `<div class="regCard p-${pos}" data-i="${i}">
    <div class="plabel">${POS_LABEL[pos]}<span class="rstr" title="How strongly this region's prompt applies (1 = normal)">×
      <input type="range" min="0.2" max="2" step="0.05" value="${it.strength}"><b>${(+it.strength).toFixed(2)}</b></span></div>
    <textarea class="rp" placeholder="${pos} character: name (series), hair, outfit, own pose and expression">${esc(it.prompt)}</textarea>
    <input class="rneg" placeholder="Region negative (added to the main negative)" value="${esc(it.negative)}"></div>`; }).join("");
  $$("#regionBoxes .regCard").forEach(cd => {
    const it = R.items[+cd.dataset.i], rng = cd.querySelector("input[type=range]");
    cd.querySelector(".rp").oninput = e => { it.prompt = e.target.value; saveRegions(); };
    cd.querySelector(".rp").onkeydown = e => { if (e.key === "Enter" && e.ctrlKey) generate(); };
    cd.querySelector(".rneg").oninput = e => { it.negative = e.target.value; saveRegions(); };
    rng.oninput = () => { it.strength = +rng.value; cd.querySelector(".rstr b").textContent = (+rng.value).toFixed(2); saveRegions(); };
  });
}
function setRegionsOn(on) { S.regions.on = on; saveRegions(); renderRegions(); }
function setLayout(l) { if (!LAYOUTS[l]) return; S.regions.layout = l; saveRegions(); renderRegions(true); }
function regionBody() {
  const R = S.regions, n = LAYOUTS[R.layout].pos.length;
  return { layout: R.layout, overlap: +R.overlap,
           regions: R.items.slice(0, n).map(x => ({ prompt: x.prompt.trim(), strength: +x.strength, negative: x.negative.trim() })) };
}
function applyRegionsFromTranslator(r) {      // r: {count_tag, shared, regions:[{position, prompt}], layout}
  const R = S.regions;
  R.on = true; if (LAYOUTS[r.layout]) R.layout = r.layout;
  LAYOUTS[R.layout].pos.forEach((pos, i) => {
    const m = (r.regions || []).find(x => x.position === pos) || (r.regions || [])[i];
    R.items[i] = { ...R.items[i], prompt: m?.prompt || "", negative: "" };
  });
  $("#prompt").value = joinTags(r.count_tag, r.shared);
  saveRegions(); renderRegions(true);
}
function regionsSummary(rg) {
  if (!rg) return "";
  const L = LAYOUTS[rg.layout];
  return `${L?.name || rg.layout} · overlap ${Math.round((rg.overlap ?? 0.1) * 100)}%\n` + (rg.regions || []).map((r, i) => r.prompt
    ? `${POS_LABEL[L?.pos[i]] || "Region " + (i + 1)}${+r.strength !== 1 ? ` ×${r.strength}` : ""}: ${r.prompt}${r.negative ? `  (negative: ${r.negative})` : ""}` : "")
    .filter(Boolean).join("\n");
}
function remixRegions(x, negative) {    // returns the negative without the region negatives the backend appended
  const R = S.regions, rg = x.regions;
  if (!rg || !LAYOUTS[rg.layout]) { R.on = false; saveRegions(); renderRegions(); return negative; }
  R.on = true; R.layout = rg.layout; R.overlap = rg.overlap ?? 0.1;
  R.items = Array.from({ length: 3 }, (_, i) => ({ ...blankRegion(), ...((rg.regions || [])[i] || {}) }));
  const extra = new Set(R.items.flatMap(r => (r.negative || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)));
  saveRegions(); renderRegions(true);
  return (negative || "").split(",").map(s => s.trim()).filter(s => s && !extra.has(s.toLowerCase())).join(", ");
}
function bindRegions() {
  S.regions = loadRegions();
  $("#regOn").onchange = () => setRegionsOn($("#regOn").checked);
  $$("#regLayouts button").forEach(b => b.onclick = () => setLayout(b.dataset.layout));
  $("#regOverlap").oninput = () => { S.regions.overlap = +$("#regOverlap").value; $("#regOverlapVal").textContent = Math.round(S.regions.overlap * 100) + "%"; saveRegions(); };
  renderRegions(true);
}

// ---------- prompt translator (local LLM via Ollama) ----------
const errText = e => { try { return JSON.parse(e.message).detail || e.message; } catch { return e.message; } };
const POS_LABEL = { left: "◧ Left", middle: "▥ Middle", right: "◨ Right", top: "⬒ Top", bottom: "⬓ Bottom" };
const TR_POS = { left_right: ["left", "right"], left_middle_right: ["left", "middle", "right"], top_bottom: ["top", "bottom"] };
const T = { target: "tags", res: null, busy: false, sel: null, layout: "left_right" };
const trModel = () => store.get("arrisa.trModel") || S.trDefault || "qwen2.5:7b-instruct";
const canSendRegions = () => typeof applyRegionsFromTranslator === "function" && regionsAllowed();
function renderTrState() {
  const el = $("#trState");
  el.textContent = S.ollama ? `✨ Translator ready · ${trModel()}` : "✨ Translator offline (Ollama not running)";
  el.className = "engine sub" + (S.ollama ? " ok" : "");
  $("#trBtn").classList.toggle("off", !S.ollama);
  $("#trBtn").title = S.ollama ? "Translate a plain-English description into Danbooru tags (local LLM via Ollama)"
    : "Ollama isn't running. Start it (or install it, see SETUP_GUIDE), then try again.";
}
function trStatus(msg, err = false, busy = false) {
  const s = $("#trStatus"); s.textContent = msg || ""; s.classList.toggle("err", err); s.classList.toggle("busy", busy);
}
function trButtons(on) {
  ["#trAppend", "#trReplace", "#trToRegions"].forEach(s => $(s).disabled = !on);
  if (T.target === "tags") $("#trToRegions").disabled = false;     // re-runs as a region split
  $("#trToRegions").classList.toggle("hidden", !canSendRegions());
}
function openTranslator(target) {
  const p = $("#prompt"), hasSel = p.selectionStart !== p.selectionEnd;   // a selection survives the click on ✨
  T.sel = hasSel ? [p.selectionStart, p.selectionEnd] : null;
  $("#trSrc").value = (hasSel ? p.value.slice(p.selectionStart, p.selectionEnd) : p.value).trim();
  $("#trModel").value = trModel();
  setTrTarget(target || (typeof regionsActive === "function" && regionsActive() ? "regions" : "tags"));
  $("#trModal").classList.remove("hidden");
  api("/api/translator").then(info => {
    $("#trModels").innerHTML = (info.models || []).map(m => `<option value="${esc(m)}">`).join("");
    S.ollama = !!info.available; S.trDefault = info.default || S.trDefault; renderTrState();
    if (!S.ollama) trStatus("Ollama isn't running. Install it from ollama.com (see SETUP_GUIDE), start it, then press Translate.", true);
  }).catch(() => {});
  if ($("#trSrc").value) runTranslate(); else { trStatus("Describe the picture in plain English, then press Translate (Ctrl+Enter)."); $("#trSrc").focus(); }
}
function closeTranslator() { $("#trModal").classList.add("hidden"); }
function setTrTarget(t) {
  T.target = t;
  $$("#trTarget button").forEach(b => b.classList.toggle("on", b.dataset.tt === t));
  showTrResult(T.res && (t === "regions") === ("regions" in T.res) ? T.res : null);
}
async function runTranslate() {
  const text = $("#trSrc").value.trim();
  if (!text) return trStatus("Type a description first", true);
  if (T.busy) return;
  T.busy = true; $("#trRun").disabled = true; trButtons(false);
  const model = $("#trModel").value.trim();
  if (model) store.set("arrisa.trModel", model);
  trStatus(`Translating with ${model || "the default model"}… (the first run loads the model into memory)`, false, true);
  try {
    const body = { text, target: T.target, model: model || null };
    if (T.target === "regions" && typeof regionsActive === "function" && regionsActive()) body.layout = S.regions.layout;
    const r = await post("/api/translate", body);
    S.ollama = true; renderTrState();
    showTrResult(r);
    trStatus(r.note || "Done. Edit the result if you like, then choose what to do with it.", !!r.note);
  } catch (e) {
    const msg = errText(e); trStatus(msg, true);
    if (/isn't running|Couldn't reach/.test(msg)) { S.ollama = false; renderTrState(); }
    trButtons(!!T.res);
  } finally { T.busy = false; $("#trRun").disabled = false; }
}
function showTrResult(r) {
  T.res = r;
  const reg = T.target === "regions";
  $("#trTagsOut").classList.toggle("hidden", reg); $("#trRegOut").classList.toggle("hidden", !reg);
  if (reg) {
    T.layout = r?.layout && TR_POS[r.layout] ? r.layout : (S.regions?.layout || "left_right");
    const regs = r?.regions?.length ? r.regions : TR_POS[T.layout].map(position => ({ position, prompt: "" }));
    $("#trCount").value = r?.count_tag || ""; $("#trShared").value = r?.shared || ""; $("#trRNeg").value = r?.negative || "";
    $("#trRegs").innerHTML = regs.map(x => `<label class="lbl">${esc(POS_LABEL[x.position] || x.position)}
      <textarea data-pos="${esc(x.position)}">${esc(x.prompt)}</textarea></label>`).join("");
  } else { $("#trTags").value = r?.tags || ""; $("#trNeg").value = r?.negative_suggestions || ""; }
  trButtons(!!r);
}
const joinTags = (...xs) => xs.map(x => (x || "").trim().replace(/^[\s,]+|[\s,]+$/g, "")).filter(Boolean).join(", ");
function trRegionsNow() {
  return { count_tag: $("#trCount").value, shared: $("#trShared").value, negative: $("#trRNeg").value, layout: T.layout,
           regions: $$("#trRegs textarea").map(t => ({ position: t.dataset.pos, prompt: t.value.trim() })) };
}
const trFlat = () => T.target === "regions"
  ? (r => joinTags(r.count_tag, r.shared, ...r.regions.map(x => x.prompt)))(trRegionsNow()) : $("#trTags").value.trim();
const trNegNow = () => (T.target === "regions" ? $("#trRNeg") : $("#trNeg")).value.trim();
function addNegatives(neg) {
  if (!neg || !$("#trNegAdd").checked) return;
  const n = $("#negative"), have = new Set(n.value.split(",").map(s => s.trim().toLowerCase()));
  const add = neg.split(",").map(s => s.trim()).filter(s => s && !have.has(s.toLowerCase()));
  if (add.length) setNegative(joinTags(n.value, ...add));
}
function useTranslation(replace) {
  const text = trFlat(); if (!text) return toast("Nothing to use yet", true);
  const p = $("#prompt");
  if (replace) p.value = T.sel ? joinTags(p.value.slice(0, T.sel[0]), text, p.value.slice(T.sel[1])) : text;
  else p.value = joinTags(p.value, text);
  addNegatives(trNegNow());
  closeTranslator(); p.focus();
  toast(replace ? "Prompt replaced with the translation" : "Translation added to the prompt");
}
function sendTranslationToRegions() {
  if (T.target !== "regions" || !T.res) { setTrTarget("regions"); return runTranslate(); }
  const r = trRegionsNow();
  applyRegionsFromTranslator(r);
  addNegatives(r.negative);
  closeTranslator(); toast("Sent to Regions: shared scene + one prompt per character");
}
function bindTranslator() {
  $("#trBtn").onclick = () => openTranslator();
  $("#trClose").onclick = $("#trCancel").onclick = closeTranslator;
  $("#trModal").onclick = e => { if (e.target.id === "trModal") closeTranslator(); };
  $$("#trTarget button").forEach(b => b.onclick = () => { setTrTarget(b.dataset.tt); if ($("#trSrc").value.trim() && !T.res) runTranslate(); });
  $("#trRun").onclick = runTranslate;
  $("#trSrc").onkeydown = e => { if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); runTranslate(); } };
  $("#trModel").onchange = () => { const m = $("#trModel").value.trim(); if (m) store.set("arrisa.trModel", m); renderTrState(); };
  $("#trAppend").onclick = () => useTranslation(false);
  $("#trReplace").onclick = () => useTranslation(true);
  $("#trToRegions").onclick = sendTranslationToRegions;
}


// ---------- aspect ratio + size ----------
function renderRatios() {
  const cur = RATIOS.find(r => r.id === S.ratio);
  if (!S.orient) S.orient = cur ? cur.orient : "portrait";
  const tabs = [["portrait", "Portrait"], ["landscape", "Landscape"], ["square", "Square"]];
  $("#orientTabs").innerHTML = tabs.map(([k, n]) => `<button data-o="${k}" class="${k === S.orient ? "on" : ""}">${n}</button>`).join("");
  $("#ratios").className = "ratioGrid" + (S.orient === "square" ? " one" : "");
  $("#ratios").innerHTML = RATIOS.filter(r => r.orient === S.orient).map(r => {
    const [w, h] = r.sizes[1], k = 26 / Math.max(w, h);
    return `<button data-r="${r.id}" class="${r.id === S.ratio ? "on" : ""}" title="${r.r}">
      <span class="thumb"><span style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"></span></span>
      <span class="rn">${r.name}</span></button>`;
  }).join("");
  $("#tiers").innerHTML = TIERS.map((t, i) => {
    const s = cur ? cur.sizes[i] : null;
    return `<button data-t="${i}" class="${i === S.tier ? "on" : ""}" title="${TIER_NAMES[i]}${s ? ` · ${s[0]}×${s[1]}` : ""}">${t}</button>`;
  }).join("");
  const warn = S.tier >= 2 ? " · Above Medium can duplicate characters; Medium + Upscale is often cleaner." : "";
  const extreme = cur && ["portrait-1x2", "landscape-2x1"].includes(cur.id) ? " · 1:2 / 2:1 are extreme; expect more oddities." : "";
  $("#sizeReadout").textContent = `${cur ? cur.r + " · " : ""}${S.size[0]} × ${S.size[1]}${cur ? "" : " (custom)"}${warn}${extreme}`;
  $$("#orientTabs button").forEach(b => b.onclick = () => { S.orient = b.dataset.o; renderRatios(); });
  $$("#ratios button").forEach(b => b.onclick = () => setRatio(b.dataset.r, S.tier));
  $$("#tiers button").forEach(b => b.onclick = () => setRatio(S.ratio || "portrait-2x3", +b.dataset.t));
}
function setRatio(id, tier) {
  const r = RATIOS.find(x => x.id === id) || RATIOS.find(x => x.id === "portrait-2x3");
  S.ratio = r.id; S.orient = r.orient; S.tier = tier; S.size = [...r.sizes[tier]];
  store.set("arrisa.ratio", r.id); store.set("arrisa.tier", String(tier));
  renderRatios();
}
function matchSize(w, h) {
  for (const r of RATIOS) { const i = r.sizes.findIndex(s => s[0] === w && s[1] === h); if (i >= 0) return [r.id, i]; }
  return [null, S.tier];
}

// ---------- events ----------
function bindExtras() {
  // modes + source
  $$("#modeTabs button").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $("#srcUpload").onclick = () => { S.pendingMode = S.mode; $("#srcFile").click(); };
  $("#srcThumb").onclick = () => S.mode === "inpaint" ? openMask() : S.src?.item && openLightbox(S.src.item);
  $("#srcFile").onchange = e => { pickSourceFile(e.target.files[0]); e.target.value = ""; };
  $("#srcClear").onclick = clearSource;
  $("#denoise").oninput = () => $("#denoiseVal").textContent = $("#denoise").value;
  // pose
  $("#poseOn").onchange = () => $("#poseBox").classList.toggle("hidden", !$("#poseOn").checked);
  const pd = $("#poseDrop");
  pd.onclick = () => $("#poseFile").click();
  pd.ondragover = e => { e.preventDefault(); e.stopPropagation(); pd.classList.add("drop"); };
  pd.ondragleave = () => pd.classList.remove("drop");
  pd.ondrop = e => { e.preventDefault(); e.stopPropagation(); pd.classList.remove("drop"); setPose([...e.dataTransfer.files][0]); };
  $("#poseFile").onchange = e => { setPose(e.target.files[0]); e.target.value = ""; };
  $("#poseClear").onclick = clearPose;
  $("#poseStr").oninput = () => $("#poseStrVal").textContent = $("#poseStr").value;
  $("#poseEnd").oninput = () => $("#poseEndVal").textContent = $("#poseEnd").value;
  $("#faceDn").oninput = () => $("#faceDnVal").textContent = $("#faceDn").value;
  $("#handDn").oninput = () => $("#handDnVal").textContent = $("#handDn").value;
  // templates
  $("#tplBtn").onclick = openTemplates;
  $("#tplClose").onclick = () => $("#tplModal").classList.add("hidden");
  $("#tplModal").onclick = e => { if (e.target.id === "tplModal") $("#tplModal").classList.add("hidden"); };
  $("#tplSearch").oninput = renderTplList;
  $("#tplNew").onclick = () => editTemplate(null);
  $("#tplEdit").onclick = () => editTemplate(S.tpl);
  $("#tplAppend").onclick = () => useTemplate(false);
  $("#tplReplace").onclick = () => useTemplate(true);
  $("#tfText").oninput = $("#tfRegs").oninput = updateTfFields;
  $("#tfSave").onclick = saveTemplate;
  $("#tfDelete").onclick = deleteTemplate;
  $("#tfCancel").onclick = () => S.tpl ? showTpl(S.tpl.id) : showTplPane("empty");
  // albums
  $("#fAlbum").onchange = () => { setSelecting(false); loadGallery(true); };
  $("#fNotes").onchange = $("#fKind").onchange = () => loadGallery(true);
  bindOrganize();
  $("#manageAlbums").onclick = () => { renderAlbumModal(); $("#albumModal").classList.remove("hidden"); $("#albumNew").focus(); };
  $("#albumClose").onclick = () => $("#albumModal").classList.add("hidden");
  $("#albumModal").onclick = e => { if (e.target.id === "albumModal") $("#albumModal").classList.add("hidden"); };
  const mk = async () => { if (await createAlbum($("#albumNew").value)) { $("#albumNew").value = ""; toast("Album created"); } };
  $("#albumCreate").onclick = mk;
  $("#albumNew").onkeydown = e => { if (e.key === "Enter") mk(); };
  document.addEventListener("mousedown", e => {
    const m = $("#albumMenu");
    if (!m.classList.contains("hidden") && !m.contains(e.target) && !e.target.closest('[data-a="album"],[data-act="album"],[data-addal]')) hideAlbumMenu();
  });
  $("main").addEventListener("scroll", hideAlbumMenu);
  bindMask();
}

function bind() {
  bindI2P();
  bindRegions();
  bindReplace();
  bindTranslator();
  bindExtras();
  $("#generate").onclick = generate;
  $("#model").onchange = () => { store.set("arrisa.model", $("#model").value); showModelNote(); syncFamilySelect(); applyFamily(true); };
  $("#family").onchange = changeFamily;
  $("#negative").oninput = saveNegative; $("#negReset").onclick = resetNegative;
  $("#textEnc").onchange = () => store.set(splitPrefs().te[0], $("#textEnc").value);
  $("#vaeSel").onchange = () => store.set(splitPrefs().vae[0], $("#vaeSel").value);
  $("#prompt").onkeydown = e => { if (e.key === "Enter" && e.ctrlKey) generate(); };
  $("#addLora").onclick = () => addLora();
  $("#batch").oninput = () => $("#batchVal").textContent = $("#batch").value;
  { const t = parseInt(store.get("arrisa.tier") ?? "1", 10); setRatio(store.get("arrisa.ratio") || "portrait-2x3", t >= 0 && t < 4 ? t : 1); }
  $("#search").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => loadGallery(true), 300); };
  $("#fModel").onchange = $("#fFav").onchange = () => loadGallery(true);
  $("#more").onclick = () => loadGallery(false);
  $("#lbClose").onclick = closeLightbox;
  $("#lightbox").onclick = e => { if (e.target.id === "lightbox") closeLightbox(); };
  $$(".lbBtns button").forEach(b => b.onclick = () =>
    act(b.dataset.act, S.current, document.querySelector(`.card[data-id="${S.current.id}"]`), b));
  bindViewer();
  document.onkeydown = e => {
    const lbOpen = !$("#lightbox").classList.contains("hidden"), vOpen = !$("#viewer").classList.contains("hidden");
    if ((lbOpen || vOpen) && !typing(e) && $("#albumMenu").classList.contains("hidden")) {
      if (e.key === "ArrowLeft") { e.preventDefault(); return step(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); return step(1); }
      if (vOpen && (e.key === "+" || e.key === "=")) return vZoomAt(V.z * 1.25);
      if (vOpen && (e.key === "-" || e.key === "_")) return vZoomAt(V.z / 1.25);
      if (vOpen && e.key === "0") return vFit();
      if (vOpen && (e.key === "h" || e.key === "H")) return toggleBars();
      if (vOpen && e.key === "1") return vZoomAt(1);
      if (lbOpen && !vOpen && (e.key === "f" || e.key === "F")) return openViewer();
    }
    if (e.key !== "Escape") return;
    if (vOpen) return closeViewer();
    if (S.editing && lbOpen) return renderLightbox(S.current);
    if (!$("#albumMenu").classList.contains("hidden")) return hideAlbumMenu();
    if (!$("#maskModal").classList.contains("hidden")) return closeMask();
    const modals = ["#presetModal", "#presetListModal", "#newPresetModal", "#i2pModal", "#tplModal", "#albumModal", "#trModal", "#impModal"];
    if (S.selecting && !lbOpen && modals.every(s => $(s).classList.contains("hidden"))) return setSelecting(false);
    closeLightbox();
    modals.forEach(s => $(s).classList.add("hidden"));
  };
  bindInsert();
  bindPresetHints();
  $("#newPreset").onclick = openNewPreset;
  $("#npCancel").onclick = () => { clearNewPreset(); $("#newPresetModal").classList.add("hidden"); };
  $("#npSave").onclick = saveNewPreset;
  $$("#npKinds button").forEach(b => b.onclick = () => setPresetKind(b.dataset.kind));
  $("#npDelete").onclick = deletePreset;
  $("#editPresets").onclick = openPresetList;
  $("#plClose").onclick = () => $("#presetListModal").classList.add("hidden");
  $("#plJson").onclick = () => { $("#presetListModal").classList.add("hidden"); $("#presetJson").value = JSON.stringify(S.presets, null, 2); $("#presetModal").classList.remove("hidden"); };
  $("#presetCancel").onclick = () => $("#presetModal").classList.add("hidden");
  $("#presetSave").onclick = async () => {
    try {
      const data = JSON.parse($("#presetJson").value);
      await api("/api/presets", { method: "PUT", body: JSON.stringify(data) });
      S.presets = data; S.active.clear(); renderPresets();
      $("#presetModal").classList.add("hidden"); toast("Presets saved");
    } catch (e) { toast("Invalid JSON: " + e.message, true); }
  };
}

init();

// Back-to-top button: shows once you scroll down in the gallery area
(function () {
  const btn = document.getElementById("scrollTopBtn");
  const m = document.querySelector("main");
  if (!btn || !m) return;
  const update = () => btn.classList.toggle("hidden", m.scrollTop < 400);
  m.addEventListener("scroll", update, { passive: true });
  btn.addEventListener("click", () => m.scrollTo({ top: 0, behavior: "smooth" }));
  update();
})();

// Thumbnail size slider (remembers your choice)
(function () {
  const sl = document.getElementById("thumbSize"), g = document.getElementById("gallery");
  if (!sl || !g) return;
  try { const v = localStorage.getItem("arrisaThumb"); if (v) sl.value = v; } catch (e) {}
  const apply = () => { g.style.setProperty("--thumb", sl.value + "px"); };
  sl.addEventListener("input", () => { apply(); try { localStorage.setItem("arrisaThumb", sl.value); } catch (e) {} });
  apply();
})();
