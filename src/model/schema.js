// src/model/schema.js
// §4.1 Schema factories. These are the ONLY places document shapes are
// constructed — this is how schema consistency is achieved without a type
// system (§4.1, risk register §13).

export const SCHEMA_ID = 'mindmap';
export const CURRENT_VERSION = 2;

// Allowed node shapes (§2.7 / feature01). `rounded/pill/rect/ellipse` render via
// CSS border-radius; the polygonal shapes render via a per-node SVG background.
export const SHAPES = Object.freeze([
  'rounded', 'pill', 'rect', 'ellipse', 'diamond', 'hexagon', 'parallelogram', 'cloud', 'none',
]);
// Shapes drawn with an inline SVG background layer rather than CSS border-radius.
export const POLY_SHAPES = Object.freeze(['diamond', 'hexagon', 'parallelogram', 'cloud']);
export const IMAGE_FITS = Object.freeze(['cover', 'contain']);

// 12-char base62 id from crypto.getRandomValues, with randomUUID fallback.
const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function genId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 12; i++) out += B62[bytes[i] % 62];
  return out;
}

export function nowISO() {
  return new Date().toISOString();
}

export const DEFAULT_STYLE = Object.freeze({
  fill: undefined,
  stroke: undefined,
  textColor: undefined,
  shape: 'rounded',
  fontSize: undefined,
});

export function createNodeStyle(overrides = {}) {
  return {
    fill: overrides.fill,
    stroke: overrides.stroke,
    textColor: overrides.textColor,
    shape: overrides.shape ?? 'rounded',
    fontSize: overrides.fontSize,
  };
}

// image: { src: <data-url>, fit: 'cover'|'contain', natural: {width,height} } | undefined
export function createNodeImage(img) {
  if (!img) return undefined;
  return {
    src: img.src,
    fit: img.fit ?? 'cover',
    natural: { width: img.natural?.width ?? 0, height: img.natural?.height ?? 0 },
  };
}

export function createNode(opts = {}) {
  const node = {
    id: opts.id ?? genId(),
    parentId: opts.parentId ?? null,
    position: opts.position ? { x: opts.position.x, y: opts.position.y } : { x: 0, y: 0 },
    size: opts.size ? { width: opts.size.width, height: opts.size.height } : { width: 120, height: 40 },
    text: opts.text ?? '',
    collapsed: opts.collapsed ?? false,
    pinned: opts.pinned ?? false,
    style: createNodeStyle(opts.style),
  };
  // `image` is optional (v2+): only present on image nodes so v1 docs are unaffected.
  if (opts.image) node.image = createNodeImage(opts.image);
  return node;
}

export function createEdge(opts = {}) {
  return {
    id: opts.id ?? genId(),
    source: opts.source,
    target: opts.target,
    kind: opts.kind ?? 'hierarchy',
    label: opts.label,
  };
}

export function createDocument(opts = {}) {
  const now = opts.now ?? nowISO();
  const root = createNode({
    id: opts.rootId,
    parentId: null,
    text: opts.rootText ?? 'Central Idea',
    position: opts.rootPosition ?? { x: 0, y: 0 },
  });
  return {
    schema: SCHEMA_ID,
    version: CURRENT_VERSION,
    id: opts.id ?? genId(),
    title: opts.title ?? 'Untitled Map',
    createdAt: now,
    updatedAt: now,
    viewport: opts.viewport ?? { x: 0, y: 0, zoom: 1 },
    rootId: root.id,
    nodes: [root],
    edges: [],
    meta: opts.meta ?? {},
  };
}
