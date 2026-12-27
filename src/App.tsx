import { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor } from 'lucide-react';
import { AlmanacModal } from './components/AlmanacModal';
import { CityHud } from './components/CityHud';
import { Inspector } from './components/Inspector';
import { Minimap } from './components/Minimap';
import { NewspaperModal } from './components/NewspaperModal';
import { PostOfficeModal } from './components/PostOfficeModal';
import { SoundMixerModal } from './components/SoundMixerModal';
import { TimelapseModal } from './components/TimelapseModal';
import { Toolbar, type HudSnapshot } from './components/Toolbar';
import { WorldMapModal } from './components/WorldMapModal';
import { loadCityAtlas } from './city/cityAtlas';
import {
  cityGridToLocal,
  CityRenderer,
  computeCityFitCamera,
} from './city/cityRenderer';
import { createCityWorld, setCitySeason, setCityWeather, stepCityWorld } from './city/citySim';
import type { CityLandmark, CityWorldState, UniverseMode } from './city/cityTypes';
import { soundEngine, type SoundscapeLevels } from './engine/sound';
import {
  computeFitCameraForUnlocked,
  createCamera,
  gridToIsoLocal,
  screenToGrid,
  updateCamera,
  type CameraState,
} from './render/isoCamera';
import { loadIllustrations } from './render/illustrations';
import { setActorCacheBudget, trimActorCache } from './render/actorPaint';
import { createShowcase } from './world/showcase';
import { pickSubject } from './render/picking';
import { SceneRenderer } from './render/sceneRenderer';
import { backingRatio, cadence, nextDeadline } from './engine/cadence';
import { createBottleBlob, parseBottleText, renameVillagerAndLinks } from './world/bottle';
import { triggerDemoCeremony } from './world/ceremonies';
import { generateCommunityGossip, likeCommunityNews, runNeighborhoodAwards } from './world/communityNews';
import { resolveDilemma } from './world/dilemmas';
import { startCommunityEvent } from './world/eventsAndHobbies';
import { formatClock, getRealtimeHours, tileAt } from './world/mapGen';
import { simulateOfflineProgress } from './world/offlineSim';
import { getNativeBridge } from './world/persistence';
import { petAnimalByUser, spawnStrayPet } from './world/pets';
import { markAllPostcardsRead, replyToPostcard, sendPostcardFromWorld } from './world/postoffice';
import {
  clearPersistedRealm,
  createFreshRealm,
  discoverNewTribeInRealm,
  loadPersistedRealm,
  persistRealm as writeRealm,
  switchActiveTribeInRealm,
  type RealmState,
  type RealmTribeSummary,
} from './world/realm';
import { fetchLocalLiveWeather } from './world/realWeather';
import { advancePomodoro, applyWorldTool, stepWorld, triggerQuickMiracle } from './world/simulation';
import { addChronicle } from './world/storyteller';
import {
  captureCanvasFrame,
  clearTimelapseFrames,
  loadTimelapseFrames,
  saveTimelapseFrames,
  type TimelapseFrame,
} from './world/timelapse';
import {
  ERA_METADATA,
  SEASON_LABEL,
  type AppMode,
  type ArchStyle,
  type BiomeType,
  type Building,
  type ChronicleEntry,
  type OfflineReport,
  type PendingDilemma,
  type Pet,
  type SeasonType,
  type TimeMode,
  type ToolType,
  type Villager,
  type WorldState,
} from './world/types';

declare global {
  interface Window {
    __TERRARIUM_RUNTIME__?: [boolean, boolean, boolean];
    __TERRARIUM__?: {
      setRuntimeState: (occluded: boolean, lowPower: boolean, onBattery: boolean) => void;
      setMode: (mode: AppMode) => void;
      setUniverse: (u: UniverseMode) => void;
      setBiome: (biome: BiomeType) => void;
      setArchStyle: (style: ArchStyle) => void;
      setTimeMode: (timeMode: TimeMode) => void;
      setMuted: (muted: boolean) => void;
      setWallpaperCruise: (enabled: boolean) => void;
      setPowerSave: (sleeping: boolean) => void;
      togglePomodoro: () => void;
      toggleRealWeather: () => void;
      triggerEvent: (event: 'fireworks' | 'rain' | 'bless' | 'meteor' | 'heal') => void;
      switchTribe: (tribeId: string) => void;
      resetWorld: () => void;
      flushSave: () => void;
    };
  }
}

const preview = new URLSearchParams(window.location.search).get('scene');
const persistRealm = (realm: RealmState, world: WorldState) => writeRealm(realm, world, !!preview);
const SEASONS: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
const ARCH_STYLES: ArchStyle[] = ['mixed', 'oriental', 'euro', 'nordic'];

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function getInitialMode(): AppMode {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'wallpaper' ? 'wallpaper' : 'interactive';
}

function getInitialCruiseOverride(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('cruise') === '1';
}

const UNIVERSE_STORAGE_KEY = 'tiny_terrarium_universe_mode_v1';
function getInitialUniverse(): UniverseMode {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('universe');
  if (q === 'city' || q === 'fantasy') return q;
  try {
    const saved = localStorage.getItem(UNIVERSE_STORAGE_KEY);
    if (saved === 'city' || saved === 'fantasy') return saved;
  } catch {
    // Ignore
  }
  return 'fantasy';
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const realmRef = useRef<RealmState | null>(null);
  const worldRef = useRef<WorldState | null>(null);
  const ownWorldBackupRef = useRef<WorldState | null>(null);
  const rendererRef = useRef<SceneRenderer | null>(null);
  const cityWorldRef = useRef<CityWorldState | null>(null);
  const cityRendererRef = useRef<CityRenderer | null>(null);
  const cameraRef = useRef<CameraState>(createCamera());

  const bridge = getNativeBridge();
  const [universe, setUniverse] = useState<UniverseMode>(getInitialUniverse);
  const [cityHudState, setCityHudState] = useState<CityWorldState | null>(null);
  const [selectedCityLandmark, setSelectedCityLandmark] = useState<CityLandmark | null>(null);
  const [mode, setMode] = useState<AppMode>(getInitialMode);
  const [suspended, setSuspended] = useState(false);
  const [activeTool, setActiveTool] = useState<ToolType>('inspect');
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [muted, setMuted] = useState(true);
  const [soundLevels, setSoundLevels] = useState<SoundscapeLevels>(() => soundEngine.getLevels());
  const [wallpaperCruise, setWallpaperCruise] = useState(getInitialCruiseOverride);
  const [cinemaTour, setCinemaTour] = useState(false);
  const [showChronicle, setShowChronicle] = useState(false);
  const [showTimelapse, setShowTimelapse] = useState(false);
  const [showAlmanac, setShowAlmanac] = useState(false);
  const [showNewspaper, setShowNewspaper] = useState(false);
  const [showPostOffice, setShowPostOffice] = useState(false);
  const [showWorldMap, setShowWorldMap] = useState(false);
  const [showSoundMixer, setShowSoundMixer] = useState(false);
  const [realmTribes, setRealmTribes] = useState<RealmTribeSummary[]>([]);
  const [transitionBanner, setTransitionBanner] = useState<{ title: string; sub: string } | null>(null);
  const [timelapseFrames, setTimelapseFrames] = useState<TimelapseFrame[]>(() => preview ? [] : loadTimelapseFrames());
  const [followingVillagerId, setFollowingVillagerId] = useState<string | null>(null);
  const [followingPetId, setFollowingPetId] = useState<string | null>(null);
  const [guestTownName, setGuestTownName] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    clock: '09:00',
    dayCount: 1,
    era: 1,
    season: 'spring',
    biome: 'meadow',
    archStyle: 'mixed',
    timeMode: 'realtime',
    weather: 'clear',
    syncRealWeather: false,
    liveWeatherBadge: null,
    pomodoroActive: false,
    pomodoroText: '25:00',
    villagerCount: 5,
    petCount: 3,
    sickCount: 0,
    beastCount: 0,
    unlockedZoneCount: 5,
    activeTribeName: '青岚部落',
    activeTribeEmblem: '🌿',
    activeTribeEra: 1,
    activeCeremonyTitle: null,
    latestHeadline: null,
    activeEventTitle: null,
    unreadPostcards: 1,
    relicCount: 0,
    wood: 16,
    stone: 6,
    food: 24,
    herbs: 6,
    crystal: 0,
    festivalName: null,
  });

  const [selectedVillager, setSelectedVillager] = useState<Villager | null>(null);
  const [selectedPet, setSelectedPet] = useState<Pet | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [pendingDilemma, setPendingDilemma] = useState<PendingDilemma | null>(null);
  const [chronicle, setChronicle] = useState<ChronicleEntry[]>([]);
  const [offlineReport, setOfflineReport] = useState<OfflineReport | null>(null);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const universeRef = useRef(universe);
  universeRef.current = universe;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const followRef = useRef(followingVillagerId);
  followRef.current = followingVillagerId;
  const followPetRef = useRef(followingPetId);
  followPetRef.current = followingPetId;
  const guestRef = useRef(guestTownName);
  guestRef.current = guestTownName;
  const cinemaRef = useRef(cinemaTour);
  cinemaRef.current = cinemaTour;

  const dragStateRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
  });

  const safePersist = useCallback((w: WorldState) => {
    if (guestRef.current) return; // Never overwrite user's own world during Guest Visit!
    if (realmRef.current) {
      persistRealm(realmRef.current, w);
      setRealmTribes(realmRef.current.tribes.map(({ worldJson: _omit, ...meta }) => meta));
    }
  }, []);

  const fitCameraToUnlocked = useCallback((instant = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const vw = canvas.clientWidth || window.innerWidth;
    const vh = canvas.clientHeight || window.innerHeight;
    if (universeRef.current === 'city' && cityWorldRef.current) {
      const fit = computeCityFitCamera(vw, vh, cityWorldRef.current.gridSize);
      const cam = cameraRef.current;
      cam.targetPanX = fit.panX;
      cam.targetPanY = fit.panY;
      cam.targetZoom = fit.zoom;
      if (instant) {
        cam.panX = fit.panX;
        cam.panY = fit.panY;
        cam.zoom = fit.zoom;
      }
      return;
    }
    const w = worldRef.current;
    if (!w) return;
    const fit = computeFitCameraForUnlocked(vw, vh, w);
    if (preview) {
      const sky = w.tribeId === 'tribe_xingqiong';
      const focus = gridToIsoLocal(sky ? 30 : 22, sky ? 11 : 18, 1, w.gridW, w.gridH);
      fit.panX = -focus.ix;
      fit.panY = -focus.iy + 31;
      fit.zoom = Math.min(2.8, Math.max(1.25, Math.min(canvas.clientWidth / (sky ? 770 : 655), canvas.clientHeight / 410)));
    }
    const cam = cameraRef.current;
    cam.targetPanX = fit.panX;
    cam.targetPanY = fit.panY;
    cam.targetZoom = fit.zoom;
    if (instant) {
      cam.panX = fit.panX;
      cam.panY = fit.panY;
      cam.zoom = fit.zoom;
    }
  }, []);

  const handleSwitchUniverse = useCallback(
    (next: UniverseMode) => {
      if (universeRef.current === next) return;
      universeRef.current = next;
      setUniverse(next);
      setCinemaTour(false);
      setSelectedCityLandmark(null);
      try {
        localStorage.setItem(UNIVERSE_STORAGE_KEY, next);
      } catch {
        // Ignore
      }
      if (next === 'city') {
        void loadCityAtlas();
        if (!cityWorldRef.current) {
          cityWorldRef.current = createCityWorld('beijing_tongzhou', 'realtime');
        }
        setCityHudState({ ...cityWorldRef.current });
        setTransitionBanner({
          title: '🏙️ 北京市 · 通州区城市副中心',
          sub: '独立写实移轴微缩沙盘 · 环球影城 / 湾里王府井奥莱 / 太医院东区',
        });
      } else {
        void loadIllustrations();
        const w = worldRef.current;
        setTransitionBanner({
          title: `${w?.tribeEmblem ?? '🌿'} ${w?.tribeName ?? '奇幻微境'}`,
          sub: '手绘童话微缩群岛 · 5 大独立部落自主演化',
        });
      }
      window.setTimeout(() => setTransitionBanner(null), 650);
      fitCameraToUnlocked(true);
      soundEngine.playPlop(next === 'city' ? 620 : 480);
    },
    [fitCameraToUnlocked],
  );

  const jumpCameraToGrid = useCallback((gx: number, gy: number, zoom?: number) => {
    const w = worldRef.current;
    if (!w) return;
    setFollowingVillagerId(null);
    const elev = tileAt(w, gx, gy)?.elevation ?? 1;
    const iso = gridToIsoLocal(gx, gy, elev, w.gridW, w.gridH);
    cameraRef.current.targetPanX = -iso.ix;
    cameraRef.current.targetPanY = -iso.iy + 18;
    if (zoom) cameraRef.current.targetZoom = zoom;
  }, []);

  const captureTimelapseSnapshot = useCallback((label: string) => {
    if (guestRef.current) return;
    const cvs = canvasRef.current;
    const w = worldRef.current;
    if (!cvs || !w) return;
    const frame = captureCanvasFrame(cvs, {
      day: w.dayCount,
      era: w.era,
      season: w.season,
      label,
    });
    if (!frame) return;
    setTimelapseFrames((prev) => {
      const next = [...prev, frame].slice(-36);
      if (!preview) saveTimelapseFrames(next);
      return next;
    });
  }, []);

  const syncHudFromWorld = useCallback((w: WorldState) => {
    setHud({
      clock: formatClock(w.timeOfDay),
      dayCount: w.dayCount,
      era: w.era,
      season: w.season,
      biome: w.biome,
      archStyle: w.archStyle,
      timeMode: w.timeMode,
      weather: w.weather,
      syncRealWeather: w.syncRealWeather,
      liveWeatherBadge: w.liveWeatherBadge,
      pomodoroActive: w.pomodoro.active,
      pomodoroText: formatCountdown(w.pomodoro.remainingSec),
      villagerCount: w.villagers.length,
      petCount: w.pets.length,
      sickCount: w.villagers.filter((v) => v.illness !== 'none').length,
      beastCount: w.beasts.filter((b) => b.state !== 'flee').length,
      unlockedZoneCount: w.unlockedZones.length,
      activeTribeName: w.tribeName || '青岚河谷部落',
      activeTribeEmblem: w.tribeEmblem || '🌿',
      activeTribeEra: w.era,
      activeCeremonyTitle: w.ceremonies[0]?.title ?? null,
      latestHeadline: w.communityNews[0]?.headline ?? null,
      activeEventTitle: w.activeEvent?.title ?? null,
      unreadPostcards: w.postcards.filter((p) => !p.read).length,
      relicCount: w.relics.length,
      wood: Math.floor(w.resources.wood),
      stone: Math.floor(w.resources.stone),
      food: Math.floor(w.resources.food),
      herbs: Math.floor(w.resources.herbs),
      crystal: Math.floor(w.resources.crystal),
      festivalName: w.festival?.name ?? null,
    });
    const selV = w.selectedVillagerId
      ? w.villagers.find((v) => v.id === w.selectedVillagerId) ?? null
      : null;
    const selP = w.selectedPetId
      ? w.pets.find((p) => p.id === w.selectedPetId) ?? null
      : null;
    const selB = w.selectedBuildingId
      ? w.buildings.find((b) => b.id === w.selectedBuildingId) ?? null
      : null;
    setSelectedVillager(selV ? { ...selV } : null);
    setSelectedPet(selP ? { ...selP } : null);
    setSelectedBuilding(selB ? { ...selB } : null);
    setPendingDilemma(w.pendingDilemma ? { ...w.pendingDilemma } : null);
    setChronicle([...w.chronicle]);
    setOfflineReport(w.offlineReport);
  }, []);

  const syncNativeSummary = useCallback((w: WorldState) => {
    const eraMeta = ERA_METADATA[w.era];
    const tribesList = realmRef.current?.tribes.map((t) => ({
      id: t.id,
      name: t.name,
      emblem: t.emblem,
      era: t.id === w.tribeId ? w.era : t.era,
    }));
    getNativeBridge().syncNativeStatus({
      summary: `${w.tribeEmblem} ${w.tribeName} · ${SEASON_LABEL[w.season]} · 时代 ${w.era} ${eraMeta.name} · ${w.villagers.length}人`,
      biome: w.biome,
      archStyle: w.archStyle,
      timeMode: w.timeMode,
      wallpaperCruise: w.wallpaperCruise,
      syncRealWeather: w.syncRealWeather,
      pomodoroLabel: w.pomodoro.active ? `🍅 专注中 ${formatCountdown(w.pomodoro.remainingSec)}` : '🍅 开启 25 分钟陪跑专注',
      activeTribeId: w.tribeId,
      tribes: tribesList,
    });
  }, []);

  const refreshLiveWeather = useCallback(async () => {
    const w = worldRef.current;
    if (!w || !w.syncRealWeather) return;
    const res = await fetchLocalLiveWeather();
    if (!res || !worldRef.current?.syncRealWeather) return;
    worldRef.current.weather = res.weather;
    worldRef.current.liveWeatherBadge = `${res.city}${res.tempC ? ` ${res.tempC}` : ''}`;
    addChronicle(
      worldRef.current,
      `同步了「${res.city}」的真实天气（${res.tempC || res.desc}），微境与你的现实世界同频！`,
      'wonder',
    );
    syncHudFromWorld(worldRef.current);
  }, [syncHudFromWorld]);

  const handleSetBiome = useCallback(
    (biome: BiomeType) => {
      const w = worldRef.current;
      if (!w) return;
      w.biome = biome;
      w.terrainVersion += 1;
      safePersist(w);
      syncHudFromWorld(w);
      syncNativeSummary(w);
    },
    [safePersist, syncHudFromWorld, syncNativeSummary],
  );

  const handleSetArchStyle = useCallback(
    (style: ArchStyle) => {
      const w = worldRef.current;
      if (!w) return;
      w.archStyle = style;
      w.terrainVersion += 1;
      safePersist(w);
      syncHudFromWorld(w);
      syncNativeSummary(w);
    },
    [safePersist, syncHudFromWorld, syncNativeSummary],
  );

  const handleCycleSeason = useCallback(() => {
    const w = worldRef.current;
    if (!w) return;
    w.season = SEASONS[(SEASONS.indexOf(w.season) + 1) % SEASONS.length];
    w.seasonDay = 1;
    w.terrainVersion += 1;
    safePersist(w);
    syncHudFromWorld(w);
    syncNativeSummary(w);
  }, [safePersist, syncHudFromWorld, syncNativeSummary]);

  const handleSetTimeMode = useCallback(
    (timeMode: TimeMode) => {
      const w = worldRef.current;
      if (!w) return;
      w.timeMode = timeMode;
      if (timeMode === 'realtime') w.timeOfDay = getRealtimeHours();
      safePersist(w);
      syncHudFromWorld(w);
      syncNativeSummary(w);
    },
    [safePersist, syncHudFromWorld, syncNativeSummary],
  );

  const handleSetMuted = useCallback((nextMuted: boolean) => {
    soundEngine.setMuted(nextMuted);
    setMuted(nextMuted);
    getNativeBridge().syncNativeStatus({ muted: nextMuted });
  }, []);

  const handleSetCruise = useCallback(
    (enabled: boolean) => {
      const w = worldRef.current;
      if (w) {
        w.wallpaperCruise = enabled;
        safePersist(w);
        syncNativeSummary(w);
      }
      setWallpaperCruise(enabled);
      if (!enabled) fitCameraToUnlocked(false);
    },
    [fitCameraToUnlocked, safePersist, syncNativeSummary],
  );

  const handleTogglePomodoro = useCallback(() => {
    const w = worldRef.current;
    if (!w) return;
    if (w.pomodoro.active) {
      w.pomodoro.active = false;
      w.pomodoro.remainingSec = w.pomodoro.durationSec;
      addChronicle(w, '暂停了本轮专注陪伴灯塔。', 'life');
    } else {
      w.pomodoro.active = true;
      w.pomodoro.remainingSec = w.pomodoro.durationSec;
      addChronicle(w, '🍅 金色专注灯塔亮起！全体居民进入 25 分钟高效建设，陪你一起沉浸工作！', 'milestone');
      soundEngine.playBuildDone();
    }
    syncHudFromWorld(w);
    syncNativeSummary(w);
  }, [syncHudFromWorld, syncNativeSummary]);

  const handleToggleRealWeather = useCallback(() => {
    const w = worldRef.current;
    if (!w) return;
    w.syncRealWeather = !w.syncRealWeather;
    if (!w.syncRealWeather) w.liveWeatherBadge = null;
    else void refreshLiveWeather();
    safePersist(w);
    syncHudFromWorld(w);
    syncNativeSummary(w);
  }, [refreshLiveWeather, safePersist, syncHudFromWorld, syncNativeSummary]);

  const handleSwitchTribe = useCallback(
    (targetTribeId: string) => {
      const realm = realmRef.current;
      const curWorld = worldRef.current;
      if (!realm || !curWorld) return;
      if (curWorld.tribeId === targetTribeId) {
        setShowWorldMap(false);
        return;
      }
      if (guestRef.current) {
        setGuestTownName(null);
        ownWorldBackupRef.current = null;
      }
      const res = switchActiveTribeInRealm(realm, curWorld, targetTribeId);
      if (!res) return;

      realmRef.current = res.realm;
      worldRef.current = res.world;
      setSelectedVillager(null);
      setSelectedPet(null);
      setSelectedBuilding(null);
      setFollowingVillagerId(null);
      setFollowingPetId(null);
      setShowWorldMap(false);

      setTransitionBanner({
        title: `${res.world.tribeEmblem} ${res.world.tribeName}`,
        sub: `${res.world.tribeMotto} · 时代 ${res.world.era} ${ERA_METADATA[res.world.era].name}`,
      });
      window.setTimeout(() => setTransitionBanner(null), 650);

      persistRealm(res.realm, res.world);
      setRealmTribes(res.realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
      fitCameraToUnlocked(true);
      syncHudFromWorld(res.world);
      syncNativeSummary(res.world);
      soundEngine.playPlop(520);
    },
    [fitCameraToUnlocked, syncHudFromWorld, syncNativeSummary],
  );

  const handleDiscoverTribe = useCallback(() => {
    const realm = realmRef.current;
    const curWorld = worldRef.current;
    if (!realm || !curWorld) return;
    const slot = discoverNewTribeInRealm(realm, curWorld.timeMode);
    if (!slot) return;
    persistRealm(realm, curWorld);
    setRealmTribes(realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
    handleSwitchTribe(slot.id);
  }, [handleSwitchTribe]);

  const handleResetWorldNow = useCallback(() => {
    setGuestTownName(null);
    ownWorldBackupRef.current = null;
    if (!preview) clearPersistedRealm();
    if (!preview) clearTimelapseFrames();
    setTimelapseFrames([]);
    setFollowingVillagerId(null);
    setFollowingPetId(null);
    const prevTimeMode = worldRef.current?.timeMode ?? 'realtime';
    const { realm, activeWorld } = preview ? createShowcase(preview) : createFreshRealm(prevTimeMode);
    realmRef.current = realm;
    worldRef.current = activeWorld;
    persistRealm(realm, activeWorld);
    setRealmTribes(realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
    setConfirmReset(false);
    fitCameraToUnlocked(true);
    syncHudFromWorld(activeWorld);
    syncNativeSummary(activeWorld);
  }, [fitCameraToUnlocked, syncHudFromWorld, syncNativeSummary]);

  const handleResetButtonClick = useCallback(() => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 3500);
      return;
    }
    handleResetWorldNow();
  }, [confirmReset, handleResetWorldNow]);

  const handleEnterWallpaperMode = useCallback(() => {
    if (worldRef.current) {
      worldRef.current.selectedVillagerId = null;
      worldRef.current.selectedPetId = null;
      worldRef.current.selectedBuildingId = null;
      safePersist(worldRef.current);
    }
    setSelectedVillager(null);
    setSelectedPet(null);
    setSelectedBuilding(null);
    setFollowingVillagerId(null);
    setFollowingPetId(null);
    setShowTimelapse(false);
    setShowAlmanac(false);
    setShowNewspaper(false);
    setShowPostOffice(false);
    setShowWorldMap(false);
    setShowSoundMixer(false);
    setCinemaTour(false);
    setMode('wallpaper');
    fitCameraToUnlocked(false);
    getNativeBridge().notifyExitInteractive();
  }, [fitCameraToUnlocked, safePersist]);

  useEffect(() => {
    const loaded = preview ? createShowcase(preview) : loadPersistedRealm();
    let realm: RealmState;
    let world: WorldState;
    if (loaded) {
      realm = loaded.realm;
      world = loaded.activeWorld;
      simulateOfflineProgress(world, Date.now());
      persistRealm(realm, world);
    } else {
      const fresh = createFreshRealm('realtime');
      realm = fresh.realm;
      world = fresh.activeWorld;
      persistRealm(realm, world);
    }

    if (getInitialCruiseOverride()) {
      world.wallpaperCruise = true;
    }

    realmRef.current = realm;
    worldRef.current = world;
    setRealmTribes(realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
    const artReady = universeRef.current === 'fantasy' ? loadIllustrations() : Promise.resolve();
    rendererRef.current = new SceneRenderer();
    cityWorldRef.current = createCityWorld('beijing_tongzhou', world.timeMode);
    cityRendererRef.current = new CityRenderer();
    setCityHudState({ ...cityWorldRef.current });
    const cityArtReady = universeRef.current === 'city' ? loadCityAtlas() : Promise.resolve();
    if (universeRef.current === 'city') void loadIllustrations();
    setWallpaperCruise(world.wallpaperCruise);

    // Frame the current tribe's unlocked territory cleanly on the desktop wallpaper!
    fitCameraToUnlocked(true);
    syncHudFromWorld(world);
    syncNativeSummary(world);

    if (world.syncRealWeather) void refreshLiveWeather();

    let [occluded, lowPower, onBattery] = window.__TERRARIUM_RUNTIME__ ?? [false, false, false];
    let ready = false;
    let disposed = false;
    let suspendedAt: number | null = null;
    let focusAt = 0;
    let rafId = 0;
    let sleepTimerId = 0;
    let lastNow = performance.now();
    let deadline = 0;
    let lastMode = modeRef.current;
    let saveTimer = 0;

    const clearSchedule = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (sleepTimerId) {
        window.clearTimeout(sleepTimerId);
        sleepTimerId = 0;
      }
    };

    const scheduleNext = (delayMs: number) => {
      if (disposed || suspendedAt !== null) return;
      if (delayMs > 26) {
        sleepTimerId = window.setTimeout(() => {
          sleepTimerId = 0;
          if (!disposed && suspendedAt === null && !rafId) {
            rafId = requestAnimationFrame(frame);
          }
        }, Math.max(4, Math.floor(delayMs - 12)));
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };

    const updateVisibility = () => {
      if (disposed) return;
      const w = worldRef.current;
      if (!w) return;
      if (occluded || document.hidden) {
        if (suspendedAt !== null) return;
        suspendedAt = Date.now();
        focusAt = suspendedAt;
        setSuspended(true);
        clearSchedule();
        trimActorCache(1 * 1024 * 1024);
        safePersist(w);
        return;
      }
      if (suspendedAt !== null) {
        const now = Date.now();
        if (!pausedRef.current) {
          advancePomodoro(w, Math.max(0, now - focusAt) / 1000);
          if (now - suspendedAt >= 120_000) simulateOfflineProgress(w, now);
          if (w.timeMode === 'realtime') w.timeOfDay = getRealtimeHours();
          safePersist(w);
          syncNativeSummary(w);
        }
        suspendedAt = null;
        setSuspended(false);
        saveTimer = 0;
      }
      if (ready && !rafId && !sleepTimerId) {
        lastNow = performance.now();
        deadline = 0;
        rafId = requestAnimationFrame(frame);
      }
    };
    const setRuntimeState = (hidden: boolean, saver: boolean, battery: boolean) => {
      occluded = hidden;
      lowPower = saver;
      onBattery = battery;
      deadline = 0;
      updateVisibility();
    };
    window.__TERRARIUM__ = {
      setRuntimeState,
      setMode: (nextMode: AppMode) => {
        setMode(nextMode);
        if (nextMode === 'wallpaper') {
          if (worldRef.current) {
            worldRef.current.selectedVillagerId = null;
            worldRef.current.selectedPetId = null;
            worldRef.current.selectedBuildingId = null;
            safePersist(worldRef.current);
          }
          if (cityWorldRef.current) {
            cityWorldRef.current.selectedLandmarkId = null;
          }
          setSelectedVillager(null);
          setSelectedBuilding(null);
          setSelectedPet(null);
          setSelectedCityLandmark(null);
          setFollowingVillagerId(null);
          setFollowingPetId(null);
          setShowWorldMap(false);
          setShowPostOffice(false);
          setShowNewspaper(false);
          setShowTimelapse(false);
          setShowAlmanac(false);
          setShowSoundMixer(false);
          fitCameraToUnlocked(false);
        }
      },
      setUniverse: (u: UniverseMode) => handleSwitchUniverse(u),
      setBiome: (b) => handleSetBiome(b),
      setArchStyle: (st) => handleSetArchStyle(st),
      setTimeMode: (tm) => handleSetTimeMode(tm),
      setMuted: (m) => handleSetMuted(m),
      setWallpaperCruise: (en) => handleSetCruise(en),
      setPowerSave: (sleeping) => setRuntimeState(sleeping, lowPower, onBattery),
      togglePomodoro: () => {
        focusAt = Date.now();
        handleTogglePomodoro();
      },
      toggleRealWeather: () => handleToggleRealWeather(),
      triggerEvent: (ev) => {
        if (worldRef.current) {
          triggerQuickMiracle(worldRef.current, ev);
          safePersist(worldRef.current);
          syncHudFromWorld(worldRef.current);
          syncNativeSummary(worldRef.current);
        }
      },
      switchTribe: (tribeId: string) => {
        handleSwitchTribe(tribeId);
        if (suspendedAt !== null) suspendedAt = focusAt = Date.now();
      },
      resetWorld: () => handleResetWorldNow(),
      flushSave: () => {
        if (worldRef.current) safePersist(worldRef.current);
      },
    };

    let hudTimer = 0;
    let weatherPollTimer = 0;
    let lastZoneCount = world.unlockedZones.length;
    let lastEra = world.era;
    let lastCapturedDay = world.dayCount;
    let initialSnapTaken = false;

    const frame = (now: number) => {
      rafId = 0;
      const w = worldRef.current;
      if (!w) return;
      const curMode = modeRef.current;
      const profile = cadence(curMode, lowPower, onBattery, w.wallpaperCruise, w.villagers.length);
      if (lastMode !== curMode) {
        lastMode = curMode;
        setActorCacheBudget(curMode === 'wallpaper' ? 8 * 1024 * 1024 : 18 * 1024 * 1024);
        deadline = 0;
      } else if (now + 0.5 < deadline) {
        scheduleNext(deadline - now);
        return;
      }
      deadline = nextDeadline(deadline, now, profile.fps);
      const rawDt = Math.max(0, Math.min(0.4, (now - lastNow) / 1000));
      lastNow = now;

      const cvs = canvasRef.current;
      const renderer = rendererRef.current;
      if (!cvs || !renderer) {
        scheduleNext(deadline - performance.now());
        return;
      }

      const width = cvs.clientWidth, height = cvs.clientHeight;

      if (universeRef.current === 'city' && cityWorldRef.current && cityRendererRef.current) {
        const cw = cityWorldRef.current;
        if (cinemaRef.current && cw.landmarks.length > 0) {
          const idx = Math.floor(cw.elapsed / 10) % cw.landmarks.length;
          const lm = cw.landmarks[idx];
          const loc = cityGridToLocal(lm.gx, lm.gy, cw.gridSize);
          cameraRef.current.targetPanX = -loc.ix + Math.sin(cw.elapsed * 0.28) * 16;
          cameraRef.current.targetPanY = -loc.iy + 24 + Math.cos(cw.elapsed * 0.22) * 10;
          cameraRef.current.targetZoom = 1.42;
        }
        updateCamera(cameraRef.current, rawDt);
        if (!pausedRef.current) {
          const mult = curMode === 'wallpaper' ? 1 : speedRef.current;
          stepCityWorld(cw, rawDt, mult);
        }
        const ratio = backingRatio(profile, window.devicePixelRatio || 1, width, height);
        cityRendererRef.current.render(cvs, cw, cameraRef.current, curMode === 'interactive' && !cinemaRef.current, ratio);
        hudTimer += rawDt;
        if (hudTimer >= 0.45 && curMode === 'interactive') {
          hudTimer = 0;
          setCityHudState({ ...cw });
        }
        scheduleNext(deadline - performance.now());
        return;
      }

      if (w.unlockedZones.length !== lastZoneCount) {
        lastZoneCount = w.unlockedZones.length;
        if (modeRef.current === 'wallpaper' && !followRef.current) fitCameraToUnlocked(false);
        captureTimelapseSnapshot(`开拓至 ${w.unlockedZones.length} 座群岛`);
      }

      if (w.era !== lastEra) {
        lastEra = w.era;
        captureTimelapseSnapshot(`迈入${ERA_METADATA[w.era].name}`);
      }

      if (w.dayCount - lastCapturedDay >= 3) {
        lastCapturedDay = w.dayCount;
        captureTimelapseSnapshot(`${SEASON_LABEL[w.season]}留影`);
      }

      if (followPetRef.current) {
        const targetP = w.pets.find((p) => p.id === followPetRef.current);
        if (targetP) {
          const elev = tileAt(w, targetP.gx, targetP.gy)?.elevation ?? 1;
          const iso = gridToIsoLocal(targetP.gx, targetP.gy, elev, w.gridW, w.gridH);
          cameraRef.current.targetPanX = -iso.ix;
          cameraRef.current.targetPanY = -iso.iy + 20;
          cameraRef.current.targetZoom = 1.92;
        } else {
          setFollowingPetId(null);
        }
      } else if (followRef.current) {
        const targetV = w.villagers.find((v) => v.id === followRef.current);
        if (targetV) {
          const elev = tileAt(w, targetV.gx, targetV.gy)?.elevation ?? 1;
          const iso = gridToIsoLocal(targetV.gx, targetV.gy, elev, w.gridW, w.gridH);
          cameraRef.current.targetPanX = -iso.ix;
          cameraRef.current.targetPanY = -iso.iy + 20;
          cameraRef.current.targetZoom = 1.78;
        } else {
          setFollowingVillagerId(null);
        }
      } else if ((modeRef.current === 'wallpaper' && w.wallpaperCruise) || cinemaRef.current) {
        // Prioritize scenic landmarks (windmill, market, fountain, dock, clocktower, sky_wonder) during cinema tour
        const scenic = w.buildings.filter(
          (b) =>
            b.progress >= 1 &&
            (b.kind === 'windmill' ||
              b.kind === 'market' ||
              b.kind === 'fountain' ||
              b.kind === 'dock' ||
              b.kind === 'clocktower' ||
              b.kind === 'sky_wonder' ||
              b.kind === 'library'),
        );
        const pool = scenic.length > 0 ? scenic : w.buildings;
        if (pool.length > 0) {
          const dwell = cinemaRef.current ? 14 : 18;
          const focusIdx = Math.floor(w.elapsed / dwell) % pool.length;
          const targetB = pool[focusIdx];
          const elev = tileAt(w, targetB.gx, targetB.gy)?.elevation ?? 1;
          const iso = gridToIsoLocal(targetB.gx, targetB.gy, elev, w.gridW, w.gridH);
          const driftX = Math.sin(w.elapsed * 0.25) * 18;
          const driftY = Math.cos(w.elapsed * 0.2) * 10;
          cameraRef.current.targetPanX = -iso.ix + driftX;
          cameraRef.current.targetPanY = -iso.iy + 22 + driftY;
          cameraRef.current.targetZoom = cinemaRef.current ? 1.62 : 1.48;
        }
      }

      updateCamera(cameraRef.current, rawDt);

      if (!pausedRef.current) {
        const mult = modeRef.current === 'wallpaper' ? 1 : speedRef.current;
        // stepWorld caps dt at 80ms. Preserve simulation speed at 6 and 12 fps.
        const steps = Math.ceil(rawDt / 0.08);
        for (let i = 0; i < steps; i++) stepWorld(w, rawDt / steps, mult, width, height);
      }

      const ratio = backingRatio(profile, window.devicePixelRatio || 1, width, height);
      renderer.render(cvs, w, cameraRef.current, modeRef.current === 'interactive' && !cinemaRef.current, ratio);
      if (!initialSnapTaken) {
        initialSnapTaken = true;
        if (!preview && loadTimelapseFrames().length === 0) captureTimelapseSnapshot('初见微境');
      }

      hudTimer += rawDt;
      if (hudTimer >= 0.45 && modeRef.current === 'interactive') {
        hudTimer = 0;
        syncHudFromWorld(w);
      }

      saveTimer += rawDt;
      if (saveTimer >= (modeRef.current === 'wallpaper' ? 30 : 10)) {
        saveTimer = 0;
        safePersist(w);
        syncNativeSummary(w);
      }

      weatherPollTimer += rawDt;
      if (weatherPollTimer >= 1800 && w.syncRealWeather) {
        weatherPollTimer = 0;
        void refreshLiveWeather();
      }
      scheduleNext(deadline - performance.now());
    };

    setActorCacheBudget(modeRef.current === 'wallpaper' ? 8 * 1024 * 1024 : 18 * 1024 * 1024);
    document.addEventListener('visibilitychange', updateVisibility);
    void Promise.all([artReady, cityArtReady]).then(() => {
      ready = true;
      updateVisibility();
    });

    const onResize = () => {
      if (modeRef.current === 'wallpaper' && !followRef.current) fitCameraToUnlocked(false);
    };
    const onBeforeUnload = () => {
      if (worldRef.current) safePersist(worldRef.current);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', updateVisibility);
      clearSchedule();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('beforeunload', onBeforeUnload);
      delete window.__TERRARIUM__;
    };
  }, [
    captureTimelapseSnapshot,
    fitCameraToUnlocked,
    handleResetWorldNow,
    handleSetArchStyle,
    handleSetBiome,
    handleSetCruise,
    handleSetMuted,
    handleSetTimeMode,
    handleTogglePomodoro,
    handleToggleRealWeather,
    refreshLiveWeather,
    safePersist,
    syncHudFromWorld,
    syncNativeSummary,
  ]);

  useEffect(() => {
    const keyMap: Record<string, ToolType> = {
      '1': 'inspect',
      '2': 'bless_growth',
      '3': 'heal_bless',
      '4': 'pave_road',
      '5': 'garden_park',
      '6': 'rain',
      '7': 'firework',
      '8': 'invite',
      '9': 'meteor',
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape') {
        if (cinemaRef.current) {
          setCinemaTour(false);
          fitCameraToUnlocked(false);
          return;
        }
        if (showTimelapse || showAlmanac || showNewspaper || showSoundMixer) {
          setShowTimelapse(false);
          setShowAlmanac(false);
          setShowNewspaper(false);
          setShowSoundMixer(false);
          return;
        }
        if (modeRef.current === 'interactive') handleEnterWallpaperMode();
        else if (!bridge.isNativeShell) setMode('interactive');
        return;
      }
      if (modeRef.current !== 'interactive') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (keyMap[e.key]) {
        setActiveTool(keyMap[e.key]);
      } else if (e.key.toLowerCase() === 'c') {
        setCinemaTour((v) => !v);
      } else if (e.key.toLowerCase() === 'h') {
        handleEnterWallpaperMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bridge.isNativeShell, handleEnterWallpaperMode, showAlmanac, showNewspaper, showSoundMixer, showTimelapse]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (mode !== 'interactive') return;
    if (followRef.current) setFollowingVillagerId(null);
    if (followPetRef.current) setFollowingPetId(null);
    const cam = cameraRef.current;
    const factor = e.deltaY > 0 ? 0.9 : 1.11;
    cam.targetZoom = Math.max(0.45, Math.min(2.8, cam.targetZoom * factor));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'interactive') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const cam = cameraRef.current;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: cam.targetPanX,
      origPanY: cam.targetPanY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'interactive' || !dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.hypot(dx, dy) > 5) {
      dragStateRef.current.moved = true;
      if (followRef.current) setFollowingVillagerId(null);
      if (followPetRef.current) setFollowingPetId(null);
    }
    if (dragStateRef.current.moved) {
      const cam = cameraRef.current;
      cam.targetPanX = Math.max(-720, Math.min(720, dragStateRef.current.origPanX + dx / cam.zoom));
      cam.targetPanY = Math.max(-460, Math.min(460, dragStateRef.current.origPanY + dy / cam.zoom));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'interactive') return;
    const wasDrag = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    if (wasDrag) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    if (universeRef.current === 'city' && cityWorldRef.current && cityRendererRef.current) {
      const picked = cityRendererRef.current.pickLandmark(clickX, clickY);
      cityWorldRef.current.selectedLandmarkId = picked?.id ?? null;
      setSelectedCityLandmark(picked ? { ...picked } : null);
      setCityHudState({ ...cityWorldRef.current });
      if (picked) soundEngine.playPlop(560);
      return;
    }

    const w = worldRef.current;
    if (!w) return;
    const subject = activeToolRef.current === 'inspect'
      ? pickSubject(w, cameraRef.current, rect.width, rect.height, clickX, clickY)
      : undefined;
    const hit = subject ?? screenToGrid(
      clickX,
      clickY,
      cameraRef.current,
      rect.width,
      rect.height,
      w,
    );
    if (!hit) return;

    applyWorldTool(w, activeToolRef.current, hit.gx, hit.gy, subject?.id);
    syncHudFromWorld(w);
    if (activeToolRef.current !== 'inspect') {
      safePersist(w);
      syncNativeSummary(w);
    }
  };

  const handleExportBottle = () => {
    const w = worldRef.current;
    if (!w) return;
    const blob = createBottleBlob(w, `时代${w.era}微境群岛`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tiny-terrarium-day-${w.dayCount}.terrarium`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleImportBottle = (text: string, asGuest: boolean) => {
    const parsed = parseBottleText(text);
    if (!parsed) return;
    if (asGuest) {
      if (!ownWorldBackupRef.current && worldRef.current) {
        safePersist(worldRef.current);
        ownWorldBackupRef.current = worldRef.current;
      }
      setGuestTownName(parsed.townName);
    } else {
      ownWorldBackupRef.current = null;
      setGuestTownName(null);
      if (worldRef.current) {
        parsed.world.tribeId = worldRef.current.tribeId;
        parsed.world.tribeName = worldRef.current.tribeName;
        parsed.world.tribeEmblem = worldRef.current.tribeEmblem;
        parsed.world.tribeColor = worldRef.current.tribeColor;
        parsed.world.tribeMotto = worldRef.current.tribeMotto;
      }
      safePersist(parsed.world);
    }
    worldRef.current = parsed.world;
    fitCameraToUnlocked(false);
    syncHudFromWorld(parsed.world);
    setShowAlmanac(false);
  };

  const handleExitGuestMode = () => {
    if (!ownWorldBackupRef.current) return;
    worldRef.current = ownWorldBackupRef.current;
    ownWorldBackupRef.current = null;
    setGuestTownName(null);
    fitCameraToUnlocked(false);
    syncHudFromWorld(worldRef.current);
  };

  return (
    <div className="terrarium-root">
      <canvas
        ref={canvasRef}
        className={`terrarium-canvas ${mode === 'wallpaper' ? 'cursor-wallpaper' : activeTool === 'inspect' ? 'cursor-observe' : 'cursor-action'}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {mode === 'interactive' && !cinemaTour && universe === 'city' && cityHudState && (
        <div className="hud-layer">
          <CityHud
            city={cityHudState}
            paused={paused}
            speed={speed}
            cinemaTour={cinemaTour}
            isNativeShell={bridge.isNativeShell}
            selectedLandmark={selectedCityLandmark}
            onSwitchUniverse={handleSwitchUniverse}
            onCycleSeason={() => {
              const cw = cityWorldRef.current;
              if (!cw) return;
              const next = SEASONS[(SEASONS.indexOf(cw.season) + 1) % SEASONS.length];
              setCitySeason(cw, next);
              setCityHudState({ ...cw });
            }}
            onToggleWeather={() => {
              const cw = cityWorldRef.current;
              if (!cw) return;
              const next = cw.weather === 'clear' ? 'rain' : cw.weather === 'rain' ? 'blizzard' : 'clear';
              setCityWeather(cw, next);
              setCityHudState({ ...cw });
            }}
            onToggleTimeMode={() => {
              const cw = cityWorldRef.current;
              if (!cw) return;
              cw.timeMode = cw.timeMode === 'realtime' ? 'cycle' : 'realtime';
              if (cw.timeMode === 'realtime') cw.timeOfDay = getRealtimeHours();
              setCityHudState({ ...cw });
            }}
            onTogglePause={() => setPaused((p) => !p)}
            onCycleSpeed={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
            onToggleCinemaTour={() => setCinemaTour((v) => !v)}
            onResetCamera={() => fitCameraToUnlocked(false)}
            onFocusLandmark={(lm) => {
              const cw = cityWorldRef.current;
              if (!cw) return;
              cw.selectedLandmarkId = lm.id;
              setSelectedCityLandmark({ ...lm });
              setCityHudState({ ...cw });
              const loc = cityGridToLocal(lm.gx, lm.gy, cw.gridSize);
              cameraRef.current.targetPanX = -loc.ix;
              cameraRef.current.targetPanY = -loc.iy + 24;
              cameraRef.current.targetZoom = 1.48;
              soundEngine.playPlop(580);
            }}
            onCloseLandmark={() => {
              if (cityWorldRef.current) cityWorldRef.current.selectedLandmarkId = null;
              setSelectedCityLandmark(null);
            }}
            onEnterWallpaperMode={handleEnterWallpaperMode}
          />
        </div>
      )}

      {mode === 'interactive' && !cinemaTour && universe === 'fantasy' && <div className="hud-layer">
        {preview && !guestTownName && <div className="guest-banner">场景预览 · 进度不会写入存档</div>}
        {guestTownName && (
          <div className="guest-banner">
            <span>⛵ 游客参观模式：正在游览「{guestTownName}」（不会覆盖你的存档）</span>
            <button type="button" className="icon-btn primary" onClick={handleExitGuestMode}>
              返回我的小镇
            </button>
          </div>
        )}

        <Toolbar
          hud={hud}
          activeTool={activeTool}
          paused={paused}
          speed={speed}
          muted={muted}
          wallpaperCruise={wallpaperCruise}
          cinemaTour={cinemaTour}
          showChronicle={showChronicle}
          showSoundMixer={showSoundMixer}
          timelapseCount={timelapseFrames.length}
          isNativeShell={bridge.isNativeShell}
          confirmReset={confirmReset}
          onSelectTool={setActiveTool}
          onSelectBiome={handleSetBiome}
          onCycleArchStyle={() => {
            const idx = ARCH_STYLES.indexOf(hud.archStyle);
            handleSetArchStyle(ARCH_STYLES[(idx + 1) % ARCH_STYLES.length]);
          }}
          onCycleSeason={handleCycleSeason}
          onToggleTimeMode={() =>
            handleSetTimeMode(hud.timeMode === 'realtime' ? 'cycle' : 'realtime')
          }
          onToggleRealWeather={handleToggleRealWeather}
          onTogglePomodoro={handleTogglePomodoro}
          onOpenTimelapse={() => setShowTimelapse(true)}
          onOpenAlmanac={() => setShowAlmanac(true)}
          onOpenNewspaper={() => setShowNewspaper(true)}
          onOpenPostOffice={() => {
            if (worldRef.current) {
              markAllPostcardsRead(worldRef.current);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }
            setShowPostOffice(true);
          }}
          onOpenWorldMap={() => {
            if (worldRef.current) safePersist(worldRef.current);
            setShowWorldMap(true);
          }}
          onJumpToActiveEvent={() => {
            const ev = worldRef.current?.activeEvent;
            if (ev) jumpCameraToGrid(ev.gx, ev.gy, 1.35);
          }}
          onJumpToCeremony={() => {
            const cer = worldRef.current?.ceremonies[0];
            if (cer) jumpCameraToGrid(cer.gx, cer.gy, 1.45);
          }}
          onToggleSoundMixer={() => setShowSoundMixer((v) => !v)}
          onTogglePause={() => setPaused((p) => !p)}
          onCycleSpeed={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
          onToggleCruise={() => handleSetCruise(!wallpaperCruise)}
          onToggleCinemaTour={() => setCinemaTour((v) => !v)}
          onToggleChronicle={() => setShowChronicle((v) => !v)}
          onResetCamera={() => {
            setFollowingVillagerId(null);
            fitCameraToUnlocked(false);
          }}
          onResetWorld={handleResetButtonClick}
          onSwitchUniverse={handleSwitchUniverse}
          onEnterWallpaperMode={handleEnterWallpaperMode}
        />

        {showSoundMixer && (
          <SoundMixerModal
            muted={muted}
            levels={soundLevels}
            onChangeLevel={(key, value) => {
              const next = soundEngine.setLevels({ [key]: value });
              setSoundLevels(next);
              setMuted(soundEngine.isMuted());
            }}
            onApplyPreset={(preset) => {
              const next = soundEngine.applyPreset(preset);
              setSoundLevels(next);
              const isM = soundEngine.isMuted();
              setMuted(isM);
              getNativeBridge().syncNativeStatus({ muted: isM });
            }}
            onClose={() => setShowSoundMixer(false)}
          />
        )}

        {!suspended && <Minimap
          world={worldRef.current}
          camera={cameraRef.current}
          realmTribes={realmTribes}
          activeTribeId={worldRef.current?.tribeId ?? 'tribe_qinglan'}
          followingVillagerId={followingVillagerId}
          onJumpToGrid={(gx, gy, z) => jumpCameraToGrid(gx, gy, z)}
          onSwitchTribe={handleSwitchTribe}
          onOpenWorldMap={() => {
            if (worldRef.current) safePersist(worldRef.current);
            setShowWorldMap(true);
          }}
        />}

        <Inspector
          selectedVillager={selectedVillager}
          selectedPet={selectedPet}
          followingVillagerId={followingVillagerId}
          followingPetId={followingPetId}
          selectedBuilding={selectedBuilding}
          pendingDilemma={pendingDilemma}
          chronicle={chronicle}
          showChronicle={showChronicle}
          offlineReport={offlineReport}
          onToggleFollowVillager={(id) => {
            setFollowingPetId(null);
            setFollowingVillagerId((prev) => (prev === id ? null : id));
          }}
          onToggleFollowPet={(id) => {
            setFollowingVillagerId(null);
            setFollowingPetId((prev) => (prev === id ? null : id));
          }}
          onPetAnimal={(id) => {
            if (!worldRef.current) return;
            const pet = worldRef.current.pets.find((p) => p.id === id);
            if (!pet) return;
            petAnimalByUser(worldRef.current, pet);
            safePersist(worldRef.current);
            syncHudFromWorld(worldRef.current);
          }}
          onResolveDilemma={(optId) => {
            if (!worldRef.current) return;
            resolveDilemma(worldRef.current, optId, false);
            safePersist(worldRef.current);
            syncHudFromWorld(worldRef.current);
            syncNativeSummary(worldRef.current);
          }}
          onCloseVillager={() => {
            if (worldRef.current) worldRef.current.selectedVillagerId = null;
            setFollowingVillagerId(null);
            setSelectedVillager(null);
          }}
          onClosePet={() => {
            if (worldRef.current) worldRef.current.selectedPetId = null;
            setFollowingPetId(null);
            setSelectedPet(null);
          }}
          onCloseBuilding={() => {
            if (worldRef.current) worldRef.current.selectedBuildingId = null;
            setSelectedBuilding(null);
          }}
          onCloseChronicle={() => setShowChronicle(false)}
          onDismissOfflineReport={() => {
            if (worldRef.current) worldRef.current.offlineReport = null;
            setOfflineReport(null);
          }}
        />

        {showNewspaper && worldRef.current && (
          <NewspaperModal
            world={worldRef.current}
            onLikeNews={(newsId) => {
              if (!worldRef.current) return;
              likeCommunityNews(worldRef.current, newsId);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onGenerateFreshGossip={() => {
              if (!worldRef.current) return;
              generateCommunityGossip(worldRef.current);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onRunAwards={() => {
              if (!worldRef.current) return;
              runNeighborhoodAwards(worldRef.current);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onSpawnStrayPet={() => {
              if (!worldRef.current) return;
              spawnStrayPet(worldRef.current);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onStartCommunityEvent={() => {
              if (!worldRef.current) return;
              const ev = startCommunityEvent(worldRef.current);
              if (ev) {
                jumpCameraToGrid(ev.gx, ev.gy, 1.35);
                setShowNewspaper(false);
              }
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onTriggerWedding={() => {
              if (!worldRef.current) return;
              const cer = triggerDemoCeremony(worldRef.current, 'wedding');
              if (cer) {
                jumpCameraToGrid(cer.gx, cer.gy, 1.45);
                setShowNewspaper(false);
              }
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onClose={() => setShowNewspaper(false)}
          />
        )}

        {showPostOffice && worldRef.current && (
          <PostOfficeModal
            world={worldRef.current}
            onReplyPostcard={(postcardId, gift) => {
              if (!worldRef.current) return;
              replyToPostcard(worldRef.current, postcardId, gift);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onRequestPostcard={() => {
              if (!worldRef.current) return;
              sendPostcardFromWorld(worldRef.current);
              markAllPostcardsRead(worldRef.current);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onClose={() => setShowPostOffice(false)}
          />
        )}

        {showTimelapse && (
          <TimelapseModal
            frames={timelapseFrames}
            onCaptureNow={() => captureTimelapseSnapshot('手动留影')}
            onClearAll={() => {
              if (!preview) clearTimelapseFrames();
              setTimelapseFrames([]);
            }}
            onClose={() => setShowTimelapse(false)}
          />
        )}

        {showWorldMap && (
          <WorldMapModal
            tribes={realmTribes}
            activeTribeId={worldRef.current?.tribeId ?? 'tribe_qinglan'}
            onSwitchTribe={handleSwitchTribe}
            onDiscoverTribe={handleDiscoverTribe}
            onClose={() => setShowWorldMap(false)}
          />
        )}

        {showAlmanac && worldRef.current && (
          <AlmanacModal
            world={worldRef.current}
            isGuestMode={Boolean(guestTownName)}
            guestTownName={guestTownName}
            onFocusVillager={(id) => {
              if (!worldRef.current) return;
              worldRef.current.selectedVillagerId = id;
              setFollowingVillagerId(id);
              syncHudFromWorld(worldRef.current);
            }}
            onRenameVillager={(id, newName, title) => {
              if (!worldRef.current) return;
              renameVillagerAndLinks(worldRef.current, id, newName, title);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onExportBottle={handleExportBottle}
            onImportBottle={handleImportBottle}
            onExitGuestMode={handleExitGuestMode}
            onClose={() => setShowAlmanac(false)}
          />
        )}
      </div>}

      {transitionBanner && (
        <div className="realm-transition-veil">
          <div className="realm-veil-title">{transitionBanner.title}</div>
          <div className="realm-veil-sub">{transitionBanner.sub}</div>
        </div>
      )}

      {mode === 'interactive' && cinemaTour && (
        <div className="cinema-tour-exit">
          <button
            type="button"
            className="glass-pill icon-btn"
            onClick={() => {
              setCinemaTour(false);
              fitCameraToUnlocked(false);
            }}
          >
            🎬 退出纯享巡游 (Esc)
          </button>
          <button
            type="button"
            className="glass-pill icon-btn primary"
            onClick={handleEnterWallpaperMode}
          >
            <Monitor size={13} />
            {bridge.isNativeShell ? '回壁纸' : '壁纸模式'}
          </button>
        </div>
      )}

      {mode === 'wallpaper' && !bridge.isNativeShell && (
        <div className="wallpaper-exit-zone">
          <button
            type="button"
            className="glass-pill icon-btn primary"
            onClick={() => setMode('interactive')}
          >
            <Monitor size={13} />
            进入互动模式 (Esc)
          </button>
        </div>
      )}
    </div>
  );
}
