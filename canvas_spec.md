# Canvas Mind Map — Technical Specification

**Version:** 2.0
**Status:** Decisions closed; ready for implementation
**Scope:** Single-user, local-first, infinite-canvas mind-mapping tool with full import/export.

**Hard constraints (settled):**

- No collaboration, no accounts, no server.
- No framework. Vanilla JavaScript, DOM APIs only.
- No TypeScript.
- **No build step.** Source files are served as-is and run directly in the browser.
- One document open at a time.
- Deleting a node deletes its descendants; undo restores the entire subtree.
- Packaging: static web.

---

## 1. Goals and Non-Goals

### 1.1 Goals

- Infinite pan/zoom canvas with a hierarchical mind-map model.
- Keyboard-first node creation and navigation (Tab/Enter driven).
- Durable local persistence with no data loss on crash or reload.
- Lossless export/import via a versioned JSON schema.
- Lossy but useful export to SVG, PNG, and Markdown outline.
- Runs from a static file server with zero tooling between editor and browser.

### 1.2 Non-Goals

- Real-time collaboration, presence, CRDTs.
- Accounts, authentication, cloud sync.
- Freeform drawing, shapes, images on canvas.
- Mobile-optimized touch UX (basic touch support only).
- Plugin system.
- WebGPU/canvas rendering. Explicitly rejected — see §3.3.

### 1.3 Success Criteria

- 500-node map pans and zooms at 60fps on a mid-range laptop.
- A map exported, cleared, and re-imported re-exports byte-identically.
- Creating 20 nodes requires zero mouse usage.
- Cold load to interactive canvas under 1.0s (no bundle to parse).
- Editing a source file and hitting reload shows the change. No intermediate step, ever.

---

## 2. Backend Evaluation

**Decision: no backend.**

| Capability | Client-only viable? | Mechanism |
|---|---|---|
| Save / load documents | Yes | File System Access API; fallback blob download + file input |
| Autosave / crash recovery | Yes | IndexedDB |
| Export JSON / SVG / PNG / MD | Yes | In-browser serialization and canvas rasterization |
| Undo / redo history | Yes | In-memory command stack |
| Multi-device sync | No | Requires server, OR user saves into a synced folder |
| Shareable read-only links | Partial | Compressed map in URL hash for small maps only |
| Multi-user editing | No | Out of scope |
| LLM features with hidden API key | No | Would require a proxy; v1 uses a user-supplied local key |

**Deferred-backend triggers.** Introduce a backend only when one of these becomes a hard requirement:

1. Sharing maps with people who do not have the file.
2. Hiding an API key from the client.
3. Sync that must work without the user managing files.

If that day comes, the v1 JSON schema is already the wire format. Nothing about the client needs rewriting.

---

## 3. Architecture

### 3.1 Zero-Build Stack

Everything is native browser capability. There is no compiler, bundler, transpiler, or dev server requirement.

| Concern | Approach |
|---|---|
| Modules | Native ES modules (`<script type="module">`), relative paths, explicit `.js` extensions |
| Types | None. Runtime validation carries the load (§4.3) |
| Templating | `<template>` elements + `cloneNode(true)`, or DOM factory functions |
| Styling | Plain CSS with custom properties. No preprocessor |
| State | Hand-rolled store (§5.1), ~40 lines |
| Rendering | Hand-rolled keyed node pool (§5.3), ~80 lines |
| Undo | Hand-rolled command stack (§5.4), ~50 lines |
| Dev server | Any static server (`python3 -m http.server`, `npx serve`, VS Code Live Server). Required only because ES modules are blocked on `file://` |
| Deploy | Copy the directory to any static host |

### 3.2 Dependencies

**Policy: vendor, don't install.** Third-party code lives as pinned, human-readable ESM files under `/vendor/`, committed to the repo. No `node_modules`, no `package.json` required, no CDN dependency at runtime.

| Dependency | Necessity | Decision |
|---|---|---|
| `idb-keyval` | Low — IndexedDB wrapper, ~100 lines | **Hand-roll it.** You need three operations (`get`, `set`, `keys`) against one object store. Writing it removes a dependency and demystifies IndexedDB |
| `d3-hierarchy` | Medium — tree/radial layout | **Vendor the ESM build.** Tidy-tree layout (Reingold–Tilford) is genuinely fiddly to get right; not worth reimplementing |
| `nanoid` | None | **Hand-roll.** `crypto.randomUUID()` is native, or a 12-char base62 from `crypto.getRandomValues` |
| `lz-string` | None in v1 | Skip. Only needed for URL-hash sharing, which is deferred |

Net external dependency count: **one file**.

An **import map** in `index.html` keeps import specifiers clean without a bundler:

```html
<script type="importmap">
{ "imports": { "d3-hierarchy": "./vendor/d3-hierarchy.v3.1.2.js" } }
</script>
```

### 3.3 Rendering Model

**DOM + SVG. Not canvas, not WebGPU.**

Rationale for the record: this application is text-bound. GPU rendering would require an SDF glyph atlas before drawing a single label, would still need a DOM overlay for text editing (two coordinate systems to keep in sync), and would forfeit native hit-testing, focus, IME, selection, copy/paste, and accessibility. The performance case does not exist at a few hundred text boxes — GPU rendering pays off past ~50k primitives.

Three layers sharing one transform:

```
#canvas-root                     // captures wheel/pointer, overflow: hidden
  #grid                          // CSS dot grid; background-size/position from viewport
  #transform-layer               // transform: translate(px, py) scale(z)
    <svg id="edge-layer">        // single SVG, absolutely positioned
    #node-layer                  // absolutely positioned node divs
  #overlay-ui                    // toolbar, minimap, search — NOT transformed
```

**Rule:** exactly one element carries the transform. Nodes are positioned in world coordinates and never compute their own screen position.

**Why this beats the framework version:** during pan and zoom you mutate exactly one element's `style.transform`. No diff pass, no reconciler, no virtual DOM. This is the single hottest path in the app and it costs one property write per frame.

### 3.4 Directory Layout

```
/
  index.html
  /css
    app.css
    canvas.css
    nodes.css
  /src
    main.js               // bootstrap, wiring
    store.js              // §5.1
    commands.js           // §5.4 command stack + command definitions
    /model
      schema.js           // constants, defaults, factory functions
      validate.js         // §4.3
      migrate.js          // §4.4
      tree.js             // traversal, descendants, reparent, invariant checks
    /render
      viewport.js         // §3.5 coordinate math
      node-pool.js        // §5.3
      edge-layer.js       // §7.3
      grid.js
      measure.js          // §6.3 text measurement
    /interaction
      pointer.js          // pan, zoom, drag, marquee
      keyboard.js         // §6.2 keymap
      selection.js
    /layout
      radial.js
      horizontal.js
    /io
      idb.js              // hand-rolled IndexedDB wrapper
      autosave.js         // §8.1
      files.js            // §8.2 two-tier save/open
      export-json.js
      export-svg.js
      export-png.js
      export-md.js
      import-md.js
  /vendor
    d3-hierarchy.v3.1.2.js
  /test
    index.html            // browser test runner
    *.test.js
  /fixtures
    *.mindmap.json
```

### 3.5 Coordinate System

World space is unbounded, y-down, origin arbitrary. Viewport state is `{ x, y, zoom }` where `x, y` is the screen-space translation of the world origin.

```js
// src/render/viewport.js

export function screenToWorld(p, vp) {
  return { x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom };
}

export function worldToScreen(p, vp) {
  return { x: p.x * vp.zoom + vp.x, y: p.y * vp.zoom + vp.y };
}

// Cursor-anchored zoom: the world point under the cursor stays put.
export function zoomAt(vp, cursor, nextZoom) {
  const z = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
  const w = screenToWorld(cursor, vp);
  return { zoom: z, x: cursor.x - w.x * z, y: cursor.y - w.y * z };
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4.0;
```

Zoom steps multiplicatively (`zoom * Math.pow(1.0015, -deltaY)`), never additively.

**Drag correction:** every pointer delta applied to a world object is divided by `zoom`. This is the second most common source of "feels broken" bugs after zoom anchoring.

---

## 4. Data Model

### 4.1 Schema (v1)

The document is a plain JSON-serializable object. No classes, no prototypes, no `Map`/`Set` in persisted state.

```js
/*
MindMapDocument {
  schema:     "mindmap"          // literal, guards against foreign JSON
  version:    1                  // integer, monotonic
  id:         string             // 12-char id
  title:      string
  createdAt:  string             // ISO 8601
  updatedAt:  string             // ISO 8601
  viewport:   { x, y, zoom }
  rootId:     string
  nodes:      MindMapNode[]
  edges:      MindMapEdge[]
  meta:       object             // forward-compat escape hatch, preserved verbatim
}

MindMapNode {
  id:         string
  parentId:   string | null      // null only for root
  position:   { x, y }           // world coords, top-left of node box
  size:       { width, height }  // cached measurement, recomputable
  text:       string             // plain text, \n permitted
  collapsed:  boolean            // hides descendants
  pinned:     boolean            // excluded from auto-layout
  style:      NodeStyle
}

NodeStyle {
  fill:       string | undefined
  stroke:     string | undefined
  textColor:  string | undefined
  shape:      "rounded" | "pill" | "rect" | "none"
  fontSize:   number | undefined
}

MindMapEdge {
  id:         string
  source:     string
  target:     string
  kind:       "hierarchy" | "link"
  label:      string | undefined
}
*/
```

Factory functions in `src/model/schema.js` (`createDocument`, `createNode`, `createEdge`) are the **only** places these shapes are constructed. This is how you get schema consistency without a type system.

### 4.2 Invariants

1. Exactly one node has `parentId === null`, and its id equals `rootId`.
2. Every non-root node has a matching `hierarchy` edge from its parent.
3. The `hierarchy` edge set forms a tree — no cycles, no orphans, no duplicate parents.
4. `link` edges may form arbitrary graphs and are ignored by layout and by delete cascade.
5. `size` is a cache. Dropping it must never lose information.
6. Unknown keys — top-level and inside `meta` — are preserved on import and re-emitted on export.

### 4.3 Runtime Validation

With no compiler, `validate.js` is the only guard between a malformed document and a broken renderer. It is load-bearing and must be treated as such.

```js
// src/model/validate.js
// Returns { ok: true, doc } or { ok: false, errors: string[] }
export function validateDocument(input) { /* ... */ }
```

Requirements:

- **Structural checks** — every field present with the right primitive type; no coercion, no defaults silently applied to required fields.
- **Invariant checks** — all of §4.2, including a full tree walk to detect cycles and orphans.
- **Referential checks** — every edge endpoint resolves to an existing node.
- **Never throws.** Returns an error list. The caller decides whether to reject or recover.
- **Runs on every load path**: file import, Markdown import, *and* autosave restore. Autosave records can be corrupted by an interrupted write, so restore is not a trusted path.

Optional but recommended: a `DEV` flag that re-runs invariant checks after every mutation. Cheap at this scale, and it turns a class of silent corruption bugs into immediate loud failures.

### 4.4 Versioning and Migration

- `version` is a monotonically increasing integer.
- `migrate.js` exports an ordered array of migration functions. `migrate(doc)` applies each step whose index is `>= doc.version` in sequence.
- A document with a version **higher** than `CURRENT_VERSION` is rejected outright with a clear message. Never partially parsed.
- Every migration ships with a fixture of the prior version in `/fixtures` and a test asserting the migrated result.

---

## 5. State, Rendering, and Undo

These three modules replace what a framework would have provided. They are specified concretely because they are the load-bearing structure of the app.

### 5.1 Store

```js
// src/store.js

const listeners = new Set();

let state = {
  doc: null,              // MindMapDocument — the undoable core
  selection: new Set(),   // node ids
  editingId: null,
  viewport: { x: 0, y: 0, zoom: 1 },   // NOT undoable
  interaction: null,      // transient: { type: 'drag'|'pan'|'marquee', ... }
  dirty: false,
};

export function getState() { return state; }

export function setState(patch) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn(state);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
```

That is the entire state layer. Notes:

- **Mutation discipline:** `doc` is treated as immutable. Mutating actions produce a new `doc` object with new arrays for changed collections. This is what makes the command stack's snapshot strategy sound.
- **Undo scope is `doc` only.** Viewport, selection, and interaction changes never enter history — undoing a pan is universally hated.
- **No batching in v1.** At this scale a synchronous listener sweep is fine. If profiling shows redundant renders, coalesce notifications into a `requestAnimationFrame`.

### 5.2 Render Loop

Subscribers are thin and specialized. Each owns one part of the DOM and reads only what it needs.

```js
subscribe(renderNodes);     // node-pool.js
subscribe(renderEdges);     // edge-layer.js
subscribe(renderViewport);  // one transform write
subscribe(renderGrid);
subscribe(renderOverlay);
```

`renderViewport` is deliberately separate and trivial:

```js
function renderViewport({ viewport: vp }) {
  transformLayer.style.transform =
    `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`;
}
```

**Fast path:** during active pan, zoom, and drag, `pointer.js` writes directly to `style.transform` inside a `requestAnimationFrame` and bypasses the store entirely. State is committed once on `pointerup`. This is what keeps the hottest interaction at one property write per frame.

### 5.3 Keyed Node Pool

The hand-rolled reconciler. It diffs the node id set and reuses DOM elements.

```js
// src/render/node-pool.js

const pool = new Map();   // id -> HTMLElement

export function renderNodes({ doc, selection, editingId, viewport }) {
  const visible = visibleNodes(doc, viewport);   // §10 culling; identity fn until ~300 nodes
  const seen = new Set();

  for (const node of visible) {
    seen.add(node.id);
    let el = pool.get(node.id);
    if (!el) {
      el = createNodeElement(node);
      pool.set(node.id, el);
      nodeLayer.appendChild(el);
    }
    updateNodeElement(el, node, selection.has(node.id), editingId === node.id);
  }

  for (const [id, el] of pool) {
    if (!seen.has(id)) { el.remove(); pool.delete(id); }
  }
}
```

`updateNodeElement` writes only what changed — compare against a small `_last` record stashed on the element to avoid redundant style writes. Position is applied as `transform: translate(x, y)`, never `left`/`top`, to stay off the layout path.

### 5.4 Command Stack

Undo is explicit commands rather than automatic snapshots. This forces the granularity rules to be a design decision rather than an emergent accident.

```js
// src/commands.js

const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 200;

// A command is { label, do(doc) -> doc, undo(doc) -> doc }
export function execute(command) {
  const next = command.do(getState().doc);
  undoStack.push(command);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
  setState({ doc: next, dirty: true });
}

export function undo() {
  const c = undoStack.pop();
  if (!c) return;
  setState({ doc: c.undo(getState().doc), dirty: true });
  redoStack.push(c);
}

export function redo() {
  const c = redoStack.pop();
  if (!c) return;
  setState({ doc: c.do(getState().doc), dirty: true });
  undoStack.push(c);
}
```

**Snapshot vs. inverse:** for small, well-understood mutations (move, rename), write a true inverse. For structurally complex ones (delete subtree, auto-layout), capture the affected slice in the command's closure and restore it — simpler and less bug-prone than deriving an inverse.

**Granularity — one history entry per completed gesture:**

| Gesture | Entries |
|---|---|
| Drag a node from A to B | 1, pushed on `pointerup` |
| Type "hello" into a node | 1, pushed on commit (blur/Enter), not per keystroke |
| Tab to create a child | 1 |
| Delete 5 selected nodes and their subtrees | 1 |
| Auto-layout | 1 |

**Delete command (settled decision):**

```js
export function deleteSubtreeCommand(rootIds) {
  let removedNodes, removedEdges, removedIndices;  // captured on first do()
  return {
    label: 'Delete',
    do(doc) { /* collect descendants, splice out nodes + all incident edges */ },
    undo(doc) { /* reinsert nodes and edges at original indices */ },
  };
}
```

Undo restores the **entire subtree** — nodes, hierarchy edges, and any `link` edges that pointed into the deleted region — in a single step, at their original array positions so re-export stays stable. Confirmation prompt when the cascade exceeds 5 nodes.

---

## 6. Interaction Specification

### 6.1 Pointer

| Input | Action |
|---|---|
| Wheel | Zoom, anchored at cursor |
| Shift + wheel | Horizontal pan |
| Middle-drag, or Space + drag | Pan |
| Left-drag on empty canvas | Marquee select |
| Left-drag on node | Move node (Alt: move subtree with it) |
| Click node | Select (replace) |
| Shift/Cmd + click node | Toggle in selection |
| Double-click node | Enter text edit |
| Double-click empty canvas | Create detached node at that point |
| Click collapse handle | Toggle subtree collapse |

Use **Pointer Events** (`pointerdown`/`pointermove`/`pointerup`) with `setPointerCapture`, not mouse events. One code path covers mouse, trackpad, pen, and basic touch.

**Wheel handling:** listen with `{ passive: false }` and call `preventDefault()` to stop browser page zoom. Distinguish trackpad pinch from scroll via `event.ctrlKey` (set by browsers for pinch gestures).

### 6.2 Keyboard

| Key | Action |
|---|---|
| `Tab` | Create child of selected node, select it, enter edit mode |
| `Enter` | Create sibling below selected node, enter edit mode |
| `Enter` (editing) | Commit text, exit edit |
| `Shift+Enter` (editing) | Newline within node |
| `Escape` (editing) | Revert text, exit edit |
| `F2` / `Space` | Enter edit mode on selected node |
| `Delete` / `Backspace` | Delete selection and descendants |
| Arrow keys | Navigate parent / child / sibling |
| `Cmd/Ctrl + Z` / `Shift+Z` | Undo / redo |
| `Cmd/Ctrl + A` | Select all |
| `Cmd/Ctrl + S` | Save to file |
| `Cmd/Ctrl + O` | Open file |
| `Cmd/Ctrl + 0` | Reset zoom to 1.0 |
| `Cmd/Ctrl + 1` | Zoom to fit all nodes |
| `Cmd/Ctrl + F` | Search nodes |
| `L` | Run auto-layout |

Arrow navigation follows the visual tree: `Left` = parent (or previous sibling in left-side subtrees), `Right` = first child, `Up`/`Down` = previous/next sibling.

`Tab` must be `preventDefault`ed at the document level or the browser will move focus out of the canvas.

### 6.3 Text Editing

- Editing uses an auto-growing `<textarea>` (or `contenteditable` div) positioned over the node's screen rect and re-positioned on viewport change.
- Node size auto-fits content: measure via a hidden offscreen element with identical computed typography. Width clamped to `[80, 320]`px, text wraps, height grows.
- Measure on **commit** and on `document.fonts.ready` — never per keystroke.
- The measuring element must be in the document (not `display: none`) to get real metrics: position it offscreen with `position: absolute; visibility: hidden; white-space: pre-wrap`.

---

## 7. Layout

### 7.1 Manual-First Policy

Node positions are authored data. Auto-layout is an explicit user command that overwrites positions in a single undoable step — never an implicit background process. Nodes with `pinned: true` are excluded and treated as fixed.

### 7.2 Algorithms

- **Radial** — root at center, children allocated angular sectors proportional to subtree leaf count.
- **Horizontal tree** — classic mind-map form; depth-1 children alternate sides to balance width.

Both derive from `d3-hierarchy`'s tree/cluster layouts, with a post-pass mapping layout coordinates into world space anchored on the root's *current* position, so the map does not jump under the user.

### 7.3 Edge Geometry

- `hierarchy` edges: cubic bezier from parent side anchor to child side anchor, control points offset horizontally by `0.4 * dx`.
- `link` edges: dashed, distinct stroke, rendered beneath hierarchy edges.
- Edges are computed from node rects at render time and **never persisted** as geometry.
- The edge layer is a single `<svg>` whose `<path>` elements are pooled by edge id using the same diff approach as §5.3.

---

## 8. Persistence

### 8.1 Autosave

- Debounced 800ms after any `doc` mutation.
- Writes to IndexedDB under `mindmap:autosave:<docId>`, plus a `mindmap:lastOpened` pointer.
- Boot: restore last autosave → **run `validateDocument`** → on failure, preserve the blob under `mindmap:recovery:<timestamp>` and open a new empty document with a non-blocking notice.
- Ring buffer retains the last 5 autosave snapshots for manual recovery.
- `idb.js` is hand-rolled: one database, one object store, `get`/`set`/`del`/`keys` wrapped in promises. Roughly 60 lines.

### 8.2 File Save / Open

**Tier 1 — File System Access API** (Chromium): `showSaveFilePicker` / `showOpenFilePicker` with a `.mindmap.json` extension. Persist the `FileSystemFileHandle` in IndexedDB so `Cmd+S` re-saves in place with no dialog. Re-request permission via `queryPermission`/`requestPermission` on a later session.

**Tier 2 — Fallback** (Firefox/Safari): `Blob` + anchor download for save; hidden `<input type="file">` for open. `Cmd+S` always downloads a fresh copy.

Feature-detect at boot (`'showSaveFilePicker' in window`) and adapt UI copy ("Save" vs "Download").

### 8.3 Dirty State

Track `dirty` on every doc mutation; clear on successful **file** save. Register a `beforeunload` warning while dirty. Autosave does not clear `dirty` — the file on disk is the source of truth for that flag.

---

## 9. Import / Export

### 9.1 Export Formats

| Format | Fidelity | Implementation |
|---|---|---|
| `.mindmap.json` | Lossless | `JSON.stringify` with a **stable key order** — serialize via an explicit field-ordered writer, not raw object iteration, so round-trip output is deterministic |
| `.svg` | Visual | Build a standalone SVG from the node/edge model. Do **not** serialize the live DOM. Emit text with an explicit font-family fallback stack |
| `.png` | Visual, raster | Render the generated SVG into an offscreen `<canvas>` via a `Blob` URL + `Image`, at 2x device scale, then `toBlob()` |
| `.md` | Structural | Depth-first walk of the hierarchy emitting nested `-` bullets; `link` edges appended as a reference section |

Visual exports use a bounding box of all nodes plus 40px padding and respect current theme colors.

### 9.2 Import Formats

| Format | Behavior |
|---|---|
| `.mindmap.json` | Validate → migrate → validate again → load. Reject with a diagnostic list on failure |
| `.md` | Parse indented bullet lists into a tree; indent width auto-detected; first `#` heading becomes the title, else the first bullet becomes root. Positions unset, so auto-layout runs immediately on import |
| `.mm` (FreeMind) | Deferred past v1 |

Import always creates a **new document**. It never merges into the current one.

### 9.3 Round-Trip Guarantee

Export → import → export must produce identical JSON. Enforced by an automated test over fixtures covering: empty map, single node, deep chain, wide fan-out, unicode and emoji text, cross-links, collapsed subtrees, pinned nodes, and unknown `meta` keys.

This is the reason for the stable-key-order writer in §9.1.

---

## 10. Performance Budget

| Metric | Target |
|---|---|
| Pan/zoom frame time | < 16ms at 500 nodes |
| Node drag frame time | < 16ms |
| Cold load to interactive | < 1.0s |
| Autosave write | < 50ms, off the critical path |
| Import of 2000-node file | < 1s |

**Techniques, applied only when measurement demands:**

- **Fast-path transforms during interaction** (§5.2) — this alone covers the pan/zoom budget.
- **Viewport culling** — `visibleNodes()` filters to nodes whose world rect intersects the visible world rect plus a margin. Introduce at ~300 nodes; until then it returns everything.
- `will-change: transform` on `#transform-layer`; `contain: layout style` on node elements.
- Position nodes with `transform`, never `left`/`top`.
- Skip redundant DOM writes by diffing against a `_last` record on each pooled element.

Zero-build gives you a free win here: no bundle to download and parse. First paint is HTML + CSS; modules stream in parallel.

---

## 11. Phase Plan and Dependencies

### 11.1 Dependency Graph

```
P0 Coordinate Spike
      |
      v
P1 Canvas Core + Store  -->  P2 Node Model & Pool  -->  P3 Editing, Selection, Undo
                                      |                          |
                                      |                          +--> P4 Hierarchy & Layout
                                      |                          |
                                      +--------------------------+--> P5 Persistence
                                                                            |
                                                                            v
                                                                     P6 Import/Export
                                                                            |
                                                                            v
                                                                       P7 Polish
                                                                            |
                                                                            v
                                                                  P8 Optional: LLM Assist
```

### 11.2 Phases

---

**P0 — Coordinate Spike**
*Depends on: nothing. Estimate: 0.5 day.*

A single HTML file plus one module: dot grid, three static boxes, `screenToWorld`, `worldToScreen`, `zoomAt`, wheel zoom, drag pan.

Exit criteria:
- The world point under the cursor is stationary during zoom at every zoom level.
- Panning is 1:1 with cursor movement regardless of zoom.
- Tests for the three coordinate functions including round-trip identity.

*Do not merge this into P1.* Coordinate bugs found after nodes and edges exist cost several times more to isolate.

---

**P1 — Canvas Core + Store**
*Depends on: P0. Estimate: 2.5 days.*

Scope: directory structure per §3.4, `store.js` (§5.1), subscriber wiring (§5.2), the three-layer DOM per §3.3, scaling grid, zoom clamping, zoom-to-fit, reset-zoom, minimal toolbar, import map and vendored `d3-hierarchy` in place.

Exit criteria:
- The grid stays visually continuous across the full zoom range.
- Viewport is single-source-of-truth; no module computes its own transform.
- Panning at 4x does not drift.
- Pan writes exactly one `style.transform` per frame (verify in a profile).

---

**P2 — Node Model & Node Pool**
*Depends on: P1. Estimate: 2.5 days.*

Scope: `schema.js` factories, `validate.js` (§4.3), `tree.js` traversal helpers, `node-pool.js` (§5.3), node CSS and style tokens, a 50-node fixture.

Exit criteria:
- The fixture renders correctly at all zoom levels.
- All §4.2 invariants enforced and tested, including cycle and orphan detection.
- Adding/removing a node reuses pooled elements — element identity is stable across renders (verify with a `WeakSet` in a test).
- No node module reads viewport state.

---

**P3 — Editing, Selection, Undo**
*Depends on: P2. Estimate: 3.5 days.*

Scope: `commands.js` (§5.4), pointer interaction (click, shift-click, marquee, drag with zoom-corrected deltas), inline text editing with auto-sizing (§6.3), delete-subtree command, the §6.2 keymap excluding layout and file operations.

Exit criteria:
- 20 nodes created and labeled with zero mouse input.
- Undo of a multi-node drag restores all positions in one step.
- Delete of a 30-node subtree undoes completely — nodes, hierarchy edges, and incident `link` edges — at original array indices.
- Undo never changes the viewport.
- Text measurement correct for wrapped, multi-line, and emoji content after a font swap.

---

**P4 — Hierarchy & Auto-Layout**
*Depends on: P3. Estimate: 2.5 days.*

Scope: `edge-layer.js` with pooled paths (§7.3), subtree collapse/expand, `link` edge creation, radial and horizontal layout commands, pinning, arrow-key tree navigation.

Exit criteria:
- Collapsing hides descendants and their edges, and survives save/load.
- Auto-layout is one undoable step and does not move the root.
- Layout of a 500-node tree completes in under 100ms.

---

**P5 — Persistence**
*Depends on: P3 (P4 not required — can run in parallel with P4). Estimate: 2 days.*

Scope: `idb.js`, autosave with ring buffer, boot restore with validation, corrupt-record recovery, File System Access tier + fallback, dirty tracking, `beforeunload`, `Cmd+S` / `Cmd+O`.

Exit criteria:
- Killing the tab mid-edit loses at most 800ms of work.
- Re-saving with a retained handle writes in place with no dialog on Chromium.
- A deliberately corrupted autosave record boots to an empty document without throwing, and the corrupt blob is retrievable.
- Save/open works in Firefox via the fallback tier.

---

**P6 — Import / Export**
*Depends on: P5. Estimate: 3 days.*

Scope: all formats in §9, the stable-key-order JSON writer, `migrate.js` scaffold with the v1 identity migration, the round-trip fixture suite.

Exit criteria:
- Round-trip guarantee (§9.3) passes on every fixture.
- SVG export opens correctly in a browser and in Figma.
- PNG export is crisp on a HiDPI display.
- Markdown export re-imports to a structurally identical tree.

*Do not defer this phase.* Export constrains the data model; discovering those constraints after P7 forces a migration on day one.

---

**P7 — Polish**
*Depends on: P6. Estimate: ongoing.*

Minimap, node search with jump-to, light/dark themes, node color palette, context menu, empty-state onboarding, trackpad/touch tuning, viewport culling if measurements require it.

Exit criteria: the §10 budget met at 500 nodes.

*This is where scope creep lives.* Treat the P6 exit as the MVP milestone and ship it before starting P7.

---

**P8 — Optional: LLM Assist**
*Depends on: P6. Estimate: 1–2 days.*

"Expand node into N subtopics," "summarize this branch," "suggest connections." User-supplied API key in IndexedDB, never bundled. Results insert as a single undoable command with generated nodes visually marked.

Exit criteria: the key never leaves local storage; every generation undoes in one step; offline failure degrades gracefully.

---

### 11.3 Sequencing Notes

- **P0 is non-negotiable** and cannot be folded into P1.
- **P5 can run in parallel with P4** once the schema is frozen at the end of P2. This is the only real parallelization opportunity for a solo build.
- **Freeze the schema at P2.** Everything downstream depends on it; changing it after P6 means writing a migration for your own dogfooding data.
- Zero-build adds ~1.5 days across P1–P2 versus a framework (store, node pool, command stack) and saves it back in P3 (no reconciler to fight) and P7 (no bundle-size or hydration work). Net roughly neutral, with substantially more control over the hot path.

**Total to MVP (P0–P6): approximately 16 focused days.**

---

## 12. Testing Strategy

No build step means no Jest/Vitest transform pipeline — which is fine, because both viable runners work with plain ESM out of the box.

**Option A — Node's built-in runner** (recommended for pure logic): `node --test test/` runs `.test.js` files with native ESM support and a built-in `assert`. Zero dependencies. Covers coordinate math, schema validation, tree operations, migrations, import/export.

**Option B — Browser test page** (required for DOM-dependent work): `/test/index.html` imports test modules directly and renders results. Needed for text measurement, node pool identity, pointer interaction, and IndexedDB.

| Layer | Runner | Approach |
|---|---|---|
| Coordinate math | Node | Unit + round-trip identity |
| Schema & invariants | Node | Malformed fixtures, cycle/orphan detection |
| Tree operations | Node | Descendant collection, delete cascade |
| Import/export round-trip | Node | Full fixture suite |
| Migrations | Node | One fixture per historical version |
| Text measurement | Browser | Wrapped, multi-line, emoji, post-font-load |
| Node pool | Browser | Element identity stability across renders |
| Interaction | Browser (or Playwright) | Create-via-keyboard, drag, undo, collapse, save/reload |
| Performance | Browser | 500/2000-node fixtures with frame-time assertions |

---

## 13. Risk Register

| Risk | Impact | Mitigation |
|---|---|---|
| Zoom-anchoring math errors | Feels broken everywhere; hard to trace | P0 spike with tests before any feature work |
| Undo granularity wrong | Rewrite of the mutation layer | §5.4 defines transaction boundaries up front |
| No static types → silent schema drift | Corrupted saved files | `validate.js` is load-bearing (§4.3); factory functions are the sole construction path; optional DEV-mode invariant checks after every mutation |
| Store mutated in place instead of replaced | Undo silently breaks | `Object.freeze` on `doc` in DEV mode; test asserting `doc` identity changes on mutation |
| Text measurement inconsistency across fonts/browsers | Node sizes shift after reload | Offscreen element with identical computed styles; re-measure on `document.fonts.ready` |
| File System Access API missing in Safari/Firefox | Degraded save UX | Tier-2 fallback (§8.2); feature-detect and adapt copy |
| DOM rendering hits a performance wall | Possible rewrite | Keep all node DOM behind `node-pool.js` so the strategy is swappable |
| Vendored dependency goes stale | Security/compat drift | Only one vendored file; pin version in the filename; review on any update |
| Scope creep into collaboration | Never ships | Backend triggers in §2; collaboration is an explicit non-goal |

---

## 14. Decisions (Closed)

| Decision | Resolution |
|---|---|
| Delete semantics | **Delete descendants.** Undo restores the full subtree — nodes, hierarchy edges, and incident `link` edges — in one step. Confirmation past 5 nodes |
| Framework | **None.** Vanilla JS, DOM APIs, hand-rolled store / node pool / command stack |
| Language | **JavaScript.** No TypeScript. Runtime validation replaces compile-time checking |
| Build step | **None.** Native ES modules served as-is; dependencies vendored |
| Rendering backend | **DOM + SVG.** Canvas and WebGPU rejected — see §3.3 |
| Multi-document | **One at a time**, file-based. No in-app document browser |
| Packaging | **Static web.** Tauri remains available later at zero cost to the codebase |
