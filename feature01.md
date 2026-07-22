# Feature 01 — P7 Polish + Multiple Shapes + Image Imports

**Status:** Plan, ready for review
**Depends on:** P6 (MVP) — complete and green
**Companion checklist:** `feature01_checkbox.md`
**References:** `canvas_spec.md` §3.3, §4, §9, §10, §11 (P7)

This plan covers the full P7 "Polish" phase from the spec, plus two requested extensions — **multiple node shapes** and **image imports**. It preserves every hard constraint: no framework, no build step, no TypeScript, vanilla ES modules, DOM + SVG only, one document at a time, zero runtime dependencies.

---

## 0. Two decisions to confirm before starting

Both extensions touch the spec's **non-goals** (§1.2: "Freeform drawing, shapes, images on canvas") and the **schema freeze** (§11.3). They are buildable within the architecture, but they are genuine scope expansions. Recommendations below; nothing in §1–§10 is built until these are settled.

| # | Decision | Recommendation | Why it matters |
|---|---|---|---|
| **D1** | **Multiple shapes** — expand `NodeStyle.shape` beyond `rounded/pill/rect/none`? | **Yes.** Add `ellipse`, `diamond`, `hexagon`, `parallelogram`, `cloud`. Renders in DOM/SVG, no canvas. | Purely additive to an existing string field. No structural schema change; existing docs stay valid. |
| **D2** | **Image imports** — allow images inside nodes? | **Yes, as an optional per-node field, stored as a downscaled data URL.** DOM `<img>`, no canvas main-path, no remote fetch. | This is the **first structural schema change since P2** → forces `CURRENT_VERSION = 2` and a real v1→v2 migration (§4.4). It also has real weight/perf cost (base64 in the doc). |

If D2 is declined, the image sections are skipped and the schema stays at v1; everything else stands. The checklist tags image-only items with `(D2)` so they can be dropped cleanly.

---

## 1. Guiding constraints (unchanged)

- **Zero-build / zero-dependency.** All new code is hand-rolled ES modules. Minimap uses a small `<canvas>` (allowed — §3.3 only rejected canvas for the *main text* render path; a dot minimap is not text). No new vendored files.
- **Schema discipline (§4.4).** The only structural change (images) ships as an ordered migration with a v1 fixture and a test asserting the migrated result. `validate.js` remains load-bearing and is extended for every new field.
- **Round-trip guarantee (§9.3).** Every new persisted field flows through the stable-key-order writer (`export-json.js`) and gains a fixture in the byte-identical round-trip suite.
- **Performance budget (§10).** New features are measured against the existing budget; culling + minimap are validated at 500 and 2000 nodes.
- **Factories are the sole construction path (§4.1).** New fields get defaults in `createNode` / `createNodeStyle`.

---

## 2. Work breakdown

### 2.1 Viewport culling — `visibleNodes()` for real (§10)

Today `src/render/node-pool.js#visibleNodes()` returns everything (minus collapsed descendants). Make it cull.

- Add `worldViewportRect(root, viewport)` to `src/render/viewport.js`: given the `#canvas-root` client size and `{x,y,zoom}`, return the visible world rect.
- In `visibleNodes(doc, viewport)`: keep a node if its world rect intersects the viewport rect **inflated by a margin** (e.g. `+300` world px, so nodes just off-screen are pre-rendered to avoid pop-in during pan).
- **Threshold:** cull only when `doc.nodes.length > 300`; below that, return everything (avoids the intersection cost and keeps small maps trivially correct).
- `edge-layer.js#renderEdges` must cull consistently: skip an edge if **both** endpoints are culled; if one endpoint is visible, still draw (partial edges look correct during pan).
- The node pool already removes DOM for ids not in the visible set — culling now drives that removal. Verify pooled-element identity survives re-entry (a node culled then un-culled gets a fresh element; that's fine and expected).

### 2.2 Minimap (§11 P7)

- New module `src/render/minimap.js` + a `<canvas id="minimap">` inside `#overlay-ui` (not transformed).
- On each store change (throttled via `requestAnimationFrame`), compute the bounding box of all nodes, draw each node as a filled rect scaled to fit the minimap, and draw the current viewport as an outline rectangle.
- **Interaction:** click/drag on the minimap recenters the main viewport (convert minimap point → world point → `setState({viewport})`). Reuse the fast-path discipline: write during drag, commit on `pointerup`.
- Collapsible; remember open/closed in IndexedDB (`mindmap:minimap`).
- Perf: minimap redraw is O(nodes) but on a tiny canvas; throttle to rAF and skip when hidden.

### 2.3 Node search with jump-to — `Cmd/Ctrl+F` (§6.2, §11 P7)

- New module `src/interaction/search.js` + a search field in `#overlay-ui` (hidden until invoked).
- `Cmd/Ctrl+F` (hook already stubbed in `main.js`) focuses the field.
- Pure filter fn `searchNodes(doc, query)` → ranked matches (case-insensitive substring; exact-word first). **Unit-testable in Node.**
- Results render as a list; `↑/↓` move highlight, `Enter`/click **jumps**: center the viewport on the node (reuse `fitToRects` on a single node or a `centerOn(node)` helper), select it, and pulse a highlight class.
- `Escape` closes search and restores focus to canvas.
- Highlight matched substring in the node? Optional; defer (would complicate `node-text` rendering). List-only highlight is enough for MVP of this feature.

### 2.4 Theme toggle — persist + polish (already functional)

- Theme toggle already works (light/dark tokens in `app.css`). Add: **persist choice** in IndexedDB (`mindmap:theme`), restore on boot in `main.js#boot`, and honor `prefers-color-scheme` as the initial default when nothing is stored.
- Audit new UI (minimap, search, context menu, palette) for dark-mode tokens.

### 2.5 Node color palette + style panel (§11 P7)

- New module `src/interaction/style-panel.js` — a small popover.
- Invoked from the context menu (§2.6) or a toolbar button; operates on the current selection.
- Controls: **fill**, **stroke**, **text color** (swatch grid of theme-aware presets + a native `<input type=color>` for custom), **shape** (from §2.7), **font size** (stepper).
- Every change is one `setStyleCommand` (already exists in `commands.js`), so it's undoable. Live-preview while the popover is open; commit one history entry on change (or on close — pick "one entry per discrete control change" to match §5.4 granularity).
- Multi-select: apply to all selected nodes (command already accepts an id array).

### 2.6 Right-click context menu (§11 P7)

- New module `src/interaction/context-menu.js` + a menu element in `#overlay-ui`.
- Suppress the native menu on `#canvas-root` (`contextmenu` → `preventDefault`).
- **On a node:** Edit (F2), Add child (Tab), Add sibling (Enter), Delete, Collapse/Expand, Pin/Unpin, Shape ▸, Color… (opens style panel), Insert image… (D2).
- **On empty canvas:** New node here, Paste (D2 image paste), Auto-layout ▸ (Tree/Radial), Zoom to fit.
- Keyboard-dismissible (`Escape`), closes on outside click, repositions to stay on-screen.

### 2.7 Multiple shapes (D1)

**Model.** Expand the shape enum in three places, additively:
- `src/model/schema.js` — no change needed to `createNodeStyle` (still defaults `rounded`), but document the new allowed values.
- `src/model/validate.js` — add `ellipse`, `diamond`, `hexagon`, `parallelogram`, `cloud` to the `SHAPES` set. (Additive: old docs still validate; this does **not** require a version bump because the field already exists and its type is unchanged.)
- `src/io/export-json.js` — no key change (shape is already in `STYLE_KEYS`).

**Rendering.** Two-tier, keeping DOM hit-testing/focus/IME (§3.3):
- **CSS-native shapes** (`rounded`, `pill`, `rect`, `ellipse`): pure `border-radius` — `ellipse` = `border-radius: 50%`. Extend `nodes.css`.
- **Polygonal shapes** (`diamond`, `hexagon`, `parallelogram`, `cloud`): render a per-node inline **SVG background layer** inside the node element (behind `.node-text`) that draws the shape with `fill`/`stroke` from the node style; the text div sits on top with shape-aware padding. `node-pool.js#updateNodeElement` gains a `_lastShape`-diffed step that (re)builds the SVG background only when shape or size changes. This avoids `clip-path` (which would clip the border and text) and keeps everything in the DOM.

**Measurement.** `src/render/measure.js`: polygon shapes need the text to fit the *inscribed* rectangle, so add a per-shape padding multiplier (e.g. diamond needs ~2× padding). `measureText(text, fontSize, shape)` returns a box sized so text stays inside the visible shape.

**Export.** `src/io/export-svg.js` already builds shapes from the model — extend the per-node emitter to output the correct SVG primitive/path per shape (rect+rx, ellipse, polygon points). PNG export inherits this for free (it rasterizes the SVG). Markdown is unaffected (structural only).

### 2.8 Image imports (D2)

**Schema (v2).**
- `src/model/schema.js`: bump `CURRENT_VERSION = 2`. Add optional `node.image` = `{ src: <data-url>, fit: 'cover'|'contain', natural: {width,height} } | undefined`. `createNode` defaults it to `undefined` (absent). Keep it a **top-level node field** (content, not vector style).
- `src/model/migrate.js`: add the `v1 → v2` migration at index 0. It is structurally an **identity** transform (the field is optional/absent in v1), but it must still exist per §4.4 discipline and bump `version` to 2. Ship a **v1 fixture** and a test asserting it migrates and validates under v2.
- `src/model/validate.js`: validate `image` when present — `src` must be a string starting with `data:image/`, `fit` ∈ {`cover`,`contain`}, `natural` numeric. Absent is valid.
- `src/io/export-json.js`: add `image` to `NODE_KEYS` (explicit ordering keeps round-trip byte-stable) and add an `IMAGE_KEYS` sub-order.

**Import pipeline** — new module `src/io/import-image.js`:
- Sources: (1) toolbar/context-menu "Insert image…" file picker, (2) **drag-drop** a file onto the canvas → image node at the drop world-point, (3) **paste** from clipboard (`paste` event with image data).
- **Downscale on import** (perf + doc weight): draw the file into an offscreen `<canvas>`, cap the longest edge (e.g. 1024px), re-encode to `image/webp` (fallback `image/jpeg`) at ~0.85 quality, read back as a data URL. Store `natural` dimensions for aspect ratio.
- Size the node to the image aspect ratio (clamped to a max on-canvas size, e.g. 320px longest edge), with the text (if any) as an optional caption below.
- Insertion is **one undoable command** — new `insertImageNodeCommand(parentId, position, image)` in `commands.js` (create node + hierarchy edge + image field), mirroring `createChildCommand`.

**Rendering.** `node-pool.js`: when `node.image` is present, render an `<img>` (or `background-image`) layer inside the node, `object-fit: <fit>`; diff on `image.src` to avoid re-decoding. Selection/drag/collapse all work unchanged (it's still a normal node).

**Export.**
- SVG (`export-svg.js`): emit `<image href="data:...">` at the node rect (data URLs don't taint the canvas, so PNG export still works).
- PNG (`export-png.js`): inherits from SVG; verify data-URL images load in the `Image` step (they do; no CORS).
- Markdown (`export-md.js`): represent an image node as `![alt](embedded image)` or `- [image] caption` (data URLs are too large to inline in an outline — emit a placeholder + caption).

**Security / local-first.** Only `data:` URLs are stored and rendered; **no remote URL fetch** (preserves the no-server, no-network guarantee). Reject non-image files. Note the IndexedDB/doc size growth in the status bar or a warning past a threshold.

### 2.9 Performance pass (§10 exit)

- Add fixtures: `500-nodes.mindmap.json`, `2000-nodes.mindmap.json` (extend `test/gen-fixtures.mjs`).
- Browser test (`test/index.html`): render each fixture, drive a scripted pan/zoom, and assert frame time `< 16ms` (median) via `performance.now()` sampling. Assert import of the 2000-node file `< 1s`.
- Turn on culling (§2.1) and confirm the 500-node pan/zoom budget is met; profile that pan still writes exactly one `style.transform` per frame.
- `will-change`/`contain` already set; add `content-visibility: auto` experiment on off-screen nodes only if measurement demands.

### 2.10 Trackpad & basic touch tuning (§11 P7)

- Two-finger trackpad pan (already: shift+wheel horizontal; add plain two-finger scroll → pan when not pinching).
- Pinch-zoom already handled via `event.ctrlKey`; verify smoothness and cursor anchoring on trackpad.
- Basic touch: single-finger drag pans, one-finger drag on a node moves it, two-finger pinch zooms, double-tap edits. Use the existing Pointer Events path; add `touch-action: none` (already on `#canvas-root`) and pointer-type branching where needed.
- Prevent iOS/Android double-tap-to-zoom and long-press callout on nodes.

### 2.11 Empty-state onboarding (§11 P7)

- Current: a static hint bar. Upgrade to a dismissible empty-state card shown when the doc has only the root node and root text is default — brief "Double-click to add · Tab for child · L to lay out," with a "Start from a template" and "Import Markdown" affordance. Dismiss stored in IndexedDB.

---

## 3. Cross-cutting: schema, validation, persistence, tests

- **Migration (D2):** `migrate.js` gains the v1→v2 step; a `fixtures/v1-*.mindmap.json` is retained and `test/migrate.test.js` asserts v1 → v2 → validate passes.
- **Validation:** `validate.test.js` gains cases for new shape enum values (accepted) and image field (well-formed accepted, malformed rejected, absent accepted).
- **Round-trip:** new fixtures — `shapes.mindmap.json` (every shape) and `images.mindmap.json` (a tiny data-URL image, D2) — added to the §9.3 byte-identical suite (`roundtrip.test.js`).
- **Autosave/IndexedDB:** image data URLs increase snapshot size; confirm autosave stays `< 50ms` off the critical path at a realistic image count, and that the ring buffer (5 snapshots) doesn't blow past reasonable IDB quotas — add a soft warning.
- **Export parity:** SVG/PNG/MD updated for shapes and images; add browser assertions that SVG with an embedded image parses and PNG rasterizes.

---

## 4. Sequencing & dependencies

```
D1/D2 confirmed
   │
   ├─ 2.1 Culling ──────────────┐
   ├─ 2.7 Shapes (D1) ──┐        │
   ├─ 2.8 Images (D2) ──┤        │   (2.7/2.8 are the schema/render-heavy items;
   │                    │        │    land them before export + perf work)
   ▼                    ▼        ▼
 2.6 Context menu ─▶ 2.5 Style panel      2.2 Minimap   2.3 Search
   │                                        │             │
   └────────────────┬───────────────────────┴─────────────┘
                    ▼
       2.4 Theme persist · 2.10 Touch · 2.11 Onboarding
                    ▼
       2.9 Performance pass  (validates culling + everything at 500/2000 nodes)  ← EXIT GATE
```

Suggested order: **Culling → Shapes → Images → Context menu → Style panel → Search → Minimap → Theme/Touch/Onboarding → Performance pass.** Shapes and Images first because they change the schema/model and render path (everything downstream renders them); the performance pass is last because it validates the whole set against the §10 budget.

---

## 5. Risk register (additions to §13)

| Risk | Impact | Mitigation |
|---|---|---|
| Image data URLs bloat doc / IndexedDB | Slow autosave, big exports, quota errors | Downscale + re-encode on import; cap longest edge; warn past a size threshold; keep ring buffer at 5 |
| Schema v2 migration breaks existing dogfood data | Data loss on upgrade | Identity migration + v1 fixture + round-trip test before shipping; never partial-parse (§4.4) |
| Polygon shapes clip text or borders | Ugly/unreadable nodes | SVG background layer (not `clip-path`); shape-aware padding in `measure.js` |
| Culling causes node pop-in during fast pan | Feels janky | Inflate the visible rect by a margin; only cull past 300 nodes |
| Minimap redraw cost at 2000 nodes | Frame drops | rAF-throttle; skip when hidden; draw simplified rects |
| Canvas taint from images breaks PNG export | PNG export throws | Use only `data:` URLs (non-tainting); assert in a browser test |
| Scope creep (this whole feature *is* the §11 warning) | Never ships | Treat 2.9 perf pass as the exit gate; ship shapes+culling first if time-boxed |

---

## 6. Definition of done

- All P7 items from `canvas_todo.md` checked, or explicitly deferred with a note.
- D1 shapes: all shapes render on-canvas, in SVG, and in PNG; measured correctly after a font swap.
- D2 images (if approved): import via picker/drag/paste, render, survive save/load, round-trip byte-identically, export to SVG/PNG, migrate v1→v2.
- `node --test` green including new validate/migrate/roundtrip/search cases.
- Browser tests green including frame-time assertions at 500 nodes and image/SVG export.
- §10 performance budget met at 500 nodes with culling on.
