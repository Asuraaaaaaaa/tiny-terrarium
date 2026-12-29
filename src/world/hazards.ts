import { hasWork } from './society';
import type { BuildingKind, ResourceKey, WorldState } from './types';

export const modes = {
  peaceful: { name: '世外桃源', detail: '保留四季与日常小插曲，猫狗老去后会长伴左右。停止大灾并结束当前危机。' },
  natural: { name: '自然演化', detail: '居民会预警、抢险和重建。受灾会减产、消耗库存，重建后能抵御同类风险。' },
  harsh: { name: '命运无常', detail: '危机更频繁，灾情更重。严重事故中若未能及时救援，可能失去居民。' },
};
export type WorldMode = keyof typeof modes;
export const phases = { warning: '预警', response: '救援', rebuilding: '重建' };
export const defenses = {
  levee: '河岸防洪堤', fire: '防火水池', shelter: '加固避难所', reserve: '储备粮仓',
  health: '防疫站', patrol: '巡防岗亭', safety: '工坊支护', trade: '备用商道',
};
export type Defense = keyof typeof defenses;
export type Hazard = 'flood' | 'quake' | 'wildfire' | 'drought' | 'blizzard' | 'typhoon' |
  'epidemic' | 'meteor' | 'locust' | 'raid' | 'explosion' | 'granary' | 'collapse' |
  'dispute' | 'recession' | 'blockade';
interface HazardSpec {
  name: string;
  warning: string;
  impact: string;
  defense: Defense;
  sites: BuildingKind[];
  stock: ResourceKey[];
  // Production left while the village is responding. Half of the deficit clears during reconstruction.
  yield: Partial<Record<ResourceKey, number>>;
  injuries?: number;
  tradeClosed?: boolean;
  slowsTravel?: boolean;
}
export const hazards: Record<Hazard, HazardSpec> = {
  flood: { name: '洪水', warning: '河水逼近桥面，沿岸人家正在转移粮袋。', impact: '沿河田地积水，桥面限行',
    defense: 'levee', sites: ['farm', 'windmill'], stock: ['food', 'wood'], yield: { food: .2 }, injuries: 1 },
  quake: { name: '地震', warning: '井水泛浑，广场响起疏散钟声。', impact: '房屋开裂，街道堆满碎石',
    defense: 'shelter', sites: ['house', 'market', 'library'], stock: ['stone', 'wood'], yield: { stone: .3 }, injuries: 3, slowsTravel: true },
  wildfire: { name: '山火', warning: '林间冒起青烟，居民正在清出防火带。', impact: '火线蔓延，木材采集受阻',
    defense: 'fire', sites: ['lumber_camp', 'house'], stock: ['wood'], yield: { wood: .1 }, injuries: 1 },
  drought: { name: '干旱', warning: '田埂开裂，农夫开始储水。', impact: '水井干涸，粮食与草药减产',
    defense: 'reserve', sites: ['farm'], stock: ['food', 'herbs'], yield: { food: .15, herbs: .4 } },
  blizzard: { name: '暴风雪', warning: '北风卷起雪尘，大家在窗缝填上干草。', impact: '路面积雪，取暖消耗木材和口粮',
    defense: 'shelter', sites: ['house', 'storehouse'], stock: ['food', 'wood'], yield: { wood: .4, food: .3 }, injuries: 2, slowsTravel: true },
  typhoon: { name: '台风', warning: '海鸟纷纷归巢，船只正驶回避风港。', impact: '码头停航，风浪阻碍通行',
    defense: 'levee', sites: ['dock', 'windmill'], stock: ['wood', 'stone'], yield: { wood: .5 }, injuries: 1, tradeClosed: true, slowsTravel: true },
  epidemic: { name: '疫病', warning: '医馆接连收到发热的消息，巷口架起药锅。', impact: '多户发热，草药紧缺，劳力不足',
    defense: 'health', sites: ['house', 'clinic'], stock: ['herbs'], yield: { wood: .5, stone: .5, food: .5 }, injuries: 4 },
  meteor: { name: '陨石坠落', warning: '星光划过云层，守望者发出避险信号。', impact: '落点附近建筑受损，岩层露出晶脉',
    defense: 'shelter', sites: ['observatory', 'house', 'library'], stock: ['stone', 'wood'], yield: { stone: .2 }, injuries: 2 },
  locust: { name: '蝗灾', warning: '田头飞来成群的蝗虫，农夫开始抢收。', impact: '麦穗被啃食，收成锐减',
    defense: 'reserve', sites: ['farm'], stock: ['food'], yield: { food: .08 } },
  raid: { name: '盗贼入侵', warning: '仓库外出现陌生脚印，守卫召集巡逻队。', impact: '库门遭撬，物资失窃',
    defense: 'patrol', sites: ['storehouse', 'market'], stock: ['food', 'crystal', 'herbs'], yield: {}, injuries: 1 },
  explosion: { name: '工坊爆炸', warning: '锅炉压力陡升，工匠正在疏散学徒。', impact: '蒸汽管线破裂，工坊停产',
    defense: 'safety', sites: ['steam_works'], stock: ['wood', 'stone', 'crystal'], yield: { wood: .5, stone: .25 }, injuries: 3 },
  granary: { name: '粮仓失火', warning: '粮袋间飘出焦味，居民排队传递水桶。', impact: '一批粮袋烧毁，粮仓暂停入库',
    defense: 'fire', sites: ['storehouse'], stock: ['food'], yield: { food: 0 }, injuries: 1 },
  collapse: { name: '矿井坍塌', warning: '坑道落石，支架传来断裂声。', impact: '矿工受困，采石暂停',
    defense: 'safety', sites: ['quarry'], stock: ['stone'], yield: { stone: 0 }, injuries: 3 },
  dispute: { name: '邻里纠纷', warning: '几户人家为分粮起了争执，长者赶来调解。', impact: '居民情绪低落，协作放缓',
    defense: 'patrol', sites: ['house'], stock: [], yield: { wood: .6, stone: .6, food: .6 } },
  recession: { name: '市集萧条', warning: '商铺接连撤摊，货栈开始清点余货。', impact: '货物滞销，工匠减产',
    defense: 'trade', sites: ['market'], stock: ['crystal', 'food'], yield: { wood: .3, stone: .3, food: .65 } },
  blockade: { name: '商路中断', warning: '灯塔收不到回讯，商船迟迟未到。', impact: '航道封闭，商船与互市暂停',
    defense: 'trade', sites: ['dock'], stock: ['food', 'herbs'], yield: { herbs: .35 }, tradeClosed: true },
};

export type Point = { gx: number; gy: number };
export interface Incident extends Point {
  kind: Hazard;
  phase: keyof typeof phases;
  day: number;
  severity: 1 | 2 | 3;
  remaining: number;
  duration: number;
  sites: string[];
  bridge?: Point;
  fires: Point[];
  relief: boolean;
  losses: string;
  // Snapshot who is in danger so save/reload never rolls a new outcome.
  injured: string[];
  evacuated: string[];
  aidFrom?: string;
  crewSeconds: number;
}
export interface CrisisState {
  mode: WorldMode;
  wait: number;
  active: Incident | null;
  defenses: { kind: Defense; siteId: string }[];
  history: { day: number; kind: Hazard; result: string }[];
}
export function freshCrisis(): CrisisState {
  return { mode: 'natural', wait: 90 + Math.random() * 90, active: null, defenses: [], history: [] };
}

export function production(w: WorldState, key: ResourceKey, amount: number) {
  const c = w.crisis.active;
  const s = w.society;
  let multiplier = s.rating >= 78 ? 1.1 : s.rating < 35 ? .8 : 1;
  if (key === 'food') {
    if (hasWork(w, 'canals')) multiplier += .2;
    if (s.harvestUntil > w.dayCount) multiplier += .3;
  }
  const fraction = c ? hazards[c.kind].yield[key] ?? 1 : 1;
  const crisis = !c || c.phase === 'warning' ? 1 : c.phase === 'response' ? fraction : (1 + fraction) / 2;
  return Math.round(amount * multiplier * crisis);
}

export function portsClosed(state?: CrisisState) {
  const c = state?.active;
  return !!c && c.phase !== 'warning' && !!hazards[c.kind]?.tradeClosed;
}

export function workSuspended(w: WorldState) {
  const c = w.crisis.active;
  return !!c && c.phase !== 'warning';
}

export function atBridge(c: Incident, p: Point) {
  return c.bridge && Math.hypot(p.gx - c.bridge.gx, p.gy - c.bridge.gy) <= 3;
}

// Keep damaged or future event fields isolated from the rest of a valid town save.
export function restoreCrisis(saved: CrisisState | undefined, w: Pick<WorldState, 'gridW' | 'gridH' | 'buildings' | 'dayCount'>): CrisisState {
  const state = freshCrisis();
  if (!saved || typeof saved !== 'object') return state;
  if (typeof saved.mode === 'string' && Object.hasOwn(modes, saved.mode)) state.mode = saved.mode;
  if (Number.isFinite(saved.wait)) state.wait = Math.max(0, Math.min(saved.wait, 1800));
  if (Array.isArray(saved.defenses)) for (const d of saved.defenses) {
    if (d && typeof d.kind === 'string' && Object.hasOwn(defenses, d.kind) &&
        w.buildings.some(b => b.id === d.siteId) && !state.defenses.some(x => x.kind === d.kind)) {
      state.defenses.push({ kind: d.kind, siteId: d.siteId });
    }
  }
  const validDay = (n: number) => Number.isInteger(n) && n > 0 && n <= w.dayCount;
  if (Array.isArray(saved.history)) state.history = saved.history.filter(h => h && validDay(h.day) &&
    typeof h.kind === 'string' && Object.hasOwn(hazards, h.kind) && typeof h.result === 'string').slice(0, 12);
  const c = saved.active;
  const onMap = (p: Point) => p && Number.isInteger(p.gx) && Number.isInteger(p.gy) &&
    p.gx >= 0 && p.gy >= 0 && p.gx < w.gridW && p.gy < w.gridH;
  if (state.mode !== 'peaceful' && c && onMap(c) && validDay(c.day) &&
      typeof c.kind === 'string' && Object.hasOwn(hazards, c.kind) &&
      typeof c.phase === 'string' && Object.hasOwn(phases, c.phase) &&
      [1, 2, 3].includes(c.severity) && Number.isFinite(c.remaining) && Number.isFinite(c.duration) &&
      c.remaining > 0 && c.remaining <= c.duration && c.duration <= 600 &&
      Number.isFinite(c.crewSeconds) && c.crewSeconds >= 0 && typeof c.relief === 'boolean' &&
      typeof c.losses === 'string' && (!c.aidFrom || typeof c.aidFrom === 'string') &&
      (!c.bridge || onMap(c.bridge)) && Array.isArray(c.fires) && c.fires.length <= 5 && c.fires.every(onMap) &&
      Array.isArray(c.sites) && c.sites.length > 0 && c.sites.length <= 4 && c.sites.every(id => w.buildings.some(b => b.id === id)) &&
      [c.injured, c.evacuated].every(ids => Array.isArray(ids) && ids.length <= 10 &&
        ids.every(id => typeof id === 'string'))) state.active = c;
  return state;
}

export function incidentLabel(w: WorldState) {
  const c = w.crisis.active;
  return c ? hazards[c.kind].name + ' · ' + phases[c.phase] : null;
}
