// src/io/export-md.js  —  §9.1 Structural Markdown outline.
// Depth-first walk of the hierarchy emitting nested "-" bullets; link edges
// appended as a reference section.

import { childrenIndex, nodeById } from '../model/tree.js';

export function toMarkdown(doc) {
  const idx = childrenIndex(doc);
  const byId = nodeById(doc);
  const lines = [];
  const root = byId.get(doc.rootId);
  // Root is represented by the H1 title; its children are the top-level bullets.
  // This makes export -> import structurally identical (§9.3): the heading
  // rehydrates the root, the bullets rehydrate the tree beneath it.
  lines.push('# ' + oneLine(root ? root.text : (doc.title || 'Mind Map')));
  lines.push('');

  function walk(id, depth) {
    const n = byId.get(id);
    if (!n) return;
    // image nodes: a placeholder (data URLs are too large to inline in an outline).
    const label = n.image ? `![${oneLine(n.text) || 'image'}](embedded image)` : oneLine(n.text);
    lines.push('  '.repeat(depth) + '- ' + label);
    for (const cid of idx.get(id) || []) walk(cid, depth + 1);
  }
  for (const cid of idx.get(doc.rootId) || []) walk(cid, 0);

  const links = doc.edges.filter((e) => e.kind === 'link');
  if (links.length) {
    lines.push('');
    lines.push('## Links');
    for (const e of links) {
      const a = byId.get(e.source), b = byId.get(e.target);
      const label = e.label ? ` (${oneLine(e.label)})` : '';
      lines.push(`- ${oneLine(a?.text ?? e.source)} → ${oneLine(b?.text ?? e.target)}${label}`);
    }
  }
  return lines.join('\n') + '\n';
}

function oneLine(s) {
  return String(s).replace(/\n/g, ' ').trim();
}
