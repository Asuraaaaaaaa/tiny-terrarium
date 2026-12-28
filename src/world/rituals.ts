import { tileAt } from './mapGen';
import { findPath, isWalkable } from './pathfinding';
import type { Building, Tile, Villager, WorldState } from './types';

export function marketOpen(w: WorldState) {
  return (w.weather === 'clear' || w.weather === 'breeze') && w.timeOfDay >= 6 &&
    (w.timeOfDay < 19 || !!w.festival || w.activeEvent?.kind === 'bbq_night');
}

export function bridalFlowers(w: WorldState, b: Building) {
  return b.weddingDay !== undefined && w.dayCount >= b.weddingDay && w.dayCount - b.weddingDay < 3;
}

const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];

function riverSide(w: WorldState, t: Tile) {
  return sides.find(([x,y]) => {
    const n = tileAt(w, t.gx+x, t.gy+y);
    return n?.unlocked && n.terrain === 'water' && !n.bridge;
  });
}

// Offer a short outing after urgent jobs and ceremonies. A locked sunset
// still has one turn per village day. Never treat a partial A* path as arrival.
export function startEvening(w: WorldState, v: Villager): boolean {
  if (v.lastOutingDay === w.dayCount || v.illness !== 'none' || v.carrying || v.stage === 'child') return false;
  const winter = w.season === 'winter';
  const h = w.timeOfDay;
  if (winter) {
    if (h < 17 || h > 21 || v.role === 'guard') return false;
  } else if (h < 16.5 || h > 19 || !marketOpen(w) || (v.stage !== 'elder' && v.hobby !== 'fishing')) return false;

  const hearth = winter ? w.buildings.find(b => b.kind === 'campfire' && b.progress >= 1) : null;
  if (winter && !hearth) return false;
  // An inaccessible bank should not cause repeated map scans on every idle tick.
  v.lastOutingDay = w.dayCount;
  const spots = w.tiles.filter(t => {
    if (!isWalkable(t) || t.bridge || t.resource?.type === 'tree' || t.elevation > 1) return false;
    if (hearth) return Math.hypot(t.gx-hearth.gx, t.gy-hearth.gy) < 2.3;
    return !!riverSide(w,t) && Math.abs(t.gx-v.gx) + Math.abs(t.gy-v.gy) <= 14;
  });
  const occupied = new Set(w.villagers.filter(o => o.task === 'angling' || o.task === 'warm')
    .map(o => o.path[o.path.length-1] ?? o).map(p => Math.round(p.gx) + w.gridW * Math.round(p.gy)));
  const distance = (t: Tile) => Math.hypot(t.gx-v.gx, t.gy-v.gy);
  spots.sort((a,b) => distance(a)-distance(b));
  for (const t of spots.slice(0,12)) {
    if (occupied.has(t.gx + w.gridW * t.gy)) continue;
    const route = findPath(w,v.gx,v.gy,t.gx,t.gy);
    const end = route[route.length-1] ?? v;
    if (Math.round(end.gx) !== t.gx || Math.round(end.gy) !== t.gy || route.length > 15) continue;
    v.path = route;
    v.task = winter ? 'warm' : 'angling';
    v.taskTimer = winter ? 10 : 13;
    v.targetTile = { gx: t.gx, gy: t.gy };
    v.thought = winter ? '给大家带了几颗栗子，埋在炭火边慢慢烤。' : '晚霞落在水面上了，去老地方等鱼咬钩。';
    v.bubble = { text: winter ? '来烤栗子吧' : '收竿前再等一会', ttl: 3 };
    return true;
  }
  return false;
}

export function fishingSide(w: WorldState, v: Villager) {
  const bank = tileAt(w, v.gx, v.gy);
  return bank && riverSide(w,bank);
}
