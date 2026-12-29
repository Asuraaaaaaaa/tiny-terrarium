import type { NeighborhoodId, WorldState } from './types';

export const works = {
  canals: { name: '梯田水渠', days: 9, wood: 9, stone: 6, effect: '日常粮食产量提高两成', stages: ['勘察水源', '开凿渠道', '引水灌田'] },
  guild: { name: '百匠工坊', days: 12, wood: 8, stone: 10, effect: '每天多修一座建筑，修缮少用 3 木', stages: ['募集工匠', '架设水轮', '试制机具'] },
  beacon: { name: '群岛灯塔', days: 15, wood: 10, stone: 12, effect: '灾后民心恢复更快，商路争端风险减半', stages: ['打牢礁基', '筑塔登高', '点亮航灯'] },
} as const;
export type Work = keyof typeof works;
export const workIds = Object.keys(works) as Work[];
export const chances = {
  seeds: { name: '异乡稻种', text: '船夫带来一包耐寒的稻种。', benefit: '接下来 3 天粮食增产三成' },
  artisans: { name: '游方匠人', text: '一群木匠愿用手艺换几夜住宿。', benefit: '免费修好最旧的两座建筑' },
  fair: { name: '春山戏班', text: '流动戏班想借广场搭台。', benefit: '全镇心情提升，减轻灾后不安' },
  plans: { name: '旧港图纸', text: '渔民从漂流瓶里找到一卷工法图。', benefit: '当前工程免费推进两日' },
} as const;
export type Chance = keyof typeof chances;
export interface Memory {
  day: number;
  text: string;
  kind: 'town' | 'people' | 'voyage' | 'work' | 'chance';
}
export interface Society {
  rating: number;
  unrest: number;
  quarter?: NeighborhoodId;
  repairs: number;
  memories: Memory[];
  project?: { id: Work; days: number; site: string };
  finished: { id: Work; day: number; site: string }[];
  pause: boolean;
  stayLocal?: boolean;
  opportunity?: { id: Chance; expires: number };
  nextChance: number;
  harvestUntil: number;
  lastVisit?: number;
  lastMove?: number;
  lastGift?: number;
  lastDay?: number;
}

export function newSociety(day = 1): Society {
  return { rating: 60, unrest: 0, repairs: 0, memories: [], finished: [], pause: false,
    nextChance: day + 2, harvestUntil: 0 };
}

export function hasWork(w: WorldState, id: Work) {
  return w.society.finished.some(f => f.id === id);
}

export function townStage(rating: number) {
  return rating >= 78 ? '繁荣' : rating >= 55 ? '安定' : rating >= 35 ? '吃紧' : '衰退';
}

export function restoreSociety(s: Society | undefined, day: number, sites: Set<string>): Society {
  const town = newSociety(day);
  if (!s || typeof s !== 'object') return town;
  const valid = (x: number | undefined, max: number, min = 0): x is number =>
    typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
  if (valid(s.rating, 100)) town.rating = s.rating;
  if (valid(s.unrest, 65)) town.unrest = s.unrest;
  if (valid(s.repairs, Number.MAX_SAFE_INTEGER)) town.repairs = s.repairs;
  if (valid(s.nextChance, day + 12)) town.nextChance = s.nextChance;
  if (valid(s.harvestUntil, day + 3)) town.harvestUntil = s.harvestUntil;
  for (const k of ['lastVisit','lastMove','lastGift','lastDay'] as const) {
    if (valid(s[k], day, 1)) town[k] = s[k];
  }
  if (s.quarter && ['hearth_square','riverside_lane','east_terrace','south_watertown','north_ridge'].includes(s.quarter)) {
    town.quarter = s.quarter;
  }
  town.pause = s.pause === true;
  town.stayLocal = s.stayLocal === true;
  if (Array.isArray(s.finished)) for (const f of s.finished) {
    if (f && workIds.includes(f.id) && valid(f.day, day, 1) && !town.finished.some(a => a.id === f.id)) {
      town.finished.push({ id: f.id, site: sites.has(f.site) ? f.site : '', day: f.day });
    }
  }
  const p = s.project;
  if (p && workIds.includes(p.id) && valid(p.days, works[p.id].days - 1) && sites.has(p.site) &&
      !town.finished.some(f => f.id === p.id)) town.project = { id: p.id, days: p.days, site: p.site };
  const offer = s.opportunity;
  if (offer && typeof offer.id === 'string' && Object.hasOwn(chances, offer.id) && valid(offer.expires, day + 2, day)) {
    town.opportunity = { id: offer.id, expires: offer.expires };
  }
  if (Array.isArray(s.memories)) town.memories = s.memories.filter(m => m && valid(m.day, day, 1) &&
    typeof m.text === 'string' && m.text.length <= 240 &&
    ['town','people','voyage','work','chance'].includes(m.kind)).slice(0, 40);
  return town;
}
