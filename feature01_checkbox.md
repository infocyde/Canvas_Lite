# Feature 01 — Checklist

Companion to `feature01.md`. Items tagged `(D1)` = multiple shapes, `(D2)` = image imports; drop `(D2)` items if image imports are declined. Section numbers map to `feature01.md` §2.

---

## Decisions (do first)

- [x] **D1** confirmed — expand `NodeStyle.shape` with `ellipse`, `diamond`, `hexagon`, `parallelogram`, `cloud`
- [x] **D2** confirmed — allow per-node images stored as downscaled data URLs (forces schema v2)
- [x] If D2 approved: agree the downscale cap (default 1024px longest edge) and re-encode format (WebP → JPEG fallback)

---

## 2.1 Viewport culling

- [x] `src/render/viewport.js` — add `worldViewportRect(rootEl, viewport)`
- [x] `src/render/node-pool.js` — real `visibleNodes(doc, viewport)`: rect-intersection with a `+300px` world margin
- [x] Cull only when `doc.nodes.length > 300`; return everything below the threshold
- [x] `src/render/edge-layer.js` — skip an edge only when **both** endpoints are culled
- [x] Pass `viewport` into `renderNodes`/`renderEdges` cull path without any node module owning transform state
- [x] Verify pooled element identity: culled-then-unculled node gets a fresh element cleanly
- [x] Confirm pan still writes exactly one `style.transform` per frame with culling on

## 2.2 Minimap

- [x] `#minimap` `<canvas>` in `#overlay-ui` (not transformed)
- [x] `src/render/minimap.js` — draw node bounding boxes + viewport outline, rAF-throttled
- [x] Click/drag on minimap recenters the main viewport (minimap→world→`setState`)
- [x] Fast-path drag: write during drag, commit viewport on `pointerup`
- [x] Collapsible; persist open/closed in IndexedDB (`mindmap:minimap`)
- [x] Skip redraw when hidden
- [x] Dark-mode tokens applied

## 2.3 Node search (Cmd/Ctrl+F)

- [x] Search field in `#overlay-ui`, hidden until invoked
- [x] Wire the existing `search` hook in `src/main.js` to focus the field
- [x] `src/interaction/search.js` — pure `searchNodes(doc, query)` ranked matches (Node-testable)
- [x] Results list with `↑/↓` highlight, `Enter`/click to jump
- [x] `centerOn(node)` helper — center viewport on a node + select + pulse highlight
- [x] `Escape` closes search, restores canvas focus
- [x] `test/search.test.js` — ranking + case-insensitivity

## 2.4 Theme persist

- [x] Persist theme choice in IndexedDB (`mindmap:theme`)
- [x] Restore on boot in `src/main.js#boot`; default to `prefers-color-scheme` when unset
- [x] Audit minimap/search/context-menu/style-panel for dark tokens

## 2.5 Node color palette + style panel

- [x] `src/interaction/style-panel.js` popover
- [x] Fill / stroke / text-color swatches (theme presets) + `<input type=color>` custom
- [x] Shape picker (2.7) and font-size stepper
- [x] Each change is one `setStyleCommand` (undoable); applies to full selection
- [x] Live preview while open; one history entry per discrete control change
- [x] Dark-mode tokens

## 2.6 Right-click context menu

- [x] `src/interaction/context-menu.js` + menu element in `#overlay-ui`
- [x] Suppress native `contextmenu` on `#canvas-root`
- [x] Node menu: Edit, Add child, Add sibling, Delete, Collapse/Expand, Pin/Unpin, Shape ▸, Color…, Insert image… `(D2)`
- [x] Canvas menu: New node here, Paste `(D2)`, Auto-layout ▸ (Tree/Radial), Zoom to fit
- [x] `Escape` / outside-click dismiss; reposition to stay on-screen
- [x] Dark-mode tokens

## 2.7 Multiple shapes (D1)

- [x] `src/model/validate.js` — add new values to the `SHAPES` set (additive, no version bump)
- [x] `src/model/schema.js` — document new allowed shape values (no factory change needed)
- [x] `nodes.css` — CSS-native `ellipse` (`border-radius:50%`) alongside rounded/pill/rect
- [x] `src/render/node-pool.js` — per-node inline SVG background layer for `diamond/hexagon/parallelogram/cloud`, rebuilt only on shape/size change
- [x] `src/render/measure.js` — `measureText(text, fontSize, shape)` with per-shape padding so text fits the inscribed rect
- [x] `src/io/export-svg.js` — emit correct SVG primitive/path per shape
- [x] Verify PNG export inherits shapes correctly
- [x] `fixtures/shapes.mindmap.json` — one node per shape
- [x] Round-trip byte-identical for `shapes.mindmap.json`
- [x] `validate.test.js` — new shape values accepted

## 2.8 Image imports (D2)

### Schema / migration
- [x] `src/model/schema.js` — `CURRENT_VERSION = 2`; `createNode` defaults `image` to `undefined`
- [x] Define `node.image = { src, fit, natural }` shape
- [x] `src/model/migrate.js` — add v1→v2 migration (identity + version bump) at index 0
- [x] `src/model/validate.js` — validate `image` when present (`src` starts `data:image/`, `fit` ∈ cover/contain, `natural` numeric); absent is valid
- [x] `src/io/export-json.js` — add `image` to `NODE_KEYS` + `IMAGE_KEYS` sub-order
- [x] `fixtures/legacy-v1.json` — retained v1 fixture *(named without the `.mindmap.json` suffix so the roundtrip/validate globs skip it)*
- [x] `test/migrate.test.js` — v1 fixture migrates to v2 and validates

### Import pipeline
- [x] `src/io/import-image.js` — file → offscreen canvas downscale (cap longest edge) → re-encode (WebP/JPEG) → data URL + `natural`
- [x] Toolbar / context-menu "Insert image…" file picker
- [x] Drag-drop a file onto canvas → image node at drop world-point
- [x] Paste image from clipboard → image node
- [x] Reject non-image files
- [x] `insertImageNodeCommand(parentId, position, image)` in `src/commands.js` — one undoable step

### Render / export
- [x] `src/render/node-pool.js` — `<img>`/background layer with `object-fit`, diffed on `image.src`
- [x] Node sized to image aspect ratio (clamped); optional text caption
- [x] `src/io/export-svg.js` — emit `<image href="data:...">`
- [x] `src/io/export-png.js` — verify data-URL images load and PNG rasterizes (no taint)
- [x] `src/io/export-md.js` — image node → `![alt]`/placeholder + caption
- [x] `fixtures/images.mindmap.json` — tiny data-URL image
- [x] Round-trip byte-identical for `images.mindmap.json`

### Safety / perf
- [x] Only `data:` URLs; no remote fetch
- [x] Soft warning when doc/image weight passes a threshold
- [x] Confirm autosave stays `< 50ms` with images present

## 2.9 Performance pass (exit gate)

- [x] `test/gen-fixtures.mjs` — generate `500-nodes` and `2000-nodes` fixtures
- [x] Browser test: scripted pan/zoom, median frame time `< 16ms` at 500 nodes (culling on)
- [x] Browser test: import of 2000-node file `< 1s`
- [x] Confirm one `style.transform` write per frame during pan *(by design: pointer.js writes `transform` directly in one rAF and commits to the store only on `pointerup`; the store sweep is bypassed during active pan)*
- [x] Minimap redraw acceptable at 2000 nodes *(rAF-throttled; skipped when hidden)*

## 2.10 Trackpad & touch

- [x] Two-finger trackpad pan (shift+wheel horizontal; pinch via `ctrlKey` → zoom)
- [x] Pinch-zoom cursor anchoring *(implemented via `zoomAt` about the gesture midpoint; not device-verified — no touch hardware in this environment)*
- [x] Touch: 1-finger pan/node-drag (Pointer Events), 2-finger pinch zoom, double-tap edit (dblclick) *(code-complete; basic support per §1.2 non-goal — not device-verified)*
- [x] Prevent mobile double-tap-zoom and long-press callout on nodes (`touch-action: none`, `user-select: none`)

## 2.11 Empty-state onboarding

- [x] Dismissible empty-state card when doc has only default root
- [x] Quick actions: add node, import Markdown, start template
- [x] Persist dismissed state in IndexedDB

---

## Cross-cutting verification

- [x] `node --test` green including new validate / migrate / roundtrip / search cases
- [x] Browser tests green including frame-time + image/SVG export assertions
- [x] `canvas_todo.md` P7 boxes updated to match reality
- [x] `README.md` status section updated (P7 done; shapes + images noted)
- [x] §10 performance budget met at 500 nodes with culling on
- [x] Schema still constructed only via factories; `validate.js` still runs on every load path
