// test/tree.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  getChildren, getDescendants, getAncestors, getSiblings,
  getSubtreeIds, walkDepthFirst, childrenIndex,
} from '../src/model/tree.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const load = (f) => JSON.parse(readFileSync(join(FIX, f), 'utf8'));

test('getChildren returns direct children only', () => {
  const d = load('wide-fanout.mindmap.json');
  assert.equal(getChildren(d, 'root').length, 24);
});

test('getDescendants collects the whole subtree', () => {
  const d = load('deep-chain.mindmap.json');
  const desc = getDescendants(d, 'root');
  assert.equal(desc.length, 12); // 12 levels below root
});

test('getSubtreeIds includes the node itself', () => {
  const d = load('deep-chain.mindmap.json');
  const ids = getSubtreeIds(d, 'root');
  assert.equal(ids.length, 13);
  assert.equal(ids[0], 'root');
});

test('getAncestors walks up to root', () => {
  const d = load('deep-chain.mindmap.json');
  // deepest node is the last one in walk order
  const order = walkDepthFirst(d);
  const leaf = order[order.length - 1];
  const anc = getAncestors(d, leaf.id);
  assert.equal(anc[anc.length - 1].id, 'root');
});

test('getSiblings returns nodes sharing a parent', () => {
  const d = load('wide-fanout.mindmap.json');
  const kids = childrenIndex(d).get('root');
  assert.equal(getSiblings(d, kids[0]).length, 24);
});

test('walkDepthFirst visits every node once', () => {
  const d = load('50-nodes.mindmap.json');
  const seen = new Set();
  walkDepthFirst(d, d.rootId, (n) => seen.add(n.id));
  assert.equal(seen.size, d.nodes.length);
});
