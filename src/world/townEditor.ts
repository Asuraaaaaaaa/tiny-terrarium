import { townPlans } from './town';
import { reachableTiles } from './frontier';
import { buildingDisplayName, connectWithRoad, placeProject, riverBridgeSite } from './civilization';
import { resolveNeighborhood, tileAt } from './mapGen';
import { recordHome } from './households';
import { findPath, isWalkable } from './pathfinding';
import { addChronicle } from './storyteller';
import type { Building, District, Garden, Tile, WorldState } from './types';

export const plants: Record<Garden, string> = {
  cherry: '樱花', maple: '红枫', pine: '苍松', ginkgo: '银杏', lavender: '薰衣草', sunflower: '向日葵',
  meadow: '野花', rock: '山石', bush: '灌木', lamp: '庭灯', bench: '长椅',
  bamboo: '青竹', wisteria: '藤花架', frost: '雪松', copper: '铜风标', moon: '月光花',
};
export const localPlant: Record<string, Garden> = {
  tribe_qinglan: 'bamboo', tribe_yingxue: 'wisteria', tribe_lindong: 'frost',
  tribe_chitong: 'copper', tribe_xingqiong: 'moon',
};
export const paths = { stone: '石板路', timber: '木栈道', bridge: '石拱桥', footbridge: '木桥', clear: '拆路' };
export const zones = { residential: '居民区', commercial: '商业区', agricultural: '农业区', unzone: '清除分区' };
export const brushes = { ...plants, ...paths, ...zones, erase: '橡皮擦' };
export type BrushId = keyof typeof brushes;
export const plans = {
  ...townPlans,
  house: [10, 4], farm: [6, 2], storehouse: [12, 6], market: [12, 10], clinic: [14, 8],
  fountain: [6, 14], clocktower: [20, 20], library: [20, 16], observatory: [18, 24], memorial: [0, 6],
} as const;
export type Plan = keyof typeof plans;

export function dab(w: WorldState, t: Tile, radius: number): Tile[] {
  const tiles: Tile[] = [];
  for (let x = -radius; x <= radius; x++) for (let y = -radius; y <= radius; y++) {
    const tile = tileAt(w, t.gx + x, t.gy + y);
    if (tile && x*x + y*y <= radius*radius) tiles.push(tile);
  }
  return tiles;
}

// Interpolate in grid space so a fast stroke leaves no gaps.
export function stroke(w: WorldState, from: Tile, to: Tile, radius: number, out: Set<Tile>) {
  const count = Math.max(1, Math.abs(from.gx - to.gx), Math.abs(from.gy - to.gy));
  for (let i = 0; i <= count; i++) {
    const center = tileAt(w, from.gx + (to.gx - from.gx) * i / count, from.gy + (to.gy - from.gy) * i / count);
    if (center) for (const t of dab(w, center, radius)) out.add(t);
  }
}

function bridgeBusy(w: WorldState, t: Tile) {
  const here = (p: {gx: number; gy: number}) => Math.abs(p.gx-t.gx) < .9 && Math.abs(p.gy-t.gy) < .9;
  return !!(w.crisis.active?.bridge && here(w.crisis.active.bridge)) || w.villagers.some(v => here(v) || v.path.some(here)) || w.pets.some(here);
}

function mainBridgeTiles(w: WorldState) {
  return new Set([
    ...w.unlockedZones.includes('east_farmland') ? riverBridgeSite(w, 'east') : [],
    ...w.unlockedZones.includes('south_harbor') ? riverBridgeSite(w, 'south') : [],
  ]);
}

// Preview and commit the same connected deck. A crossing in use blocks the
// whole operation so no one is left on a disconnected piece of bridge.
export function bridgeRemoval(w: WorldState, start: Tile) {
  const tiles = new Set([start]);
  if (!start.bridge || start.terrain !== 'water') return {tiles, error:'请点选桥面'};
  const main = mainBridgeTiles(w);
  if (main.has(start)) return {tiles, error:'这是连接岛屿的主桥，不能拆除'};
  for (const t of tiles) {
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const next = tileAt(w,t.gx+dx,t.gy+dy);
      if (next?.bridge && next.terrain === 'water' && !main.has(next)) tiles.add(next);
    }
  }
  for (const t of tiles) {
    if (!t.unlocked || t.buildingId) return {tiles, error:'桥上有建筑或未解锁的地块'};
    if (bridgeBusy(w,t)) return {tiles, error:'居民或宠物正在通行，请稍后再拆'};
  }
  return {tiles, error:''};
}

export function brushProblem(w: WorldState, t: Tile, id: BrushId) {
  if (!t.unlocked || t.terrain === 'sky_void') return '领地尚未解锁';
  if (t.buildingId) return '这里已有建筑';
  if (id === 'clear') {
    if (t.bridge) return '请用「拆桥」点选桥面';
    return t.roadLevel ? '' : '这里没有道路';
  }
  if (id === 'bridge' || id === 'footbridge') {
    if (t.terrain !== 'water') return '在水面上拖动架桥';
    return t.bridge && mainBridgeTiles(w).has(t) ? '保留主桥' : '';
  }
  if (t.terrain === 'water') return '请选择陆地';
  if (id in zones) return '';
  if (t.resource && t.resource.burning > 0) return '先扑灭林火';
  if (id === 'erase') return t.garden || t.resource || t.protectedPark ? '' : '这里没有可清除的景物';
  if (id in paths) return t.garden ? '先擦除庭园' : '';
  return t.roadLevel ? '请留出道路' : '';
}

function paint(t: Tile, id: BrushId) {
  if (id in zones) t.district = id === 'unzone' ? undefined : id as District;
  else if (id === 'erase') {
    t.garden = undefined;
    t.resource = null;
    t.protectedPark = false;
  } else if (id === 'clear') {
    t.bridge = false;
    t.roadLevel = 0;
    t.boardwalk = t.handPaved = false;
    t.footTraffic = 0;
  } else if (id === 'bridge' || id === 'footbridge') {
    t.bridge = t.handPaved = true;
    t.bridgeMaterial = id === 'bridge' ? 'stone' : 'wood';
  } else {
    t.resource = null;
    if (id === 'stone' || id === 'timber') {
      t.protectedPark = false;
      t.roadLevel = 2;
      t.handPaved = true;
      t.boardwalk = id === 'timber';
    } else {
      t.garden = id as Garden;
      t.protectedPark = true;
    }
  }
}

// Store only edited fields. Undo never rewinds life, traffic, inventory or a new building.
function snapshot(t: Tile) {
  const { garden, district, boardwalk, protectedPark, roadLevel, handPaved, bridge, bridgeMaterial, resource } = t;
  return { garden, district, boardwalk, protectedPark, roadLevel, handPaved, bridge, bridgeMaterial, resource };
}
type Change = { tile: Tile; before: ReturnType<typeof snapshot>; after: ReturnType<typeof snapshot> };
export class GardenHistory {
  private batches: Change[][] = [];
  constructor(private w: WorldState) {}
  get size() { return this.batches.length; }
  commit(id: BrushId, tiles: Set<Tile>) {
    return this.apply(id, [...tiles].filter(tile => !brushProblem(this.w,tile,id)));
  }
  removeBridge(start: Tile) {
    const {tiles,error} = bridgeRemoval(this.w,start);
    return {error, count:error ? 0 : this.apply('clear',tiles)};
  }
  private apply(id: BrushId, tiles: Iterable<Tile>) {
    const changes: Change[] = [];
    for (const tile of tiles) {
      const before = snapshot(tile);
      paint(tile, id);
      const after = snapshot(tile);
      if (Object.keys(before).some(k => before[k as keyof typeof before] !== after[k as keyof typeof after]))
        changes.push({tile, before, after});
    }
    if (changes.length) {
      this.batches.push(changes);
      if (this.batches.length > 24) this.batches.shift();
      this.w.terrainVersion++;
    }
    return changes.length;
  }
  undo() {
    const changes = this.batches.at(-1);
    if (!changes) return '还没有笔画';
    if (changes.some(({tile, before, after}) => tile.buildingId ||
      (!before.bridge && after.bridge && (bridgeBusy(this.w, tile) || mainBridgeTiles(this.w).has(tile))) ||
      Object.keys(after).some(k => tile[k as keyof typeof after] !== after[k as keyof typeof after]))) {
      return '地块已变化或有人过桥，暂时无法撤销';
    }
    this.batches.pop();
    for (const {tile, before} of changes) Object.assign(tile, before);
    this.w.terrainVersion++;
    return '已撤销上一笔';
  }
}

function nearWater(w: WorldState, t: Tile) {
  return [[-1,0],[1,0],[0,1],[0,-1]].some(([x,y]) => tileAt(w, t.gx + x, t.gy + y)?.terrain === 'water');
}

export function siteProblem(w: WorldState, t: Tile, project: Plan | Building) {
  if (!isWalkable(t) || t.bridge || t.terrain === 'water') return '选择已解锁的空地';
  if (t.protectedPark || t.garden || t.roadLevel) return '请留出花园和道路';
  if (t.resource?.burning) return '先扑灭林火';
  if (w.villagers.some(v => Math.hypot(t.gx-v.gx, t.gy-v.gy) < .8) ||
      w.pets.some(v => Math.hypot(t.gx-v.gx, t.gy-v.gy) < .8)) return '请等居民或宠物离开';
  if (typeof project !== 'string') {
    if (w.crisis.active?.sites.includes(project.id)) return '请等救援与重建结束后再搬迁';
    if (!w.buildings.includes(project) || project.progress < 1 || project.burning > 0 ||
        ['campfire','sky_wonder','dock','balloon_port'].includes(project.kind)) return '此建筑暂不可迁移';
    if (project.millDrive === 'water' && !nearWater(w,t)) return '水车需要靠近水面';
  } else {
    const [wood, stone] = plans[project];
    if (w.resources.wood < wood || w.resources.stone < stone) return '木材或石料不足';
  }
  if (w.buildings.some(b => b !== project && Math.hypot(b.gx-t.gx, b.gy-t.gy) < 1.6)) return '离其他建筑太近';
  return '';
}

export function develop(w: WorldState, t: Tile, project: Plan | Building, dedication?: string) {
  const error = siteProblem(w, t, project);
  if (error) return { error };
  if (!w.villagers.some(v => {
    const end = findPath(w, v.gx, v.gy, t.gx, t.gy).at(-1);
    return end?.gx === t.gx && end.gy === t.gy;
  })) return { error: '居民无法抵达，请先接通道路' };
  // Every approach to this lot must still connect after its footprint closes.
  const approaches = [[0,1],[1,0],[0,-1],[-1,0]]
    .map(([dx,dy]) => tileAt(w, t.gx+dx, t.gy+dy))
    .filter((n): n is Tile => isWalkable(n));
  if (approaches.length > 1) {
    const open = reachableTiles(w.tiles, w.gridW, approaches[0], t);
    if (!approaches.every(n => open.has(n))) return { error: '这里是唯一通道，请换块空地' };
  }
  let b: Building;
  if (typeof project === 'string') {
    const [wood, stone] = plans[project];
    w.resources.wood -= wood;
    w.resources.stone -= stone;
    b = placeProject(w, project, t.gx, t.gy);
    b.tribeId = t.zone;
    if (project === 'memorial' && dedication) {
      b.honoree = dedication;
      b.note = '致 ' + dedication + ' · 第 ' + w.dayCount + ' 天立';
    }
    addChronicle(w, (b.note ?? buildingDisplayName(b)) + '，已安排施工。', 'wonder');
  } else {
    b = project;
    const old = tileAt(w, b.gx, b.gy);
    if (!old || old.buildingId !== b.id) return {error: '原址已变化'};
    old.buildingId = null;
    if (b.kind === 'farm') { old.terrain = 'grass'; t.terrain = 'farmland'; }
    t.buildingId = b.id;
    t.resource = null;
    b.gx = t.gx; b.gy = t.gy; b.tribeId = t.zone;
    recordHome(b, w.dayCount, '迁至新址');
    for (const v of w.villagers) {
      if (v.homeId === b.id) v.neighborhood = resolveNeighborhood(w,b.gx,b.gy);
      if (v.targetBuildingId === b.id) {
        v.path = findPath(w, v.gx, v.gy, b.gx, b.gy, b.id);
        v.targetTile = {gx:b.gx, gy:b.gy};
      }
    }
    connectWithRoad(w, b.gx, b.gy);
    w.terrainVersion++;
    addChronicle(w, buildingDisplayName(b) + ' 已迁至新址。', 'life');
  }
  return { building: b };
}
