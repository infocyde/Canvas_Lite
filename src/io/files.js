// src/io/files.js  —  §8.2 Two-tier save/open.
// Tier 1: File System Access API (Chromium) with persisted handle for in-place re-save.
// Tier 2: Blob download + <input type=file> fallback (Firefox/Safari).

import { idbGet, idbSet } from './idb.js';
import { toJSON } from './export-json.js';

export const HAS_FSA = typeof window !== 'undefined' && 'showSaveFilePicker' in window;
const HANDLE_KEY = 'mindmap:fileHandle';

const OPTS = {
  types: [{ description: 'Mind Map', accept: { 'application/json': ['.mindmap.json', '.json'] } }],
  suggestedName: 'map.mindmap.json',
};

async function verifyPermission(handle, write) {
  const opts = { mode: write ? 'readwrite' : 'read' };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  if ((await handle.requestPermission(opts)) === 'granted') return true;
  return false;
}

// Save. If a handle is retained and reSave is true, writes in place with no dialog.
export async function saveDocument(doc, { reSave = false } = {}) {
  const json = toJSON(doc);
  if (HAS_FSA) {
    let handle = reSave ? await getSavedHandle() : null;
    if (handle && !(await verifyPermission(handle, true))) handle = null;
    if (!handle) {
      handle = await window.showSaveFilePicker({ ...OPTS, suggestedName: safeName(doc) });
      await idbSet(HANDLE_KEY, handle);
    }
    const writable = await handle.createWritable();
    await writable.write(json);
    await writable.close();
    return { method: 'fsa', name: handle.name };
  }
  // Tier 2 — download
  downloadBlob(new Blob([json], { type: 'application/json' }), safeName(doc));
  return { method: 'download', name: safeName(doc) };
}

export async function getSavedHandle() {
  try { return (await idbGet(HANDLE_KEY)) || null; } catch { return null; }
}
export async function hasSavedHandle() {
  return !!(await getSavedHandle());
}

// Open a file, returns raw text. Caller validates + migrates.
export async function openDocumentText() {
  if (HAS_FSA) {
    const [handle] = await window.showOpenFilePicker(OPTS);
    await idbSet(HANDLE_KEY, handle);
    const file = await handle.getFile();
    return file.text();
  }
  return pickFileText('.json,.mindmap.json,.md,.markdown,.txt');
}

// Generic file picker returning text (used for import).
export function pickFileText(accept = '') {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return reject(new Error('no file'));
      file.text().then((t) => resolve({ name: file.name, text: t }), reject);
    };
    input.click();
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeName(doc) {
  const base = (doc.title || 'map').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'map';
  return base + '.mindmap.json';
}
