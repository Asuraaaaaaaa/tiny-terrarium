import {
  createNewWorld,
  createPet,
  createWildlife,
  formatClock,
  generateAppearance,
  getRealtimeHours,
  nextId,
  pickHobbyByName,
  resolveNeighborhood,
  tileAt,
} from './mapGen';
import type { BiomeType, SerializedWorldV3, SkyCraft, TimeMode, WorldState } from './types';

const LOCAL_STORAGE_KEY = 'tiny_terrarium_living_world_v3';

export interface NativeBridge {
  saveWorldToDisk: (json: string) => void;
  notifyExitInteractive: () => void;
  syncNativeStatus: (status: {
    summary?: string;
    biome?: string;
    archStyle?: string;
    timeMode?: string;
    muted?: boolean;
    wallpaperCruise?: boolean;
    syncRealWeather?: boolean;
    pomodoroLabel?: string;
    activeTribeId?: string;
    tribes?: Array<{ id: string; name: string; emblem: string; era: number }>;
  }) => void;
  isNativeShell: boolean;
}

declare global {
  interface Window {
    __INITIAL_WORLD_JSON__?: string;
    webkit?: {
      messageHandlers?: {
        terrarium?: {
          postMessage: (msg: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export function getNativeBridge(): NativeBridge {
  const handler = typeof window !== 'undefined' ? window.webkit?.messageHandlers?.terrarium : undefined;
  return {
    isNativeShell: Boolean(handler),
    saveWorldToDisk: (json: string) => {
      handler?.postMessage({ action: 'saveWorld', payload: json });
    },
    notifyExitInteractive: () => {
      handler?.postMessage({ action: 'exitInteractive' });
    },
    syncNativeStatus: (status) => {
      handler?.postMessage({ action: 'stateSync', ...status });
    },
  };
}

export function serializeWorld(world: WorldState): string {
  const payload: SerializedWorldV3 = {
    version: 3,
    seed: world.seed,
    gridW: world.gridW,
    gridH: world.gridH,
    biome: world.biome,
    archStyle: world.archStyle,
    season: world.season,
    seasonDay: world.seasonDay,
    autoSeason: world.autoSeason,
    syncRealWeather: world.syncRealWeather,
    timeMode: world.timeMode,
    timeOfDay: world.timeOfDay,
    dayCount: world.dayCount,
    era: world.era,
    unlockedZones: world.unlockedZones,
    tribeId: world.tribeId,
    tribeName: world.tribeName,
    tribeEmblem: world.tribeEmblem,
    tribeColor: world.tribeColor,
    tribeMotto: world.tribeMotto,
    weather: world.weather,
    resources: { ...world.resources },
    tiles: world.tiles,
    buildings: world.buildings,
    villagers: world.villagers.map((v) => ({
      ...v,
      path: [],
      bubble: null,
    })),
    pets: world.pets.map((p) => ({ ...p, bubble: null })),
    deceasedCount: world.deceasedCount,
    chronicle: world.chronicle.slice(0, 160),
    communityNews: world.communityNews.slice(0, 60),
    postcards: world.postcards.slice(0, 36),
    relics: world.relics,
    history: world.history.slice(-45),
    deityHarmony: world.deityHarmony,
    wallpaperCruise: world.wallpaperCruise,
    pomodoroCompleted: world.pomodoro.completedCount,
    lastSavedAt: Date.now(),
  };
  return JSON.stringify(payload);
}

export function persistWorld(world: WorldState): void {
  world.lastSavedAt = Date.now();
  const json = serializeWorld(world);
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, json);
  } catch {
    // Ignore browser private mode storage limits
  }
  getNativeBridge().saveWorldToDisk(json);
}

export function rebuildSkyCrafts(world: Pick<WorldState, 'buildings' | 'era'>): SkyCraft[] {
  const list: SkyCraft[] = [];
  const ports = world.buildings.filter((b) => b.kind === 'balloon_port' && b.progress >= 1);
  const colors: Array<[string, string]> = [
    ['#e06d53', '#f7dfb4'],
    ['#4f95b8', '#eef5fa'],
    ['#d9a54c', '#7a5248'],
  ];
  ports.forEach((p, idx) => {
    const [color, accent] = colors[idx % colors.length];
    list.push({
      id: nextId('sky'),
      kind: 'balloon',
      gx: p.gx,
      gy: p.gy,
      z: 4.5 + idx * 0.7,
      angle: idx * 2.1,
      radius: 5.5 + idx * 1.8,
      centerGx: p.gx,
      centerGy: p.gy,
      color,
      accent,
    });
  });

  if (world.era >= 6 && ports.length > 0) {
    list.push({
      id: nextId('sky'),
      kind: 'airship',
      gx: 20,
      gy: 18,
      z: 6.2,
      angle: 0.4,
      radius: 9.5,
      centerGx: 22,
      centerGy: 19,
      color: '#c9884c',
      accent: '#f5ebd6',
    });
  }
  return list;
}

export function hydrateWorldFromJson(raw: string): WorldState | null {
  try {
    const parsed = JSON.parse(raw) as Omit<Partial<SerializedWorldV3>, 'version'> & { version?: number };
    if (!parsed) return null;

    // Graceful epic migration from v2 (24x24) saves to v3 (42x42 multi-island archipelago)!
    if (parsed.version === 2) {
      const migrated = createNewWorld(
        (parsed.biome as BiomeType) ?? 'meadow',
        (parsed.timeMode as TimeMode) ?? 'realtime',
      );
      migrated.dayCount = Math.max(1, parsed.dayCount ?? 1);
      migrated.resources.wood = Math.max(28, parsed.resources?.wood ?? 28);
      migrated.resources.stone = Math.max(14, parsed.resources?.stone ?? 14);
      migrated.resources.food = Math.max(32, parsed.resources?.food ?? 32);
      const oldNames = Array.isArray(parsed.villagers)
        ? parsed.villagers.map((v) => v.name).filter(Boolean)
        : [];
      oldNames.slice(0, migrated.villagers.length).forEach((n, idx) => {
        migrated.villagers[idx].name = n;
      });
      migrated.chronicle.unshift({
        id: nextId('chr'),
        day: migrated.dayCount,
        season: migrated.season,
        clock: formatClock(migrated.timeOfDay),
        text: `旧山谷已装不下蓬勃发展的小镇，${migrated.villagers.slice(0, 3).map((v) => v.name).join('、')} 等居民扬帆远航，在广袤的 5 岛群岛开启了全新纪元！`,
        tone: 'milestone',
      });
      return migrated;
    }

    if (
      parsed.version !== 3 ||
      !Array.isArray(parsed.tiles) ||
      !parsed.gridW ||
      !parsed.gridH ||
      parsed.tiles.length !== parsed.gridW * parsed.gridH
    ) {
      return null;
    }

    const v3 = parsed as SerializedWorldV3;
    const timeMode = v3.timeMode ?? 'realtime';
    const gridView = { tiles: v3.tiles, gridW: v3.gridW, gridH: v3.gridH };
    const world: WorldState = {
      version: 3,
      seed: v3.seed,
      gridW: v3.gridW,
      gridH: v3.gridH,
      biome: v3.biome ?? 'meadow',
      archStyle: v3.archStyle ?? 'mixed',
      season: v3.season ?? 'spring',
      seasonDay: v3.seasonDay ?? 1,
      autoSeason: v3.autoSeason ?? true,
      syncRealWeather: v3.syncRealWeather ?? false,
      liveWeatherBadge: null,
      timeMode,
      timeOfDay: timeMode === 'realtime' ? getRealtimeHours() : v3.timeOfDay,
      dayCount: v3.dayCount || 1,
      era: v3.era || 1,
      unlockedZones: v3.unlockedZones ?? ['heartland'],
      tribeId: v3.tribeId ?? 'tribe_qinglan',
      tribeName: v3.tribeName ?? '青岚河谷部落',
      tribeEmblem: v3.tribeEmblem ?? '🌿',
      tribeColor: v3.tribeColor ?? '#7ec96e',
      tribeMotto: v3.tribeMotto ?? '河谷篝火起，四季耕读生',
      tribes: [],
      activeTribeId: 'heartland',
      ceremonies: [],
      weather: v3.weather || 'clear',
      weatherTimer: 45,
      rainbowTimer: 0,
      auroraIntensity: 0,
      festival: null,
      activeEvent: null,
      pendingDilemma: null,
      pomodoro: {
        active: false,
        remainingSec: 25 * 60,
        durationSec: 25 * 60,
        completedCount: v3.pomodoroCompleted ?? 0,
      },
      resources: {
        wood: v3.resources?.wood ?? 16,
        stone: v3.resources?.stone ?? 6,
        food: v3.resources?.food ?? 24,
        herbs: v3.resources?.herbs ?? 6,
        crystal: v3.resources?.crystal ?? 0,
      },
      tiles: v3.tiles,
      buildings: (v3.buildings ?? []).map((b) => ({
        ...b,
        tribeId: b.tribeId ?? tileAt(gridView, b.gx, b.gy)?.zone ?? 'heartland',
      })),
      villagers: (v3.villagers ?? []).map((v) => ({
        ...v,
        tribeId: v.tribeId ?? tileAt(gridView, v.gx, v.gy)?.zone ?? 'heartland',
        hobby: v.hobby ?? pickHobbyByName(v.name),
        appearance: v.appearance ?? generateAppearance(v.name, v.role, v.stage),
        neighborhood: v.neighborhood ?? resolveNeighborhood(gridView, v.gx, v.gy),
        petIds: v.petIds ?? [],
        path: [],
        task: v.task === 'flee' ? 'idle' : v.task,
      })),
      pets:
        v3.pets && v3.pets.length > 0
          ? v3.pets
          : [
              createPet({ tiles: v3.tiles, gridW: v3.gridW, gridH: v3.gridH }, 17, 20, { species: 'cat', status: 'stray' }),
              createPet({ tiles: v3.tiles, gridW: v3.gridW, gridH: v3.gridH }, 15.5, 19.5, { species: 'dog', status: 'stray' }),
            ],
      deceasedCount: v3.deceasedCount ?? 0,
      beasts: [],
      merchantShip: null,
      skyCrafts: [],
      wildlife: createWildlife(v3.tiles, v3.gridW, v3.gridH, v3.biome ?? 'meadow'),
      particles: [],
      fireworks: [],
      meteors: [],
      shootingStars: [],
      history: v3.history ?? [
        {
          day: v3.dayCount || 1,
          pop: v3.villagers?.length ?? 5,
          food: v3.resources?.food ?? 20,
          wood: v3.resources?.wood ?? 16,
          stone: v3.resources?.stone ?? 6,
          buildings: v3.buildings?.length ?? 2,
        },
      ],
      communityNews: v3.communityNews ?? [],
      postcards:
        v3.postcards && v3.postcards.length > 0
          ? v3.postcards
          : [
              {
                id: nextId('mail'),
                day: v3.dayCount || 1,
                season: v3.season ?? 'spring',
                senderName: v3.villagers?.[0]?.name ?? '阿木',
                senderRole: v3.villagers?.[0]?.role ?? 'builder',
                neighborhood: 'hearth_square',
                title: '微境邮局正式开业啦！',
                message: '云端守护者你好！我们刚刚在老街挂上了全新的微境邮筒，以后小镇发生暖心趣事，大家就会给你寄明信片报平安！',
                stamp: '📮',
                accentColor: '#e5a95c',
                read: false,
              },
            ],
      relics: v3.relics ?? [],
      chronicle: v3.chronicle ?? [],
      deityHarmony: v3.deityHarmony ?? 20,
      elapsed: 0,
      plannerTimer: 5,
      storyTimer: 18,
      newsTimer: 20,
      eventTimer: 26,
      postcardTimer: 42,
      dilemmaTimer: 36,
      terrainVersion: 1,
      wallpaperCruise: v3.wallpaperCruise ?? false,
      shake: 0,
      flash: 0,
      lastSavedAt: v3.lastSavedAt || Date.now(),
      selectedVillagerId: null,
      selectedBuildingId: null,
      selectedPetId: null,
      offlineReport: null,
    };
    world.skyCrafts = rebuildSkyCrafts(world);
    return world;
  } catch {
    return null;
  }
}

export function loadPersistedWorld(): WorldState | null {
  if (
    typeof window !== 'undefined' &&
    typeof window.__INITIAL_WORLD_JSON__ === 'string' &&
    window.__INITIAL_WORLD_JSON__.length > 10
  ) {
    const fromNative = hydrateWorldFromJson(window.__INITIAL_WORLD_JSON__);
    if (fromNative) return fromNative;
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return hydrateWorldFromJson(raw);
  } catch {
    return null;
  }
}

export function clearPersistedWorld(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Ignore
  }
  getNativeBridge().saveWorldToDisk('');
}
