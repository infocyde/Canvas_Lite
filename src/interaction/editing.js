// src/interaction/editing.js  —  §6.3 inline text editing overlay.
// Auto-growing <textarea> positioned over the node's screen rect, repositioned
// on viewport change. Commits one history entry per edit session.

import { getState, setState, subscribe } from '../store.js';
import { worldToScreen } from '../render/viewport.js';
import { execute, setTextCommand } from '../commands.js';
import { measureText } from '../render/measure.js';

let overlay = null;
let editingId = null;
let prevText = '';
let prevSize = null;

export function initEditing(overlayEl) {
  overlay = overlayEl;
  overlay.addEventListener('keydown', onKeyDown);
  overlay.addEventListener('input', onInput);
  overlay.addEventListener('blur', () => commit(true));
  // keep the overlay glued to the node as the viewport changes
  subscribe(reposition);
}

export function isEditing() { return editingId != null; }

export function beginEdit(id) {
  const doc = getState().doc;
  const node = doc.nodes.find((n) => n.id === id);
  if (!node) return;
  editingId = id;
  prevText = node.text;
  prevSize = { ...node.size };
  setState({ editingId: id });
  overlay.value = node.text;
  overlay.style.display = 'block';
  position(node);
  overlay.focus();
  overlay.select();
}

function currentNode() {
  const doc = getState().doc;
  return doc && editingId ? doc.nodes.find((n) => n.id === editingId) : null;
}

function position(node) {
  const vp = getState().viewport;
  const s = worldToScreen(node.position, vp);
  overlay.style.left = s.x + 'px';
  overlay.style.top = s.y + 'px';
  overlay.style.width = node.size.width * vp.zoom + 'px';
  overlay.style.transformOrigin = 'top left';
  overlay.style.transform = `scale(${vp.zoom})`;
  overlay.style.height = 'auto';
  overlay.style.height = overlay.scrollHeight + 'px';
}

function reposition() {
  if (editingId == null) return;
  const node = currentNode();
  if (node) position(node);
}

function onInput() {
  overlay.style.height = 'auto';
  overlay.style.height = overlay.scrollHeight + 'px';
}

function onKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    commit(true);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cancel();
  }
  // Shift+Enter falls through -> newline in textarea
  e.stopPropagation(); // don't leak to the global keymap while editing
}

function commit(applyMeasure) {
  if (editingId == null) return;
  const id = editingId;
  const nextText = overlay.value;
  editingId = null;
  overlay.style.display = 'none';
  setState({ editingId: null });

  if (nextText === prevText) return; // no-op, no history entry

  let nextSize = prevSize;
  if (applyMeasure) {
    const node = getState().doc.nodes.find((n) => n.id === id);
    const fs = node?.style?.fontSize;
    // image nodes keep their aspect-ratio box; only re-measure text nodes.
    nextSize = node?.image ? prevSize : measureText(nextText, fs, node?.style?.shape);
  }
  execute(setTextCommand(id, prevText, nextText, prevSize, nextSize));
}

function cancel() {
  if (editingId == null) return;
  editingId = null;
  overlay.style.display = 'none';
  overlay.value = '';
  setState({ editingId: null });
}
