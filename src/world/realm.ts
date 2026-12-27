import { buildRiverBridge, evaluateEraProgress, placeProject, planNextCivilizationStep, unlockIslandZone } from './civilization';
import { createNewWorld, nextId, tileAt } from './mapGen';
import { simulateOfflineProgress } from './offlineSim';
import {
  clearPersistedWorld,
  getNativeBridge,
  hydrateWorldFromJson,
  rebuildSkyCrafts,
  serializeWorld,
} from './persistence';
import type { ArchStyle, BiomeType, EraId, TimeMode, WorldState } from './types';

const REALM_STORAGE_KEY = 'tiny_terrarium_realm_v4';
const LEGACY_V3_KEY = 'tiny_terrarium_living_world_v3';

export interface RealmTribeSummary {
  id: string;
  name: string;
  emblem: string;
  color: string;
  motto: string;
  biome: BiomeType;
  archStyle: ArchStyle;
  era: EraId;
  dayCount: number;
  villagerCount: number;
  buildingCount: number;
  petCount: number;
  unlockedZoneCount: number;
  /** World atlas relative coordinates (0..100%) for visual star-map layout */
  mapX: number;
  mapY: number;
  lastSavedAt: number;
}

export interface RealmTribeSlot extends RealmTribeSummary {
  worldJson: string;
}

export interface RealmState {
  version: 4;
  activeTribeId: string;
  tribes: RealmTribeSlot[];
}

interface TribeSeedBlueprint {
  id: string;
  name: string;
  emblem: string;
  color: string;
  motto: string;
  biome: BiomeType;
  archStyle: ArchStyle;
  minEra: EraId;
  maxEra: EraId;
  mapX: number;
  mapY: number;
}

export const DEFAULT_TRIBE_BLUEPRINTS: TribeSeedBlueprint[] = [
  {
    id: 'tribe_qinglan',
    name: '青岚河谷部落',
    emblem: '🌿',
    color: '#7ec96e',
    motto: '河谷篝火起，四季耕读生',
    biome: 'meadow',
    archStyle: 'mixed',
    minEra: 1,
    maxEra: 2,
    mapX: 48,
    mapY: 50,
  },
  {
    id: 'tribe_yingxue',
    name: '樱雪水乡部落',
    emblem: '🌸',
    color: '#f098b8',
    motto: '飞檐映画舫，樱雨落青桥',
    biome: 'sakura',
    archStyle: 'oriental',
    minEra: 2,
    maxEra: 5,
    mapX: 78,
    mapY: 36,
  },
  {
    id: 'tribe_lindong',
    name: '凛冬松林部落',
    emblem: '❄️',
    color: '#88c8f0',
    motto: '松风暖壁炉，雪原极光夜',
    biome: 'alpine',
    archStyle: 'nordic',
    minEra: 1,
    maxEra: 4,
    mapX: 44,
    mapY: 18,
  },
  {
    id: 'tribe_chitong',
    name: '赤铜蒸汽部落',
    emblem: '⚙️',
    color: '#e6a856',
    motto: '红砖齿轮鸣，云帆气球升',
    biome: 'meadow',
    archStyle: 'euro',
    minEra: 3,
    maxEra: 6,
    mapX: 19,
    mapY: 46,
  },
  {
    id: 'tribe_xingqiong',
    name: '云海星穹部落',
    emblem: '✨',
    color: '#b89eff',
    motto: '浮空揽星河，秘境筑奇观',
    biome: 'sakura',
    archStyle: 'euro',
    minEra: 2,
    maxEra: 7,
    mapX: 66,
    mapY: 76,
  },
  {
    id: 'tribe_tongzhou',
    name: '北京 · 通州副中心',
    emblem: '🏙️',
    color: '#4ea8de',
    motto: '大运河畔燃灯塔，环球湾里太医院',
    biome: 'meadow',
    archStyle: 'euro',
    minEra: 6,
    maxEra: 7,
    mapX: 82,
    mapY: 64,
  },
];

const EXTRA_DISCOVERY_POOL: Array<Omit<TribeSeedBlueprint, 'id' | 'mapX' | 'mapY'>> = [
  {
    name: '琥珀枫林部落',
    emblem: '🍁',
    color: '#e57c4b',
    motto: '满山红枫落，酿酒烤栗香',
    biome: 'meadow',
    archStyle: 'nordic',
    minEra: 1,
    maxEra: 5,
  },
  {
    name: '青瓷运河部落',
    emblem: '🏮',
    color: '#6ec4d8',
    motto: '百桥连烟柳，夜泊画舫灯',
    biome: 'sakura',
    archStyle: 'oriental',
    minEra: 2,
    maxEra: 6,
  },
  {
    name: '霜峰观星部落',
    emblem: '🔭',
    color: '#9db4f2',
    motto: '绝顶观极光，雪崖铸星仪',
    biome: 'alpine',
    archStyle: 'euro',
    minEra: 2,
    maxEra: 6,
  },
  {
    name: '风笛牧野部落',
    emblem: '🌾',
    color: '#d9c462',
    motto: '风车转金穗，羊群满青坡',
    biome: 'meadow',
    archStyle: 'mixed',
    minEra: 1,
    maxEra: 4,
  },
];

// Organically evolve a freshly generated tribe to a random target era (1..7)
// so each neighboring tribe in the world atlas has an authentic, distinct development level!
export function evolveTribeToRandomEra(world: WorldState, targetEra: EraId): void {
  if (targetEra <= 1) return;

  // Give enough starter buffer for organic planning ticks, then normalize back to healthy stock
  world.resources = {
    wood: 160,
    stone: 160,
    food: 160,
    herbs: 60,
    crystal: targetEra >= 6 ? 28 : 10,
  };

  const maxCycles = targetEra * 9;
  for (let i = 0; i < maxCycles && world.era < targetEra; i++) {
    planNextCivilizationStep(world);
    for (const b of world.buildings) {
      if (b.progress < 1) {
        b.progress = 1;
        b.level = b.targetLevel;
      }
    }
    evaluateEraProgress(world);
  }

  world.dayCount = Math.max(1, targetEra * 4 + Math.floor(Math.random() * 6));
  world.resources = {
    wood: 22 + targetEra * 8,
    stone: 14 + targetEra * 7,
    food: 28 + targetEra * 6,
    herbs: 8 + targetEra * 2,
    crystal: targetEra >= 5 ? 6 + targetEra : 0,
  };
  world.skyCrafts = rebuildSkyCrafts(world);
  world.history = [
    {
      day: Math.max(1, world.dayCount - 2),
      pop: Math.max(5, world.villagers.length - 2),
      food: Math.floor(world.resources.food * 0.8),
      wood: Math.floor(world.resources.wood * 0.8),
      stone: Math.floor(world.resources.stone * 0.7),
      buildings: Math.max(2, world.buildings.length - 3),
    },
    {
      day: world.dayCount,
      pop: world.villagers.length,
      food: Math.floor(world.resources.food),
      wood: Math.floor(world.resources.wood),
      stone: Math.floor(world.resources.stone),
      buildings: world.buildings.length,
    },
  ];
}

export function summarizeWorldSlot(
  world: WorldState,
  mapX: number,
  mapY: number,
): RealmTribeSlot {
  return {
    id: world.tribeId,
    name: world.tribeName,
    emblem: world.tribeEmblem,
    color: world.tribeColor,
    motto: world.tribeMotto,
    biome: world.biome,
    archStyle: world.archStyle,
    era: world.era,
    dayCount: world.dayCount,
    villagerCount: world.villagers.length,
    buildingCount: world.buildings.length,
    petCount: world.pets.length,
    unlockedZoneCount: world.unlockedZones.length,
    mapX,
    mapY,
    lastSavedAt: Date.now(),
    worldJson: serializeWorld(world),
  };
}

function seedTongzhouDistrict(w: WorldState): void {
  // Ensure iconic Beijing Tongzhou Sub-Center landmarks exist cleanly across the Grand Canal!
  w.era = 7;
  w.dayCount = 24;
  w.season = 'autumn'; // Classic golden Beijing ginkgo autumn along the Grand Canal
  buildRiverBridge(w, 'east');
  buildRiverBridge(w, 'south');
  unlockIslandZone(w, 'north_highland');
  unlockIslandZone(w, 'sky_isle');

  const ensureLandmark = (kind: Parameters<typeof placeProject>[1], gx: number, gy: number, level: 1 | 2 | 3 | 4 | 5 | 6 = 1, note?: string) => {
    const existing = w.buildings.find((b) => b.kind === kind);
    if (existing) {
      existing.progress = 1;
      existing.level = Math.max(existing.level, level) as typeof existing.level;
      existing.targetLevel = existing.level;
      if (note) existing.note = note;
      return;
    }
    // Find nearest buildable unlocked dry tile
    let best: { gx: number; gy: number; d: number } | null = null;
    for (const t of w.tiles) {
      if (!t.unlocked || t.terrain === 'water' || t.terrain === 'sky_void' || t.buildingId) continue;
      const d = Math.hypot(t.gx - gx, t.gy - gy);
      if (!best || d < best.d) best = { gx: t.gx, gy: t.gy, d };
    }
    if (!best) return;
    const b = placeProject(w, kind, best.gx, best.gy);
    b.progress = 1;
    b.level = b.targetLevel = level;
    b.builtBy = [w.villagers[0]?.name ?? '副中心建设者'];
    if (note) b.note = note;
  };

  // Signature Tongzhou real-world landmarks!
  ensureLandmark('sky_wonder', 35, 7, 4, '北京环球度假区标志性旋转地球仪与主题城堡');
  ensureLandmark('market', 19, 18, 1, '湾里 · 王府井奥莱文旅商业综合体与露台咖啡区');
  ensureLandmark('clinic', 14, 18, 1, '太医院东区现代化医疗综合院区，守护副中心健康');
  ensureLandmark('clocktower', 18, 13, 1, '北运河北岸千年古塔——燃灯佛舍利塔');
  ensureLandmark('library', 29, 17, 1, '北京城市图书馆 · 银杏叶片森林书苑');
  ensureLandmark('observatory', 31, 21, 1, '北京大运河博物馆 · 运河之舟');
  ensureLandmark('steam_works', 28, 22, 1, '北京艺术中心 · 文化粮仓');
  ensureLandmark('dock', 22, 23, 1, '大运河二号码头 · 现代电动游船停靠点');
  ensureLandmark('fountain', 18, 21, 1, '运河文化广场叠水喷泉');

  // Upgrade residential/CBD towers so Tongzhou looks immediately metropolitan
  const houseSpots: Array<[number, number, 2 | 4 | 5 | 6]> = [
    [16, 15, 6],
    [20, 15, 6],
    [15, 22, 4],
    [21, 20, 5],
    [27, 15, 5],
    [30, 19, 4],
    [14, 15, 2],
  ];
  for (const [hx, hy, lvl] of houseSpots) {
    const t = tileAt(w, hx, hy);
    if (t && t.unlocked && t.terrain !== 'water' && !t.buildingId) {
      const h = placeProject(w, 'house', hx, hy);
      h.progress = 1;
      h.level = h.targetLevel = lvl;
      h.builtBy = [w.villagers[0]?.name ?? '通州居民'];
    }
  }
  w.skyCrafts = rebuildSkyCrafts(w);
  w.terrainVersion += 1;
}

function createTribeFromBlueprint(bp: TribeSeedBlueprint, timeMode: TimeMode): RealmTribeSlot {
  const seed = Math.floor(Math.random() * 999999);
  const w = createNewWorld(bp.biome, timeMode, seed, {
    tribeId: bp.id,
    tribeName: bp.name,
    tribeEmblem: bp.emblem,
    tribeColor: bp.color,
    tribeMotto: bp.motto,
    archStyle: bp.archStyle,
  });
  if (bp.id === 'tribe_tongzhou') {
    seedTongzhouDistrict(w);
    return summarizeWorldSlot(w, bp.mapX, bp.mapY);
  }
  const randEra = (bp.minEra + Math.floor(Math.random() * (bp.maxEra - bp.minEra + 1))) as EraId;
  evolveTribeToRandomEra(w, randEra);
  return summarizeWorldSlot(w, bp.mapX, bp.mapY);
}

export function createFreshRealm(timeMode: TimeMode = 'realtime', existingPrimaryWorld?: WorldState): {
  realm: RealmState;
  activeWorld: WorldState;
} {
  const tribes: RealmTribeSlot[] = [];
  let activeWorld: WorldState;

  if (existingPrimaryWorld) {
    const bp0 = DEFAULT_TRIBE_BLUEPRINTS[0];
    existingPrimaryWorld.tribeId = existingPrimaryWorld.tribeId || bp0.id;
    existingPrimaryWorld.tribeName = existingPrimaryWorld.tribeName || bp0.name;
    existingPrimaryWorld.tribeEmblem = existingPrimaryWorld.tribeEmblem || bp0.emblem;
    existingPrimaryWorld.tribeColor = existingPrimaryWorld.tribeColor || bp0.color;
    existingPrimaryWorld.tribeMotto = existingPrimaryWorld.tribeMotto || bp0.motto;
    activeWorld = existingPrimaryWorld;
    tribes.push(summarizeWorldSlot(existingPrimaryWorld, bp0.mapX, bp0.mapY));
  } else {
    const bp0 = DEFAULT_TRIBE_BLUEPRINTS[0];
    const w0 = createNewWorld(bp0.biome, timeMode, Math.floor(Math.random() * 999999), {
      tribeId: bp0.id,
      tribeName: bp0.name,
      tribeEmblem: bp0.emblem,
      tribeColor: bp0.color,
      tribeMotto: bp0.motto,
      archStyle: bp0.archStyle,
    });
    activeWorld = w0;
    tribes.push(summarizeWorldSlot(w0, bp0.mapX, bp0.mapY));
  }

  // Generate 4 completely independent neighboring tribes with randomized starting eras!
  for (let i = 1; i < DEFAULT_TRIBE_BLUEPRINTS.length; i++) {
    tribes.push(createTribeFromBlueprint(DEFAULT_TRIBE_BLUEPRINTS[i], timeMode));
  }

  const realm: RealmState = {
    version: 4,
    activeTribeId: activeWorld.tribeId,
    tribes,
  };
  return { realm, activeWorld };
}

export function serializeRealm(realm: RealmState, currentWorld: WorldState): string {
  const updatedTribes = realm.tribes.map((slot) =>
    slot.id === currentWorld.tribeId ? summarizeWorldSlot(currentWorld, slot.mapX, slot.mapY) : slot,
  );
  const payload: RealmState = {
    version: 4,
    activeTribeId: currentWorld.tribeId,
    tribes: updatedTribes,
  };
  return JSON.stringify(payload);
}

export function persistRealm(realm: RealmState, currentWorld: WorldState, inMemoryOnly = false): void {
  currentWorld.lastSavedAt = Date.now();
  // Sync in-memory slot summary immediately
  const idx = realm.tribes.findIndex((t) => t.id === currentWorld.tribeId);
  if (idx >= 0) {
    realm.tribes[idx] = summarizeWorldSlot(currentWorld, realm.tribes[idx].mapX, realm.tribes[idx].mapY);
  }
  realm.activeTribeId = currentWorld.tribeId;

  if (inMemoryOnly) return;
  const json = JSON.stringify(realm);
  try {
    localStorage.setItem(REALM_STORAGE_KEY, json);
  } catch {
    // Ignore storage quota restrictions
  }
  getNativeBridge().saveWorldToDisk(json);
}

export function hydrateRealmFromJson(raw: string): { realm: RealmState; activeWorld: WorldState } | null {
  try {
    const parsed = JSON.parse(raw) as Partial<RealmState> & { version?: number };
    if (!parsed) return null;

    // Version 4 multi-tribe realm container
    if (parsed.version === 4 && Array.isArray(parsed.tribes) && parsed.tribes.length > 0) {
      const tribes = [...parsed.tribes];
      // Seamless non-destructive upgrade: add Beijing Tongzhou realistic district to existing saves!
      if (!tribes.some((t) => t.id === 'tribe_tongzhou')) {
        const tzBp = DEFAULT_TRIBE_BLUEPRINTS.find((b) => b.id === 'tribe_tongzhou');
        if (tzBp) {
          tribes.push(createTribeFromBlueprint(tzBp, 'realtime'));
        }
      }
      const activeId = parsed.activeTribeId ?? tribes[0].id;
      const activeSlot = tribes.find((t) => t.id === activeId) ?? tribes[0];
      const activeWorld = hydrateWorldFromJson(activeSlot.worldJson);
      if (!activeWorld) return null;
      return {
        realm: {
          version: 4,
          activeTribeId: activeSlot.id,
          tribes,
        },
        activeWorld,
      };
    }

    // Legacy v2 or v3 single-world save -> preserve 100% as Tribe #1 and spawn 4 neighboring tribes!
    const legacyWorld = hydrateWorldFromJson(raw);
    if (legacyWorld) {
      return createFreshRealm(legacyWorld.timeMode, legacyWorld);
    }
    return null;
  } catch {
    return null;
  }
}

export function loadPersistedRealm(): { realm: RealmState; activeWorld: WorldState } | null {
  if (
    typeof window !== 'undefined' &&
    typeof window.__INITIAL_WORLD_JSON__ === 'string' &&
    window.__INITIAL_WORLD_JSON__.length > 10
  ) {
    const fromNative = hydrateRealmFromJson(window.__INITIAL_WORLD_JSON__);
    if (fromNative) return fromNative;
  }
  try {
    const rawV4 = localStorage.getItem(REALM_STORAGE_KEY);
    if (rawV4) {
      const res = hydrateRealmFromJson(rawV4);
      if (res) return res;
    }
    const rawLegacy = localStorage.getItem(LEGACY_V3_KEY);
    if (rawLegacy) {
      const res = hydrateRealmFromJson(rawLegacy);
      if (res) return res;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function clearPersistedRealm(): void {
  try {
    localStorage.removeItem(REALM_STORAGE_KEY);
  } catch {
    // Ignore
  }
  clearPersistedWorld();
}

export function switchActiveTribeInRealm(
  realm: RealmState,
  currentWorld: WorldState,
  targetTribeId: string,
): { realm: RealmState; world: WorldState } | null {
  if (currentWorld.tribeId === targetTribeId) {
    return { realm, world: currentWorld };
  }

  // 1. Save outgoing tribe snapshot
  const curIdx = realm.tribes.findIndex((t) => t.id === currentWorld.tribeId);
  if (curIdx >= 0) {
    realm.tribes[curIdx] = summarizeWorldSlot(
      currentWorld,
      realm.tribes[curIdx].mapX,
      realm.tribes[curIdx].mapY,
    );
  }

  // 2. Hydrate target tribe & simulate background progress that occurred while you were away!
  const targetSlot = realm.tribes.find((t) => t.id === targetTribeId);
  if (!targetSlot) return null;

  const nextWorld = hydrateWorldFromJson(targetSlot.worldJson);
  if (!nextWorld) return null;

  // Ensure tribe metadata stays intact
  nextWorld.tribeId = targetSlot.id;
  nextWorld.tribeName = targetSlot.name;
  nextWorld.tribeEmblem = targetSlot.emblem;
  nextWorld.tribeColor = targetSlot.color;
  nextWorld.tribeMotto = targetSlot.motto;

  simulateOfflineProgress(nextWorld, Date.now());
  realm.activeTribeId = nextWorld.tribeId;

  const nextIdx = realm.tribes.findIndex((t) => t.id === nextWorld.tribeId);
  if (nextIdx >= 0) {
    realm.tribes[nextIdx] = summarizeWorldSlot(nextWorld, targetSlot.mapX, targetSlot.mapY);
  }

  return { realm, world: nextWorld };
}

export function discoverNewTribeInRealm(
  realm: RealmState,
  timeMode: TimeMode,
): RealmTribeSlot | null {
  if (realm.tribes.length >= 9) return null;
  const existingNames = new Set(realm.tribes.map((t) => t.name));
  const candidates = EXTRA_DISCOVERY_POOL.filter((p) => !existingNames.has(p.name));
  const base =
    candidates.length > 0
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : EXTRA_DISCOVERY_POOL[Math.floor(Math.random() * EXTRA_DISCOVERY_POOL.length)];

  const extraCoords: Array<[number, number]> = [
    [22, 22],
    [82, 66],
    [28, 78],
    [72, 16],
  ];
  const [mx, my] = extraCoords[(realm.tribes.length - 5 + extraCoords.length) % extraCoords.length];

  const bp: TribeSeedBlueprint = {
    ...base,
    id: nextId('tribe'),
    name: existingNames.has(base.name) ? `${base.name}·新域` : base.name,
    mapX: mx,
    mapY: my,
  };
  const slot = createTribeFromBlueprint(bp, timeMode);
  realm.tribes.push(slot);
  return slot;
}
