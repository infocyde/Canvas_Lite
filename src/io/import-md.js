// src/io/import-md.js  —  §9.2 Markdown import.
// Parse indented bullet lists into a tree; indent width auto-detected; first "#"
// heading becomes the title, else the first bullet becomes root. Positions unset
// so auto-layout runs immediately on import. Import always creates a NEW document.

import { createDocument, createNode, createEdge } from '../model/schema.js';

const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const HEADING = /^#\s+(.*)$/;

export function fromMarkdown(text) {
  const rawLines = String(text).replace(/\r\n?/g, '\n').split('\n');
  let title = null;
  const bullets = []; // { indent, text }

  for (const line of rawLines) {
    if (!line.trim()) continue;
    const h = line.match(HEADING);
    if (h && title == null && !BULLET.test(line)) { title = h[1].trim(); continue; }
    const b = line.match(BULLET);
    if (b) bullets.push({ indent: b[1].replace(/\t/g, '  ').length, text: b[2].trim() });
  }

  if (!bullets.length) {
    // empty outline -> single root doc
    return createDocument({ title: title || 'Imported Map', rootText: title || 'Root' });
  }

  // auto-detect indent unit = smallest positive indent step
  const indents = [...new Set(bullets.map((b) => b.indent))].sort((a, b) => a - b);
  let unit = 2;
  for (let i = 1; i < indents.length; i++) {
    const d = indents[i] - indents[i - 1];
    if (d > 0) { unit = d; break; }
  }

  // normalize indent to depth levels
  const base = indents[0];
  for (const b of bullets) b.depth = Math.round((b.indent - base) / unit);

  // Build the doc. If the first bullet is at depth 0 and is the sole depth-0
  // item, it becomes root; otherwise create a synthetic root from the title.
  const depth0 = bullets.filter((b) => b.depth === 0);
  let doc;
  let rootNode;
  let startIndex = 0;

  if (!title && depth0.length === 1 && bullets[0].depth === 0) {
    doc = createDocument({ title: bullets[0].text || 'Imported Map', rootText: bullets[0].text });
    rootNode = doc.nodes[0];
    startIndex = 1;
  } else {
    doc = createDocument({ title: title || 'Imported Map', rootText: title || 'Root' });
    rootNode = doc.nodes[0];
    startIndex = 0;
  }

  // stack of {depth, id} — parent resolution
  const stack = [{ depth: -1, id: rootNode.id }];
  const nodes = [];
  const edges = [];

  for (let i = startIndex; i < bullets.length; i++) {
    const b = bullets[i];
    // adjust depth so the first real bullet sits under root
    const depth = b.depth;
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
    const parentId = stack[stack.length - 1].id;
    const node = createNode({ parentId, text: b.text, position: { x: 0, y: 0 } });
    nodes.push(node);
    edges.push(createEdge({ source: parentId, target: node.id, kind: 'hierarchy' }));
    stack.push({ depth, id: node.id });
  }

  doc.nodes = [...doc.nodes, ...nodes];
  doc.edges = [...doc.edges, ...edges];
  return doc;
}
