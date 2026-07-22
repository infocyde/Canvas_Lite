// test/commands.test.js — undo/redo semantics for the command definitions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  moveNodesCommand, setTextCommand, deleteSubtreeCommand, countCascade,
  createChildCommand, applyLayoutCommand,
} from '../src/commands.js';
import { validateDocument } from '../src/model/validate.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const load = (f) => JSON.parse(readFileSync(join(FIX, f), 'utf8'));

test('moveNodesCommand is a true inverse', () => {
  const doc = load('single.mindmap.json');
  const id = doc.nodes[1].id;
  const from = { ...doc.nodes[1].position };
  const moves = new Map([[id, { from, to: { x: 999, y: -5 } }]]);
  const cmd = moveNodesCommand(moves);
  const after = cmd.do(doc);
  assert.deepEqual(after.nodes.find((n) => n.id === id).position, { x: 999, y: -5 });
  const back = cmd.undo(after);
  assert.deepEqual(back.nodes.find((n) => n.id === id).position, from);
});

test('setTextCommand round-trips text', () => {
  const doc = load('single.mindmap.json');
  const id = doc.nodes[1].id;
  const prev = doc.nodes[1].text;
  const cmd = setTextCommand(id, prev, 'new text', doc.nodes[1].size, { width: 100, height: 40 });
  const after = cmd.do(doc);
  assert.equal(after.nodes.find((n) => n.id === id).text, 'new text');
  const back = cmd.undo(after);
  assert.equal(back.nodes.find((n) => n.id === id).text, prev);
});

test('deleteSubtreeCommand removes subtree and restores at original indices', () => {
  const doc = load('collapsed.mindmap.json'); // root + branch + 2 hidden
  const branchId = doc.nodes.find((n) => n.text === 'branch').id;
  const beforeNodes = doc.nodes.length;
  const beforeEdges = doc.edges.length;
  const cmd = deleteSubtreeCommand([branchId]);
  const after = cmd.do(doc);
  assert.equal(after.nodes.length, beforeNodes - 3); // branch + 2 children
  const back = cmd.undo(after);
  // byte-stable restore: arrays identical to original
  assert.equal(back.nodes.length, beforeNodes);
  assert.equal(back.edges.length, beforeEdges);
  assert.deepEqual(back.nodes.map((n) => n.id), doc.nodes.map((n) => n.id));
  assert.deepEqual(back.edges.map((e) => e.id), doc.edges.map((e) => e.id));
  assert.ok(validateDocument(back).ok);
});

test('delete cascade also removes incident link edges', () => {
  const doc = load('cross-links.mindmap.json');
  const aId = doc.nodes.find((n) => n.text === 'A').id;
  const cmd = deleteSubtreeCommand([aId]);
  const after = cmd.do(doc);
  // no remaining edge should reference A or A.1
  const gone = new Set([aId, doc.nodes.find((n) => n.text === 'A.1').id]);
  assert.ok(after.edges.every((e) => !gone.has(e.source) && !gone.has(e.target)));
  const back = cmd.undo(after);
  assert.deepEqual(back.edges.map((e) => e.id), doc.edges.map((e) => e.id));
});

test('never deletes the root', () => {
  const doc = load('single.mindmap.json');
  const cmd = deleteSubtreeCommand([doc.rootId]);
  const after = cmd.do(doc);
  assert.ok(after.nodes.some((n) => n.id === doc.rootId));
});

test('countCascade excludes the root', () => {
  const doc = load('collapsed.mindmap.json');
  const branchId = doc.nodes.find((n) => n.text === 'branch').id;
  assert.equal(countCascade(doc, [branchId]), 3);
});

test('createChildCommand adds node + hierarchy edge, undo removes both', () => {
  const doc = load('single.mindmap.json');
  const cmd = createChildCommand(doc.rootId, { x: 10, y: 10 }, 'hi');
  const after = cmd.do(doc);
  assert.equal(after.nodes.length, doc.nodes.length + 1);
  assert.equal(after.edges.length, doc.edges.length + 1);
  assert.ok(validateDocument(after).ok);
  const back = cmd.undo(after);
  assert.equal(back.nodes.length, doc.nodes.length);
});

test('applyLayoutCommand moves many nodes and undoes in one step', () => {
  const doc = load('wide-fanout.mindmap.json');
  const pos = new Map(doc.nodes.filter((n) => n.id !== doc.rootId).map((n) => [n.id, { x: 0, y: 0 }]));
  const cmd = applyLayoutCommand(pos);
  const after = cmd.do(doc);
  assert.ok(after.nodes.filter((n) => n.id !== doc.rootId).every((n) => n.position.x === 0));
  const back = cmd.undo(after);
  assert.deepEqual(back.nodes.map((n) => n.position), doc.nodes.map((n) => n.position));
});

test('doc identity changes on mutation (no in-place mutation)', () => {
  const doc = load('single.mindmap.json');
  const cmd = createChildCommand(doc.rootId, { x: 0, y: 0 });
  const after = cmd.do(doc);
  assert.notEqual(after, doc);
  assert.notEqual(after.nodes, doc.nodes);
});
