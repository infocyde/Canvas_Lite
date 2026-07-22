// src/interaction/pointer.js  —  §6.1 Pointer: pan, zoom, node drag, marquee.
// Fast path: during active pan/zoom/drag write style.transform inside rAF and
// bypass the store; commit to store on pointerup (§5.2).

import { getState, setState, setSelection, selectOnly, toggleSelection, clearSelection } from '../store.js';
import { screenToWorld, zoomAt, zoomStep, MIN_ZOOM, MAX_ZOOM, clamp } from '../render/viewport.js';
import { execute, moveNodesCommand, createDetachedCommand, createLinkCommand } from '../commands.js';
import { nodesInRect } from './selection.js';
import { getSubtreeIds } from '../model/tree.js';
import { beginEdit } from './editing.js';

let root, transformLayer, marqueeEl, linkPreview;
let onToggleCollapse = () => {};

// live (uncommitted) viewport used for fast-path writes
let liveVP = null;
let rafPending = false;

export function initPointer(refs, hooks = {}) {
  root = refs.root;
  transformLayer = refs.transformLayer;
  marqueeEl = refs.marquee;
  linkPreview = refs.linkPreview;
  onToggleCollapse = hooks.onToggleCollapse || onToggleCollapse;

  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('dblclick', onDblClick);

  // §2.10 basic touch: two-finger pinch-zoom + pan.
  root.addEventListener('pointerdown', trackTouch);
  root.addEventListener('pointermove', pinchMove);
  root.addEventListener('pointerup', untrackTouch);
  root.addEventListener('pointercancel', untrackTouch);
}

// ---- Two-finger touch pinch/pan --------------------------------------------
const touches = new Map(); // pointerId -> {x,y}
let pinch = null;

function trackTouch(e) {
  if (e.pointerType !== 'touch') return;
  touches.set(e.pointerId, eventPoint(e));
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    pinch = {
      startDist: Math.hypot(a.x - b.x, a.y - b.y),
      startZoom: getState().viewport.zoom,
      startVP: { ...getState().viewport },
      startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }
}
function pinchMove(e) {
  if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
  touches.set(e.pointerId, eventPoint(e));
  if (touches.size !== 2 || !pinch) return;
  e.preventDefault();
  const [a, b] = [...touches.values()];
  const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // zoom about the starting midpoint, then pan by midpoint delta
  const target = pinch.startZoom * (dist / pinch.startDist);
  let vp = zoomAt(pinch.startVP, pinch.startMid, target);
  vp = { ...vp, x: vp.x + (mid.x - pinch.startMid.x), y: vp.y + (mid.y - pinch.startMid.y) };
  liveVP = vp;
  scheduleLive();
}
function untrackTouch(e) {
  if (e.pointerType !== 'touch') return;
  touches.delete(e.pointerId);
  if (touches.size < 2 && pinch) {
    if (liveVP) setState({ viewport: liveVP });
    liveVP = null;
    pinch = null;
  }
}

function applyLiveTransform(vp) {
  transformLayer.style.transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`;
}

function scheduleLive() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    if (liveVP) applyLiveTransform(liveVP);
  });
}

function eventPoint(e) {
  const r = root.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

// ---- Wheel: zoom (or pinch), shift+wheel horizontal pan --------------------
function onWheel(e) {
  e.preventDefault();
  const vp = getState().viewport;
  const cursor = eventPoint(e);

  // trackpad pinch sets ctrlKey; treat as zoom. plain wheel = zoom too (§6.1).
  if (e.ctrlKey || (!e.shiftKey)) {
    const next = zoomStep(vp.zoom, e.deltaY);
    setState({ viewport: zoomAt(vp, cursor, next) });
  } else {
    // shift+wheel = horizontal pan
    setState({ viewport: { ...vp, x: vp.x - e.deltaX - e.deltaY } });
  }
}

// ---- Pointer down: decide gesture ------------------------------------------
let space = false;
export function setSpaceHeld(v) { space = v; }

// Active tool: 'select' (default) or 'hand'. In hand mode a left-drag pans the
// canvas (a plain click still selects the node under the cursor).
let toolMode = 'select';
const modeListeners = new Set();
export function getToolMode() { return toolMode; }
export function setToolMode(m) {
  toolMode = m === 'hand' ? 'hand' : 'select';
  if (root) root.classList.toggle('hand-mode', toolMode === 'hand');
  for (const fn of modeListeners) fn(toolMode);
}
export function onToolModeChange(fn) { modeListeners.add(fn); return () => modeListeners.delete(fn); }

function onPointerDown(e) {
  if (e.button === 2) return; // right-click -> context menu elsewhere
  const nodeEl = e.target.closest('.node');
  const handleEl = e.target.closest('.collapse-handle');
  const linkHandleEl = e.target.closest('.link-handle');

  // collapse toggle (works in both tools)
  if (handleEl && nodeEl) {
    e.stopPropagation();
    onToggleCollapse(nodeEl.dataset.id);
    return;
  }

  // pan: middle button, Space+drag, or the Hand tool with the left button.
  if (e.button === 1 || space || (toolMode === 'hand' && e.button === 0)) {
    startPan(e, nodeEl ? nodeEl.dataset.id : null);
    return;
  }

  // link drag from a node's link handle
  if (linkHandleEl && nodeEl) {
    startLink(e, nodeEl.dataset.id);
    return;
  }

  if (nodeEl) {
    startNodeInteraction(e, nodeEl.dataset.id);
    return;
  }

  // empty canvas, left button -> marquee
  if (e.button === 0) startMarquee(e);
}

// ---- Pan -------------------------------------------------------------------
// clickSelectId: if the drag ends without movement, select that node (so a plain
// click still selects while using the Hand tool).
function startPan(e, clickSelectId = null) {
  e.preventDefault();
  root.setPointerCapture(e.pointerId);
  const startVP = { ...getState().viewport };
  const start = eventPoint(e);
  liveVP = { ...startVP };
  root.classList.add('panning');
  let moved = false;

  function move(ev) {
    const p = eventPoint(ev);
    if (Math.hypot(p.x - start.x, p.y - start.y) > 2) moved = true;
    liveVP = { ...startVP, x: startVP.x + (p.x - start.x), y: startVP.y + (p.y - start.y) };
    scheduleLive();
  }
  function up() {
    root.releasePointerCapture(e.pointerId);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    root.classList.remove('panning');
    if (moved) setState({ viewport: liveVP });
    else if (clickSelectId) selectOnly(clickSelectId);
    liveVP = null;
  }
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
}

// ---- Node interaction: click / shift-click / drag --------------------------
function startNodeInteraction(e, id) {
  e.preventDefault();
  root.setPointerCapture(e.pointerId);
  const st = getState();
  const additive = e.shiftKey || e.metaKey || e.ctrlKey;

  // selection semantics
  if (additive) {
    toggleSelection(id);
  } else if (!st.selection.has(id)) {
    selectOnly(id);
  }

  const startVP = getState().viewport;
  const start = eventPoint(e);
  const alt = e.altKey;

  // build the moving set (world positions captured at start)
  const sel = getState().selection;
  let movingIds = sel.has(id) ? [...sel] : [id];
  if (alt) {
    const doc = getState().doc;
    const set = new Set();
    for (const sid of movingIds) for (const d of getSubtreeIds(doc, sid)) set.add(d);
    movingIds = [...set];
  }
  const doc = getState().doc;
  const startPositions = new Map();
  for (const nid of movingIds) {
    const n = doc.nodes.find((x) => x.id === nid);
    if (n) startPositions.set(nid, { ...n.position });
  }

  let moved = false;
  const liveEls = new Map(); // id -> el for direct fast-path writes
  import('../render/node-pool.js').then((m) => {
    for (const nid of movingIds) { const el = m.getNodeElement(nid); if (el) liveEls.set(nid, el); }
  });

  function move(ev) {
    const p = eventPoint(ev);
    const dxScreen = p.x - start.x, dyScreen = p.y - start.y;
    if (!moved && Math.hypot(dxScreen, dyScreen) < 3) return;
    moved = true;
    const dx = dxScreen / startVP.zoom, dy = dyScreen / startVP.zoom; // §3.5 divide by zoom
    for (const [nid, from] of startPositions) {
      const el = liveEls.get(nid);
      if (el) { el.style.transform = `translate(${from.x + dx}px, ${from.y + dy}px)`; el._last.tx = from.x + dx; el._last.ty = from.y + dy; }
    }
  }
  function up(ev) {
    root.releasePointerCapture(e.pointerId);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    if (moved) {
      const p = eventPoint(ev);
      const dx = (p.x - start.x) / startVP.zoom, dy = (p.y - start.y) / startVP.zoom;
      const moves = new Map();
      for (const [nid, from] of startPositions) {
        moves.set(nid, { from, to: { x: from.x + dx, y: from.y + dy } });
      }
      execute(moveNodesCommand(moves, movingIds.length > 1 ? 'Move nodes' : 'Move'));
    } else if (!additive) {
      selectOnly(id);
    }
  }
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
}

// ---- Marquee ---------------------------------------------------------------
function startMarquee(e) {
  e.preventDefault();
  root.setPointerCapture(e.pointerId);
  const additive = e.shiftKey || e.metaKey || e.ctrlKey;
  const startVP = getState().viewport;
  const start = eventPoint(e);
  const startWorld = screenToWorld(start, startVP);
  const baseSel = additive ? new Set(getState().selection) : new Set();
  if (!additive) clearSelection();

  marqueeEl.style.display = 'block';

  function move(ev) {
    const p = eventPoint(ev);
    const x = Math.min(start.x, p.x), y = Math.min(start.y, p.y);
    marqueeEl.style.left = x + 'px';
    marqueeEl.style.top = y + 'px';
    marqueeEl.style.width = Math.abs(p.x - start.x) + 'px';
    marqueeEl.style.height = Math.abs(p.y - start.y) + 'px';
    const world1 = screenToWorld(p, getState().viewport);
    const hits = nodesInRect(getState().doc, getState().viewport, {
      x0: startWorld.x, y0: startWorld.y, x1: world1.x, y1: world1.y,
    });
    setSelection([...baseSel, ...hits]);
  }
  function up() {
    root.releasePointerCapture(e.pointerId);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    marqueeEl.style.display = 'none';
  }
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
}

// ---- Link drag (§7 / P4) ---------------------------------------------------
function startLink(e, sourceId) {
  e.preventDefault();
  e.stopPropagation();
  root.setPointerCapture(e.pointerId);
  function move() { /* preview omitted for brevity; endpoint resolved on up */ }
  function up(ev) {
    root.releasePointerCapture(e.pointerId);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    const targetEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.node');
    if (targetEl && targetEl.dataset.id !== sourceId) {
      execute(createLinkCommand(sourceId, targetEl.dataset.id));
    }
  }
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
}

// ---- Double-click ----------------------------------------------------------
function onDblClick(e) {
  const nodeEl = e.target.closest('.node');
  if (nodeEl) {
    beginEdit(nodeEl.dataset.id);
    return;
  }
  // empty canvas -> create detached node at that world point
  const world = screenToWorld(eventPoint(e), getState().viewport);
  const doc = getState().doc;
  const cmd = createDetachedCommand(doc, { x: world.x - 60, y: world.y - 20 });
  execute(cmd);
  selectOnly(cmd.newId);
  beginEdit(cmd.newId);
}

// programmatic zoom controls
export function zoomBy(factor) {
  const vp = getState().viewport;
  const r = root.getBoundingClientRect();
  const center = { x: r.width / 2, y: r.height / 2 };
  setState({ viewport: zoomAt(vp, center, clamp(vp.zoom * factor, MIN_ZOOM, MAX_ZOOM)) });
}
