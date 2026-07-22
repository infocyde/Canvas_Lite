// test/validate.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateDocument } from '../src/model/validate.js';
import { createDocument, createNode, createEdge } from '../src/model/schema.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const load = (f) => JSON.parse(readFileSync(join(FIX, f), 'utf8'));

test('all fixtures validate', () => {
  for (const f of readdirSync(FIX).filter((n) => n.endsWith('.mindmap.json'))) {
    const r = validateDocument(load(f));
    assert.ok(r.ok, `${f} should validate: ${JSON.stringify(r.errors)}`);
  }
});

test('rejects foreign JSON', () => {
  const r = validateDocument({ hello: 'world' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /schema/.test(e)));
});

test('rejects version newer than current', () => {
  const d = createDocument({ title: 't' });
  d.version = 999;
  const r = validateDocument(d);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /newer/.test(e)));
});

test('detects a cycle', () => {
  const d = createDocument({ rootId: 'root', rootText: 'r' });
  d.nodes[0].id = 'root'; d.rootId = 'root';
  const a = createNode({ id: 'a', parentId: 'root' });
  const b = createNode({ id: 'b', parentId: 'a' });
  d.nodes.push(a, b);
  d.edges.push(createEdge({ id: 'e1', source: 'root', target: 'a' }));
  d.edges.push(createEdge({ id: 'e2', source: 'a', target: 'b' }));
  // inject a cycle: b -> a
  d.edges.push(createEdge({ id: 'e3', source: 'b', target: 'a' }));
  const r = validateDocument(d);
  assert.equal(r.ok, false);
});

test('detects an orphan', () => {
  const d = createDocument({ rootId: 'root', rootText: 'r' });
  d.nodes[0].id = 'root'; d.rootId = 'root';
  // node with a parentId but no hierarchy edge -> orphan / missing edge
  d.nodes.push(createNode({ id: 'x', parentId: 'root' }));
  const r = validateDocument(d);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /orphan|no hierarchy edge/.test(e)));
});

test('detects a dangling edge endpoint', () => {
  const d = createDocument({ rootId: 'root', rootText: 'r' });
  d.nodes[0].id = 'root'; d.rootId = 'root';
  d.edges.push(createEdge({ id: 'e', source: 'root', target: 'ghost' }));
  const r = validateDocument(d);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /does not resolve/.test(e)));
});

test('rejects two roots', () => {
  const d = createDocument({ rootId: 'root', rootText: 'r' });
  d.nodes[0].id = 'root'; d.rootId = 'root';
  d.nodes.push(createNode({ id: 'root2', parentId: null }));
  const r = validateDocument(d);
  assert.equal(r.ok, false);
});

test('rejects wrong primitive types', () => {
  const d = createDocument({ title: 't' });
  d.nodes[0].collapsed = 'yes'; // should be boolean
  const r = validateDocument(d);
  assert.equal(r.ok, false);
});

test('accepts all shape enum values (D1)', () => {
  for (const shape of ['ellipse', 'diamond', 'hexagon', 'parallelogram', 'cloud']) {
    const d = createDocument({ title: 't' });
    d.nodes[0].style.shape = shape;
    assert.ok(validateDocument(d).ok, `${shape} should be accepted`);
  }
});

test('rejects an unknown shape value', () => {
  const d = createDocument({ title: 't' });
  d.nodes[0].style.shape = 'triangle';
  assert.equal(validateDocument(d).ok, false);
});

test('accepts a well-formed image node and rejects a malformed one (D2)', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const good = createDocument({ title: 't' });
  good.nodes[0].image = { src: PNG, fit: 'cover', natural: { width: 1, height: 1 } };
  assert.ok(validateDocument(good).ok);

  const bad = createDocument({ title: 't' });
  bad.nodes[0].image = { src: 'https://example.com/x.png', fit: 'cover', natural: { width: 1, height: 1 } };
  assert.equal(validateDocument(bad).ok, false); // remote URL not allowed

  const absent = createDocument({ title: 't' }); // no image at all
  assert.ok(validateDocument(absent).ok);
});
