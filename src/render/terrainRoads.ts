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

function paving(
  ctx: Brush,
  rand: Random,
  start: Point,
  bend: Point,
  end: Point,
  stone: boolean,
  snowCovered: boolean,
  tribeId: string,
): void {
  const length = Math.hypot(bend.x - start.x, bend.y - start.y) + Math.hypot(end.x - bend.x, end.y - bend.y);
  const isModernCity = tribeId === 'tribe_tongzhou';
  const isFoundry = tribeId === 'tribe_chitong';
  const isAstral = tribeId === 'tribe_xingqiong';

  if (isModernCity) {
    // Realistic Beijing asphalt road: crisp white dashed lane centerline + subtle curb highlight
    const dashes = Math.max(2, Math.round(length / 9));
    ctx.save();
    ctx.strokeStyle = snowCovered ? 'rgba(232, 240, 248, 0.72)' : 'rgba(252, 250, 242, 0.86)';
    ctx.lineWidth = stone ? 1.15 : 0.85;
    for (let i = 0; i < dashes; i++) {
      if (i % 2 === 1) continue;
      const t0 = i / dashes;
      const t1 = Math.min(1, (i + 0.55) / dashes);
      const s0 = 1 - t0, s1 = 1 - t1;
      const x0 = start.x * s0 * s0 + bend.x * 2 * s0 * t0 + end.x * t0 * t0;
      const y0 = start.y * s0 * s0 + bend.y * 2 * s0 * t0 + end.y * t0 * t0;
      const x1 = start.x * s1 * s1 + bend.x * 2 * s1 * t1 + end.x * t1 * t1;
      const y1 = start.y * s1 * s1 + bend.y * 2 * s1 * t1 + end.y * t1 * t1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const count = Math.max(2, Math.round(length / (stone ? 4.4 : 6)));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.25 + rand() * 0.5) / count, s = 1 - t;
    const x = start.x * s * s + bend.x * 2 * s * t + end.x * t * t;
    const y = start.y * s * s + bend.y * 2 * s * t + end.y * t * t;
    const dx = s * (bend.x - start.x) + t * (end.x - bend.x);
    const dy = s * (bend.y - start.y) + t * (end.y - bend.y);
    const angle = Math.atan2(dy, dx);
    const w = Math.cos(angle), h = Math.sin(angle);
    if (isFoundry && stone) {
      // Copper-steam railway sleepers & twin iron tracks!
      dab(ctx, '#463226c0', x, y, 3.6, 0.75, angle + Math.PI / 2);
      dab(ctx, '#b9956eb8', x + 2.1 * h, y - 2.1 * w, 2.2, 0.45, angle);
      dab(ctx, '#b9956eb8', x - 2.1 * h, y + 2.1 * w, 2.2, 0.45, angle);
      continue;
    }
    if (stone) {
      const stoneA = snowCovered ? '#eef5fb' : isAstral ? '#f2f7ff' : '#e1cca7';
      const stoneB = snowCovered ? '#c9d7e3' : isAstral ? '#cbd9f0' : '#cdb797';
      const mortar = snowCovered ? '#8ea0b258' : '#68533e70';
      for (let row = -1; row <= 1; row++) {
        const along = row === 0 ? 0 : 2.2 * rand() - 1.6;
        const px = x + 2.8 * row * h + along * w, py = y - 2.8 * row * w + along * h;
        const size = 1.6 + rand() * 0.86;
        dab(ctx, mortar, px, py + 0.5, size + 0.15, 1.5, angle);
        dab(ctx, rand() > 0.5 ? stoneA : stoneB, px, py, size, 1.32, angle);
      }
    } else {
      const side = rand() < 0.5 ? 1 : -1;
      dab(ctx, snowCovered ? '#9aa9b860' : '#956b3f62', x + 2 * side * h, y - 2 * side * w, rand() * 2.4 + 0.5, rand() * 0.52 + 0.23, angle);
      dab(ctx, snowCovered ? '#f6fbff90' : '#fff1b97f', x - 1.4 * side * h, y + 1.4 * side * w, rand() * 3, 0.6, angle);
    }
    const verge = (rand() < 0.5 ? 1 : -1) * (stone ? 5.7 : 4.45);
    const vergeCol = snowCovered
      ? (rand() < 0.45 ? '#e4eff7b8' : '#a7b8c788')
      : (rand() < 0.35 ? '#74533377' : '#d3b3769b');
    dab(ctx, vergeCol, x + verge * h, y - verge * w, rand() * 2.2 + 1, rand() + 0.5, angle);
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
  const isModernCity = world.tribeId === 'tribe_tongzhou';
  const intersections: Point[] = [];
  for (const t of tiles) {
    if (t.bridge || (!t.roadLevel && !t.protectedPark && !t.buildingId)) continue;
    const { x, y } = project(world, t);
    const rand = randomStream(world.seed + t.gx * 1789 + t.gy * 37);
    if (t.protectedPark) garden(ctx, rand, pal, x, y);
    if (t.buildingId) {
      wash(ctx, (pal.snowCovered ? '#9eb0be' : pal.soilRight) + '98', x, y, 28, 13);
      dab(ctx, pal.roadDirt + '8c', x, y, 15, 6.2);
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
      if (isModernCity) {
        intersections.push(center);
      } else {
        // Soft organic cobble plaza at street intersections
        const plazaBase = pal.snowCovered ? '#c4d2de88' : paved ? '#d5c19e82' : '#c9a6726a';
        wash(ctx, plazaBase, center.x, center.y, paved ? 16 : 13, paved ? 8.5 : 6.8);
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
  const outerBorder = isModernCity ? '#b9c1c9b5' : pal.snowCovered ? '#8d9fae40' : '#56391233';
  const innerBorder = isModernCity ? '#737c86cc' : pal.snowCovered ? '#d2dee899' : '#986e41a6';
  for (const extra of [isModernCity ? 4.4 : 4.2, isModernCity ? 2.0 : 2.1, 0]) {
    for (const path of [dirt, stone]) {
      ctx.lineWidth = (path === stone ? (isModernCity ? 12.2 : 9.4) : (isModernCity ? 9.6 : 7.6)) + extra;
      ctx.strokeStyle = extra ? (extra > 3 ? outerBorder : innerBorder) : (path === stone ? pal.roadStone : pal.roadDirt);
      ctx.stroke(path);
    }
  }
  const rand = randomStream(world.seed + 796);
  for (const r of routes) paving(ctx, rand, r.start, r.bend, r.end, r.stone, pal.snowCovered, world.tribeId);

  // Crisp crosswalk zebra stripes at modern Beijing Tongzhou intersections!
  if (isModernCity && intersections.length > 0) {
    ctx.fillStyle = pal.snowCovered ? 'rgba(235, 244, 252, 0.72)' : 'rgba(252, 250, 245, 0.84)';
    for (const pt of intersections) {
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(pt.x + i * 3.1 - 0.8, pt.y - 4.2, 1.5, 2.2);
        ctx.fillRect(pt.x + i * 3.1 - 0.8, pt.y + 2.2, 1.5, 2.2);
      }
    }
  }
  for (const t of tiles) if (t.bridge) drawBridge(ctx, world, t, pal);
  ctx.restore();
}
