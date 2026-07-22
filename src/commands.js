// src/commands.js  —  §5.4 Command stack + command definitions.
// Undo is explicit commands, not automatic snapshots. One history entry per
// completed gesture.

import { getState, setState } from './store.js';
import { createNode, createEdge, createNodeImage, nowISO } from './model/schema.js';
import { childrenIndex, getSubtreeIds, getChildren } from './model/tree.js';

const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 200;

export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }
export function historyLabels() {
  return { undo: undoStack.at(-1)?.label, redo: redoStack.at(-1)?.label };
}

function touch(doc) {
  return { ...doc, updatedAt: nowISO() };
}

export function execute(command) {
  const next = touch(command.do(getState().doc));
  undoStack.push(command);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
  setState({ doc: next, dirty: true });
  return next;
}

export function undo() {
  const c = undoStack.pop();
  if (!c) return;
  setState({ doc: touch(c.undo(getState().doc)), dirty: true });
  redoStack.push(c);
}

export function redo() {
  const c = redoStack.pop();
  if (!c) return;
  setState({ doc: touch(c.do(getState().doc)), dirty: true });
  undoStack.push(c);
}

export function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
}

// ---- helpers for immutable node/edge collection updates ----

function replaceNode(nodes, id, patch) {
  return nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
}

// ---- Commands ------------------------------------------------------------

// Move one or more nodes by absolute new positions. moves: Map<id, {from, to}>
export function moveNodesCommand(moves, label = 'Move') {
  const entries = [...moves.entries()];
  return {
    label,
    do(doc) {
      const to = new Map(entries.map(([id, m]) => [id, m.to]));
      return {
        ...doc,
        nodes: doc.nodes.map((n) => (to.has(n.id) ? { ...n, position: { ...to.get(n.id) } } : n)),
      };
    },
    undo(doc) {
      const from = new Map(entries.map(([id, m]) => [id, m.from]));
      return {
        ...doc,
        nodes: doc.nodes.map((n) => (from.has(n.id) ? { ...n, position: { ...from.get(n.id) } } : n)),
      };
    },
  };
}

// Set text (and optionally size) on a node — true inverse.
export function setTextCommand(id, prevText, nextText, prevSize, nextSize) {
  return {
    label: 'Edit text',
    do(doc) {
      const patch = { text: nextText };
      if (nextSize) patch.size = { ...nextSize };
      return { ...doc, nodes: replaceNode(doc.nodes, id, patch) };
    },
    undo(doc) {
      const patch = { text: prevText };
      if (prevSize) patch.size = { ...prevSize };
      return { ...doc, nodes: replaceNode(doc.nodes, id, patch) };
    },
  };
}

// Set arbitrary style patch on nodes — captures previous values for inverse.
export function setStyleCommand(ids, stylePatch, label = 'Style') {
  let prev = null; // captured on first do()
  return {
    label,
    do(doc) {
      if (!prev) {
        prev = new Map();
        for (const id of ids) {
          const n = doc.nodes.find((x) => x.id === id);
          if (n) prev.set(id, { ...n.style });
        }
      }
      const set = new Set(ids);
      return { ...doc, nodes: doc.nodes.map((n) => set.has(n.id) ? { ...n, style: { ...n.style, ...stylePatch } } : n) };
    },
    undo(doc) {
      return { ...doc, nodes: doc.nodes.map((n) => prev.has(n.id) ? { ...n, style: { ...prev.get(n.id) } } : n) };
    },
  };
}

// Toggle a boolean flag (collapsed / pinned) on a node — true inverse.
export function toggleFlagCommand(id, flag, value, label) {
  return {
    label: label || (value ? `Set ${flag}` : `Clear ${flag}`),
    do(doc) { return { ...doc, nodes: replaceNode(doc.nodes, id, { [flag]: value }) }; },
    undo(doc) { return { ...doc, nodes: replaceNode(doc.nodes, id, { [flag]: !value }) }; },
  };
}

// Create a child node under parentId at a given position. Returns command;
// the new node id is exposed via command.newId after do() runs (or precomputed).
export function createChildCommand(parentId, position, text = '') {
  const node = createNode({ parentId, position, text });
  const edge = createEdge({ source: parentId, target: node.id, kind: 'hierarchy' });
  const cmd = {
    label: 'Create child',
    newId: node.id,
    do(doc) {
      return { ...doc, nodes: [...doc.nodes, node], edges: [...doc.edges, edge] };
    },
    undo(doc) {
      return {
        ...doc,
        nodes: doc.nodes.filter((n) => n.id !== node.id),
        edges: doc.edges.filter((e) => e.id !== edge.id),
      };
    },
  };
  return cmd;
}

// Create a sibling of refId (same parent). If refId is the root, falls back to
// creating a child of root (root has no siblings).
export function createSiblingCommand(doc, refId, position, text = '') {
  const ref = doc.nodes.find((n) => n.id === refId);
  const parentId = ref && ref.parentId != null ? ref.parentId : doc.rootId;
  return createChildCommand(parentId, position, text);
}

// Create a detached node under root (used for double-click empty canvas).
export function createDetachedCommand(doc, position, text = '') {
  return createChildCommand(doc.rootId, position, text);
}

// Insert an image node under parentId at a position, sized to the image (§2.8).
// image: { src, fit, natural:{width,height} }. size: {width,height} for the box.
export function insertImageNodeCommand(parentId, position, image, size, text = '') {
  const node = createNode({ parentId, position, text, size, image });
  const edge = createEdge({ source: parentId, target: node.id, kind: 'hierarchy' });
  return {
    label: 'Insert image',
    newId: node.id,
    do(doc) { return { ...doc, nodes: [...doc.nodes, node], edges: [...doc.edges, edge] }; },
    undo(doc) {
      return {
        ...doc,
        nodes: doc.nodes.filter((n) => n.id !== node.id),
        edges: doc.edges.filter((e) => e.id !== edge.id),
      };
    },
  };
}

// Set (or clear) the image on an existing node — captures prior value for inverse.
export function setImageCommand(id, image) {
  let prev = null; let captured = false;
  return {
    label: image ? 'Set image' : 'Remove image',
    do(doc) {
      if (!captured) { prev = doc.nodes.find((n) => n.id === id)?.image; captured = true; }
      return { ...doc, nodes: doc.nodes.map((n) => n.id === id ? withImage(n, image) : n) };
    },
    undo(doc) {
      return { ...doc, nodes: doc.nodes.map((n) => n.id === id ? withImage(n, prev) : n) };
    },
  };
}
function withImage(n, image) {
  const copy = { ...n };
  if (image) copy.image = createNodeImage(image); else delete copy.image;
  return copy;
}

// Create a link edge between two nodes.
export function createLinkCommand(source, target, label) {
  const edge = createEdge({ source, target, kind: 'link', label });
  return {
    label: 'Link',
    do(doc) { return { ...doc, edges: [...doc.edges, edge] }; },
    undo(doc) { return { ...doc, edges: doc.edges.filter((e) => e.id !== edge.id) }; },
  };
}

// §5.4 Delete subtree(s). Removes nodes + all incident edges (hierarchy AND link).
// Undo reinserts at ORIGINAL array indices so re-export stays byte-stable.
export function deleteSubtreeCommand(rootIds) {
  let removedNodes = null;   // [{ index, node }]
  let removedEdges = null;   // [{ index, edge }]
  return {
    label: 'Delete',
    do(doc) {
      const idx = childrenIndex(doc);
      const kill = new Set();
      for (const rid of rootIds) for (const id of getSubtreeIds(doc, rid, idx)) kill.add(id);
      // never delete the root
      kill.delete(doc.rootId);

      if (!removedNodes) {
        removedNodes = [];
        doc.nodes.forEach((n, i) => { if (kill.has(n.id)) removedNodes.push({ index: i, node: n }); });
        removedEdges = [];
        doc.edges.forEach((e, i) => {
          if (kill.has(e.source) || kill.has(e.target)) removedEdges.push({ index: i, edge: e });
        });
      }
      return {
        ...doc,
        nodes: doc.nodes.filter((n) => !kill.has(n.id)),
        edges: doc.edges.filter((e) => !kill.has(e.source) && !kill.has(e.target)),
      };
    },
    undo(doc) {
      const nodes = doc.nodes.slice();
      for (const { index, node } of removedNodes) nodes.splice(index, 0, node);
      const edges = doc.edges.slice();
      for (const { index, edge } of removedEdges) edges.splice(index, 0, edge);
      return { ...doc, nodes, edges };
    },
  };
}

// Count nodes that a delete of rootIds would remove (for the confirm prompt).
export function countCascade(doc, rootIds) {
  const idx = childrenIndex(doc);
  const kill = new Set();
  for (const rid of rootIds) for (const id of getSubtreeIds(doc, rid, idx)) kill.add(id);
  kill.delete(doc.rootId);
  return kill.size;
}

// Apply a batch of positions in one undoable step (used by auto-layout).
// positions: Map<id, {x,y}>. Captures prior positions of affected nodes.
export function applyLayoutCommand(positions, label = 'Auto-layout') {
  const entries = [...positions.entries()];
  let prev = null;
  return {
    label,
    do(doc) {
      if (!prev) {
        prev = new Map();
        for (const [id] of entries) {
          const n = doc.nodes.find((x) => x.id === id);
          if (n) prev.set(id, { ...n.position });
        }
      }
      const to = new Map(entries);
      return { ...doc, nodes: doc.nodes.map((n) => to.has(n.id) ? { ...n, position: { ...to.get(n.id) } } : n) };
    },
    undo(doc) {
      return { ...doc, nodes: doc.nodes.map((n) => prev.has(n.id) ? { ...n, position: { ...prev.get(n.id) } } : n) };
    },
  };
}
