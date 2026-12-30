import { localEra } from '../world/evolution';
import { streetPlan } from '../world/streets';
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
    x: x + Math.sin(y * 0.063 + world.seed) * 5.4,
    y: y + Math.cos(x * 0.066 + world.seed) * 2.8,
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
  era: number,
): void {
  const length = Math.hypot(bend.x - start.x, bend.y - start.y) + Math.hypot(end.x - bend.x, end.y - bend.y);
  const isFoundry = era === 6 && tribeId === 'tribe_chitong';
  const isAstral = era === 7 || (era >= 5 && tribeId === 'tribe_xingqiong');
  const isCanal = tribeId === 'tribe_yingxue';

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
      const stoneA = snowCovered ? '#d2e1eb' : isAstral ? '#f4f8ff' : isCanal ? '#bec7d0' : '#e1cca7';
      const stoneB = snowCovered ? '#a0b4c4' : isAstral ? '#cfdcf2' : isCanal ? '#9aa5b0' : '#cdb797';
      const mortar = snowCovered ? '#8ea0b258' : isAstral ? '#b89f6868' : isCanal ? '#4f5d6b66' : '#68533e70';
      for (let row = -1; row <= 1; row++) {
        const along = row === 0 ? 0 : 2.2 * rand() - 1.6;
        const px = x + 2.8 * row * h + along * w, py = y - 2.8 * row * w + along * h;
        const size = 1.6 + rand() * 0.86;
        dab(ctx, mortar, px, py + 0.5, size + 0.15, 1.5, angle);
        dab(ctx, rand() > 0.5 ? stoneA : stoneB, px, py, size, 1.32, angle);
      }
      if (era === 6 && i % 2 === 0) {
        dab(ctx,'#a66a30',x+3*h,y-3*w,2,.71,angle);
        dab(ctx,'#ffd781',x+3*h,y-3*w,1.55,.35,angle);
      } else if (isAstral && i % 3 === 1) {
        // Subtle champagne-gold inlaid celestial avenue trim
        dab(ctx, '#ebd28ea8', x, y, 1.9, 0.45, angle);
      } else if (isCanal && !snowCovered && rand() < 0.24) {
        // Stray sakura petals resting on Jiangnan blue-grey flagstone alleys
        const side = rand() < 0.5 ? 1 : -1;
        dab(ctx, '#ffc2d6c4', x + side * 4.2 * h, y - side * 4.2 * w, 1.35, 0.8, angle);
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
  const era = localEra(world,3);
  const routes: { start: Point; bend: Point; end: Point; stone: boolean }[] = [];
  const dirt = new Path2D(), stone = new Path2D();
  // Old saves can contain complete grids. Keep their simulation data intact,
  // with thin grass-grown paths outside the inhabited street network.
  const land = tiles.filter(t => t.terrain !== 'water');
  const verges = land.filter(t => t.roadLevel).length > land.length * 0.18
    ? streetPlan(world) : new Set<Tile>();
  const lane = (t: Tile | null | undefined) => !!t?.roadLevel && !verges.has(t);
  for (const t of verges) {
    const a = node(world, t);
    const rng = randomStream(world.seed + 571 * t.gx + 41 * t.gy);
    for (const [dx, dy] of cardinal) {
      const n = tileAt(world, t.gx + dx, t.gy + dy);
      if (!n?.roadLevel || !n.unlocked) continue;
      const b = node(world, n);
      for (let i = 0; i < 4; i++) {
        const f = (i + rng()) / 8;
        dab(ctx, pal.snowCovered ? '#8293a142' : '#d2b17c68', a.x + f*(b.x-a.x), a.y + f*(b.y-a.y) + rng()*2, 2.4, 1.1);
      }
    }
    if (!t.resource && !pal.snowCovered && rng() < .28) garden(ctx, rng, pal, a.x, a.y);
  }
  for (const t of tiles) {
    if (t.bridge || (!t.roadLevel && !t.protectedPark && !t.buildingId)) continue;
    const { x, y } = project(world, t);
    const rand = randomStream(world.seed + t.gx * 1789 + t.gy * 37);
    if (t.protectedPark) {
      garden(ctx,rand,pal,x,y);
      if (era >= 4 && !t.buildingId && !t.resource && !t.garden && !t.roadLevel && !pal.snowCovered) {
        const color = era === 7 ? '#aafafa' : era >= 5 ? '#b293cb' : '#ed7982';
        for (const side of [-1,1]) {
          dab(ctx,'#60834cba',x+side*8,y+2,5.1,2.6);
          for (let j=0;j<4;j++) dab(ctx,color,x+side*(5+2*j),y+rand()*2,1.34,1.06);
        }
      }
    }
    if (t.buildingId) {
      wash(ctx, (pal.snowCovered ? '#9eb0be' : pal.soilRight) + '98', x, y, 28, 13);
      dab(ctx, pal.roadDirt + '8c', x, y, 15, 6.2);
    }
    if (!lane(t)) continue;
    const center = node(world, t);
    const neighbors: Point[] = [];
    for (const [dx, dy] of offsets) {
      const n = tileAt(world, t.gx + dx, t.gy + dy);
      if (!n?.unlocked || !(n.bridge || n.buildingId || lane(n))) continue;
      if (dx && dy) {
        const a = tileAt(world, t.gx + dx, t.gy);
        const b = tileAt(world, t.gx, t.gy + dy);
        if (!isWalkable(a) || !isWalkable(b) || lane(a) || lane(b) || a?.bridge || b?.bridge) continue;
        if (n.buildingId && !n.roadLevel && cardinal.some(([u, v]) => lane(tileAt(world, n.gx + u, n.gy + v)))) continue;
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
      const plazaBase = pal.snowCovered
        ? '#c4d2de88'
        : world.tribeId === 'tribe_chitong'
          ? '#6f5b4e88'
          : world.tribeId === 'tribe_xingqiong'
            ? '#dce8fb90'
            : paved
              ? '#d5c19e82'
              : '#c9a6726a';
      wash(ctx, plazaBase, center.x, center.y, paved ? 16 : 13, paved ? 8.5 : 6.8);
      if (world.tribeId === 'tribe_chitong' && paved) {
        // Brass railway turntable ring at steam-city intersections!
        dab(ctx, '#4f3a2e90', center.x, center.y, 7.2, 3.8);
        dab(ctx, '#c8925288', center.x, center.y, 5.2, 2.6);
      } else if (world.tribeId === 'tribe_xingqiong' && paved) {
        // Star-compass mosaic at celestial plazas!
        dab(ctx, '#f2d98e88', center.x, center.y, 6.4, 3.2);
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
  const outerBorder = pal.snowCovered ? '#59718188' : '#56391233';
  const innerBorder = pal.snowCovered ? '#94aebf99' : '#986e41a6';
  for (const extra of [4.2, 2.1, 0]) {
    for (const path of [dirt, stone]) {
      ctx.lineWidth = (path === stone ? 9.4 : 7.6) + extra;
      ctx.strokeStyle = extra ? (extra > 3 ? outerBorder : innerBorder) : (path === stone ? pal.roadStone : pal.roadDirt);
      ctx.stroke(path);
    }
  }
  const rand = randomStream(world.seed + 796);
  for (const r of routes) paving(ctx, rand, r.start, r.bend, r.end, r.stone, pal.snowCovered, world.tribeId, era);
  for (const t of tiles) if (t.bridge) drawBridge(ctx, world, t, pal);
  ctx.restore();
}
