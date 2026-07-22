// src/render/viewport.js
// §3.5 Coordinate system. World space is unbounded, y-down, origin arbitrary.
// Viewport state is { x, y, zoom } where x,y is the screen-space translation
// of the world origin.

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4.0;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function screenToWorld(p, vp) {
  return { x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom };
}

export function worldToScreen(p, vp) {
  return { x: p.x * vp.zoom + vp.x, y: p.y * vp.zoom + vp.y };
}

// Cursor-anchored zoom: the world point under the cursor stays put.
export function zoomAt(vp, cursor, nextZoom) {
  const z = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
  const w = screenToWorld(cursor, vp);
  return { zoom: z, x: cursor.x - w.x * z, y: cursor.y - w.y * z };
}

// Multiplicative zoom stepping from a wheel deltaY (§3.5).
export function zoomStep(zoom, deltaY) {
  return zoom * Math.pow(1.0015, -deltaY);
}

// The visible world rectangle for a canvas element at a given viewport,
// optionally inflated by `margin` world px (§2.1 culling).
export function worldViewportRect(rootEl, vp, margin = 0) {
  const r = rootEl.getBoundingClientRect();
  const tl = screenToWorld({ x: 0, y: 0 }, vp);
  const br = screenToWorld({ x: r.width, y: r.height }, vp);
  return {
    x: tl.x - margin,
    y: tl.y - margin,
    width: (br.x - tl.x) + margin * 2,
    height: (br.y - tl.y) + margin * 2,
  };
}

// Fit a set of world-space rects into a viewport of the given screen size.
// rects: [{ x, y, width, height }]. Returns a new viewport { x, y, zoom }.
export function fitToRects(rects, screenW, screenH, padding = 80) {
  if (!rects.length) return { x: screenW / 2, y: screenH / 2, zoom: 1 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  const zoom = clamp(
    Math.min((screenW - padding * 2) / w, (screenH - padding * 2) / h),
    MIN_ZOOM,
    MAX_ZOOM
  );
  const cx = minX + w / 2;
  const cy = minY + h / 2;
  return { zoom, x: screenW / 2 - cx * zoom, y: screenH / 2 - cy * zoom };
}
