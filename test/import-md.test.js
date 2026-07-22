// test/import-md.test.js — §9.2 markdown import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromMarkdown } from '../src/io/import-md.js';
import { toMarkdown } from '../src/io/export-md.js';
import { validateDocument } from '../src/model/validate.js';
import { childrenIndex } from '../src/model/tree.js';

test('parses a heading as title and bullets into a tree', () => {
  const md = `# My Map
- A
  - A1
  - A2
- B
`;
  const doc = fromMarkdown(md);
  assert.ok(validateDocument(doc).ok);
  assert.equal(doc.title, 'My Map');
  const idx = childrenIndex(doc);
  assert.equal(idx.get(doc.rootId).length, 2); // A, B under root
});

test('auto-detects 4-space indent', () => {
  const md = `# T
- A
    - A1
        - A1a
`;
  const doc = fromMarkdown(md);
  assert.ok(validateDocument(doc).ok);
  const idx = childrenIndex(doc);
  const a = doc.nodes.find((n) => n.text === 'A');
  const a1 = doc.nodes.find((n) => n.text === 'A1');
  assert.equal(idx.get(a.id)[0], a1.id);
});

test('first bullet becomes root when no heading', () => {
  const md = `- Root Topic
  - child
`;
  const doc = fromMarkdown(md);
  assert.ok(validateDocument(doc).ok);
  assert.equal(doc.nodes.find((n) => n.id === doc.rootId).text, 'Root Topic');
});

test('markdown export re-imports to a structurally identical tree', () => {
  const md = `# Tree
- A
  - A1
  - A2
    - A2a
- B
  - B1
`;
  const doc1 = fromMarkdown(md);
  const md2 = toMarkdown(doc1);
  const doc2 = fromMarkdown(md2);
  // same node count and same child-count distribution
  assert.equal(doc2.nodes.length, doc1.nodes.length);
  const shape = (d) => {
    const idx = childrenIndex(d);
    return [...idx.values()].map((a) => a.length).sort((x, y) => x - y).join(',');
  };
  assert.equal(shape(doc2), shape(doc1));
});
