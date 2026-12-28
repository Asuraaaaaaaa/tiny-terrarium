import type { Tile, WorldState } from '../world/types';
import { ELEV_STEP } from './isoCamera';
import type { BiomeArtPalette } from './palette';
import {
  type Brush, type Contours, type Random, contours, dab, polygon, project, randomStream, wash,
} from './terrainGeometry';
import { blossoms, boulder, grain, tuft } from './terrainMaterials';

function falls(ctx: Brush, rand: Random, sea: Contours): void {
  for (const ring of sea.rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (!a.water || a.x <= b.x) continue;
      const height = 42 + 38 * rand();
      const curtain = ctx.createLinearGradient(a.x, a.y, a.x, a.y + height);
      curtain.addColorStop(0, '#82d1da');
      curtain.addColorStop(0.33, '#6ca9cbae');
      curtain.addColorStop(1, '#a2deff00');
      ctx.fillStyle = curtain;
      ctx.beginPath();
      ctx.moveTo(a.x + 0.5, a.y - 2);
      ctx.lineTo(b.x - 0.5, b.y - 2);
      ctx.lineTo(b.x - 2, b.y + height);
      ctx.lineTo(a.x + 1, a.y + height);
      ctx.fill();
      wash(ctx, '#e2fbff82', a.x, a.y + height * 0.82, 19, 10);
      for (let j = 0; j < 3; j++) {
        const t = rand(), x = t * a.x + (1 - t) * b.x, y = t * a.y + (1 - t) * b.y;
        polygon(ctx, '#dffdf895', x - 0.8, y - 2, x + 0.8, y - 1, x + rand() * 2, y + height * rand());
        dab(ctx, '#e7faffbb', x, y - 1, 1 + rand() * 3.5, rand() * 1.4);
      }
    }
  }
}

function water(ctx: Brush, world: WorldState, tiles: Tile[], coast: Contours, pal: BiomeArtPalette, sky: boolean): void {
  const rand = randomStream(world.seed + 384);
  const waterTiles = tiles.filter(t => t.terrain === 'water');
  // Floating islands contain rivers only. Along the coast fade the sandbar into
  // the backdrop, keeping the sea transparent outside the playable world.
  const sea = contours(world, tiles, 0);
  if (sky) rockFace(ctx, rand, pal, sea, true, false);
  ctx.save();
  if (!sky) {
    for (const ring of sea.rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const { x, y } = ring[i];
        wash(ctx, pal.waterDeep + '5e', x, y, 66, 47);
      }
    }
  }
  ctx.fillStyle = pal.waterDeep;
  ctx.fill(sea.path);
  if (sky) ctx.clip(sea.path);
  else ctx.globalCompositeOperation = 'source-atop';
  // Uneven submerged sandbanks soften the waterline. A succession of wide
  // contour strokes would leave distracting concentric rings around coves.
  for (const ring of coast.rings) {
    for (let i = 0; i < ring.length; i += 2) {
      const { x, y } = ring[i];
      const reach = 28 + rand() * 28;
      wash(ctx, pal.waterShallow + '93', x, y + ELEV_STEP * 0.75, reach, reach * 0.68);
      if (rand() < 0.52) wash(ctx, '#ecdf9878', x, y + 8, 23, 12);
    }
  }
  for (const t of waterTiles) {
    const { x, y } = project(world, t);
    if (rand() < 0.4) wash(ctx, '#143c5187', x, y, 46, 23);
    for (let j = 0; j < 7; j++) {
      const dx = (rand() - 0.5) * 40, dy = (rand() - 0.5) * 23;
      dab(ctx, j < 5 ? '#0f42513d' : '#beebd767', x + dx, y + dy, rand() * 7, rand() * 1.2, (rand() - 0.5) * 0.23);
    }
  }
  ctx.fillStyle = grain(ctx, true);
  ctx.save();
  ctx.resetTransform();
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  for (const ring of coast.rings) {
    for (const { x, y } of ring) {
      if (rand() < 0.15) {
        const cx = x + rand() * 66 - 33, cy = y + rand() * 58 - 18;
        for (let j = 0; j < 8; j++) {
          dab(ctx, j < 5 ? '#d8ffc785' : '#fffae5b6', cx + rand() * 21, cy + rand() * 8, rand() * 3 + 0.3, rand() * 0.65 + 0.2);
        }
      }
    }
  }
  ctx.restore();
  if (sky) falls(ctx, rand, sea);
}

function rockFace(ctx: Brush, rand: Random, pal: BiomeArtPalette, shape: Contours, floating: boolean, ridge: boolean): void {
  // Only the viewer-facing span of each ring exposes a vertical cross-section.
  // Vary the depth and slant of the rocks instead of extruding a uniform band.
  for (const points of shape.rings) {
    const centre = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const drop = points.map(({ x, y }) => {
      const wave = 0.5 + Math.sin(x * 0.061 + y * 0.045) * 0.28 + Math.sin(y * 0.21 - x * 0.12) * 0.22;
      return floating ? 14 + wave * 36 + rand() * 13 : ridge ? 2 + wave * 16 : 3 + wave * 8 + rand() * 2;
    });
    for (let i = 0; i < points.length; i++) {
      const a = points[i], k = (i + 1) % points.length, b = points[k];
      if (b.x >= a.x) continue;
      const left = a.y >= b.y;
      const base = floating ? (left ? '#656075' : '#384264') : left ? pal.cliffLeft : pal.cliffRight;
      const soil = floating ? (left ? '#83819a' : '#53718f') : left ? pal.soilLeft : pal.soilRight;
      const ax = a.x, bx = b.x, ay = a.y + drop[i], by = b.y + drop[k];
      const lean = floating ? Math.min(0.14, 38 / Math.max(1, Math.abs(centre - ax))) : 0;
      const footA = ax + (centre - ax) * lean;
      const footB = bx + (centre - bx) * lean;
      const mx = (ax + bx) / 2;
      if (ridge && Math.sin(mx * 0.04 + a.y * 0.021) + Math.sin(a.y * 0.092) < 0.42) {
        if (rand() > 0.5) wash(ctx, pal.cliffRight + '65', mx + 3, by - 5, 28 + rand() * 13, 18);
        if (rand() < 0.26) boulder(ctx, rand, pal, mx, by - 1, 3 + rand() * 6);
        continue;
      }
      if (!floating) {
        dab(ctx, ridge ? '#23232659' : '#133a365e', mx + 2, (ay + by) / 2, 9 + rand() * 9, 2 + rand() * 3);
      }
      polygon(ctx, base, ax + 0.55, a.y - 1, bx - 0.55, b.y - 1, footB - 0.65, by, footA + 0.65, ay);
      polygon(ctx, rand() < 0.45 ? soil : '#281f244d', ax, a.y, bx, b.y, footB, by, (mx + footA) / 2, ay - drop[i] * rand() * 0.75);
      polygon(ctx, '#2b27354a', footA, ay, (mx + footA) / 2, ay - drop[i] * 0.68, footB, by);
      if (!floating && rand() < 0.68) {
        const w = rand() * (ridge ? 9 : 6) + 1;
        boulder(ctx, rand, pal, mx, by + rand() * 3, w);
        if (!ridge && rand() < 0.72) dab(ctx, '#efffd5a6', mx - 2, by + 3, w, 0.57);
      }
      if (floating && rand() < 0.22) {
        const length = 6 + rand() * 19;
        polygon(ctx, '#4f85a8', footA - 3.2, ay - 7, footA + 4.2, ay - 10, footA, ay + length);
        polygon(ctx, '#c0f0fa', footA - 3.2, ay - 7, footA, ay - 11, footA, ay + length);
      }
    }
  }
}

function shoreDetails(ctx: Brush, rand: Random, shape: Contours, pal: BiomeArtPalette, ridge: boolean): void {
  for (const ring of shape.rings) {
    for (let i = 0; i < ring.length; i++) {
      const { x, y } = ring[i];
      const b = ring[(i + 1) % ring.length];
      const dx = b.x - x, dy = b.y - y;
      const norm = Math.max(1, Math.hypot(dx, dy));
      const nx = dy / norm, ny = -dx / norm;
      const patch = Math.sin(x * 0.074 - y * 0.053);
      if (rand() < (ridge ? 0.28 : 0.56)) {
        const w = (0.65 + rand() * 0.6) * (patch > 0 ? 7.4 : 3.4);
        const px = x + nx * 4, py = y + ny * 3 + (ridge || dx > 0 ? 0 : 6);
        if (!ridge) {
          dab(ctx, '#24474166', px + 3, py + 2, w * 1.6, w * 0.75);
          dab(ctx, '#ebffdb96', px - w * 0.55, py + 1, w * 0.98, 0.7);
          dab(ctx, '#ebffdb88', px + w * 0.5, py + 2.35, w * 0.84, 0.51);
        }
        boulder(ctx, rand, pal, px, py, w);
      }
      if (!ridge && rand() < 0.072) {
        const distance = rand() * 14 + 9;
        const px = x + nx * distance * 1.4, py = y + ny * distance + (dx > 0 ? 0 : 9);
        const w = 2.4 + rand() * 5;
        dab(ctx, '#1f464c63', px + 4, py + 2, w * 1.55, w * 0.7);
        dab(ctx, '#e6ffeb88', px, py + 1, w * 1.63, 0.78);
        dab(ctx, '#e6ffeb50', px + w * 0.55, py + 2.4, w * 0.81, 0.51);
        boulder(ctx, rand, pal, px, py, w);
      }
      if (patch < 0.55 && rand() < (ridge ? 0.32 : 0.78)) {
        const h = (4 + rand() * 8) * (ridge ? 0.68 : 1);
        tuft(ctx, rand, pal, x - nx * 1.6, y - ny, h, !ridge && patch < -0.54);
        if (!ridge && h > 8) {
          tuft(ctx, rand, pal, x + 3 - nx * 4, y - ny * 3, h * 0.83);
          tuft(ctx, rand, pal, x - 5 - nx * 6, y - ny * 3, h * 0.63);
        }
      }
      if (!pal.snowCovered && rand() < 0.12) {
        blossoms(ctx, rand, pal, x - nx * 5, y - ny * 3, rand() < 0.5 ? '#ffbf38' : '#f5dece', 3 + rand() * 4);
      }
    }
  }
}

function ground(ctx: Brush, world: WorldState, pal: BiomeArtPalette, tiles: Tile[], shape: Contours, z: number): void {
  const rand = randomStream(world.seed + z * 1013);
  ctx.save();
  ctx.fillStyle = pal.grassMid;
  ctx.fill(shape.path);
  ctx.clip(shape.path);

  // Lay broad areas of light underneath the fine surface texture. Neighbouring
  // patches overlap so neither the sand nor the forest ends in a diamond.
  for (const t of tiles) {
    const { x, y } = project(world, t, z);
    const stone = t.terrain === 'stone', sand = t.terrain === 'sand';
    const forest = t.terrain === 'forest_floor';
    const scree = Math.sin(x * .023 + y * .037) + Math.cos(y * .048 - x * .011);
    const rockColor = scree > .85 ? pal.cliffLeft : scree < -.4 ? pal.grassDark : pal.stoneTop;
    const color = stone ? rockColor : sand ? pal.sand : forest ? pal.forestFloor :
      rand() < 0.5 ? pal.grassLight : pal.grassDark;
    const radius = sand ? 40 : stone || forest ? 61 : 62 + rand() * 88;
    if (stone || sand || forest || rand() < 0.33) {
      wash(ctx, color + (stone || sand || forest ? 'ff' : '98'), x + rand() * 15 - 7, y + rand() * 9 - 4, radius, radius * 0.53);
    }
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = z === 1 ? 26 : 16;
  ctx.strokeStyle = pal.forestFloor + (z === 1 ? '29' : '10');
  ctx.stroke(shape.path);
  if (z === 1) {
    ctx.lineWidth = 11;
    ctx.strokeStyle = pal.sand + '65';
    ctx.stroke(shape.path);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fff3ab55';
    ctx.stroke(shape.path);
  }
  ctx.fillStyle = grain(ctx, false);
  ctx.fill(shape.path);

  ctx.restore();
  const flowers = world.tribeId === 'tribe_xingqiong'
    ? ['#96d4ff', '#ffe9a8', '#e6efff', '#c8b4ff']
    : world.tribeId === 'tribe_chitong'
      ? ['#e89048', '#f5c76a', '#c95c38']
      : world.tribeId === 'tribe_yingxue' || world.biome === 'sakura'
        ? ['#ff758d', '#ffd0e5', '#fff5f1']
        : world.season === 'autumn'
          ? ['#f7722f', '#ffd52a', '#fff4da']
          : ['#fd732e', '#ffe247', '#ffecbf', '#cc95e8'];
  for (const t of tiles) {
    const { x, y } = project(world, t, z);
    const stone = t.terrain === 'stone', sand = t.terrain === 'sand';
    const forest = t.terrain === 'forest_floor';
    if (t.elevation !== z) continue;
    const patch = Math.sin(x * 0.047 + y * 0.028) + Math.cos(y * 0.082 - x * 0.013);
    if (stone || sand) {
      if (stone) {
        // Small outcrops follow the same diagonal veins instead of repeating
        // an identical scatter of boulders on every tile of the highlands.
        if (patch > 1.14 && !t.roadLevel && !t.buildingId) {
          boulder(ctx, rand, pal, x - 6, y + 1, 9 + 7 * rand());
          boulder(ctx, rand, pal, x + 5, y + 5, 4 + 5 * rand());
        } else if (patch < -.45) {
          if (!pal.snowCovered) tuft(ctx, rand, pal, x, y, 7);
          continue;
        }
        // Geological rock strata cracks & mossy / ore-vein highlights so stone highlands feel sculpted, not flat
        const crackAngle = -0.35 + (rand() - 0.5) * 0.25;
        dab(ctx, '#2b2d3436', x + (rand() - 0.5) * 14, y + (rand() - 0.5) * 7, 10 + rand() * 8, 1.05, crackAngle);
        if (rand() < 0.42) {
          const accent = pal.snowCovered
            ? '#eef6fc72'
            : world.tribeId === 'tribe_chitong'
              ? '#c87e4255'
              : world.tribeId === 'tribe_xingqiong'
                ? '#9be6ff58'
                : pal.grassDark + '58';
          wash(ctx, accent, x + (rand() - 0.5) * 16, y + (rand() - 0.5) * 8, 13 + rand() * 8, 6 + rand() * 4);
        }
      }
      for (let i = 0; i < 3; i++) {
        const px = x + rand() * 38 - 19, py = y + rand() * 18 - 9;
        if (rand() < (stone ? 0.22 : 0.26)) boulder(ctx, rand, pal, px, py, 1.2 + rand() * (stone ? 6 : 2));
        else dab(ctx, '#6f50413d', px, py, rand() * 5, rand(), rand() * 0.66 - 0.33);
      }
    }
    if (patch < -0.35 && !forest) continue;
    const count = forest ? 4 : pal.snowCovered || sand || stone ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const px = x + rand() * 44 - 22, py = y + rand() * 21 - 10.5;
      if (i === 0 && !pal.snowCovered && rand() < (forest ? 0.35 : 0.145)) {
        blossoms(ctx, rand, pal, px, py, flowers[Math.floor(rand() * flowers.length)], 3 + rand() * 3.5);
      } else if (!pal.snowCovered || rand() < 0.29) {
        tuft(ctx, rand, pal, px, py, 1.7 + rand() * (forest ? 5.6 : 3));
      }
    }
  }
}

export function paintLandscape(ctx: Brush, world: WorldState, visible: Tile[], pal: BiomeArtPalette): void {
  const sky = world.tribeId === 'tribe_xingqiong';
  const mainland = visible.filter(t => t.zone !== 'sky_isle');
  const islands = visible.filter(t => t.zone === 'sky_isle');
  const rand = randomStream(world.seed);
  for (const group of [mainland, islands]) {
    if (!group.length) continue;
    const floating = group === islands;
    const land = group.filter(t => t.terrain !== 'water');
    const base = group === islands ? 3 : 1;
    const peak = land.reduce((m, t) => Math.max(m, t.elevation), base);
    for (let z = base; z <= peak; z++) {
      const tiles = land.filter(t => t.elevation >= z);
      const shape = contours(world, tiles, z);
      if (z === base && group === mainland) water(ctx, world, mainland, shape, pal, sky);
      const ridge = z > base;
      rockFace(ctx, rand, pal, shape, floating && !ridge, ridge);
      ground(ctx, world, pal, tiles, shape, z);
      shoreDetails(ctx, rand, shape, pal, floating || ridge || sky);
    }
  }
}
