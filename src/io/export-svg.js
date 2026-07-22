// src/io/export-svg.js  —  §9.1 Visual SVG built from the MODEL (never the live DOM).
// Bounding box of all nodes + 40px padding; explicit font-family fallback stack.

import { childrenIndex, getDescendants, nodeById } from '../model/tree.js';
import { shapePath } from '../render/shapes.js';

const PAD = 40;
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function themeColors() {
  // Read theme tokens from the document if available; fall back to light theme.
  let fill = '#ffffff', stroke = '#c8cdd6', text = '#1b1f24', edge = '#b3b9c4', bg = '#f7f8fa';
  if (typeof document !== 'undefined') {
    const cs = getComputedStyle(document.documentElement);
    const g = (k, d) => (cs.getPropertyValue(k).trim() || d);
    fill = g('--node-fill', fill);
    stroke = g('--node-stroke', stroke);
    text = g('--node-text', text);
    edge = g('--edge-color', edge);
    bg = g('--canvas-bg', bg);
  }
  return { fill, stroke, text, edge, bg };
}

function hidden(doc) {
  const idx = childrenIndex(doc);
  const h = new Set();
  for (const n of doc.nodes) if (n.collapsed) for (const d of getDescendants(doc, n.id, idx)) h.add(d);
  return h;
}

export function toSVG(doc) {
  const c = themeColors();
  const hide = hidden(doc);
  const nodes = doc.nodes.filter((n) => !hide.has(n.id));
  const byId = nodeById(doc);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + n.size.width);
    maxY = Math.max(maxY, n.position.y + n.size.height);
  }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 100; maxY = 100; }
  const w = maxX - minX + PAD * 2;
  const h = maxY - minY + PAD * 2;
  const ox = -minX + PAD;
  const oy = -minY + PAD;

  const edgeParts = [];
  for (const e of doc.edges) {
    const a = byId.get(e.source), b = byId.get(e.target);
    if (!a || !b || hide.has(e.source) || hide.has(e.target)) continue;
    const acx = a.position.x + a.size.width / 2, acy = a.position.y + a.size.height / 2;
    const bcx = b.position.x + b.size.width / 2, bcy = b.position.y + b.size.height / 2;
    if (e.kind === 'link') {
      const mx = (acx + bcx) / 2;
      edgeParts.push(`<path d="M ${acx + ox} ${acy + oy} C ${mx + ox} ${acy + oy}, ${mx + ox} ${bcy + oy}, ${bcx + ox} ${bcy + oy}" fill="none" stroke="${c.edge}" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.7"/>`);
    } else {
      const right = bcx >= acx;
      const sx = (right ? a.position.x + a.size.width : a.position.x) + ox;
      const tx = (right ? b.position.x : b.position.x + b.size.width) + ox;
      const sy = acy + oy, ty = bcy + oy;
      const dx = tx - sx, k = 0.4 * dx;
      edgeParts.push(`<path d="M ${sx} ${sy} C ${sx + k} ${sy}, ${tx - k} ${ty}, ${tx} ${ty}" fill="none" stroke="${c.edge}" stroke-width="1.75"/>`);
    }
  }

  const nodeParts = [];
  let clipCounter = 0;
  for (const n of nodes) {
    const x = n.position.x + ox, y = n.position.y + oy;
    const s = n.style || {};
    const shape = s.shape || 'rounded';
    const nf = s.fill || c.fill, ns = s.stroke || c.stroke, nt = s.textColor || c.text;
    const fs = s.fontSize || 14;
    const d = shapePath(shape, n.size.width, n.size.height);
    const strokeAttr = shape === 'none' && !s.stroke ? 'none' : ns;
    const fillAttr = shape === 'none' && !s.fill ? 'none' : nf;

    // shape outline (skip a visible fill for image nodes; the image covers it)
    if (!n.image) {
      nodeParts.push(`<path transform="translate(${x} ${y})" d="${d}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="1.5"/>`);
    }
    // image (§2.8): clip to the shape path, embed the data URL
    if (n.image) {
      const cid = `clip${clipCounter++}`;
      nodeParts.push(
        `<clipPath id="${cid}"><path transform="translate(${x} ${y})" d="${d}"/></clipPath>` +
        `<image href="${esc(n.image.src)}" x="${x}" y="${y}" width="${n.size.width}" height="${n.size.height}" preserveAspectRatio="${n.image.fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice'}" clip-path="url(#${cid})"/>` +
        `<path transform="translate(${x} ${y})" d="${d}" fill="none" stroke="${ns}" stroke-width="1.5"/>`
      );
    }

    // text
    if (n.text) {
      const lines = wrapForSVG(n.text, n.size.width - 24, fs);
      const lineH = fs * 1.35;
      const tx = x + n.size.width / 2;
      if (n.image) {
        // caption band at the bottom
        const cy = y + n.size.height - fs * 0.8;
        nodeParts.push(`<text font-family="${FONT}" font-size="${Math.min(fs, 12)}" fill="${nt}" text-anchor="middle"><tspan x="${tx}" y="${cy.toFixed(1)}">${esc(lines[0])}</tspan></text>`);
      } else {
        const startY = y + n.size.height / 2 - ((lines.length - 1) * lineH) / 2;
        const tspans = lines.map((ln, i) =>
          `<tspan x="${tx}" y="${(startY + i * lineH).toFixed(1)}">${esc(ln)}</tspan>`).join('');
        nodeParts.push(`<text font-family="${FONT}" font-size="${fs}" fill="${nt}" text-anchor="middle" dominant-baseline="middle">${tspans}</text>`);
      }
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${c.bg}"/>
  <g class="edges">${edgeParts.join('\n')}</g>
  <g class="nodes">${nodeParts.join('\n')}</g>
</svg>`;
}

// Rough character-based wrap for SVG text (no DOM measurement available on export).
function wrapForSVG(text, maxW, fs) {
  // Conservative average glyph width. The node's box width was already fitted
  // to the text by DOM measurement (§6.3), so keep this slightly generous to
  // avoid re-wrapping labels that fit on one line in the app.
  const charW = fs * 0.5;
  const per = Math.max(4, Math.floor(maxW / charW));
  const out = [];
  for (const para of String(text).split('\n')) {
    if (para.length <= per) { out.push(para); continue; }
    const words = para.split(' ');
    let line = '';
    for (const wd of words) {
      if ((line + ' ' + wd).trim().length > per && line) { out.push(line); line = wd; }
      else line = (line ? line + ' ' : '') + wd;
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}
