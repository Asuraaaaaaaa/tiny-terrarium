import manifestRaw from './cityManifest.json';
import type { CitySpriteKey } from './cityTypes';

interface CityManifestEntry {
  sheet: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CitySprite {
  image: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

const manifest = manifestRaw as Record<CitySpriteKey, CityManifestEntry>;
const loadedImages = new Map<string, HTMLImageElement>();
let loadingPromise: Promise<void> | undefined;

export function loadCityAtlas(): Promise<void> {
  if (loadingPromise) return loadingPromise;
  const sheetNames = Array.from(new Set(Object.values(manifest).map((m) => m.sheet)));
  loadingPromise = Promise.all(
    sheetNames.map(async (sheet) => {
      if (loadedImages.has(sheet)) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = `./city/${sheet}.webp`;
      await img.decode();
      loadedImages.set(sheet, img);
    }),
  )
    .then(() => undefined)
    .catch((err) => {
      console.warn('Failed to load city atlas:', err);
    });
  return loadingPromise;
}

export function getCitySprite(key: CitySpriteKey): CitySprite | undefined {
  const entry = manifest[key];
  if (!entry) return undefined;
  const img = loadedImages.get(entry.sheet);
  if (!img) return undefined;
  return { image: img, x: entry.x, y: entry.y, w: entry.w, h: entry.h };
}

export function drawCitySprite(
  ctx: CanvasRenderingContext2D,
  sprite: CitySprite,
  x: number,
  bottomY: number,
  width: number,
  flip = false,
): { left: number; top: number; width: number; height: number } {
  const height = (width * sprite.h) / sprite.w;
  const left = x - width * 0.5;
  const top = bottomY - height;
  if (flip) {
    ctx.save();
    ctx.translate(x, bottomY);
    ctx.scale(-1, 1);
    ctx.drawImage(sprite.image, sprite.x, sprite.y, sprite.w, sprite.h, -width * 0.5, -height, width, height);
    ctx.restore();
  } else {
    ctx.drawImage(sprite.image, sprite.x, sprite.y, sprite.w, sprite.h, left, top, width, height);
  }
  return { left, top, width, height };
}
