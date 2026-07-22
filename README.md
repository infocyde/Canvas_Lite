# Canvas Mind Map

Infinite-canvas, local-first, keyboard-first mind-mapping tool. Vanilla JS, **no build step**, no framework, no TypeScript, DOM + SVG. Implements `canvas_spec.md` v2 through the P6 MVP milestone plus theming.

## Run it

ES modules are blocked on `file://`, so serve the directory with any static server:

```bash
python3 -m http.server 8000
#   or:  npx serve
```

Then open <http://localhost:8000/>.

Editing a source file and reloading shows the change — there is no intermediate step, ever.

## Build a standalone file

Want a single `.html` you can open with a double-click — no server, no browser flags, emailable and portable? Bundle everything into one self-contained file:

```bash
node build.mjs                 # writes mindmap.html
node build.mjs test0001.html   # or name the output
```

`build.mjs` inlines the four stylesheets and bundles the ES-module graph into one IIFE (so there are no `import`s left for `file://` to block), producing a ~130 KB self-contained page. esbuild is fetched on demand by `npx --yes`; nothing is installed into the repo, so the runtime dependency count stays **zero**.

This is the project's only build step, and it's **optional** — the dev workflow above still needs no build. The trade-off: a bundled file is a snapshot, so re-run `build.mjs` after editing source to refresh it.

## Tests

Pure-logic tests run on Node's built-in runner with zero config:

```bash
node --test
```

Covers: coordinate math + zoom anchoring, schema validation & invariants (cycles/orphans/dangling edges), tree traversal, command undo/redo, import/export round-trip (byte-identical over the fixture suite), migration scaffold, and Markdown import.

DOM-dependent tests (text measurement, node-pool element identity) live in a browser page:

```
open http://localhost:8000/test/index.html
```

Regenerate fixtures deterministically with `node test/gen-fixtures.mjs`.

## Keyboard

| Key | Action |
|---|---|
| `Tab` | Create child of selected node, edit it |
| `Enter` | Create sibling, edit it |
| `F2` | Edit selected node |
| `Delete` / `Backspace` | Delete selection + descendants |
| Arrow keys | Navigate parent / child / siblings |
| `Ctrl/Cmd + Z` / `Shift+Z` | Undo / Redo |
| `Ctrl/Cmd + A` | Select all |
| `Ctrl/Cmd + S` / `O` | Save / Open |
| `Ctrl/Cmd + 0` / `1` | Reset zoom / Zoom to fit |
| `L` | Auto-layout |
| Space + drag, or middle-drag | Pan |
| Wheel | Zoom (cursor-anchored) |

Double-click empty canvas to add a detached node; double-click a node to edit; drag the blue dot on a node's left edge onto another node to create a link.

## Layout of the code

See `canvas_spec.md` §3.4. One intentional deviation from the spec: rather than vendoring a minified `d3-hierarchy` build, the tidy-tree and radial layouts are hand-rolled in `src/layout/` (`horizontal.js`, `radial.js`). This keeps the app fully self-contained with **zero** vendored/fetched dependencies — the `/vendor/` directory is unused. Everything else follows the spec.

## Status

- **P0–P6 complete** — the MVP milestone. Persistence (autosave + File System Access with fallback), full import/export (JSON/SVG/PNG/Markdown), and the byte-identical round-trip guarantee are in place.
- **P7 complete** — viewport culling (engages past 300 nodes), minimap, node search (`Ctrl/Cmd+F`), persisted light/dark theme, node color/style panel, right-click context menu, dismissible onboarding, basic touch/trackpad tuning, and the 500/2000-node performance pass.
- **feature01 (beyond spec)** — **multiple node shapes** (rounded, pill, rect, ellipse, diamond, hexagon, parallelogram, cloud) rendered via inline SVG backgrounds, and **per-node image imports** (drag-drop / paste / file picker; images downscaled to self-contained data URLs, no network). These introduced **schema v2** with a v1→v2 migration. See `feature01.md` / `feature01_checkbox.md`.
- **P8** — not started (optional LLM assist).

### Shapes & images

Change a node's shape via right-click → **Shape**, or the **Style** panel. Add an image by dragging a file onto the canvas, pasting from the clipboard, or the **Image** toolbar button / context menu. Images are stored inside the document as downscaled data URLs, so a saved `.mindmap.json` is fully self-contained and images survive the round-trip and export to SVG/PNG.

Tests cover shapes and images in both runners: `node --test` (validation, migration, byte-identical round-trip over `shapes`/`images` fixtures) and the browser page (polygon SVG backgrounds render, image `<img>` layers render, culling engages at scale).
