import { qualities } from '../engine/cadence';
import { lifePaces } from '../world/lifeClock';
import { useEffect, useRef } from 'react';
import {
  BookOpen,
  Camera,
  Clock,
  CloudRain,
  CloudSun,
  Compass,
  FastForward,
  Film,
  Flower2,
  Hammer,
  HeartPulse,
  Landmark,
  Lock,
  Mail,
  Maximize2,
  Monitor,
  Newspaper,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Sun,
  Timer,
  Trees,
  UserPlus,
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
  type ToolType,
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
}

interface ToolbarProps {
  hud: HudSnapshot;
  activeTool: ToolType;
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
  onSelectTool: (tool: ToolType) => void;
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
  onOpenNewspaper: () => void;
  onOpenPostOffice: () => void;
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

const TOOLS: Array<{
  id: ToolType;
  label: string;
  hint: string;
  key: string;
  icon: typeof Compass;
}> = [
  {
    id: 'inspect',
    label: '观察档案',
    hint: '点居民/宠物看档案 · 双击平滑特写跟随 · 滚轮以光标为中心缩放 · WASD/拖拽漫游群岛',
    key: '1',
    icon: Compass,
  },
  {
    id: 'bless_growth',
    label: '生机赐福',
    hint: '种树或草药、扑灭树火、温柔加速附近工地的协作建造',
    key: '2',
    icon: Sprout,
  },
  {
    id: 'heal_bless',
    label: '治愈护佑',
    hint: '撒下绿光治愈附近生病或负伤的居民，并温和驱散闯入小镇的野兽',
    key: '3',
    icon: HeartPulse,
  },
  {
    id: 'pave_road',
    label: '园丁铺路',
    hint: '点陆地亲手铺设石板路（再点拆除）· 点河面直接亲手架起一座石拱桥！',
    key: '4',
    icon: Hammer,
  },
  {
    id: 'garden_park',
    label: '私家花海',
    hint: '把草地划定为永久受保护的樱花薰衣草花海公园，居民永不铲平盖房',
    key: '5',
    icon: Flower2,
  },
  {
    id: 'rain',
    label: '呼风唤雨',
    hint: '唤来细雨扑灭林火，寒冬或雪域会下雪。再点一次放晴，非冬季白天能看见双虹',
    key: '6',
    icon: CloudRain,
  },
  {
    id: 'firework',
    label: '绽放烟花',
    hint: '在群岛夜空燃放立体烟花，全城居民停下工作欢呼庆祝',
    key: '7',
    icon: Sparkles,
  },
  {
    id: 'invite',
    label: '邀请旅人',
    hint: '点击任意已解锁陆地，吸引一位新旅人定居小镇',
    key: '8',
    icon: UserPlus,
  },
  {
    id: 'meteor',
    label: '星辉流星',
    hint: '降下一颗星辉流星，落地后留下珍稀星辉水晶（助力云端奇观）',
    key: '9',
    icon: Orbit,
  },
];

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
  activeTool,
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
  onSelectTool,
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
  onOpenNewspaper,
  onOpenPostOffice,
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
  const activeMeta = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];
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
        <div className="glass-pill">
          <button
            type="button"
            className="era-pill era-pill-btn"
            onClick={onOpenWorldMap}
            title="点击打开「微境大世界版图」，切换查看其他完全独立的部落世界！"
          >
            {hud.activeTribeEmblem} {hud.activeTribeName} · 时代 {hud.activeTribeEra} {ERA_METADATA[hud.activeTribeEra].name} ▾
          </button>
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
          <span className="stat-chip muted">D{hud.dayCount}</span>
          <span className="stat-divider" />
          <span
            className="stat-chip"
            title={`已解锁 ${hud.unlockedZoneCount}/5 岛 · 木 ${hud.wood} / 石 ${hud.stone} / 粮 ${hud.food} / 药 ${hud.herbs} / 晶 ${hud.crystal}`}
          >
            {hud.villagerCount}人 · {hud.petCount}宠
          </span>
          <span
            className="stat-chip muted hud-res-chip"
            title={`木材 ${hud.wood} · 石料 ${hud.stone} · 粮食 ${hud.food} · 草药 ${hud.herbs} · 星晶 ${hud.crystal}`}
          >
            木{hud.wood} 石{hud.stone} 粮{hud.food}
          </span>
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
          {hud.festivalName && <span className="alert-pill fest">✨ {hud.festivalName}</span>}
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
            巡游
          </button>

          <span className="stat-divider" />

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenNewspaper}
            title="《微境社区早报》：查看各小区邻里八卦、社区评比与猫狗萌宠趣闻"
          >
            <Newspaper size={13} />
            早报
          </button>

          <button
            type="button"
            className={`icon-btn mail-btn ${hud.unreadPostcards > 0 ? 'active' : ''}`}
            onClick={onOpenPostOffice}
            title={`微境邮局与藏馆：查看居民寄来的明信片并回信（已收集 ${hud.relicCount}/16 件奇物）`}
          >
            <Mail size={13} />
            邮局
            {hud.unreadPostcards > 0 && <span className="unread-dot">{hud.unreadPostcards}</span>}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenAlmanac}
            title="小镇年鉴：居民花名册改名授勋、家族血脉树、兴衰曲线与漂流瓶分享"
          >
            <Users size={13} />
            年鉴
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
            {hud.pomodoroActive ? hud.pomodoroText : '专注'}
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
                  title="完整呈现群岛全景与外海灯塔航线"
                >
                  全景群岛
                </button>
                <button
                  type="button"
                  aria-pressed={!wallpaperCruise && hud.wallpaperFraming === 'immersive'}
                  className={`icon-btn ${!wallpaperCruise && hud.wallpaperFraming === 'immersive' ? 'active' : ''}`}
                  onClick={() => onSetFraming('immersive')}
                  title="放大主岛铺满屏幕约 85%，减少四周留白，建筑与居民细节更清晰"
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

      <div className="bottom-dock-wrap">
        {hud.latestHeadline && (
          <button
            type="button"
            className="news-ticker-pill"
            onClick={onOpenNewspaper}
            title="点击展开《微境社区早报》看全部小区八卦"
          >
            <Newspaper size={12} color="#f0c574" />
            <span>{hud.latestHeadline}</span>
          </button>
        )}
        <div className="tool-hint">{activeMeta.hint}</div>
        <div className="tool-dock">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                className={`tool-btn ${activeTool === tool.id ? 'active' : ''}`}
                onClick={() => onSelectTool(tool.id)}
              >
                <span className="tool-key">{tool.key}</span>
                <Icon size={17} />
                <span className="tool-btn-label">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
