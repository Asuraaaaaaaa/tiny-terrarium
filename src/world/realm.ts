import { incoming, usesPort, validFleet, type Voyage } from './voyages';
import { readBookmarks, readSeaView, STAYS, type SeaView, type SeaBookmark, type SeaStay } from './seaViews';
import { restoreRoutes, type Route } from './relations';
import { finishConstruction } from './houses';
import { evaluateEraProgress, planNextCivilizationStep } from './civilization';
import { createNewWorld, nextId } from './mapGen';
import { simulateOfflineProgress } from './offlineSim';
import {
  getNativeBridge,
  hydrateWorldFromJson,
  rebuildSkyCrafts,
  serializeWorld,
} from './persistence';
import type { ArchStyle, BiomeType, EraId, TimeMode, WorldState } from './types';

export type { SeaView } from './seaViews';

const REALM_STORAGE_KEY = 'tiny_terrarium_realm_v4';
const LEGACY_V3_KEY = 'tiny_terrarium_living_world_v3';

export type DiscoveryStartMode = 'era1' | 'random';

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
  seaView?: SeaView;
  seaBookmarks?: SeaBookmark[];
  seaStay?: SeaStay;
  routes?: Route[];
  voyages?: Voyage[];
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

  // Historical generations skip workers' gathering animations, so supply each
  // planning turn. A one-time stockpile leaves every distant town stuck at era 2.
  const maxCycles = 65;
  for (let i = 0; i < maxCycles && world.era < targetEra; i++) {
    world.resources.wood = 160;
    world.resources.stone = 160;
    world.resources.food = 160;
    world.resources.crystal = 28;
    world.resources.herbs = 60;
    planNextCivilizationStep(world);
    for (const b of world.buildings) {
      if (b.progress < 1) {
        finishConstruction(world, b);
      }
    }
    evaluateEraProgress(world);
  }

  // Historical planning has already elapsed on a newly discovered island.
  delete world.transition;
  const era = world.era;
  world.dayCount = Math.max(1, era * 4 + Math.floor(Math.random() * 6));
  world.resources = {
    wood: 22 + era * 8,
    stone: 14 + era * 7,
    food: 28 + era * 6,
    herbs: 8 + era * 2,
    crystal: era >= 5 ? 6 + era : 0,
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
  now = Date.now(),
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
    lastSavedAt: now,
    worldJson: serializeWorld(world, now),
  };
}

function createTribeFromBlueprint(
  bp: TribeSeedBlueprint,
  timeMode: TimeMode,
  neighbors: RealmTribeSlot[],
  startMode: DiscoveryStartMode = 'random',
): RealmTribeSlot {
  const seed = Math.floor(Math.random() * 999999);
  const w = createNewWorld(bp.biome, timeMode, seed, {
    tribeId: bp.id,
    tribeName: bp.name,
    tribeEmblem: bp.emblem,
    tribeColor: bp.color,
    tribeMotto: bp.motto,
    archStyle: bp.archStyle,
  });
  if (startMode !== 'era1') {
    const eras = Array.from({ length: bp.maxEra - bp.minEra + 1 }, (_, i) => (bp.minEra + i) as EraId);
    const distinct = eras.filter(era => !neighbors.some(t => t.era === era));
    const pool = distinct.length ? distinct : eras;
    evolveTribeToRandomEra(w, pool[Math.floor(Math.random() * pool.length)]);
  }
  return summarizeWorldSlot(w, bp.mapX, bp.mapY);
}

export function createFreshRealm(timeMode: TimeMode = 'realtime', existingPrimaryWorld?: WorldState): {
  realm: RealmState;
  activeWorld: WorldState;
} {
  const tribes: RealmTribeSlot[] = [];
  let activeWorld: WorldState;

  if (existingPrimaryWorld) {
    const bp0 = DEFAULT_TRIBE_BLUEPRINTS.find(bp => bp.id === existingPrimaryWorld.tribeId) ?? DEFAULT_TRIBE_BLUEPRINTS[0];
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

  for (const bp of DEFAULT_TRIBE_BLUEPRINTS) {
    if (bp.id === activeWorld.tribeId || (bp.mapX === tribes[0].mapX && bp.mapY === tribes[0].mapY)) continue;
    tribes.push(createTribeFromBlueprint(bp, timeMode, tribes));
  }

  const realm: RealmState = {
    version: 4,
    activeTribeId: activeWorld.tribeId,
    tribes,
  };
  return { realm, activeWorld };
}

// Each neighbour already holds a complete JSON string. Quoting that string
// again dominates large realm saves. Cache only its escaped form: ports may
// edit worldJson in place, and the outer clock can change independently.
const quotedWorlds = new WeakMap<RealmTribeSlot,{raw:string; quoted:string}>();

function encodeRealm({tribes,...realm}: RealmState): string {
  const slots = tribes.map(slot => {
    if (slot.id === realm.activeTribeId) return JSON.stringify(slot);
    const {worldJson,...summary} = slot;
    let cache = quotedWorlds.get(slot);
    if (!cache || cache.raw !== worldJson) {
      cache = {raw:worldJson,quoted:JSON.stringify(worldJson)};
      quotedWorlds.set(slot,cache);
    }
    // Only splice complete JSON tokens, never unquoted user data.
    return JSON.stringify(summary).slice(0,-1) + ',"worldJson":' + cache.quoted + '}';
  });
  return JSON.stringify(realm).slice(0,-1) + ',"tribes":[' + slots.join(',') + ']}';
}

export function serializeRealm(realm: RealmState, currentWorld: WorldState): string {
  const updatedTribes = realm.tribes.map((slot) =>
    slot.id === currentWorld.tribeId ? summarizeWorldSlot(currentWorld, slot.mapX, slot.mapY) : slot,
  );
  const payload: RealmState = {
    version: 4,
    activeTribeId: currentWorld.tribeId,
    tribes: updatedTribes,
    routes: realm.routes,
    voyages: realm.voyages,
    seaView: realm.seaView,
    seaBookmarks: realm.seaBookmarks,
    seaStay: realm.seaStay,
  };
  return encodeRealm(payload);
}

export function persistRealm(realm: RealmState, currentWorld: WorldState, inMemoryOnly = false, checkpoint = false): boolean {
  if (realm.activeTribeId !== currentWorld.tribeId || !realm.tribes.some(t => t.id === currentWorld.tribeId)) return false;
  currentWorld.lastSavedAt = Date.now();
  // Sync in-memory slot summary immediately
  const idx = realm.tribes.findIndex((t) => t.id === currentWorld.tribeId);
  if (idx >= 0) {
    realm.tribes[idx] = summarizeWorldSlot(currentWorld, realm.tribes[idx].mapX, realm.tribes[idx].mapY);
  }
  realm.activeTribeId = currentWorld.tribeId;

  if (inMemoryOnly || (typeof window !== 'undefined' && window.__DISK_STORE__ === 'secondary')) return true;
  try {
    const json = encodeRealm(realm);
    // A native realm can exceed WebKit's quota. Leave browser storage for the timelapse.
    if (typeof window !== 'undefined' && window.__DISK_STORE__ === 'primary') {
      const bridge = getNativeBridge();
      if (!bridge.isNativeShell) return false;
      bridge.saveWorldToDisk(json, checkpoint);
    } else {
      localStorage.setItem(REALM_STORAGE_KEY, json);
    }
    return true;
  } catch {
    return false;
  }
}

export function hydrateRealmFromJson(raw: string): { realm: RealmState; activeWorld: WorldState } | null {
  try {
    const parsed = JSON.parse(raw) as Partial<RealmState> & { version?: number };
    if (!parsed) return null;

    // Version 4 multi-tribe realm container (keep fantasy tribes strictly separate from realistic cities!)
    if (parsed.version === 4 && Array.isArray(parsed.tribes) && parsed.tribes.length > 0) {
      const tribes = parsed.tribes.filter((t) => t.id !== 'tribe_tongzhou');
      if (tribes.length === 0 || !parsed.activeTribeId) return null;
      const activeId = parsed.activeTribeId === 'tribe_tongzhou' ? tribes[0].id : parsed.activeTribeId;
      const activeSlot = tribes.find((t) => t.id === activeId);
      if (!activeSlot) return null;
      if (new Set(tribes.map(t => t.id)).size !== tribes.length || tribes.length > 9) return null;
      const people = new Set<string>();
      let activeWorld: WorldState | null = null;
      for (const t of tribes) {
        if (typeof t.id !== 'string' || !t.id || typeof t.name !== 'string' || !t.name.trim() ||
            typeof t.emblem !== 'string' || typeof t.color !== 'string' || typeof t.motto !== 'string' ||
            !Number.isFinite(t.mapX) || !Number.isFinite(t.mapY) ||
            !Number.isInteger(t.era) || t.era < 1 || t.era > 7) return null;
        const world = hydrateWorldFromJson(t.worldJson);
        if (!world || world.tribeId !== t.id) return null;
        if (parsed.voyages?.length) for (const v of world.villagers) people.add(v.id);
        if (t === activeSlot) activeWorld = world;
      }
      if (!activeWorld) return null;
      const ids = new Set(tribes.map(t => t.id));
      if (!validFleet(parsed.voyages, ids, people)) return null;
      activeWorld.incomingResidents = incoming(parsed, activeId);
      return {
        realm: {
          version: 4,
          activeTribeId: activeSlot.id,
          seaView: readSeaView(parsed.seaView, ids),
          seaBookmarks: readBookmarks(parsed.seaBookmarks),
          seaStay: parsed.seaStay && STAYS.includes(parsed.seaStay) ? parsed.seaStay : undefined,
          routes: restoreRoutes(parsed.routes, ids),
          voyages: parsed.voyages,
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

// Missing and unreadable saves must lead to different startup paths. Never
// silently replace a damaged native file with a stale browser cache.
export function loadPersistedRealm(): ReturnType<typeof hydrateRealmFromJson> | 'unreadable' {
  try {
    const injected = typeof window !== 'undefined' ? window.__INITIAL_WORLD_JSON__ : undefined;
    if (typeof injected === 'string') {
      delete window.__INITIAL_WORLD_JSON__;
      return hydrateRealmFromJson(injected) ?? 'unreadable';
    }
    const raw = localStorage.getItem(REALM_STORAGE_KEY) ?? localStorage.getItem(LEGACY_V3_KEY);
    return raw === null ? null : hydrateRealmFromJson(raw) ?? 'unreadable';
  } catch {
    return 'unreadable';
  }
}

// The outer timestamp also excludes time spent on global pause. The inner
// save can be newer in older archives. Never replay time from either clock.
export function readNeighbor(slot: RealmTribeSlot, realm?: RealmState): WorldState | null {
  const world = hydrateWorldFromJson(slot.worldJson);
  if (!world || world.tribeId !== slot.id) return null;
  if (realm) world.incomingResidents = incoming(realm,slot.id);
  if (Number.isFinite(slot.lastSavedAt)) world.lastSavedAt = Math.max(world.lastSavedAt, slot.lastSavedAt);
  return world;
}

export function switchActiveTribeInRealm(
  realm: RealmState,
  currentWorld: WorldState,
  targetTribeId: string,
): { realm: RealmState; world: WorldState } | null {
  if (currentWorld.tribeId !== realm.activeTribeId) return null;
  if (currentWorld.tribeId === targetTribeId) {
    return { realm, world: currentWorld };
  }

  // Validate the destination before mutating the outgoing slot.
  const targetSlot = realm.tribes.find((t) => t.id === targetTribeId);
  if (!targetSlot) return null;

  const nextWorld = readNeighbor(targetSlot, realm);
  if (!nextWorld) return null;

  // Save the outgoing tribe only after the destination is known to be valid.
  const curIdx = realm.tribes.findIndex((t) => t.id === currentWorld.tribeId);
  if (curIdx >= 0) {
    realm.tribes[curIdx] = summarizeWorldSlot(
      currentWorld,
      realm.tribes[curIdx].mapX,
      realm.tribes[curIdx].mapY,
    );
  }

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

// The five founding IDs survive reordering, renaming and village imports.
// Old discoveries have no creation flag, so do not infer protection from a
// tribe's position in the array or the current number of slots.
export function isFoundingTribe(id: string): boolean {
  return DEFAULT_TRIBE_BLUEPRINTS.some(bp => bp.id === id);
}

export function removalDestination(tribes: RealmTribeSummary[], currentId: string, id: string) {
  if (isFoundingTribe(id) || !tribes.some(t => t.id === id)) return;
  if (id !== currentId) return tribes.find(t => t.id === currentId);
  return tribes.find(t => t.id === DEFAULT_TRIBE_BLUEPRINTS[0].id)
    ?? tribes.find(t => isFoundingTribe(t.id))
    ?? tribes.find(t => t.id !== id);
}

// Stage a complete replacement. Never retire a live settlement before its
// successor has loaded, or mutate the original routes if the save fails.
export function removeTribeFromRealm(realm: RealmState, current: WorldState, id: string) {
  if (realm.activeTribeId !== current.tribeId) return null;
  if (usesPort(realm.voyages, id)) return null;
  const destination = removalDestination(realm.tribes, current.tribeId, id);
  if (!destination) return null;
  const next: RealmState = { ...realm, tribes: [...realm.tribes] };
  const result = switchActiveTribeInRealm(next, current, destination.id);
  if (!result) return null;
  next.tribes = next.tribes.filter(t => t.id !== id);
  next.routes = next.routes?.filter(r => r.a !== id && r.b !== id);
  return result;
}

// Both the atlas and the continuous sea use these persistent coordinates.
// A newly discovered settlement reuses a hole without moving its neighbours.
export const DISCOVERY_SITES = [[22, 22], [82, 66], [28, 78], [72, 16]] as const;

export function discoverNewTribeInRealm(
  realm: RealmState,
  timeMode: TimeMode,
  startMode: DiscoveryStartMode = 'random',
): RealmTribeSlot | null {
  if (realm.tribes.length >= 9) return null;
  const existingNames = new Set(realm.tribes.map((t) => t.name));
  const candidates = EXTRA_DISCOVERY_POOL.filter((p) => !existingNames.has(p.name));
  const base =
    candidates.length > 0
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : EXTRA_DISCOVERY_POOL[Math.floor(Math.random() * EXTRA_DISCOVERY_POOL.length)];

  const free = DISCOVERY_SITES.find(([x, y]) => !realm.tribes.some(t => t.mapX === x && t.mapY === y));
  if (!free) return null;
  const [mx, my] = free;

  const bp: TribeSeedBlueprint = {
    ...base,
    id: nextId('tribe'),
    name: existingNames.has(base.name) ? `${base.name}·新域` : base.name,
    mapX: mx,
    mapY: my,
  };
  const slot = createTribeFromBlueprint(bp, timeMode, realm.tribes, startMode);
  realm.tribes.push(slot);
  return slot;
}
