// src/io/export-json.js  —  §9.1 Lossless JSON with STABLE KEY ORDER.
// An explicit field-ordered writer, not raw object iteration, so round-trip
// output is deterministic (§9.3 round-trip guarantee).

// Order objects by an explicit key list; unknown keys are appended in sorted
// order so that meta / forward-compat keys still round-trip deterministically.
function ordered(obj, keys) {
  const out = {};
  const remaining = new Set(Object.keys(obj));
  for (const k of keys) {
    if (k in obj) { out[k] = obj[k]; remaining.delete(k); }
  }
  // append any unknown keys, sorted, preserving their values verbatim
  for (const k of [...remaining].sort()) out[k] = obj[k];
  return out;
}

const DOC_KEYS = ['schema', 'version', 'id', 'title', 'createdAt', 'updatedAt', 'viewport', 'rootId', 'nodes', 'edges', 'meta'];
const NODE_KEYS = ['id', 'parentId', 'position', 'size', 'text', 'collapsed', 'pinned', 'style', 'image'];
const STYLE_KEYS = ['fill', 'stroke', 'textColor', 'shape', 'fontSize'];
const IMAGE_KEYS = ['src', 'fit', 'natural'];
const EDGE_KEYS = ['id', 'source', 'target', 'kind', 'label'];
const VP_KEYS = ['x', 'y', 'zoom'];
const XY_KEYS = ['x', 'y'];
const SIZE_KEYS = ['width', 'height'];

export function canonicalize(doc) {
  const d = ordered(doc, DOC_KEYS);
  d.viewport = ordered(doc.viewport, VP_KEYS);
  d.nodes = doc.nodes.map((n) => {
    const nn = ordered(n, NODE_KEYS);
    nn.position = ordered(n.position, XY_KEYS);
    nn.size = ordered(n.size, SIZE_KEYS);
    nn.style = ordered(n.style || {}, STYLE_KEYS);
    if (n.image) {
      nn.image = ordered(n.image, IMAGE_KEYS);
      nn.image.natural = ordered(n.image.natural || {}, SIZE_KEYS);
    }
    return nn;
  });
  d.edges = doc.edges.map((e) => ordered(e, EDGE_KEYS));
  // meta preserved verbatim but key-sorted for determinism
  d.meta = ordered(doc.meta || {}, []);
  return d;
}

export function toJSON(doc) {
  return JSON.stringify(canonicalize(doc), null, 2);
}
