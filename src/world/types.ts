import type { Duty } from './eraLife';
import type { EraTransition } from './evolution';
import type { Society } from './society';
import type { TownKind } from './town';
import type { CrisisState } from './hazards';
export type BiomeType = 'meadow' | 'sakura' | 'alpine';
export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';
export type ArchStyle = 'mixed' | 'euro' | 'oriental' | 'nordic';
export type AppMode = 'wallpaper' | 'interactive';
export type LifePace = 'rapid' | 'steady' | 'long';
export type WallpaperQuality = 'high' | 'balanced' | 'economy' | 'quiet';
export type WallpaperFraming = 'overview' | 'fit' | 'immersive' | 'custom';
export interface SavedCameraBookmark {
  panX: number;
  panY: number;
  zoom: number;
  label?: string;
}
export type TimeMode = 'realtime' | 'fixed' | 'cycle';
export type WeatherType = 'clear' | 'breeze' | 'rain' | 'storm' | 'blizzard';
export type EraId = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type IslandZone = 'heartland' | 'east_farmland' | 'south_harbor' | 'north_highland' | 'sky_isle';
export type TribeId = IslandZone;

export interface TribeState {
  id: TribeId;
  name: string;
  emblem: string;
  color: string;
  archStyle: ArchStyle;
  era: EraId;
  centerGx: number;
  centerGy: number;
  motto: string;
  growthRate: number; // random development speed 0.7..1.45
  resources: WorldResources;
}

export type HairStyle = 'short' | 'bob' | 'bun' | 'twin_buns' | 'long_wavy' | 'ponytail' | 'curly';
export type OutfitStyle = 'tunic' | 'apron' | 'cloak' | 'vest' | 'hanfu' | 'overalls';
export type AccessoryKind = 'none' | 'scarf' | 'glasses' | 'flower_crown' | 'beret' | 'backpack' | 'beard';

export interface VillagerAppearance {
  hairStyle: HairStyle;
  outfitStyle: OutfitStyle;
  accessory: AccessoryKind;
  accentColor: string;
  blush: boolean;
}

export type CeremonyKind = 'wedding' | 'funeral' | 'birth' | 'birthday';

export interface WorldCeremony {
  id: string;
  kind: CeremonyKind;
  tribeId: TribeId;
  gx: number;
  gy: number;
  title: string;
  subjectName: string;
  participants: string[];
  timer: number;
  maxTimer: number;
  epitaph?: string;
  memorialPlaced?: boolean;
}
export type NeighborhoodId =
  | 'hearth_square'
  | 'riverside_lane'
  | 'east_terrace'
  | 'south_watertown'
  | 'north_ridge'
  | 'east_grove'
  | 'south_fields'
  | 'cape_town';

export const NEIGHBORHOOD_META: Record<
  NeighborhoodId,
  { name: string; tag: string; color: string; vibe: string }
> = {
  hearth_square: { name: '篝火老街小区', tag: '老城烟火', color: '#e5a95c', vibe: '热心串门、篝火夜话' },
  riverside_lane: { name: '溪畔花巷小区', tag: '文艺慢活', color: '#e898b6', vibe: '赏花遛猫、溪边发呆' },
  east_terrace: { name: '东岸风车别院', tag: '田园牧歌', color: '#8ec970', vibe: '麦田丰收、遛狗看风车' },
  south_watertown: { name: '南港水乡坊', tag: '商贸八卦', color: '#70c4df', vibe: '商船快讯、画舫听风' },
  east_grove: { name: '东湾林场', tag: '林间作坊', color: '#77cfac', vibe: '植树、木雕和松果集市' },
  south_fields: { name: '南岸梯田', tag: '稻浪麦香', color: '#e8c865', vibe: '开渠、插秧和丰收宴' },
  cape_town: { name: '远岬新城', tag: '远航归来', color: '#80bdf2', vibe: '海图、远洋来信和码头夜市' },
  north_ridge: { name: '北崖松风里', tag: '工匠极客', color: '#a59ee8', vibe: '矿崖打铁、蒸汽奇想' },
};

export type PetSpecies = 'cat' | 'dog';
export type PetCoat =
  | 'orange_tabby'
  | 'calico'
  | 'tuxedo'
  | 'cream_cat'
  | 'shiba'
  | 'corgi'
  | 'golden'
  | 'spotted_dog';

export type PetState = 'wander' | 'follow' | 'nap' | 'play' | 'beg' | 'bark_beast';

export interface PetMemory {
  name: string;
  species: PetSpecies;
  day: number;
  age: number;
  owner: string | null;
}

export interface Pet {
  age: number;
  lifespan: number;
  parentName?: string;
  id: string;
  name: string;
  species: PetSpecies;
  coat: PetCoat;
  status: 'stray' | 'adopted';
  ownerId: string | null;
  ownerName: string | null;
  neighborhood: NeighborhoodId;
  gx: number;
  gy: number;
  facing: 1 | -1;
  state: PetState;
  roofId?: string;
  sunbathedDay?: number;
  stateTimer: number;
  targetGx: number;
  targetGy: number;
  affection: number; // 0..100 (stray gets adopted at >= 60!)
  mood: number;
  favoriteThing: string;
  bubble: { text: string; ttl: number } | null;
  phase: number;
}

export interface CommunityNewsItem {
  id: string;
  day: number;
  season: SeasonType;
  clock: string;
  neighborhood: NeighborhoodId;
  category: 'gossip' | 'pet' | 'event' | 'award' | 'crisis';
  headline: string;
  body: string;
  likes: number;
}

export type ToolType =
  | 'inspect'
  | 'bless_growth'
  | 'heal_bless'
  | 'pave_road'
  | 'garden_park'
  | 'rain'
  | 'firework'
  | 'invite'
  | 'meteor';

export type TerrainKind = 'water' | 'sand' | 'grass' | 'forest_floor' | 'stone' | 'farmland' | 'sky_void';

export interface TileResource {
  type: 'tree' | 'berry' | 'rock' | 'herb';
  amount: number;
  maxAmount: number;
  growth: number; // 0..1
  variant: number;
  burning: number; // >0 means tree is on fire
}

export type Garden = 'cherry' | 'maple' | 'pine' | 'ginkgo' | 'lavender' | 'sunflower' | 'meadow' |
  'rock' | 'bush' | 'lamp' | 'bench' | 'bamboo' | 'wisteria' | 'frost' | 'copper' | 'moon';
export type District = 'residential' | 'commercial' | 'agricultural';

export interface Tile {
  frontier?: 'east_grove' | 'south_fields' | 'cape_town';
  garden?: Garden;
  district?: District;
  boardwalk?: boolean;
  gx: number;
  gy: number;
  zone: IslandZone;
  unlocked: boolean;
  elevation: number; // 0 = water, 1..3 = land, 4 = floating sky isle
  terrain: TerrainKind;
  roadLevel: 0 | 1 | 2; // 0 none, 1 dirt path, 2 cobblestone
  handPaved?: boolean; // Preserve user-built streets during town planning
  footTraffic: number;
  bridge: boolean;
  bridgeMaterial: 'wood' | 'stone';
  protectedPark: boolean; // villagers preserve central green parks
  resource: TileResource | null;
  buildingId: string | null;
}

export type BuildingKind =
  | TownKind
  | 'campfire'
  | 'house'
  | 'storehouse'
  | 'farm'
  | 'lumber_camp'
  | 'quarry'
  | 'clinic'
  | 'watchtower'
  | 'fence'
  | 'memorial'
  | 'windmill'
  | 'market'
  | 'fountain'
  | 'dock'
  | 'lantern'
  | 'clocktower'
  | 'library'
  | 'steam_works'
  | 'balloon_port'
  | 'observatory'
  | 'sky_wonder';

export interface Building {
  wear?: number;
  id: string;
  tribeId?: TribeId;
  kind: BuildingKind;
  gx: number;
  gy: number;
  level: 1 | 2 | 3 | 4 | 5 | 6; // house: 1 thatch -> 2 timber -> 3 brick -> 4 manor -> 5 conservatory -> 6 steam loft; sky_wonder: 1..4 stages
  targetLevel: 1 | 2 | 3 | 4 | 5 | 6;
  progress: number; // 0..1
  variant: number;
  builtDay: number;
  facade?: number; // persistent residence identity, shared across local architectural styles
  weddingDay?: number;
  homeHistory?: string[];
  builtBy: string[];
  burning: number; // >0 = on fire, villagers rush to extinguish
  smokePhase: number;
  scar?: { day:number; burned:boolean };
  millDrive?: 'water'; // riverside variant of the existing windmill production building
  honoree?: string;
  note?: string; // e.g. epitaph on memorial or master signature
  curedCount?: number;
}

export type VillagerRole =
  | 'pioneer'
  | 'lumberjack'
  | 'farmer'
  | 'miner'
  | 'builder'
  | 'healer'
  | 'guard'
  | 'scholar'
  | 'engineer';

export type VillagerTrait = '勤劳' | '细腻' | '热心' | '好奇' | '勇敢' | '浪漫' | '顽强';
export type VillagerHobby = 'fishing' | 'music' | 'painting' | 'baking' | 'stargazing' | 'gardening';

export const HOBBY_META: Record<VillagerHobby, { label: string; icon: string; desc: string }> = {
  fishing: { label: '河畔钓鱼佬', icon: '🎣', desc: '爱去水边甩竿，偶尔能钓起稀罕玩意' },
  music: { label: '街头弹唱手', icon: '🎸', desc: '傍晚抱着琴在广场弹唱，音符治愈街坊' },
  painting: { label: '风景写生师', icon: '🎨', desc: '喜欢支起画架把四季微境画进画册' },
  baking: { label: '巷口烘焙控', icon: '🥐', desc: '烤出的黄油面包总能香飘整个小区' },
  stargazing: { label: '夜空观星迷', icon: '🔭', desc: '痴迷极光与流星雨，常在山崖记录星轨' },
  gardening: { label: '花巷园艺师', icon: '🌷', desc: '擅长照料花圃与草药，总带着一身花香' },
};

export type CommunityEventKind =
  | 'bbq_night'
  | 'outdoor_cinema'
  | 'river_lanterns'
  | 'lawn_concert'
  | 'steam_expo';

export interface CommunityEvent {
  id: string;
  kind: CommunityEventKind;
  title: string;
  subtitle: string;
  neighborhood: NeighborhoodId;
  gx: number;
  gy: number;
  timer: number;
  maxTimer: number;
  attendeeNames: string[];
}

export type PostcardGiftKind = 'starlight' | 'pastry' | 'letter';

export interface Postcard {
  id: string;
  day: number;
  season: SeasonType;
  senderName: string;
  senderRole: VillagerRole;
  neighborhood: NeighborhoodId;
  title: string;
  message: string;
  stamp: string;
  accentColor: string;
  read: boolean;
  repliedGift?: PostcardGiftKind;
}

export type RelicRarity = 'common' | 'rare' | 'legendary';

export interface DiscoveredRelic {
  id: string;
  catalogId: string;
  discoveredDay: number;
  discoveredBy: string;
  neighborhood: NeighborhoodId;
  story: string;
}

export type LifeStage = 'child' | 'adult' | 'elder';
export type IllnessKind = 'none' | 'cold' | 'fever' | 'injured';

export type VillagerTask =
  | 'idle'
  | 'wander'
  | 'duty'
  | 'gather'
  | 'deliver'
  | 'build'
  | 'farm'
  | 'heal'
  | 'patrol'
  | 'chase_beast'
  | 'extinguish'
  | 'rest_sick'
  | 'mourn'
  | 'trade'
  | 'socialize'
  | 'warm'
  | 'skate'
  | 'pet_care'
  | 'angling'
  | 'hobby'
  | 'event_hangout'
  | 'attend_ceremony'
  | 'celebrate'
  | 'respond'
  | 'flee';

export type ResourceKey = 'wood' | 'stone' | 'food' | 'herbs' | 'crystal';

export interface Villager {
  id: string;
  name: string;
  honorTitle?: string;
  familyName: string;
  tribeId: TribeId;
  neighborhood: NeighborhoodId;
  petIds: string[];
  role: VillagerRole;
  trait: VillagerTrait;
  hobby: VillagerHobby;
  appearance: VillagerAppearance;
  stage: LifeStage;
  ageDays: number;
  maxAgeDays: number;
  health: number; // 0..100
  illness: IllnessKind;
  illnessTimer: number;
  skillXp: number; // >= 100 becomes master craftsman!
  gx: number;
  gy: number;
  facing: 1 | -1;
  path: Array<{ gx: number; gy: number }>;
  task: VillagerTask;
  lastOutingDay?: number;
  lastReturnDay?: number;
  lastDutyDay?: number;
  lastDuty?: Duty;
  duty?: Duty;
  gatherTool?: 'pick' | 'axe' | 'gardening';
  taskTimer: number;
  targetTile: { gx: number; gy: number } | null;
  targetBuildingId: string | null;
  targetEntityId: string | null;
  carrying: { type: ResourceKey; amount: number } | null;
  tunicColor: string;
  hairColor: string;
  skinColor: string;
  mood: number;
  energy: number;
  thought: string;
  diary: string[]; // recent personal life log (max 6)
  bubble: { text: string; ttl: number } | null;
  partnerName: string | null;
  partnerId?: string;
  parentIds?: string[];
  generation?: number;
  talent?: VillagerRole;
  settledDay?: number;
  originTown?: string;
  namedByPlayer?: boolean;
  mentorId?: string;
  mentorName?: string;
  favorite?: boolean;
  giftDay?: number;
  thanksDue?: number;
  birthdayDay?: number;
  parents: string[];
  children: string[];
  friends: string[];
  buildingsHelped: number;
  resourcesGathered: number;
  animPhase: number;
  homeId: string | null;
}

export interface WildBeast {
  id: string;
  kind: 'wolf' | 'boar';
  gx: number;
  gy: number;
  vx: number;
  vy: number;
  hp: number;
  state: 'prowl' | 'raid' | 'flee';
  timer: number;
  phase: number;
}

export interface MerchantShip {
  id: string;
  gx: number;
  gy: number;
  targetGy: number;
  state: 'arriving' | 'docked' | 'departing';
  timer: number;
  cargoLabel: string;
  traded: boolean;
}

export interface SkyCraft {
  id: string;
  kind: 'balloon' | 'airship';
  gx: number;
  gy: number;
  z: number;
  angle: number;
  radius: number;
  centerGx: number;
  centerGy: number;
  color: string;
  accent: string;
}

export interface Wildlife {
  id: string;
  kind: 'bird' | 'butterfly' | 'firefly' | 'boat' | 'sheep' | 'ox' | 'horse' | 'duck' | 'deer' | 'koi' | 'chicken' | 'squirrel' | 'heron';
  gx: number;
  gy: number;
  z: number;
  vx: number;
  vy: number;
  phase: number;
  color: string;
}

export interface WorldParticle {
  kind:
    | 'rain'
    | 'snow'
    | 'petal'
    | 'leaf_autumn'
    | 'smoke'
    | 'spark'
    | 'firework'
    | 'ripple'
    | 'heart'
    | 'dust'
    | 'heal'
    | 'note';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export type MiracleKind = 'fireworks' | 'heal' | 'rain' | 'bless' | 'meteor';

export type NatureMiracle = 'spring' | 'gather' | 'aurora' | 'fireflies' | 'lanterns';

export interface MiracleScene {
  kind: MiracleKind | NatureMiracle;
  spots?: Array<{ gx: number; gy: number }>;
  gx: number;
  gy: number;
  sky: 'rain' | 'snow' | 'clear';
  age: number;
  duration: number;
}

export interface FireworkEffect {
  gx: number;
  gy: number;
  z: number;
  vz: number;
  targetZ: number;
  color: string;
}

export interface MeteorEffect {
  gx: number;
  gy: number;
  z: number;
  vgx: number;
  vgy: number;
  vz: number;
  targetGx: number;
  targetGy: number;
}

export interface ChronicleEntry {
  id: string;
  day: number;
  season: SeasonType;
  clock: string;
  text: string;
  tone: 'milestone' | 'growth' | 'life' | 'wonder' | 'crisis' | 'memorial';
}

export interface OfflineReport {
  elapsedMinutes: number;
  daysPassed: number;
  summaryLines: string[];
}

export interface WorldResources {
  wood: number;
  stone: number;
  food: number;
  herbs: number;
  crystal: number;
}

export interface EraMeta {
  id: EraId;
  name: string;
  subtitle: string;
}

export const ERA_METADATA: Record<EraId, EraMeta> = {
  1: { id: 1, name: '荒野营地', subtitle: '初生篝火与茅草屋' },
  2: { id: 2, name: '农耕村落', subtitle: '麦浪翻涌与原木农舍' },
  3: { id: 3, name: '砖石市镇', subtitle: '跨河大桥、红砖瓦房与医馆' },
  4: { id: 4, name: '灯火礼城', subtitle: '喷泉钟楼与双层洋房' },
  5: { id: 5, name: '学院水乡', subtitle: '玻璃花房公馆与大图书馆' },
  6: { id: 6, name: '蒸汽云帆', subtitle: '铜顶阁楼、齿轮工坊与热气球' },
  7: { id: 7, name: '浮空秘境', subtitle: '天空副岛与传世星轨奇观' },
};

export const SEASON_LABEL: Record<SeasonType, string> = {
  spring: '春樱',
  summer: '盛夏',
  autumn: '金秋',
  winter: '寒冬',
};

export interface DilemmaOption {
  id: string;
  label: string;
  tone: 'primary' | 'neutral';
}

export interface PendingDilemma {
  id: string;
  title: string;
  speaker: string;
  prompt: string;
  ttl: number;
  options: DilemmaOption[];
}

export interface PomodoroState {
  active: boolean;
  remainingSec: number;
  durationSec: number;
  completedCount: number;
}

export interface HistoryPoint {
  prosperity?: number;
  day: number;
  pop: number;
  food: number;
  wood: number;
  stone: number;
  buildings: number;
}

export interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface WorldState {
  // Derived from the shared fleet when loading a settlement, never exported in a bottle.
  incomingResidents?: number;
  populationCap?: number;
  crisis: CrisisState;
  society: Society;
  version: 3;
  seed: number;
  gridW: number;
  gridH: number;
  biome: BiomeType;
  archStyle: ArchStyle;
  season: SeasonType;
  seasonDay: number; // 1..6 days per season
  autoSeason: boolean;
  syncRealWeather: boolean;
  liveWeatherBadge: string | null;
  timeMode: TimeMode;
  timeOfDay: number; // 0..24
  dayCount: number;
  era: EraId;
  transition?: EraTransition;
  unlockedZones: IslandZone[];
  tribeId: string;
  tribeName: string;
  tribeEmblem: string;
  tribeColor: string;
  tribeMotto: string;
  tribes: TribeState[];
  activeTribeId: TribeId;
  ceremonies: WorldCeremony[];
  weather: WeatherType;
  weatherTimer: number;
  rainbowTimer: number;
  auroraIntensity: number;
  festival: { name: string; timer: number } | null;
  activeEvent: CommunityEvent | null;
  pendingDilemma: PendingDilemma | null;
  pomodoro: PomodoroState;
  resources: WorldResources;
  tiles: Tile[];
  buildings: Building[];
  villagers: Villager[];
  pets: Pet[];
  petMemories: PetMemory[];
  lastArrivalDay?: number;
  deceasedCount: number;
  beasts: WildBeast[];
  merchantShip: MerchantShip | null;
  skyCrafts: SkyCraft[];
  wildlife: Wildlife[];
  particles: WorldParticle[];
  miracle?: MiracleScene; // transient, intentionally excluded from saves
  fireworks: FireworkEffect[];
  meteors: MeteorEffect[];
  shootingStars: ShootingStar[];
  history: HistoryPoint[];
  communityNews: CommunityNewsItem[];
  postcards: Postcard[];
  relics: DiscoveredRelic[];
  chronicle: ChronicleEntry[];
  deityHarmony: number;
  elapsed: number;
  plannerTimer: number;
  storyTimer: number;
  newsTimer: number;
  eventTimer: number;
  postcardTimer: number;
  dilemmaTimer: number;
  terrainVersion: number; // bumped whenever static terrain/roads/season changes so cache redraws
  lifePace: LifePace;
  lifeProgress: number;
  ecologySeconds: number;
  offlineSeconds: number;
  wallpaperQuality: WallpaperQuality;
  wallpaperFraming: WallpaperFraming;
  viewpoints?: Array<SavedCameraBookmark | null>;
  customWallpaperCamera?: SavedCameraBookmark | null;
  lastTradeDay?: number;
  wallpaperCruise: boolean; // optional slow cinematic camera cruise in wallpaper mode
  shake: number;
  flash: number;
  lastSavedAt: number;
  selectedVillagerId: string | null;
  selectedBuildingId: string | null;
  selectedPetId: string | null;
  offlineReport: OfflineReport | null;
}

export interface SerializedWorldV3 {
  populationCap?: number;
  crisis?: CrisisState;
  society?: Society;
  version: 3;
  seed: number;
  gridW: number;
  gridH: number;
  biome: BiomeType;
  archStyle?: ArchStyle;
  season: SeasonType;
  seasonDay: number;
  autoSeason: boolean;
  syncRealWeather?: boolean;
  timeMode: TimeMode;
  timeOfDay: number;
  dayCount: number;
  era: EraId;
  transition?: EraTransition;
  unlockedZones: IslandZone[];
  tribeId?: string;
  tribeName?: string;
  tribeEmblem?: string;
  tribeColor?: string;
  tribeMotto?: string;
  tribes?: TribeState[];
  activeTribeId?: TribeId;
  weather: WeatherType;
  resources: WorldResources;
  tiles: Tile[];
  buildings: Building[];
  villagers: Villager[];
  pets?: Pet[];
  petMemories?: PetMemory[];
  lastArrivalDay?: number;
  deceasedCount: number;
  chronicle: ChronicleEntry[];
  communityNews?: CommunityNewsItem[];
  postcards?: Postcard[];
  relics?: DiscoveredRelic[];
  history?: HistoryPoint[];
  deityHarmony: number;
  lifePace?: LifePace;
  lifeProgress?: number;
  ecologySeconds?: number;
  offlineSeconds?: number;
  wallpaperQuality?: WallpaperQuality;
  wallpaperFraming?: WallpaperFraming;
  viewpoints?: Array<SavedCameraBookmark | null>;
  customWallpaperCamera?: SavedCameraBookmark | null;
  lastTradeDay?: number;
  wallpaperCruise: boolean;
  pomodoroCompleted?: number;
  lastSavedAt: number;
}
