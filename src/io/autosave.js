// src/io/autosave.js  —  §8.1 Autosave. Debounced 800ms after any doc mutation.
// Writes to mindmap:autosave:<docId> + mindmap:lastOpened pointer. Ring buffer of 5.

import { idbGet, idbSet, idbKeys, idbDel } from './idb.js';
import { canonicalize } from './export-json.js';

const DEBOUNCE = 800;
const RING = 5;
let timer = null;
let pending = null;

const AUTOSAVE_PREFIX = 'mindmap:autosave:';
const RING_PREFIX = 'mindmap:ring:';
const LAST_OPENED = 'mindmap:lastOpened';

export function scheduleAutosave(doc) {
  pending = doc;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushAutosave, DEBOUNCE);
}

export async function flushAutosave() {
  if (timer) { clearTimeout(timer); timer = null; }
  const doc = pending;
  if (!doc) return;
  pending = null;
  const snapshot = canonicalize(doc);
  const t0 = performance.now();
  await idbSet(AUTOSAVE_PREFIX + doc.id, snapshot);
  await idbSet(LAST_OPENED, doc.id);
  // ring buffer (timestamped by monotonic counter stored alongside)
  await pushRing(doc.id, snapshot);
  const dt = performance.now() - t0;
  if (dt > 50) console.warn(`[autosave] write took ${dt.toFixed(1)}ms`);
}

async function pushRing(docId, snapshot) {
  const keys = (await idbKeys()).filter((k) => typeof k === 'string' && k.startsWith(RING_PREFIX + docId + ':'));
  const seq = keys
    .map((k) => parseInt(k.split(':').pop(), 10))
    .filter(Number.isFinite);
  const next = (seq.length ? Math.max(...seq) : 0) + 1;
  await idbSet(`${RING_PREFIX}${docId}:${next}`, { seq: next, snapshot });
  // prune oldest beyond RING
  const sorted = seq.sort((a, b) => a - b);
  const excess = sorted.length + 1 - RING;
  for (let i = 0; i < excess; i++) {
    await idbDel(`${RING_PREFIX}${docId}:${sorted[i]}`);
  }
}

export async function getLastOpenedId() {
  return idbGet(LAST_OPENED);
}

export async function getAutosave(docId) {
  return idbGet(AUTOSAVE_PREFIX + docId);
}

export async function preserveRecovery(blob) {
  // stamped by an incrementing key (Date.now avoided per environment rules elsewhere,
  // but here we are in the browser at runtime so it's fine).
  const key = `mindmap:recovery:${Date.now()}`;
  await idbSet(key, blob);
  return key;
}

export async function listRing(docId) {
  const keys = (await idbKeys()).filter((k) => typeof k === 'string' && k.startsWith(RING_PREFIX + docId + ':'));
  const out = [];
  for (const k of keys) {
    const v = await idbGet(k);
    if (v) out.push({ key: k, seq: v.seq, snapshot: v.snapshot });
  }
  return out.sort((a, b) => b.seq - a.seq);
}
