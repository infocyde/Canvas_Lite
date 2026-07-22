// test/gen-fixtures.mjs — regenerate fixtures deterministically.
// Run: node test/gen-fixtures.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createDocument, createNode, createEdge } from '../src/model/schema.js';
import { canonicalize } from '../src/io/export-json.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
mkdirSync(DIR, { recursive: true });

// deterministic ids so fixtures are stable across regenerations
let counter = 0;
const id = (p) => `${p}${String(counter++).padStart(4, '0')}`;
const NOW = '2026-01-01T00:00:00.000Z';

function baseDoc(title, rootText, rootId) {
  const doc = createDocument({ id: id('doc-'), title, rootText, rootId, now: NOW });
  doc.nodes[0].id = rootId;
  doc.rootId = rootId;
  doc.createdAt = doc.updatedAt = NOW;
  return doc;
}

function addChild(doc, parentId, text, pos, extra = {}) {
  const nid = id('n-');
  doc.nodes.push(createNode({ id: nid, parentId, text, position: pos, ...extra }));
  doc.edges.push(createEdge({ id: id('e-'), source: parentId, target: nid, kind: 'hierarchy' }));
  return nid;
}

function save(name, doc) {
  writeFileSync(join(DIR, name), JSON.stringify(canonicalize(doc), null, 2) + '\n');
}

// --- empty (root only) ---
counter = 0;
{
  const d = baseDoc('Empty Map', 'Root', 'root');
  save('empty.mindmap.json', d);
}

// --- single node (root + one child) ---
counter = 100;
{
  const d = baseDoc('Single', 'Root', 'root');
  addChild(d, 'root', 'only child', { x: 200, y: 0 });
  save('single.mindmap.json', d);
}

// --- deep chain ---
counter = 200;
{
  const d = baseDoc('Deep Chain', 'Root', 'root');
  let p = 'root';
  for (let i = 0; i < 12; i++) p = addChild(d, p, `level ${i + 1}`, { x: (i + 1) * 180, y: 0 });
  save('deep-chain.mindmap.json', d);
}

// --- wide fan-out ---
counter = 400;
{
  const d = baseDoc('Wide Fan-out', 'Root', 'root');
  for (let i = 0; i < 24; i++) addChild(d, 'root', `child ${i + 1}`, { x: 220, y: i * 55 - 600 });
  save('wide-fanout.mindmap.json', d);
}

// --- unicode + emoji ---
counter = 700;
{
  const d = baseDoc('Unicode 🌍', 'Идея 💡', 'root');
  addChild(d, 'root', 'café — naïve — 日本語', { x: 220, y: -60 });
  addChild(d, 'root', '😀🎉🚀 multi\nline', { x: 220, y: 40 });
  save('unicode-emoji.mindmap.json', d);
}

// --- cross-links ---
counter = 800;
{
  const d = baseDoc('Cross Links', 'Root', 'root');
  const a = addChild(d, 'root', 'A', { x: 200, y: -80 });
  const b = addChild(d, 'root', 'B', { x: 200, y: 80 });
  const c = addChild(d, a, 'A.1', { x: 400, y: -80 });
  d.edges.push(createEdge({ id: id('lk-'), source: c, target: b, kind: 'link', label: 'relates to' }));
  d.edges.push(createEdge({ id: id('lk-'), source: b, target: a, kind: 'link' }));
  save('cross-links.mindmap.json', d);
}

// --- collapsed subtrees ---
counter = 900;
{
  const d = baseDoc('Collapsed', 'Root', 'root');
  const a = addChild(d, 'root', 'branch', { x: 220, y: 0 }, { collapsed: true });
  addChild(d, a, 'hidden 1', { x: 440, y: -40 });
  addChild(d, a, 'hidden 2', { x: 440, y: 40 });
  save('collapsed.mindmap.json', d);
}

// --- pinned nodes ---
counter = 1000;
{
  const d = baseDoc('Pinned', 'Root', 'root');
  addChild(d, 'root', 'pinned node', { x: 300, y: -100 }, { pinned: true });
  addChild(d, 'root', 'normal node', { x: 220, y: 60 });
  save('pinned.mindmap.json', d);
}

// --- unknown meta keys + unknown top-level key ---
counter = 1100;
{
  const d = baseDoc('Meta', 'Root', 'root');
  d.meta = { author: 'nobody', tags: ['a', 'b'], nested: { z: 1, a: 2 } };
  d.experimentalTopLevel = { keep: 'verbatim' }; // unknown top-level, must round-trip
  addChild(d, 'root', 'child', { x: 220, y: 0 });
  save('meta-keys.mindmap.json', d);
}

// --- 50-node fixture (for rendering) ---
counter = 2000;
{
  const d = baseDoc('50 Nodes', 'Central Idea', 'root');
  const branches = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const bx = Math.round(Math.cos(angle) * 260);
    const by = Math.round(Math.sin(angle) * 200);
    branches.push(addChild(d, 'root', `Topic ${i + 1}`, { x: bx, y: by }));
  }
  let made = 7;
  let bi = 0;
  while (made < 50) {
    const parent = branches[bi % branches.length];
    const nid = addChild(d, parent, `Node ${made}`, { x: 500 + (made % 7) * 40, y: (made - 25) * 34 });
    if (made % 3 === 0) branches.push(nid);
    made++;
    bi++;
  }
  save('50-nodes.mindmap.json', d);
}

// --- all shapes (D1) ---
counter = 3000;
{
  const d = baseDoc('Shapes', 'Root', 'root');
  const shapes = ['rounded', 'pill', 'rect', 'ellipse', 'diamond', 'hexagon', 'parallelogram', 'cloud', 'none'];
  shapes.forEach((shape, i) =>
    addChild(d, 'root', shape, { x: 220, y: i * 60 - 240 }, { style: { shape, fill: '#eef', stroke: '#88a' } }));
  save('shapes.mindmap.json', d);
}

// --- images (D2): a 1x1 transparent PNG data URL ---
counter = 3100;
{
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const d = baseDoc('Images', 'Root', 'root');
  addChild(d, 'root', 'photo', { x: 220, y: -60 }, {
    image: { src: PNG, fit: 'cover', natural: { width: 1, height: 1 } },
    size: { width: 160, height: 120 },
  });
  addChild(d, 'root', 'contain fit', { x: 220, y: 80 }, {
    image: { src: PNG, fit: 'contain', natural: { width: 1, height: 1 } },
    size: { width: 160, height: 120 },
  });
  save('images.mindmap.json', d);
}

// --- performance fixtures (not in the render/roundtrip default expectations, but valid) ---
function perfDoc(title, count) {
  counter = 5000;
  const d = baseDoc(title, 'Central', 'root');
  const branches = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    branches.push(addChild(d, 'root', `B${i}`, { x: Math.round(Math.cos(a) * 300), y: Math.round(Math.sin(a) * 240) }));
  }
  let made = 9, bi = 0;
  while (made < count) {
    const parent = branches[bi % branches.length];
    const nid = addChild(d, parent, `n${made}`, { x: 500 + (made % 30) * 130, y: ((made % 60) - 30) * 46 });
    if (made % 4 === 0) branches.push(nid);
    made++; bi++;
  }
  return d;
}
save('500-nodes.mindmap.json', perfDoc('500 Nodes', 500));
save('2000-nodes.mindmap.json', perfDoc('2000 Nodes', 2000));

// --- legacy v1 fixture for the migration test (NOT *.mindmap.json so the
//     roundtrip/validate globs skip it; migrate.test.js loads it explicitly) ---
counter = 9000;
{
  const d = baseDoc('Legacy v1', 'Root', 'root');
  addChild(d, 'root', 'child', { x: 200, y: 0 });
  const c = canonicalize(d);
  c.version = 1; // force it to the prior schema version
  writeFileSync(join(DIR, 'legacy-v1.json'), JSON.stringify(c, null, 2) + '\n');
}

console.log('fixtures written to', DIR);
