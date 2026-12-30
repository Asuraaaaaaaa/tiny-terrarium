import { extensions, frontierLevel, reachableTiles } from './frontier';
import { sizeLevel } from './tribeSize';
import { tileAt } from './mapGen';
import { findPath, isWalkable } from './pathfinding';
import type { BuildingKind, Tile, Villager, WorldState } from './types';

// Construction crews and the player buy the same plans.
export const townPlans = {
  joinery: [12, 4], pottery: [8, 10], tailor: [10, 4], nursery: [10, 6],
  granary: [14, 6], bakery: [10, 6], cider_house: [12, 5], apiary: [8, 2],
  town_hall: [22, 20], theatre: [20, 16], post_office: [12, 8], school: [16, 10],
  inn: [16, 8], teahouse: [12, 6], florist: [8, 4], bazaar: [16, 8],
} as const;
export type TownKind = keyof typeof townPlans;
export const townNames: Record<TownKind, string> = {
  joinery: '木匠工坊', pottery: '双烟囱陶窑', tailor: '彩线裁缝铺', nursery: '育苗温室',
  granary: '丰收谷仓', bakery: '麦香面包房', cider_house: '苹果酿坊', apiary: '花田蜂场',
  town_hall: '市政厅', theatre: '红幕剧院', post_office: '红砖邮局', school: '钟声学堂',
  inn: '长灯旅店', teahouse: '藤花茶馆', florist: '春日花店', bazaar: '彩篷商廊',
};

export function isTownKind(kind: BuildingKind): kind is TownKind {
  return Object.hasOwn(townPlans, kind);
}

type Quarter = {
  id?: Tile['frontier'];
  name: string;
  x: number;
  y: number;
  people: number;
  // A short street grows around each focal point, in local grid coordinates.
  streets: [number, number, TownKind[]][];
};
const quarters: Quarter[] = [
  { ...extensions[0], streets: [
    [0, -3, ['joinery', 'pottery', 'tailor', 'teahouse']],
    [1, 4, ['nursery', 'florist', 'inn', 'bakery', 'post_office', 'bazaar']],
  ] },
  { ...extensions[1], streets: [
    [-4, 0, ['granary', 'apiary', 'cider_house', 'nursery', 'apiary']],
    [3, -3, ['bakery', 'bazaar', 'florist', 'teahouse', 'inn']],
    [4, 3, ['school', 'post_office', 'tailor', 'pottery', 'nursery']],
  ] },
  { ...extensions[2], streets: [
    [-1, -2, ['town_hall', 'post_office', 'theatre', 'florist', 'teahouse', 'school']],
    [-6, 2, ['bazaar', 'tailor', 'bakery', 'inn', 'pottery', 'joinery']],
    [5, -3, ['inn', 'cider_house', 'bazaar', 'bakery', 'tailor']],
    [3, 4, ['nursery', 'teahouse', 'florist', 'apiary']],
  ] },
  { name: '老街', x: 17, y: 19, people: 24, streets: [
    [0, 0, ['bakery', 'florist', 'post_office', 'school', 'teahouse', 'inn']],
  ] },
];

function nextShop(w: WorldState, q: Quarter) {
  const existing = new Map<TownKind, number>();
  for (const b of w.buildings) {
    if (isTownKind(b.kind) && tileAt(w, b.gx, b.gy)?.frontier === q.id) {
      existing.set(b.kind, (existing.get(b.kind) ?? 0) + 1);
    }
  }
  // Hand-built and unfinished shops count. A mature save can catch up in
  // any quarter without storing another progress counter or replacing a lot.
  let index = 0;
  for (const [dx, dy, kinds] of q.streets) {
    for (const kind of kinds) {
      if (index >= 4 + w.villagers.length - q.people) return;
      const count = existing.get(kind) ?? 0;
      if (!count) return { kind, q, index, x: q.x + dx, y: q.y + dy };
      existing.set(kind, count - 1);
      index++;
    }
  }
}

type Shop = NonNullable<ReturnType<typeof nextShop>>;
const directions = [[0,1], [1,0], [-1,0], [0,-1]];

// Score in both grid and projected coordinates. Leave the street in front
// of taller facades visible even when a parallel lane climbs behind them.
function lotScore(w: WorldState, t: Tile, shop: Shop) {
  if (t.elevation >= 3 || t.terrain === 'sand') return -Infinity;
  const distance = Math.hypot(t.gx - shop.x, t.gy - shop.y);
  if (distance > 9) return -Infinity;
  let score = -distance * 1.4;
  const farm = ['granary', 'nursery', 'apiary', 'cider_house'].includes(shop.kind);
  if (t.district) score += t.district === (farm ? 'agricultural' : 'commercial') ? 10 : -15;
  for (const b of w.buildings) {
    const dx = t.gx - b.gx, dy = t.gy - b.gy;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) continue;
    const d2 = dx*dx + dy*dy;
    if (d2 < 4) return -Infinity;
    if (Math.abs(dx - dy) < 2 && Math.abs(dx + dy) < 5) score -= 6;
    if (d2 <= 10) score += .7;
    if (b.kind === shop.kind) score -= 5;
  }
  if (w.villagers.some(v => Math.hypot(v.gx-t.gx, v.gy-t.gy) < .9 ||
      v.path.some(p => p.gx === t.gx && p.gy === t.gy)) ||
      w.pets.some(p => Math.hypot(p.gx-t.gx, p.gy-t.gy) < .9)) return -Infinity;
  return score;
}

// Grow only from a usable street, tracing short lanes through vacant plots.
// This also keeps the approach clear for builders and for later visitors.
function shopLot(w: WorldState, shop: Shop, reachable: Set<Tile>, hub: { gx: number; gy: number }) {
  const queue: Tile[] = [];
  const parent = new Map<Tile, Tile>();
  for (const t of reachable) {
    if (t.roadLevel && !t.buildingId && t.frontier === shop.q.id && !t.bridge) queue.push(t);
  }
  const candidates: { lot: Tile; score: number }[] = [];
  let edge = queue.length, depth = 1;
  for (let i = 0; i < queue.length; i++) {
    if (i === edge) {
      if (++depth > 7) break;
      edge = queue.length;
    }
    const t = queue[i];
    for (const [dx, dy] of directions) {
      const n = tileAt(w, t.gx + dx, t.gy + dy);
      if (!n || n.frontier !== shop.q.id || parent.has(n) || n.roadLevel || n.handPaved ||
          n.bridge || n.garden || n.protectedPark || n.resource || !isWalkable(n)) continue;
      parent.set(n, t);
      queue.push(n);
      const score = lotScore(w, n, shop) - depth * .85;
      if (score > -Infinity) candidates.push({ lot: n, score });
    }
  }
  // Skip a pinch point even if it has the highest score. A shop must
  // never isolate an existing street or strand someone behind the site.
  const choice = candidates.sort((a,b) => b.score-a.score).find(({lot}) =>
    reachableTiles(w.tiles, w.gridW, hub, lot).size === reachable.size - 1);
  if (!choice) return;
  const { lot } = choice;
  const lane: Tile[] = [];
  for (let p = parent.get(lot); p && !p.roadLevel; p = parent.get(p)) lane.push(p);
  return { lot, lane };
}

export function planTownStreet(w: WorldState) {
  const target = sizeLevel(w);
  const level = Math.min(frontierLevel(w), target);
  // A village that stays on the original island can still grow its old street.
  if ((!level && target > 0) || w.era < 7 || w.crisis.active || w.resources.food < 80 || w.society.rating < 55) return;
  const next = level < target ? extensions[level] : undefined;
  const spareWood = w.resources.wood - 25 - (next?.wood ?? 0);
  const spareStone = w.resources.stone - 20 - (next?.stone ?? 0);
  const requests = quarters.filter((q, i) => !q.id || i < level)
    .map(q => nextShop(w, q)).filter((s): s is Shop => !!s)
    .sort((a,b) => a.index - b.index);
  const hub = w.buildings.find(b => b.kind === 'campfire') ?? w.villagers[0];
  if (!hub) return;
  let reachable: Set<Tile> | undefined;
  for (const shop of requests) {
    const [wood, stone] = townPlans[shop.kind];
    if (wood > spareWood || stone > spareStone) continue;
    reachable ??= reachableTiles(w.tiles, w.gridW, hub);
    const site = shopLot(w, shop, reachable, hub);
    if (!site) continue;
    return { ...site, kind: shop.kind, name: shop.q.name, wood, stone };
  }
}

const errands: Record<TownKind, string> = {
  joinery: '去木匠工坊挑一块做书架的好木料。', pottery: '陶窑开窑了，去看看上次捏的杯子。', tailor: '去裁缝铺给外衣配几颗扣子。', nursery: '去温室给刚出芽的小苗浇水。',
  granary: '去谷仓看看今年的收成。', bakery: '闻到面包香了，去看看今天烤了什么。', cider_house: '去酿坊尝一杯新榨的苹果汁。', apiary: '去蜂场看看新割的蜂蜜。',
  town_hall: '去市政厅看看街坊的新提议。', theatre: '去红幕剧院听今晚的演出。', post_office: '去邮局寄一张手绘明信片。', school: '去学堂看看今天的课。',
  inn: '去旅店听听远方的故事。', teahouse: '去茶馆坐坐，等一壶热茶。', florist: '去花店挑一束窗台上的花。', bazaar: '趁商廊还热闹，去逛一圈。',
};

const hobbies: Partial<Record<TownKind, Villager['hobby']>> = {
  bakery: 'baking', nursery: 'gardening', florist: 'gardening', theatre: 'music', school: 'painting',
};

// Pick a front door close to home or to the current errand. A partial
// path from A* is useful for exploration, but cannot count as a visit.
export function startTownVisit(
  w: WorldState,
  v: Villager,
  opts?: { preferDistrict?: Tile['frontier']; crossTown?: boolean },
) {
  const h = w.timeOfDay;
  if (h < 6 || h >= 22 || w.crisis.active || v.carrying || v.illness !== 'none') return false;
  const home = w.buildings.find(b => b.id === v.homeId) ?? v;
  const origin = opts?.preferDistrict !== undefined ? home : Math.random() < .55 ? home : v;
  const curDistrict = tileAt(w, v.gx, v.gy)?.frontier;
  const hasFrontierShops = w.buildings.some(
    b => isTownKind(b.kind) && b.progress >= 1 && !!tileAt(w, b.gx, b.gy)?.frontier,
  );
  // Unique venues and newly opened outer districts draw visitors from across town,
  // including older saves where nearly all housing sits in the original island.
  const outing = opts?.crossTown ?? (
    (v.stage === 'adult' || v.stage === 'elder') &&
    Math.random() < (hasFrontierShops ? .42 : .18)
  );
  let choice: { kind: TownKind; door: Tile; score: number } | undefined;
  for (const b of w.buildings) {
    const kind = b.kind;
    if (!isTownKind(kind) || b.progress < 1 || b.burning || (b.wear ?? 0) >= 60) continue;
    if (h >= 18 && !['theatre','inn','teahouse','bazaar','bakery','florist'].includes(kind)) continue;
    if (kind === 'theatre' && h < 16) continue;
    if (v.stage === 'child' && kind !== 'school') continue;
    const shopDistrict = tileAt(w, b.gx, b.gy)?.frontier;
    if (opts?.preferDistrict !== undefined && shopDistrict !== opts.preferDistrict) continue;
    const distance = Math.hypot(b.gx - origin.gx, b.gy - origin.gy);
    const landmark = outing && kind === (h >= 16 ? 'theatre' : 'town_hall');
    const crossDistrictShop = outing && !!shopDistrict && shopDistrict !== curDistrict;
    const returningHomeDistrict = opts?.preferDistrict !== undefined && shopDistrict === opts.preferDistrict;
    if (!landmark && !crossDistrictShop && !returningHomeDistrict && distance > 13) continue;
    const score = landmark
      ? 24 + Math.random() * 6
      : crossDistrictShop
        ? 16 + (hobbies[kind] === v.hobby ? 5 : 0) - distance * 0.12 + Math.random() * 14
        : (hobbies[kind] === v.hobby ? 6 : 0) - distance + Math.random() * 10;
    if (choice && choice.score >= score) continue;
    for (const [dx,dy] of directions) {
      const door = tileAt(w, b.gx + dx, b.gy + dy);
      if (!door || !door.roadLevel || !isWalkable(door)) continue;
      if (w.villagers.some(o => {
        const dest = o.path.at(-1) ?? o;
        return Math.round(dest.gx) === door.gx && Math.round(dest.gy) === door.gy;
      })) continue;
      choice = { kind, door, score };
      break;
    }
  }
  if (!choice) return false;
  const { kind, door } = choice;
  const route = findPath(w, v.gx, v.gy, door.gx, door.gy);
  const end = route.at(-1);
  if (!end || end.gx !== door.gx || end.gy !== door.gy) return false;
  v.path = route;
  v.thought = errands[kind];
  v.task = hobbies[kind] === v.hobby ? 'hobby' : 'wander';
  v.taskTimer = 4 + Math.random() * 3;
  return true;
}
