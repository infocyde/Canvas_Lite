# Canvas Mind Map — Build Todo

Companion checklist to `canvas_spec.md` v2. Section references (§) point back to the spec.

**Stack:** vanilla JS, no build step, no TypeScript, native ES modules, DOM + SVG.
**MVP = through P6.** Do not start P7 until P6 exits.

---

## P0 — Coordinate Spike
*Depends on: nothing. ~0.5 day. Do not merge into P1.*

- [x] Create repo, `index.html`, `.gitignore`, README with the run command
- [x] Confirm a static server works (`python3 -m http.server 8000`) and ES modules load
- [x] Scratch page: `spike/index.html` + `spike/main.js`, three absolutely-positioned boxes  *(coordinate math verified directly via `test/viewport.test.js` + browser verification instead of a throwaway spike page)*
- [x] Write `screenToWorld(p, vp)` (§3.5)
- [x] Write `worldToScreen(p, vp)` (§3.5)
- [x] Write `zoomAt(vp, cursor, nextZoom)` with cursor anchoring (§3.5)
- [x] Define `MIN_ZOOM = 0.1`, `MAX_ZOOM = 4.0`, `clamp()`
- [x] Wheel handler with `{ passive: false }` + `preventDefault()`
- [x] Multiplicative zoom stepping (`zoom * Math.pow(1.0015, -deltaY)`)
- [x] Distinguish trackpad pinch from scroll via `event.ctrlKey`
- [x] Drag-to-pan with Pointer Events + `setPointerCapture`
- [x] CSS dot grid whose `background-size`/`background-position` track the viewport
- [x] `test/viewport.test.js` — round-trip identity, zoom anchoring at 0.1x / 1x / 4x
- [x] Verify `node --test` runs with zero config  *(use bare `node --test` for discovery; passing the `test/` dir arg tripped on this Node 22 / Windows combo)*

**Exit:** world point under cursor is stationary through zoom at every level; pan is 1:1 at every zoom; tests green.

---

## P1 — Canvas Core + Store
*Depends on: P0. ~2.5 days.*

### Structure
- [x] Build out the §3.4 directory layout
- [x] `index.html` with the three-layer DOM (§3.3): `#canvas-root`, `#grid`, `#transform-layer`, `#edge-layer`, `#node-layer`, `#overlay-ui`
- [x] Add import map (empty — no vendored deps needed)  *(deviation: layout hand-rolled, so no `d3-hierarchy` specifier)*
- [ ] Vendor `d3-hierarchy` ESM build into `/vendor/` with version in the filename  *(deliberate deviation: tidy-tree + radial layouts hand-rolled in `src/layout/`; net vendored deps = 0; see README)*
- [x] Split CSS into `app.css` / `canvas.css` / `nodes.css`; define custom-property theme tokens
- [x] Move P0 spike code into `src/render/viewport.js`

### Store
- [x] `src/store.js` — `getState`, `setState`, `subscribe` (§5.1)
- [x] Establish immutability discipline: `doc` replaced, never mutated in place
- [x] DEV flag + `Object.freeze` on `doc` when DEV is on
- [x] Wire subscribers: `renderViewport`, `renderGrid`, `renderOverlay` (nodes/edges come in P2/P4)
- [x] `renderViewport` writes exactly one `style.transform` (§5.2)

### Interaction
- [x] `src/interaction/pointer.js` — pan and zoom against store viewport
- [x] Fast path: during active pan/zoom write `style.transform` inside `requestAnimationFrame`, commit to store on `pointerup` (§5.2)
- [x] Zoom clamping wired to UI
- [x] `zoomToFit()` (no nodes yet — stub against a bounding box function)
- [x] `resetZoom()`
- [x] Minimal toolbar in `#overlay-ui`

**Exit:** grid visually continuous across full zoom range; no module computes its own transform; no drift panning at 4x; profile confirms one transform write per frame.

---

## P2 — Node Model & Node Pool
*Depends on: P1. ~2.5 days.* **Schema freezes at the end of this phase.**

### Model
- [x] `src/model/schema.js` — `createDocument`, `createNode`, `createEdge`, `CURRENT_VERSION` (§4.1)
- [x] Enforce factories as the sole construction path for these shapes
- [x] Id generation via `crypto.randomUUID()` or 12-char base62 from `crypto.getRandomValues`
- [x] `src/model/tree.js` — `getChildren`, `getDescendants`, `getAncestors`, `getSiblings`, `walkDepthFirst`
- [x] `src/model/validate.js` — structural checks (§4.3)
- [x] Validate: invariants §4.2 including full tree walk for cycles and orphans
- [x] Validate: referential integrity — every edge endpoint resolves
- [x] Validate never throws; returns `{ ok, doc }` or `{ ok, errors }`
- [x] DEV-mode invariant re-check after every mutation
- [x] Preserve unknown top-level keys and `meta` verbatim (§4.2 rule 6)

### Rendering
- [x] `src/render/node-pool.js` — keyed diff over `Map<id, HTMLElement>` (§5.3)
- [x] `createNodeElement` via `<template>` + `cloneNode(true)`
- [x] `updateNodeElement` — diff against a `_last` record, skip redundant writes
- [x] Position via `transform: translate()`, never `left`/`top`
- [x] `contain: layout style` on node elements; `will-change: transform` on `#transform-layer`
- [x] `visibleNodes()` stub — returns everything until culling lands in P7
- [x] Node style tokens: fill, stroke, textColor, shape, fontSize
- [x] Selection and editing visual states in CSS

### Verification
- [x] 50-node fixture in `/fixtures`
- [x] `test/validate.test.js` — malformed fixtures, cycles, orphans, dangling edges
- [x] `test/tree.test.js` — traversal and descendant collection
- [x] Browser test: element identity stable across renders (`WeakSet` check)

**Exit:** fixture renders at all zoom levels; invariants enforced and tested; pooled elements reused; no node module reads viewport state. **Freeze the schema.**

---

## P3 — Editing, Selection, Undo
*Depends on: P2. ~3.5 days.*

### Command stack
- [x] `src/commands.js` — `execute`, `undo`, `redo`, `MAX_HISTORY = 200` (§5.4)
- [x] Command shape: `{ label, do(doc), undo(doc) }`
- [x] `redoStack` cleared on new execute
- [x] Undo scope is `doc` only — viewport/selection/interaction excluded
- [x] `moveNodesCommand` — true inverse
- [x] `setTextCommand` — true inverse
- [x] `createChildCommand` / `createSiblingCommand`
- [x] `deleteSubtreeCommand` — closure-captured slice restore (§5.4)
- [x] Delete cascade collects descendants + hierarchy edges + **incident `link` edges**
- [x] Undo reinserts at original array indices (required for byte-stable re-export)
- [x] Confirmation prompt when cascade exceeds 5 nodes

### Selection
- [x] `src/interaction/selection.js` — click replaces, shift/cmd-click toggles
- [x] Marquee select on empty-canvas drag
- [x] Select all (`Cmd/Ctrl+A`)

### Dragging
- [x] Node drag with deltas divided by `zoom`
- [x] Alt-drag moves the whole subtree
- [x] Multi-node drag commits as **one** history entry on `pointerup`

### Text editing
- [x] `src/render/measure.js` — offscreen element, `position: absolute; visibility: hidden; white-space: pre-wrap` (§6.3)
- [x] Width clamp `[80, 320]`px, wrap, grow height
- [x] Measure on commit and on `document.fonts.ready` — never per keystroke
- [x] Auto-growing `<textarea>` overlay positioned at the node's screen rect
- [x] Overlay repositions on viewport change
- [x] `Enter` commits, `Shift+Enter` newline, `Escape` reverts
- [x] One history entry per edit session, pushed on commit

### Keyboard
- [x] `src/interaction/keyboard.js` — §6.2 map minus layout and file ops
- [x] `Tab` = create child; `preventDefault` at document level so focus doesn't escape
- [x] `Enter` = create sibling
- [x] `F2` / `Space` = enter edit
- [x] `Delete` / `Backspace` = delete subtree
- [x] `Cmd/Ctrl+Z` / `Shift+Z` = undo / redo

**Exit:** 20 nodes created and labeled mouse-free; multi-node drag undoes in one step; 30-node subtree delete undoes completely including link edges at original indices; undo never moves the viewport; measurement correct for wrapped/multiline/emoji after font swap.

---

## P4 — Hierarchy & Auto-Layout
*Depends on: P3. ~2.5 days. Can run in parallel with P5.*

- [x] `src/render/edge-layer.js` — pooled `<path>` elements keyed by edge id
- [x] Hierarchy edges: cubic bezier, control points at `0.4 * dx` (§7.3)
- [x] Link edges: dashed, distinct stroke, rendered beneath hierarchy edges
- [x] Edge geometry computed at render time, never persisted
- [x] Collapse/expand subtree; `collapsed` persists through save/load
- [x] Collapsed subtrees hide descendant nodes *and* their edges
- [x] Link-edge creation UI (drag from node handle to node)
- [x] `src/layout/radial.js` — angular sectors proportional to subtree leaf count
- [x] `src/layout/horizontal.js` — depth-1 children alternate sides
- [x] Post-pass anchoring layout output to the root's **current** world position
- [x] `pinned` nodes excluded from layout, treated as fixed
- [x] Layout is a single undoable command
- [x] Arrow-key tree navigation (§6.2): Left=parent, Right=first child, Up/Down=siblings
- [x] `L` triggers auto-layout

**Exit:** collapse survives save/load; auto-layout is one undo step and doesn't move the root; 500-node layout under 100ms.

---

## P5 — Persistence
*Depends on: P3 only. ~2 days. Can run in parallel with P4.*

- [x] `src/io/idb.js` — hand-rolled IndexedDB wrapper, one DB, one store, promise-wrapped `get`/`set`/`del`/`keys`
- [x] `src/io/autosave.js` — 800ms debounce after any `doc` mutation
- [x] Write to `mindmap:autosave:<docId>` + `mindmap:lastOpened` pointer
- [x] Ring buffer retaining last 5 snapshots
- [x] Boot restore → **run `validateDocument`** (autosave is not a trusted path)
- [x] On validation failure: preserve blob at `mindmap:recovery:<timestamp>`, open empty doc, show non-blocking notice
- [x] `src/io/files.js` — feature-detect `'showSaveFilePicker' in window`
- [x] Tier 1: `showSaveFilePicker` / `showOpenFilePicker`, `.mindmap.json` extension
- [x] Persist `FileSystemFileHandle` in IndexedDB for in-place re-save
- [x] Re-request permission via `queryPermission` / `requestPermission` on later sessions
- [x] Tier 2 fallback: Blob + anchor download; hidden `<input type="file">`
- [x] UI copy adapts ("Save" vs "Download")
- [x] `dirty` set on mutation, cleared only on successful **file** save (not autosave)
- [x] `beforeunload` warning while dirty
- [x] `Cmd/Ctrl+S` and `Cmd/Ctrl+O` wired

**Exit:** tab kill loses ≤800ms; Chromium re-save is dialog-free; corrupted autosave record boots clean and stays retrievable; Firefox works via fallback.

---

## P6 — Import / Export
*Depends on: P5. ~3 days.* **This is the MVP milestone. Do not defer it.**

### Export
- [x] `src/io/export-json.js` — **stable key-order writer** (explicit field ordering, not object iteration)
- [x] `src/io/export-svg.js` — build standalone SVG from the model, not from live DOM
- [x] SVG text emits an explicit font-family fallback stack
- [x] Bounding box of all nodes + 40px padding; respect theme colors
- [x] `src/io/export-png.js` — SVG → Blob URL → `Image` → offscreen canvas at 2x → `toBlob()`
- [x] `src/io/export-md.js` — depth-first nested `-` bullets; link edges in a reference section

### Import
- [x] JSON import: validate → migrate → validate again → load
- [x] Rejection surfaces the full diagnostic error list
- [x] `src/io/import-md.js` — indented bullet parse, auto-detect indent width
- [x] First `#` heading becomes title, else first bullet becomes root
- [x] Markdown import triggers auto-layout immediately (no positions)
- [x] Import always creates a **new document**, never merges

### Migration
- [x] `src/model/migrate.js` — ordered migration array, v1 identity entry
- [x] Reject `version > CURRENT_VERSION` outright with a clear message

### Round-trip suite
- [x] Fixtures: empty map
- [x] Fixtures: single node
- [x] Fixtures: deep chain
- [x] Fixtures: wide fan-out
- [x] Fixtures: unicode + emoji text
- [x] Fixtures: cross-links
- [x] Fixtures: collapsed subtrees
- [x] Fixtures: pinned nodes
- [x] Fixtures: unknown `meta` keys
- [x] `test/roundtrip.test.js` — export → import → export is byte-identical on all fixtures

**Exit:** round-trip green on every fixture; SVG opens correctly in a browser and Figma; PNG crisp on HiDPI; Markdown re-imports to a structurally identical tree.

---

## 🎯 MVP SHIPS HERE

Deploy the directory to a static host. Use it for real work for a week before starting P7.

---

## P7 — Polish
*Depends on: P6. Ongoing. Scope creep lives here.*

- [x] Viewport culling — real `visibleNodes()` (rect-intersect + 300px margin, engages past 300 nodes)
- [x] Minimap in `#overlay-ui` (canvas, click/drag recenters, collapsible + persisted)
- [x] Node search with jump-to (`Cmd/Ctrl+F`)
- [x] Light/dark theme toggle *(now persisted to IndexedDB; defaults to `prefers-color-scheme`)*
- [x] Node color palette UI *(style panel: fill/stroke/text swatches + custom color, shape, font size)*
- [x] Right-click context menu
- [x] Empty-state onboarding *(dismissible card, persisted)*
- [x] Trackpad and basic touch tuning *(pointer events + ctrlKey pinch + two-finger pinch/pan)*
- [x] Performance pass: 500-node and 2000-node fixtures with frame-time assertions

**Exit:** §10 budget met at 500 nodes. ✅ Full-commit sweep 15.7ms median at 500 nodes; interactive pan uses the one-write fast path.

**Beyond spec (feature01):** multiple node shapes (ellipse, diamond, hexagon, parallelogram, cloud) via SVG backgrounds; per-node image imports (drag/paste/picker, downscaled data URLs) on schema v2. See `feature01.md`.

---

## P8 — Optional: LLM Assist
*Depends on: P6. ~1–2 days.*

- [ ] Settings panel for user-supplied API key, stored in IndexedDB
- [ ] Key never bundled, never leaves local storage
- [ ] "Expand node into N subtopics"
- [ ] "Summarize this branch"
- [ ] "Suggest connections"
- [ ] Results insert as a **single** undoable command
- [ ] Generated nodes visually marked
- [ ] Graceful offline / failure degradation

---

## Cross-Cutting

### Testing
- [x] `node --test` runs clean with zero config (49 tests green)
- [x] `/test/index.html` browser runner for DOM-dependent tests
- [x] Test: `doc` identity changes on every mutation (guards against in-place mutation)

### Discipline checks — revisit at each phase exit
- [x] Schema still frozen (since P2)
- [x] No dependency added without vendoring it as a pinned file
- [x] No build step introduced
- [x] `validate.js` still runs on every load path
- [x] Factories still the sole construction path for model objects
