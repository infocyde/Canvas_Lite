// src/interaction/keyboard.js  —  §6.2 keymap.
// Tab/Enter node creation, arrow navigation, delete, undo/redo, file ops, layout.

import { getState, selectOnly } from '../store.js';
import {
  execute, undo, redo, createChildCommand, createSiblingCommand,
  deleteSubtreeCommand, countCascade,
} from '../commands.js';
import { getChildren, getParent, getSiblings, nodeById } from '../model/tree.js';
import { beginEdit, isEditing } from './editing.js';
import { setSpaceHeld } from './pointer.js';

let hooks = {};

export function initKeyboard(h = {}) {
  hooks = h;
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
}

function firstSelected() {
  const sel = [...getState().selection];
  return sel.length ? sel[0] : null;
}

function childPosition(doc, parentId) {
  const parent = doc.nodes.find((n) => n.id === parentId);
  const kids = getChildren(doc, parentId);
  const baseX = parent.position.x + parent.size.width + 80;
  const baseY = parent.position.y + kids.length * 60;
  return { x: baseX, y: baseY };
}

function onKeyUp(e) {
  if (e.code === 'Space') setSpaceHeld(false);
}

function onKeyDown(e) {
  if (e.code === 'Space' && !isEditing() && !isTextTarget(e)) setSpaceHeld(true);
  if (isEditing()) return; // editing overlay handles its own keys
  if (isTextTarget(e)) return;

  const mod = e.metaKey || e.ctrlKey;
  const doc = getState().doc;
  if (!doc) return;
  const selId = firstSelected();

  // ---- file / global (mod combos) ----
  if (mod) {
    switch (e.key.toLowerCase()) {
      case 'z':
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      case 'y':
        e.preventDefault(); redo(); return;
      case 'a':
        e.preventDefault();
        hooks.selectAll?.(); return;
      case 's':
        e.preventDefault(); hooks.save?.(); return;
      case 'o':
        e.preventDefault(); hooks.open?.(); return;
      case 'f':
        e.preventDefault(); hooks.search?.(); return;
      case '0':
        e.preventDefault(); hooks.resetZoom?.(); return;
      case '1':
        e.preventDefault(); hooks.zoomToFit?.(); return;
    }
    return;
  }

  switch (e.key) {
    case 'Tab': {
      e.preventDefault();
      if (!selId) return;
      const pos = childPosition(doc, selId);
      const cmd = createChildCommand(selId, pos);
      execute(cmd);
      selectOnly(cmd.newId);
      beginEdit(cmd.newId);
      return;
    }
    case 'Enter': {
      e.preventDefault();
      if (!selId) return;
      const ref = doc.nodes.find((n) => n.id === selId);
      const parentId = ref.parentId != null ? ref.parentId : doc.rootId;
      const pos = childPosition(doc, parentId);
      const cmd = createSiblingCommand(doc, selId, pos);
      execute(cmd);
      selectOnly(cmd.newId);
      beginEdit(cmd.newId);
      return;
    }
    case 'F2':
      // Space is reserved for pan-hold (§6.1); F2 enters edit on the selected node.
      if (selId) { e.preventDefault(); beginEdit(selId); }
      return;
    case 'Delete':
    case 'Backspace': {
      e.preventDefault();
      const sel = [...getState().selection].filter((id) => id !== doc.rootId);
      if (!sel.length) return;
      const count = countCascade(doc, sel);
      if (count > 5 && !confirm(`Delete ${count} nodes (including descendants)?`)) return;
      // select parent of the first deleted node afterwards
      const parent = getParent(doc, sel[0]);
      execute(deleteSubtreeCommand(sel));
      if (parent) selectOnly(parent.id);
      return;
    }
    case 'ArrowLeft': e.preventDefault(); navigate('left', selId); return;
    case 'ArrowRight': e.preventDefault(); navigate('right', selId); return;
    case 'ArrowUp': e.preventDefault(); navigate('up', selId); return;
    case 'ArrowDown': e.preventDefault(); navigate('down', selId); return;
    case 'l':
    case 'L':
      hooks.layout?.(); return;
    case 'v':
    case 'V':
      hooks.setTool?.('select'); return;
    case 'h':
    case 'H':
      hooks.setTool?.('hand'); return;
    case 'Escape':
      hooks.escape?.(); return;
  }
}

function navigate(dir, selId) {
  const doc = getState().doc;
  if (!doc) return;
  if (!selId) { selectOnly(doc.rootId); return; }
  if (dir === 'right') {
    const kids = getChildren(doc, selId);
    if (kids.length) selectOnly(kids[0].id);
  } else if (dir === 'left') {
    const parent = getParent(doc, selId);
    if (parent) selectOnly(parent.id);
  } else if (dir === 'up' || dir === 'down') {
    const sibs = getSiblings(doc, selId);
    if (!sibs.length) return;
    const i = sibs.findIndex((n) => n.id === selId);
    const j = dir === 'up' ? i - 1 : i + 1;
    if (j >= 0 && j < sibs.length) selectOnly(sibs[j].id);
  }
}

function isTextTarget(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}
