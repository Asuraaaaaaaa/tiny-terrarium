import { tileAt } from './mapGen';
import { isWalkable } from './pathfinding';
import type { BuildingKind, Tile, WorldState } from './types';

function cross(w: WorldState, t: Tile) {
  const i = t.gy * w.gridW + t.gx;
  return [w.tiles[i - w.gridW], t.gx + 1 < w.gridW ? w.tiles[i + 1] : undefined,
    w.tiles[i + w.gridW], t.gx > 0 ? w.tiles[i - 1] : undefined].filter((v): v is Tile => !!v?.unlocked);
}

// Match paintRoads and findOrganicRoadPath on isolated diagonal links.
// Crossing a corner is legal only if both side tiles are walkable.
function streetNeighbors(w: WorldState, t: Tile) {
  const neighbors = cross(w, t);
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const n = tileAt(w, t.gx + dx, t.gy + dy);
      if (!n?.unlocked || (!n.roadLevel && !n.bridge && !n.buildingId)) continue;
      const a = tileAt(w, n.gx, t.gy), b = tileAt(w, t.gx, n.gy);
      if (!isWalkable(a) || !isWalkable(b) || a?.roadLevel || b?.roadLevel || a?.bridge || b?.bridge) continue;
      if (n.buildingId && !n.roadLevel && cross(w, n).some(u => u.roadLevel)) continue;
      neighbors.push(n);
    }
  }
  return neighbors;
}

// Maintain one frontage per building in each connected road network. Every
// bridge and hand-paved tile is a terminal. Keep the shortest paths back to
// the town centre, then turn redundant loops and unoccupied spurs into verges.
export function streetPlan(w: WorldState) {
  const streets = w.tiles.filter(t => t.unlocked && (t.bridge || t.roadLevel > 0));
  const pending = new Set(streets);
  const retained = new Set<Tile>();
  const hub = w.buildings.find(b => b.kind === 'fountain') ?? w.buildings.find(b => b.kind === 'campfire');
  const distance = (t: Tile) => Math.abs(t.gx - (hub?.gx ?? 17)) + Math.abs(t.gy - (hub?.gy ?? 19));
  streets.sort((a, b) => distance(a) - distance(b) || b.roadLevel - a.roadLevel);
  for (const root of streets) {
    if (!pending.delete(root)) continue;
    const queue = [root];
    const parent = new Map<Tile, Tile>();
    const served = new Set<string>();
    for (const t of queue) {
      const neighbors = streetNeighbors(w, t);
      let terminal = !!(t.bridge || t.handPaved || t.buildingId);
      for (const n of neighbors) {
        if (n.buildingId && !served.has(n.buildingId)) {
          terminal = true;
          served.add(n.buildingId);
        }
        if (pending.delete(n)) {
          parent.set(n, t);
          queue.push(n);
        }
      }
      if (terminal) {
        let p: Tile | undefined = t;
        while (p && !retained.has(p)) {
          retained.add(p);
          p = parent.get(p);
        }
      }
    }
    // Leave isolated small paths alone, including legacy hand-built trails.
    if (queue.length <= 5) for (const t of queue) retained.add(t);
  }
  return new Set(streets.filter(t => !retained.has(t) && t.roadLevel && !t.bridge && !t.buildingId));
}

export function pruneRedundantRoads(w: WorldState): number {
  const spare = streetPlan(w);
  for (const t of spare) {
    t.roadLevel = 0;
    t.footTraffic = 0;
    if (!t.resource && (t.gx * 13 + t.gy * 7 + w.seed) % 7 === 0) t.protectedPark = true;
  }
  if (spare.size) w.terrainVersion++;
  return spare.size;
}

// Scores are preferences only. The original era, terrain, access and clearance
// rules continue to decide which plots are actually legal.
export function siteAffinity(w: WorldState, t: Tile, kind: BuildingKind): number {
  const near = cross(w, t);
  const water = near.some(n => n.terrain === 'water');
  const frontage = near.filter(n => n.roadLevel || n.bridge).length;
  let score = frontage === 1 ? 4 : frontage > 1 ? 1 : 0;
  const civic = ['market','clocktower','fountain','clinic','library'].includes(kind);
  const mill = kind === 'windmill';
  const farm = kind === 'farm';
  const works = ['steam_works','quarry','storehouse','lumber_camp'].includes(kind);
  const home = kind === 'house';
  // A painted district is a preference, so essential buildings can still find space.
  if (t.district) {
    const matches = t.district === 'residential' ? home : t.district === 'commercial' ? civic : farm || mill;
    score += matches ? 32 : -14;
  }
  if (water) score += (kind === 'dock' || mill || kind === 'market') ? 8 : home ? 2 : 0;
  if (home && t.elevation === 2) score += 3;
  if (farm && t.terrain === 'grass') score += 4;
  if (kind === 'observatory' || kind === 'watchtower' || kind === 'sky_wonder') {
    score += t.elevation * 6 + Math.min(6, Math.abs(t.gx - 17) * 0.4);
  }
  for (const b of w.buildings) {
    const d = Math.hypot(b.gx - t.gx, b.gy - t.gy);
    if (d > 6) continue;
    const weight = 1 - d / 6;
    if (civic && ['market','clocktower','fountain','campfire','dock'].includes(b.kind)) score += 5 * weight;
    if ((farm || mill) && (b.kind === 'farm' || b.kind === 'windmill')) score += 7 * weight;
    if (works && ['quarry','steam_works','storehouse','dock'].includes(b.kind)) score += 6 * weight;
    if (home && b.kind === 'house') score += d < 2.9 ? -3 : 3 * weight;
    if ((home && ['quarry','steam_works'].includes(b.kind)) || (works && b.kind === 'house')) score -= 8 * weight;
    // Reserve a clear line of sight down the screen from important landmarks.
    const depth = t.gx + t.gy - b.gx - b.gy;
    if (depth > 0 && Math.abs(t.gx - t.gy - b.gx + b.gy) < 1.8 &&
      ['clocktower','sky_wonder','windmill','observatory'].includes(b.kind)) score -= 10 * weight;
  }
  return score;
}
