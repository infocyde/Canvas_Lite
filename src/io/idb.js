// src/io/idb.js  —  hand-rolled IndexedDB wrapper. One DB, one object store.
// promise-wrapped get / set / del / keys. (§8.1)

const DB_NAME = 'mindmap';
const STORE = 'kv';
const VERSION = 1;

let dbp = null;

function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        let result;
        const r = fn(store);
        if (r) r.onsuccess = () => { result = r.result; };
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export function idbGet(key) {
  return tx('readonly', (s) => s.get(key));
}
export function idbSet(key, value) {
  return tx('readwrite', (s) => s.put(value, key));
}
export function idbDel(key) {
  return tx('readwrite', (s) => s.delete(key));
}
export function idbKeys() {
  return tx('readonly', (s) => s.getAllKeys());
}
