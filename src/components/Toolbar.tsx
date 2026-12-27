import {
  BookOpen,
  Building2,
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
  Mail,
  Maximize2,
  Monitor,
  Newspaper,
  Orbit,
  Pause,
  Play,
  RotateCcw,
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
import type { UniverseMode } from '../city/cityTypes';
import {
  ERA_METADATA,
  SEASON_LABEL,
  type ArchStyle,
  type BiomeType,
  type EraId,
  type SeasonType,
  type TimeMode,
  type ToolType,
  type WeatherType,
} from '../world/types';

export interface HudSnapshot {
  clock: string;
  dayCount: number;
  era: EraId;
  season: SeasonType;
  biome: BiomeType;
  archStyle: ArchStyle;
  timeMode: TimeMode;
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
  showChronicle: boolean;
  showSoundMixer: boolean;
  timelapseCount: number;
  isNativeShell: boolean;
  confirmReset: boolean;
  onSelectTool: (tool: ToolType) => void;
  onSelectBiome: (biome: BiomeType) => void;
  onCycleArchStyle: () => void;
  onCycleSeason: () => void;
  onToggleTimeMode: () => void;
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
  onToggleCinemaTour: () => void;
  onToggleChronicle: () => void;
  onResetCamera: () => void;
  onResetWorld: () => void;
  onSwitchUniverse: (u: UniverseMode) => void;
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
    hint: '点居民看履历并可「跟随镜头」逛一天 · 点建筑看署名 · 滚轮缩放拖拽漫游群岛',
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
    hint: '切换细雨/晴天，小人们会撑起彩色小伞漫步雨中（寒冬飘雪）',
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
  showChronicle,
  showSoundMixer,
  timelapseCount,
  isNativeShell,
  confirmReset,
  onSelectTool,
  onSelectBiome,
  onCycleArchStyle,
  onCycleSeason,
  onToggleTimeMode,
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
  onToggleCinemaTour,
  onToggleChronicle,
  onResetCamera,
  onResetWorld,
  onSwitchUniverse,
  onEnterWallpaperMode,
}: ToolbarProps) {
  const activeMeta = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];

  return (
    <>
      <div className="top-bar">
        <div className="glass-pill">
          <div className="universe-switch">
            <button type="button" className="universe-seg active">
              <Trees size={12} />
              奇幻微境
            </button>
            <button
              type="button"
              className="universe-seg"
              onClick={() => onSwitchUniverse('city')}
              title="切换至独立写实微缩城市系统：北京 · 通州副中心（环球影城/湾里奥莱/太医院东区）"
            >
              <Building2 size={12} />
              现实城邦 · 通州
            </button>
          </div>
          <span className="stat-divider" />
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
            title="点击切换季节（默认自动轮换春夏秋冬）"
          >
            {SEASON_LABEL[hud.season]}
          </button>
          <span className="stat-chip">
            <Sun size={13} color="#e5b567" />
            <strong>{hud.clock}</strong>
          </span>
          <span className="stat-chip muted">D{hud.dayCount} · {hud.unlockedZoneCount}/5岛</span>
          <span className="stat-divider" />
          <span className="stat-chip">居民 {hud.villagerCount} · 宠 {hud.petCount}</span>
          <span className="stat-chip muted">木{hud.wood} 石{hud.stone} 粮{hud.food}</span>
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

        <div className="glass-pill">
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
            title="切换文明建筑美学流派：混搭群岛 / 东方水乡飞檐 / 欧式田园蒸汽 / 北欧木构"
          >
            <Landmark size={12} />
            {STYLE_LABEL[hud.archStyle]}
          </button>

          <span className="stat-divider" />

          <button
            type="button"
            className={`icon-btn ${hud.pomodoroActive ? 'active' : ''}`}
            onClick={onTogglePomodoro}
            title="桌面陪跑番茄钟（25分钟专注期间居民建造加速，结束全镇放烟花庆祝！）"
          >
            <Timer size={13} />
            {hud.pomodoroActive ? hud.pomodoroText : '专注'}
          </button>

          <button
            type="button"
            className={`icon-btn ${hud.syncRealWeather ? 'active' : ''}`}
            onClick={onToggleRealWeather}
            title="同步你所在城市的真实天气（下雨时居民自动撑伞）"
          >
            <CloudSun size={13} />
            {hud.syncRealWeather && hud.liveWeatherBadge ? hud.liveWeatherBadge : '天气'}
          </button>

          <button
            type="button"
            className={`icon-btn ${hud.timeMode === 'realtime' ? 'active' : ''}`}
            onClick={onToggleTimeMode}
            title="同步现实时间 / 加速昼夜循环"
          >
            <Clock size={13} />
          </button>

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
            className={`icon-btn ${wallpaperCruise ? 'active' : ''}`}
            onClick={onToggleCruise}
            title="壁纸模式慢镜头航拍巡游"
          >
            <Video size={13} />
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

          <button
            type="button"
            className="icon-btn active"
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
            className="icon-btn"
            onClick={onOpenTimelapse}
            title={`文明延时摄影馆（已收录 ${timelapseCount} 帧成长记忆）`}
          >
            <Film size={13} />
          </button>

          <button type="button" className="icon-btn" onClick={onResetCamera} title="复位全景视角">
            <Maximize2 size={13} />
          </button>

          <button
            type="button"
            className={`icon-btn ${!muted || showSoundMixer ? 'active' : ''}`}
            onClick={onToggleSoundMixer}
            title="自然环境声景混音台（细雨/溪水/篝火/鸟鸣虫吟/钟楼报时）"
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>

          <button
            type="button"
            className={`icon-btn ${showChronicle ? 'active' : ''}`}
            onClick={onToggleChronicle}
            title="微境编年史"
          >
            <BookOpen size={13} />
          </button>

          <button
            type="button"
            className={`icon-btn ${confirmReset ? 'danger-btn' : ''}`}
            onClick={onResetWorld}
            title="重塑全新世界（需二次点击）"
          >
            <RotateCcw size={13} />
            {confirmReset ? '确认?' : ''}
          </button>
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
