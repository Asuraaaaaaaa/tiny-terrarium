import type { Tile, WorldState } from '../world/types';
import { gridToIsoLocal, TILE_H, TILE_W } from './isoCamera';

export type Point = { x: number; y: number };
export type Random = () => number;
export type Brush = CanvasRenderingContext2D;

export function randomStream(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function project(world: WorldState, tile: Tile, z = tile.elevation): Point {
  const { ix, iy } = gridToIsoLocal(tile.gx, tile.gy, z, world.gridW, world.gridH);
  return { x: ix, y: iy };
}

export function polygon(ctx: Brush, color: string, ...points: number[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fill();
}

export function dab(ctx: Brush, color: string, x: number, y: number, w: number, h: number, angle = 0): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  ctx.fill();
}

export function wash(ctx: Brush, color: string, x: number, y: number, w: number, h: number): void {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

export interface Contours {
  path: Path2D;
  rings: (Point & { water: boolean })[][];
}

type Edge = { end: number; direction: number; x: number; y: number; coast: boolean; water: boolean };

// Join exposed edges in grid space before rounding. At a diagonal contact turn
// right to keep the two islands separate. Clockwise outer rings and reversed
// lake rings allow the same non-zero path to clip washes and cut out lagoons.
export function contours(world: WorldState, tiles: Tile[], z: number): Contours {
  const stride = world.gridW + 1;
  const occupied = new Set(tiles.map(t => t.gx + stride * t.gy));
  const outgoing = new Map<number, Edge[]>();
  const offsets = [1, stride, -1, -stride];
  const path = new Path2D();
  const rings: Contours['rings'] = [];

  for (const tile of tiles) {
    const { gx, gy } = tile;
    const { x, y } = project(world, tile, z);
    const i = gy * stride + gx;
    let start = i;
    for (let d = 0; d < 4; d++) {
      const end = start + offsets[d];
      if (!occupied.has(i + offsets[(d + 3) % 4])) {
        const nx = gx + (d === 1 ? 1 : d === 3 ? -1 : 0);
        const ny = gy + (d === 0 ? -1 : d === 2 ? 1 : 0);
        const neighbor = nx < 0 || nx >= world.gridW ? null : world.tiles[ny * world.gridW + nx];
        const coast = !neighbor?.unlocked || neighbor.terrain === 'sky_void';
        const edges = outgoing.get(start) || [];
        edges.push({
          end, direction: d, coast, water: tile.terrain === 'water',
          x: x + (d === 1 ? TILE_W / 2 : d === 3 ? -TILE_W / 2 : 0),
          y: y + (d === 0 ? -TILE_H / 2 : d === 2 ? TILE_H / 2 : 0),
        });
        outgoing.set(start, edges);
      }
      start = end;
    }
  }

  for (const [start, edges] of outgoing) {
    while (edges.length) {
      const ring: Edge[] = [];
      let edge = edges.pop()!;
      ring.push(edge);
      while (edge.end !== start) {
        const options = outgoing.get(edge.end)!;
        const next = options.length === 1 ? 0 : options.findIndex(e => e.direction === (edge.direction + 1) % 4);
        edge = options.splice(next, 1)[0];
        ring.push(edge);
      }

      // Displace long open shores farther than riverbanks to preserve playable
      // channels. Sample a closed quadratic spline between the displaced corners.
      const control = ring.map((v, k) => {
        const a = ring[(k + ring.length - 1) % ring.length];
        const b = ring[(k + 1) % ring.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const phase = world.seed + v.x * 0.031 + v.y * 0.021;
        const reach = v.coast
          ? 11 + Math.sin(phase) * 15 + Math.cos(v.x * 0.064 - v.y * 0.043) * 8
          : z > 1 ? 5 + 13 * Math.sin(phase * 1.43 + z) : 2.6 * Math.cos(phase);
        const outward = reach / Math.max(1, Math.hypot(dx, dy * 2));
        const cut = ring.length > 8 ? 0.14 : 0;
        return {
          x: v.x + cut * (a.x + b.x - 2 * v.x) + dy * 2 * outward,
          y: v.y + cut * (a.y + b.y - 2 * v.y) - dx * 0.5 * outward,
        };
      });
      const points: Contours['rings'][number] = [];
      for (let i = 0; i < control.length; i++) {
        const a = control[(i + control.length - 1) % control.length];
        const b = control[i], c = control[(i + 1) % control.length];
        for (let j = 0; j < 4; j++) {
          const t = j / 4, s = 1 - t;
          const x = b.x + 0.5 * (s * s * (a.x - b.x) + t * t * (c.x - b.x));
          const y = b.y + 0.5 * (s * s * (a.y - b.y) + t * t * (c.y - b.y));
          const point = {
            water: ring[i].water,
            x: x + 2.2 * Math.sin(x * 0.14 - y * 0.18 + world.seed),
            y: y + 1.4 * Math.cos(x * 0.11 + y * 0.27),
          };
          if (!points.length) path.moveTo(point.x, point.y);
          else path.lineTo(point.x, point.y);
          points.push(point);
        }
      }
      path.closePath();
      rings.push(points);
    }
  }
  return { path, rings };
}
