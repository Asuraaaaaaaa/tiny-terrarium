import { qualities } from '../engine/cadence';
import { lifePaces } from '../world/lifeClock';
import { useEffect, useRef } from 'react';
import {
  BookOpen,
  Camera,
  Clock,
  CloudSun,
  FastForward,
  Film,
  Landmark,
  Lock,
  Mail,
  Maximize2,
  Monitor,
  Newspaper,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trees,
  Users,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ERA_METADATA,
  SEASON_LABEL,
  type ArchStyle,
  type BiomeType,
  type EraId,
  type SeasonType,
  type TimeMode,
  type LifePace,
  type WallpaperQuality,
  type WallpaperFraming,
  type WeatherType,
} from '../world/types';

export interface HudSnapshot {
  clock: string;
  timeOfDay: number;
  dayCount: number;
  era: EraId;
  season: SeasonType;
  autoSeason: boolean;
  biome: BiomeType;
  archStyle: ArchStyle;
  timeMode: TimeMode;
  lifePace: LifePace;
  wallpaperQuality: WallpaperQuality;
  wallpaperFraming: WallpaperFraming;
  hasCustomCamera: boolean;
  weather: WeatherType;
  syncRealWeather: boolean;
  liveWeatherBadge: string | null;
  pomodoroActive: boolean;
  pomodoroText: string;
  villagerCount: number;
  petCount: number;
  sickCount: number;
  beastCount: number;
  unlockedZoneCount: number;
  activeTribeName: string;
  activeTribeEmblem: string;
  activeTribeEra: EraId;
  activeCeremonyTitle: string | null;
  latestHeadline: string | null;
  activeEventTitle: string | null;
  unreadPostcards: number;
  relicCount: number;
  wood: number;
  stone: number;
  food: number;
  herbs: number;
  crystal: number;
  festivalName: string | null;
  incidentLabel: string | null;
  chanceLabel: string | null;
}

interface ToolbarProps {
  hud: HudSnapshot;
  paused: boolean;
  speed: 1 | 2 | 4;
  muted: boolean;
  wallpaperCruise: boolean;
  cinemaTour: boolean;
  studioOpen: boolean;
  setStudioOpen: (open: boolean) => void;
  showSoundMixer: boolean;
  timelapseCount: number;
  isNativeShell: boolean;
  confirmReset: boolean;
  canReset: boolean;
  onSelectBiome: (biome: BiomeType) => void;
  onCycleArchStyle: () => void;
  onCycleSeason: () => void;
  onToggleAutoSeason: () => void;
  onSelectTimeMode: (mode: TimeMode) => void;
  onScrubTimeOfDay: (hour: number) => void;
  onToggleRealWeather: () => void;
  onTogglePomodoro: () => void;
  onOpenTimelapse: () => void;
  onOpenAlmanac: () => void;
  onOpenCivic: () => void;
  onOpenCrisis: () => void;
  onOpenNewspaper: () => void;
  onOpenPostOffice: () => void;
  onOpenSea?: () => void;
  onOpenWorldMap: () => void;
  onJumpToActiveEvent: () => void;
  onJumpToCeremony: () => void;
  onToggleSoundMixer: () => void;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onToggleCruise: () => void;
  onSetPace: (value: LifePace) => void;
  onSetQuality: (value: WallpaperQuality) => void;
  onSetFraming: (value: WallpaperFraming) => void;
  onSaveCustomCamera: () => void;
  onToggleCinemaTour: () => void;
  onToggleChronicle: () => void;
  onPruneRoads: () => void;
  onCaptureWallpaperPng: () => void;
  onResetCamera: () => void;
  onResetWorld: () => void;
  onEnterWallpaperMode: () => void;
}

const BIOMES: Array<{ id: BiomeType; label: string }> = [
  { id: 'meadow', label: '绿洲' },
  { id: 'sakura', label: '樱谷' },
  { id: 'alpine', label: '雪林' },
];

const STYLE_LABEL: Record<ArchStyle, string> = {
  mixed: '混搭群岛',
  oriental: '东方飞檐',
  euro: '欧式蒸汽',
  nordic: '北欧木构',
};

export function Toolbar({
  hud,
  paused,
  speed,
  muted,
  wallpaperCruise,
  cinemaTour,
  studioOpen,
  setStudioOpen,
  showSoundMixer,
  timelapseCount,
  isNativeShell,
  confirmReset,
  canReset,
  onSelectBiome,
  onCycleArchStyle,
  onCycleSeason,
  onToggleAutoSeason,
  onSelectTimeMode,
  onScrubTimeOfDay,
  onToggleRealWeather,
  onTogglePomodoro,
  onOpenTimelapse,
  onOpenAlmanac,
  onOpenCivic,
  onOpenCrisis,
  onOpenNewspaper,
  onOpenPostOffice,
  onOpenSea,
  onOpenWorldMap,
  onJumpToActiveEvent,
  onJumpToCeremony,
  onToggleSoundMixer,
  onTogglePause,
  onCycleSpeed,
  onToggleCruise,
  onSetPace,
  onSetQuality,
  onSetFraming,
  onSaveCustomCamera,
  onToggleCinemaTour,
  onToggleChronicle,
  onPruneRoads,
  onCaptureWallpaperPng,
  onResetCamera,
  onResetWorld,
  onEnterWallpaperMode,
}: ToolbarProps) {
  const studioRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!studioOpen) return;
    const onDown = (e: PointerEvent) => {
      if (studioRef.current && !studioRef.current.contains(e.target as Node)) {
        setStudioOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [studioOpen, setStudioOpen]);

  return (
    <>
      <div className="top-bar">
        <div className="glass-pill top-status-pill">
          <button
            type="button"
            className="era-pill era-pill-btn"
            onClick={onOpenWorldMap}
            title="部落往来、贸易、探索与切换"
          >
            <span className="era-tribe-name">{hud.activeTribeEmblem} {hud.activeTribeName}</span>
            <span className="era-level-part"> · 时代 {hud.activeTribeEra}</span>
            <span className="era-name-suffix"> {ERA_METADATA[hud.activeTribeEra].name}</span>
            {' ▾'}
          </button>
          {onOpenSea && <button type="button" className="icon-btn open-sea" onClick={onOpenSea}
            title="在同一片海上查看所有已发现的部落">群岛<span className="sea-label-suffix">全景</span></button>}
          <button
            type="button"
            className="icon-btn season-btn"
            onClick={onCycleSeason}
            title={hud.autoSeason ? '点击切换季节，四季自动轮换中' : '季节已固定，点击切换，可在景致里恢复自动轮换'}
          >
            {!hud.autoSeason && <Lock size={11} />}
            {SEASON_LABEL[hud.season]}
          </button>
          <span
            className="stat-chip"
            title={
              hud.timeMode === 'realtime'
                ? '光影跟随本机真实时间'
                : hud.timeMode === 'fixed'
                  ? `光影已锁定在 ${hud.clock}（居民生活照常进行）`
                  : '光影正在加速昼夜流转'
            }
          >
            {hud.timeMode === 'fixed' ? <Lock size={12} color="#f5cf84" /> : <Sun size={13} color="#e5b567" />}
            <strong>{hud.clock}</strong>
          </span>
          <span className="stat-chip muted hud-day-chip">D{hud.dayCount}</span>
          <span className="stat-divider" />
          <span
            className="stat-chip"
            title={`已解锁 ${hud.unlockedZoneCount}/5 岛 · ${hud.villagerCount}人 ${hud.petCount}宠 · 木 ${hud.wood} / 石 ${hud.stone} / 粮 ${hud.food} / 药 ${hud.herbs} / 晶 ${hud.crystal}`}
          >
            {hud.villagerCount}人<span className="hud-pet-part"> · {hud.petCount}宠</span>
          </span>
          <span
            className="stat-chip muted hud-res-chip"
            title={`木材 ${hud.wood} · 石料 ${hud.stone} · 粮食 ${hud.food} · 草药 ${hud.herbs} · 星晶 ${hud.crystal}`}
          >
            木{hud.wood} 石{hud.stone} 粮{hud.food}
          </span>
          {!hud.incidentLabel && hud.chanceLabel && <button type="button" className="alert-pill chance"
            onClick={onOpenCivic} title="查看机遇与长期工程">✦ {hud.chanceLabel}</button>}
          {hud.incidentLabel && <button type="button" className="alert-pill incident"
            onClick={onOpenCrisis} title="查看灾情、支援居民或前往现场">{hud.incidentLabel}</button>}
          {hud.sickCount > 0 && <span className="alert-pill sick">🤒 {hud.sickCount}</span>}
          {hud.beastCount > 0 && <span className="alert-pill beast">🐺 警报</span>}
          {hud.activeCeremonyTitle && (
            <button
              type="button"
              className="alert-pill ceremony-live"
              onClick={onJumpToCeremony}
              title="点击飞镜观礼！"
            >
              💐 {hud.activeCeremonyTitle}
            </button>
          )}
          {hud.activeEventTitle && (
            <button
              type="button"
              className="alert-pill event-live"
              onClick={onJumpToActiveEvent}
              title="点击飞镜直达社区夜生活现场！"
            >
              🎉 {hud.activeEventTitle}
            </button>
          )}
          {!hud.incidentLabel && !hud.chanceLabel && hud.festivalName && <span className="alert-pill fest">✨ {hud.festivalName}</span>}
        </div>

        <div className="glass-pill top-controls-pill" ref={studioRef}>
          <button type="button" className="icon-btn" onClick={onTogglePause} title="暂停 / 继续 (Space)">
            {paused ? <Play size={13} /> : <Pause size={13} />}
          </button>

          <button
            type="button"
            className={`icon-btn ${speed > 1 ? 'active' : ''}`}
            onClick={onCycleSpeed}
            title="切换 1x / 2x / 4x 推演倍速"
          >
            <FastForward size={13} />
            {speed}x
          </button>

          <button
            type="button"
            className={`icon-btn ${cinemaTour ? 'active' : ''}`}
            onClick={onToggleCinemaTour}
            title="电影巡游（纯享屏保：隐藏全部 UI 慢镜巡览全岛，按 C / Esc 退出）"
          >
            <Sparkles size={13} />
            <span className="btn-label">巡游</span>
          </button>

          <span className="stat-divider" />

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenNewspaper}
            title="《微境社区早报》：查看各小区邻里八卦、社区评比与猫狗萌宠趣闻"
          >
            <Newspaper size={13} />
            <span className="btn-label">早报</span>
          </button>

          <button
            type="button"
            className={`icon-btn mail-btn ${hud.unreadPostcards > 0 ? 'active' : ''}`}
            onClick={onOpenPostOffice}
            title={`微境邮局与藏馆：查看居民寄来的明信片并回信（已收集 ${hud.relicCount}/16 件奇物）`}
          >
            <Mail size={13} />
            <span className="btn-label">邮局</span>
            {hud.unreadPostcards > 0 && <span className="unread-dot">{hud.unreadPostcards}</span>}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenAlmanac}
            title="小镇年鉴：居民花名册改名授勋、家族血脉树、兴衰曲线、部落风云与漂流瓶分享"
          >
            <Users size={13} />
            <span className="btn-label">年鉴</span>
          </button>

          <button
            type="button"
            className={`icon-btn ${!muted || showSoundMixer ? 'active' : ''}`}
            onClick={onToggleSoundMixer}
            title="自然环境声景混音台"
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>

          <button
            type="button"
            className={`icon-btn ${hud.pomodoroActive ? 'active' : ''}`}
            onClick={onTogglePomodoro}
            title={hud.pomodoroActive ? '结束本轮专注并清零计时' : '开始 25 分钟专注，居民施工加速，完成后全镇放烟花'}
          >
            <Timer size={13} />
            {hud.pomodoroActive ? hud.pomodoroText : <span className="btn-label">专注</span>}
          </button>

          <span className="stat-divider" />

          <button
            type="button"
            className={`icon-btn ${studioOpen ? 'active' : ''}`}
            onClick={() => setStudioOpen(!studioOpen)}
            title="展开景致、镜头与微境工坊设定"
          >
            <SlidersHorizontal size={13} />
            景致 ▾
          </button>

          {studioOpen && (
            <div className="studio-popover">
              <div className="studio-section-title">地貌与建筑美学</div>
              <div className="studio-row">
                {BIOMES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`icon-btn ${hud.biome === b.id ? 'active' : ''}`}
                    onClick={() => onSelectBiome(b.id)}
                  >
                    {b.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="icon-btn active"
                  onClick={onCycleArchStyle}
                  title="切换文明建筑美学流派"
                >
                  <Landmark size={12} />
                  {STYLE_LABEL[hud.archStyle]}
                </button>
              </div>

              <div className="studio-section-title">
                晨昏光影时刻（{hud.clock} · {hud.timeMode === 'realtime' ? '跟随真实' : hud.timeMode === 'fixed' ? '已固定' : '昼夜流转'}）
              </div>
              <div className="time-scrubber-box">
                <div className="studio-row">
                  <button
                    type="button"
                    className={`icon-btn ${hud.timeMode === 'realtime' ? 'active' : ''}`}
                    onClick={() => onSelectTimeMode('realtime')}
                    title="让天色与光影自动同步本机真实时间"
                  >
                    <Clock size={12} />
                    跟随真实
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${hud.timeMode === 'fixed' ? 'active' : ''}`}
                    onClick={() => onSelectTimeMode('fixed')}
                    title="锁定在当前最喜欢的光影时刻，居民与季节照常演进"
                  >
                    <Lock size={12} />
                    固定此刻
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${hud.timeMode === 'cycle' ? 'active' : ''}`}
                    onClick={() => onSelectTimeMode('cycle')}
                    title="快速循环体验日出日落与万家灯火"
                  >
                    <Sun size={12} />
                    昼夜流转
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={23.9}
                  step={0.1}
                  value={Number(hud.timeOfDay.toFixed(1))}
                  onChange={(e) => onScrubTimeOfDay(parseFloat(e.target.value))}
                  className="time-range-input"
                  aria-label="拖动锁定喜欢的光影时刻"
                />
                <div className="studio-row">
                  <button type="button" className="icon-btn" onClick={() => onScrubTimeOfDay(6.9)} title="固定为清晨微雾时刻">🌅 晨雾</button>
                  <button type="button" className="icon-btn" onClick={() => onScrubTimeOfDay(12.4)} title="固定为通透明媚正午">☀️ 晴午</button>
                  <button type="button" className="icon-btn" onClick={() => onScrubTimeOfDay(18.1)} title="固定为金色晚霞时刻">🌇 晚霞</button>
                  <button type="button" className="icon-btn" onClick={() => onScrubTimeOfDay(21.4)} title="固定为万家灯火夜景">🌌 灯夜</button>
                </div>
              </div>

              <div className="studio-section-title">居民成长 · 当前部落</div>
              <div className="studio-row choice-row">
                {(Object.keys(lifePaces) as LifePace[]).map(key => (
                  <button key={key} type="button" aria-pressed={hud.lifePace === key}
                    className={`icon-btn ${hud.lifePace === key ? 'active' : ''}`}
                    onClick={() => onSetPace(key)}>{lifePaces[key].label}</button>
                ))}
              </div>
              <div className="choice-note">{lifePaces[hud.lifePace].description}</div>
              <button className="icon-btn" type="button" onClick={onOpenCrisis}>部落风云 · 灾害与演化模式</button>
              <div className="studio-section-title">壁纸画质 · 当前部落</div>
              <div className="studio-row choice-row">
                {(Object.keys(qualities) as WallpaperQuality[]).map(key => (
                  <button key={key} type="button" aria-pressed={hud.wallpaperQuality === key}
                    className={`icon-btn ${hud.wallpaperQuality === key ? 'active' : ''}`}
                    onClick={() => onSetQuality(key)}>{qualities[key].label}</button>
                ))}
              </div>
              <div className="choice-note">{qualities[hud.wallpaperQuality].description}</div>

              <div className="studio-section-title">壁纸构图 · 当前部落</div>
              <div className="studio-row choice-row">
                <button
                  type="button"
                  aria-pressed={!wallpaperCruise && hud.wallpaperFraming === 'overview'}
                  className={`icon-btn ${!wallpaperCruise && hud.wallpaperFraming === 'overview' ? 'active' : ''}`}
                  onClick={() => onSetFraming('overview')}
                  title="扩建时只移动画面中心，人物、建筑和树木保持原来的大小"
                >
                  固定比例
                </button>
                <button
                  type="button"
                  aria-pressed={!wallpaperCruise && hud.wallpaperFraming === 'fit'}
                  className={`icon-btn ${!wallpaperCruise && hud.wallpaperFraming === 'fit' ? 'active' : ''}`}
                  onClick={() => onSetFraming('fit')}
                  title="按已开拓的范围自动缩放，让整座岛都能看见"
                >
                  单岛全景
                </button>
                <button
                  type="button"
                  aria-pressed={!wallpaperCruise && hud.wallpaperFraming === 'immersive'}
                  className={`icon-btn ${!wallpaperCruise && hud.wallpaperFraming === 'immersive' ? 'active' : ''}`}
                  onClick={() => onSetFraming('immersive')}
                  title="拉近镜头看村落中心，扩建时保持近景比例"
                >
                  满屏沉浸
                </button>
                <button
                  type="button"
                  aria-pressed={!wallpaperCruise && hud.wallpaperFraming === 'custom'}
                  className={`icon-btn ${!wallpaperCruise && hud.wallpaperFraming === 'custom' ? 'active' : ''}`}
                  onClick={() => onSetFraming('custom')}
                  title={hud.hasCustomCamera ? '切换到你保存的自定义桌面机位' : '将当前视图存为自定义壁纸机位'}
                >
                  自定义
                </button>
              </div>
              <div className="studio-row">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onSaveCustomCamera}
                  title="把当前拖拽/缩放到的局部美景锁定为桌面壁纸默认构图"
                >
                  📌 设当前视角为壁纸
                </button>
                <button
                  type="button"
                  className={`icon-btn ${wallpaperCruise ? 'active' : ''}`}
                  onClick={onToggleCruise}
                >
                  <Video size={12} />
                  壁纸航拍
                </button>
              </div>

              <div className="studio-section-title">四季与天气</div>
              <div className="studio-row">
                <button type="button" className={`icon-btn ${hud.autoSeason ? 'active' : ''}`}
                  aria-pressed={hud.autoSeason} onClick={onToggleAutoSeason}>
                  四季轮换
                </button>
                <button
                  type="button"
                  className={`icon-btn ${hud.syncRealWeather ? 'active' : ''}`}
                  onClick={onToggleRealWeather}
                >
                  <CloudSun size={12} />
                  {hud.syncRealWeather && hud.liveWeatherBadge ? hud.liveWeatherBadge : '现实天气'}
                </button>
              </div>

              <div className="studio-section-title">记录、整理与视图</div>
              <div className="studio-row">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    onCaptureWallpaperPng();
                    setStudioOpen(false);
                  }}
                >
                  <Camera size={12} />
                  高清拍照
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    onPruneRoads();
                    setStudioOpen(false);
                  }}
                  title="收回多余环路和空地支路，保留桥梁、建筑入口和手动铺设的新道路"
                >
                  <Trees size={12} />
                  整理街巷
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    onOpenTimelapse();
                    setStudioOpen(false);
                  }}
                >
                  <Film size={12} />
                  延时({timelapseCount})
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    onToggleChronicle();
                    setStudioOpen(false);
                  }}
                >
                  <BookOpen size={12} />
                  编年史
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    onResetCamera();
                    setStudioOpen(false);
                  }}
                >
                  <Maximize2 size={12} />
                  复位全景
                </button>
                <button
                  type="button"
                  className={`icon-btn ${confirmReset ? 'danger-btn' : ''}`}
                  disabled={!canReset}
                  onClick={onResetWorld}
                  title={canReset ? '重塑全新世界（需二次点击）' : '参观或存档保护期间无法重置'}
                >
                  <RotateCcw size={12} />
                  {confirmReset ? '确认重塑?' : '重塑世界'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Always-visible pinned top-right exit button so users never lose "回壁纸" on narrow screens */}
      <button
        type="button"
        className="pinned-wallpaper-exit"
        onClick={onEnterWallpaperMode}
        title="切回纯净桌面壁纸 (Esc / ⌥⇧T)"
      >
        <Monitor size={14} />
        <span>{isNativeShell ? '回壁纸' : '壁纸模式'}</span>
      </button>

    </>
  );
}
