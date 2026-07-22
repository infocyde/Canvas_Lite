// src/interaction/selection.js  —  §6 selection helpers + marquee hit testing.

import { visibleNodes } from '../render/node-pool.js';

// Nodes whose world rect intersects the marquee world rect.
export function nodesInRect(doc, viewport, rect) {
  const x0 = Math.min(rect.x0, rect.x1), x1 = Math.max(rect.x0, rect.x1);
  const y0 = Math.min(rect.y0, rect.y1), y1 = Math.max(rect.y0, rect.y1);
  const hits = [];
  for (const n of visibleNodes(doc, viewport)) {
    const nx0 = n.position.x, ny0 = n.position.y;
    const nx1 = nx0 + n.size.width, ny1 = ny0 + n.size.height;
    if (nx1 >= x0 && nx0 <= x1 && ny1 >= y0 && ny0 <= y1) hits.push(n.id);
  }
  return hits;
}
