import { restoreFooting } from './footing';
import { duties } from './eraLife';
import { restoreTransition } from './evolution';
import { validPopulationCap } from './tribeSize';
import { restoreSociety } from './society';
import { restoreCrisis } from './hazards';
import type { menuSnapshot } from '../engine/menuSnapshot';
import { houseFamilies, migrateKin } from './households';
import { settleTown } from './houses';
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

export interface NativeBridge {
  saveWorldToDisk: (json: string, checkpoint?: boolean) => void;
  notifyExitInteractive: () => void;
  syncNativeStatus: (status: ReturnType<typeof menuSnapshot>) => void;
  isNativeShell: boolean;
}

declare global {
  interface Window {
    __INITIAL_WORLD_JSON__?: string;
    __DISK_STORE__?: 'primary' | 'secondary';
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
    saveWorldToDisk: (json: string, checkpoint?: boolean) => {
      handler?.postMessage({ action: 'saveWorld', payload: json, checkpoint });
    },
    notifyExitInteractive: () => {
      handler?.postMessage({ action: 'exitInteractive' });
    },
    syncNativeStatus: (status) => {
      handler?.postMessage({ action: 'stateSync', ...status });
    },
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function getPrimaryNativeHandler() {
  if (typeof window === 'undefined' || window.__DISK_STORE__ !== 'primary') return undefined;
  return window.webkit?.messageHandlers?.terrarium;
}

export function exportDataUrlFile(dataUrl: string, name: string): boolean {
  const handler = getPrimaryNativeHandler();
  if (handler) {
    const comma = dataUrl.indexOf(',');
    if (comma > 0 && dataUrl.slice(0, comma).includes(';base64')) {
      handler.postMessage({
        action: 'exportFile',
        payload: dataUrl.slice(comma + 1),
        encoding: 'base64',
        name,
      });
      return true;
    }
  }
  if (typeof document === 'undefined') return false;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = name;
  a.click();
  return true;
}

export async function exportBlobFile(blob: Blob, name: string): Promise<boolean> {
  const handler = getPrimaryNativeHandler();
  if (handler) {
    const isText = blob.type.startsWith('text/') || blob.type === 'application/json' || name.endsWith('.json') || name.endsWith('.terrarium');
    if (isText) {
      handler.postMessage({ action: 'exportFile', payload: await blob.text(), name });
    } else {
      handler.postMessage({
        action: 'exportFile',
        payload: arrayBufferToBase64(await blob.arrayBuffer()),
        encoding: 'base64',
        name,
      });
    }
    return true;
  }
  if (typeof document === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export function serializeWorld(world: WorldState, now = Date.now()): string {
  const payload: SerializedWorldV3 = {
    populationCap: world.populationCap,
    crisis: world.crisis,
    society: world.society,
    petMemories: world.petMemories,
    lastArrivalDay: world.lastArrivalDay,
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
    transition: world.transition,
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
      // Routes are transient. A stop on the way to a duty must not replay
      // its reward or leave a resident tied to an obsolete work site.
      ...(v.task === 'duty' ? { task:'idle' as const, duty:undefined, taskTimer:0, targetBuildingId:null } : {}),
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
    lastTradeDay: world.lastTradeDay,
    lifePace: world.lifePace,
    lifeProgress: world.lifeProgress,
    ecologySeconds: world.ecologySeconds,
    offlineSeconds: world.offlineSeconds,
    wallpaperQuality: world.wallpaperQuality,
    wallpaperFraming: world.wallpaperFraming,
    viewpoints: world.viewpoints,
    customWallpaperCamera: world.customWallpaperCamera ?? null,
    wallpaperCruise: world.wallpaperCruise,
    pomodoroCompleted: world.pomodoro.completedCount,
    lastSavedAt: now,
  };
  return JSON.stringify(payload);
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

function boundedClock(value: number | undefined, limit: number) {
  return typeof value === 'number' && value >= 0 && value < limit ? value : 0;
}

export function hydrateWorldFromJson(raw: string): WorldState | null {
  try {
    const parsed = JSON.parse(raw) as Omit<Partial<SerializedWorldV3>, 'version'> & { version?: number };
    if (!parsed) return null;
    if (!parsed.resources || typeof parsed.resources !== 'object' || Array.isArray(parsed.resources) ||
        !Object.values(parsed.resources).every(Number.isFinite) ||
        !Array.isArray(parsed.villagers) || !parsed.villagers.every(v => typeof v.name === 'string') ||
        (parsed.dayCount !== undefined && !Number.isSafeInteger(parsed.dayCount))) return null;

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
      const oldNames = parsed.villagers.map(v => v.name).filter(Boolean);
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
      !Number.isInteger(parsed.gridW) || !parsed.gridW || parsed.gridW < 1 ||
      !Number.isInteger(parsed.gridH) || !parsed.gridH || parsed.gridH < 1 ||
      !Number.isFinite(parsed.seed) ||
      !Array.isArray(parsed.buildings) ||
      [parsed.tribeId, parsed.tribeName, parsed.tribeEmblem, parsed.tribeColor, parsed.tribeMotto]
        .some(s => s !== undefined && typeof s !== 'string') ||
      (parsed.era !== undefined && (!Number.isInteger(parsed.era) || parsed.era < 1 || parsed.era > 7)) ||
      !parsed.tiles.every((t, i) => t && t.gx === i % parsed.gridW! && t.gy === Math.floor(i / parsed.gridW!)) ||
      !parsed.villagers.every(v => typeof v.id === 'string' && v.id && Number.isFinite(v.gx) && Number.isFinite(v.gy)
        && [v.parents, v.children, v.diary, v.friends].every(list => Array.isArray(list) && list.every(s => typeof s === 'string'))) ||
      !parsed.buildings.every(b => typeof b.id === 'string' && b.id && Number.isFinite(b.gx) && Number.isFinite(b.gy)
        && Array.isArray(b.builtBy) && b.builtBy.every(s => typeof s === 'string')) ||
      parsed.tiles.length !== parsed.gridW * parsed.gridH
    ) {
      return null;
    }

    const v3 = parsed as SerializedWorldV3;
    const timeMode = v3.timeMode ?? 'realtime';
    const gridView = { tiles: v3.tiles, gridW: v3.gridW, gridH: v3.gridH };
    const dayStamp = (day?: number) => day && Number.isSafeInteger(day) && day > 0 && day <= v3.dayCount ? day : undefined;
    const world: WorldState = {
      populationCap: validPopulationCap(v3.populationCap) ? v3.populationCap : undefined,
      lastArrivalDay: dayStamp(v3.lastArrivalDay),
      petMemories: Array.isArray(v3.petMemories) ? v3.petMemories.filter(p => p && dayStamp(p.day) &&
        typeof p.name === 'string' && (p.owner === null || typeof p.owner === 'string') &&
        Number.isSafeInteger(p.age) && p.age > 0 && p.age <= 23 && (p.species === 'cat' || p.species === 'dog')).slice(0, 24) : [],
      society: restoreSociety(v3.society, v3.dayCount || 1, new Set(v3.buildings.map(b => b.id))),
      crisis: restoreCrisis(v3.crisis, { ...gridView, dayCount: v3.dayCount || 1, buildings: v3.buildings }),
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
      transition: restoreTransition(v3.transition, v3.era || 1),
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
        scar: b.scar && dayStamp(b.scar.day) && v3.dayCount-b.scar.day<3 && typeof b.scar.burned==='boolean'
          ? {day:b.scar.day,burned:b.scar.burned} : undefined,
        wear: Number.isFinite(b.wear) ? Math.min(100, Math.max(0, Math.floor(b.wear!))) : undefined,
        tribeId: b.tribeId ?? tileAt(gridView, b.gx, b.gy)?.zone ?? 'heartland',
      })),
      villagers: (v3.villagers ?? []).map((v) => ({
        ...v,
        tribeId: v.tribeId ?? tileAt(gridView, v.gx, v.gy)?.zone ?? 'heartland',
        generation: Number.isSafeInteger(v.generation) && (v.generation ?? 0) > 0 ? v.generation : undefined,
        talent: v.talent && ['builder','healer','engineer','scholar'].includes(v.talent) ? v.talent : undefined,
        settledDay: dayStamp(v.settledDay),
        originTown: typeof v.originTown === 'string' ? v.originTown.slice(0, 40) : undefined,
        namedByPlayer: v.namedByPlayer === true,
        hobby: v.hobby ?? pickHobbyByName(v.name),
        appearance: v.appearance ?? generateAppearance(v.name, v.role, v.stage),
        neighborhood: v.neighborhood ?? resolveNeighborhood(gridView, v.gx, v.gy),
        petIds: v.petIds ?? [],
        path: [],
        duty: undefined,
        ...(v.task === 'duty' ? { taskTimer:0, targetBuildingId:null } : {}),
        lastDutyDay: dayStamp(v.lastDutyDay),
        lastDuty: v.lastDuty && Object.hasOwn(duties,v.lastDuty) ? v.lastDuty : undefined,
        lastReturnDay: dayStamp(v.lastReturnDay),
        gatherTool: v.gatherTool === 'axe' || v.gatherTool === 'pick' || v.gatherTool === 'gardening' ? v.gatherTool : undefined,
        task: v.task === 'duty' || v.task === 'respond' || v.task === 'flee' || v.task === 'angling' ? 'idle' : v.task,
      })),
      pets:
        Array.isArray(v3.pets)
          ? v3.pets.map((p, i) => ({
              ...p,
              // Deterministic on every read of the same legacy save. Even after
              // the maximum offline catch-up a legacy pet will still be alive.
              age: Number.isInteger(p.age) && p.age >= 0 && p.age < 24 ? p.age : 2 + i % 4,
              lifespan: Number.isInteger(p.lifespan) && p.lifespan >= 16 && p.lifespan <= 23 ? p.lifespan : 17 + i % 7,
              parentName: typeof p.parentName === 'string' ? p.parentName : undefined,
            }))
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
      lastTradeDay: v3.lastTradeDay,
      lifePace: v3.lifePace === 'rapid' || v3.lifePace === 'long' ? v3.lifePace : 'steady',
      lifeProgress: boundedClock(v3.lifeProgress, 1),
      ecologySeconds: boundedClock(v3.ecologySeconds, 240),
      offlineSeconds: boundedClock(v3.offlineSeconds, 2880),
      wallpaperQuality: v3.wallpaperQuality === 'high' || v3.wallpaperQuality === 'economy' || v3.wallpaperQuality === 'quiet'
        ? v3.wallpaperQuality : 'balanced',
      wallpaperFraming:
        v3.wallpaperFraming === 'fit' || v3.wallpaperFraming === 'immersive' || v3.wallpaperFraming === 'custom'
          ? v3.wallpaperFraming
          : 'overview',
      viewpoints: Array.isArray(v3.viewpoints) ? v3.viewpoints.slice(0, 3).map(v =>
        v && [v.panX, v.panY, v.zoom].every(Number.isFinite)
          ? { panX: Math.max(-1580, Math.min(1580, v.panX)), panY: Math.max(-1100, Math.min(1100, v.panY)),
              zoom: Math.max(.45, Math.min(2.8, v.zoom)) } : null) : undefined,
      customWallpaperCamera:
        v3.customWallpaperCamera &&
        Number.isFinite(v3.customWallpaperCamera.panX) &&
        Number.isFinite(v3.customWallpaperCamera.panY) &&
        Number.isFinite(v3.customWallpaperCamera.zoom)
          ? v3.customWallpaperCamera
          : null,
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
    for (const actor of [...world.villagers, ...world.pets]) restoreFooting(world, actor);
    migrateKin(world);
    houseFamilies(world);
    settleTown(world);
    return world;
  } catch {
    return null;
  }
}
