// src/model/migrate.js
// §4.4 Versioning and migration. Ordered array of migration functions.
// migrate(doc) applies each step whose index is >= doc.version, in sequence.
// A document newer than CURRENT_VERSION is rejected outright (also enforced in validate.js).

import { CURRENT_VERSION } from './schema.js';

// migrations[i] transforms a doc at version (i+1) into version (i+2).
// The engine sets `version` after each step, so a migration only needs to change
// the shape (§4.4). Every migration ships with a prior-version fixture + a test.
const migrations = [
  // index 0: v1 -> v2. Adds optional per-node `image` (absent = text node).
  // This is structurally an identity transform: v1 nodes simply have no image,
  // which is exactly how a v2 text node is represented, so nothing to rewrite.
  (doc) => ({ ...doc, nodes: doc.nodes.map((n) => ({ ...n })) }),
];

export function migrate(doc) {
  if (!Number.isInteger(doc.version)) {
    return { ok: false, errors: ['version is not an integer'] };
  }
  if (doc.version > CURRENT_VERSION) {
    return { ok: false, errors: [`version ${doc.version} is newer than supported ${CURRENT_VERSION}`] };
  }
  let cur = doc;
  // Apply each migration from the doc's current version up to CURRENT_VERSION.
  for (let v = cur.version; v < CURRENT_VERSION; v++) {
    const step = migrations[v - 1];
    if (!step) return { ok: false, errors: [`no migration from version ${v}`] };
    cur = step(cur);
    cur.version = v + 1;
  }
  return { ok: true, doc: cur };
}
