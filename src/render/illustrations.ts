import manifestData from './artManifest.json';

interface ManifestFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  mw: number;
  mh: number;
  m: string;
}

interface ManifestSheet {
  w: number;
  h: number;
  maskScale: number;
  frames: ManifestFrame[];
}

export type Sheet = 'town' | 'districts' | 'residences' | 'homes' | 'civic' | 'regions' | 'scenic' | 'props' | 'nature' | 'sealandmarks' | 'lifestyle' | 'tribe_craft';

const CORE_SHEETS: Sheet[] = ['town', 'districts', 'residences', 'homes', 'civic', 'regions', 'scenic', 'props', 'nature', 'sealandmarks'];
const OPTIONAL_SHEETS: Sheet[] = ['lifestyle', 'tribe_craft'];

export interface Sprite {
  image: HTMLImageElement | HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  mw: number;
  mh: number;
  maskScale: number;
  mask: Uint8Array;
}

const manifest = manifestData as Partial<Record<Sheet, ManifestSheet>>;
const loaded = new Map<Sheet, Sprite[]>();
const pending = new Map<Sheet, Promise<void>>();
let loadingAll: Promise<void> | undefined;

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function getSprite(sheet: Sheet, index: number): Sprite | undefined {
  return loaded.get(sheet)?.[index];
}

export function hitSpriteMask(s: Sprite, u: number, v: number): boolean {
  if (u < 0 || v < 0 || u >= s.w || v >= s.h) return false;
  const mu = Math.min(s.mw - 1, Math.floor(u / s.maskScale));
  const mv = Math.min(s.mh - 1, Math.floor(v / s.maskScale));
  const i = mv * s.mw + mu;
  return (s.mask[i >> 3] & (1 << (i & 7))) !== 0;
}

export function paint(
  ctx: CanvasRenderingContext2D,
  s: Sprite,
  x: number,
  bottom: number,
  width: number,
  height = (width * s.h) / s.w,
) {
  ctx.drawImage(s.image, s.x, s.y, s.w, s.h, x - width / 2, bottom - height, width, height);
}

async function loadSheet(sheet: Sheet): Promise<void> {
  if (loaded.has(sheet)) return;
  const existing = pending.get(sheet);
  if (existing) return existing;

  const entry = manifest[sheet];
  if (!entry) return;

  const task = (async () => {
    const source = new Image();
    source.decoding = 'async';
    source.src = './art/' + sheet + '.webp';
    await source.decode();

    // Direct HTMLImageElement draw avoids allocating large duplicate CPU canvases
    // and skips ~9M-pixel startup getImageData/putImageData scans!
    const frames: Sprite[] = entry.frames.map((f) => ({
      image: source,
      x: f.x,
      y: f.y,
      w: f.w,
      h: f.h,
      mw: f.mw,
      mh: f.mh,
      maskScale: entry.maskScale,
      mask: decodeBase64(f.m),
    }));
    loaded.set(sheet, frames);
  })().finally(() => {
    pending.delete(sheet);
  });

  pending.set(sheet, task);
  return task;
}

export function loadIllustrations(): Promise<void> {
  const allSheets: Sheet[] = [...CORE_SHEETS, ...OPTIONAL_SHEETS.filter((s) => Boolean(manifest[s]))];
  return (loadingAll ??= Promise.all(
    allSheets.map((sheet) =>
      loadSheet(sheet).catch((err) => console.warn('Missing art atlas', sheet, err)),
    ),
  ).then(() => undefined));
}

export function variation(seed: number, x: number, y: number) {
  let n = Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663) ^ seed;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

// A single feathered footprint replaces hundreds of opaque ellipses per frame.
let shade: HTMLCanvasElement | undefined;
export function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  if (!shade) {
    shade = document.createElement('canvas');
    shade.width = shade.height = 96;
    const c = shade.getContext('2d')!;
    const gradient = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    gradient.addColorStop(0, '#121c19a3');
    gradient.addColorStop(0.42, '#1626255c');
    gradient.addColorStop(0.72, '#20262136');
    gradient.addColorStop(1, '#1a222100');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 96, 96);
  }
  ctx.drawImage(shade, x - rx, y - ry, 2 * rx, 2 * ry);
}
