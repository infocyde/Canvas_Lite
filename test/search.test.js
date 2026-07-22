// test/search.test.js — §2.3 node search ranking.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchNodes } from '../src/interaction/search.js';

const doc = {
  rootId: 'r',
  nodes: [
    { id: 'r', text: 'Root' },
    { id: 'a', text: 'apple pie' },   // word-boundary match
    { id: 'b', text: 'occupied' },    // substring match (…pie…)
    { id: 'c', text: 'pie chart' },   // prefix + word match
    { id: 'd', text: 'PIE' },         // exact match
  ],
};

test('empty query returns nothing', () => {
  assert.equal(searchNodes(doc, '').length, 0);
});

test('is case-insensitive', () => {
  const ids = searchNodes(doc, 'pie').map((r) => r.id);
  assert.ok(ids.includes('a') && ids.includes('c') && ids.includes('d'));
});

test('ranks exact first and substring-only last', () => {
  const res = searchNodes(doc, 'pie');
  assert.equal(res[0].id, 'd'); // "PIE" exact (rank 0)
  // "occupied" is a bare substring (rank 3) — it must rank below the word match "pie chart"
  const occIdx = res.findIndex((r) => r.id === 'b');
  const chartIdx = res.findIndex((r) => r.id === 'c');
  assert.ok(chartIdx < occIdx);
});

test('no match returns empty', () => {
  assert.equal(searchNodes(doc, 'zzz').length, 0);
});
