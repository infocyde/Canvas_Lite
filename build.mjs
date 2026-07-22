// build.mjs — bundle the app into ONE self-contained .html file.
//
// This is the project's single, OPTIONAL build step. The normal dev workflow
// (serve the directory, edit a file, reload — no build, ever) is unchanged.
// Use this only when you want a standalone file that opens with a double-click,
// with no static server and no browser flags (see README "Build a standalone file").
//
//   node build.mjs                 -> writes mindmap.html
//   node build.mjs test0001.html   -> writes test0001.html
//
// esbuild is fetched on demand by `npx --yes`; nothing is installed into the
// repo (node_modules stays gitignored), so the runtime dependency count is 0.

import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const outFile = resolve(root, process.argv[2] ?? 'mindmap.html');

// 1. Bundle the ES-module graph (src/main.js + everything it imports, static and
//    dynamic) into a single IIFE. IIFE has no import/export, so it runs from file://.
const bundle = execFileSync(
  'npx',
  ['--yes', 'esbuild', 'src/main.js', '--bundle', '--format=iife'],
  { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true },
);

// 2. Read the page and inline the linked stylesheets, preserving <head> order.
let html = readFileSync(resolve(root, 'index.html'), 'utf8');
const links = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\.\/css\/([^"]+)"\s*\/?>/g)];
const css = links.map((m) => readFileSync(resolve(root, 'css', m[1]), 'utf8')).join('\n\n');

// 3. Strip what only matters to the served, multi-file version: the <link> tags,
//    the (empty) import map, and the now-stale "without a bundler" comment above it.
html = html
  .replace(/[^\S\n]*<link\s+rel="stylesheet"\s+href="\.\/css\/[^"]+"\s*\/?>\n?/g, '')
  .replace(/[^\S\n]*<!-- Import map[\s\S]*?-->\n?/g, '')
  .replace(/[^\S\n]*<script type="importmap">[\s\S]*?<\/script>\n?/g, '');

// 4. Inject the inlined CSS into <head> and swap the module <script> for the bundle.
//    Use replacement FUNCTIONS, not strings: the CSS/JS contain `$&`, `$$` and
//    `${...}` sequences that String.replace would otherwise treat as special
//    replacement patterns and mangle (e.g. escapeRegExp's "\\$&").
html = html.replace('</head>', () => `  <style>\n${css}\n  </style>\n</head>`);
html = html.replace(
  /<script type="module" src="\.\/src\/main\.js"><\/script>/,
  () => `<script>\n${bundle}</script>`,
);

writeFileSync(outFile, html);
console.log(
  `Wrote ${outFile} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB). ` +
    `Open it directly — no server, no flags.`,
);
