// Atlas coordinates are in original image pixels. The irregular gutters keep a
// neighbouring roof or chimney from bleeding into the texture under minification.
const sheets = {
  homes:   { x: [0, 322, 638, 950, 1269], y: [0, 303, 618, 932, 1240], cut: 20 },
  civic:   { x: [0, 305, 624, 942, 1245], y: [0, 309, 630, 942, 1263], cut: 26 },
  regions: { x: [0, 444, 887, 1330, 1774], y: [0, 224, 442, 663, 887], cut: 184 },
  scenic:  { x: [0, 444, 887, 1330, 1774], y: [0, 220, 441, 661, 887], cut: 114 },
  props:   { x: [0, 444, 887, 1330, 1774], y: [0, 229, 444, 661, 887], cut: 32 },
  nature:  { x: [0, 311, 627, 940, 1254], y: [0, 314, 629, 949, 1254], cut: 58 },
};
export type Sheet = keyof typeof sheets;
export interface Sprite {
  image: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  mask: Uint8Array;
}

const loaded = new Map<Sheet, Sprite[]>();
let loading: Promise<void> | undefined;
export function getSprite(sheet: Sheet, index: number): Sprite | undefined {
  return loaded.get(sheet)?.[index];
}

export function paint(ctx: CanvasRenderingContext2D, s: Sprite, x: number, bottom: number, width: number, height = width * s.h / s.w) {
  ctx.drawImage(s.image, s.x, s.y, s.w, s.h, x - width / 2, bottom - height, width, height);
}

async function loadSheet(sheet: Sheet): Promise<void> {
  const source = new Image();
  source.src = './art/' + sheet + '.webp';
  await source.decode();
  const atlas = document.createElement('canvas');
  atlas.width = source.naturalWidth;
  atlas.height = source.naturalHeight;
  const ctx = atlas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  const def = sheets[sheet];
  const x = def.x.map(u => Math.round(u * atlas.width / def.x[4]));
  const y = def.y.map(v => Math.round(v * atlas.height / def.y[4]));
  const cut = def.cut;
  const pixels = ctx.getImageData(0, 0, atlas.width, atlas.height);
  const rgba = pixels.data;
  // One alpha test during decode. Keep the soft edges, reject the almost
  // transparent matte before it can show up as a rectangle in moonlight.
  for (let i = 3; i < rgba.length; i += 4) {
    const a = rgba[i];
    rgba[i] = a < cut ? 0 : a < cut + 40 ? a * (a - cut) / 40 : a;
  }
  ctx.putImageData(pixels, 0, 0);
  const frames: Sprite[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      let l = x[c + 1], u = y[r + 1], right = x[c], bottom = y[r];
      for (let j = y[r]; j < y[r + 1]; j++) {
        for (let k = x[c]; k < x[c + 1]; k++) {
          if (rgba[4 * (atlas.width * j + k) + 3] < 140) continue;
          l = Math.min(l, k); right = Math.max(right, k);
          u = Math.min(u, j); bottom = Math.max(bottom, j);
        }
      }
      if (right < l || bottom < u) throw new Error('Empty sprite in ' + sheet);
      // One bit per texel for picking rooftops, no GPU readback on clicks.
      const w = right - l + 1, h = bottom - u + 1;
      const mask = new Uint8Array(Math.ceil(w*h/8));
      for (let j = 0; j < h; j++) {
        for (let k = 0; k < w; k++) {
          const n = j*w + k;
          if (rgba[4*((j+u)*atlas.width + k+l)+3] > 100) mask[n >> 3] |= 1 << (n & 7);
        }
      }
      frames.push({ image: atlas, x: l, y: u, w, h, mask });
    }
  }
  loaded.set(sheet, frames);
}

export function loadIllustrations(): Promise<void> {
  // A failed sheet falls back to the original renderer without blocking play.
  return loading ??= Promise.all((Object.keys(sheets) as Sheet[]).map(sheet =>
    loadSheet(sheet).catch(err => console.warn('Missing art atlas', sheet, err))
  )).then(() => undefined);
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
    gradient.addColorStop(.42, '#1626255c');
    gradient.addColorStop(.72, '#20262136');
    gradient.addColorStop(1, '#1a222100');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 96, 96);
  }
  ctx.drawImage(shade, x - rx, y - ry, 2 * rx, 2 * ry);
}
