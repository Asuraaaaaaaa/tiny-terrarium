import { beginTransition, localEra } from './evolution';
import { planTownStreet, townNames } from './town';
import { populationCap, sizeLevel } from './tribeSize';
import { extendTerritory, extensions, frontierLevel } from './frontier';
import { workSuspended } from './hazards';
import { expectantCouple, homes, houseFamilies, populationRoom } from './households';
import { houseNames } from './houses';
import { siteAffinity } from './streets';
import { createVillager, nextId, tileAt } from './mapGen';
import { findOrganicRoadPath } from './pathfinding';
import { rebuildSkyCrafts } from './persistence';
import { addChronicle } from './storyteller';
import {
  ERA_METADATA,
  type Building,
  type BuildingKind,
  type EraId,
  type IslandZone,
  type Tile,
  type VillagerRole,
  type WorldState,
} from './types';

export const BUILDING_NAMES: Record<BuildingKind, string> = {
  ...townNames,
  campfire: '初生篝火',
  house: '居民住宅',
  storehouse: '物资仓库',
  farm: '金黄麦田',
  lumber_camp: '伐木工坊',
  quarry: '岩崖采石场',
  clinic: '杏林医馆',
  watchtower: '守夜瞭望塔',
  fence: '镇口木栅栏',
  memorial: '山坡纪念碑',
  windmill: '风车磨坊',
  market: '小镇市集',
  fountain: '中心喷泉广场',
  dock: '河畔贸易码头',
  lantern: '街角暖灯柱',
  clocktower: '小镇钟楼',
  library: '大图书馆',
  steam_works: '蒸汽齿轮工坊',
  balloon_port: '热气球泊塔',
  observatory: '星辰观星台',
  sky_wonder: '浮空星轨奇观',
};

export function houseLevelName(level: number): string {
  switch (level) {
    case 1:
      return '茅草屋';
    case 2:
      return '原木木屋';
    case 3:
      return '红砖瓦房';
    case 4:
      return '双层砖石洋房';
    case 5:
      return '玻璃花房公馆';
    default:
      return '铜顶蒸汽阁楼';
  }
}

export function wonderStageName(level: number): string {
  if (level <= 1) return '星轨奇观 · 基座';
  if (level === 2) return '星轨奇观 · 柱廊';
  if (level === 3) return '星轨奇观 · 穹顶';
  return '星轨奇观 · 永恒之光';
}

export function buildingDisplayName(b: Building): string {
  if (b.kind === 'memorial' && b.honoree) return b.honoree + '的铜像';
  if (b.kind === 'windmill' && b.millDrive === 'water') return '河谷水磨坊';
  if (b.kind === 'house') {
    const name = b.facade === undefined ? undefined : houseNames[b.facade];
    return `Lv.${b.level} ${name ?? houseLevelName(b.level)}`;
  }
  if (b.kind === 'sky_wonder') return wonderStageName(b.level);
  return BUILDING_NAMES[b.kind];
}

export function roleLabel(role: VillagerRole): string {
  switch (role) {
    case 'pioneer':
      return '拓荒者';
    case 'lumberjack':
      return '伐木工';
    case 'farmer':
      return '农夫';
    case 'miner':
      return '石匠';
    case 'builder':
      return '建筑师';
    case 'healer':
      return '杏林医者';
    case 'guard':
      return '守夜护卫';
    case 'scholar':
      return '学院学者';
    case 'engineer':
      return '蒸汽技师';
  }
}

export function unlockIslandZone(world: WorldState, zone: IslandZone): boolean {
  if (world.unlockedZones.includes(zone)) return false;
  world.unlockedZones.push(zone);
  for (const t of world.tiles) {
    if (t.zone === zone && t.terrain !== 'sky_void') {
      t.unlocked = true;
    }
  }
  world.terrainVersion += 1;

  const zoneTitle: Record<IslandZone, string> = {
    heartland: '河谷主岛',
    east_farmland: '东岸沃野农庄岛',
    north_highland: '北境矿脉松林高地',
    south_harbor: '南岸运河商贸港岛',
    sky_isle: '云端浮空秘境岛',
  };
  addChronicle(
    world,
    `新领土开拓成功！「${zoneTitle[zone]}」拨开迷雾融入微境大世界！`,
    'milestone',
  );
  return true;
}

// Older saves don't distinguish player bridges from the two expansion crossings.
// Locate those crossings with the same water-only rule used during construction.
export function riverBridgeSite(world: WorldState, axis: 'east' | 'south'): Tile[] {
  const east = axis === 'east';
  for (let line = east ? 17 : 15; line <= (east ? 23 : 21); line++) {
    const water: Tile[] = [];
    for (let i = east ? 21 : 27; i <= (east ? 28 : 33); i++) {
      const t = east ? tileAt(world, i, line) : tileAt(world, line, i);
      if (t?.terrain === 'water') water.push(t);
    }
    if (water.length > 0 && water.length <= 4) return water;
  }
  return [];
}

export function buildRiverBridge(world: WorldState, axis: 'east' | 'south' = 'east'): boolean {
  const water = riverBridgeSite(world, axis);
  if (!water.length) return false;
  for (const t of water) {
    t.unlocked = true;
    t.bridge = true;
    t.bridgeMaterial = axis === 'south' || localEra(world,3) >= 3 ? 'stone' : 'wood';
  }
  unlockIslandZone(world, axis === 'east' ? 'east_farmland' : 'south_harbor');
  world.terrainVersion += 1;
  addChronicle(world, axis === 'east'
    ? '居民协力架起东岸跨河大桥，广袤的沃野与矿崖尽收眼底！'
    : '南岸石拱长桥贯通，全新的「商贸港岛」向微境敞开！', 'milestone');
  return true;
}

function countComplete(world: WorldState, kind: BuildingKind, minLevel = 1): number {
  return world.buildings.filter((b) => b.kind === kind && b.progress >= 1 && b.level >= minLevel).length;
}

// Use the same milestones in the almanac and the simulation. Only completed
// buildings count, including the second construction stage of the sky wonder.
export function eraGoals(w: WorldState) {
  const goal = (title:string, current:number, required=1) =>
    ({title,current,required,done:current>=required});
  const built = (title:string,...kinds:BuildingKind[]) =>
    goal(title,Math.min(1,kinds.reduce((n,k)=>n+countComplete(w,k),0)));
  const houses = (level:number,total=2) =>
    goal(level===1?'建成住宅':level+' 级及以上住宅',countComplete(w,'house',level),total);
  switch (w.era) {
    case 1: return [houses(1),built('麦田或物资仓库','farm','storehouse')];
    case 2: return [houses(2),goal('开通东岸农田',Number(w.unlockedZones.includes('east_farmland'))),built('岩崖采石场','quarry')];
    case 3: return [houses(3,3),built('喷泉','fountain'),built('风车磨坊或市集','windmill','market')];
    case 4: return [houses(4),built('小镇钟楼','clocktower'),built('图书馆','library')];
    case 5: return [houses(5),built('蒸汽齿轮工坊','steam_works'),built('热气球泊塔','balloon_port')];
    case 6: return [houses(6),goal('浮空星轨奇观达到 2 级',countComplete(w,'sky_wonder',2))];
    case 7: return [];
  }
}

export function evaluateEraProgress(world: WorldState): void {
  if (world.era===7 || !eraGoals(world).every(goal=>goal.done)) return;
  const nextEra = (world.era+1) as EraId;
  if (nextEra===3) unlockIslandZone(world,'north_highland');
  if (nextEra===6) unlockIslandZone(world,'sky_isle');

  if (nextEra > world.era) {
    beginTransition(world, nextEra);
    const meta = ERA_METADATA[nextEra];
    addChronicle(world, `文明史诗跃迁：迈入时代 ${nextEra}「${meta.name}」— ${meta.subtitle}！`, 'milestone');
    for (const v of world.villagers) {
      v.mood = Math.min(100, v.mood + 18);
      v.bubble = { text: `${meta.name}!✨`, ttl: 4 };
    }
  }
}

function findBuildSite(
  world: WorldState,
  kind: BuildingKind,
  opts: {
    zone?: IslandZone;
    preferNearWater?: boolean;
    preferStone?: boolean;
    preferForest?: boolean;
    nearCenter?: boolean;
    center?: typeof extensions[number];
    minBuildingDist?: number;
  },
): { gx: number; gy: number } | null {
  const minDist = opts.minBuildingDist ?? 2.3;
  const centerX =
    opts.zone === 'east_farmland'
      ? 31
      : opts.zone === 'south_harbor'
        ? 18
        : opts.zone === 'sky_isle'
          ? 35
          : 17;
  const centerY =
    opts.zone === 'east_farmland'
      ? 21
      : opts.zone === 'south_harbor'
        ? 34
        : opts.zone === 'sky_isle'
          ? 6
          : 19;

  const candidates: Array<{ gx: number; gy: number; score: number }> = [];

  for (const t of world.tiles) {
    if (!t.unlocked || t.terrain === 'water' || t.terrain === 'sky_void' || t.buildingId) continue;
    if (t.protectedPark || t.handPaved) continue;
    if (opts.zone && t.zone !== opts.zone) continue;
    if (opts.center && (t.roadLevel || t.frontier !== opts.center.id)) continue;
    if (!opts.zone && t.zone === 'sky_isle') continue;

    if (opts.preferStone && t.terrain !== 'stone') continue;
    if (!opts.preferStone && t.elevation >= 3 && opts.zone !== 'sky_isle') continue;

    if (opts.preferNearWater) {
      const nearW = [
        tileAt(world, t.gx + 1, t.gy),
        tileAt(world, t.gx - 1, t.gy),
        tileAt(world, t.gx, t.gy + 1),
        tileAt(world, t.gx, t.gy - 1),
      ].some((n) => n?.terrain === 'water');
      if (!nearW) continue;
    }

    if (world.buildings.some((b) => Math.hypot(b.gx - t.gx, b.gy - t.gy) < minDist)) continue;

    let score = -Math.hypot(t.gx - (opts.center?.x ?? centerX), t.gy - (opts.center?.y ?? centerY)) * (opts.nearCenter ? 2.0 : 0.9);
    if (t.resource) score -= opts.preferForest && t.resource.type === 'tree' ? 0 : 3.2;
    if (t.roadLevel > 0) score -= 7;
    score += siteAffinity(world, t, kind);
    if (t.terrain === 'grass') score += 3;
    if (opts.preferForest && t.terrain === 'forest_floor') score += 6;
    if (opts.preferStone && t.terrain === 'stone') score += 8;

    candidates.push({ gx: t.gx, gy: t.gy, score: score + Math.random() * 1.8 });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] ? { gx: candidates[0].gx, gy: candidates[0].gy } : null;
}

export function connectWithRoad(world: WorldState, gx: number, gy: number): void {
  // Attach to the nearest existing road or bridge tile in the same zone/neighborhood
  // before falling back to the village hub so streets form organic branching lanes, not grids!
  let anchorGx: number | null = null;
  let anchorGy: number | null = null;
  let bestDist = Infinity;

  for (const t of world.tiles) {
    if (!t.unlocked || (!t.roadLevel && !t.bridge)) continue;
    const d = Math.hypot(t.gx - gx, t.gy - gy);
    if (d > 0.5 && d < bestDist) {
      bestDist = d;
      anchorGx = t.gx;
      anchorGy = t.gy;
    }
  }

  if (anchorGx === null || anchorGy === null || bestDist > 16) {
    const hub = world.buildings.find((b) => b.kind === 'fountain') ?? world.buildings.find((b) => b.kind === 'campfire');
    if (!hub) return;
    anchorGx = hub.gx;
    anchorGy = hub.gy;
  }

  const path = findOrganicRoadPath(world, anchorGx, anchorGy, gx, gy);
  const roadLv: 1 | 2 = localEra(world,3) >= 3 ? 2 : 1;
  let changed = false;
  for (const pt of path) {
    const t = tileAt(world, pt.gx, pt.gy);
    if (t && t.unlocked && t.terrain !== 'water' && !t.buildingId && !t.protectedPark && !t.handPaved && t.roadLevel < roadLv) {
      t.roadLevel = roadLv;
      changed = true;
    }
  }
  if (changed) world.terrainVersion += 1;
}

export { pruneRedundantRoads } from './streets';

export function placeProject(world: WorldState, kind: BuildingKind, gx: number, gy: number): Building {
  const t = tileAt(world, gx, gy);
  if (t) {
    t.resource = null;
    if (kind === 'farm') t.terrain = 'farmland';
  }
  const b: Building = {
    id: nextId('bld'),
    kind,
    gx,
    gy,
    level: 1,
    targetLevel: 1,
    progress: 0.08,
    variant: Math.floor(Math.random() * 4),
    builtDay: world.dayCount,
    builtBy: [],
    burning: 0,
    smokePhase: Math.random() * Math.PI * 2,
    curedCount: kind === 'clinic' ? 0 : undefined,
  };
  if (t) t.buildingId = b.id;
  world.buildings.push(b);
  if (kind !== 'sky_wonder') {
    connectWithRoad(world, gx, gy);
  }
  world.terrainVersion += 1;
  return b;
}

function pickAdaptiveRole(world: WorldState): VillagerRole {
  const count = (r: VillagerRole) => world.villagers.filter((v) => v.role === r).length;
  if (count('healer') < 1 || (world.villagers.some((v) => v.illness !== 'none') && count('healer') < 2)) {
    return 'healer';
  }
  if (count('guard') < (world.beasts.length > 0 ? 3 : 2)) return 'guard';
  if (count('farmer') < 3) return 'farmer';
  if (count('lumberjack') < 3) return 'lumberjack';
  if (count('builder') < 3) return 'builder';
  if (world.era >= 2 && count('miner') < 2) return 'miner';
  if (world.era >= 4 && count('scholar') < 2) return 'scholar';
  if (world.era >= 5 && count('engineer') < 3) return 'engineer';
  const pool: VillagerRole[] = ['builder', 'farmer', 'lumberjack', 'miner', 'scholar', 'engineer'];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function maybeInviteSettler(world: WorldState): boolean {
  if (world.resources.food < 18 || world.crisis.active || (world.villagers.length >= 7 && world.society.rating < 35)) return false;
  if (world.villagers.length >= 26 && world.lastArrivalDay && world.dayCount - world.lastArrivalDay < (frontierLevel(world) ? 1 : 3)) return false;
  const cap = populationRoom(world).automatic;
  if (world.villagers.length >= cap) return false;
  // Let local families grow before filling the last bed with a new arrival.
  if (world.villagers.length === cap - 1 && world.resources.food >= 20 && expectantCouple(world)) return false;

  world.resources.food -= 10;
  const used = new Set(world.villagers.map((v) => v.name));
  const role = pickAdaptiveRole(world);
  const hub = world.buildings.find((b) => b.kind === 'campfire') ?? homes(world)[0];
  const v = createVillager(world, hub ? hub.gx : 17, hub ? hub.gy + 1 : 20, role, used);
  world.lastArrivalDay = world.dayCount;
  v.settledDay = world.dayCount;
  v.bubble = { text: '慕名而来!', ttl: 3.6 };
  world.villagers.push(v);
  houseFamilies(world);
  addChronicle(world, `远方旅人「${v.name}」定居小镇，担任${roleLabel(role)}。`, 'growth');
  return true;
}

// Demand-driven non-linear civilization planner!
export function planNextCivilizationStep(world: WorldState): void {
  if (workSuspended(world)) return;
  evaluateEraProgress(world);
  if (world.gridW < 72) extendTerritory(world);
  maybeInviteSettler(world);

  // Sync sky crafts whenever balloon_port finishes
  if (world.buildings.some((b) => b.kind === 'balloon_port' && b.progress >= 1) && world.skyCrafts.length === 0) {
    world.skyCrafts = rebuildSkyCrafts(world);
  }

  const activeSites = world.buildings.filter((b) => b.progress < 1);
  if (activeSites.length >= 2) return;

  const { wood, stone, food, herbs, crystal } = world.resources;
  const houses = world.buildings.filter((b) => b.kind === 'house');

  // Finish the sky wonder before assigning crews to district projects.
  const level = world.era === 7 ? Math.min(frontierLevel(world), sizeLevel(world)) : 0;
  if (level && !world.crisis.active && wood >= 24 && stone >= 10) {
    const neighborhoods = extensions.slice(0,level).map(site => {
      const local = world.buildings.filter(b => tileAt(world,b.gx,b.gy)?.frontier === site.id);
      const first = site.id === 'east_grove' ? 'lumber_camp' : site.id === 'south_fields' ? 'farm' : 'market';
      const count = local.filter(b => b.kind === 'house').length;
      const kind: BuildingKind | undefined = !local.some(b => b.kind === first) ? first :
        houses.length < 14 + 4 * level ? 'house' : !local.some(b => b.kind === 'market') ? 'market' : undefined;
      return { site, kind, count };
    });
    // New arrivals shouldn't leave the first district with all the housing.
    for (const { site, kind } of neighborhoods.sort((a,b) => a.count-b.count)) {
      if (!kind) continue;
      const spot = findBuildSite(world, kind, { center: site, minBuildingDist: 2.5 });
      if (!spot) continue;
      world.resources.wood -= 12;
      world.resources.stone -= 4;
      placeProject(world, kind, spot.gx, spot.gy);
      addChronicle(world, site.name + '开始修建' + BUILDING_NAMES[kind] + '。', 'growth');
      return;
    }
  }

  // === URGENT CRISIS-DRIVEN PRIORITIES (breaks linear PPT progression!) ===

  // Crisis 1: Illness active or winter approaching -> prioritize Clinic!
  const hasSick = world.villagers.some((v) => v.illness !== 'none');
  if ((hasSick || world.season === 'autumn' || world.era >= 2) && !world.buildings.some((b) => b.kind === 'clinic') && wood >= 12) {
    const spot = findBuildSite(world, 'clinic', { nearCenter: true, minBuildingDist: 2.1 });
    if (spot) {
      world.resources.wood -= 12;
      placeProject(world, 'clinic', spot.gx, spot.gy);
      addChronicle(world, '为守护居民健康，小镇优先动工兴建「杏林医馆」！', 'milestone');
      return;
    }
  }

  // Crisis 2: Beasts spotted or frontier threat -> prioritize Watchtower & defensive Fence!
  if ((world.beasts.length > 0 || world.era >= 2) && world.buildings.filter((b) => b.kind === 'watchtower').length < (world.era >= 4 ? 2 : 1) && wood >= 12) {
    const spot = findBuildSite(world, 'watchtower', { preferForest: true, minBuildingDist: 2.4 });
    if (spot) {
      world.resources.wood -= 12;
      placeProject(world, 'watchtower', spot.gx, spot.gy);
      addChronicle(world, '为防备野狼与山猪侵扰，镇口立起了「守夜瞭望塔」！', 'milestone');
      return;
    }
  }

  if (world.beasts.length > 0 && world.buildings.filter((b) => b.kind === 'fence').length < 3 && wood >= 6) {
    const spot = findBuildSite(world, 'fence', { minBuildingDist: 1.8 });
    if (spot) {
      world.resources.wood -= 6;
      placeProject(world, 'fence', spot.gx, spot.gy);
      return;
    }
  }

  // Crisis 3: Winter food crunch -> expand farms urgently!
  const desiredFarms = level ? 4 + level * 2 : world.season === 'autumn' || food < 24 ? 4 : world.era >= 3 ? 3 : 2;
  if (world.buildings.filter((b) => b.kind === 'farm').length < desiredFarms && wood >= 8) {
    const useEast = world.unlockedZones.includes('east_farmland');
    const spot = findBuildSite(world, 'farm', { zone: useEast ? 'east_farmland' : 'heartland', minBuildingDist: 2.0 });
    if (spot) {
      world.resources.wood -= 8;
      placeProject(world, 'farm', spot.gx, spot.gy);
      addChronicle(world, '为抵御寒冬粮荒，居民开垦了一片新的「金黄麦田」。', 'growth');
      return;
    }
  }

  // === ORGANIC INFRASTRUCTURE & ISLAND EXPANSION ===

  if (!world.buildings.some((b) => b.kind === 'storehouse') && wood >= 10) {
    const spot = findBuildSite(world, 'storehouse', { nearCenter: true, minBuildingDist: 2.2 });
    if (spot) {
      world.resources.wood -= 10;
      placeProject(world, 'storehouse', spot.gx, spot.gy);
      addChronicle(world, '「物资仓库」破土动工，可以储备更多过冬粮草与木石。', 'growth');
      return;
    }
  }

  // Street infill uses spare supplies after homes, food and essential services.
  if (world.era === 7 && activeSites.length === 0) {
    const plan = planTownStreet(world);
    if (plan) {
      for (const t of plan.lane) t.roadLevel = 2;
      world.resources.wood -= plan.wood;
      world.resources.stone -= plan.stone;
      placeProject(world, plan.kind, plan.lot.gx, plan.lot.gy);
      addChronicle(world, plan.name + '开始修建「' + BUILDING_NAMES[plan.kind] + '」。', 'growth');
      return;
    }
  }

  // === ERA 5–7 FLAGSHIP LANDMARKS FIRST (never starved by low-tier hut sprawl!) ===
  if (world.era >= 5) {
    if (!world.buildings.some((b) => b.kind === 'steam_works') && wood >= 20 && stone >= 24) {
      const spot =
        findBuildSite(world, 'steam_works', { zone: 'north_highland', minBuildingDist: 2.4 }) ??
        findBuildSite(world, 'steam_works', { zone: 'east_farmland', minBuildingDist: 2.4 });
      if (spot) {
        world.resources.wood -= 20;
        world.resources.stone -= 24;
        placeProject(world, 'steam_works', spot.gx, spot.gy);
        addChronicle(world, '黄铜齿轮轰鸣！微境建成「蒸汽齿轮工坊」，步入云帆时代前夜！', 'milestone');
        return;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'balloon_port') && wood >= 22 && stone >= 18) {
      const spot =
        findBuildSite(world, 'balloon_port', { zone: 'south_harbor', minBuildingDist: 2.5 }) ??
        findBuildSite(world, 'balloon_port', { zone: 'east_farmland', minBuildingDist: 2.5 });
      if (spot) {
        world.resources.wood -= 22;
        world.resources.stone -= 18;
        placeProject(world, 'balloon_port', spot.gx, spot.gy);
        addChronicle(world, '「热气球泊塔」落成，彩色热气球与云端飞艇即将巡航整座群岛！', 'milestone');
        return;
      }
    }

    if (wood >= 16 && stone >= 20 && (herbs >= 4 || food >= 20)) {
      const lv4 = houses.find((h) => h.progress >= 1 && h.level === 4);
      if (lv4) {
        world.resources.wood -= 16;
        world.resources.stone -= 20;
        lv4.targetLevel = 5;
        lv4.progress = 0.08;
        addChronicle(world, '双层洋房添置了透光温室穹顶与花墙，蜕变为「Lv.5 玻璃花房公馆」！', 'milestone');
        return;
      }
    }
  }

  if (world.era >= 6) {
    const wonder = world.buildings.find((b) => b.kind === 'sky_wonder');
    if (!wonder && world.unlockedZones.includes('sky_isle') && stone >= 26) {
      const spot = findBuildSite(world, 'sky_wonder', { zone: 'sky_isle', minBuildingDist: 1.5 });
      if (spot) {
        world.resources.stone -= 26;
        placeProject(world, 'sky_wonder', spot.gx, spot.gy);
        addChronicle(world, '飞艇将巨石运抵云端浮空岛，传世奇观「星轨圣殿」奠基开工！', 'milestone');
        return;
      }
    } else if (wonder && wonder.progress >= 1 && wonder.level < 4 && stone >= 24 && (crystal >= 2 || wood >= 24)) {
      world.resources.stone -= 24;
      if (crystal >= 2) world.resources.crystal -= 2;
      else world.resources.wood -= 24;
      wonder.targetLevel = (wonder.level + 1) as Building['targetLevel'];
      wonder.progress = 0.06;
      addChronicle(
        world,
        `云端传世奇观进入第 ${wonder.targetLevel} 阶段工程（${wonderStageName(wonder.targetLevel)}）！`,
        'milestone',
      );
      return;
    }

    if (wood >= 18 && stone >= 22) {
      const lv5 = houses.find((h) => h.progress >= 1 && h.level === 5);
      if (lv5) {
        world.resources.wood -= 18;
        world.resources.stone -= 22;
        lv5.targetLevel = 6;
        lv5.progress = 0.08;
        addChronicle(world, '公馆加装黄铜风向标与蒸汽暖顶，跃升为「Lv.6 铜顶蒸汽阁楼」！', 'milestone');
        return;
      }
    }
  }

  // Expand houses across unlocked islands (up to 14 homes across archipelago!)
  const maxHouses =
    world.era === 1 ? 3 : world.era === 2 ? 5 : world.era === 3 ? 7 : world.era === 4 ? 10 : 14;
  const waitingUpgrade =
    (world.era >= 3 && houses.some((h) => h.progress >= 1 && h.level === 2)) ||
    (world.era >= 4 && houses.some((h) => h.progress >= 1 && h.level === 3)) ||
    (world.era >= 5 && houses.some((h) => h.progress >= 1 && h.level === 4)) ||
    (world.era >= 6 && houses.some((h) => h.progress >= 1 && h.level === 5));
  // Three homes still allow a small settlement to progress beyond era 3.
  const neededHomes = Math.max(3, Math.ceil(populationCap(world) / 2));
  if (houses.length < Math.min(maxHouses, neededHomes) && wood >= 12 && !waitingUpgrade) {
    const zones: IslandZone[] = world.unlockedZones.filter((z) => z !== 'sky_isle');
    const pickZone = zones[houses.length % zones.length];
    const spot = findBuildSite(world, 'house', { zone: pickZone, nearCenter: true, minBuildingDist: 2.3 });
    if (spot) {
      world.resources.wood -= 12;
      placeProject(world, 'house', spot.gx, spot.gy);
      addChronicle(world, `新住宅选址落定，小镇规模扩展至 ${houses.length + 1} 户人家。`, 'growth');
      return;
    }
  }

  // Era 2+: Lumber camp, Lv.2 Timber House, East Bridge, Quarry
  if (world.era >= 2) {
    if (!world.buildings.some((b) => b.kind === 'lumber_camp') && wood >= 12) {
      const spot = findBuildSite(world, 'lumber_camp', { preferForest: true, minBuildingDist: 2.2 });
      if (spot) {
        world.resources.wood -= 12;
        placeProject(world, 'lumber_camp', spot.gx, spot.gy);
        return;
      }
    }

    if (wood >= 14) {
      const lv1 = houses.find((h) => h.progress >= 1 && h.level === 1);
      if (lv1) {
        world.resources.wood -= 14;
        lv1.targetLevel = 2;
        lv1.progress = 0.08;
        addChronicle(world, '居民协力翻新茅草屋，升级为结实温暖的「原木木屋」！', 'growth');
        return;
      }
    }

    if (!world.unlockedZones.includes('east_farmland') && wood >= 16) {
      world.resources.wood -= 16;
      if (buildRiverBridge(world, 'east')) return;
    }

    if (world.unlockedZones.includes('east_farmland') && !world.buildings.some((b) => b.kind === 'quarry') && wood >= 14) {
      const spot = findBuildSite(world, 'quarry', { zone: 'east_farmland', preferStone: true, minBuildingDist: 2.2 });
      if (spot) {
        world.resources.wood -= 14;
        placeProject(world, 'quarry', spot.gx, spot.gy);
        addChronicle(world, '东岸岩崖建成「采石场」，源源不断的石料运往小镇！', 'growth');
        return;
      }
    }
  }

  // Era 3+: Upgrade village core footpaths (within 5 tiles of buildings) to stone, keeping wilderness trails earthy
  if (world.era >= 3) {
    if (stone >= 6 && localEra(world,3) >= 3) {
      const dirt = world.tiles.find(
        (t) =>
          t.unlocked &&
          t.roadLevel === 1 && !t.handPaved &&
          !t.buildingId &&
          world.buildings.some((b) => Math.hypot(b.gx - t.gx, b.gy - t.gy) <= 5.2),
      );
      if (dirt) {
        dirt.roadLevel = 2;
        world.resources.stone -= 1;
        world.terrainVersion += 1;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'dock') && wood >= 12) {
      const spot = findBuildSite(world, 'dock', { preferNearWater: true, minBuildingDist: 2.0 });
      if (spot) {
        world.resources.wood -= 12;
        placeProject(world, 'dock', spot.gx, spot.gy);
        addChronicle(world, '「河畔贸易码头」动工，不久将迎来远方的彩旗商船！', 'milestone');
        return;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'windmill') && wood >= 14 && stone >= 10) {
      const bank = world.tribeId === 'tribe_qinglan'
        ? findBuildSite(world, 'windmill', { zone: 'east_farmland', preferNearWater: true, minBuildingDist: 2.5 })
        : null;
      const spot = bank ?? findBuildSite(world, 'windmill', { zone: 'east_farmland', minBuildingDist: 2.5 });
      if (spot) {
        world.resources.wood -= 14;
        world.resources.stone -= 10;
        const mill = placeProject(world, 'windmill', spot.gx, spot.gy);
        if (bank) mill.millDrive = 'water';
        addChronicle(world, bank ? '东岸的河谷水磨开始转动，溪水带着石磨碾出新麦。' : '东岸高坡竖起「风车磨坊」，巨大布帆迎风旋转！', 'milestone');
        return;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'market') && wood >= 14 && stone >= 8) {
      const spot = findBuildSite(world, 'market', { nearCenter: true, minBuildingDist: 2.2 });
      if (spot) {
        world.resources.wood -= 14;
        world.resources.stone -= 8;
        placeProject(world, 'market', spot.gx, spot.gy);
        return;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'fountain') && stone >= 12) {
      const spot = findBuildSite(world, 'fountain', { nearCenter: true, minBuildingDist: 2.1 });
      if (spot) {
        world.resources.stone -= 12;
        placeProject(world, 'fountain', spot.gx, spot.gy);
        return;
      }
    }

    if (wood >= 12 && stone >= 14) {
      const lv2 = houses.find((h) => h.progress >= 1 && h.level === 2);
      if (lv2) {
        world.resources.wood -= 12;
        world.resources.stone -= 14;
        lv2.targetLevel = 3;
        lv2.progress = 0.08;
        addChronicle(world, '工匠们砌起红砖陶瓦，一座木屋升级为「红砖瓦房」！', 'growth');
        return;
      }
    }
  }

  // Era 4+: South Harbor Expansion, Lanterns, Clocktower, Library, Lv.4 Manor
  if (world.era >= 4) {
    if (!world.unlockedZones.includes('south_harbor') && stone >= 16) {
      world.resources.stone -= 16;
      if (buildRiverBridge(world, 'south')) return;
    }

    if (world.buildings.filter((b) => b.kind === 'lantern').length < 5 && wood >= 6 && stone >= 4) {
      const spot = findBuildSite(world, 'lantern', { nearCenter: true, minBuildingDist: 1.8 });
      if (spot) {
        world.resources.wood -= 6;
        world.resources.stone -= 4;
        placeProject(world, 'lantern', spot.gx, spot.gy);
        return;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'clocktower') && wood >= 16 && stone >= 22) {
      const spot = findBuildSite(world, 'clocktower', { nearCenter: true, minBuildingDist: 2.4 });
      if (spot) {
        world.resources.wood -= 16;
        world.resources.stone -= 22;
        placeProject(world, 'clocktower', spot.gx, spot.gy);
        addChronicle(world, '镇中心动工兴建「小镇钟楼」，金色表盘将同步现实时间！', 'milestone');
        return;
      }
    }

    if (!world.buildings.some((b) => b.kind === 'library') && wood >= 16 && stone >= 18) {
      const spot = findBuildSite(world, 'library', {
        zone: world.unlockedZones.includes('south_harbor') ? 'south_harbor' : 'heartland',
        minBuildingDist: 2.4,
      });
      if (spot) {
        world.resources.wood -= 16;
        world.resources.stone -= 18;
        placeProject(world, 'library', spot.gx, spot.gy);
        addChronicle(world, '学者们筹建「大图书馆」，记录着微境世代传承的知识与工艺！', 'milestone');
        return;
      }
    }

    if (wood >= 14 && stone >= 18) {
      const lv3 = houses.find((h) => h.progress >= 1 && h.level === 3);
      if (lv3) {
        world.resources.wood -= 14;
        world.resources.stone -= 18;
        lv3.targetLevel = 4;
        lv3.progress = 0.08;
        addChronicle(world, '一座红砖瓦房加建阁楼与庭院，升级为「双层砖石洋房」！', 'growth');
        return;
      }
    }
  }

  // Optional Observatory landmark in Era 5+
  if (world.era >= 5 && !world.buildings.some((b) => b.kind === 'observatory') && wood >= 18 && stone >= 24) {
    const spot = findBuildSite(world, 'observatory', { zone: 'east_farmland', minBuildingDist: 2.4 });
    if (spot) {
      world.resources.wood -= 18;
      world.resources.stone -= 24;
      placeProject(world, 'observatory', spot.gx, spot.gy);
    }
  }
}
