// src/io/import-image.js  —  §2.8 image import.
// File/Blob -> downscaled data URL. Only data: URLs are produced; no remote
// fetch, preserving the local-first / no-network guarantee.

const MAX_EDGE = 1024;     // cap the longest stored edge (perf + doc weight)
const MAX_NODE_EDGE = 320; // cap the on-canvas node's longest edge
const QUALITY = 0.85;

// Prefer WebP (smaller); fall back to JPEG for opaque, PNG to preserve alpha.
function pickType(hasAlpha) {
  if (!hasAlpha) return canEncode('image/webp') ? 'image/webp' : 'image/jpeg';
  return canEncode('image/webp') ? 'image/webp' : 'image/png';
}
function canEncode(type) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    return c.toDataURL(type).startsWith('data:' + type);
  } catch { return false; }
}

export function isImageFile(file) {
  return file && /^image\//.test(file.type);
}

// Returns { image: {src, fit, natural}, size: {width, height} } or throws.
export async function imageFromFile(file) {
  if (!isImageFile(file)) throw new Error('not an image file');
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(bitmapUrl);
    const natural = { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };

    // downscale into an offscreen canvas
    const scale = Math.min(1, MAX_EDGE / Math.max(natural.width, natural.height));
    const w = Math.max(1, Math.round(natural.width * scale));
    const h = Math.max(1, Math.round(natural.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const hasAlpha = /png|webp|gif|svg/.test(file.type);
    const type = pickType(hasAlpha);
    const src = canvas.toDataURL(type, QUALITY);

    // on-canvas node size, aspect-preserving, clamped
    const nodeScale = Math.min(1, MAX_NODE_EDGE / Math.max(natural.width, natural.height));
    const size = {
      width: Math.max(48, Math.round(natural.width * nodeScale)),
      height: Math.max(48, Math.round(natural.height * nodeScale)),
    };
    return { image: { src, fit: 'cover', natural }, size };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

// Pull an image out of a clipboard/drag DataTransfer, if present.
export function imageFileFromDataTransfer(dt) {
  if (!dt) return null;
  if (dt.files && dt.files.length) {
    for (const f of dt.files) if (isImageFile(f)) return f;
  }
  if (dt.items) {
    for (const it of dt.items) {
      if (it.kind === 'file' && /^image\//.test(it.type)) return it.getAsFile();
    }
  }
  return null;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = url;
  });
}
