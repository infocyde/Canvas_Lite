// src/render/minimap.js  —  §2.2 minimap. Small <canvas> in the overlay showing
// all node boxes + the current viewport rect. Click/drag recenters the viewport.

import { getState, setState } from '../store.js';
import { worldViewportRect } from './viewport.js';
import { collapsedHidden } from './node-pool.js';
import { childrenIndex } from '../model/tree.js';

const W = 180, H = 130, PAD = 8;
let canvas, ctx, wrap, rootEl, open = true, rafPending = false;
let transform = null; // { scale, ox, oy } world -> minimap

export function initMinimap(refs) {
  rootEl = refs.root;
  wrap = document.createElement('div');
  wrap.className = 'minimap';
  canvas = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const toggle = document.createElement('button');
  toggle.className = 'minimap-toggle';
  toggle.textContent = '▢';
  toggle.title = 'Toggle minimap';
  toggle.addEventListener('click', () => setOpen(!open));

  wrap.appendChild(canvas);
  wrap.appendChild(toggle);
  refs.overlay.appendChild(wrap);

  canvas.addEventListener('pointerdown', onDown);
}

export function setOpen(v, persist = true) {
  open = v;
  wrap.classList.toggle('collapsed', !open);
  if (open) schedule();
  if (persist) import('../io/idb.js').then((m) => m.idbSet('mindmap:minimap', open));
}

export function restoreMinimap() {
  import('../io/idb.js').then((m) => m.idbGet('mindmap:minimap')).then((v) => {
    if (v === false) setOpen(false, false);
  });
}

function onDown(e) {
  canvas.setPointerCapture(e.pointerId);
  const move = (ev) => recenter(ev);
  const up = () => { canvas.releasePointerCapture(e.pointerId); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  recenter(e);
}

function recenter(e) {
  if (!transform) return;
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  // minimap -> world
  const wx = (mx - transform.ox) / transform.scale;
  const wy = (my - transform.oy) / transform.scale;
  const vp = getState().viewport;
  const cr = rootEl.getBoundingClientRect();
  setState({ viewport: { ...vp, x: cr.width / 2 - wx * vp.zoom, y: cr.height / 2 - wy * vp.zoom } });
}

export function renderMinimap() {
  if (!ctx || !open) return;
  schedule();
}

function schedule() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(draw);
}

function draw() {
  rafPending = false;
  const st = getState();
  if (!st.doc || !open) return;
  const idx = childrenIndex(st.doc);
  const hidden = collapsedHidden(st.doc, idx);
  const nodes = st.doc.nodes.filter((n) => !hidden.has(n.id));
  if (!nodes.length) { ctx.clearRect(0, 0, W, H); return; }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.position.x); minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + n.size.width); maxY = Math.max(maxY, n.position.y + n.size.height);
  }
  const bw = maxX - minX || 1, bh = maxY - minY || 1;
  const scale = Math.min((W - PAD * 2) / bw, (H - PAD * 2) / bh);
  const ox = PAD - minX * scale + (W - PAD * 2 - bw * scale) / 2;
  const oy = PAD - minY * scale + (H - PAD * 2 - bh * scale) / 2;
  transform = { scale, ox, oy };

  const styles = getComputedStyle(document.documentElement);
  const nodeColor = styles.getPropertyValue('--node-stroke').trim() || '#888';
  const vpColor = styles.getPropertyValue('--accent').trim() || '#4f6bed';

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = nodeColor;
  for (const n of nodes) {
    ctx.fillRect(n.position.x * scale + ox, n.position.y * scale + oy,
      Math.max(1, n.size.width * scale), Math.max(1, n.size.height * scale));
  }
  // viewport rect
  const vr = worldViewportRect(rootEl, st.viewport, 0);
  ctx.strokeStyle = vpColor;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(vr.x * scale + ox, vr.y * scale + oy, vr.width * scale, vr.height * scale);
}
