// src/model/validate.js
// §4.3 Runtime validation. The only guard between a malformed document and a
// broken renderer. NEVER throws — returns { ok:true, doc } or { ok:false, errors }.
// Runs on every load path: file import, markdown import, and autosave restore.

import { SCHEMA_ID, CURRENT_VERSION, SHAPES as SHAPE_LIST, IMAGE_FITS } from './schema.js';
import { checkTreeInvariants } from './tree.js';

const isStr = (v) => typeof v === 'string';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isBool = (v) => typeof v === 'boolean';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const SHAPES = new Set(SHAPE_LIST);
const FITS = new Set(IMAGE_FITS);
const EDGE_KINDS = new Set(['hierarchy', 'link']);

// §2.8 optional per-node image. Absent is valid; when present it must be a
// self-contained data: URL (no remote fetch — preserves the local-first guarantee).
function checkImage(img, path, errors) {
  if (img === undefined) return;
  if (!isObj(img)) { errors.push(`${path} must be an object or undefined`); return; }
  if (!isStr(img.src) || !/^data:image\//.test(img.src)) {
    errors.push(`${path}.src must be a data:image/ URL`);
  }
  if (!FITS.has(img.fit)) errors.push(`${path}.fit must be one of ${[...FITS].join(', ')}`);
  if (!isObj(img.natural)) errors.push(`${path}.natural must be an object`);
  else {
    if (!isNum(img.natural.width)) errors.push(`${path}.natural.width must be a number`);
    if (!isNum(img.natural.height)) errors.push(`${path}.natural.height must be a number`);
  }
}

function checkXY(v, path, errors) {
  if (!isObj(v)) { errors.push(`${path} must be an object`); return; }
  if (!isNum(v.x)) errors.push(`${path}.x must be a finite number`);
  if (!isNum(v.y)) errors.push(`${path}.y must be a finite number`);
}

function checkStyle(s, path, errors) {
  if (!isObj(s)) { errors.push(`${path} must be an object`); return; }
  for (const k of ['fill', 'stroke', 'textColor']) {
    if (s[k] !== undefined && !isStr(s[k])) errors.push(`${path}.${k} must be a string or undefined`);
  }
  if (!SHAPES.has(s.shape)) errors.push(`${path}.shape must be one of ${[...SHAPES].join(', ')}`);
  if (s.fontSize !== undefined && !isNum(s.fontSize)) errors.push(`${path}.fontSize must be a number or undefined`);
}

export function validateDocument(input) {
  const errors = [];

  if (!isObj(input)) return { ok: false, errors: ['document is not an object'] };
  if (input.schema !== SCHEMA_ID) errors.push(`schema must be "${SCHEMA_ID}"`);
  if (!Number.isInteger(input.version)) errors.push('version must be an integer');
  else if (input.version > CURRENT_VERSION) {
    errors.push(`version ${input.version} is newer than supported ${CURRENT_VERSION}; refusing to load`);
  }
  if (!isStr(input.id)) errors.push('id must be a string');
  if (!isStr(input.title)) errors.push('title must be a string');
  if (!isStr(input.createdAt)) errors.push('createdAt must be a string');
  if (!isStr(input.updatedAt)) errors.push('updatedAt must be a string');
  checkXY(input.viewport, 'viewport', errors);
  if (isObj(input.viewport) && !isNum(input.viewport.zoom)) errors.push('viewport.zoom must be a number');
  if (!isStr(input.rootId)) errors.push('rootId must be a string');
  if (!Array.isArray(input.nodes)) errors.push('nodes must be an array');
  if (!Array.isArray(input.edges)) errors.push('edges must be an array');
  if (!isObj(input.meta)) errors.push('meta must be an object');

  // Bail before structural walks if the top-level shape is wrong.
  if (errors.length) return { ok: false, errors };

  const ids = new Set();
  input.nodes.forEach((n, i) => {
    const p = `nodes[${i}]`;
    if (!isObj(n)) { errors.push(`${p} must be an object`); return; }
    if (!isStr(n.id)) errors.push(`${p}.id must be a string`);
    else if (ids.has(n.id)) errors.push(`${p}.id "${n.id}" is duplicated`);
    else ids.add(n.id);
    if (!(n.parentId === null || isStr(n.parentId))) errors.push(`${p}.parentId must be a string or null`);
    checkXY(n.position, `${p}.position`, errors);
    if (!isObj(n.size)) errors.push(`${p}.size must be an object`);
    else {
      if (!isNum(n.size.width)) errors.push(`${p}.size.width must be a number`);
      if (!isNum(n.size.height)) errors.push(`${p}.size.height must be a number`);
    }
    if (!isStr(n.text)) errors.push(`${p}.text must be a string`);
    if (!isBool(n.collapsed)) errors.push(`${p}.collapsed must be a boolean`);
    if (!isBool(n.pinned)) errors.push(`${p}.pinned must be a boolean`);
    checkStyle(n.style, `${p}.style`, errors);
    checkImage(n.image, `${p}.image`, errors);
  });

  const edgeIds = new Set();
  input.edges.forEach((e, i) => {
    const p = `edges[${i}]`;
    if (!isObj(e)) { errors.push(`${p} must be an object`); return; }
    if (!isStr(e.id)) errors.push(`${p}.id must be a string`);
    else if (edgeIds.has(e.id)) errors.push(`${p}.id "${e.id}" is duplicated`);
    else edgeIds.add(e.id);
    if (!EDGE_KINDS.has(e.kind)) errors.push(`${p}.kind must be "hierarchy" or "link"`);
    if (!isStr(e.source)) errors.push(`${p}.source must be a string`);
    else if (!ids.has(e.source)) errors.push(`${p}.source "${e.source}" does not resolve to a node`);
    if (!isStr(e.target)) errors.push(`${p}.target must be a string`);
    else if (!ids.has(e.target)) errors.push(`${p}.target "${e.target}" does not resolve to a node`);
    if (e.label !== undefined && !isStr(e.label)) errors.push(`${p}.label must be a string or undefined`);
  });

  if (!ids.has(input.rootId)) errors.push(`rootId "${input.rootId}" does not resolve to a node`);

  if (errors.length) return { ok: false, errors };

  // Invariant checks (§4.2) — cycles, orphans, duplicate parents.
  const treeErrors = checkTreeInvariants(input);
  if (treeErrors.length) return { ok: false, errors: treeErrors };

  return { ok: true, doc: input };
}
