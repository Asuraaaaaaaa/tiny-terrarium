import { exchangeGoods } from './world/exchange';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor } from 'lucide-react';
import { AlmanacModal } from './components/AlmanacModal';
import { Inspector } from './components/Inspector';
import { Minimap } from './components/Minimap';
import { NewspaperModal } from './components/NewspaperModal';
import { PostOfficeModal } from './components/PostOfficeModal';
import { SoundMixerModal } from './components/SoundMixerModal';
import { TimelapseModal } from './components/TimelapseModal';
import { Toolbar, type HudSnapshot } from './components/Toolbar';
import { WorldMapModal } from './components/WorldMapModal';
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
import { SceneRenderer, type HoverCursorState } from './render/sceneRenderer';
import { ScenicTour } from './render/scenicTour';
import { backingRatio, cadence, nextDeadline, playbackFps } from './engine/cadence';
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
  hydrateRealmFromJson,
  serializeRealm,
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
import { buildingDisplayName, pruneRedundantRoads, roleLabel } from './world/civilization';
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
      setBiome: (biome: BiomeType) => void;
      setArchStyle: (style: ArchStyle) => void;
      setTimeMode: (timeMode: TimeMode, fixedHour?: number) => void;
      setMuted: (muted: boolean) => void;
      setWallpaperCruise: (enabled: boolean) => void;
      setPowerSave: (sleeping: boolean) => void;
      togglePomodoro: () => void;
      toggleRealWeather: () => void;
      triggerEvent: (event: 'fireworks' | 'rain' | 'bless' | 'meteor' | 'heal') => void;
      switchTribe: (tribeId: string) => void;
      resetWorld: () => void;
      flushSave: () => void;
      snapshotForQuit: () => string | null;
    };
  }
}

const preview = new URLSearchParams(window.location.search).get('scene');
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

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const realmRef = useRef<RealmState | null>(null);
  const worldRef = useRef<WorldState | null>(null);
  const ownWorldBackupRef = useRef<WorldState | null>(null);
  const rendererRef = useRef<SceneRenderer | null>(null);
  const cameraRef = useRef<CameraState>(createCamera());

  const bridge = getNativeBridge();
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
    timeOfDay: 9,
    dayCount: 1,
    era: 1,
    season: 'spring',
    biome: 'meadow',
    archStyle: 'mixed',
    timeMode: 'realtime',
    lifePace: 'steady',
    wallpaperQuality: 'balanced',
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
  const protectedSave = useRef(false);
  const [saveNotice, setSaveNotice] = useState('');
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
  const hoverRef = useRef<HoverCursorState | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());

  const paintRevision = useRef(0);
  const safePersist = useCallback((w: WorldState, checkpoint = false) => {
    const realm = realmRef.current;
    // Use synchronous identity, even during React batching and native callbacks.
    if (!realm || ownWorldBackupRef.current || worldRef.current !== w) return;
    const ok = writeRealm(realm, w, !!preview || protectedSave.current, checkpoint);
    if (!protectedSave.current) setSaveNotice(ok ? '' : '保存失败，请在年鉴中导出全部部落备份。');
    setRealmTribes(realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
  }, []);

  const fitCameraToUnlocked = useCallback((instant = false) => {
    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const fit = computeFitCameraForUnlocked(
      canvas.clientWidth || window.innerWidth,
      canvas.clientHeight || window.innerHeight,
      w,
    );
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
    if (ownWorldBackupRef.current || protectedSave.current) return;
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
    paintRevision.current++;
    setWallpaperCruise(w.wallpaperCruise);
    setHud({
      clock: formatClock(w.timeOfDay),
      timeOfDay: ((w.timeOfDay % 24) + 24) % 24,
      dayCount: w.dayCount,
      era: w.era,
      season: w.season,
      biome: w.biome,
      archStyle: w.archStyle,
      timeMode: w.timeMode,
      lifePace: w.lifePace,
      wallpaperQuality: w.wallpaperQuality,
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
    if (ownWorldBackupRef.current) return;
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
    if (!res || worldRef.current !== w || !w.syncRealWeather) return;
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
    (timeMode: TimeMode, fixedHour?: number) => {
      const w = worldRef.current;
      if (!w) return;
      w.timeMode = timeMode;
      if (timeMode === 'realtime') {
        w.timeOfDay = getRealtimeHours();
      } else if (typeof fixedHour === 'number' && Number.isFinite(fixedHour)) {
        w.timeOfDay = ((fixedHour % 24) + 24) % 24;
      }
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
      const curWorld = ownWorldBackupRef.current ?? worldRef.current;
      if (!realm || !curWorld) return;
      if (!ownWorldBackupRef.current && curWorld.tribeId === targetTribeId) {
        setShowWorldMap(false);
        return;
      }
      const res = switchActiveTribeInRealm(realm, curWorld, targetTribeId);
      if (!res) return;
      ownWorldBackupRef.current = null;
      setGuestTownName(null);
      setShowAlmanac(false);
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

      safePersist(res.world);
      fitCameraToUnlocked(true);
      syncHudFromWorld(res.world);
      syncNativeSummary(res.world);
      soundEngine.playPlop(520);
    },
    [fitCameraToUnlocked, safePersist, syncHudFromWorld, syncNativeSummary],
  );

  const handleDiscoverTribe = useCallback(() => {
    const realm = realmRef.current;
    const curWorld = worldRef.current;
    if (!realm || !curWorld || ownWorldBackupRef.current || protectedSave.current) return;
    const slot = discoverNewTribeInRealm(realm, curWorld.timeMode);
    if (!slot) return;
    handleSwitchTribe(slot.id);
  }, [handleSwitchTribe]);

  const handleResetWorldNow = useCallback(() => {
    if (ownWorldBackupRef.current || protectedSave.current) return;
    if (!preview) clearTimelapseFrames();
    setTimelapseFrames([]);
    setFollowingVillagerId(null);
    setFollowingPetId(null);
    const prevTimeMode = worldRef.current?.timeMode ?? 'realtime';
    const { realm, activeWorld } = preview ? createShowcase(preview) : createFreshRealm(prevTimeMode);
    realmRef.current = realm;
    worldRef.current = activeWorld;
    safePersist(activeWorld, true);
    setConfirmReset(false);
    fitCameraToUnlocked(true);
    syncHudFromWorld(activeWorld);
    syncNativeSummary(activeWorld);
  }, [fitCameraToUnlocked, safePersist, syncHudFromWorld, syncNativeSummary]);

  const handleResetButtonClick = useCallback(() => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 3500);
      return;
    }
    handleResetWorldNow();
  }, [confirmReset, handleResetWorldNow]);

  const toggleTour = useCallback(() => {
    if (cinemaRef.current) fitCameraToUnlocked(false);
    pressedKeysRef.current.clear();
    dragStateRef.current.active = false;
    hoverRef.current = null;
    setFollowingPetId(null);
    setFollowingVillagerId(null);
    setCinemaTour(!cinemaRef.current);
  }, [fitCameraToUnlocked]);

  const enterWallpaper = useCallback(() => {
    pressedKeysRef.current.clear();
    dragStateRef.current.active = false;
    hoverRef.current = null;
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
  }, [fitCameraToUnlocked, safePersist]);

  const handleEnterWallpaperMode = useCallback(() => {
    enterWallpaper();
    getNativeBridge().notifyExitInteractive();
  }, [enterWallpaper]);

  useEffect(() => {
    const existing = realmRef.current && worldRef.current;
    const loaded = existing ? { realm: realmRef.current!, activeWorld: existing }
      : preview ? createShowcase(preview) : loadPersistedRealm();
    if (loaded === 'unreadable') {
      protectedSave.current = true;
      setSaveNotice('原存档无法读取，已停止自动保存。请在年鉴中选择完整备份恢复。');
    }
    const { realm, activeWorld: world } = loaded && loaded !== 'unreadable' ? loaded : createFreshRealm('realtime');
    if (!existing && loaded && loaded !== 'unreadable') simulateOfflineProgress(world, Date.now());

    if (getInitialCruiseOverride()) {
      world.wallpaperCruise = true;
    }
    const hourParam = new URLSearchParams(window.location.search).get('hour');
    if (preview && hourParam !== null) {
      const h = parseFloat(hourParam);
      if (Number.isFinite(h)) {
        world.timeMode = 'fixed';
        world.timeOfDay = ((h % 24) + 24) % 24;
      }
    }

    realmRef.current = realm;
    worldRef.current = world;
    safePersist(world);
    const artReady = loadIllustrations();
    rendererRef.current = new SceneRenderer();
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
    let pausedFrame = '';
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
        rendererRef.current?.onSuspend();
        pausedFrame = '';
        soundEngine.suspend();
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
        soundEngine.resume();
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
        if (nextMode === 'wallpaper') enterWallpaper();
        else setMode(nextMode);
      },
      setBiome: (b) => handleSetBiome(b),
      setArchStyle: (st) => handleSetArchStyle(st),
      setTimeMode: (tm, fixedHour) => handleSetTimeMode(tm, fixedHour),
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
      snapshotForQuit: () => {
        if (preview || protectedSave.current || ownWorldBackupRef.current || !worldRef.current || !realmRef.current) return null;
        return serializeRealm(realmRef.current, worldRef.current);
      },
      flushSave: () => {
        if (worldRef.current) safePersist(worldRef.current);
      },
    };

    let hudTimer = 0;
    let weatherPollTimer = 0;
    let lastZoneCount = world.unlockedZones.length;
    let lastEra = world.era;
    let lastCapturedDay = world.dayCount;
    let lastWorld = world;
    let initialSnapTaken = false;
    const tour = new ScenicTour();
    let actorBudget = 0;


    const frame = (now: number) => {
      rafId = 0;
      const w = worldRef.current;
      if (!w) return;
      const curMode = modeRef.current;
      const profile = cadence(curMode, lowPower, onBattery, w.wallpaperCruise, w.villagers.length, w.wallpaperQuality);
      // Close-ups use 3x strips. An 8 MiB LRU evicts the entire cast every frame.
      const budget = curMode === 'interactive' || w.wallpaperCruise ? 24 : 12;
      if (budget !== actorBudget) {
        setActorCacheBudget(budget * 1024 * 1024);
        actorBudget = budget;
      }
      if (lastMode !== curMode) {
        lastMode = curMode;
        deadline = 0;
      } else if (now + 0.5 < deadline) {
        scheduleNext(deadline - now);
        return;
      }

      const rawDt = Math.max(0, Math.min(Math.max(.4, 1 / profile.idle + .1), (now - lastNow) / 1000));
      lastNow = now;

      const cvs = canvasRef.current;
      const renderer = rendererRef.current;
      if (!cvs || !renderer) {
        scheduleNext(deadline - performance.now());
        return;
      }

      const width = cvs.clientWidth, height = cvs.clientHeight;

      if (w !== lastWorld) {
        lastWorld = w;
        lastZoneCount = w.unlockedZones.length;
        lastEra = w.era;
        lastCapturedDay = w.dayCount;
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

      const cinema = curMode === 'interactive' && cinemaRef.current;
      const touring = cinema || (curMode === 'wallpaper' && w.wallpaperCruise);
      if (!touring) tour.reset();
      const travelling = touring && !pausedRef.current && tour.advance(w, cameraRef.current, rawDt, cinema);
      if (!touring && followPetRef.current) {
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
      } else if (!touring && followRef.current) {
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
      }

      if (!touring && modeRef.current === 'interactive' && pressedKeysRef.current.size > 0) {
        const keys = pressedKeysRef.current;
        let mx = 0;
        let my = 0;
        if (keys.has('w') || keys.has('arrowup')) my += 1;
        if (keys.has('s') || keys.has('arrowdown')) my -= 1;
        if (keys.has('a') || keys.has('arrowleft')) mx += 1;
        if (keys.has('d') || keys.has('arrowright')) mx -= 1;
        if (mx !== 0 || my !== 0) {
          if (followRef.current) setFollowingVillagerId(null);
          if (followPetRef.current) setFollowingPetId(null);
          const panSpd = (keys.has('shift') ? 460 : 280) / Math.max(0.5, cameraRef.current.zoom);
          cameraRef.current.targetPanX = Math.max(-720, Math.min(720, cameraRef.current.targetPanX + mx * panSpd * rawDt));
          cameraRef.current.targetPanY = Math.max(-460, Math.min(460, cameraRef.current.targetPanY + my * panSpd * rawDt));
        }
      }

      const cam = cameraRef.current;
      const adjusting = Math.abs(cam.targetZoom - cam.zoom) > 0.001 ||
        Math.abs(cam.targetPanX - cam.panX) + Math.abs(cam.targetPanY - cam.panY) > 0.2;
      const busy = w.shake > 0.08 || w.fireworks.length > 0 || w.meteors.length > 0;
      const pausedStill = pausedRef.current && !adjusting;
      const fps = pausedStill ? (curMode === 'interactive' ? 12 : 2) : playbackFps(profile, travelling || adjusting, busy);
      deadline = nextDeadline(deadline, now, fps);
      if (!touring) updateCamera(cam, rawDt);

      if (!pausedRef.current) {
        const mult = modeRef.current === 'wallpaper' ? 1 : speedRef.current;
        // Keep simulation and focus timers running at real speed down to 1 fps.
        const steps = Math.ceil(rawDt / 0.08);
        for (let i = 0; i < steps; i++) stepWorld(w, rawDt / steps, mult, width, height);
      }

      const ratio = backingRatio(profile, window.devicePixelRatio || 1, width, height);
      const showInteractiveUi = modeRef.current === 'interactive' && !cinemaRef.current;
      const hover = showInteractiveUi ? hoverRef.current : null;
      const stamp = pausedStill ? [paintRevision.current, width, height, ratio, showInteractiveUi, cam.panX, cam.panY,
        cam.zoom, hover?.gx, hover?.gy, hover?.tool, w.terrainVersion, w.selectedBuildingId, w.selectedVillagerId, w.selectedPetId].join('/') : '';
      if (!stamp || stamp !== pausedFrame) {
        renderer.render(cvs, w, cam, showInteractiveUi, ratio, hover, curMode === 'wallpaper' && profile.idle <= 3);
        pausedFrame = stamp;
      }
      if (!initialSnapTaken) {
        initialSnapTaken = true;
        if (!preview && loadTimelapseFrames().length === 0) captureTimelapseSnapshot('初见微境');
      }

      hudTimer += rawDt;
      if (hudTimer >= 0.45 && modeRef.current === 'interactive' && !pausedRef.current) {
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

    document.addEventListener('visibilitychange', updateVisibility);
    void artReady.then(() => {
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
    handleSwitchTribe,
    captureTimelapseSnapshot,
    fitCameraToUnlocked,
    handleResetWorldNow,
    enterWallpaper,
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
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const lower = e.key.toLowerCase();
      if (cinemaRef.current && lower !== 'h') {
        if (e.key === 'Escape' || lower === 'c') toggleTour();
        return;
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(lower)) {
        pressedKeysRef.current.add(lower);
      }
      if (e.key === 'Escape') {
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
      } else if (lower === 'c') {
        toggleTour();
      } else if (lower === 'h') {
        handleEnterWallpaperMode();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      pressedKeysRef.current.clear();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [bridge.isNativeShell, toggleTour, handleEnterWallpaperMode, showAlmanac, showNewspaper, showSoundMixer, showTimelapse]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive') return;
    if (followRef.current) setFollowingVillagerId(null);
    if (followPetRef.current) setFollowingPetId(null);
    const canvas = canvasRef.current;
    const cam = cameraRef.current;
    const oldZoom = cam.targetZoom;
    const factor = e.deltaY > 0 ? 0.9 : 1.11;
    const nextZoom = Math.max(0.45, Math.min(2.8, oldZoom * factor));
    if (canvas && nextZoom !== oldZoom) {
      // Anchor zoom directly under the user's cursor!
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width * 0.5;
      const my = e.clientY - rect.top - rect.height * 0.52;
      const isoX = mx / oldZoom - cam.targetPanX;
      const isoY = my / oldZoom - cam.targetPanY;
      cam.targetPanX = Math.max(-720, Math.min(720, mx / nextZoom - isoX));
      cam.targetPanY = Math.max(-460, Math.min(460, my / nextZoom - isoY));
    }
    cam.targetZoom = nextZoom;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive') return;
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
    if (cinemaRef.current || mode !== 'interactive') return;
    if (dragStateRef.current.active) {
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (Math.hypot(dx, dy) > 5) {
        dragStateRef.current.moved = true;
        hoverRef.current = null;
        if (followRef.current) setFollowingVillagerId(null);
        if (followPetRef.current) setFollowingPetId(null);
      }
      if (dragStateRef.current.moved) {
        const cam = cameraRef.current;
        cam.targetPanX = Math.max(-720, Math.min(720, dragStateRef.current.origPanX + dx / cam.zoom));
        cam.targetPanY = Math.max(-460, Math.min(460, dragStateRef.current.origPanY + dy / cam.zoom));
      }
      return;
    }

    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const tool = activeToolRef.current;

    if (tool === 'inspect') {
      const subject = pickSubject(w, cameraRef.current, rect.width, rect.height, mx, my);
      if (subject) {
        let label: string | undefined;
        const v = w.villagers.find((m) => m.id === subject.id);
        if (v) label = `${v.name} · ${roleLabel(v.role)}`;
        else {
          const p = w.pets.find((m) => m.id === subject.id);
          if (p) label = `${p.name} · ${p.species === 'cat' ? '小猫' : '小狗'}`;
          else {
            const b = w.buildings.find((m) => m.id === subject.id);
            if (b) label = buildingDisplayName(b);
          }
        }
        hoverRef.current = { gx: subject.gx, gy: subject.gy, tool, label };
      } else {
        hoverRef.current = null;
      }
      return;
    }

    const hit = screenToGrid(mx, my, cameraRef.current, rect.width, rect.height, w);
    if (!hit) {
      hoverRef.current = null;
      return;
    }
    const tile = tileAt(w, hit.gx, hit.gy);
    if (!tile?.unlocked) {
      hoverRef.current = null;
      return;
    }
    let label: string | undefined;
    if (tool === 'pave_road') {
      label = tile.terrain === 'water' ? '架起石拱桥' : tile.roadLevel === 2 ? '拆除石板路' : '铺设石板路';
    } else if (tool === 'garden_park' && tile.terrain !== 'water' && !tile.buildingId) {
      label = '划定私家花海';
    }
    hoverRef.current = { gx: hit.gx, gy: hit.gy, tool, label };
  };

  const handlePointerLeave = () => {
    hoverRef.current = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive' || activeToolRef.current !== 'inspect') return;
    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const rect = canvas.getBoundingClientRect();
    const subject = pickSubject(
      w,
      cameraRef.current,
      rect.width,
      rect.height,
      e.clientX - rect.left,
      e.clientY - rect.top,
    );
    if (!subject) {
      setFollowingVillagerId(null);
      setFollowingPetId(null);
      fitCameraToUnlocked(false);
      return;
    }
    if (w.villagers.some((v) => v.id === subject.id)) {
      w.selectedVillagerId = subject.id;
      w.selectedPetId = null;
      w.selectedBuildingId = null;
      setFollowingPetId(null);
      setFollowingVillagerId(subject.id);
      syncHudFromWorld(w);
      return;
    }
    if (w.pets.some((p) => p.id === subject.id)) {
      w.selectedPetId = subject.id;
      w.selectedVillagerId = null;
      w.selectedBuildingId = null;
      setFollowingVillagerId(null);
      setFollowingPetId(subject.id);
      syncHudFromWorld(w);
      return;
    }
    jumpCameraToGrid(subject.gx, subject.gy, 1.85);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive') return;
    const wasDrag = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    if (wasDrag) return;

    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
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

  const exportFile = async (blob: Blob, name: string) => {
    if (window.__DISK_STORE__ === 'primary') {
      window.webkit?.messageHandlers?.terrarium?.postMessage({ action: 'exportFile', payload: await blob.text(), name });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleExportBottle = () => {
    const w = worldRef.current;
    if (w) void exportFile(createBottleBlob(w, `时代${w.era}微境群岛`), `tiny-terrarium-day-${w.dayCount}.terrarium`);
  };

  const handleExportRealm = () => {
    const w = ownWorldBackupRef.current ?? worldRef.current;
    if (!w || !realmRef.current || protectedSave.current) return;
    const blob = new Blob([serializeRealm(realmRef.current, w)], { type: 'application/json' });
    void exportFile(blob, `tiny-terrarium-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const showImportedWorld = (w: WorldState) => {
    worldRef.current = w;
    setConfirmReset(false);
    setFollowingVillagerId(null);
    setFollowingPetId(null);
    setShowAlmanac(false);
    fitCameraToUnlocked(true);
    syncHudFromWorld(w);
    syncNativeSummary(w);
  };

  const handleImportBottle = (text: string, kind: 'guest' | 'replace' | 'realm', source: WorldState) => {
    if (worldRef.current !== source) return false;
    if (kind === 'realm') {
      if (ownWorldBackupRef.current) return false;
      const restored = hydrateRealmFromJson(text);
      if (!restored || JSON.parse(text).version !== 4) return false;
      realmRef.current = restored.realm;
      protectedSave.current = false;
      showImportedWorld(restored.activeWorld);
      safePersist(restored.activeWorld, true);
      return true;
    }
    const parsed = parseBottleText(text);
    if (!parsed) return false;
    if (kind === 'guest') {
      if (!ownWorldBackupRef.current) {
        safePersist(source);
        ownWorldBackupRef.current = source;
      }
      setGuestTownName(parsed.townName);
      showImportedWorld(parsed.world);
    } else {
      if (ownWorldBackupRef.current || protectedSave.current) return false;
      const { tribeId, tribeName, tribeEmblem, tribeColor, tribeMotto } = source;
      Object.assign(parsed.world, { tribeId, tribeName, tribeEmblem, tribeColor, tribeMotto });
      showImportedWorld(parsed.world);
      safePersist(parsed.world, true);
    }
    return true;
  };

  const handleExitGuestMode = () => {
    const own = ownWorldBackupRef.current;
    if (!own) return;
    ownWorldBackupRef.current = null;
    setGuestTownName(null);
    showImportedWorld(own);
  };

  return (
    <div className="terrarium-root">
      {saveNotice && <div role="alert" className="guest-banner save-notice">{saveNotice}</div>}
      <canvas
        ref={canvasRef}
        className={`terrarium-canvas ${mode === 'wallpaper' ? 'cursor-wallpaper' : activeTool === 'inspect' ? 'cursor-observe' : 'cursor-action'}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
      />

      {mode === 'interactive' && !cinemaTour && <div className="hud-layer">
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
          canReset={!guestTownName && !protectedSave.current}
          onSelectTool={setActiveTool}
          onSelectBiome={handleSetBiome}
          onCycleArchStyle={() => {
            const idx = ARCH_STYLES.indexOf(hud.archStyle);
            handleSetArchStyle(ARCH_STYLES[(idx + 1) % ARCH_STYLES.length]);
          }}
          onCycleSeason={handleCycleSeason}
          onSelectTimeMode={(tm) => handleSetTimeMode(tm)}
          onScrubTimeOfDay={(hour) => handleSetTimeMode('fixed', hour)}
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
          onSetPace={pace => {
            const w = worldRef.current;
            if (!w) return;
            w.lifePace = pace;
            safePersist(w);
            syncHudFromWorld(w);
          }}
          onSetQuality={quality => {
            const w = worldRef.current;
            if (!w) return;
            w.wallpaperQuality = quality;
            safePersist(w);
            syncHudFromWorld(w);
          }}
          onToggleCruise={() => handleSetCruise(!wallpaperCruise)}
          onToggleCinemaTour={toggleTour}
          onToggleChronicle={() => setShowChronicle((v) => !v)}
          onPruneRoads={() => {
            const w = worldRef.current;
            if (!w) return;
            const cleaned = pruneRedundantRoads(w);
            if (cleaned > 0) {
              addChronicle(w, `园丁整理了 ${cleaned} 处多余石板路，街角绽放出全新的花圃与绿地！`, 'wonder');
              soundEngine.playBuildDone();
              safePersist(w);
              syncHudFromWorld(w);
            } else {
              soundEngine.playPlop(520);
            }
          }}
          onCaptureWallpaperPng={() => {
            const cvs = canvasRef.current;
            const w = worldRef.current;
            const renderer = rendererRef.current;
            if (!cvs || !w || !renderer) return;
            // Render one crisp HUD-free, bubble-free frame at full 2x DPR and download PNG!
            renderer.render(cvs, w, cameraRef.current, false, Math.min(window.devicePixelRatio || 2, 2), null);
            const url = cvs.toDataURL('image/png');
            const a = document.createElement('a');
            a.href = url;
            a.download = `tiny-terrarium-${w.tribeId}-day${w.dayCount}.png`;
            a.click();
            soundEngine.playPlop(660);
          }}
          onResetCamera={() => {
            setFollowingVillagerId(null);
            setFollowingPetId(null);
            fitCameraToUnlocked(false);
          }}
          onResetWorld={handleResetButtonClick}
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
          activeTribeId={realmRef.current?.activeTribeId ?? 'tribe_qinglan'}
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
          buildingResidents={
            selectedBuilding && worldRef.current
              ? worldRef.current.villagers.filter((v) => v.homeId === selectedBuilding.id)
              : []
          }
          buildingPets={
            selectedBuilding && worldRef.current
              ? (() => {
                  const names = new Set(
                    worldRef.current!.villagers
                      .filter((v) => v.homeId === selectedBuilding.id)
                      .map((v) => v.name),
                  );
                  return worldRef.current!.pets.filter((p) => p.ownerName && names.has(p.ownerName));
                })()
              : []
          }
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
          onFocusVillager={(id) => {
            const w = worldRef.current;
            if (!w) return;
            w.selectedVillagerId = id;
            w.selectedBuildingId = null;
            w.selectedPetId = null;
            setFollowingPetId(null);
            setFollowingVillagerId(id);
            syncHudFromWorld(w);
          }}
          onFocusPet={(id) => {
            const w = worldRef.current;
            if (!w) return;
            w.selectedPetId = id;
            w.selectedVillagerId = null;
            w.selectedBuildingId = null;
            setFollowingVillagerId(null);
            setFollowingPetId(id);
            syncHudFromWorld(w);
          }}
          onFocusBuilding={(b) => {
            jumpCameraToGrid(b.gx, b.gy, 1.9);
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
            activeTribeId={realmRef.current?.activeTribeId ?? 'tribe_qinglan'}
            onSwitchTribe={handleSwitchTribe}
            onExchange={guestTownName || protectedSave.current ? undefined : id => {
              const w = worldRef.current, realm = realmRef.current;
              if (!w || !realm || ownWorldBackupRef.current || protectedSave.current) return '请先返回自己的部落。';
              const result = exchangeGoods(realm, w, id);
              safePersist(w);
              syncHudFromWorld(w);
              return result;
            }}
            onDiscoverTribe={guestTownName || protectedSave.current ? undefined : handleDiscoverTribe}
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
            key={worldRef.current.tribeId}
            readOnly={protectedSave.current}
            onFavorite={id => {
              const w = worldRef.current;
              const v = w?.villagers.find(m => m.id === id);
              if (!w || !v) return;
              v.favorite = !v.favorite;
              safePersist(w);
              syncHudFromWorld(w);
            }}
            onExportRealm={handleExportRealm}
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
            onClick={toggleTour}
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
