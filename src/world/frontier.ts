import { addChronicle } from './chronicle';
import { isWalkable } from './pathfinding';
import { sizeLevel, tribeSizes } from './tribeSize';
import type { Tile, WorldState } from './types';

// Append rows and columns. Reuse settled tile objects and all grid addresses,
// including existing routes, parks, bookmarks and construction sites.
export const extensions = [
  { id: 'east_grove', name: '东湾林场', size: tribeSizes[1].grid, x: 43, y: 26, rx: 7, ry: 12, people: 24, era: 6, wood: 38, stone: 28 },
  { id: 'south_fields', name: '南岸梯田', size: tribeSizes[2].grid, x: 24, y: 49, rx: 13, ry: 10, people: 36, era: 7, wood: 52, stone: 40 },
  { id: 'cape_town', name: '远岬新城', size: tribeSizes[3].grid, x: 51, y: 51, rx: 15, ry: 13, people: 50, era: 7, wood: 68, stone: 52 },
] as const;

export function frontierLevel(w: Pick<WorldState, 'gridW' | 'gridH'>) {
  return w.gridW === w.gridH ? extensions.findIndex(s => s.size === w.gridW) + 1 : 0;
}

export function frontierStatus(w: WorldState) {
  const level = frontierLevel(w);
  const site = extensions[level];
  const reason = !site ? '三处新区已全部开拓' :
    level >= sizeLevel(w) ? '人口上限需至少 ' + (tribeSizes[level].limit + 1) + ' 人' :
    w.gridW !== w.gridH || (!level && w.gridW !== 42) ? '此地形不支持扩建' :
    w.era < site.era || !w.unlockedZones.includes('south_harbor') || !w.unlockedZones.includes('east_farmland')
      ? '需要时代 ' + site.era + '、东岸和南港' :
    w.crisis.active ? '灾后再开拓' : w.society.rating < 55 ? '繁荣度需达 55' :
    w.villagers.length < site.people ? '需要 ' + site.people + ' 位居民' :
    w.resources.food < 95 ? '粮食需达 95' :
    w.resources.wood < site.wood + 25 || w.resources.stone < site.stone + 20 ? '开工后需留木 25、石 20' : '';
  return { site, level, reason };
}

function adjacent(t: Tile, land: Tile[], width: number) {
  const i = t.gy * width + t.gx;
  return [land[i-width], land[i+width], land[i-1], land[i+1]]
    .filter(n => n && Math.abs(n.gx-t.gx) <= 1);
}

// Four-way connectivity also covers legal diagonals, which require both
// side tiles to be walkable. A proposed site can be tested before building.
export function reachableTiles(land: Tile[], width: number, hub: { gx: number; gy: number }, blocked?: Tile) {
  const start = land[Math.round(hub.gy) * width + Math.round(hub.gx)];
  const visited = new Set<Tile>();
  if (start && start !== blocked) visited.add(start);
  for (const t of visited) {
    for (const n of adjacent(t, land, width)) {
      if (n !== blocked && isWalkable(n)) visited.add(n);
    }
  }
  return visited;
}

export function extendTerritory(w: WorldState) {
  const { site, level, reason } = frontierStatus(w);
  if (!site || reason) return false;
  const { size, x, y, rx, ry } = site;
  const old = w.gridW;
  const seed = w.seed % 811;
  const zone = level === 1 ? 'south_harbor' : 'east_farmland';
  const tiles: Tile[] = [];
  const fresh: Tile[] = [];
  for (let gy = 0; gy < size; gy++) for (let gx = 0; gx < size; gx++) {
    const prior = gx < old && gy < old ? w.tiles[gy * old + gx] : undefined;
    if (prior && prior.terrain !== 'sky_void') {
      tiles.push(prior);
      continue;
    }
    const t: Tile = { gx, gy, zone, terrain:'sky_void', elevation:0, unlocked:false, roadLevel:0,
      bridge:false, bridgeMaterial:'stone', protectedPark:false, resource:null, buildingId:null, footTraffic:0 };
    tiles.push(t);
    const r = Math.hypot((gx-x)/rx, (gy-y)/ry);
    const wave = Math.sin(gx*.76+gy*.38+seed)*.06 + Math.cos(gy*.84-gx*.32)*.055;
    if (r > 1 + wave || gx >= size-1 || gy >= size-1) continue;
    t.unlocked = true;
    t.terrain = r > .91 + wave ? 'sand' : 'grass';
    t.elevation = r < .46 + wave ? 2 : 1;
    const n = Math.abs(Math.sin(gx*92.73+gy*71.33+seed)*6543.21) % 1;
    if (r > .45 && r < .91 && n < (level === 0 ? .38 : .21)) {
      const type = n < .04 ? 'rock' : n < .07 ? 'herb' : n < .1 ? 'berry' : 'tree';
      t.resource = { type, amount:8, maxAmount:8, growth:1, variant:(gx+gy)%4, burning:0 };
    }
    fresh.push(t);
  }
  // A broad land connection to the nearest reachable coast. Do not build
  // over existing canals, protected gardens or the player's roads.
  const hub = w.buildings.find(b => b.kind === 'campfire') ?? w.villagers[0];
  if (!hub || !(hub.gx >= 0 && hub.gy >= 0 && Math.round(hub.gx) < old && Math.round(hub.gy) < old)) return false;
  // Search backwards from the new town square. A straight causeway can
  // dead-end at a canal when an old settlement has built across a bridgehead.
  const accessible = reachableTiles(w.tiles, old, hub);
  const square = tiles[y*size+x];
  const trail = new Map<Tile, Tile | null>([[square, null]]);
  let bank: Tile | undefined;
  for (const t of trail.keys()) {
    if (accessible.has(t) && (t.roadLevel || Math.hypot(t.gx-hub.gx,t.gy-hub.gy) <= 1.5)) { bank = t; break; }
    for (const n of adjacent(t, tiles, size)) {
      if (trail.has(n) || n.protectedPark || n.zone === 'sky_isle') continue;
      if (n.terrain === 'sky_void' || isWalkable(n)) trail.set(n, t);
    }
  }
  if (!bank) return false;
  const road: Tile[] = [];
  for (let t: Tile | null = bank; t; t = trail.get(t) ?? null) {
    road.push(t);
    if (t.terrain !== 'sky_void') continue;
    for (const n of [t,...adjacent(t,tiles,size)]) {
      if (n.terrain !== 'sky_void') continue;
      Object.assign(n, { terrain:'grass', unlocked:true, elevation:1 });
      fresh.push(n);
    }
  }
  const connected = reachableTiles(tiles, size, hub);
  const added = new Set(fresh.filter(t => connected.has(t)));
  for (const t of fresh) {
    if (added.has(t)) t.frontier = site.id;
    else Object.assign(t, { terrain:'sky_void', unlocked:false, elevation:0, resource:null });
  }
  if (!added.has(square)) return false;
  for (const t of road) {
    if (added.has(t)) {
      t.roadLevel = 2;
      t.resource = null;
      t.handPaved = true;
    } else if (!t.resource && !t.bridge && !t.roadLevel) t.roadLevel = 2;
  }
  w.gridW = w.gridH = size;
  w.tiles = tiles;
  w.terrainVersion++;
  w.resources.wood -= site.wood;
  w.resources.stone -= site.stone;
  // Each extra row and column moves the isometric origin by half a tile.
  for (const shot of new Set([w.customWallpaperCamera, ...(w.viewpoints ?? [])])) {
    if (shot) shot.panY += (size-old)*13.5;
  }
  addChronicle(w, site.name + '通路落成，新增 ' + added.size + ' 格土地。居民开始筹建新街区。','milestone');
  return true;
}
