// src/render/grid.js  —  CSS dot grid whose background-size/position track the viewport.

let gridEl = null;
const BASE = 40; // world-space grid spacing in px

export function initGrid(el) { gridEl = el; }

export function renderGrid(state) {
  if (!gridEl) return;
  const { viewport: vp } = state;
  const size = BASE * vp.zoom;
  gridEl.style.backgroundSize = `${size}px ${size}px`;
  gridEl.style.backgroundPosition = `${vp.x}px ${vp.y}px`;
}
