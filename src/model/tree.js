// src/model/tree.js
// Traversal, descendants, reparent, invariant checks (§4.2).
// All functions are pure and operate on plain doc objects.

export function nodeById(doc) {
  const m = new Map();
  for (const n of doc.nodes) m.set(n.id, n);
  return m;
}

// Adjacency built from hierarchy edges (the authoritative parent/child links).
// Falls back to node.parentId if edges are absent, but §4.2.2 requires edges.
export function childrenIndex(doc) {
  const idx = new Map(); // parentId -> [childId]
  for (const n of doc.nodes) idx.set(n.id, []);
  for (const e of doc.edges) {
    if (e.kind !== 'hierarchy') continue;
    if (!idx.has(e.source)) idx.set(e.source, []);
    idx.get(e.source).push(e.target);
  }
  return idx;
}

export function getChildren(doc, id, idx = childrenIndex(doc)) {
  const byId = nodeById(doc);
  return (idx.get(id) || []).map((cid) => byId.get(cid)).filter(Boolean);
}

export function getParent(doc, id) {
  const n = nodeById(doc).get(id);
  if (!n || n.parentId == null) return null;
  return nodeById(doc).get(n.parentId) || null;
}

export function getAncestors(doc, id) {
  const byId = nodeById(doc);
  const out = [];
  let cur = byId.get(id);
  const seen = new Set();
  while (cur && cur.parentId != null && !seen.has(cur.parentId)) {
    seen.add(cur.parentId);
    cur = byId.get(cur.parentId);
    if (cur) out.push(cur);
  }
  return out;
}

export function getSiblings(doc, id) {
  const n = nodeById(doc).get(id);
  if (!n || n.parentId == null) return [];
  const idx = childrenIndex(doc);
  const byId = nodeById(doc);
  return (idx.get(n.parentId) || []).map((cid) => byId.get(cid)).filter(Boolean);
}

// Depth-first pre-order walk from a start node (default: root).
export function walkDepthFirst(doc, startId = doc.rootId, visit, idx = childrenIndex(doc)) {
  const byId = nodeById(doc);
  const stack = [startId];
  const seen = new Set();
  const order = [];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    const node = byId.get(id);
    if (!node) continue;
    order.push(node);
    if (visit) visit(node);
    const kids = idx.get(id) || [];
    // push in reverse so children are visited left-to-right
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return order;
}

// All descendant node ids of `id`, excluding `id` itself.
export function getDescendants(doc, id, idx = childrenIndex(doc)) {
  const out = [];
  const stack = [...(idx.get(id) || [])];
  const seen = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    for (const c of idx.get(cur) || []) stack.push(c);
  }
  return out;
}

// Subtree = the node plus all descendants (ids).
export function getSubtreeIds(doc, id, idx = childrenIndex(doc)) {
  return [id, ...getDescendants(doc, id, idx)];
}

// §4.2 invariant check. Returns string[] of problems (empty = valid tree).
export function checkTreeInvariants(doc) {
  const errors = [];
  const byId = nodeById(doc);

  // 1: exactly one root, parentId null, id === rootId
  const roots = doc.nodes.filter((n) => n.parentId == null);
  if (roots.length !== 1) errors.push(`expected exactly 1 root, found ${roots.length}`);
  if (roots.length === 1 && roots[0].id !== doc.rootId) {
    errors.push(`rootId ${doc.rootId} does not match the parentless node ${roots[0].id}`);
  }

  // hierarchy edge map: child -> parents
  const parentsOf = new Map();
  for (const e of doc.edges) {
    if (e.kind !== 'hierarchy') continue;
    if (!byId.has(e.source)) errors.push(`hierarchy edge ${e.id} source ${e.source} missing`);
    if (!byId.has(e.target)) errors.push(`hierarchy edge ${e.id} target ${e.target} missing`);
    if (!parentsOf.has(e.target)) parentsOf.set(e.target, []);
    parentsOf.get(e.target).push(e.source);
  }

  // 2 + 3: every non-root has exactly one hierarchy edge from its parentId; no dup parents
  for (const n of doc.nodes) {
    if (n.parentId == null) continue;
    const ps = parentsOf.get(n.id) || [];
    if (ps.length === 0) errors.push(`node ${n.id} has no hierarchy edge from a parent`);
    if (ps.length > 1) errors.push(`node ${n.id} has ${ps.length} parents (duplicate)`);
    if (ps.length === 1 && ps[0] !== n.parentId) {
      errors.push(`node ${n.id}.parentId=${n.parentId} but hierarchy edge is from ${ps[0]}`);
    }
  }

  // 3: no cycles / no orphans — a full tree walk must reach every node exactly once
  const idx = childrenIndex(doc);
  if (roots.length === 1) {
    const reached = new Set();
    const stack = [roots[0].id];
    let cyclic = false;
    while (stack.length) {
      const id = stack.pop();
      if (reached.has(id)) { cyclic = true; continue; }
      reached.add(id);
      for (const c of idx.get(id) || []) stack.push(c);
    }
    if (cyclic) errors.push('cycle detected in hierarchy edges');
    for (const n of doc.nodes) {
      if (!reached.has(n.id)) errors.push(`node ${n.id} is orphaned (unreachable from root)`);
    }
  }

  return errors;
}
