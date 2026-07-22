// src/store.js  —  §5.1 Store. The entire state layer.

import { checkTreeInvariants } from './model/tree.js';

// DEV flag: turns silent schema drift into loud failures (§4.3, §13).
export const DEV = true;

const listeners = new Set();

let state = {
  doc: null,              // MindMapDocument — the undoable core
  selection: new Set(),   // node ids
  editingId: null,
  viewport: { x: 0, y: 0, zoom: 1 },   // NOT undoable
  interaction: null,      // transient: { type: 'drag'|'pan'|'marquee', ... }
  dirty: false,
};

export function getState() { return state; }

// DEV-mode guard: doc must be replaced, never mutated in place, and must remain
// a valid tree after every mutation.
function devCheck(prev, next) {
  if (!DEV) return;
  if (next.doc && next.doc === prev.doc && next !== prev) {
    // doc reference unchanged across a setState that touched it is fine;
    // the real hazard is in-place mutation, checked via freezing below.
  }
  if (next.doc && next.doc !== prev.doc) {
    const errs = checkTreeInvariants(next.doc);
    if (errs.length) {
      console.error('[DEV] invariant violation after mutation:', errs);
    }
    Object.freeze(next.doc);
    Object.freeze(next.doc.nodes);
    Object.freeze(next.doc.edges);
  }
}

export function setState(patch) {
  const prev = state;
  const next = { ...state, ...patch };
  devCheck(prev, next);
  state = next;
  for (const fn of listeners) fn(state);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Convenience selection helpers (selection is a Set, never mutated in place).
export function setSelection(ids) {
  setState({ selection: new Set(ids) });
}
export function selectOnly(id) {
  setState({ selection: new Set(id == null ? [] : [id]) });
}
export function toggleSelection(id) {
  const s = new Set(state.selection);
  if (s.has(id)) s.delete(id); else s.add(id);
  setState({ selection: s });
}
export function clearSelection() {
  setState({ selection: new Set() });
}
