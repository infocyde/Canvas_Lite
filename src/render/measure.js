// src/render/measure.js  —  §6.3 Text measurement.
// Offscreen element with identical computed typography. Measure on commit and
// on document.fonts.ready — never per keystroke.

export const MIN_W = 80;
export const MAX_W = 320;
const PAD_X = 12; // must match --node-pad-x in nodes.css (per side)
const PAD_Y = 8;  // must match --node-pad-y in nodes.css (per side)

let meas = null;
function ensureMeasurer() {
  if (meas) return meas;
  meas = document.createElement('div');
  meas.setAttribute('aria-hidden', 'true');
  meas.style.cssText = [
    'position:absolute',
    'visibility:hidden',
    'pointer-events:none',
    'left:-99999px',
    'top:0',
    'white-space:pre-wrap',
    'overflow-wrap:break-word',
    'word-break:break-word',
    'box-sizing:border-box',
  ].join(';');
  document.body.appendChild(meas);
  return meas;
}

// Measure the box a node needs for `text` at `fontSize`, sized so the text
// stays inside the visible outline of `shape`. Returns { width, height }
// including padding, clamped to [MIN_W, MAX_W].
export function measureText(text, fontSize, shape = 'rounded') {
  const el = ensureMeasurer();
  const fs = fontSize || getComputedNodeFontSize();
  el.style.font = '';
  el.style.fontSize = fs + 'px';
  el.style.fontFamily = NODE_FONT_STACK;
  el.style.lineHeight = '1.35';
  el.style.padding = PAD_Y + 'px ' + PAD_X + 'px';

  // First pass: unconstrained width to find natural width.
  el.style.width = 'auto';
  el.style.maxWidth = 'none';
  el.textContent = text.length ? text : ' ';
  let natural = el.getBoundingClientRect().width;

  let width = Math.max(MIN_W, Math.min(MAX_W, Math.ceil(natural)));

  // Second pass: constrain to chosen width to get wrapped height.
  el.style.width = width + 'px';
  el.style.maxWidth = width + 'px';
  let height = Math.max(Math.ceil(el.getBoundingClientRect().height), fs + PAD_Y * 2);

  // Grow the box so the text fits within the shape's inscribed area (§2.7).
  const pad = shapeInsetFraction(shape);
  if (pad.x || pad.y) {
    width = Math.min(MAX_W, Math.ceil(width / (1 - pad.x * 2)));
    height = Math.ceil(height / (1 - pad.y * 2));
  }
  return { width, height };
}

// Fraction of the box (per side) that a shape's outline eats into. Mirrors
// shapePadding() in shapes.js but kept local so measure.js has no render deps.
function shapeInsetFraction(shape) {
  switch (shape) {
    case 'diamond': return { x: 0.22, y: 0.24 };
    case 'hexagon': return { x: 0.16, y: 0.04 };
    case 'parallelogram': return { x: 0.16, y: 0 };
    case 'cloud': return { x: 0.12, y: 0.14 };
    case 'ellipse': return { x: 0.10, y: 0.10 };
    default: return { x: 0, y: 0 };
  }
}

export const NODE_FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function getComputedNodeFontSize() {
  const root = document.documentElement;
  const v = getComputedStyle(root).getPropertyValue('--node-font-size').trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 14;
}
