import { tileAt } from '../world/mapGen';
import { isWalkable } from '../world/pathfinding';
import type { Tile, WorldState } from '../world/types';
import type { BiomeArtPalette } from './palette';
import { drawBridge } from './terrainBridge';
import { type Brush, type Point, type Random, dab, project, randomStream, wash } from './terrainGeometry';
import { blossoms, boulder, tuft } from './terrainMaterials';

const cardinal = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const offsets = [...cardinal, [1, -1], [1, 1], [-1, -1], [-1, 1]];

function node(world: WorldState, t: Tile): Point {
  const { x, y } = project(world, t, t.bridge ? 1 : t.elevation);
  if (t.bridge || t.buildingId) return { x, y };
  return {
    x: x + Math.sin(y * 0.095 + world.seed) * 3.2,
    y: y + Math.cos(x * 0.11 + world.seed) * 1.65,
  };
}

function paving(ctx: Brush, rand: Random, start: Point, bend: Point, end: Point, stone: boolean): void {
  const length = Math.hypot(bend.x - start.x, bend.y - start.y) + Math.hypot(end.x - bend.x, end.y - bend.y);
  const count = Math.max(2, Math.round(length / (stone ? 4.2 : 6)));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.25 + rand() * 0.5) / count, s = 1 - t;
    const x = start.x * s * s + bend.x * 2 * s * t + end.x * t * t;
    const y = start.y * s * s + bend.y * 2 * s * t + end.y * t * t;
    const dx = s * (bend.x - start.x) + t * (end.x - bend.x);
    const dy = s * (bend.y - start.y) + t * (end.y - bend.y);
    const angle = Math.atan2(dy, dx);
    const w = Math.cos(angle), h = Math.sin(angle);
    if (stone) {
      for (let row = -1; row <= 1; row++) {
        const along = row === 0 ? 0 : 2.2 * rand() - 1.6;
        const px = x + 2.8 * row * h + along * w, py = y - 2.8 * row * w + along * h;
        const size = 1.6 + rand() * 0.86;
        dab(ctx, '#68533e70', px, py + 0.5, size + 0.15, 1.5, angle);
        dab(ctx, rand() > 0.5 ? '#e1cca7' : '#cdb797', px, py, size, 1.32, angle);
      }
    } else {
      const s = rand() < 0.5 ? 1 : -1;
      dab(ctx, '#956b3f62', x + 2 * s * h, y - 2 * s * w, rand() * 2.4 + 0.5, rand() * 0.52 + 0.23, angle);
      dab(ctx, '#fff1b97f', x - 1.4 * s * h, y + 1.4 * s * w, rand() * 3, 0.6, angle);
    }
    const verge = (rand() < 0.5 ? 1 : -1) * (stone ? 5.7 : 4.45);
    dab(ctx, rand() < 0.35 ? '#74533377' : '#d3b3769b', x + verge * h, y - verge * w, rand() * 2.2 + 1, rand() + 0.5, angle);
  }
}

function garden(ctx: Brush, rand: Random, pal: BiomeArtPalette, x: number, y: number): void {
  wash(ctx, pal.snowCovered ? '#fff7f2d4' : '#e9a08577', x, y, 25, 14);
  for (let i = 0; i < 3; i++) {
    const dx = x + 29 * (rand() - 0.5), dy = y + 14 * (rand() - 0.5);
    if (i === 0) boulder(ctx, rand, pal, dx - 5, dy + 1, 4);
    tuft(ctx, rand, pal, dx, dy, 6.2);
    blossoms(ctx, rand, pal, dx + 3, dy + 2, pal.snowCovered ? '#dd6660' : ['#ff8f94', '#ffa7be', '#cd9df0'][i], 6);
  }
}

// An entire lane is painted in passes, including the shoulders, so joins
// retain a continuous surface even where roads split or change material.
export function paintRoads(ctx: Brush, world: WorldState, tiles: Tile[], pal: BiomeArtPalette): void {
  const routes: { start: Point; bend: Point; end: Point; stone: boolean }[] = [];
  const dirt = new Path2D(), stone = new Path2D();
  for (const t of tiles) {
    if (t.bridge || (!t.roadLevel && !t.protectedPark && !t.buildingId)) continue;
    const { x, y } = project(world, t);
    const rand = randomStream(world.seed + t.gx * 1789 + t.gy * 37);
    if (t.protectedPark) garden(ctx, rand, pal, x, y);
    if (t.buildingId) {
      wash(ctx, pal.soilRight + 'b8', x, y, 30, 14);
      dab(ctx, pal.roadDirt + 'ab', x, y, 16, 6.7);
    }
    if (!t.roadLevel) continue;
    const center = node(world, t);
    const neighbors: Point[] = [];
    for (const [dx, dy] of offsets) {
      const n = tileAt(world, t.gx + dx, t.gy + dy);
      if (!n?.unlocked || !(n.bridge || n.buildingId || n.roadLevel)) continue;
      // Pathfinding can take a diagonal when both corners are walkable. Draw
      // it only if the same tiles are not already joined around the corner.
      if (dx && dy) {
        const a = tileAt(world, t.gx + dx, t.gy);
        const b = tileAt(world, t.gx, t.gy + dy);
        if (!isWalkable(a) || !isWalkable(b) || a?.roadLevel || b?.roadLevel || a?.bridge || b?.bridge) continue;
        if (n.buildingId && !n.roadLevel && cardinal.some(([u, v]) => tileAt(world, n.gx + u, n.gy + v)?.roadLevel)) continue;
      }
      const p = node(world, n);
      neighbors.push(n.roadLevel || n.bridge ? { x: (p.x + center.x) / 2, y: (p.y + center.y) / 2 } : p);
    }
    const paved = t.roadLevel === 2;
    const path = paved ? stone : dirt;
    const segment = (start: Point, bend: Point, end: Point) => {
      path.moveTo(start.x, start.y);
      path.quadraticCurveTo(bend.x, bend.y, end.x, end.y);
      routes.push({ start, bend, end, stone: paved });
    };
    if (neighbors.length >= 3) {
      // Soft organic cobble plaza at street intersections so late-game towns feel like real European/canal squares
      wash(ctx, paved ? '#d5c19e96' : '#c9a6727a', center.x, center.y, paved ? 18 : 14, paved ? 9.5 : 7.5);
      if (paved) {
        dab(ctx, '#7e634452', center.x, center.y, 8.5, 4.2);
        dab(ctx, '#e7d5b5b5', center.x, center.y - 0.5, 6.2, 3.1);
      }
      for (const p of neighbors) segment(center, { x: (p.x + center.x) / 2, y: (p.y + center.y) / 2 }, p);
    } else if (neighbors.length === 2) segment(neighbors[0], center, neighbors[1]);
    else if (neighbors.length) {
      for (const p of neighbors) segment(center, { x: (p.x + center.x) / 2, y: (p.y + center.y) / 2 }, p);
    } else {
      segment({ x: x - 5, y: y + 1 }, center, { x: x + 5, y: y - 1 });
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const extra of [5, 2.5, 0]) {
    for (const path of [dirt, stone]) {
      ctx.lineWidth = (path === stone ? 10.2 : 8.1) + extra;
      ctx.strokeStyle = extra ? (extra > 3 ? '#56391233' : '#986e41a6') : (path === stone ? pal.roadStone : pal.roadDirt);
      ctx.stroke(path);
    }
  }
  const rand = randomStream(world.seed + 796);
  for (const r of routes) paving(ctx, rand, r.start, r.bend, r.end, r.stone);
  for (const t of tiles) if (t.bridge) drawBridge(ctx, world, t, pal);
  ctx.restore();
}
