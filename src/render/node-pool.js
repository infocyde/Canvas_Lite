// src/render/node-pool.js  —  §5.3 Keyed node pool (the hand-rolled reconciler).
// Diffs the node id set and reuses DOM elements. Position via transform, never left/top.

import { childrenIndex, getDescendants } from '../model/tree.js';
import { shapePath, isPolyShape } from './shapes.js';
import { worldViewportRect } from './viewport.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const ALL_SHAPE_CLASSES = ['shape-rounded', 'shape-pill', 'shape-rect', 'shape-ellipse',
  'shape-diamond', 'shape-hexagon', 'shape-parallelogram', 'shape-cloud', 'shape-none'];

const CULL_THRESHOLD = 300; // §2.1 cull only past this many nodes
const CULL_MARGIN = 300;    // world px inflation so off-screen nodes pre-render

const pool = new Map(); // id -> HTMLElement
let nodeLayer = null;
let template = null;

export function initNodePool(layerEl, templateEl) {
  nodeLayer = layerEl;
  template = templateEl;
}

// Node ids hidden because they descend from a collapsed node.
export function collapsedHidden(doc, idx = childrenIndex(doc)) {
  const hidden = new Set();
  for (const n of doc.nodes) {
    if (n.collapsed) for (const d of getDescendants(doc, n.id, idx)) hidden.add(d);
  }
  return hidden;
}

// §2.1 Viewport culling. Below CULL_THRESHOLD nodes, returns everything (minus
// collapsed). Past it, keeps nodes whose world rect intersects the visible world
// rect inflated by CULL_MARGIN. `rootEl`/`viewport` are optional (tests omit them).
export function visibleNodes(doc, viewport, rootEl) {
  const idx = childrenIndex(doc);
  const hidden = collapsedHidden(doc, idx);
  const shown = doc.nodes.filter((n) => !hidden.has(n.id));
  if (shown.length <= CULL_THRESHOLD || !viewport || !rootEl) return shown;

  const vr = worldViewportRect(rootEl, viewport, CULL_MARGIN);
  return shown.filter((n) => {
    const x0 = n.position.x, y0 = n.position.y;
    const x1 = x0 + n.size.width, y1 = y0 + n.size.height;
    return x1 >= vr.x && x0 <= vr.x + vr.width && y1 >= vr.y && y0 <= vr.y + vr.height;
  });
}

function createNodeElement(node) {
  const el = template.content.firstElementChild.cloneNode(true);
  el.dataset.id = node.id;
  el._last = {};
  return el;
}

function shapeClass(shape) {
  return 'shape-' + (shape || 'rounded');
}

function updateNodeElement(el, node, selected, editing, collapsedHasChildren) {
  const last = el._last;
  const textEl = el.querySelector('.node-text');

  // position — transform only
  const tx = node.position.x, ty = node.position.y;
  if (last.tx !== tx || last.ty !== ty) {
    el.style.transform = `translate(${tx}px, ${ty}px)`;
    last.tx = tx; last.ty = ty;
  }
  // size
  if (last.w !== node.size.width || last.h !== node.size.height) {
    el.style.width = node.size.width + 'px';
    el.style.minHeight = node.size.height + 'px';
    last.w = node.size.width; last.h = node.size.height;
  }
  // text
  if (last.text !== node.text) {
    textEl.textContent = node.text;
    last.text = node.text;
  }
  // selection
  if (last.selected !== selected) {
    el.classList.toggle('selected', selected);
    last.selected = selected;
  }
  // editing (hide text while textarea overlay is active)
  if (last.editing !== editing) {
    el.classList.toggle('editing', editing);
    last.editing = editing;
  }
  // pinned
  if (last.pinned !== node.pinned) {
    el.classList.toggle('pinned', node.pinned);
    last.pinned = node.pinned;
  }
  // style tokens
  const s = node.style || {};
  if (last.fill !== s.fill) { el.style.background = s.fill || ''; last.fill = s.fill; }
  if (last.stroke !== s.stroke) { el.style.borderColor = s.stroke || ''; last.stroke = s.stroke; }
  if (last.textColor !== s.textColor) { textEl.style.color = s.textColor || ''; last.textColor = s.textColor; }
  if (last.fontSize !== s.fontSize) { textEl.style.fontSize = s.fontSize ? s.fontSize + 'px' : ''; last.fontSize = s.fontSize; }
  if (last.shape !== s.shape) {
    el.classList.remove(...ALL_SHAPE_CLASSES);
    el.classList.add(shapeClass(s.shape));
    el.classList.toggle('poly-shape', isPolyShape(s.shape));
    last.shape = s.shape;
  }
  // polygonal shapes: maintain an inline SVG background layer (§2.7).
  updateShapeBg(el, node, s, last);
  // optional image layer (§2.8).
  updateImage(el, node, last);
  // collapse handle visibility + state
  const handle = el.querySelector('.collapse-handle');
  const hasChildren = collapsedHasChildren.has(node.id);
  if (last.hasChildren !== hasChildren) {
    handle.style.display = hasChildren ? '' : 'none';
    last.hasChildren = hasChildren;
  }
  if (last.collapsed !== node.collapsed) {
    handle.textContent = node.collapsed ? '+' : '−'; // + / −
    handle.classList.toggle('collapsed', node.collapsed);
    last.collapsed = node.collapsed;
  }
}

// Inline SVG background for polygonal shapes. Rebuilt only when shape or size
// changes; fill/stroke updated when style changes. Kept behind .node-text.
function updateShapeBg(el, node, s, last) {
  const poly = isPolyShape(s.shape);
  let bg = el._bg;
  if (!poly) {
    if (bg) { bg.remove(); el._bg = null; last.bgKey = null; }
    return;
  }
  if (!bg) {
    bg = document.createElementNS(SVGNS, 'svg');
    bg.setAttribute('class', 'node-bg');
    bg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(SVGNS, 'path');
    bg.appendChild(path);
    el.insertBefore(bg, el.firstChild);
    el._bg = bg;
  }
  const w = node.size.width, h = node.size.height;
  const key = `${s.shape}:${w}:${h}`;
  if (last.bgKey !== key) {
    bg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    bg.setAttribute('width', w);
    bg.setAttribute('height', h);
    bg.firstChild.setAttribute('d', shapePath(s.shape, w, h));
    last.bgKey = key;
  }
  if (last.bgFill !== s.fill) { bg.firstChild.style.fill = s.fill || ''; last.bgFill = s.fill; }
  if (last.bgStroke !== s.stroke) { bg.firstChild.style.stroke = s.stroke || ''; last.bgStroke = s.stroke; }
}

// Optional <img> layer for image nodes. Diffed on image.src to avoid re-decoding.
function updateImage(el, node, last) {
  const img = node.image;
  let imgEl = el._img;
  if (!img) {
    if (imgEl) { imgEl.remove(); el._img = null; last.imgSrc = null; last.imgFit = null; }
    el.classList.remove('has-image');
    return;
  }
  if (!imgEl) {
    imgEl = document.createElement('img');
    imgEl.className = 'node-img';
    imgEl.setAttribute('draggable', 'false');
    imgEl.setAttribute('alt', '');
    // place under text but above the shape bg
    const textEl = el.querySelector('.node-text');
    el.insertBefore(imgEl, textEl);
    el._img = imgEl;
  }
  el.classList.add('has-image');
  if (last.imgSrc !== img.src) { imgEl.src = img.src; last.imgSrc = img.src; }
  if (last.imgFit !== img.fit) { imgEl.style.objectFit = img.fit || 'cover'; last.imgFit = img.fit; }
}

let lastVisibleIds = new Set();
export function getVisibleIds() { return lastVisibleIds; }

export function renderNodes(state) {
  if (!nodeLayer) return;
  const { doc, selection, editingId, viewport } = state;
  if (!doc) return;

  const visible = visibleNodes(doc, viewport, nodeLayer.closest('#canvas-root'));
  lastVisibleIds = new Set(visible.map((n) => n.id));

  // Which nodes have children (for the collapse handle).
  const idx = childrenIndex(doc);
  const hasChildrenSet = new Set();
  for (const [pid, kids] of idx) if (kids.length) hasChildrenSet.add(pid);

  const seen = new Set();
  for (const node of visible) {
    seen.add(node.id);
    let el = pool.get(node.id);
    if (!el) {
      el = createNodeElement(node);
      pool.set(node.id, el);
      nodeLayer.appendChild(el);
    }
    updateNodeElement(el, node, selection.has(node.id), editingId === node.id, hasChildrenSet);
  }

  for (const [id, el] of pool) {
    if (!seen.has(id)) { el.remove(); pool.delete(id); }
  }
}

export function getNodeElement(id) { return pool.get(id); }
export function _poolForTest() { return pool; }
