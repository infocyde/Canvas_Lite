// src/layout/radial.js  —  §7.2 Radial layout.
// Root at center; children allocated angular sectors proportional to subtree leaf count.
// Anchored on the root's CURRENT position; root itself does not move.

import { childrenIndex, nodeById } from '../model/tree.js';

const RING_GAP = 200; // world px between depth rings

function buildTree(doc) {
  const idx = childrenIndex(doc);
  const byId = nodeById(doc);
  function rec(id) {
    const n = byId.get(id);
    const node = { id, node: n, children: [] };
    if (!n.collapsed) for (const cid of idx.get(id) || []) node.children.push(rec(cid));
    return node;
  }
  return rec(doc.rootId);
}

function leafCount(node) {
  if (!node.children.length) return 1;
  let s = 0;
  for (const c of node.children) s += leafCount(c);
  return s;
}

export function radialLayout(doc) {
  const byId = nodeById(doc);
  const tree = buildTree(doc);
  const root = byId.get(doc.rootId);
  const cx = root.position.x + root.size.width / 2;
  const cy = root.position.y + root.size.height / 2;

  const positions = new Map(); // id -> center {x,y}

  // recursively assign angular sectors
  function place(node, depth, a0, a1) {
    if (depth > 0) {
      const angle = (a0 + a1) / 2;
      const r = depth * RING_GAP;
      positions.set(node.id, { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
    }
    const total = node.children.reduce((s, c) => s + leafCount(c), 0) || 1;
    let a = a0;
    for (const c of node.children) {
      const span = (a1 - a0) * (leafCount(c) / total);
      place(c, depth + 1, a, a + span);
      a += span;
    }
  }

  place(tree, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2);

  const out = new Map();
  for (const [id, c] of positions) {
    const n = byId.get(id);
    if (n.pinned) continue;
    out.set(id, { x: c.x - n.size.width / 2, y: c.y - n.size.height / 2 });
  }
  out.delete(doc.rootId);
  return out;
}
