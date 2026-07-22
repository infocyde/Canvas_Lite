// src/interaction/search.js  —  §2.3 node search with jump-to.

import { getState, selectOnly, subscribe } from '../store.js';

// Pure, testable: ranked matches for a query. Exact-word > prefix > substring.
export function searchNodes(doc, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out = [];
  for (const n of doc.nodes) {
    const t = (n.text || '').toLowerCase();
    const idx = t.indexOf(q);
    if (idx === -1) continue;
    let rank = 3; // substring
    if (t === q) rank = 0;
    else if (new RegExp(`\\b${escapeRe(q)}\\b`).test(t)) rank = 1;
    else if (t.startsWith(q)) rank = 2;
    out.push({ id: n.id, text: n.text, rank, idx });
  }
  out.sort((a, b) => a.rank - b.rank || a.idx - b.idx || a.text.length - b.text.length);
  return out;
}
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

let box, input, list, hooks;
let results = [];
let active = 0;

export function initSearch(refs, h = {}) {
  hooks = h;
  box = document.createElement('div');
  box.className = 'search-box';
  box.style.display = 'none';
  box.innerHTML = '<input class="search-input" type="text" placeholder="Search nodes…" /><div class="search-results"></div>';
  refs.overlay.appendChild(box);
  input = box.querySelector('.search-input');
  list = box.querySelector('.search-results');

  input.addEventListener('input', run);
  input.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', (e) => {
    if (box.style.display !== 'none' && !box.contains(e.target)) close();
  });
}

export function openSearch() {
  box.style.display = 'block';
  input.value = '';
  results = []; active = 0;
  list.innerHTML = '';
  input.focus();
}

function close() {
  box.style.display = 'none';
  hooks.focusCanvas?.();
}

function run() {
  results = searchNodes(getState().doc, input.value).slice(0, 50);
  active = 0;
  renderList();
}

function renderList() {
  list.innerHTML = '';
  results.forEach((r, i) => {
    const el = document.createElement('div');
    el.className = 'search-item' + (i === active ? ' active' : '');
    el.textContent = r.text || '(empty)';
    el.addEventListener('click', () => jump(i));
    list.appendChild(el);
  });
}

function onKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); close(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); renderList(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); renderList(); }
  else if (e.key === 'Enter') { e.preventDefault(); if (results.length) jump(active); }
}

function jump(i) {
  const r = results[i];
  if (!r) return;
  selectOnly(r.id);
  hooks.centerOn?.(r.id);
  close();
}
