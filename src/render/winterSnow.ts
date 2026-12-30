import type { Sheet, Sprite } from './illustrations';

export type SnowOverlayMode = 'roof' | 'wall' | 'farm';

const MAX_CACHE_ENTRIES = 64;
const overlayCache = new Map<string, HTMLCanvasElement | null>();

function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  return valueNoise(x, y, seed) * 0.65 + valueNoise(x * 2.15 + 7.3, y * 2.15 - 3.1, seed ^ 0x9e37) * 0.35;
}

/**
 * Pure pixel-level winter snow/frost generator constrained strictly to the
 * source sprite's non-transparent silhouette. Exported for deterministic unit tests.
 */
export function buildSnowOverlayPixels(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  mode: SnowOverlayMode,
  seed: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  if (w < 4 || h < 4) return out;

  // 1. Scan top-most opaque y per column & overall vertical span
  const colTop = new Int16Array(w).fill(-1);
  const colBottom = new Int16Array(w).fill(-1);
  let minY = h;
  let maxY = 0;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (src[(y * w + x) * 4 + 3] >= 96) {
        if (colTop[x] === -1) colTop[x] = y;
        colBottom[x] = y;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const spanY = Math.max(1, maxY - minY + 1);

  // Helper to paint soft watercolor snow pixel blended with source alpha
  const putSnow = (x: number, y: number, intensity: number, shadeMix: number) => {
    const idx = (y * w + x) * 4;
    const origA = src[idx + 3];
    if (origA < 48 || intensity <= 0.01) return;
    const clamped = Math.min(1, intensity);
    // Warm skylight snow white -> cool blue-grey underside shadow
    const r = Math.round(248 - shadeMix * 42);
    const g = Math.round(252 - shadeMix * 28);
    const b = Math.round(255 - shadeMix * 10);
    const a = Math.round(clamped * origA);
    if (a > out[idx + 3]) {
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = a;
    }
  };

  if (mode === 'farm') {
    // Organic frost dusting & sparse snow pockets in dark furrows/edges + fence top rail.
    // Keeps crops (cabbages, pumpkins, golden wheat) clearly readable with zero oval blobs!
    let minX = w;
    let maxX = 0;
    for (let x = 0; x < w; x++) {
      if (colTop[x] !== -1) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const rx = Math.max(4, (maxX - minX) * 0.5);
    const ry = Math.max(4, (maxY - minY) * 0.5);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const idx = (y * w + x) * 4;
        const origA = src[idx + 3];
        if (origA < 72) continue;

        const r = src[idx];
        const g = src[idx + 1];
        const b = src[idx + 2];
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        // Distance from farm center (0 center, ~1 perimeter)
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const radial = Math.hypot(nx, ny);

        const nPatch = fbm(x * 0.11, y * 0.11, seed + 17);
        const nFine = valueNoise(x * 0.34, y * 0.34, seed + 91);

        let snow = 0;
        let shade = 0.18;

        // (a) Delicate frost rim along the very top silhouette (fence top rail / crop tips)
        const topY = colTop[x];
        if (topY !== -1 && y - topY <= 3) {
          const t = (y - topY) / 3.5;
          const rim = (1 - t) * (0.48 + 0.34 * nFine);
          if (rim > snow) {
            snow = rim;
            shade = t * 0.45;
          }
        }

        // (b) Perimeter & dark soil-furrow snow pockets (organic irregular patches, stronger near outer border)
        const isDarkSoilOrFence = lum < 0.46 || (sat < 0.32 && lum < 0.62);
        const edgeBoost = Math.max(0, Math.min(1, (radial - 0.52) / 0.48));
        if (isDarkSoilOrFence && nPatch > 0.46 - edgeBoost * 0.22) {
          const pocket = Math.min(0.72, (nPatch - (0.42 - edgeBoost * 0.22)) * 1.45);
          if (pocket > snow) {
            snow = pocket;
            shade = 0.25 + (1 - nFine) * 0.35;
          }
        }

        // (c) Tiny sparkling frost speckles on upper crop tips (sparse, preserves crop color)
        if (y < cy + ry * 0.35 && nPatch > 0.62 && nFine > 0.58 && sat > 0.2) {
          const frost = Math.min(0.46, (nFine - 0.54) * 1.05);
          if (frost > snow) {
            snow = frost;
            shade = 0.1;
          }
        }

        if (snow > 0.04) {
          putSnow(x, y, snow, shade);
        }
      }
    }
    return out;
  }

  // 'roof' or 'wall': Sky-exposed upper surfaces with slope check so vertical walls never get white blobs.
  const isWall = mode === 'wall';
  const maxCoverY = minY + spanY * (isWall ? 0.42 : 0.58);
  const baseThick = Math.max(2.5, spanY * (isWall ? 0.08 : 0.11));
  const noiseThick = Math.max(2, spanY * (isWall ? 0.065 : 0.095));

  for (let x = 1; x < w - 1; x++) {
    const topY = colTop[x];
    if (topY === -1 || topY > maxCoverY) continue;

    // Measure local silhouette slope using neighbors 2px apart; steep cliff = vertical side wall -> thin/no snow
    const lx = Math.max(0, x - 2);
    const rx = Math.min(w - 1, x + 2);
    const lt = colTop[lx] !== -1 ? colTop[lx] : topY + 6;
    const rt = colTop[rx] !== -1 ? colTop[rx] : topY + 6;
    const slope = Math.abs(rt - lt) / Math.max(1, rx - lx);
    const slopeFactor = Math.max(0.18, 1 - Math.max(0, slope - 0.75) * 0.65);

    // Taper smoothly near horizontal ends of the sprite
    const hasLeft = colTop[Math.max(0, x - 3)] !== -1;
    const hasRight = colTop[Math.min(w - 1, x + 3)] !== -1;
    const endTaper = hasLeft && hasRight ? 1 : 0.55;

    const nCol = fbm(x * 0.095, topY * 0.095, seed + 3);
    const thick = (baseThick + noiseThick * nCol) * slopeFactor * endTaper;
    const iThick = Math.ceil(thick) + 1;

    for (let dy = 0; dy <= iThick; dy++) {
      const y = topY + dy;
      if (y >= h || y > maxCoverY + 4) break;
      const idx = (y * w + x) * 4;
      if (src[idx + 3] < 80) continue;

      const r = src[idx];
      const g = src[idx + 1];
      const b = src[idx + 2];
      // Protect warm glowing windows & crimson lanterns
      const isWarmWindow = r > 195 && g > 158 && b < 130;
      const isRedLantern = r > 142 && r - g > 38 && r - b > 40;
      if (isWarmWindow || isRedLantern) continue;

      const localNoise = valueNoise(x * 0.22, y * 0.22, seed + 41);
      const effThick = Math.max(1.8, thick * (0.82 + 0.36 * localNoise));
      const t = dy / effThick;
      if (t > 1) break;

      // Soft feathered snow profile: bright skylight crest -> gentle shaded snow belly -> feathered shadow contact
      let alpha: number;
      let shade: number;
      if (t < 0.55) {
        alpha = (0.82 + 0.12 * localNoise) * slopeFactor;
        shade = t * 0.22;
      } else if (t < 0.85) {
        const u = (t - 0.55) / 0.3;
        alpha = (0.82 - u * 0.32) * slopeFactor;
        shade = 0.15 + u * 0.55;
      } else {
        const u = (t - 0.85) / 0.15;
        alpha = (0.5 * (1 - u)) * slopeFactor;
        shade = 0.72 + u * 0.25;
      }

      // Let subtle roof-tile micro-contrast peek through
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      if (lum < 0.16 && t > 0.35) alpha *= 0.65;

      putSnow(x, y, alpha, shade);
    }

    // Secondary eaves / stepped lower roofs on multi-story houses:
    // Detect transparent gap above an opaque pixel (e.g. lower tier roof protruding below upper eaves)
    if (!isWall) {
      for (let y = topY + iThick + 4; y < maxCoverY; y++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] < 110) continue;
        const aboveAlpha = src[((y - 1) * w + x) * 4 + 3];
        const above2Alpha = src[((y - 2) * w + x) * 4 + 3];
        if (aboveAlpha < 48 && above2Alpha < 48) {
          const secThick = Math.max(2, Math.round((baseThick * 0.55 + nCol * 2.5) * 0.8));
          for (let dy = 0; dy <= secThick && y + dy < h; dy++) {
            const t = dy / Math.max(1, secThick);
            putSnow(x, y + dy, (1 - t * 0.75) * 0.76, 0.15 + t * 0.55);
          }
          y += secThick + 3;
        }
      }
    }
  }

  return out;
}

function getOrBuildSnowCanvas(sheet: Sheet, index: number, sprite: Sprite, mode: SnowOverlayMode): HTMLCanvasElement | null {
  const key = `${sheet}:${index}:${mode}`;
  if (overlayCache.has(key)) return overlayCache.get(key) ?? null;
  if (typeof document === 'undefined') return null;

  const maxSide = 128;
  const ratio = Math.min(1, maxSide / Math.max(sprite.w, sprite.h));
  const sw = Math.max(8, Math.round(sprite.w * ratio));
  const sh = Math.max(8, Math.round(sprite.h * ratio));

  const scratch = document.createElement('canvas');
  scratch.width = sw;
  scratch.height = sh;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;

  try {
    sctx.drawImage(sprite.image, sprite.x, sprite.y, sprite.w, sprite.h, 0, 0, sw, sh);
    const img = sctx.getImageData(0, 0, sw, sh);
    const seed = (sheet.charCodeAt(0) * 131 + sheet.charCodeAt(sheet.length - 1) * 31 + index * 977) >>> 0;
    const pixels = buildSnowOverlayPixels(img.data, sw, sh, mode, seed);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const octx = outCanvas.getContext('2d');
    if (!octx) return null;
    const outImg = octx.createImageData(sw, sh);
    outImg.data.set(pixels);
    octx.putImageData(outImg, 0, 0);

    if (overlayCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = overlayCache.keys().next().value;
      if (oldest !== undefined) {
        const evicted = overlayCache.get(oldest);
        if (evicted) evicted.width = evicted.height = 0;
        overlayCache.delete(oldest);
      }
    }
    overlayCache.set(key, outCanvas);
    return outCanvas;
  } catch {
    overlayCache.set(key, null);
    return null;
  } finally {
    scratch.width = scratch.height = 0;
  }
}

/**
 * Draws a cached, silhouette-hugging watercolor snow/frost overlay onto the
 * current canvas transform (matching `paint(ctx, sprite, x, bottom, width)`).
 */
export function drawSpriteSnowOverlay(
  ctx: CanvasRenderingContext2D,
  sheet: Sheet,
  index: number,
  sprite: Sprite,
  mode: SnowOverlayMode,
  x: number,
  bottom: number,
  width: number,
  height = (width * sprite.h) / sprite.w,
): void {
  const snowCanvas = getOrBuildSnowCanvas(sheet, index, sprite, mode);
  if (!snowCanvas) return;
  ctx.drawImage(snowCanvas, x - width / 2, bottom - height, width, height);
}

export function clearWinterSnowCache(): void {
  for (const canvas of overlayCache.values()) {
    if (canvas) canvas.width = canvas.height = 0;
  }
  overlayCache.clear();
}
