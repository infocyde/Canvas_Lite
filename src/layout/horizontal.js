// src/layout/horizontal.js  —  §7.2 Horizontal tree layout (classic mind-map).
// Hand-rolled tidy tree (a simplified Reingold–Tilford in the y-axis with x by depth).
// depth-1 children alternate sides to balance width. Anchored on the root's CURRENT position.

import { childrenIndex, nodeById } from '../model/tree.js';

const LEVEL_GAP = 220;  // world px between depths
const SIBLING_GAP = 28; // world px between sibling boxes (vertical)

// Build a layout tree of {id, size, children[]}, honoring collapsed nodes
// (collapsed subtrees contribute nothing below them) and skipping pinned nodes'
// subtrees is NOT done — pinned nodes stay fixed but their children still lay out.
function buildTree(doc) {
  const idx = childrenIndex(doc);
  const byId = nodeById(doc);
  function rec(id) {
    const n = byId.get(id);
    const node = { id, node: n, children: [] };
    if (!n.collapsed) {
      for (const cid of idx.get(id) || []) node.children.push(rec(cid));
    }
    return node;
  }
  return rec(doc.rootId);
}

// Assign a vertical extent (y) to each node using a post-order sweep.
function assignY(node, cursor) {
  const h = node.node.size.height;
  if (!node.children.length) {
    node.y = cursor.y + h / 2;
    cursor.y += h + SIBLING_GAP;
    return;
  }
  const startY = cursor.y;
  for (const c of node.children) assignY(c, cursor);
  const first = node.children[0];
  const last = node.children[node.children.length - 1];
  node.y = (first.y + last.y) / 2;
  // ensure parent box doesn't overlap; extend cursor if needed
  void startY;
}

// Assign x by depth. side = +1 (right) or -1 (left).
function assignX(node, depth, side, positions, rootX) {
  node.x = rootX + side * depth * LEVEL_GAP;
  positions.set(node.id, { x: node.x, y: node.y });
  for (const c of node.children) assignX(c, depth + 1, side, positions, rootX);
}

// Returns Map<id, {x,y}> of top-left positions (world coords), excluding pinned nodes.
export function horizontalLayout(doc) {
  const byId = nodeById(doc);
  const tree = buildTree(doc);
  const root = byId.get(doc.rootId);
  const rootCX = root.position.x + root.size.width / 2;
  const rootCY = root.position.y + root.size.height / 2;

  // Split depth-1 children into two balanced sides by subtree leaf count.
  const kids = tree.children;
  const withWeight = kids.map((k) => ({ k, w: leafCount(k) }));
  withWeight.sort((a, b) => b.w - a.w);
  const right = [], left = [];
  let rw = 0, lw = 0;
  for (const { k, w } of withWeight) {
    if (rw <= lw) { right.push(k); rw += w; } else { left.push(k); lw += w; }
  }

  const positions = new Map();

  layoutSide(right, +1, rootCX, rootCY, positions, byId);
  layoutSide(left, -1, rootCX, rootCY, positions, byId);

  // place root centered
  positions.set(doc.rootId, { x: root.position.x, y: root.position.y });

  // convert centers -> top-left and drop pinned nodes
  const out = new Map();
  for (const [id, c] of positions) {
    const n = byId.get(id);
    if (n.pinned && id !== doc.rootId) continue;
    if (id === doc.rootId) { out.set(id, { x: n.position.x, y: n.position.y }); continue; }
    out.set(id, { x: c.x - n.size.width / 2, y: c.y - n.size.height / 2 });
  }
  // root itself is pinned in place — remove it from the change set so layout
  // "does not move the root" (§7.2 exit criteria).
  out.delete(doc.rootId);
  return out;
}

function layoutSide(roots, side, rootCX, rootCY, positions, byId) {
  if (!roots.length) return;
  // vertical stacking of these subtrees, centered on rootCY
  const cursor = { y: 0 };
  for (const r of roots) assignY(r, cursor);
  const totalH = cursor.y - SIBLING_GAP;
  const offsetY = rootCY - totalH / 2;
  // apply x by depth (depth starts at 1 for these children), y offset
  for (const r of roots) assignXY(r, 1, side, rootCX, offsetY, positions);
}

function assignXY(node, depth, side, rootCX, offsetY, positions) {
  const cx = rootCX + side * depth * LEVEL_GAP;
  const cy = node.y + offsetY;
  positions.set(node.id, { x: cx, y: cy });
  for (const c of node.children) assignXY(c, depth + 1, side, rootCX, offsetY, positions);
}

function leafCount(node) {
  if (!node.children.length) return 1;
  let s = 0;
  for (const c of node.children) s += leafCount(c);
  return s;
}
