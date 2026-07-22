// src/interaction/context-menu.js  —  §2.6 right-click context menu.

import { getState, selectOnly } from '../store.js';
import {
  execute, toggleFlagCommand, deleteSubtreeCommand, countCascade,
  createChildCommand, createSiblingCommand,
} from '../commands.js';
import { getParent } from '../model/tree.js';
import { screenToWorld } from '../render/viewport.js';
import { beginEdit } from './editing.js';
import { SHAPES } from '../model/schema.js';

let menuEl, rootEl, hooks;

export function initContextMenu(refs, h = {}) {
  rootEl = refs.root;
  hooks = h;
  menuEl = document.createElement('div');
  menuEl.className = 'context-menu';
  menuEl.style.display = 'none';
  refs.overlay.appendChild(menuEl);

  rootEl.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerdown', (e) => {
    if (menuEl.style.display !== 'none' && !menuEl.contains(e.target)) hide();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  window.addEventListener('blur', hide);
}

function hide() { menuEl.style.display = 'none'; }

function screenPoint(e) {
  const r = rootEl.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function onContextMenu(e) {
  e.preventDefault();
  const nodeEl = e.target.closest('.node');
  const world = screenToWorld(screenPoint(e), getState().viewport);
  const items = nodeEl ? nodeMenu(nodeEl.dataset.id) : canvasMenu(world);
  render(items, e.clientX, e.clientY);
}

function nodeMenu(id) {
  const doc = getState().doc;
  const node = doc.nodes.find((n) => n.id === id);
  if (!node) return [];
  if (!getState().selection.has(id)) selectOnly(id);
  const sel = [...getState().selection];

  return [
    { label: 'Edit', accel: 'F2', run: () => beginEdit(id) },
    { label: 'Add child', accel: 'Tab', run: () => addChild(id) },
    { label: 'Add sibling', accel: 'Enter', run: () => addSibling(id) },
    { sep: true },
    { label: node.collapsed ? 'Expand' : 'Collapse', run: () => execute(toggleFlagCommand(id, 'collapsed', !node.collapsed, node.collapsed ? 'Expand' : 'Collapse')) },
    { label: node.pinned ? 'Unpin' : 'Pin', run: () => execute(toggleFlagCommand(id, 'pinned', !node.pinned, node.pinned ? 'Unpin' : 'Pin')) },
    { sep: true },
    { label: 'Shape', submenu: SHAPES.map((s) => ({ label: s, run: () => hooks.setShape?.(sel, s) })) },
    { label: 'Color…', run: () => hooks.openStylePanel?.() },
    { label: 'Insert image…', run: () => hooks.insertImagePick?.(node.position) },
    { sep: true },
    { label: 'Delete', accel: 'Del', danger: true, run: () => doDelete(sel) },
  ];
}

function canvasMenu(world) {
  return [
    { label: 'New node here', run: () => hooks.newNodeAt?.(world) },
    { label: 'Insert image here…', run: () => hooks.insertImagePick?.({ x: world.x - 80, y: world.y - 60 }) },
    { sep: true },
    { label: 'Tree layout', run: () => hooks.layout?.('horizontal') },
    { label: 'Radial layout', run: () => hooks.layout?.('radial') },
    { sep: true },
    { label: 'Zoom to fit', run: () => hooks.zoomToFit?.() },
  ];
}

function addChild(id) {
  const doc = getState().doc;
  const p = doc.nodes.find((n) => n.id === id);
  const cmd = createChildCommand(id, { x: p.position.x + p.size.width + 80, y: p.position.y });
  execute(cmd); selectOnly(cmd.newId); beginEdit(cmd.newId);
}
function addSibling(id) {
  const doc = getState().doc;
  const cmd = createSiblingCommand(doc, id, { x: 0, y: 0 });
  const ref = doc.nodes.find((n) => n.id === id);
  cmd.newId && execute(cmd);
  // place near the reference node
  hooks.placeNear?.(cmd.newId, ref);
  selectOnly(cmd.newId); beginEdit(cmd.newId);
}
function doDelete(sel) {
  const doc = getState().doc;
  const ids = sel.filter((i) => i !== doc.rootId);
  if (!ids.length) return;
  const count = countCascade(doc, ids);
  if (count > 5 && !confirm(`Delete ${count} nodes (including descendants)?`)) return;
  const parent = getParent(doc, ids[0]);
  execute(deleteSubtreeCommand(ids));
  if (parent) selectOnly(parent.id);
}

function render(items, clientX, clientY) {
  menuEl.innerHTML = '';
  buildInto(menuEl, items);
  menuEl.style.display = 'block';
  // position, keeping on screen
  const { offsetWidth: w, offsetHeight: h } = menuEl;
  const x = Math.min(clientX, window.innerWidth - w - 8);
  const y = Math.min(clientY, window.innerHeight - h - 8);
  menuEl.style.left = x + 'px';
  menuEl.style.top = y + 'px';
}

function buildInto(container, items) {
  for (const it of items) {
    if (it.sep) { const hr = document.createElement('hr'); container.appendChild(hr); continue; }
    const row = document.createElement('div');
    row.className = 'ctx-item' + (it.danger ? ' danger' : '') + (it.submenu ? ' has-sub' : '');
    row.innerHTML = `<span>${it.label}</span>` + (it.accel ? `<kbd>${it.accel}</kbd>` : it.submenu ? '<kbd>▸</kbd>' : '');
    if (it.submenu) {
      const sub = document.createElement('div');
      sub.className = 'context-menu sub';
      buildInto(sub, it.submenu);
      row.appendChild(sub);
    } else {
      row.addEventListener('click', () => { hide(); it.run(); });
    }
    container.appendChild(row);
  }
}
