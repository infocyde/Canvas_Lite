// src/interaction/style-panel.js  —  §2.5 node color palette + style panel.

import { getState, subscribe } from '../store.js';
import { execute, setStyleCommand } from '../commands.js';
import { SHAPES } from '../model/schema.js';

const SWATCHES = [
  '#ffffff', '#f8d7da', '#fde2b3', '#fff3bf', '#d3f9d8',
  '#c5f6fa', '#d0ebff', '#e5dbff', '#ffe3e3', '#1e232c',
];

let panel, toggleBtn;

export function initStylePanel(refs) {
  panel = document.createElement('div');
  panel.className = 'style-panel';
  panel.style.display = 'none';
  refs.overlay.appendChild(panel);
  build();

  document.addEventListener('pointerdown', (e) => {
    if (panel.style.display !== 'none' && !panel.contains(e.target) && e.target !== toggleBtn) hide();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

  // reflect current selection's shape when open
  subscribe(() => { if (panel.style.display !== 'none') syncShape(); });
}

export function setToggleButton(btn) {
  toggleBtn = btn;
  btn?.addEventListener('click', () => (panel.style.display === 'none' ? open() : hide()));
}

export function openStylePanel() { open(); }

function selection() { return [...getState().selection]; }

function apply(patch) {
  const sel = selection();
  if (sel.length) execute(setStyleCommand(sel, patch, 'Style'));
}

// exposed for the context menu Shape submenu
export function setShape(ids, shape) {
  if (ids && ids.length) execute(setStyleCommand(ids, { shape }, 'Shape'));
}

function swatchRow(label, key) {
  const wrap = document.createElement('div');
  wrap.className = 'sp-row';
  wrap.innerHTML = `<div class="sp-label">${label}</div>`;
  const grid = document.createElement('div');
  grid.className = 'sp-swatches';
  for (const c of SWATCHES) {
    const b = document.createElement('button');
    b.className = 'sp-swatch';
    b.style.background = c;
    b.title = c;
    b.addEventListener('click', () => apply({ [key]: c }));
    grid.appendChild(b);
  }
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.className = 'sp-color';
  custom.addEventListener('input', () => apply({ [key]: custom.value }));
  grid.appendChild(custom);
  const clear = document.createElement('button');
  clear.className = 'sp-clear';
  clear.textContent = '×';
  clear.title = 'Clear';
  clear.addEventListener('click', () => apply({ [key]: undefined }));
  grid.appendChild(clear);
  wrap.appendChild(grid);
  return wrap;
}

let shapeSelect, fontStepLabel;

function build() {
  panel.appendChild(swatchRow('Fill', 'fill'));
  panel.appendChild(swatchRow('Stroke', 'stroke'));
  panel.appendChild(swatchRow('Text', 'textColor'));

  const shapeRow = document.createElement('div');
  shapeRow.className = 'sp-row';
  shapeRow.innerHTML = '<div class="sp-label">Shape</div>';
  shapeSelect = document.createElement('select');
  shapeSelect.className = 'sp-select';
  for (const s of SHAPES) { const o = document.createElement('option'); o.value = o.textContent = s; shapeSelect.appendChild(o); }
  shapeSelect.addEventListener('change', () => setShape(selection(), shapeSelect.value));
  shapeRow.appendChild(shapeSelect);
  panel.appendChild(shapeRow);

  const fontRow = document.createElement('div');
  fontRow.className = 'sp-row';
  fontRow.innerHTML = '<div class="sp-label">Font</div>';
  const minus = mkBtn('−', () => bumpFont(-1));
  const plus = mkBtn('+', () => bumpFont(1));
  fontStepLabel = document.createElement('span');
  fontStepLabel.className = 'sp-font';
  fontRow.append(minus, fontStepLabel, plus);
  panel.appendChild(fontRow);
}

function mkBtn(t, fn) { const b = document.createElement('button'); b.className = 'sp-btn'; b.textContent = t; b.addEventListener('click', fn); return b; }

function bumpFont(dir) {
  const sel = selection();
  const doc = getState().doc;
  const first = doc.nodes.find((n) => n.id === sel[0]);
  const base = first?.style?.fontSize || 14;
  const next = Math.max(9, Math.min(40, base + dir * 2));
  apply({ fontSize: next });
  fontStepLabel.textContent = next + 'px';
}

function syncShape() {
  const sel = selection();
  const doc = getState().doc;
  const first = doc.nodes.find((n) => n.id === sel[0]);
  if (first) {
    shapeSelect.value = first.style.shape || 'rounded';
    fontStepLabel.textContent = (first.style.fontSize || 14) + 'px';
  }
}

function open() {
  if (!selection().length) return;
  panel.style.display = 'block';
  syncShape();
}
function hide() { panel.style.display = 'none'; }
