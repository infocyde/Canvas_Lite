// src/main.js  —  bootstrap + wiring.

import { getState, setState, subscribe, setSelection, DEV } from './store.js';
import { createDocument } from './model/schema.js';
import { validateDocument } from './model/validate.js';
import { migrate } from './model/migrate.js';
import { renderNodes, initNodePool } from './render/node-pool.js';
import { renderEdges, initEdgeLayer } from './render/edge-layer.js';
import { renderGrid, initGrid } from './render/grid.js';
import { fitToRects, worldToScreen, screenToWorld } from './render/viewport.js';
import { initMinimap, renderMinimap, restoreMinimap } from './render/minimap.js';
import { initPointer, zoomBy, setToolMode, getToolMode, onToolModeChange } from './interaction/pointer.js';
import { initKeyboard } from './interaction/keyboard.js';
import { initEditing, beginEdit } from './interaction/editing.js';
import { initContextMenu } from './interaction/context-menu.js';
import { initStylePanel, setToggleButton, openStylePanel, setShape } from './interaction/style-panel.js';
import { initSearch, openSearch } from './interaction/search.js';
import { initOnboarding } from './interaction/onboarding.js';
import { execute, toggleFlagCommand, applyLayoutCommand, undo, redo, canUndo, canRedo, clearHistory,
  createChildCommand, createDetachedCommand, moveNodesCommand, insertImageNodeCommand } from './commands.js';
import { horizontalLayout } from './layout/horizontal.js';
import { radialLayout } from './layout/radial.js';
import { scheduleAutosave, getLastOpenedId, getAutosave, preserveRecovery } from './io/autosave.js';
import { saveDocument, openDocumentText, pickFileText, downloadBlob, HAS_FSA, hasSavedHandle } from './io/files.js';
import { idbGet, idbSet } from './io/idb.js';
import { toJSON } from './io/export-json.js';
import { toSVG } from './io/export-svg.js';
import { toPNGBlob } from './io/export-png.js';
import { toMarkdown } from './io/export-md.js';
import { fromMarkdown } from './io/import-md.js';
import { imageFromFile, isImageFile, imageFileFromDataTransfer } from './io/import-image.js';
import { selectOnly } from './store.js';

// ---- DOM refs --------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const refs = {
  root: $('canvas-root'),
  grid: $('grid'),
  transformLayer: $('transform-layer'),
  edgeLayer: $('edge-layer'),
  nodeLayer: $('node-layer'),
  overlay: $('overlay-ui'),
  marquee: $('marquee'),
  editor: $('node-editor'),
  template: $('node-template'),
  status: $('status'),
};

// ---- Renderers -------------------------------------------------------------
initNodePool(refs.nodeLayer, refs.template);
initEdgeLayer(refs.edgeLayer);
initGrid(refs.grid);

function renderViewport({ viewport: vp }) {
  refs.transformLayer.style.transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`;
}
function renderOverlay() {
  const btnU = $('btn-undo'), btnR = $('btn-redo');
  if (btnU) btnU.disabled = !canUndo();
  if (btnR) btnR.disabled = !canRedo();
  const st = getState();
  if (refs.status) {
    const n = st.doc ? st.doc.nodes.length : 0;
    refs.status.textContent = `${n} node${n === 1 ? '' : 's'} · ${Math.round(st.viewport.zoom * 100)}%` + (st.dirty ? ' · unsaved' : '');
  }
  document.title = (st.doc?.title || 'Mind Map') + (st.dirty ? ' •' : '');
}

subscribe(renderViewport);
subscribe(renderGrid);
subscribe(renderNodes);
subscribe(renderEdges);
subscribe(renderMinimap);
subscribe(renderOverlay);

// autosave on any doc change
let lastDoc = null;
subscribe((st) => {
  if (st.doc && st.doc !== lastDoc) {
    lastDoc = st.doc;
    scheduleAutosave(st.doc);
  }
});

// ---- Interaction -----------------------------------------------------------
initEditing(refs.editor);
initPointer(refs, { onToggleCollapse: toggleCollapse });
initMinimap(refs);
initStylePanel(refs);
initSearch(refs, { centerOn, focusCanvas: () => refs.root.focus() });
initContextMenu(refs, {
  setShape,
  openStylePanel,
  insertImagePick: (pos) => pickAndInsertImage(pos),
  newNodeAt: (world) => newNodeAt(world),
  placeNear: (id, ref) => placeNear(id, ref),
  layout: (mode) => { currentLayoutMode = mode; runLayout(mode); },
  zoomToFit,
});
initOnboarding(refs, {
  addNode: () => newNodeAt(centerWorld()),
  importMd: importMD,
});
initKeyboard({
  selectAll: () => {
    const doc = getState().doc;
    setSelection(doc.nodes.map((n) => n.id));
  },
  save: onSave,
  open: onOpen,
  search: openSearch,
  resetZoom: () => setState({ viewport: { ...getState().viewport, zoom: 1 } }),
  zoomToFit,
  layout: () => runLayout(currentLayoutMode),
  setTool: setToolMode,
  escape: () => { if (getToolMode() === 'hand') setToolMode('select'); else setSelection([]); },
});

// ---- Image import: drag-drop and paste (§2.8) ------------------------------
refs.root.addEventListener('dragover', (e) => { if (imageFileFromDataTransfer(e.dataTransfer)) e.preventDefault(); });
refs.root.addEventListener('drop', async (e) => {
  const file = imageFileFromDataTransfer(e.dataTransfer);
  if (!file) return;
  e.preventDefault();
  const rr = refs.root.getBoundingClientRect();
  const world = screenToWorld({ x: e.clientX - rr.left, y: e.clientY - rr.top }, getState().viewport);
  await insertImageFromFile(file, { x: world.x - 80, y: world.y - 60 });
});
document.addEventListener('paste', async (e) => {
  if (isTextTarget(e)) return;
  const file = imageFileFromDataTransfer(e.clipboardData);
  if (!file) return;
  e.preventDefault();
  await insertImageFromFile(file, centerWorld());
});

// Tab must be preventDefault'd at document level so focus doesn't escape (§6.2).
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !isTextTarget(e)) e.preventDefault();
}, true);
function isTextTarget(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

// ---- Collapse --------------------------------------------------------------
function toggleCollapse(id) {
  const doc = getState().doc;
  const n = doc.nodes.find((x) => x.id === id);
  if (!n) return;
  execute(toggleFlagCommand(id, 'collapsed', !n.collapsed, n.collapsed ? 'Expand' : 'Collapse'));
}

// ---- Layout ----------------------------------------------------------------
let currentLayoutMode = 'horizontal';
function runLayout(mode) {
  const doc = getState().doc;
  const positions = mode === 'radial' ? radialLayout(doc) : horizontalLayout(doc);
  if (positions.size) execute(applyLayoutCommand(positions, mode === 'radial' ? 'Radial layout' : 'Tree layout'));
}

// ---- Zoom helpers ----------------------------------------------------------
function allNodeRects() {
  const doc = getState().doc;
  return doc.nodes.map((n) => ({ x: n.position.x, y: n.position.y, width: n.size.width, height: n.size.height }));
}
function zoomToFit() {
  const r = refs.root.getBoundingClientRect();
  setState({ viewport: fitToRects(allNodeRects(), r.width, r.height, 80) });
}
// world point at the center of the current viewport
function centerWorld() {
  const r = refs.root.getBoundingClientRect();
  return screenToWorld({ x: r.width / 2, y: r.height / 2 }, getState().viewport);
}
// center the viewport on a given node (§2.3 search jump-to)
function centerOn(id) {
  const doc = getState().doc;
  const n = doc.nodes.find((x) => x.id === id);
  if (!n) return;
  const r = refs.root.getBoundingClientRect();
  const vp = getState().viewport;
  const cx = n.position.x + n.size.width / 2, cy = n.position.y + n.size.height / 2;
  setState({ viewport: { ...vp, x: r.width / 2 - cx * vp.zoom, y: r.height / 2 - cy * vp.zoom } });
}

// ---- Node / image creation helpers -----------------------------------------
function newNodeAt(world) {
  const doc = getState().doc;
  const cmd = createDetachedCommand(doc, { x: world.x - 60, y: world.y - 20 });
  execute(cmd);
  selectOnly(cmd.newId);
  beginEdit(cmd.newId);
}
function placeNear(id, ref) {
  if (!id || !ref) return;
  const doc = getState().doc;
  const n = doc.nodes.find((x) => x.id === id);
  if (!n) return;
  const to = { x: ref.position.x, y: ref.position.y + ref.size.height + 30 };
  execute(moveNodesCommand(new Map([[id, { from: { ...n.position }, to }]]), 'Place'));
}
async function pickAndInsertImage(pos) {
  try {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    const file = await new Promise((res) => { input.onchange = () => res(input.files?.[0]); input.click(); });
    if (file) await insertImageFromFile(file, pos || centerWorld());
  } catch (err) { flash('Image import failed: ' + err.message); }
}
async function insertImageFromFile(file, pos) {
  if (!isImageFile(file)) { flash('Not an image file'); return; }
  try {
    const { image, size } = await imageFromFile(file);
    const doc = getState().doc;
    const parentId = [...getState().selection][0] || doc.rootId;
    const cmd = insertImageNodeCommand(parentId, pos, image, size);
    execute(cmd);
    selectOnly(cmd.newId);
    flash('Image added');
  } catch (err) { flash('Image import failed: ' + err.message); }
}

// ---- File ops --------------------------------------------------------------
async function onSave() {
  try {
    const reSave = await hasSavedHandle();
    const res = await saveDocument(getState().doc, { reSave });
    setState({ dirty: false });
    flash(res.method === 'download' ? 'Downloaded' : 'Saved');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    flash('Save failed: ' + err.message);
  }
}
async function onOpen() {
  try {
    const text = await openDocumentText();
    loadFromJSONText(text);
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    flash('Open failed: ' + err.message);
  }
}

function loadFromJSONText(text) {
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { flash('Not valid JSON'); return; }
  const migrated = migrate(parsed);
  if (!migrated.ok) { showErrors(migrated.errors); return; }
  const validated = validateDocument(migrated.doc);
  if (!validated.ok) { showErrors(validated.errors); return; }
  loadDoc(validated.doc);
  flash('Opened ' + (validated.doc.title || ''));
}

// ---- Export / Import menu actions ------------------------------------------
function exportJSON() {
  downloadBlob(new Blob([toJSON(getState().doc)], { type: 'application/json' }), fname('mindmap.json'));
}
function exportSVG() {
  downloadBlob(new Blob([toSVG(getState().doc)], { type: 'image/svg+xml' }), fname('svg'));
}
async function exportPNG() {
  const blob = await toPNGBlob(getState().doc, 2);
  downloadBlob(blob, fname('png'));
}
function exportMD() {
  downloadBlob(new Blob([toMarkdown(getState().doc)], { type: 'text/markdown' }), fname('md'));
}
async function importMD() {
  const { text } = await pickFileText('.md,.markdown,.txt');
  const doc = fromMarkdown(text);
  const v = validateDocument(doc);
  if (!v.ok) { showErrors(v.errors); return; }
  loadDoc(v.doc);
  runLayout('horizontal');
  zoomToFit();
  flash('Imported outline');
}
function fname(ext) {
  const base = (getState().doc?.title || 'map').replace(/[^\w.-]+/g, '_') || 'map';
  return `${base}.${ext}`;
}

// ---- Load / boot -----------------------------------------------------------
function loadDoc(doc) {
  clearHistory();
  lastDoc = doc;
  setState({ doc, selection: new Set([doc.rootId]), editingId: null, dirty: false, viewport: doc.viewport || { x: 0, y: 0, zoom: 1 } });
  // center if viewport looks default
  requestAnimationFrame(zoomToFit);
}

function newDoc() {
  const doc = createDocument({ title: 'Untitled Map' });
  loadDoc(doc);
}

async function boot() {
  wireToolbar();
  await restoreTheme();
  restoreMinimap();
  try {
    const lastId = await getLastOpenedId();
    if (lastId) {
      const blob = await getAutosave(lastId);
      if (blob) {
        const v = validateDocument(blob);
        if (v.ok) { loadDoc(v.doc); flash('Restored last session'); return; }
        // §8.1 corrupt record recovery
        const key = await preserveRecovery(blob);
        console.warn('Corrupt autosave preserved at', key, v.errors);
        flash('Previous session was corrupt; started fresh (recovery saved)');
      }
    }
  } catch (err) {
    console.warn('boot restore failed', err);
  }
  newDoc();
}

// beforeunload warning while dirty (§8.3)
window.addEventListener('beforeunload', (e) => {
  if (getState().dirty) { e.preventDefault(); e.returnValue = ''; }
});

// ---- Toolbar ---------------------------------------------------------------
function wireToolbar() {
  const bind = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', fn); };
  bind('btn-new', () => { if (!getState().dirty || confirm('Discard unsaved changes?')) newDoc(); });
  bind('btn-open', onOpen);
  bind('btn-save', onSave);
  bind('btn-undo', undo);
  bind('btn-redo', redo);
  bind('btn-zoom-in', () => zoomBy(1.2));
  bind('btn-zoom-out', () => zoomBy(1 / 1.2));
  bind('btn-zoom-fit', zoomToFit);
  bind('btn-zoom-reset', () => setState({ viewport: { ...getState().viewport, zoom: 1 } }));
  bind('btn-layout-tree', () => { currentLayoutMode = 'horizontal'; runLayout('horizontal'); });
  bind('btn-layout-radial', () => { currentLayoutMode = 'radial'; runLayout('radial'); });
  bind('btn-export-json', exportJSON);
  bind('btn-export-svg', exportSVG);
  bind('btn-export-png', exportPNG);
  bind('btn-export-md', exportMD);
  bind('btn-import-md', importMD);
  bind('btn-import-image', () => pickAndInsertImage(centerWorld()));
  bind('btn-theme', toggleTheme);
  bind('btn-search', openSearch);
  setToggleButton($('btn-style'));

  // select / hand tool toggle
  bind('btn-tool-select', () => setToolMode('select'));
  bind('btn-tool-hand', () => setToolMode('hand'));
  onToolModeChange((m) => {
    const sel = $('btn-tool-select'), hand = $('btn-tool-hand');
    sel?.classList.toggle('active', m === 'select');
    sel?.setAttribute('aria-pressed', String(m === 'select'));
    hand?.classList.toggle('active', m === 'hand');
    hand?.setAttribute('aria-pressed', String(m === 'hand'));
  });

  // adapt save label to capability
  const saveBtn = $('btn-save');
  if (saveBtn && !HAS_FSA) saveBtn.textContent = 'Download';
}

function toggleTheme() {
  const root = document.documentElement;
  const cur = root.getAttribute('data-theme') || 'light';
  const next = cur === 'light' ? 'dark' : 'light';
  root.setAttribute('data-theme', next);
  idbSet('mindmap:theme', next); // §2.4 persist choice
}
async function restoreTheme() {
  try {
    const saved = await idbGet('mindmap:theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.setAttribute('data-theme', saved);
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  } catch { /* default stays */ }
}

// ---- Notices ---------------------------------------------------------------
let flashTimer = null;
function flash(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function showErrors(errors) {
  console.error('Load errors:', errors);
  flash('Could not load: ' + errors.slice(0, 2).join('; ') + (errors.length > 2 ? ` (+${errors.length - 2} more)` : ''));
}

// go
if (DEV) window.__mm = { getState, setState };
boot();
