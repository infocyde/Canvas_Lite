// src/interaction/onboarding.js  —  §2.11 empty-state onboarding.
// Shows a dismissible card when the document is effectively empty (root only,
// default text). Dismissal is remembered in IndexedDB.

import { getState, subscribe } from '../store.js';
import { idbGet, idbSet } from '../io/idb.js';

let card, dismissed = false, hooks;

export function initOnboarding(refs, h = {}) {
  hooks = h;
  card = document.createElement('div');
  card.className = 'onboarding';
  card.innerHTML = `
    <button class="ob-close" title="Dismiss">×</button>
    <h2>Start mapping</h2>
    <p>Double-click anywhere to add a node. Press <b>Tab</b> for a child, <b>Enter</b> for a sibling, <b>L</b> to auto-lay-out.</p>
    <div class="ob-actions">
      <button data-act="add">Add a node</button>
      <button data-act="import">Import Markdown…</button>
    </div>`;
  card.style.display = 'none';
  refs.overlay.appendChild(card);

  card.querySelector('.ob-close').addEventListener('click', dismiss);
  card.querySelector('[data-act="add"]').addEventListener('click', () => { dismiss(); hooks.addNode?.(); });
  card.querySelector('[data-act="import"]').addEventListener('click', () => { dismiss(); hooks.importMd?.(); });

  idbGet('mindmap:onboarded').then((v) => { dismissed = !!v; update(getState()); });
  subscribe(update);
}

function isEmptyDoc(doc) {
  if (!doc) return false;
  if (doc.nodes.length !== 1) return false;
  const root = doc.nodes[0];
  return !root.text || root.text === 'Central Idea';
}

function update(state) {
  if (!card) return;
  card.style.display = (!dismissed && isEmptyDoc(state.doc)) ? 'block' : 'none';
}

function dismiss() {
  dismissed = true;
  card.style.display = 'none';
  idbSet('mindmap:onboarded', true);
}
