/* Bindery — Photo Book Studio
   Self-contained client-side editor. No build step, no runtime dependencies. */
(() => {
"use strict";

/* ---------------- constants ---------------- */
const BASE_W = 1000;
const FORMATS = {
  square:    { w: 1, h: 1 },
  landscape: { w: 4, h: 3 },
  portrait:  { w: 3, h: 4 },
};
const MIN = 40; // min element size in logical units

const BG_PRESETS = [
  "#FFFFFF","#F7F4EC","#EDE7DA","#E7ECEA","#E4E9F2","#F3E7E7",
  "#22252B","#1B2A41","#3A3A44","#5B4B49","#2E4034","#7A6A57",
];
const BG_GRADIENTS = [
  "linear-gradient(135deg,#FDFBF6,#EDE7DA)",
  "linear-gradient(135deg,#E7ECEA,#C9D6D2)",
  "linear-gradient(135deg,#F3E7E7,#E3C9C9)",
  "linear-gradient(160deg,#1B2A41,#3E5170)",
  "linear-gradient(160deg,#22252B,#4A4A55)",
  "radial-gradient(circle at 30% 20%,#FBF3E4,#E4D3B4)",
];
const TEXT_COLORS = [
  "#22252B","#FFFFFF","#B8893B","#1B2A41","#8A5A44","#4B6B57",
  "#B14B3C","#5A6B8C","#6B6F76","#2E4034","#C08A2D","#7A6A57",
];

/* ---------------- state ---------------- */
let project = null;        // initialised in init(), after helpers below are defined
let currentPageIndex = 0;
let selectedId = null;
let scale = 1;
let zoomFactor = 1;        // 1 = fit
let editingId = null;      // text being edited
let cropId = null;         // photo being cropped
let pendingSnapshot = null;
const undoStack = [];
const redoStack = [];
let fillTargetId = null;   // empty photo frame awaiting a file

const $ = (s) => document.querySelector(s);
const el = {
  canvas: $("#canvas"),
  shadow: $("#canvasShadow"),
  scroll: $("#canvasScroll"),
  spines: $("#spines"),
  zoomLabel: $("#zoomLabel"),
  saveState: $("#saveState"),
  toast: $("#toast"),
};

/* ---------------- helpers ---------------- */
const uid = () => "e" + Math.random().toString(36).slice(2, 9);
const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const page = () => project.pages[currentPageIndex];
const selected = () => page().elements.find((e) => e.id === selectedId) || null;
function baseH() { const f = FORMATS[project.format]; return BASE_W * f.h / f.w; }

function newProject() {
  return {
    title: "Untitled book",
    format: "square",
    pages: [ newPage("#FFFFFF") ],
  };
}
function newPage(bg = "#FFFFFF") {
  return { id: uid(), background: { type: "solid", value: bg }, elements: [] };
}

/* ---------------- history ---------------- */
function beginChange() { if (!pendingSnapshot) pendingSnapshot = clone(project); }
function commit() {
  if (pendingSnapshot) {
    undoStack.push(pendingSnapshot);
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
    pendingSnapshot = null;
  }
  markDirty(); autosave(); renderSpines();
}
function discardChange() { pendingSnapshot = null; }
function undo() {
  if (!undoStack.length) return;
  redoStack.push(clone(project));
  project = undoStack.pop();
  afterStateChange();
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(clone(project));
  project = redoStack.pop();
  afterStateChange();
}
function afterStateChange() {
  currentPageIndex = clamp(currentPageIndex, 0, project.pages.length - 1);
  cropId = null; editingId = null;
  if (!page().elements.some((e) => e.id === selectedId)) selectedId = null;
  $("#projectTitle").value = project.title;
  setFormatUI(project.format);
  computeScale(); render(); renderSpines(); refreshInspector();
  markDirty(); autosave();
}

/* ---------------- persistence ---------------- */
let saveTimer = null;
function markDirty(dirty = true) {
  el.saveState.textContent = dirty ? "Saving…" : "Saved";
  el.saveState.classList.toggle("dirty", dirty);
}
function autosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem("bindery.project", JSON.stringify(project));
      markDirty(false);
    } catch (err) {
      el.saveState.textContent = "Too big to auto-save";
      toast("Auto-save skipped — this book is large. Use Save to keep a copy.");
    }
  }, 400);
}
function loadAutosave() {
  try {
    const raw = localStorage.getItem("bindery.project");
    if (raw) { const p = JSON.parse(raw); if (p && p.pages && p.pages.length) project = p; }
  } catch (_) {}
}

/* ---------------- scale / zoom ---------------- */
function computeScale() {
  const availW = el.scroll.clientWidth - 68;
  const availH = el.scroll.clientHeight - 68;
  const fit = Math.min(availW / BASE_W, availH / baseH());
  scale = Math.max(0.05, fit * zoomFactor);
  el.zoomLabel.textContent = Math.abs(zoomFactor - 1) < 0.001 ? "Fit" : Math.round(fit * zoomFactor / fit * 100) + "%";
}

/* ---------------- rendering ---------------- */
function applyBackground(node, bg) {
  if (!bg) { node.style.background = "#fff"; return; }
  node.style.background = bg.value;
}

function render() {
  const w = BASE_W * scale, h = baseH() * scale;
  el.shadow.style.width = w + "px";
  el.shadow.style.height = h + "px";
  el.canvas.style.width = w + "px";
  el.canvas.style.height = h + "px";
  applyBackground(el.canvas, page().background);

  el.canvas.innerHTML = "";

  if (page().elements.length === 0) {
    const hint = document.createElement("div");
    hint.style.cssText =
      "position:absolute;inset:0;display:grid;place-items:center;color:#b7b2a6;" +
      "font-size:" + (16 * scale + 8) + "px;text-align:center;pointer-events:none;font-family:var(--font-display)";
    hint.textContent = "Add a photo, some text, or a layout to begin";
    el.canvas.appendChild(hint);
  }

  for (const e of page().elements) el.canvas.appendChild(buildNode(e));
}

function elTransform(e) {
  const tiltX = e.tiltX || 0, tiltY = e.tiltY || 0, rot = e.rot || 0;
  return `perspective(1100px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) rotate(${rot}deg)`;
}

function buildNode(e) {
  const node = document.createElement("div");
  node.className = "el " + e.type + (e.id === selectedId ? " selected" : "");
  node.dataset.id = e.id;
  node.style.left = e.x * scale + "px";
  node.style.top = e.y * scale + "px";
  node.style.width = e.w * scale + "px";
  node.style.height = e.h * scale + "px";
  node.style.transform = elTransform(e);
  node.style.transformOrigin = "center center";

  if (e.type === "photo") {
    node.style.borderRadius = (e.radius || 0) * scale + "px";
    if (e.shadow) node.classList.add("shadowed");
    if (e.framed) node.classList.add("framed");
    if (e.src) {
      const img = document.createElement("img");
      img.src = e.src; img.draggable = false;
      img.style.transform = `scale(${e.cropScale || 1}) translate(${e.cropX || 0}%, ${e.cropY || 0}%)`;
      node.appendChild(img);
    } else {
      node.classList.add("empty");
      node.style.background = "#f3f1ea";
      node.style.border = "1.5px dashed #c9c3b4";
      const lab = document.createElement("div");
      lab.style.cssText = "position:absolute;inset:0;display:grid;place-items:center;color:#a9a293;font-size:" + (13 * scale + 3) + "px;font-weight:600";
      lab.textContent = "＋ Add photo";
      node.appendChild(lab);
    }
    if (e.id === cropId) node.classList.add("cropping");
  } else {
    node.style.alignItems = e.valign || "flex-start";
    const t = document.createElement("div");
    t.className = "txt";
    t.contentEditable = (e.id === editingId) ? "true" : "false";
    t.spellcheck = false;
    t.style.color = e.color;
    t.style.fontFamily = e.font;
    t.style.fontSize = e.size * scale + "px";
    t.style.lineHeight = e.lineHeight;
    t.style.fontWeight = e.bold ? "700" : "400";
    t.style.fontStyle = e.italic ? "italic" : "normal";
    t.style.textAlign = e.align;
    t.textContent = e.text;
    if (e.id === editingId) t.classList.add("editing");
    node.appendChild(t);
  }

  attachElHandlers(node, e);

  if (e.id === selectedId && e.id !== editingId) node.appendChild(buildHandles());
  return node;
}

function buildHandles() {
  const h = document.createElement("div");
  h.className = "handles";
  if (cropId) return h; // no resize/rotate handles while cropping
  ["tl","tr","bl","br"].forEach((c) => {
    const d = document.createElement("div");
    d.className = "handle " + c; d.dataset.handle = c;
    h.appendChild(d);
  });
  const stem = document.createElement("div"); stem.className = "rot-stem"; h.appendChild(stem);
  const rot = document.createElement("div"); rot.className = "handle rot"; rot.dataset.handle = "rot"; h.appendChild(rot);
  return h;
}

/* update a single node's live geometry (during drag) without full re-render */
function syncNode(e) {
  const node = el.canvas.querySelector(`.el[data-id="${e.id}"]`);
  if (!node) return;
  node.style.left = e.x * scale + "px";
  node.style.top = e.y * scale + "px";
  node.style.width = e.w * scale + "px";
  node.style.height = e.h * scale + "px";
  node.style.transform = elTransform(e);
}

/* ---------------- spines (page rail) ---------------- */
function renderSpines() {
  el.spines.innerHTML = "";
  project.pages.forEach((p, i) => {
    const s = document.createElement("div");
    s.className = "spine" + (i === currentPageIndex ? " active" : "");
    s.setAttribute("role", "option");
    const thumb = document.createElement("div");
    thumb.className = "thumb";
    if (p.background) thumb.style.background = p.background.value;
    const firstPhoto = p.elements.find((e) => e.type === "photo" && e.src);
    if (firstPhoto) {
      thumb.style.backgroundImage = `url(${firstPhoto.src})`;
      thumb.style.backgroundSize = "cover";
      thumb.style.backgroundPosition = "center";
    }
    const num = document.createElement("span"); num.className = "num"; num.textContent = i + 1;
    s.appendChild(thumb); s.appendChild(num);
    s.addEventListener("click", () => { goToPage(i); });
    el.spines.appendChild(s);
  });
}

function goToPage(i) {
  if (i === currentPageIndex) return;
  currentPageIndex = i; selectedId = null; cropId = null; editingId = null;
  computeScale(); render(); renderSpines(); refreshInspector();
}

/* ---------------- selection & inspector ---------------- */
function select(id) {
  if (selectedId === id) return;
  selectedId = id; cropId = null;
  if (editingId && editingId !== id) editingId = null;
  render(); refreshInspector();
}
function deselect() {
  selectedId = null; cropId = null; editingId = null;
  render(); refreshInspector();
}

function refreshInspector() {
  const s = selected();
  $("#panelPage").hidden = !!s;
  $("#panelPhoto").hidden = !(s && s.type === "photo");
  $("#panelText").hidden = !(s && s.type === "text");
  if (!s) { syncPagePanel(); return; }
  if (s.type === "photo") syncPhotoPanel(s);
  else syncTextPanel(s);
}

function syncPagePanel() {
  const bg = page().background;
  document.querySelectorAll("#bgPresets .swatch").forEach((sw) =>
    sw.classList.toggle("on", bg.type === "solid" && sw.dataset.v.toLowerCase() === bg.value.toLowerCase()));
  document.querySelectorAll("#bgGradients .swatch").forEach((sw) =>
    sw.classList.toggle("on", bg.type === "gradient" && sw.dataset.v === bg.value));
  if (bg.type === "solid") { $("#bgColor").value = toHex(bg.value); $("#bgHex").value = toHex(bg.value).toUpperCase(); }
}
function syncPhotoPanel(s) {
  $("#cropScale").value = Math.round((s.cropScale || 1) * 100);
  $("#cropScaleVal").textContent = Math.round((s.cropScale || 1) * 100) + "%";
  $("#rot").value = s.rot || 0; $("#rotVal").textContent = (s.rot || 0) + "°";
  $("#tiltX").value = s.tiltX || 0; $("#tiltXVal").textContent = (s.tiltX || 0) + "°";
  $("#tiltY").value = s.tiltY || 0; $("#tiltYVal").textContent = (s.tiltY || 0) + "°";
  $("#radius").value = s.radius || 0; $("#radiusVal").textContent = (s.radius || 0);
  $("#shadowToggle").classList.toggle("on", !!s.shadow);
  $("#borderToggle").classList.toggle("on", !!s.framed);
  const cropping = cropId === s.id;
  $("#cropToggle").hidden = cropping;
  $("#cropDone").hidden = !cropping;
  $("#cropHint").hidden = !cropping;
}
function syncTextPanel(s) {
  $("#fontFamily").value = s.font;
  $("#fontSize").value = s.size; $("#fsVal").textContent = s.size;
  $("#lineHeight").value = Math.round(s.lineHeight * 100); $("#lhVal").textContent = s.lineHeight.toFixed(2).replace(/0$/,"");
  $("#textColor").value = toHex(s.color); $("#textHex").value = toHex(s.color).toUpperCase();
  $("#textRot").value = s.rot || 0; $("#textRotVal").textContent = (s.rot || 0) + "°";
  $("#boldToggle").classList.toggle("on", !!s.bold);
  $("#italicToggle").classList.toggle("on", !!s.italic);
  document.querySelectorAll('#panelText [data-align]').forEach((b) => b.classList.toggle("on", b.dataset.align === s.align));
}

/* ---------------- coordinate helpers ---------------- */
function pointerToLogical(ev) {
  const r = el.canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / scale, y: (ev.clientY - r.top) / scale };
}
const rot = (x, y, a) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });

/* ---------------- element interaction ---------------- */
function attachElHandlers(node, e) {
  node.addEventListener("pointerdown", (ev) => {
    if (ev.target.dataset.handle) return; // handled separately
    if (editingId === e.id) return;       // let text editing capture pointer
    ev.stopPropagation();
    select(e.id); // may re-render; we drive the gesture off the model object below

    const s = e;               // persistent model reference (survives re-render)
    const startL = pointerToLogical(ev);
    const start = { x: s.x, y: s.y };
    const cropping = cropId === e.id;
    let moved = false;
    beginChange();

    const onMove = (m) => {
      const p = pointerToLogical(m);
      if (cropping) { panCrop(s, p, startL); moved = true; syncCrop(s); return; }
      const dx = p.x - startL.x, dy = p.y - startL.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
      s.x = start.x + dx; s.y = start.y + dy;
      syncNode(s);
    };
    const onUp = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      if (!moved && !cropping && e.type === "photo" && !e.src) { discardChange(); openFileForFrame(e.id); return; }
      if (moved) commit(); else discardChange();
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  });

  // double-click: edit text
  if (e.type === "text") {
    node.addEventListener("dblclick", (ev) => { ev.stopPropagation(); startEditingText(e.id); });
  }

  // handles
  node.querySelectorAll?.(".handle").forEach((hd) => {
    hd.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
      const kind = hd.dataset.handle;
      if (kind === "rot") startRotate(ev, e, hd);
      else startResize(ev, e, kind, hd);
    });
  });
}

function startResize(ev, e, corner, hd) {
  const s = selected(); if (!s) return;
  beginChange();
  hd.setPointerCapture(ev.pointerId);
  const a = (s.rot || 0) * Math.PI / 180;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const signMap = { br:[1,1], tl:[-1,-1], tr:[1,-1], bl:[-1,1] };
  const [sx, sy] = signMap[corner];
  // anchor = opposite corner (fixed) in world coords
  const anchorLocal = { x: -sx * s.w / 2, y: -sy * s.h / 2 };
  const ar = rot(anchorLocal.x, anchorLocal.y, a);
  const anchor = { x: cx + ar.x, y: cy + ar.y };
  const aspect = s.w / s.h;
  let moved = false;

  const onMove = (m) => {
    moved = true;
    const p = pointerToLogical(m);
    const local = rot(p.x - anchor.x, p.y - anchor.y, -a);
    let nw = Math.max(MIN, sx * local.x);
    let nh = Math.max(MIN, sy * local.y);
    if (m.shiftKey) nh = nw / aspect;
    const cOff = rot(sx * nw / 2, sy * nh / 2, a);
    const nc = { x: anchor.x + cOff.x, y: anchor.y + cOff.y };
    s.w = nw; s.h = nh; s.x = nc.x - nw / 2; s.y = nc.y - nh / 2;
    syncNode(s);
  };
  const onUp = () => {
    hd.releasePointerCapture?.(ev.pointerId);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    if (moved) { render(); commit(); } else discardChange();
  };
  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
}

function startRotate(ev, e, hd) {
  const s = selected(); if (!s) return;
  beginChange();
  hd.setPointerCapture(ev.pointerId);
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  let moved = false;
  const onMove = (m) => {
    moved = true;
    const p = pointerToLogical(m);
    let deg = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
    if (m.shiftKey) deg = Math.round(deg / 15) * 15;
    s.rot = Math.round(((deg % 360) + 360) % 360 > 180 ? (((deg % 360) + 360) % 360) - 360 : ((deg % 360) + 360) % 360);
    syncNode(s);
    if (s.type === "photo") { $("#rot").value = s.rot; $("#rotVal").textContent = s.rot + "°"; }
    else { $("#textRot").value = s.rot; $("#textRotVal").textContent = s.rot + "°"; }
  };
  const onUp = () => {
    hd.releasePointerCapture?.(ev.pointerId);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    if (moved) commit(); else discardChange();
  };
  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
}

/* ---------------- crop ---------------- */
function panCrop(s, p, startL) {
  const dx = (p.x - startL.x) / s.w * 100 / (s.cropScale || 1);
  const dy = (p.y - startL.y) / s.h * 100 / (s.cropScale || 1);
  startL.x = p.x; startL.y = p.y;
  s.cropX = clamp((s.cropX || 0) + dx, -45, 45);
  s.cropY = clamp((s.cropY || 0) + dy, -45, 45);
}
function syncCrop(s) {
  const img = el.canvas.querySelector(`.el[data-id="${s.id}"] img`);
  if (img) img.style.transform = `scale(${s.cropScale || 1}) translate(${s.cropX || 0}%, ${s.cropY || 0}%)`;
}

/* ---------------- text editing ---------------- */
function startEditingText(id) {
  editingId = id; selectedId = id; cropId = null;
  render();
  const node = el.canvas.querySelector(`.el[data-id="${id}"] .txt`);
  if (node) {
    node.focus();
    const range = document.createRange(); range.selectNodeContents(node);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    beginChange();
    node.addEventListener("input", onTextInput);
    node.addEventListener("blur", stopEditingText, { once: true });
  }
  refreshInspector();
}
function onTextInput() {
  const s = page().elements.find((e) => e.id === editingId);
  if (!s) return;
  const node = el.canvas.querySelector(`.el[data-id="${s.id}"] .txt`);
  s.text = node.innerText;
  // grow height to fit content
  const needed = node.scrollHeight / scale;
  if (needed > s.h) { s.h = needed; el.canvas.querySelector(`.el[data-id="${s.id}"]`).style.height = s.h * scale + "px"; }
  markDirty(); autosaveDeferred();
}
let autosaveT = null;
function autosaveDeferred() { clearTimeout(autosaveT); autosaveT = setTimeout(autosave, 500); }
function stopEditingText() {
  const wasEditing = editingId;
  editingId = null;
  if (pendingSnapshot) commit();
  if (wasEditing) { render(); renderSpines(); }
}

/* ---------------- element factories ---------------- */
function addPhotoElement(src, w, h) {
  const bh = baseH();
  const maxW = BASE_W * 0.6;
  let ew = maxW, eh = maxW * (h / w);
  if (eh > bh * 0.7) { eh = bh * 0.7; ew = eh * (w / h); }
  const e = {
    id: uid(), type: "photo", src,
    x: (BASE_W - ew) / 2, y: (bh - eh) / 2, w: ew, h: eh,
    rot: 0, tiltX: 0, tiltY: 0, cropScale: 1, cropX: 0, cropY: 0,
    radius: 0, shadow: true, framed: false,
  };
  page().elements.push(e);
  return e;
}
function addTextElement(opts = {}) {
  const bh = baseH();
  const e = Object.assign({
    id: uid(), type: "text", text: "Double-click to edit",
    x: BASE_W * 0.15, y: bh * 0.42, w: BASE_W * 0.7, h: bh * 0.16,
    rot: 0, tiltX: 0, tiltY: 0,
    color: "#22252B", font: "'Fraunces', Georgia, serif",
    size: 40, lineHeight: 1.3, bold: false, italic: false, align: "center", valign: "flex-start",
  }, opts);
  page().elements.push(e);
  return e;
}

/* load image files → photo elements */
function loadImageFiles(files, targetFrameId = null) {
  const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
  if (!list.length) return;
  let idx = 0;
  const readNext = () => {
    if (idx >= list.length) { render(); renderSpines(); commit(); select(lastAddedId); return; }
    const f = list[idx++];
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        beginChange();
        if (targetFrameId) {
          const frame = page().elements.find((e) => e.id === targetFrameId);
          if (frame) { frame.src = reader.result; lastAddedId = frame.id; }
          targetFrameId = null;
        } else {
          const e = addPhotoElement(reader.result, img.naturalWidth, img.naturalHeight);
          lastAddedId = e.id;
        }
        readNext();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(f);
  };
  let lastAddedId = null;
  readNext();
}
function openFileForFrame(id) { fillTargetId = id; $("#photoFile").click(); }

/* ---------------- templates ---------------- */
function emptyPhoto(x, y, w, h, extra = {}) {
  return Object.assign({ id: uid(), type: "photo", src: null, x, y, w, h,
    rot: 0, tiltX: 0, tiltY: 0, cropScale: 1, cropX: 0, cropY: 0, radius: 0, shadow: false, framed: false }, extra);
}
const TEMPLATES = [
  { name: "Full-bleed photo", build: () => [ emptyPhoto(0, 0, BASE_W, baseH()) ] },
  { name: "Photo with caption", build: () => {
      const bh = baseH();
      return [ emptyPhoto(BASE_W*0.1, bh*0.08, BASE_W*0.8, bh*0.62, { shadow:true }),
               textT("Add a caption", BASE_W*0.1, bh*0.76, BASE_W*0.8, bh*0.16, { size:34 }) ];
  }},
  { name: "Two photos", build: () => {
      const bh = baseH(), g = BASE_W*0.03;
      return [ emptyPhoto(g, g, (BASE_W-3*g)/2, bh-2*g),
               emptyPhoto(BASE_W/2 + g/2, g, (BASE_W-3*g)/2, bh-2*g) ];
  }},
  { name: "Four-photo grid", build: () => {
      const bh = baseH(), g = BASE_W*0.025;
      const cw = (BASE_W-3*g)/2, ch = (bh-3*g)/2;
      return [ emptyPhoto(g,g,cw,ch), emptyPhoto(2*g+cw,g,cw,ch),
               emptyPhoto(g,2*g+ch,cw,ch), emptyPhoto(2*g+cw,2*g+ch,cw,ch) ];
  }},
  { name: "Title page", build: () => {
      const bh = baseH();
      return [ textT("Our Story", BASE_W*0.1, bh*0.38, BASE_W*0.8, bh*0.16, { size:72 }),
               textT("A photo book", BASE_W*0.1, bh*0.56, BASE_W*0.8, bh*0.08, { size:26, font:"'Inter', sans-serif", color:"#6B6F76" }) ];
  }},
  { name: "Text page", build: () => {
      const bh = baseH();
      return [ textT("Write your text here…", BASE_W*0.12, bh*0.12, BASE_W*0.76, bh*0.76,
              { size:30, align:"left", lineHeight:1.6, font:"'Inter', sans-serif" }) ];
  }},
];
function textT(text, x, y, w, h, opts = {}) {
  return Object.assign({ id: uid(), type:"text", text, x, y, w, h, rot:0, tiltX:0, tiltY:0,
    color:"#22252B", font:"'Fraunces', Georgia, serif", size:40, lineHeight:1.3,
    bold:false, italic:false, align:"center", valign:"flex-start" }, opts);
}
function applyTemplate(t) {
  beginChange();
  page().elements = t.build();
  selectedId = null; cropId = null; editingId = null;
  render(); commit(); refreshInspector();
}

/* ---------------- swatches build ---------------- */
function buildSwatches() {
  const mk = (container, values, onPick, key = "v") => {
    container.innerHTML = "";
    values.forEach((v) => {
      const b = document.createElement("button");
      b.className = "swatch"; b.style.background = v; b.dataset[key] = v;
      b.addEventListener("click", () => onPick(v));
      container.appendChild(b);
    });
  };
  mk($("#bgPresets"), BG_PRESETS, (v) => setPageBg({ type:"solid", value:v }));
  mk($("#bgGradients"), BG_GRADIENTS, (v) => setPageBg({ type:"gradient", value:v }));
  mk($("#textSwatches"), TEXT_COLORS, (v) => setTextColor(v));
}
function setPageBg(bg) {
  beginChange(); page().background = bg; applyBackground(el.canvas, bg);
  commit(); syncPagePanel(); renderSpines();
}
function setTextColor(v) {
  const s = selected(); if (!s || s.type !== "text") return;
  beginChange(); s.color = v; render(); commit(); syncTextPanel(s);
}

/* ---------------- colour utils ---------------- */
function toHex(c) {
  if (!c) return "#000000";
  if (c[0] === "#") return c.length === 4 ? "#" + [...c.slice(1)].map((x) => x + x).join("") : c;
  const m = c.match(/\d+/g);
  if (!m) return "#000000";
  return "#" + m.slice(0,3).map((n) => (+n).toString(16).padStart(2,"0")).join("");
}

/* ---------------- inspector wiring ---------------- */
function liveRange(input, apply, opts = {}) {
  input.addEventListener("input", () => { beginChange(); apply(+input.value); markDirty(); autosaveDeferred(); });
  input.addEventListener("change", () => { commit(); if (opts.after) opts.after(); });
}

function wireInspector() {
  // page background custom
  $("#bgColor").addEventListener("input", (e) => { $("#bgHex").value = e.target.value.toUpperCase(); setPageBg({ type:"solid", value:e.target.value }); });
  $("#bgHex").addEventListener("change", (e) => {
    const v = e.target.value.trim(); if (/^#?[0-9a-fA-F]{6}$/.test(v)) { const h = v[0]==="#"?v:"#"+v; $("#bgColor").value=h; setPageBg({ type:"solid", value:h }); }
  });

  // format
  document.querySelectorAll("#formatSeg button").forEach((b) =>
    b.addEventListener("click", () => setFormat(b.dataset.format)));

  /* ----- photo controls ----- */
  liveRange($("#cropScale"), (v) => { const s=selected(); if(s){ s.cropScale=v/100; $("#cropScaleVal").textContent=v+"%"; syncCrop(s);} });
  liveRange($("#rot"), (v) => { const s=selected(); if(s){ s.rot=v; $("#rotVal").textContent=v+"°"; syncNode(s);} });
  liveRange($("#tiltX"), (v) => { const s=selected(); if(s){ s.tiltX=v; $("#tiltXVal").textContent=v+"°"; syncNode(s);} });
  liveRange($("#tiltY"), (v) => { const s=selected(); if(s){ s.tiltY=v; $("#tiltYVal").textContent=v+"°"; syncNode(s);} });
  liveRange($("#radius"), (v) => { const s=selected(); if(s){ s.radius=v; $("#radiusVal").textContent=v; render();} });

  document.querySelectorAll('#panelPhoto [data-rot]').forEach((b) =>
    b.addEventListener("click", () => { const s=selected(); if(!s)return; beginChange(); s.rot=+b.dataset.rot; render(); commit(); syncPhotoPanel(s); }));

  $("#shadowToggle").addEventListener("click", () => { const s=selected(); if(!s)return; beginChange(); s.shadow=!s.shadow; render(); commit(); syncPhotoPanel(s); });
  $("#borderToggle").addEventListener("click", () => { const s=selected(); if(!s)return; beginChange(); s.framed=!s.framed; render(); commit(); syncPhotoPanel(s); });

  $("#cropToggle").addEventListener("click", () => { const s=selected(); if(!s||!s.src)return; cropId=s.id; render(); syncPhotoPanel(s); });
  $("#cropDone").addEventListener("click", () => { cropId=null; render(); const s=selected(); if(s) syncPhotoPanel(s); commit(); });
  $("#replacePhoto").addEventListener("click", () => { const s=selected(); if(s) openFileForFrame(s.id); });

  document.querySelectorAll('#panelPhoto [data-z]').forEach((b) =>
    b.addEventListener("click", () => arrange(b.dataset.z)));
  document.querySelectorAll('#panelText [data-tz]').forEach((b) =>
    b.addEventListener("click", () => arrange(b.dataset.tz)));

  $("#photoDelete").addEventListener("click", deleteSelected);
  $("#textDelete").addEventListener("click", deleteSelected);

  /* ----- text controls ----- */
  $("#fontFamily").addEventListener("change", (e) => { const s=selected(); if(!s)return; beginChange(); s.font=e.target.value; render(); commit(); });
  liveRange($("#fontSize"), (v) => { const s=selected(); if(s){ s.size=v; $("#fsVal").textContent=v; render(); } });
  liveRange($("#lineHeight"), (v) => { const s=selected(); if(s){ s.lineHeight=v/100; $("#lhVal").textContent=(v/100).toFixed(2).replace(/0$/,""); render(); } });
  liveRange($("#textRot"), (v) => { const s=selected(); if(s){ s.rot=v; $("#textRotVal").textContent=v+"°"; syncNode(s); } });
  $("#textColor").addEventListener("input", (e) => { $("#textHex").value=e.target.value.toUpperCase(); setTextColor(e.target.value); });
  $("#textHex").addEventListener("change", (e) => { const v=e.target.value.trim(); if(/^#?[0-9a-fA-F]{6}$/.test(v)){ const h=v[0]==="#"?v:"#"+v; $("#textColor").value=h; setTextColor(h);} });
  $("#boldToggle").addEventListener("click", () => { const s=selected(); if(!s)return; beginChange(); s.bold=!s.bold; render(); commit(); syncTextPanel(s); });
  $("#italicToggle").addEventListener("click", () => { const s=selected(); if(!s)return; beginChange(); s.italic=!s.italic; render(); commit(); syncTextPanel(s); });
  document.querySelectorAll('#panelText [data-align]').forEach((b) =>
    b.addEventListener("click", () => { const s=selected(); if(!s)return; beginChange(); s.align=b.dataset.align; render(); commit(); syncTextPanel(s); }));
}

function arrange(dir) {
  const s = selected(); if (!s) return;
  const arr = page().elements; const i = arr.indexOf(s);
  beginChange(); arr.splice(i, 1);
  if (dir === "front") arr.push(s); else arr.unshift(s);
  render(); commit();
}
function deleteSelected() {
  const s = selected(); if (!s) return;
  beginChange(); page().elements = page().elements.filter((e) => e.id !== s.id);
  selectedId = null; cropId = null; editingId = null;
  render(); commit(); refreshInspector();
}

/* ---------------- format ---------------- */
function setFormat(f) {
  if (project.format === f) return;
  beginChange(); project.format = f;
  setFormatUI(f); computeScale(); render(); renderSpines(); commit();
}
function setFormatUI(f) {
  document.querySelectorAll("#formatSeg button").forEach((b) => b.classList.toggle("on", b.dataset.format === f));
}

/* ---------------- pages ---------------- */
function addPage() { beginChange(); project.pages.splice(currentPageIndex+1,0,newPage(page().background.value)); currentPageIndex++; selectedId=null; commit(); computeScale(); render(); renderSpines(); refreshInspector(); }
function duplicatePage() { beginChange(); const copy=clone(page()); copy.id=uid(); copy.elements.forEach((e)=>e.id=uid()); project.pages.splice(currentPageIndex+1,0,copy); currentPageIndex++; selectedId=null; commit(); computeScale(); render(); renderSpines(); refreshInspector(); }
function deletePage() {
  if (project.pages.length === 1) { toast("A book needs at least one page."); return; }
  beginChange(); project.pages.splice(currentPageIndex,1);
  currentPageIndex = clamp(currentPageIndex,0,project.pages.length-1);
  selectedId=null; commit(); computeScale(); render(); renderSpines(); refreshInspector();
}

/* ---------------- file save / open ---------------- */
function saveFile() {
  const blob = new Blob([JSON.stringify(project, null, 0)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (project.title || "photobook").replace(/[^\w\- ]+/g,"").trim().replace(/\s+/g,"-") + ".book";
  a.click(); URL.revokeObjectURL(a.href);
  toast("Book saved to your device.");
}
function openFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const p = JSON.parse(reader.result);
      if (!p.pages || !p.pages.length) throw 0;
      project = p; currentPageIndex = 0; selectedId = null; cropId = null; editingId = null;
      undoStack.length = 0; redoStack.length = 0;
      $("#projectTitle").value = project.title || "Untitled book";
      setFormatUI(project.format || "square");
      computeScale(); render(); renderSpines(); refreshInspector(); autosave();
      toast("Book opened.");
    } catch (_) { toast("That file could not be read as a book."); }
  };
  reader.readAsText(file);
}

/* ---------------- export / print ---------------- */
function buildPrintView() {
  const root = $("#printRoot"); root.innerHTML = "";
  const f = FORMATS[project.format];
  project.pages.forEach((p) => {
    const pg = document.createElement("div");
    pg.className = "print-page";
    pg.style.aspectRatio = f.w + "/" + f.h;
    pg.style.containerType = "inline-size";
    pg.style.background = p.background ? p.background.value : "#fff";
    const bh = BASE_W * f.h / f.w;
    p.elements.forEach((e) => {
      const n = document.createElement("div");
      n.className = "el " + e.type;
      n.style.left = (e.x / BASE_W * 100) + "%";
      n.style.top = (e.y / bh * 100) + "%";
      n.style.width = (e.w / BASE_W * 100) + "%";
      n.style.height = (e.h / bh * 100) + "%";
      n.style.transform = elTransform(e);
      n.style.transformOrigin = "center center";
      if (e.type === "photo") {
        n.style.borderRadius = (e.radius / BASE_W * 100) + "cqw";
        n.style.overflow = "hidden";
        if (e.shadow) n.style.boxShadow = "0 1cqw 2.4cqw rgba(20,31,49,.28)";
        if (e.framed) { n.style.border = "0.6cqw solid #fff"; n.style.background = "#fff"; }
        if (e.src) {
          const img = document.createElement("img");
          img.src = e.src;
          img.style.transform = `scale(${e.cropScale||1}) translate(${e.cropX||0}%, ${e.cropY||0}%)`;
          n.appendChild(img);
        }
      } else {
        n.style.display = "flex"; n.style.alignItems = e.valign || "flex-start";
        const t = document.createElement("div");
        t.style.width = "100%";
        t.style.whiteSpace = "pre-wrap"; t.style.wordBreak = "break-word";
        t.style.color = e.color; t.style.fontFamily = e.font;
        t.style.fontSize = (e.size / BASE_W * 100) + "cqw";
        t.style.lineHeight = e.lineHeight;
        t.style.fontWeight = e.bold ? "700" : "400";
        t.style.fontStyle = e.italic ? "italic" : "normal";
        t.style.textAlign = e.align;
        t.textContent = e.text;
        n.appendChild(t);
      }
      pg.appendChild(n);
    });
    root.appendChild(pg);
  });
}
function printExport() {
  buildPrintView();
  $("#exportModal").hidden = true;
  setTimeout(() => window.print(), 60);
}

/* ================= High-quality PDF export (for epubli) =================
   Each page is rendered to a 300-DPI canvas and placed, one page per sheet,
   into a PDF sized to the exact trim + 3 mm bleed. Rasterising the page
   flattens all transparency and embeds fonts/photos, which is exactly what
   epubli's photo-book upload expects. */

const DPI = 300;
const MM_PER_IN = 25.4;

/* epubli photo-book trim sizes, grouped by the book's on-screen shape.
   `match:true` means the size has the same aspect as the design (edge-to-edge,
   no letterboxing). Sizes in millimetres. */
const EPUBLI_SIZES = {
  square: [
    { label: "21 × 21 cm — epubli square",      w: 210, h: 210, match: true },
    { label: "30 × 30 cm — epubli square XL",    w: 300, h: 300, match: true },
  ],
  landscape: [
    { label: "28 × 21 cm — landscape (fits 4:3)", w: 280, h: 210, match: true },
    { label: "A4 landscape · 29.7 × 21 cm",       w: 297, h: 210, match: false },
  ],
  portrait: [
    { label: "21 × 28 cm — portrait (fits 3:4)",  w: 210, h: 280, match: true },
    { label: "A4 portrait · 21 × 29.7 cm",        w: 210, h: 297, match: false },
  ],
};

const imgCache = {};
let _S = 1;          // logical→device scale for the current page render
let _pageWpx = 1000; // media width in px (for shadow/border proportions)

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
async function preloadAll(pages) {
  const srcs = new Set();
  pages.forEach((p) => p.elements.forEach((e) => { if (e.type === "photo" && e.src) srcs.add(e.src); }));
  await Promise.all([...srcs].map(async (s) => { if (!imgCache[s]) { try { imgCache[s] = await loadImg(s); } catch (_) {} } }));
}
async function ensureFonts(pages) {
  try {
    await document.fonts.ready;
    const specs = new Set();
    pages.forEach((p) => p.elements.forEach((e) => {
      if (e.type === "text") specs.add(`${e.italic ? "italic " : ""}${e.bold ? "700" : "400"} 40px ${e.font}`);
    }));
    await Promise.all([...specs].map((s) => document.fonts.load(s).catch(() => {})));
  } catch (_) {}
}

/* --- background painting (solids + the preset gradients) --- */
function firstColor(v) { const m = String(v).match(/#[0-9a-fA-F]{3,8}/); return m ? m[0] : "#ffffff"; }
function makeGradient(ctx, W, H, v) {
  try {
    const cols = v.match(/#[0-9a-fA-F]{3,8}/g) || [];
    if (cols.length < 2) return null;
    let g;
    if (v.indexOf("linear") === 0) {
      const am = v.match(/(-?\d+(?:\.\d+)?)deg/);
      const rad = (am ? parseFloat(am[1]) : 180) * Math.PI / 180;
      const dx = Math.sin(rad), dy = -Math.cos(rad);
      const len = Math.abs(W * Math.sin(rad)) + Math.abs(H * Math.cos(rad));
      const cx = W / 2, cy = H / 2;
      g = ctx.createLinearGradient(cx - dx * len / 2, cy - dy * len / 2, cx + dx * len / 2, cy + dy * len / 2);
    } else {
      const pm = v.match(/at\s+(\d+)%\s+(\d+)%/);
      const cx = (pm ? +pm[1] / 100 : 0.5) * W, cy = (pm ? +pm[2] / 100 : 0.5) * H;
      const r = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
      g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    }
    cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c));
    return g;
  } catch (_) { return null; }
}
function paintBg(ctx, W, H, bg) {
  let fill = "#ffffff";
  if (bg) {
    const v = bg.value || "#ffffff";
    if (bg.type === "gradient" && /gradient/.test(v)) fill = makeGradient(ctx, W, H, v) || firstColor(v);
    else fill = v;
  }
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, W, H);
}

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* pre-wrap-ish word wrapping with long-word breaking, matching the editor */
function wrapText(ctx, text, maxW) {
  const out = [];
  const breakWord = (w) => {
    let cur = "";
    for (const ch of w) {
      if (cur && ctx.measureText(cur + ch).width > maxW) { out.push(cur); cur = ch; }
      else cur += ch;
    }
    return cur;
  };
  for (const para of String(text).split("\n")) {
    const words = para.split(" ");
    let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width <= maxW) { line = test; continue; }
      if (line) { out.push(line); line = ""; }
      if (ctx.measureText(w).width > maxW) line = breakWord(w); else line = w;
    }
    out.push(line);
  }
  return out;
}

function drawPhoto(ctx, e, ew, eh) {
  const radius = (e.radius || 0) * _S;
  if (e.shadow) {
    ctx.save();
    ctx.shadowColor = "rgba(20,31,49,0.28)";
    ctx.shadowBlur = 0.024 * _pageWpx;
    ctx.shadowOffsetY = 0.01 * _pageWpx;
    ctx.fillStyle = e.framed ? "#ffffff" : "#e7e7ea";
    roundRectPath(ctx, 0, 0, ew, eh, radius); ctx.fill();
    ctx.restore();
  }
  if (!e.src || !imgCache[e.src]) return; // empty frames print as background
  const img = imgCache[e.src];
  const bw = e.framed ? 0.006 * _pageWpx : 0;
  if (e.framed) { ctx.save(); roundRectPath(ctx, 0, 0, ew, eh, radius); ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.restore(); }
  const ix = bw, iy = bw, iw = ew - 2 * bw, ih = eh - 2 * bw;
  ctx.save();
  roundRectPath(ctx, ix, iy, iw, ih, Math.max(0, radius - bw));
  ctx.clip();
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const cover = Math.max(iw / nw, ih / nh);
  const covW = nw * cover, covH = nh * cover;
  ctx.translate(ix + iw / 2, iy + ih / 2);
  ctx.scale(e.cropScale || 1, e.cropScale || 1);
  ctx.translate((e.cropX || 0) / 100 * iw, (e.cropY || 0) / 100 * ih);
  ctx.drawImage(img, -covW / 2, -covH / 2, covW, covH);
  ctx.restore();
}

function drawTextEl(ctx, e, ew) {
  const size = e.size * _S;
  ctx.font = `${e.italic ? "italic " : ""}${e.bold ? "700" : "400"} ${size}px ${e.font}`;
  ctx.fillStyle = e.color || "#000000";
  ctx.textBaseline = "top";
  ctx.textAlign = e.align === "center" ? "center" : (e.align === "right" ? "right" : "left");
  const lh = size * (e.lineHeight || 1.3);
  const x = e.align === "center" ? ew / 2 : (e.align === "right" ? ew : 0);
  let y = (lh - size) / 2; // half-leading above the first line, as in CSS
  for (const ln of wrapText(ctx, e.text || "", ew)) { ctx.fillText(ln, x, y); y += lh; }
}

function drawElement(ctx, e) {
  const ew = e.w * _S, eh = e.h * _S;
  ctx.save();
  ctx.translate((e.x + e.w / 2) * _S, (e.y + e.h / 2) * _S);
  if (e.rot) ctx.rotate(e.rot * Math.PI / 180);
  const sx = Math.cos((e.tiltY || 0) * Math.PI / 180), sy = Math.cos((e.tiltX || 0) * Math.PI / 180);
  if (sx !== 1 || sy !== 1) ctx.scale(sx || 0.02, sy || 0.02); // foreshorten approximation of 3-D tilt
  ctx.translate(-ew / 2, -eh / 2);
  if (e.type === "photo") drawPhoto(ctx, e, ew, eh); else drawTextEl(ctx, e, ew);
  ctx.restore();
}

function renderPageToCanvas(pageObj, geo) {
  const { mediaWpx, mediaHpx, mode } = geo;
  const cv = document.createElement("canvas");
  cv.width = mediaWpx; cv.height = mediaHpx;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  paintBg(ctx, mediaWpx, mediaHpx, pageObj.background);
  const bh = baseH();
  _S = mode === "cover" ? Math.max(mediaWpx / BASE_W, mediaHpx / bh) : Math.min(mediaWpx / BASE_W, mediaHpx / bh);
  _pageWpx = mediaWpx;
  const offX = (mediaWpx - BASE_W * _S) / 2, offY = (mediaHpx - bh * _S) / 2;
  ctx.save();
  ctx.translate(offX, offY);
  for (const e of pageObj.elements) drawElement(ctx, e);
  ctx.restore();
  return cv;
}

/* Build the whole book as a jsPDF document. onProgress(fraction). */
async function exportPDF(opts, onProgress) {
  if (!window.jspdf || !window.jspdf.jsPDF) throw new Error("PDF engine failed to load");
  const { jsPDF } = window.jspdf;
  const { trimW, trimH, bleed, quality } = opts;
  const mediaWmm = trimW + 2 * bleed, mediaHmm = trimH + 2 * bleed;
  const pxPerMM = DPI / MM_PER_IN;
  const mediaWpx = Math.round(mediaWmm * pxPerMM), mediaHpx = Math.round(mediaHmm * pxPerMM);
  const A = FORMATS[project.format].w / FORMATS[project.format].h;
  const mode = Math.abs(A - mediaWmm / mediaHmm) < 0.02 ? "cover" : "contain";
  const orientation = mediaWmm >= mediaHmm ? "landscape" : "portrait";

  await ensureFonts(project.pages);
  await preloadAll(project.pages);

  const pdf = new jsPDF({ unit: "mm", format: [mediaWmm, mediaHmm], orientation, compress: true });
  const geo = { mediaWpx, mediaHpx, mode };
  for (let i = 0; i < project.pages.length; i++) {
    if (i > 0) pdf.addPage([mediaWmm, mediaHmm], orientation);
    const cv = renderPageToCanvas(project.pages[i], geo);
    const hasPhoto = project.pages[i].elements.some((e) => e.type === "photo" && e.src);
    if (hasPhoto) pdf.addImage(cv.toDataURL("image/jpeg", quality), "JPEG", 0, 0, mediaWmm, mediaHmm, undefined, "SLOW");
    else pdf.addImage(cv.toDataURL("image/png"), "PNG", 0, 0, mediaWmm, mediaHmm, undefined, "SLOW");
    if (onProgress) onProgress((i + 1) / project.pages.length);
    await new Promise((r) => setTimeout(r, 0)); // keep the UI responsive
  }
  pdf.setProperties({ title: project.title || "Photo book", creator: "Bindery", subject: "epubli photo book" });
  return pdf;
}

/* --- export dialog wiring --- */
function currentExportGeo() {
  const sizes = EPUBLI_SIZES[project.format];
  const v = $("#exSize").value;
  let trimW, trimH;
  if (v === "custom") { trimW = clamp(+$("#exCustomW").value || 210, 20, 700); trimH = clamp(+$("#exCustomH").value || 210, 20, 700); }
  else { const s = sizes[+v] || sizes[0]; trimW = s.w; trimH = s.h; }
  const spine = clamp(+$("#exSpine").value || estimateSpine(project.pages.length), 1, 80);
  return { trimW, trimH, bleed: +$("#exBleed").value, quality: +$("#exQuality").value, spine };
}
function refreshExportUI() {
  const sel = $("#exSize"); sel.innerHTML = "";
  EPUBLI_SIZES[project.format].forEach((s, i) => { const o = document.createElement("option"); o.value = i; o.textContent = s.label; sel.appendChild(o); });
  const oc = document.createElement("option"); oc.value = "custom"; oc.textContent = "Custom size…"; sel.appendChild(oc);
  sel.value = "0";
  $("#exSpine").value = estimateSpine(project.pages.length);
  updateExportSummary();
}
function updateExportSummary() {
  $("#exCustomWrap").hidden = $("#exSize").value !== "custom";
  const { trimW, trimH, bleed, spine } = currentExportGeo();
  const mW = trimW + 2 * bleed, mH = trimH + 2 * bleed, px = DPI / MM_PER_IN;
  const coverW = trimW * 2 + spine + 2 * bleed, coverH = trimH + 2 * bleed;
  const n = project.pages.length;
  $("#exSummary").innerHTML =
    `<b>${n}</b> page${n > 1 ? "s" : ""} · trim <b>${trimW} × ${trimH} mm</b>` +
    (bleed ? ` + ${bleed} mm bleed → <b>${mW} × ${mH} mm</b>` : "") +
    ` · 300 DPI (<b>${Math.round(mW * px)} × ${Math.round(mH * px)} px</b>/page)` +
    `<br>Package cover sheet: <b>${coverW} × ${coverH} mm</b> (incl. ${spine} mm spine)`;
  const warns = [];
  const A = FORMATS[project.format].w / FORMATS[project.format].h;
  if (Math.abs(A - mW / mH) >= 0.02)
    warns.push("This size doesn’t match your book’s shape — pages are centred with background bars (no stretching). Pick a matching size for edge-to-edge prints.");
  let low = 0;
  project.pages.forEach((p) => p.elements.forEach((e) => {
    if (e.type === "photo" && e.src && imgCache[e.src]) {
      const frameWmm = e.w / BASE_W * trimW;
      if (frameWmm > 0 && imgCache[e.src].naturalWidth / (frameWmm / MM_PER_IN) < 150) low++;
    }
  }));
  if (low) warns.push(`${low} photo${low > 1 ? "s fall" : " falls"} below ~150 DPI at this size and may look soft in print.`);
  const wEl = $("#exWarn");
  if (warns.length) { wEl.hidden = false; wEl.innerHTML = warns.map((w) => "⚠ " + w).join("<br>"); }
  else wEl.hidden = true;
}
function setExBar(f, txt) { $("#exBarFill").style.width = Math.round(f * 100) + "%"; if (txt) $("#exPText").textContent = txt; }
async function runExport() {
  const btns = ["#exportGo", "#exportCancel", "#exportPrint"].map($);
  btns.forEach((b) => (b.disabled = true));
  $("#exProgress").hidden = false; setExBar(0.02, "Rendering pages…");
  try {
    const pdf = await exportPDF(currentExportGeo(), (f) => setExBar(f, `Rendering pages… ${Math.round(f * 100)}%`));
    setExBar(1, "Saving file…");
    const name = ((project.title || "photobook").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "photobook") + ".pdf";
    pdf.save(name);
    toast("PDF exported — ready to upload to epubli.");
    $("#exportModal").hidden = true;
  } catch (err) {
    console.error(err);
    toast("PDF export failed: " + ((err && err.message) || err));
  } finally {
    btns.forEach((b) => (b.disabled = false));
    $("#exProgress").hidden = true; setExBar(0, "");
  }
}

/* ================= "All-in-one" epubli package (.zip) =================
   interior.pdf + cover.pdf + README-epubli.txt, zipped with a tiny built-in
   store-only ZIP writer (PDFs are already compressed, so no deflate needed). */

let _crcTable = null;
function crc32(u8) {
  if (!_crcTable) {
    _crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); _crcTable[n] = c >>> 0; }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) crc = (crc >>> 8) ^ _crcTable[(crc ^ u8[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [], central = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data);
    const lh = new Uint8Array(30 + name.length); const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true);
    dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
    dv.setUint16(26, name.length, true); lh.set(name, 30);
    parts.push(lh, data);
    const cd = new Uint8Array(46 + name.length); const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); cd.set(name, 46);
    central.push(cd);
    offset += lh.length + data.length;
  }
  let centralSize = 0; central.forEach((c) => (centralSize += c.length));
  const eocd = new Uint8Array(22); const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, files.length, true); edv.setUint16(10, files.length, true);
  edv.setUint32(12, centralSize, true); edv.setUint32(16, offset, true);
  return new Blob([...parts, ...central, eocd], { type: "application/zip" });
}

/* Softcover spine estimate: ~0.13 mm per leaf (2 pages/leaf, ~130 gsm). */
function estimateSpine(pageCount) { return clamp(Math.round(Math.ceil(pageCount / 2) * 0.13 * 10) / 10, 2, 80); }

function luminance(hex) {
  const h = toHex(hex).slice(1); const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function contrastColor(hex) { return luminance(hex) > 0.55 ? "#22252B" : "#FFFFFF"; }

/* Wraparound cover: [ back | spine | front ], 3 mm bleed all round.
   Front = page 1, back = last page, spine = solid colour + title. */
function renderCoverToCanvas(opts) {
  const { trimW, trimH, bleed, spine } = opts;
  const pxPerMM = DPI / MM_PER_IN;
  const Wpx = Math.round((trimW * 2 + spine + 2 * bleed) * pxPerMM);
  const Hpx = Math.round((trimH + 2 * bleed) * pxPerMM);
  const cv = document.createElement("canvas"); cv.width = Wpx; cv.height = Hpx;
  const ctx = cv.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const pages = project.pages, frontPage = pages[0], backPage = pages[pages.length - 1];
  paintBg(ctx, Wpx, Hpx, frontPage.background);
  const backWpx = Math.round((bleed + trimW) * pxPerMM);
  const spineWpx = Math.round(spine * pxPerMM);
  const frontXpx = backWpx + spineWpx;
  const frontWpx = Wpx - frontXpx;
  ctx.drawImage(renderPageToCanvas(backPage, { mediaWpx: backWpx, mediaHpx: Hpx, mode: "cover" }), 0, 0);
  ctx.drawImage(renderPageToCanvas(frontPage, { mediaWpx: frontWpx, mediaHpx: Hpx, mode: "cover" }), frontXpx, 0);
  const spineColor = firstColor((frontPage.background && frontPage.background.value) || "#1B2A41");
  ctx.fillStyle = spineColor; ctx.fillRect(backWpx, 0, spineWpx, Hpx);
  if (spine >= 7 && project.title) {
    ctx.save();
    ctx.translate(backWpx + spineWpx / 2, Hpx / 2); ctx.rotate(-Math.PI / 2);
    ctx.font = `600 ${Math.min(spineWpx * 0.5, 46 * DPI / 96)}px 'Fraunces', Georgia, serif`;
    ctx.fillStyle = contrastColor(spineColor); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(project.title, 0, 0);
    ctx.restore();
  }
  return cv;
}
function makeCoverPDF(opts) {
  const { jsPDF } = window.jspdf;
  const { trimW, trimH, bleed, spine, quality } = opts;
  const Wmm = trimW * 2 + spine + 2 * bleed, Hmm = trimH + 2 * bleed;
  const pdf = new jsPDF({ unit: "mm", format: [Wmm, Hmm], orientation: Wmm >= Hmm ? "landscape" : "portrait", compress: true });
  pdf.addImage(renderCoverToCanvas(opts).toDataURL("image/jpeg", quality), "JPEG", 0, 0, Wmm, Hmm, undefined, "SLOW");
  pdf.setProperties({ title: (project.title || "Photo book") + " — cover", creator: "Bindery" });
  return pdf;
}

function buildEpubliReadme(opts) {
  const { trimW, trimH, bleed, spine } = opts;
  const iW = trimW + 2 * bleed, iH = trimH + 2 * bleed;
  const cW = trimW * 2 + spine + 2 * bleed, cH = trimH + 2 * bleed;
  const n = project.pages.length;
  return [
    `epubli print package — ${project.title || "Photo book"}`,
    `Generated by Bindery`,
    ``,
    `CONTENTS`,
    `  interior.pdf  the ${n} book page${n > 1 ? "s" : ""} (single pages)`,
    `  cover.pdf     wraparound cover: back | spine | front`,
    `  this file     upload notes`,
    ``,
    `SPECIFICATION`,
    `  Trim size ........ ${trimW} x ${trimH} mm`,
    `  Bleed ............ ${bleed} mm on all sides`,
    `  Interior page .... ${iW} x ${iH} mm (trim + bleed), ${n} page${n > 1 ? "s" : ""}`,
    `  Cover sheet ...... ${cW} x ${cH} mm (2x trim + ${spine} mm spine + bleed)`,
    `  Resolution ....... 300 DPI`,
    `  Colour ........... RGB (epubli converts to CMYK for printing)`,
    `  Transparency ..... none (flattened)`,
    ``,
    `HOW TO UPLOAD`,
    `  1. Go to epubli.com -> Fotobuch and start a photo book at ${trimW / 10} x ${trimH / 10} cm (${trimW} x ${trimH} mm).`,
    `  2. Upload interior.pdf as the content, cover.pdf as the cover.`,
    `  3. Review epubli's on-screen Druckvorschau before ordering.`,
    ``,
    `IMPORTANT — COVER SPINE`,
    `  The spine width (${spine} mm) is an ESTIMATE based on page count.`,
    `  epubli's exact spine depends on your chosen product, paper and binding.`,
    `  Download epubli's cover template for your product and adjust the spine`,
    `  value in Bindery's Export dialog if it differs, then re-export.`,
    `  Cover content: front = page 1, back = last page, spine = solid + title.`,
    ``,
  ].join("\n");
}

async function exportPackage(opts, onProgress) {
  const interior = await exportPDF(opts, (f) => onProgress && onProgress(f * 0.72));
  if (onProgress) onProgress(0.74);
  const cover = makeCoverPDF(opts);
  if (onProgress) onProgress(0.9);
  const files = [
    { name: "interior.pdf", data: new Uint8Array(interior.output("arraybuffer")) },
    { name: "cover.pdf", data: new Uint8Array(cover.output("arraybuffer")) },
    { name: "README-epubli.txt", data: new TextEncoder().encode(buildEpubliReadme(opts)) },
  ];
  const blob = zipStore(files);
  if (onProgress) onProgress(1);
  return blob;
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function runPackage() {
  const btns = ["#exportGo", "#exportCancel", "#exportPrint", "#exportPackage"].map($);
  btns.forEach((b) => (b.disabled = true));
  $("#exProgress").hidden = false; setExBar(0.02, "Rendering pages…");
  try {
    const blob = await exportPackage(currentExportGeo(), (f) => setExBar(f, f < 0.72 ? `Rendering pages… ${Math.round(f * 100)}%` : "Building cover & zipping…"));
    const base = (project.title || "photobook").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "photobook";
    downloadBlob(blob, base + "-epubli.zip");
    toast("epubli package (.zip) downloaded — interior + cover + notes.");
    $("#exportModal").hidden = true;
  } catch (err) {
    console.error(err);
    toast("Package export failed: " + ((err && err.message) || err));
  } finally {
    btns.forEach((b) => (b.disabled = false));
    $("#exProgress").hidden = true; setExBar(0, "");
  }
}

/* ---------------- toast ---------------- */
let toastT = null;
function toast(msg) {
  el.toast.textContent = msg; el.toast.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (el.toast.hidden = true), 2600);
}

/* ---------------- global events ---------------- */
function wireGlobal() {
  el.canvas.addEventListener("pointerdown", (ev) => { if (ev.target === el.canvas) deselect(); });

  $("#projectTitle").addEventListener("input", (e) => { beginChange(); project.title = e.target.value; markDirty(); autosaveDeferred(); });
  $("#projectTitle").addEventListener("change", () => commit());

  $("#addPhotoBtn").addEventListener("click", () => { fillTargetId = null; $("#photoFile").click(); });
  $("#photoFile").addEventListener("change", (e) => { if (e.target.files.length) loadImageFiles(e.target.files, fillTargetId); fillTargetId = null; e.target.value = ""; });
  $("#addTextBtn").addEventListener("click", () => { beginChange(); const t = addTextElement(); render(); commit(); select(t.id); startEditingText(t.id); });

  $("#addPageBtn").addEventListener("click", addPage);
  $("#dupPageBtn").addEventListener("click", duplicatePage);
  $("#delPageBtn").addEventListener("click", deletePage);

  $("#undoBtn").addEventListener("click", undo);
  $("#redoBtn").addEventListener("click", redo);
  $("#saveBtn").addEventListener("click", saveFile);
  $("#openBtn").addEventListener("click", () => $("#openFile").click());
  $("#openFile").addEventListener("change", (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value=""; });

  $("#exportBtn").addEventListener("click", async () => {
    $("#exportModal").hidden = false;
    refreshExportUI();
    await preloadAll(project.pages); // so low-resolution warnings can be computed
    updateExportSummary();
  });
  $("#exportCancel").addEventListener("click", () => { $("#exportModal").hidden = true; });
  $("#exportGo").addEventListener("click", runExport);
  $("#exportPackage").addEventListener("click", runPackage);
  $("#exportPrint").addEventListener("click", printExport);
  ["#exSize", "#exBleed", "#exQuality", "#exCustomW", "#exCustomH", "#exSpine"].forEach((s) => {
    const node = $(s);
    if (node) { node.addEventListener("input", updateExportSummary); node.addEventListener("change", updateExportSummary); }
  });

  // templates menu
  const menu = $("#templatesMenu");
  TEMPLATES.forEach((t) => {
    const b = document.createElement("button");
    b.innerHTML = `<span class="tmpl-ico"></span>${t.name}`;
    b.addEventListener("click", () => { applyTemplate(t); menu.hidden = true; });
    menu.appendChild(b);
  });
  $("#templatesBtn").addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
  document.addEventListener("click", () => { menu.hidden = true; });

  // zoom
  $("#zoomIn").addEventListener("click", () => { zoomFactor = clamp(zoomFactor * 1.2, 0.3, 4); computeScale(); render(); });
  $("#zoomOut").addEventListener("click", () => { zoomFactor = clamp(zoomFactor / 1.2, 0.3, 4); computeScale(); render(); });
  $("#zoomLabel").addEventListener("click", () => { zoomFactor = 1; computeScale(); render(); });

  window.addEventListener("resize", () => { computeScale(); render(); });

  // keyboard
  document.addEventListener("keydown", (ev) => {
    const typing = editingId || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && ev.key.toLowerCase() === "z") { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
    if (mod && ev.key.toLowerCase() === "s") { ev.preventDefault(); saveFile(); return; }
    if (typing) return;
    const s = selected();
    if ((ev.key === "Delete" || ev.key === "Backspace") && s) { ev.preventDefault(); deleteSelected(); return; }
    if (ev.key === "Escape") { deselect(); return; }
    if (mod && ev.key.toLowerCase() === "d" && s) { ev.preventDefault(); beginChange(); const c=clone(s); c.id=uid(); c.x+=20; c.y+=20; page().elements.push(c); render(); commit(); select(c.id); return; }
    if (s && ["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(ev.key)) {
      ev.preventDefault(); beginChange();
      const step = ev.shiftKey ? 20 : 4;
      if (ev.key==="ArrowUp") s.y-=step; if (ev.key==="ArrowDown") s.y+=step;
      if (ev.key==="ArrowLeft") s.x-=step; if (ev.key==="ArrowRight") s.x+=step;
      syncNode(s); commit();
    }
  });
}

/* ---------------- init ---------------- */
function init() {
  project = newProject();
  loadAutosave();
  $("#projectTitle").value = project.title;
  setFormatUI(project.format);
  buildSwatches();
  wireInspector();
  wireGlobal();
  computeScale();
  render(); renderSpines(); refreshInspector();
  markDirty(false);
}
document.addEventListener("DOMContentLoaded", init);

/* Small programmatic API (also used by automated tests): build the current
   book as a PDF and hand back the jsPDF document. */
window.Bindery = {
  get project() { return project; },
  set project(p) { if (p && p.pages) { project = p; currentPageIndex = 0; computeScale(); render(); renderSpines(); refreshInspector(); } },
  exportPDF, renderPageToCanvas, renderCoverToCanvas, preloadAll,
  exportPackage, makeCoverPDF, zipStore,
};
})();
