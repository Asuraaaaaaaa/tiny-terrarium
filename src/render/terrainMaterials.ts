import type { BiomeArtPalette } from './palette';
import { type Brush, type Random, dab, polygon, randomStream } from './terrainGeometry';

// Two repeating sheets of fine brushwork shared by every world. The large-scale
// lighting and colour patches are placed separately, in the island's coordinates.
const textures = new Map<boolean, HTMLCanvasElement>();

export function grain(ctx: Brush, water: boolean): CanvasPattern {
  let sheet = textures.get(water);
  if (!sheet) {
    sheet = document.createElement('canvas');
    sheet.width = 512;
    sheet.height = 256;
    const brush = sheet.getContext('2d')!;
    const pixels = brush.createImageData(sheet.width, sheet.height);
    const rand = randomStream(water ? 3141 : 257);
    const field = new Float32Array(sheet.width * sheet.height);
    for (let octave = 0; octave < 6; octave++) {
      const stepX = 64 >> octave, stepY = Math.max(1, stepX / (water ? 8 : 2));
      const cols = sheet.width / stepX, rows = sheet.height / stepY;
      const values = Float32Array.from({ length: cols * rows }, () => rand() - 0.5);
      for (let y = 0; y < sheet.height; y++) {
        const v = y / stepY, a = Math.floor(v), b = (a + 1) % rows;
        const ty = v - a;
        for (let x = 0; x < sheet.width; x++) {
          const u = x / stepX, c = Math.floor(u), d = (c + 1) % cols;
          const tx = u - c;
          const top = values[a * cols + c] * (1 - tx) + values[a * cols + d] * tx;
          const bottom = values[b * cols + c] * (1 - tx) + values[b * cols + d] * tx;
          field[y * sheet.width + x] += top * (1 - ty) + bottom * ty;
        }
      }
    }

    for (let i = 0; i < field.length; i++) {
      const value = field[i] + (rand() - 0.5) * (water ? 0.6 : 1.3);
      pixels.data[i * 4] = value > 0 ? (water ? 222 : 255) : 31;
      pixels.data[i * 4 + 1] = value > 0 ? 244 : 42;
      pixels.data[i * 4 + 2] = value > 0 ? (water ? 240 : 161) : (water ? 66 : 29);
      pixels.data[i * 4 + 3] = Math.abs(value) * (water ? 27 : 40);
    }
    brush.putImageData(pixels, 0, 0);
    textures.set(water, sheet);
  }
  return ctx.createPattern(sheet, 'repeat')!;
}

export function boulder(ctx: Brush, rand: Random, pal: BiomeArtPalette, x: number, y: number, w: number): void {
  const h = w * (0.46 + rand() * 0.58);
  const top = x + (rand() - 0.5) * w;
  const lit = pal.snowCovered ? '#ecf6fb' : rand() < 0.5 ? '#d0bd9a' : '#bfb29e';
  dab(ctx, '#22252b60', x + w * 0.3, y, w * 1.12, h * 0.38);
  polygon(ctx, pal.cliffRight, x - w, y, x - w * 0.72, y - h * 0.68, top, y - h,
    x + w * 0.65, y - h * 0.8, x + w, y - h * 0.1, x + w * 0.58, y + h * 0.22, x - w * 0.52, y + h * 0.17);
  polygon(ctx, pal.cliffLeft, x - w, y, x - w * 0.72, y - h * 0.68, top, y - h,
    x + w * 0.6, y - h * 0.75, top + w * 0.1, y - h * 0.43, top, y + h * 0.15, x - w * 0.56, y + h * 0.14);
  polygon(ctx, lit, x - w * 0.97, y - h * 0.06, x - w * 0.69, y - h * 0.72,
    top, y - h, x + w * 0.61, y - h * 0.79, top, y - h * 0.55, x - w * 0.5, y - h * 0.48);
  if (w > 5) {
    polygon(ctx, '#faf1d56b', x - w * 0.68, y - h * 0.7, top, y - h, top + w * 0.24, y - h * 0.88, x - w * 0.5, y - h * 0.65);
    dab(ctx, '#352c213c', top - w * 0.3, y - h * 0.18, w * 0.16, h * 0.1);
  }
}

export function tuft(ctx: Brush, rand: Random, pal: BiomeArtPalette, x: number, y: number, h: number, rush = false): void {
  dab(ctx, '#262f1f36', x + h * 0.17, y + 0.2, h * 0.78, h * 0.23);
  const straw = pal.snowCovered || rush;
  const count = rush ? 12 : 6;
  for (let i = 0; i < count; i++) {
    const px = x + h * (rand() - 0.5) * 0.78;
    const lean = px - x + (rand() - 0.33) * h * 0.5;
    const py = y - h * (0.35 + rand() * 0.8);
    const leaf = i < count / 2 ? (straw ? '#655339' : pal.forestFloor)
      : i < count - 1 ? (straw ? '#b39a4b' : pal.grassDark) : (straw ? '#f2d690' : '#e5e58d');
    const w = Math.min(1.3, h * 0.17);
    polygon(ctx, leaf, px - w * 0.5, y, px + lean * 0.2 - w * 0.4, (py + y) / 2,
      px + lean, py, px + lean * 0.2 + w * 0.53, (py + y) / 2, px + w * 0.5, y);
    if (rush && i % 4 === 0) dab(ctx, '#7f4f2c', px + lean, py, 0.86, 2.1, Math.atan2(lean, y - py));
  }
}

export function blossoms(ctx: Brush, rand: Random, pal: BiomeArtPalette, x: number, y: number, color: string, size: number): void {
  dab(ctx, '#22281446', x + size * 0.2, y, size, size * 0.38);
  for (let i = 0; i < 9; i++) {
    const px = x + (rand() - 0.5) * size * 1.8;
    const py = y + (rand() - 0.5) * size * 0.61;
    const h = (0.28 + rand() * 0.7) * size;
    const side = i % 2 === 0 ? 1 : -1;
    dab(ctx, i % 3 ? pal.forestFloor : pal.grassDark, px, py - h * 0.3, size * 0.16, h * 0.54, side * 0.46);
    if (i % 3 !== 0) {
      dab(ctx, '#6742249c', px + 0.4, py - h + 0.6, 1.36, 1.06);
      dab(ctx, color, px, py - h, 1.38, 1.08, side * 0.3);
      dab(ctx, '#fff8d7', px - 0.5, py - h - 0.42, 0.73, 0.55);
    }
  }
}
