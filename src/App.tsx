import { facilityName, localEra, residentEra } from './world/evolution';
import { advanceVoyages, usesPort, type Voyage } from './world/voyages';
import { pickVessel, vesselPosition } from './render/voyageCourse';
import { extendTerritory } from './world/frontier';
import { populationCap, validPopulationCap } from './world/tribeSize';
import { SeaHud } from './components/SeaHud';
import { BOOKMARK_LIMIT, DEFAULT_STAY, STAYS, type SeaBookmark, type SeaFocus, type SeaStay } from './world/seaViews';
import { reframeAfterRemoval, SeaCamera } from './render/seaCamera';
import { Archipelago } from './render/archipelago';
import { NeighborClock } from './world/neighbors';
import { chances } from './world/society';
import { repair, remember } from './world/renewal';
import { startWork, takeChance } from './world/heritage';
import { advanceRelations, visit } from './world/diplomacy';
import type { WorkshopPort } from './components/Workshop';
import { setWorldMode } from './world/crisis';
import { incidentLabel } from './world/hazards';
import { exchangeGoods, sendRelief } from './world/exchange';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Monitor } from 'lucide-react';
import { AlmanacModal, type AlmanacTab } from './components/AlmanacModal';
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
  computeWallpaperCamera,
  createCamera,
  gridToIsoLocal,
  screenToGrid,
  TILE_H,
  updateCamera,
  type CameraState,
} from './render/isoCamera';
import { loadIllustrations } from './render/illustrations';
import { trimActorCache } from './render/actorPaint';
import { createShowcase } from './world/showcase';
import { pickSubject } from './render/picking';
import { SceneRenderer, type HoverCursorState } from './render/sceneRenderer';
import { ScenicTour } from './render/scenicTour';
import { menuSnapshot } from './engine/menuSnapshot';
import { backingRatio, cadence, frameDue, nextDeadline, playbackFps } from './engine/cadence';
import { createBottleBlob, parseBottleText, renameVillagerAndLinks } from './world/bottle';
import { hostVillageWedding } from './world/ceremonies';
import { generateCommunityGossip, likeCommunityNews, runNeighborhoodAwards } from './world/communityNews';
import { resolveDilemma } from './world/dilemmas';
import { startCommunityEvent } from './world/eventsAndHobbies';
import { formatClock, getRealtimeHours, nextId, tileAt } from './world/mapGen';
import { simulateOfflineProgress } from './world/offlineSim';
import { exportBlobFile, exportDataUrlFile, getNativeBridge } from './world/persistence';
import { petAnimalByUser, spawnStrayPet } from './world/pets';
import { markAllPostcardsRead, replyToPostcard, sendPostcardFromWorld } from './world/postoffice';
import {
  hydrateRealmFromJson,
  serializeRealm,
  createFreshRealm,
  discoverNewTribeInRealm,
  removeTribeFromRealm,
  loadPersistedRealm,
  persistRealm as writeRealm,
  switchActiveTribeInRealm,
  type DiscoveryStartMode,
  type RealmState,
  type SeaView,
  type RealmTribeSummary,
} from './world/realm';
import { fetchLocalLiveWeather } from './world/realWeather';
import { advanceMiracle } from './world/miracles';
import { advancePomodoro, applyWorldTool, stepWorld, triggerQuickMiracle } from './world/simulation';
import { buildingDisplayName, pruneRedundantRoads, roleLabel } from './world/civilization';
import { addChronicle } from './world/storyteller';
import {
  captureCanvasFrame,
  TribeAlbum,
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
  type MiracleKind,
  type OfflineReport,
  type PendingDilemma,
  type Pet,
  type SeasonType,
  type LifePace,
  type WallpaperQuality,
  type WallpaperFraming,
  type TimeMode,
  type Villager,
  type WorldState,
} from './world/types';

type MenuPanel = AlmanacTab | 'map' | 'sound';
type Panel = MenuPanel | 'timelapse' | 'newspaper' | 'postOffice' | 'studio' | 'chronicle';

declare global {
  interface Window {
    __TERRARIUM_RUNTIME__?: [boolean, boolean, boolean];
    __TERRARIUM__?: {
      setRuntimeState: (occluded: boolean, lowPower: boolean, onBattery: boolean) => void;
      setMode: (mode: AppMode) => void;
      setPaused: (paused: boolean) => void;
      setLifePace: (pace: LifePace) => void;
      setPopulationCap: (tribeId: string, limit: number) => void;
      setWallpaperQuality: (quality: WallpaperQuality) => void;
      setWallpaperFraming: (framing: WallpaperFraming | 'sea' | 'seaTour') => void;
      setSeaStay: (seconds: SeaStay) => void;
      applySeaCamera: (kind: SeaFocus['kind'] | 'bookmark', id: string) => void;
      magnify: (factor: number, x: number, y: number) => void;
      setSeason: (season: SeasonType) => void;
      setAutoSeason: (enabled: boolean) => void;
      openPanel: (panel: MenuPanel) => void;
      exportRealm: () => void;
      setBiome: (biome: BiomeType) => void;
      setArchStyle: (style: ArchStyle) => void;
      setTimeMode: (timeMode: TimeMode, fixedHour?: number) => void;
      setMuted: (muted: boolean) => void;
      setWallpaperCruise: (enabled: boolean) => void;
      setPowerSave: (sleeping: boolean) => void;
      togglePomodoro: () => void;
      toggleRealWeather: () => void;
      triggerEvent: (event: MiracleKind) => void;
      switchTribe: (tribeId: string) => void;
      resetWorld: () => void;
      flushSave: () => void;
      snapshotForQuit: () => string | null;
    };
  }
}

const preview = new URLSearchParams(window.location.search).get('scene');
const previewIncident = new URLSearchParams(window.location.search).get('incident');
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

const Workshop = lazy(() => import('./components/Workshop'));
const exportFile = exportBlobFile;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const realmRef = useRef<RealmState | null>(null);
  const worldRef = useRef<WorldState | null>(null);
  const ownWorldBackupRef = useRef<WorldState | null>(null);
  const rendererRef = useRef<SceneRenderer | null>(null);
  const cameraRef = useRef<CameraState>(createCamera());

  const [neighbors] = useState(() => new NeighborClock());
  const [seaCamera] = useState(() => new SeaCamera());
  const [seaPainter] = useState(() => new Archipelago());
  const atSea = useRef(false);
  const [seaOpen, setSeaOpen] = useState(false);
  const [seaMode, setSeaMode] = useState(seaCamera.mode);
  const [island, setIsland] = useState('');
  const islandRef = useRef('');
  islandRef.current = island;

  const bridge = getNativeBridge();
  const [mode, setMode] = useState<AppMode>(getInitialMode);
  const [suspended, setSuspended] = useState(false);
  const workshop = useRef<WorkshopPort | null>(null);
  const [aiming, setAiming] = useState(false);
  const [clean, setClean] = useState(false);
  const cleanRef = useRef(false);
  cleanRef.current = clean;
  const drawing = useRef(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [muted, setMuted] = useState(true);
  const [soundLevels, setSoundLevels] = useState<SoundscapeLevels>(() => soundEngine.getLevels());
  const [wallpaperCruise, setWallpaperCruise] = useState(getInitialCruiseOverride);
  const [cinemaTour, setCinemaTour] = useState(false);
  // A native menu command can arrive while any toolbar sheet is already open.
  // Keep a single destination so a hidden dialog cannot reappear underneath it.
  const [panel, setPanel] = useState<Panel | null>(null);
  const almanacTab = panel === 'roster' || panel === 'families' || panel === 'charts' || panel === 'crisis' || panel === 'bottle' ? panel : null;
  const setStudioOpen = useCallback((open: boolean) => {
    setPanel(active => open ? 'studio' : active === 'studio' ? null : active);
  }, []);
  const [realmTribes, setRealmTribes] = useState<RealmTribeSummary[]>([]);
  const [transitionBanner, setTransitionBanner] = useState<{ title: string; sub: string } | null>(null);
  const [timelapseFrames, setTimelapseFrames] = useState<TimelapseFrame[]>([]);
  const album = useRef<TribeAlbum|null>(null);
  const [albumWarning,setAlbumWarning]=useState('');
  const [albumReady,setAlbumReady]=useState(false);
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
    autoSeason: true,
    biome: 'meadow',
    archStyle: 'mixed',
    timeMode: 'realtime',
    lifePace: 'steady',
    wallpaperQuality: 'balanced',
    wallpaperFraming: 'overview',
    hasCustomCamera: false,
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
    incidentLabel: null,
    chanceLabel: null,
  });

  const [selectedVillager, setSelectedVillager] = useState<Villager | null>(null);
  const [selectedPet, setSelectedPet] = useState<Pet | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [pendingDilemma, setPendingDilemma] = useState<PendingDilemma | null>(null);
  const [chronicle, setChronicle] = useState<ChronicleEntry[]>([]);
  const [offlineReport, setOfflineReport] = useState<OfflineReport | null>(null);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const refreshSchedule = useRef<(() => void) | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const togglePause = useCallback(() => window.__TERRARIUM__?.setPaused(!pausedRef.current), []);
  const hiddenFocusAt = useRef<number | null>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const followDay = useRef<{id:string; start:number; duration:number}|null>(null);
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
  const savedRevision = useRef(-1);
  const saveSequence = useRef(0);
  const safePersist = useCallback((w: WorldState, checkpoint = false) => {
    const realm = realmRef.current;
    // Use synchronous identity, even during React batching and native callbacks.
    if (!realm || ownWorldBackupRef.current || worldRef.current !== w) return;
    neighbors.pause(realm, pausedRef.current);
    const ok = writeRealm(realm, w, !!preview || protectedSave.current, checkpoint);
    if (ok) {
      savedRevision.current = paintRevision.current;
      saveSequence.current++;
    }
    if (!protectedSave.current) setSaveNotice(ok ? '' : '保存失败，请在年鉴中导出全部部落备份。');
    setRealmTribes(realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
    return ok;
  }, [neighbors]);

  const fitCameraToUnlocked = useCallback((instant = false, framingOverride?: WallpaperFraming) => {
    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const fit = computeWallpaperCamera(
      canvas.clientWidth || window.innerWidth,
      canvas.clientHeight || window.innerHeight,
      w,
      framingOverride ?? w.wallpaperFraming ?? 'overview',
    );
    if (preview) {
      const framingParam = new URLSearchParams(window.location.search).get('framing');
      if (!framingParam) {
        const sky = w.tribeId === 'tribe_xingqiong';
        const focus = gridToIsoLocal(sky ? 30 : 22, sky ? 11 : 18, 1, w.gridW, w.gridH);
        fit.panX = -focus.ix;
        fit.panY = -focus.iy + 31;
        fit.zoom = Math.min(2.8, Math.max(1.25, Math.min(canvas.clientWidth / (sky ? 770 : 655), canvas.clientHeight / 410)));
      }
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

  const openAlbum=useCallback((w:WorldState)=>{
    const readOnly=!!ownWorldBackupRef.current || protectedSave.current || window.__DISK_STORE__==='secondary';
    const notify=(a:TribeAlbum)=>{
      if (album.current!==a) return;
      setTimelapseFrames(a.frames);
      setAlbumWarning(a.warning);
      setAlbumReady(a.ready);
    };
    album.current=readOnly ? null : new TribeAlbum(w,notify,!!preview);
    if (album.current) notify(album.current);
    else {
      setTimelapseFrames([]);
      setAlbumWarning('当前为只读模式。');
      setAlbumReady(false);
    }
  },[]);
  const captureTimelapseSnapshot = useCallback((label: string) => {
    const cvs = canvasRef.current;
    const w = worldRef.current;
    const history=album.current;
    if (!cvs || !w || !history || history.world!==w || atSea.current) return;
    const frame=captureCanvasFrame(cvs,{day:w.dayCount,era:w.era,season:w.season,label});
    if (frame) history.add(frame);
  },[]);

  const syncHudFromWorld = useCallback((w: WorldState) => {
    paintRevision.current++;
    setWallpaperCruise(w.wallpaperCruise);
    setHud({
      clock: formatClock(w.timeOfDay),
      timeOfDay: ((w.timeOfDay % 24) + 24) % 24,
      dayCount: w.dayCount,
      era: w.era,
      season: w.season,
      autoSeason: w.autoSeason,
      biome: w.biome,
      archStyle: w.archStyle,
      timeMode: w.timeMode,
      lifePace: w.lifePace,
      wallpaperQuality: w.wallpaperQuality,
      wallpaperFraming: w.wallpaperFraming ?? 'overview',
      hasCustomCamera: Boolean(w.customWallpaperCamera),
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
      incidentLabel: incidentLabel(w),
      chanceLabel: w.society.opportunity ? chances[w.society.opportunity.id].name : null,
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
    const native = getNativeBridge();
    if (!native.isNativeShell || !realmRef.current || worldRef.current !== w) return;
    const [, lowPower, onBattery] = window.__TERRARIUM_RUNTIME__ ?? [false, false, false];
    const status = menuSnapshot(w, realmRef.current, {
      guest: !!ownWorldBackupRef.current, protectedSave: protectedSave.current || !!preview,
      paused: pausedRef.current, muted: soundEngine.isMuted(), lowPower, onBattery,
    });
    // Changing a setting while the desktop is covered must not restart the countdown.
    if (!status.paused && hiddenFocusAt.current !== null) {
      const elapsed = Math.max(0, Date.now() - hiddenFocusAt.current) / 1000;
      status.focusSeconds = Math.max(0, status.focusSeconds - elapsed);
    }
    native.syncNativeStatus(status);
  }, []);

  useEffect(() => {
    if (worldRef.current) syncNativeSummary(worldRef.current);
  }, [muted, paused, syncNativeSummary]);

  const handleExportRealm = useCallback(() => {
    const w = worldRef.current, realm = realmRef.current;
    if (!w || !realm || ownWorldBackupRef.current || protectedSave.current) return;
    neighbors.pause(realm, pausedRef.current);
    const blob = new Blob([serializeRealm(realm, w)], { type: 'application/json' });
    void exportFile(blob, `tiny-terrarium-${new Date().toISOString().slice(0, 10)}.json`);
  }, [neighbors]);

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
    syncNativeSummary(w);
  }, [syncHudFromWorld, syncNativeSummary]);

  // Both the status menu and toolbar go through this path so the active slot,
  // checkmarks and next render all agree, even while the simulation is paused.
  const updatePreferences = useCallback((changes: Partial<Pick<WorldState,
    'wallpaperQuality' | 'lifePace' | 'biome' | 'archStyle' | 'season' | 'autoSeason'>>) => {
    const w = worldRef.current;
    if (!w) return;
    if (changes.season && changes.season !== w.season) w.seasonDay = 1;
    if (changes.season || changes.biome || changes.archStyle) w.terrainVersion++;
    Object.assign(w, changes);
    safePersist(w);
    syncHudFromWorld(w);
    syncNativeSummary(w);
  }, [safePersist, syncHudFromWorld, syncNativeSummary]);

  const setPopulationCap = useCallback((tribeId: string, limit: number) => {
    const w = worldRef.current;
    if (!w || w.tribeId !== tribeId || ownWorldBackupRef.current || protectedSave.current ||
        !validPopulationCap(limit) || populationCap(w) === limit) return;
    w.populationCap = limit;
    if (window.__DISK_STORE__ === 'secondary') return;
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
  }, []);

  const showSea = useCallback((view?: SeaView | null) => {
    const realm = realmRef.current;
    const canvas = canvasRef.current;
    if (!realm || !canvas) return;
    const open = view !== null && !ownWorldBackupRef.current && !protectedSave.current;
    if (open) {
      if (!atSea.current) rendererRef.current?.onSuspend();
      seaCamera.layout(realm.tribes, canvas.clientWidth, canvas.clientHeight);
      seaCamera.restore(view ?? undefined);
      setIsland(seaCamera.destination ?? (view && view.zoom > 1 ? seaCamera.nearest()?.id : undefined)
        ?? realm.activeTribeId);
      setClean(false);
      setAiming(false);
      setCinemaTour(false);
      setPanel(null);
      setFollowingPetId(null);
      setFollowingVillagerId(null);
      setTransitionBanner(null);
      workshop.current?.cancel();
      pressedKeysRef.current.clear();
      hoverRef.current = null;
      drawing.current = dragStateRef.current.active = false;
    } else if (atSea.current) {
      seaCamera.stop();
      seaPainter.release();
      dragStateRef.current.active = false;
    }
    paintRevision.current++;
    atSea.current = open;
    setSeaOpen(open);
    setSeaMode(seaCamera.mode);
    refreshSchedule.current?.();
  }, [seaCamera, seaPainter]);

  function followShip(ship: Voyage) {
    if (!atSea.current) showSea();
    else setPanel(null);
    const point = vesselPosition(seaCamera.islands, ship);
    if (!point) return;
    seaCamera.track(ship.id, point);
    setIsland(ship.to);
    setSeaMode(seaCamera.mode);
    if (worldRef.current) syncHudFromWorld(worldRef.current);
    paintRevision.current++;
  }

  const localView = useCallback(() => {
    if (realmRef.current && !ownWorldBackupRef.current) delete realmRef.current.seaView;
    showSea(null);
  }, [showSea]);

  const handleSetCruise = useCallback(
    (enabled: boolean) => {
      const w = worldRef.current;
      if (w) {
        localView();
        w.wallpaperCruise = enabled;
        safePersist(w);
        syncNativeSummary(w);
      }
      setWallpaperCruise(enabled);
      if (!enabled) fitCameraToUnlocked(false);
    },
    [fitCameraToUnlocked, localView, safePersist, syncNativeSummary],
  );

  const handleSetFraming = useCallback(
    (framing: WallpaperFraming | 'sea' | 'seaTour') => {
      const w = worldRef.current;
      if (!w) return;
      const realm = realmRef.current;
      if (framing === 'sea' || framing === 'seaTour') {
        if (!realm || ownWorldBackupRef.current || protectedSave.current) return;
        if (framing === 'seaTour') {
          const start = atSea.current ? islandRef.current : realm.activeTribeId;
          if (!atSea.current) showSea(realm.seaView);
          if (seaCamera.cruise) seaCamera.pauseTour();
          else seaCamera.tour(seaCamera.destination ?? start);
          setSeaMode(seaCamera.mode);
          setPanel(null);
        } else showSea();
        realm.seaView = seaCamera.save();
        safePersist(w);
        syncNativeSummary(w);
        return;
      }
      localView();
      if (framing === 'custom' && !w.customWallpaperCamera) {
        const cam = cameraRef.current;
        w.customWallpaperCamera = {
          panX: Number(cam.targetPanX.toFixed(1)),
          panY: Number(cam.targetPanY.toFixed(1)),
          zoom: Number(cam.targetZoom.toFixed(2)),
        };
      }
      w.wallpaperFraming = framing;
      w.wallpaperCruise = false;
      setWallpaperCruise(false);
      setFollowingVillagerId(null);
      setFollowingPetId(null);
      fitCameraToUnlocked(false, framing);
      safePersist(w);
      syncHudFromWorld(w);
      syncNativeSummary(w);
    },
    [fitCameraToUnlocked, localView, safePersist, seaCamera, showSea, syncHudFromWorld, syncNativeSummary],
  );

  const setSeaStay = useCallback((seconds: SeaStay) => {
    const realm = realmRef.current, w = worldRef.current;
    if (!realm || !w || ownWorldBackupRef.current || protectedSave.current || !STAYS.includes(seconds)) return;
    realm.seaStay = seconds;
    safePersist(w);
    syncNativeSummary(w);
  }, [safePersist, syncNativeSummary]);

  const applySeaCamera = useCallback((kind: SeaFocus['kind'] | 'bookmark', id: string) => {
    const realm = realmRef.current, w = worldRef.current;
    if (!realm || !w || ownWorldBackupRef.current || protectedSave.current) return;
    if (kind === 'bookmark') {
      const saved = realm.seaBookmarks?.find(b => b.id === id);
      if (!saved) return;
      showSea({ ...saved.shot, cruise: false });
    } else {
      if (!realm.tribes.some(t => t.id === id)) return;
      if (!atSea.current) showSea();
      seaCamera.focus(id, kind);
      setPanel(null);
      setSeaMode(seaCamera.mode);
      setIsland(id);
    }
    realm.seaView = seaCamera.save();
    safePersist(w);
    syncNativeSummary(w);
  }, [safePersist, seaCamera, showSea, syncNativeSummary]);

  const handleSaveCustomWallpaperCamera = useCallback(() => {
    const w = worldRef.current;
    if (!w) return;
    const cam = cameraRef.current;
    w.customWallpaperCamera = {
      panX: Number(cam.targetPanX.toFixed(1)),
      panY: Number(cam.targetPanY.toFixed(1)),
      zoom: Number(cam.targetZoom.toFixed(2)),
    };
    localView();
    w.wallpaperFraming = 'custom';
    w.wallpaperCruise = false;
    setWallpaperCruise(false);
    setTransitionBanner({
      title: '📌 已锁定桌面壁纸机位',
      sub: `缩放 ${cam.targetZoom.toFixed(2)}x · 切回壁纸后将停留在当前构图`,
    });
    window.setTimeout(() => setTransitionBanner(null), 1600);
    soundEngine.playPlop(620);
    safePersist(w);
    syncHudFromWorld(w);
    syncNativeSummary(w);
  }, [localView, safePersist, syncHudFromWorld, syncNativeSummary]);

  const handleTogglePomodoro = useCallback(() => {
    const w = worldRef.current;
    if (!w) return;
    if (w.pomodoro.active) {
      w.pomodoro.active = false;
      w.pomodoro.remainingSec = w.pomodoro.durationSec;
      addChronicle(w, '提前结束了本轮专注，计时已重置。', 'life');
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
    (targetTribeId: string, landing = false) => {
      const realm = realmRef.current;
      const curWorld = ownWorldBackupRef.current ?? worldRef.current;
      if (!realm || !curWorld) return;
      if (!ownWorldBackupRef.current && curWorld.tribeId === targetTribeId) {
        if (atSea.current) {
          if (landing) showSea(null);
          else localView();
          fitCameraToUnlocked(true);
          safePersist(curWorld);
          syncNativeSummary(curWorld);
        }
        setPanel(active => active === 'map' ? null : active);
        return;
      }
      neighbors.pause(realm, pausedRef.current);
      const res = switchActiveTribeInRealm(realm, curWorld, targetTribeId);
      if (!res) return;
      if (landing) showSea(null);
      else if (!ownWorldBackupRef.current) localView();
      ownWorldBackupRef.current = null;
      setGuestTownName(null);
      realmRef.current = res.realm;
      if (window.__DISK_STORE__ === 'secondary') res.world.wallpaperCruise = true;
      worldRef.current = res.world;
      openAlbum(res.world);
      setSelectedVillager(null);
      setSelectedPet(null);
      setSelectedBuilding(null);
      setFollowingVillagerId(null);
      setFollowingPetId(null);
      setPanel(null);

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
    [fitCameraToUnlocked, localView, neighbors, safePersist, showSea, syncHudFromWorld, syncNativeSummary],
  );

  const handleDiscoverTribe = useCallback((startMode: DiscoveryStartMode = 'era1') => {
    const realm = realmRef.current;
    const curWorld = worldRef.current;
    if (!realm || !curWorld || ownWorldBackupRef.current || protectedSave.current) return;
    const slot = discoverNewTribeInRealm(realm, curWorld.timeMode, startMode);
    if (!slot) return;
    handleSwitchTribe(slot.id);
  }, [handleSwitchTribe]);

  const handleResetWorldNow = useCallback(() => {
    if (ownWorldBackupRef.current || protectedSave.current) return;
    setPanel(null);
    setFollowingVillagerId(null);
    setFollowingPetId(null);
    const prevTimeMode = worldRef.current?.timeMode ?? 'realtime';
    const { realm, activeWorld } = preview ? createShowcase(preview, previewIncident) : createFreshRealm(prevTimeMode);
    realmRef.current = realm;
    worldRef.current = activeWorld;
    openAlbum(activeWorld);
    showSea(null);
    safePersist(activeWorld, true);
    setConfirmReset(false);
    fitCameraToUnlocked(true);
    syncHudFromWorld(activeWorld);
    syncNativeSummary(activeWorld);
  }, [fitCameraToUnlocked, safePersist, showSea, syncHudFromWorld, syncNativeSummary]);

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
    setPanel(null);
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
    setPanel(null);
    setCinemaTour(false);
    followDay.current = null;
    setClean(false);
    setAiming(false);
    drawing.current = false;
    setMode('wallpaper');
    showSea(realmRef.current?.seaView ?? null);
    fitCameraToUnlocked(false);
  }, [fitCameraToUnlocked, safePersist, showSea]);

  const handleEnterWallpaperMode = useCallback(() => {
    enterWallpaper();
    getNativeBridge().notifyExitInteractive();
  }, [enterWallpaper]);

  useEffect(() => {
    const existing = realmRef.current && worldRef.current;
    const loaded = existing ? { realm: realmRef.current!, activeWorld: existing }
      : preview ? createShowcase(preview, previewIncident) : loadPersistedRealm();
    if (loaded === 'unreadable') {
      protectedSave.current = true;
      setSaveNotice('原存档无法读取，已停止自动保存。请在年鉴中选择完整备份恢复。');
    }
    const { realm, activeWorld: world } = loaded && loaded !== 'unreadable' ? loaded : createFreshRealm('realtime');
    if (!existing && loaded && loaded !== 'unreadable') simulateOfflineProgress(world, Date.now());

    if (getInitialCruiseOverride()) {
      world.wallpaperCruise = true;
    }
    const framingParam = new URLSearchParams(window.location.search).get('framing');
    if (preview && (framingParam === 'overview' || framingParam === 'fit' || framingParam === 'immersive')) {
      world.wallpaperFraming = framingParam;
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
    openAlbum(world);
    safePersist(world);
    const artReady = loadIllustrations();
    rendererRef.current = new SceneRenderer();
    if (realm.seaView && !getInitialCruiseOverride()) showSea(realm.seaView);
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
    hiddenFocusAt.current = null;
    let rafId = 0;
    let sleepTimerId = 0;
    let lastNow = performance.now();
    let deadline = 0;
    let pausedFrame = '';
    let saveTimer = 0;
    let lastSave = saveSequence.current;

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

    // Drop the previous profile's sleep timer immediately (up to 1 s in quiet
    // mode). A covered or sleeping display must still wait for visibility.
    refreshSchedule.current = () => {
      if (!ready || disposed || suspendedAt !== null) return;
      clearSchedule();
      deadline = 0;
      scheduleNext(0);
    };

    const settleHiddenFocus = (w: WorldState, now: number) => {
      if (hiddenFocusAt.current === null) return;
      if (!pausedRef.current) advancePomodoro(w, Math.max(0, now - hiddenFocusAt.current) / 1000);
      hiddenFocusAt.current = now;
    };
    const settleHiddenWorld = (w: WorldState, now: number) => {
      if (suspendedAt === null) return;
      const elapsed = now - suspendedAt;
      const focusRunning = w.pomodoro.active && !pausedRef.current;
      settleHiddenFocus(w, now);
      if (!pausedRef.current) {
        if (now - suspendedAt >= 120_000) simulateOfflineProgress(w, now);
        if (w.timeMode === 'realtime') w.timeOfDay = getRealtimeHours();
      }
      suspendedAt = now;
      // Cover already saved the world. A brief reveal with no offline
      // settlement needs no second multi-island write just for the clock.
      if (focusRunning || elapsed >= 120_000) safePersist(w);
    };
    const updateVisibility = () => {
      if (disposed) return;
      const w = worldRef.current;
      if (!w) return;
      if (occluded || document.hidden) {
        if (suspendedAt !== null) return;
        suspendedAt = Date.now();
        hiddenFocusAt.current = suspendedAt;
        setSuspended(true);
        clearSchedule();
        trimActorCache(0);
        // A window can uncover the desktop again within seconds. Keep the
        // validated terrain composite, but release transient drawing buffers.
        rendererRef.current?.onSuspend(true);
        seaPainter.release();
        pausedFrame = '';
        soundEngine.suspend();
        safePersist(w);
        return;
      }
      if (suspendedAt !== null) {
        settleHiddenWorld(w, Date.now());
        suspendedAt = null;
        hiddenFocusAt.current = null;
        syncNativeSummary(w);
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
      const powerChanged = lowPower !== saver || onBattery !== battery;
      window.__TERRARIUM_RUNTIME__ = [hidden, saver, battery];
      occluded = hidden;
      lowPower = saver;
      onBattery = battery;
      updateVisibility();
      if (powerChanged && worldRef.current) {
        refreshSchedule.current?.();
        syncNativeSummary(worldRef.current);
      }
    };
    window.__TERRARIUM__ = {
      setRuntimeState,
      setMode: (nextMode: AppMode) => {
        if (nextMode === 'wallpaper') enterWallpaper();
        else setMode(nextMode);
      },
      setPaused: next => {
        if (next === pausedRef.current) return;
        if (worldRef.current) settleHiddenWorld(worldRef.current, Date.now());
        if (realmRef.current && !ownWorldBackupRef.current) neighbors.pause(realmRef.current, next);
        pausedRef.current = next;
        if (next && suspendedAt === null && worldRef.current) safePersist(worldRef.current);
        setPaused(next);
        refreshSchedule.current?.();
      },
      setBiome: biome => updatePreferences({ biome }),
      setArchStyle: archStyle => updatePreferences({ archStyle }),
      setLifePace: lifePace => updatePreferences({ lifePace }),
      setPopulationCap,
      setWallpaperQuality: wallpaperQuality => updatePreferences({ wallpaperQuality }),
      setWallpaperFraming: handleSetFraming,
      setSeaStay, applySeaCamera,
      magnify: (factor, x, y) => {
        if (!atSea.current || modeRef.current !== 'interactive' || !Number.isFinite(factor) || factor <= 0 ||
            !Number.isFinite(x) || !Number.isFinite(y) || document.querySelector('.modal-backdrop')) return;
        seaCamera.zoomBy(factor, x, y);
        setSeaMode(seaCamera.mode);
      },
      setSeason: season => updatePreferences({ season }),
      setAutoSeason: autoSeason => updatePreferences({ autoSeason }),
      exportRealm: handleExportRealm,
      openPanel: destination => {
        const w = worldRef.current;
        if (!w || (destination === 'map' && (ownWorldBackupRef.current || protectedSave.current))) return;
        if (destination === 'map') {
          if (seaCamera.cruise) seaCamera.pauseTour();
          else if (!seaCamera.canResume) seaCamera.stop();
          setSeaMode(seaCamera.mode);
          safePersist(w);
        } else showSea(null);
        pressedKeysRef.current.clear();
        setCinemaTour(false);
        setMode('interactive');
        setPanel(destination);
        syncHudFromWorld(w);
      },
      setTimeMode: (tm, fixedHour) => handleSetTimeMode(tm, fixedHour),
      setMuted: (m) => handleSetMuted(m),
      setWallpaperCruise: (en) => handleSetCruise(en),
      setPowerSave: (sleeping) => setRuntimeState(sleeping, lowPower, onBattery),
      togglePomodoro: () => {
        if (worldRef.current) settleHiddenFocus(worldRef.current, Date.now());
        handleTogglePomodoro();
      },
      toggleRealWeather: () => handleToggleRealWeather(),
      triggerEvent: (ev) => {
        if (worldRef.current) {
          triggerQuickMiracle(worldRef.current, ev);
          refreshSchedule.current?.();
          safePersist(worldRef.current);
          syncHudFromWorld(worldRef.current);
          syncNativeSummary(worldRef.current);
        }
      },
      switchTribe: (tribeId: string) => {
        if (suspendedAt !== null && worldRef.current) {
          settleHiddenWorld(worldRef.current, Date.now());
        }
        handleSwitchTribe(tribeId);
      },
      resetWorld: () => handleResetWorldNow(),
      snapshotForQuit: () => {
        if (preview || protectedSave.current || ownWorldBackupRef.current || !worldRef.current || !realmRef.current) return null;
        settleHiddenFocus(worldRef.current, Date.now());
        neighbors.pause(realmRef.current, pausedRef.current);
        return serializeRealm(realmRef.current, worldRef.current);
      },
      flushSave: () => {
        if (worldRef.current) safePersist(worldRef.current);
      },
    };

    let hudTimer = 0;
    let weatherPollTimer = 0;
    let lastSize = world.gridW;
    let lastZoneCount = world.unlockedZones.length;
    let rendered:WorldState|undefined;
    let priorStage=world.transition?.from;
    let lastCapturedDay = world.dayCount;
    let lastWorld = world;
    let initialSnapTaken = false;
    const tour = new ScenicTour();

    const frame = (now: number) => {
      rafId = 0;
      const w = worldRef.current;
      if (!w) return;
      const curMode = modeRef.current;
      const profile = cadence(curMode, lowPower, onBattery, w.wallpaperQuality);
      if (!frameDue(deadline, now)) {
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
        renderer.onSuspend();
        trimActorCache(0);
        lastWorld = w;
        lastSize = w.gridW;
        lastZoneCount = w.unlockedZones.length;
        rendered=undefined;
        priorStage=w.transition?.from;
        initialSnapTaken=false;
        lastCapturedDay = w.dayCount;
      }
      let photoLabel = "";
      if (w.unlockedZones.length !== lastZoneCount) {
        lastZoneCount = w.unlockedZones.length;
        if (modeRef.current === 'wallpaper' && !followRef.current) fitCameraToUnlocked(false);
        photoLabel="新地区开拓";
      }

      if (w.dayCount - lastCapturedDay >= 3) {
        lastCapturedDay = w.dayCount;
        photoLabel ||= SEASON_LABEL[w.season]+"留影";
      }

      const oldEra=w.era,oldDay=w.dayCount,oldSeason=w.season;
      const cinema = curMode === 'interactive' && cinemaRef.current;
      const sea = atSea.current;
      const currentRealm = realmRef.current!;
      if (sea) {
        seaCamera.layout(currentRealm.tribes, width, height);
        if (seaCamera.following) {
          const ship = currentRealm.voyages?.find(v => v.id === seaCamera.following);
          const point = ship && vesselPosition(seaCamera.islands, ship);
          if (ship && point) seaCamera.track(ship.id, point);
          else seaCamera.stop();
        }
        const landed = seaCamera.advance(rawDt, pausedRef.current, currentRealm.seaStay);
        if (seaCamera.cruise) {
          const destination = seaCamera.destination;
          if (destination && destination !== islandRef.current) setIsland(destination);
          // Only wallpaper playback advances the saved journey. Exploring in
          // interactive mode is provisional until the user pins a new view.
          if (curMode === 'wallpaper' && currentRealm.seaView?.cruise) currentRealm.seaView = seaCamera.save();
        }
        if (landed) {
          handleSwitchTribe(landed, true);
          scheduleNext(0);
          return;
        }
      }
      const touring = !sea && (cinema || (curMode === 'wallpaper' && w.wallpaperCruise));
      if (!touring) tour.reset();
      const travelling = touring && !pausedRef.current && !w.miracle && tour.advance(w, cameraRef.current, rawDt, cinema, width, height, 1 / profile.fps);
      const day = followDay.current;
      if (day && day.id !== followRef.current) followDay.current = null;
      if (day && day.id === followRef.current && w.elapsed - day.start >= day.duration) {
        followDay.current = null;
        setFollowingVillagerId(null);
        fitCameraToUnlocked(false);
      }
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
          if (sea) {
            seaCamera.pan(mx * panSpd * rawDt, my * panSpd * rawDt);
            setSeaMode('free');
          } else {
            cameraRef.current.targetPanX = Math.max(-1580, Math.min(1580, cameraRef.current.targetPanX + mx * panSpd * rawDt));
            cameraRef.current.targetPanY = Math.max(-1100, Math.min(1100, cameraRef.current.targetPanY + my * panSpd * rawDt));
          }
        }
      }

      const cam = cameraRef.current;
      const adjusting = sea ? seaCamera.moving && !(pausedRef.current && seaCamera.cruise) : Math.abs(cam.targetZoom - cam.zoom) > 0.001 ||
        Math.abs(cam.targetPanX - cam.panX) + Math.abs(cam.targetPanY - cam.panY) > 0.2;
      const busy = !!w.miracle || w.shake > 0.08 || w.fireworks.length > 0 || w.meteors.length > 0;
      const pausedStill = pausedRef.current && !adjusting && !w.miracle && !(sea && seaPainter.loading);
      const fps = pausedStill ? (curMode === 'interactive' ? 12 : 1)
        : playbackFps(profile, travelling || adjusting || (sea && seaPainter.loading), busy);
      deadline = nextDeadline(deadline, now, fps);
      if (!touring) updateCamera(cam, rawDt);

      if (!pausedRef.current) {
        if (!preview && !ownWorldBackupRef.current && !protectedSave.current &&
            window.__DISK_STORE__ !== 'secondary' && neighbors.advance(currentRealm, rawDt)) {
          setRealmTribes(currentRealm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
          syncNativeSummary(w);
        }
        const wasFocusing = w.pomodoro.active;
        const previousDay = w.dayCount;
        const previousPhase = w.crisis.active?.phase;
        const previousSeason = w.season, previousWeather = w.weather, previousEra = w.era, previousCount = w.villagers.length;
        const mult = modeRef.current === 'wallpaper' ? 1 : speedRef.current;
        // Keep simulation and focus timers running at real speed down to 1 fps.
        const steps = Math.ceil(rawDt / 0.08);
        for (let i = 0; i < steps; i++) stepWorld(w, rawDt / steps, mult, width, height);
        const writable = !ownWorldBackupRef.current && !protectedSave.current && !preview && window.__DISK_STORE__ !== 'secondary';
        const arrived = writable && advanceVoyages(currentRealm, w, rawDt * mult);
        if (arrived && seaCamera.following && !currentRealm.voyages?.some(v => v.id === seaCamera.following)) {
          seaCamera.focus(islandRef.current, 'island');
          setSeaMode(seaCamera.mode);
        }
        if (writable && (arrived || previousDay !== w.dayCount || previousPhase !== w.crisis.active?.phase) && realmRef.current) {
          if (previousDay !== w.dayCount) advanceRelations(realmRef.current, w);
          if (previousPhase !== w.crisis.active?.phase && w.crisis.active?.phase === 'response') sendRelief(realmRef.current, w);
          safePersist(w);
        }
        if (previousDay !== w.dayCount || previousPhase !== w.crisis.active?.phase || wasFocusing !== w.pomodoro.active || previousSeason !== w.season ||
            previousWeather !== w.weather || previousEra !== w.era || previousCount !== w.villagers.length) syncNativeSummary(w);
      } else if (w.miracle) {
        advanceMiracle(w, rawDt);
      }

      // A district can open during stepWorld. Compensate for the shifted
      // grid origin before painting its first frame, then ease to the new center.
      if (lastSize !== w.gridW) {
        const delta = (w.gridW - lastSize) * TILE_H / 2;
        lastSize = w.gridW;
        cam.panY += delta;
        cam.targetPanY += delta;
        if (curMode === 'wallpaper' && !touring && !followRef.current && !followPetRef.current) {
          fitCameraToUnlocked(false);
        }
        paintRevision.current++;
        safePersist(w);
      }

      // The canvas still contains the previous frame until renderer.render().
      // Capture *after* simulation detected a milestone, before the next draw.
      const history=album.current;
      const before = history && history.world===w && !sea && rendered===w && w.era!==oldEra
        ? captureCanvasFrame(cvs,{day:oldDay,era:oldEra,season:oldSeason,label:'升级前 · '+ERA_METADATA[oldEra].name}) : null;
      const ratio = backingRatio(profile, window.devicePixelRatio || 1, width, height);
      const showInteractiveUi = curMode === 'interactive' && !cinemaRef.current && !cleanRef.current;
      const hover = showInteractiveUi && !workshop.current?.aiming ? hoverRef.current : null;
      const stamp = pausedStill ? [paintRevision.current, width, height, ratio, showInteractiveUi, cam.panX, cam.panY,
        cam.zoom, sea, islandRef.current, hover?.gx, hover?.gy, hover?.tool, w.terrainVersion, w.selectedBuildingId, w.selectedVillagerId, w.selectedPetId].join('/') : '';
      if (!stamp || stamp !== pausedFrame) {
        const economy = curMode === 'wallpaper' && profile.idle <= 3;
        if (sea) {
          seaPainter.render(cvs, currentRealm, w, seaCamera, ratio, showInteractiveUi, economy, islandRef.current);
        } else {
          renderer.render(cvs, w, cam, showInteractiveUi, ratio, hover, economy);
          if (showInteractiveUi) workshop.current?.paint(cvs, ratio);
        }
        pausedFrame = stamp;
      }
      rendered=sea?undefined:w;
      if (!sea && history && history.world===w && !preview) {
        if (before) {
          const after=captureCanvasFrame(cvs,{day:w.dayCount,era:w.era,season:w.season,label:'升级后 · '+ERA_METADATA[w.era].name});
          if (after) history.add({...before,pair:before.id},{...after,pair:before.id});
        } else if (w.era!==oldEra) captureTimelapseSnapshot('迈入'+ERA_METADATA[w.era].name);
        else if (priorStage!==undefined && priorStage!==w.transition?.from) {
          const settled=w.transition?.from ?? w.era;
          const photo=captureCanvasFrame(cvs,{day:w.dayCount,season:w.season,era:settled,label:'翻新完成 · '+ERA_METADATA[settled].name});
          if (photo) history.renovated(photo);
        }
        else if (photoLabel) captureTimelapseSnapshot(photoLabel);
        if (!initialSnapTaken && history.ready) {
          initialSnapTaken=true;
          if (history.firstVisit && !history.frames.length) captureTimelapseSnapshot('初见微境');
        }
      }
      priorStage=w.transition?.from;

      hudTimer += rawDt;
      if (hudTimer >= 0.45 && modeRef.current === 'interactive' && !pausedRef.current) {
        hudTimer = 0;
        syncHudFromWorld(w);
      }

      // Explicit saves (edits, arrival, day changes) restart the interval.
      // A paused, unchanged scene has already been saved on entry.
      if (lastSave !== saveSequence.current) {
        saveTimer = 0;
        lastSave = saveSequence.current;
      }
      if (!pausedStill || savedRevision.current !== paintRevision.current) saveTimer += rawDt;
      if (saveTimer >= (curMode === 'wallpaper' ? 30 : 10)) {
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
      if (modeRef.current==='wallpaper' && !atSea.current && !followRef.current && !followPetRef.current && !worldRef.current?.wallpaperCruise) fitCameraToUnlocked(false);
      pausedFrame = '';
      refreshSchedule.current?.();
    };
    const onBeforeUnload = () => {
      if (worldRef.current) safePersist(worldRef.current);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      disposed = true;
      rendererRef.current?.onSuspend();
      trimActorCache(0);
      seaPainter.release();
      refreshSchedule.current = null;
      document.removeEventListener('visibilitychange', updateVisibility);
      clearSchedule();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('beforeunload', onBeforeUnload);
      delete window.__TERRARIUM__;
    };
  }, [
    handleSwitchTribe,
    handleSetFraming,
    setSeaStay,
    applySeaCamera,
    neighbors,
    showSea,
    seaCamera,
    seaPainter,
    captureTimelapseSnapshot,
    openAlbum,
    fitCameraToUnlocked,
    handleResetWorldNow,
    enterWallpaper,
    updatePreferences,
    setPopulationCap,
    handleExportRealm,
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
    paintRevision.current++;
    refreshSchedule.current?.();
  }, [mode, paused, hud.wallpaperQuality, hud.wallpaperFraming, wallpaperCruise, seaOpen, island, seaMode, panel]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return;
      if (e.key !== 'Escape' && (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement)) return;
      if (panel && e.key !== 'Escape' && panel !== 'studio' && panel !== 'chronicle' && panel !== 'sound') return;
      const lower = e.key.toLowerCase();
      if (cinemaRef.current && lower !== 'h') {
        if (e.key === 'Escape' || lower === 'c') toggleTour();
        return;
      }
      if (modeRef.current === 'interactive' && !panel && workshop.current?.key(e)) {
        e.preventDefault();
        return;
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(lower)) {
        pressedKeysRef.current.add(lower);
      }
      if (e.key === 'Escape') {
        if (panel) {
          setPanel(null);
          return;
        }
        if (modeRef.current === 'interactive') handleEnterWallpaperMode();
        else if (!bridge.isNativeShell) setMode('interactive');
        return;
      }
      if (modeRef.current !== 'interactive') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (lower === 'c' && !atSea.current) {
        toggleTour();
      } else if (lower === 'h') {
        handleEnterWallpaperMode();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      drawing.current = dragStateRef.current.active = false;
      workshop.current?.cancel();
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
  }, [bridge.isNativeShell, togglePause, toggleTour, handleEnterWallpaperMode, panel]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive') return;
    if (followRef.current) setFollowingVillagerId(null);
    if (followPetRef.current) setFollowingPetId(null);
    const canvas = canvasRef.current;
    const cam = cameraRef.current;
    if (seaOpen && canvas) {
      const rect = canvas.getBoundingClientRect();
      setSeaMode('free');
      seaCamera.zoomBy(Math.exp(-Math.max(-.22, Math.min(.22, e.deltaY * .005))),
        e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    const oldZoom = cam.targetZoom;
    const factor = e.deltaY > 0 ? 0.9 : 1.11;
    const floor = oldZoom * factor < .45 && canvas && worldRef.current
      ? Math.min(.45, computeFitCameraForUnlocked(canvas.clientWidth, canvas.clientHeight, worldRef.current).zoom)
      : .45;
    const nextZoom = Math.max(floor, Math.min(2.8, oldZoom * factor));
    if (canvas && nextZoom !== oldZoom) {
      // Anchor zoom directly under the user's cursor!
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width * 0.5;
      const my = e.clientY - rect.top - rect.height * 0.52;
      const isoX = mx / oldZoom - cam.targetPanX;
      const isoY = my / oldZoom - cam.targetPanY;
      cam.targetPanX = Math.max(-1580, Math.min(1580, mx / nextZoom - isoX));
      cam.targetPanY = Math.max(-1100, Math.min(1100, my / nextZoom - isoY));
    }
    cam.targetZoom = nextZoom;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive') return;
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    drawing.current = !seaOpen && !e.altKey && !!workshop.current?.pointer('down', e.clientX-rect.left,e.clientY-rect.top);
    if (drawing.current) {
      dragStateRef.current.active = false;
      setFollowingVillagerId(null);
      setFollowingPetId(null);
      hoverRef.current = null;
      return;
    }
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
    if (seaOpen) {
      const drag = dragStateRef.current;
      if (drag.active) {
        const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
        if (drag.moved || Math.hypot(dx, dy) > 5) {
          drag.moved = true;
          drag.startX = e.clientX;
          drag.startY = e.clientY;
          seaCamera.pan(dx, dy);
          setSeaMode('free');
        }
      }
      return;
    }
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
        cam.targetPanX = Math.max(-1580, Math.min(1580, dragStateRef.current.origPanX + dx / cam.zoom));
        cam.targetPanY = Math.max(-1100, Math.min(1100, dragStateRef.current.origPanY + dy / cam.zoom));
      }
      return;
    }

    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    if (workshop.current?.pointer('move',mx,my) || cleanRef.current) {
      hoverRef.current = null;
      return;
    }
    const tool = 'inspect';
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
  };

  const handlePointerLeave = () => {
    if (!drawing.current) workshop.current?.cancel();
    hoverRef.current = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (cinemaRef.current || mode !== 'interactive' || workshop.current?.aiming || cleanRef.current) return;
    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const rect = canvas.getBoundingClientRect();
    if (seaOpen) {
      const id = seaPainter.pick(seaCamera, { x: e.clientX - rect.left, y: e.clientY - rect.top });
      if (id) { seaCamera.enter(id); setSeaMode(seaCamera.mode); }
      return;
    }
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
    if (!e.isPrimary) return;
    if (drawing.current) {
      drawing.current = false;
      const rect = e.currentTarget.getBoundingClientRect();
      workshop.current?.pointer('up',e.clientX-rect.left,e.clientY-rect.top);
      return;
    }
    if (!dragStateRef.current.active) return;
    const wasDrag = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    if (wasDrag || cleanRef.current || e.altKey) return;

    const canvas = canvasRef.current;
    const w = worldRef.current;
    if (!canvas || !w) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    if (seaOpen) {
      const ship = pickVessel(seaCamera, { x: clickX, y: clickY }, realmRef.current?.voyages);
      if (ship) { followShip(ship); return; }
      const id = seaPainter.pick(seaCamera, { x: clickX, y: clickY });
      if (id) { seaCamera.stop(); setSeaMode('free'); setIsland(id); }
      return;
    }
    const subject = pickSubject(w, cameraRef.current, rect.width, rect.height, clickX, clickY);
    const hit = subject ?? screenToGrid(
      clickX,
      clickY,
      cameraRef.current,
      rect.width,
      rect.height,
      w,
    );
    if (!hit) return;

    applyWorldTool(w, 'inspect', hit.gx, hit.gy, subject?.id);
    syncHudFromWorld(w);
  };

  const takePhoto = () => {
    const cvs = canvasRef.current, w = worldRef.current;
    if (!cvs || !w || !rendererRef.current) return;
    rendererRef.current.render(cvs,w,cameraRef.current,false,2,null);
    exportDataUrlFile(cvs.toDataURL('image/png'), `tiny-terrarium-${w.tribeId}-day${w.dayCount}.png`);
    paintRevision.current++;
    soundEngine.playPlop(660);
  };

  const handleExportBottle = () => {
    const w = worldRef.current;
    if (w) void exportFile(createBottleBlob(w, `时代${w.era}微境群岛`), `tiny-terrarium-day-${w.dayCount}.terrarium`);
  };

  const showLocalWorld = (w: WorldState) => {
    showSea(null);
    worldRef.current = w;
    openAlbum(w);
    setConfirmReset(false);
    setFollowingVillagerId(null);
    setFollowingPetId(null);
    setPanel(null);
    fitCameraToUnlocked(true);
    syncHudFromWorld(w);
    syncNativeSummary(w);
  };

  const handleRemoveTribe = (id: string): boolean => {
    const realm = realmRef.current, current = worldRef.current;
    if (!realm || !current || ownWorldBackupRef.current || protectedSave.current ||
        window.__DISK_STORE__ === 'secondary') return false;

    neighbors.pause(realm, pausedRef.current);
    const next = removeTribeFromRealm(realm, current, id);
    if (!next) return false;
    // A native checkpoint backs up the preceding disk snapshot. Include the
    // latest local edits in it before sending the reduced realm to the writer.
    if (window.__DISK_STORE__ === 'primary' && !writeRealm(realm, current, !!preview)) return false;
    if (realm.seaView) next.realm.seaView = reframeAfterRemoval(realm.seaView, realm.tribes, id);
    if (!writeRealm(next.realm, next.world, !!preview, true)) return false;

    realmRef.current = next.realm;
    neighbors.pause(next.realm, pausedRef.current);
    setRealmTribes(next.realm.tribes.map(({ worldJson: _omit, ...meta }) => meta));
    setSaveNotice('');
    setIsland(selected => selected === id ? next.realm.activeTribeId : selected);
    if (next.world !== current) {
      setSelectedVillager(null);
      setSelectedPet(null);
      setSelectedBuilding(null);
      showLocalWorld(next.world);
    } else {
      const canvas = canvasRef.current;
      if (atSea.current && canvas) {
        const view = reframeAfterRemoval(seaCamera.save(), realm.tribes, id);
        seaCamera.layout(next.realm.tribes, canvas.clientWidth, canvas.clientHeight);
        seaCamera.restore(view);
        setSeaMode(seaCamera.mode);
      }
      syncNativeSummary(current);
      paintRevision.current++;
      refreshSchedule.current?.();
    }
    return true;
  };

  const updateSeaBookmarks = (action: 'add' | 'remove', value: string) => {
    const realm = realmRef.current, w = worldRef.current;
    if (!realm || !w || ownWorldBackupRef.current || protectedSave.current) return false;
    const previous = realm.seaBookmarks ?? [];
    if (action === 'add' && (previous.length >= BOOKMARK_LIMIT || !value.trim())) return false;
    const saved: SeaBookmark[] = action === 'add'
      ? [...previous, { id: nextId('view'), name: value.trim().slice(0, 20), shot: seaCamera.snapshot() }]
      : previous.filter(b => b.id !== value);
    realm.seaBookmarks = saved;
    if (!safePersist(w)) {
      realm.seaBookmarks = previous;
      return false;
    }
    syncNativeSummary(w);
    return true;
  };

  const handleImportBottle = (text: string, kind: 'guest' | 'replace' | 'realm', source: WorldState) => {
    if (worldRef.current !== source) return false;
    if (kind === 'realm') {
      if (ownWorldBackupRef.current) return false;
      const restored = hydrateRealmFromJson(text);
      if (!restored || JSON.parse(text).version !== 4) return false;
      realmRef.current = restored.realm;
      protectedSave.current = false;
      showLocalWorld(restored.activeWorld);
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
      showLocalWorld(parsed.world);
    } else {
      if (ownWorldBackupRef.current || protectedSave.current) return false;
      if (usesPort(realmRef.current?.voyages, source.tribeId) ||
          realmRef.current?.voyages?.some(s => s.passenger && parsed.world.villagers.some(v => v.id === s.passenger!.id))) {
        setSaveNotice('有相关航船在途，请等抵港后再替换。');
        return false;
      }
      const { tribeId, tribeName, tribeEmblem, tribeColor, tribeMotto } = source;
      Object.assign(parsed.world, { tribeId, tribeName, tribeEmblem, tribeColor, tribeMotto });
      // A replacement village cannot inherit the former occupants' alliances.
      const realm = realmRef.current;
      if (realm?.routes) realm.routes = realm.routes.filter(r => r.a !== tribeId && r.b !== tribeId);
      showLocalWorld(parsed.world);
      safePersist(parsed.world, true);
    }
    return true;
  };

  const handleExitGuestMode = () => {
    const own = ownWorldBackupRef.current;
    if (!own) return;
    ownWorldBackupRef.current = null;
    setGuestTownName(null);
    showLocalWorld(own);
  };

  return (
    <div className="terrarium-root">
      {saveNotice && <div role="alert" className="guest-banner save-notice">{saveNotice}</div>}
      <canvas
        ref={canvasRef}
        className={`terrarium-canvas ${mode === 'wallpaper' ? 'cursor-wallpaper' : aiming ? 'cursor-action' : 'cursor-observe'}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          drawing.current = dragStateRef.current.active = false;
          workshop.current?.cancel();
        }}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
      />

      {mode === 'interactive' && seaOpen && !panel && <SeaHud
        tribes={realmTribes.map(t => t.id === realmRef.current?.activeTribeId ? {
          ...t, dayCount: hud.dayCount, era: hud.activeTribeEra, villagerCount: hud.villagerCount, petCount: hud.petCount,
        } : t)}
        active={realmRef.current!.activeTribeId} selected={island} routes={realmRef.current?.routes}
        voyages={realmRef.current?.voyages}
        camera={seaCamera} painter={seaPainter} paused={paused}
        stay={realmRef.current?.seaStay ?? DEFAULT_STAY} onStay={setSeaStay}
        bookmarks={realmRef.current?.seaBookmarks ?? []} onBookmarks={updateSeaBookmarks}
        onChange={id => {
          setSeaMode(seaCamera.mode);
          if (id) setIsland(id);
          paintRevision.current++;
          refreshSchedule.current?.();
        }}
        onPause={togglePause}
        onPin={() => {
          if (!realmRef.current || ownWorldBackupRef.current || protectedSave.current) return;
          realmRef.current.seaView = seaCamera.save();
          if (worldRef.current) syncNativeSummary(worldRef.current);
          handleEnterWallpaperMode();
        }}
        onExit={handleEnterWallpaperMode}
        onMap={() => {
          if (seaCamera.cruise) seaCamera.pauseTour();
          else if (!seaCamera.canResume) seaCamera.stop();
          setSeaMode(seaCamera.mode);
          if (worldRef.current) safePersist(worldRef.current);
          setPanel('map');
        }}
      />}

      {mode === 'interactive' && !cinemaTour && !seaOpen && <div className={clean ? 'hud-layer studio-clean' : 'hud-layer'}>
        {worldRef.current && canvasRef.current && <Suspense fallback={null}>
          <Workshop
            key={worldRef.current.tribeId + '/' + worldRef.current.seed + '/' + !!guestTownName}
            port={workshop} world={worldRef.current} canvas={canvasRef.current} camera={cameraRef.current}
            hidden={!!panel} clean={clean} setClean={setClean} setAiming={setAiming}
            redraw={() => { paintRevision.current++; }}
            save={w => {
              if (worldRef.current !== w) return;
              syncHudFromWorld(w); syncNativeSummary(w); safePersist(w);
              refreshSchedule.current?.();
            }}
            focus={(subject,follow) => {
              const w = worldRef.current;
              if (!w) return;
              w.selectedVillagerId = w.selectedPetId = w.selectedBuildingId = null;
              setFollowingPetId(null); setFollowingVillagerId(null);
              if (subject) {
                jumpCameraToGrid(subject.gx,subject.gy,2.25);
                if ('role' in subject) {
                  w.selectedVillagerId = subject.id;
                  if (follow) {
                    followDay.current = {id:subject.id,start:w.elapsed,duration:w.timeMode==='cycle'?160:240};
                    setFollowingVillagerId(subject.id);
                  }
                } else if ('species' in subject) {
                  w.selectedPetId = subject.id;
                  if (follow) setFollowingPetId(subject.id);
                } else if ('level' in subject) w.selectedBuildingId = subject.id;
              }
              syncHudFromWorld(w);
            }}
            overview={() => fitCameraToUnlocked(false,'fit')}
            lock={handleSaveCustomWallpaperCamera} photo={takePhoto}
            frames={timelapseFrames.length} open={setPanel}
          />
        </Suspense>}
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
          paused={paused}
          speed={speed}
          muted={muted}
          wallpaperCruise={wallpaperCruise}
          cinemaTour={cinemaTour}
          studioOpen={panel === 'studio'}
          setStudioOpen={setStudioOpen}
          showSoundMixer={panel === 'sound'}
          timelapseCount={timelapseFrames.length}
          isNativeShell={bridge.isNativeShell}
          confirmReset={confirmReset}
          canReset={!guestTownName && !protectedSave.current}
          onOpenSea={!guestTownName && !protectedSave.current ? () => showSea() : undefined}
          onSelectBiome={biome => updatePreferences({ biome })}
          onCycleArchStyle={() => {
            const idx = ARCH_STYLES.indexOf(hud.archStyle);
            updatePreferences({ archStyle: ARCH_STYLES[(idx + 1) % ARCH_STYLES.length] });
          }}
          onToggleAutoSeason={() => updatePreferences({ autoSeason: !hud.autoSeason })}
          onCycleSeason={() => updatePreferences({ season: SEASONS[(SEASONS.indexOf(hud.season) + 1) % SEASONS.length] })}
          onSelectTimeMode={(tm) => handleSetTimeMode(tm)}
          onScrubTimeOfDay={(hour) => handleSetTimeMode('fixed', hour)}
          onToggleRealWeather={handleToggleRealWeather}
          onTogglePomodoro={handleTogglePomodoro}
          onOpenTimelapse={() => setPanel('timelapse')}
          onOpenAlmanac={() => setPanel('roster')}
          onOpenCrisis={() => setPanel('crisis')}
          onOpenCivic={() => setPanel('charts')}
          onOpenNewspaper={() => setPanel('newspaper')}
          onOpenPostOffice={() => {
            if (worldRef.current) {
              markAllPostcardsRead(worldRef.current);
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }
            setPanel('postOffice');
          }}
          onOpenWorldMap={() => {
            if (worldRef.current) safePersist(worldRef.current);
            setPanel('map');
          }}
          onJumpToActiveEvent={() => {
            const ev = worldRef.current?.activeEvent;
            if (ev) jumpCameraToGrid(ev.gx, ev.gy, 1.35);
          }}
          onJumpToCeremony={() => {
            const cer = worldRef.current?.ceremonies[0];
            if (cer) jumpCameraToGrid(cer.gx, cer.gy, 1.45);
          }}
          onToggleSoundMixer={() => setPanel(panel === 'sound' ? null : 'sound')}
          onTogglePause={togglePause}
          onCycleSpeed={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
          onSetPace={lifePace => updatePreferences({ lifePace })}
          onSetQuality={wallpaperQuality => updatePreferences({ wallpaperQuality })}
          onSetFraming={handleSetFraming}
          onSaveCustomCamera={handleSaveCustomWallpaperCamera}
          onToggleCruise={() => handleSetCruise(!wallpaperCruise)}
          onToggleCinemaTour={toggleTour}
          onToggleChronicle={() => setPanel('chronicle')}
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
          onCaptureWallpaperPng={takePhoto}
          onResetCamera={() => {
            setFollowingVillagerId(null);
            setFollowingPetId(null);
            fitCameraToUnlocked(false, 'fit');
          }}
          onResetWorld={handleResetButtonClick}
          onEnterWallpaperMode={handleEnterWallpaperMode}
        />

        {panel === 'sound' && (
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
            }}
            onClose={() => setPanel(null)}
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
            setPanel('map');
          }}
        />}

        <Inspector
          era={selectedVillager && worldRef.current ? residentEra(worldRef.current,selectedVillager) : hud.era}
          toolEra={worldRef.current ? localEra(worldRef.current,0) : hud.era}
          facility={selectedBuilding && worldRef.current ? facilityName(worldRef.current,selectedBuilding) : undefined}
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
          showChronicle={panel === 'chronicle'}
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
          onCloseChronicle={() => setPanel(null)}
          onDismissOfflineReport={() => {
            if (worldRef.current) worldRef.current.offlineReport = null;
            setOfflineReport(null);
          }}
        />

        {panel === 'newspaper' && worldRef.current && (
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
                setPanel(null);
              }
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onTriggerWedding={() => {
              if (!worldRef.current) return;
              const cer = hostVillageWedding(worldRef.current);
              if (!cer) {
                setTransitionBanner({title:'婚礼暂缓',sub:'暂时没有两位空闲、健康且适合结婚的成年居民。'});
                window.setTimeout(()=>setTransitionBanner(null),2100);
              } else {
                jumpCameraToGrid(cer.gx, cer.gy, 1.45);
                setPanel(null);
              }
              safePersist(worldRef.current);
              syncHudFromWorld(worldRef.current);
            }}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'postOffice' && worldRef.current && (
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
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'timelapse' && (
          <TimelapseModal
            frames={timelapseFrames}
            onCaptureNow={() => captureTimelapseSnapshot('手动留影')}
            key={worldRef.current?.tribeId}
            tribeName={worldRef.current?.tribeName ?? ''}
            warning={albumWarning}
            ready={albumReady}
            onClearAll={() => album.current?.clear()}
            onClose={() => setPanel(null)}
          />
        )}

        {almanacTab && worldRef.current && (
          <AlmanacModal
            tab={almanacTab}
            onCivic={action => {
              const w = worldRef.current;
              if (!w || protectedSave.current || ownWorldBackupRef.current) return;
              if (action.type === 'size') return setPopulationCap(w.tribeId, action.limit);
              if (action.type === 'visit') {
                const b = w.buildings.find(b => b.id === action.id);
                if (!b) return;
                setPanel(null);
                setFollowingPetId(null);
                jumpCameraToGrid(b.gx, b.gy, 1.9);
                return;
              }
              if (action.type === 'expand') extendTerritory(w);
              if (action.type === 'pause') w.society.pause = !w.society.pause;
              if (action.type === 'start') startWork(w, action.id);
              if (action.type === 'accept') takeChance(w, action.id);
              if (action.type === 'repair' && repair(w, action.id)) {
                const b = w.buildings.find(b => b.id === action.id)!;
                remember(w, 'town', `居民在你的帮助下修好了位于 ${b.gx}、${b.gy} 的旧建筑。`);
              }
              safePersist(w);
              syncHudFromWorld(w);
              syncNativeSummary(w);
            }}
            crisisActions={{
              changeMode: mode => {
                const w = worldRef.current;
                if (!w || ownWorldBackupRef.current || protectedSave.current) return;
                setWorldMode(w, mode);
                safePersist(w);
                syncHudFromWorld(w);
                syncNativeSummary(w);
              },
              visit: () => {
                const c = worldRef.current?.crisis.active;
                if (!c) return;
                setPanel(null);
                setFollowingPetId(null);
                jumpCameraToGrid(c.gx, c.gy, 1.9);
              },
              help: () => {
                const w = worldRef.current;
                if (!w?.crisis.active || w.crisis.active.relief || ownWorldBackupRef.current || protectedSave.current) return;
                triggerQuickMiracle(w, 'bless');
                safePersist(w);
                syncHudFromWorld(w);
                syncNativeSummary(w);
              },
            }}
            setTab={setPanel}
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
            onClose={() => setPanel(null)}
          />
        )}
      </div>}

      {mode === 'interactive' && !cinemaTour && panel === 'map' && <div className="hud-layer">
          <WorldMapModal
            tribes={realmTribes}
            initialPartner={seaOpen ? island : undefined}
            onOpenSea={!guestTownName && !protectedSave.current ? () => showSea() : undefined}
            activeTribeId={realmRef.current?.activeTribeId ?? 'tribe_qinglan'}
            onSwitchTribe={handleSwitchTribe}
            relations={realmRef.current?.routes}
            voyages={realmRef.current?.voyages}
            onFollow={followShip}
            stayLocal={!!worldRef.current?.society.stayLocal}
            onStayLocal={stay => {
              const w = worldRef.current;
              if (!w || ownWorldBackupRef.current || protectedSave.current) return;
              w.society.stayLocal = stay;
              safePersist(w);
              syncHudFromWorld(w);
            }}
            onExchange={guestTownName || protectedSave.current || window.__DISK_STORE__ === 'secondary' ? undefined : (id, action) => {
              const w = worldRef.current, realm = realmRef.current;
              if (!w || !realm || ownWorldBackupRef.current || protectedSave.current) return '请先返回自己的部落。';
              const result = action ? visit(realm, w, id, action) : exchangeGoods(realm, w, id);
              syncNativeSummary(w);
              safePersist(w);
              syncHudFromWorld(w);
              return result;
            }}
            onRemoveTribe={guestTownName || protectedSave.current || window.__DISK_STORE__ === 'secondary'
              ? undefined : handleRemoveTribe}
            onDiscoverTribe={guestTownName || protectedSave.current ? undefined : handleDiscoverTribe}
            onClose={() => setPanel(null)}
          />
      </div>}

      {!clean && transitionBanner && (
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
