// src/render/edge-layer.js  —  §7.3 Edge geometry. Single <svg>, pooled <path> by edge id.
// Geometry is computed from node rects at render time and NEVER persisted.

import { childrenIndex, getDescendants } from '../model/tree.js';
import { getVisibleIds } from './node-pool.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const pool = new Map(); // edgeId -> <path>
let svg = null;

export function initEdgeLayer(svgEl) {
  svg = svgEl;
}

function nodeCenterAnchors(a, b) {
  // horizontal-biased anchors: exit from the side of `a` facing `b`.
  const acx = a.position.x + a.size.width / 2;
  const acy = a.position.y + a.size.height / 2;
  const bcx = b.position.x + b.size.width / 2;
  const bcy = b.position.y + b.size.height / 2;
  const goingRight = bcx >= acx;
  const sx = goingRight ? a.position.x + a.size.width : a.position.x;
  const sy = acy;
  const tx = goingRight ? b.position.x : b.position.x + b.size.width;
  const ty = bcy;
  return { sx, sy, tx, ty, acx, acy, bcx, bcy };
}

function hierarchyPath(a, b) {
  const { sx, sy, tx, ty } = nodeCenterAnchors(a, b);
  const dx = tx - sx;
  const c = 0.4 * dx;
  return `M ${sx} ${sy} C ${sx + c} ${sy}, ${tx - c} ${ty}, ${tx} ${ty}`;
}

function linkPath(a, b) {
  const acx = a.position.x + a.size.width / 2;
  const acy = a.position.y + a.size.height / 2;
  const bcx = b.position.x + b.size.width / 2;
  const bcy = b.position.y + b.size.height / 2;
  const mx = (acx + bcx) / 2;
  return `M ${acx} ${acy} C ${mx} ${acy}, ${mx} ${bcy}, ${bcx} ${bcy}`;
}

export function renderEdges(state) {
  if (!svg) return;
  const { doc } = state;
  if (!doc) return;

  const byId = new Map(doc.nodes.map((n) => [n.id, n]));

  // hidden nodes (descendants of collapsed) — their edges are suppressed
  const idx = childrenIndex(doc);
  const hidden = new Set();
  for (const n of doc.nodes) {
    if (n.collapsed) for (const d of getDescendants(doc, n.id, idx)) hidden.add(d);
  }

  // §2.1 culling: draw an edge if at least one endpoint is on-screen. The node
  // pool publishes the visible id set; when culling is off it contains all shown
  // nodes, so every edge draws.
  const vis = getVisibleIds();

  const seen = new Set();
  // render link edges first (beneath), then hierarchy on top
  const ordered = [...doc.edges].sort((e1, e2) =>
    (e1.kind === 'link' ? 0 : 1) - (e2.kind === 'link' ? 0 : 1));

  for (const e of ordered) {
    const a = byId.get(e.source);
    const b = byId.get(e.target);
    if (!a || !b) continue;
    if (hidden.has(e.source) || hidden.has(e.target)) continue;
    if (vis.size && !vis.has(e.source) && !vis.has(e.target)) continue;

    seen.add(e.id);
    let path = pool.get(e.id);
    if (!path) {
      path = document.createElementNS(SVGNS, 'path');
      path.dataset.id = e.id;
      pool.set(e.id, path);
      svg.appendChild(path);
    }
    path.setAttribute('class', 'edge ' + (e.kind === 'link' ? 'edge-link' : 'edge-hierarchy'));
    path.setAttribute('d', e.kind === 'link' ? linkPath(a, b) : hierarchyPath(a, b));
    // keep hierarchy visually above links
    if (e.kind !== 'link' && path.nextSibling) svg.appendChild(path);
  }

  for (const [id, path] of pool) {
    if (!seen.has(id)) { path.remove(); pool.delete(id); }
  }
}
