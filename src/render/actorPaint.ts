export type Brush = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
export const CYCLE = Math.PI * 2;

export function fill(c: Brush, ink: Paint, silhouette: string) {
  c.fillStyle = ink;
  c.fill(new Path2D(silhouette));
}

export function stroke(c: Brush, ink: Paint, w: number, silhouette: string) {
  c.strokeStyle = ink;
  c.lineWidth = w;
  c.stroke(new Path2D(silhouette));
}

export function line(c: Brush, ink: Paint, w: number, ...xy: number[]) {
  c.beginPath();
  c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.strokeStyle = ink;
  c.lineWidth = w;
  c.stroke();
}

export function oval(c: Brush, ink: Paint, x: number, y: number, rx: number, ry = rx, tilt = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, tilt, 0, CYCLE);
  c.fillStyle = ink;
  c.fill();
}

// Highlights tend towards sunlit linen, shade picks up cool ambient light.
export function tone(hex: string, value: number) {
  const rgb = parseInt(hex.slice(1), 16);
  const target = value > 0 ? 0xffefc6 : 0x171a27;
  const channel = (shift: number) => {
    const a = (rgb >> shift) & 255;
    return Math.round(a + (((target >> shift) & 255) - a) * Math.abs(value));
  };
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
}

export function shade(c: Brush, x: number, y: number, toX: number, toY: number, ...stops: string[]) {
  const g = c.createLinearGradient(x, y, toX, toY);
  stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
  return g;
}

export function cloth(c: Brush, color: string, width = 3) {
  return shade(c, -width, -1, width, 1, tone(color, 0.46), color, tone(color, -0.52), tone(color, -0.22));
}

export function shadow(c: Brush, width: number) {
  oval(c, '#201b211f', 0, 0.45, width, width * 0.32);
  oval(c, '#22192545', 0, 0.12, width * 0.65, width * 0.19);
}

export function selection(c: Brush, x: number, y: number, s: number, width: number) {
  c.save();
  c.strokeStyle = '#ffe39a';
  c.lineWidth = 1.35 * s;
  c.beginPath();
  c.ellipse(x, y + 0.35 * s, width * s, 0.45 * width * s, 0, 0, CYCLE);
  c.stroke();
  c.restore();
}

// One lazy strip per costume and action. Direction, world position and camera
// zoom are applied on blit. The cache owns no references to world entities.
type Strip = { ctx: Brush; ready: number; bytes: number };
const strips = new Map<string, Strip>();
let used = 0;
let limit = 14 * 1024 * 1024;

export function trimActorCache(targetBytes = limit) {
  while (used > targetBytes && strips.size) {
    const [oldKey, old] = strips.entries().next().value!;
    used -= old.bytes;
    strips.delete(oldKey);
    // Release WebKit's backing store even if GC hasn't run yet.
    old.ctx.canvas.width = 0;
    old.ctx.canvas.height = 0;
  }
}

// Estimate only the visible cast. Round to 4 MiB bands so camera panning
// doesn't resize the LRU for each actor that crosses the viewport.
export function actorBudget(people: number, pets: number, scale: number, rain: boolean) {
  const close = scale >= 1.36;
  const perPerson = close ? (rain ? .64 : .55) : (rain ? .21 : .18);
  const demand = people * perPerson + pets * (close ? .2 : .07) + 3;
  return Math.min(56, Math.max(8, Math.ceil(demand/4)*4)) * 1024 * 1024;
}

export function setActorCacheBudget(limitBytes: number) {
  if (limitBytes === limit) return;
  limit = Math.max(2 * 1024 * 1024, limitBytes);
  trimActorCache(limit);
}

function acquire(key: string, width: number, height: number): Strip | undefined {
  const hit = strips.get(key);
  if (hit) {
    strips.delete(key);
    strips.set(key, hit);
    return hit;
  }
  if (typeof document === 'undefined') return;
  const bytes = width * height * 4;
  trimActorCache(Math.max(0, limit - bytes));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const strip = { ctx, ready: 0, bytes };
  strips.set(key, strip);
  used += bytes;
  return strip;
}

export type Bounds = readonly [left: number, top: number, width: number, height: number];

export function stamp(
  c: Brush, x: number, y: number, scale: number, direction: number,
  key: string, [left, top, width, height]: Bounds, count: number, phase: number,
  paint: (ctx: Brush, angle: number) => void,
  selected = false,
) {
  // At 4x, a crowd of 26 walkers plus animals can evict *every* active
  // strip on each pass. Reserve that tier for the selected close-up.
  const density = selected && scale > 2 ? 4 : !selected && scale < .5 ? 1 : scale < 1.4 ? 2 : 3;
  if (density < 3) count = Math.min(count, !selected && scale < .82 ? 6 : 8);
  const w = width * density;
  const h = height * density;
  const frame = (Math.round(phase * count / CYCLE) % count + count) % count;
  // Zoom changes can alter the frame count without changing pixel density.
  const strip = acquire(density + '/' + count + '/' + key, w * count, h);
  c.save();
  c.translate(x, y);
  c.scale(direction * scale, scale);
  if (strip) {
    const start = frame * w;
    if (!(strip.ready & (1 << frame))) {
      const p = strip.ctx;
      p.save();
      p.translate(start, 0);
      p.scale(density, density);
      p.beginPath();
      p.rect(0, 0, width, height);
      p.clip();
      p.translate(left, top);
      p.lineCap = p.lineJoin = 'round';
      paint(p, frame * CYCLE / count);
      p.restore();
      strip.ready |= 1 << frame;
    }
    c.drawImage(strip.ctx.canvas, start, 0, w, h, -left, -top, width, height);
  } else {
    c.lineCap = c.lineJoin = 'round';
    paint(c, phase);
  }
  c.restore();
}
