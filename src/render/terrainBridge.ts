import { tileAt } from '../world/mapGen';
import type { Tile, WorldState } from '../world/types';
import { ELEV_STEP, TILE_W } from './isoCamera';
import type { BiomeArtPalette } from './palette';
import { type Brush, dab, polygon, project, randomStream, wash } from './terrainGeometry';
import { boulder, tuft } from './terrainMaterials';

interface Span {
  dx: number;
  dy: number;
  start: Tile;
  count: number;
}

function alongX(world: WorldState, tile: Tile): number {
  // Prefer contiguous bridge tiles. For a single user-placed tile, point
  // across the channel towards the nearest dry land.
  const neighbor = (dx: number, dy: number) => {
    const n = tileAt(world, tile.gx + dx, tile.gy + dy);
    if (!n?.unlocked || n.terrain === 'sky_void') return 0;
    return n.bridge ? 3 : n.terrain === 'water' ? 0 : 1;
  };
  return neighbor(1, 0) + neighbor(-1, 0) >= neighbor(0, 1) + neighbor(0, -1) ? 1 : 0;
}

function spanAt(world: WorldState, tile: Tile): Span {
  const dx = alongX(world, tile), dy = 1 - dx;
  let start = tile, end = tile, count = 1;
  while (true) {
    const t = tileAt(world, start.gx - dx, start.gy - dy);
    if (!t?.unlocked || !t.bridge || alongX(world, t) !== dx) break;
    start = t;
    count++;
  }
  while (true) {
    const t = tileAt(world, end.gx + dx, end.gy + dy);
    if (!t?.unlocked || !t.bridge || alongX(world, t) !== dx) break;
    end = t;
    count++;
  }
  return { dx, dy, start, count };
}

const abutment = 0.72;

function rise(span: Span, t: number): number {
  const peak = span.start.bridgeMaterial === 'stone' ? Math.min(11, span.count * 3) : 2.5;
  return 4 * peak * t * (1 - t);
}

// The simulation stores the underlying water elevation on a bridge tile.
// Keep the feet of crossing actors on the same curve used to paint the deck.
export function bridgeElevation(world: WorldState, tile: Tile, gx: number, gy: number): number {
  if (!tile.bridge) return tile.elevation;
  const span = spanAt(world, tile);
  const distance = (gx - span.start.gx) * span.dx + (gy - span.start.gy) * span.dy;
  return 1 + rise(span, (distance + abutment) / (span.count - 1 + 2 * abutment)) / ELEV_STEP;
}

export function drawBridge(ctx: Brush, world: WorldState, tile: Tile, pal: BiomeArtPalette): void {
  const span = spanAt(world, tile);
  if (span.start !== tile) return;

  const rand = randomStream(world.seed + tile.gy * 13 + tile.gx);
  const stone = tile.bridgeMaterial === 'stone';
  const width = stone ? 10 : 8.5;
  const length = (span.count - 1 + abutment * 2) * TILE_W * 0.5;
  const start = project(world, span.start, 1);
  const dir = span.dx ? 1 : -1;
  ctx.save();
  ctx.translate(start.x - dir * abutment * TILE_W / 2, start.y - abutment * TILE_W / 4);
  ctx.scale(dir, 1);
  const deck = (x: number) => x * 0.5 - rise(span, x / length);
  const soffit = (x: number) => deck(x) + (stone ? 6 + 11 * Math.pow(2 * x / length - 1, 2) : 4);
  const line = (color: string, w: number, x1: number, y1: number, x2: number, y2: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  ctx.lineCap = 'round';
  for (const x of [0, length]) {
    wash(ctx, pal.roadDirt, x, deck(x), 27, 15);
    dab(ctx, pal.roadDirt + 'c5', x, deck(x), 13, 6.4, -0.34);
  }
  line('#102a304a', 17, 0, 17, length - 10, length / 2 + 12);
  line('#0f252d40', 11, 0, 16, length - 10, length / 2 + 11);
  const pieces = Math.ceil(length / (stone ? 6 : 4.2));
  for (let i = 0; i < pieces; i++) {
    const a = i * length / pieces, b = (i + 1) * length / pieces;
    const ay = deck(a), by = deck(b);
    const h = width * 0.5;
    // Dark soffit, sunlit edge blocks and individual deck boards.
    const insetA = Math.min(width, length * 0.5 - a);
    const insetB = Math.min(width, length * 0.5 - b);
    if (a < length * 0.5 + width) {
      polygon(ctx, stone ? '#3a3634' : '#432f24', a + insetA, soffit(a) - insetA * 0.5,
        b + insetB, soffit(b) - insetB * 0.5, b - width, soffit(b) + h, a - width, soffit(a) + h);
    }
    polygon(ctx, '#40302a', a - width - 0.5, ay + h - 1, b - width + 0.3, by + h - 1,
      b - width + 0.3, soffit(b) + h, a - width - 0.5, soffit(a) + h);
    polygon(ctx, stone ? ['#877767', '#998977', '#716354'][i % 3] : '#8b5936',
      a - width, ay + h, b - width - 0.6, by + h, b - width - 0.9, soffit(b) + h - 1, a - width, soffit(a) + h - 1);
    if (stone && (i < 3 || i >= pieces - 3)) {
      line('#6a584e', 0.8, a - width, ay + h + 4, b - width, by + h + 4);
      line('#675340', 0.7, a - width, ay + h + 8, b - width, by + h + 8);
    }
    if (stone) line('#dac29e', 0.9, a - width, soffit(a) + h - 1, b - width - 0.7, soffit(b) + h - 1);
    polygon(ctx, stone ? '#786351' : '#5b3e25', a - width - 0.4, ay + h, b - width + 0.4, by + h,
      b + width + 0.4, by - h, a + width - 0.4, ay - h);
    polygon(ctx, (stone ? ['#d7c3a5', '#cbb696', '#bda489'] : ['#bf884d', '#b67a44', '#d19753'])[i % 3],
      a - width + 0.35, ay + h, b - width - 0.35, by + h, b + width - 0.35, by - h, a + width + 0.35, ay - h);
    if (stone) line('#74685a8c', 0.74, a, ay, b, by);
    line('#ffe0a6b0', 0.77, a - width + 1, ay + h, a + width, ay - h);
  }

  const posts = Math.ceil(length / (stone ? 13 : 16));
  const isModernCity = world.tribeId === 'tribe_tongzhou';
  const isCanal = !isModernCity && (world.archStyle === 'oriental' || world.tribeId === 'tribe_yingxue');
  const isFoundry = world.tribeId === 'tribe_chitong';
  const isAstral = world.tribeId === 'tribe_xingqiong';
  const isAlpine = !isModernCity && (world.archStyle === 'nordic' || world.tribeId === 'tribe_lindong');

  // Iconic Tongzhou Qianhe Xielu white modern arched cable-stayed pedestrian bridge!
  if (isModernCity) {
    ctx.save();
    ctx.strokeStyle = '#f2f7fc';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, deck(0) - 4);
    ctx.quadraticCurveTo(length * 0.5, deck(length * 0.5) - 26, length, deck(length) - 4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(130, 198, 232, 0.72)';
    ctx.lineWidth = 0.75;
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      const sx = t * length;
      const syDeck = deck(sx) - 3;
      const syArch = (1 - t) * (1 - t) * (deck(0) - 4) + 2 * (1 - t) * t * (deck(length * 0.5) - 26) + t * t * (deck(length) - 4);
      ctx.beginPath();
      ctx.moveTo(sx, syDeck);
      ctx.lineTo(sx, syArch);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const side of [1, -1]) {
    for (let i = 0; i <= posts; i++) {
      const a = i * length / posts, b = (i + 1) * length / posts;
      const x = a + side * width, y = deck(a) - side * width * 0.5;
      const x2 = b + side * width, y2 = deck(b) - side * width * 0.5;
      const post = stone ? 5 : 7;
      if (i < posts) {
        const railDark = isFoundry ? '#4f3a32' : isAstral ? '#9cb2c8' : stone ? '#725e50' : '#5c3823';
        const railLit = isFoundry ? '#c88c52' : isAstral ? '#eef6ff' : stone ? '#ecd8b2' : '#ecad66';
        line(railDark, stone ? 3.9 : 2, x, y - post + 2, x2, y2 - post + 2);
        line(railLit, 1.2, x, y - post, x2, y2 - post);
      }
      const pier = !stone && side < 0 && i % 2 !== 0 && i < posts;
      const postColor = isFoundry ? '#5b4338' : isAstral ? '#c8d9ea' : stone ? '#857766' : '#664326';
      line(postColor, stone ? 3.5 : 2.7, x, y - post - 1, x, pier ? a / 2 + 20 : y + 1);
      dab(ctx, isAstral ? '#e8f7ff' : stone ? '#f4dfba' : '#efb467', x, y - post - 1, 1.8, 1.1);

      // Tribe-distinctive bridgehead accents at ends and center!
      if (i === 0 || i === posts || (posts >= 4 && i === Math.floor(posts / 2))) {
        if (isCanal) {
          dab(ctx, '#c93c28', x, y - post - 3.6, 2.0, 2.5);
          dab(ctx, '#ffd068', x, y - post - 3.6, 0.9, 1.7);
        } else if (isAstral) {
          dab(ctx, '#8ee8ff', x, y - post - 4.0, 1.7, 2.6);
          dab(ctx, '#ffffff', x, y - post - 4.4, 0.8, 1.2);
        } else if (isFoundry) {
          dab(ctx, '#d48d46', x, y - post - 3.0, 1.8, 1.4);
          dab(ctx, '#ffe49c', x, y - post - 3.4, 0.9, 0.9);
        } else if (isAlpine && (i === 0 || i === posts)) {
          dab(ctx, '#ffab48', x, y - post - 3.4, 1.6, 1.9);
        }
      }
    }
  }
  for (const edge of [0, length]) {
    const x = edge - width;
    const y = deck(edge) + width / 2;
    const side = edge ? 1 : -1;
    for (let i = 0; i < 4; i++) {
      boulder(ctx, rand, pal, x + (rand() * 9 - 2.5) * side, y + 9 + rand() * 5, 3 + rand() * 5);
    }
    tuft(ctx, rand, pal, x + side * 6, y + 13, 9);
    tuft(ctx, rand, pal, x - side * 1.8, y + 15, 6);
  }
  ctx.restore();
}
