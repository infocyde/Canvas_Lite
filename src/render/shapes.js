// src/render/shapes.js  —  §2.7 (D1) shape geometry.
// Pure functions returning SVG path data for a box of size (w, h). Shared by the
// live node pool (node-pool.js) and the SVG export (export-svg.js) so on-canvas
// and exported shapes stay identical.

import { POLY_SHAPES } from '../model/schema.js';

export function isPolyShape(shape) {
  return POLY_SHAPES.includes(shape);
}

// Corner radius used for the SVG `rounded` path (kept in sync with nodes.css).
const RADIUS = 8;

// Returns an SVG path `d` string for the given shape filling a w×h box.
export function shapePath(shape, w, h) {
  switch (shape) {
    case 'diamond':
      return `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`;
    case 'hexagon': {
      const i = Math.min(w * 0.22, h / 2);
      return `M ${i} 0 L ${w - i} 0 L ${w} ${h / 2} L ${w - i} ${h} L ${i} ${h} L 0 ${h / 2} Z`;
    }
    case 'parallelogram': {
      const s = Math.min(w * 0.22, 34);
      return `M ${s} 0 L ${w} 0 L ${w - s} ${h} L 0 ${h} Z`;
    }
    case 'cloud':
      return cloudPath(w, h);
    case 'ellipse':
      return ellipsePath(w, h);
    case 'pill': {
      const r = h / 2;
      return roundedRectPath(w, h, r);
    }
    case 'rect':
      return roundedRectPath(w, h, 0);
    case 'rounded':
    case 'none':
    default:
      return roundedRectPath(w, h, RADIUS);
  }
}

function roundedRectPath(w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (r === 0) return `M 0 0 H ${w} V ${h} H 0 Z`;
  return [
    `M ${r} 0`,
    `H ${w - r}`, `A ${r} ${r} 0 0 1 ${w} ${r}`,
    `V ${h - r}`, `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `H ${r}`, `A ${r} ${r} 0 0 1 0 ${h - r}`,
    `V ${r}`, `A ${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ');
}

function ellipsePath(w, h) {
  const rx = w / 2, ry = h / 2;
  return `M 0 ${ry} A ${rx} ${ry} 0 0 1 ${w} ${ry} A ${rx} ${ry} 0 0 1 0 ${ry} Z`;
}

// A simple bumpy cloud: a run of arcs across the top and bottom.
function cloudPath(w, h) {
  const r = Math.min(h * 0.3, w * 0.16);
  const y0 = r, y1 = h - r;
  return [
    `M ${r} ${y1}`,
    `A ${r} ${r} 0 0 1 ${r} ${y0}`,
    `A ${r * 1.1} ${r * 1.1} 0 0 1 ${w * 0.42} ${r * 0.5}`,
    `A ${r * 1.1} ${r * 1.1} 0 0 1 ${w - r} ${y0}`,
    `A ${r} ${r} 0 0 1 ${w - r} ${y1}`,
    `A ${r * 1.1} ${r * 1.1} 0 0 1 ${w * 0.58} ${h - r * 0.5}`,
    `A ${r * 1.1} ${r * 1.1} 0 0 1 ${r} ${y1}`,
    'Z',
  ].join(' ');
}

// Extra interior padding (per side, px) a shape needs so text stays inside the
// visible outline. Rectangular shapes need none.
export function shapePadding(shape) {
  switch (shape) {
    case 'diamond': return { x: 0.22, y: 0.28 };     // fraction of box w/h
    case 'hexagon': return { x: 0.16, y: 0.06 };
    case 'parallelogram': return { x: 0.16, y: 0.04 };
    case 'cloud': return { x: 0.14, y: 0.16 };
    case 'ellipse': return { x: 0.10, y: 0.10 };
    default: return { x: 0, y: 0 };
  }
}
