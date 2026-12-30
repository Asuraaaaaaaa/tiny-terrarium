import { ERA_METADATA, type Building, type BuildingKind, type EraId, type Villager, type WorldState } from './types';
import { addChronicle } from './chronicle';

// The research milestone stays independent of the village's adoption of it.
// Only a transition is saved. An older save is already settled in its own era.
export interface EraTransition {
  from: EraId;
  day: number;
  delayed: number;
  households: string[];
}

function family(v: Villager) {
  return v.homeId || v.id;
}

function begin(w: WorldState, from: EraId): EraTransition {
  // Freeze the order at the milestone. Later repairs or moves must not
  // reshuffle every other family. Shared houses receive a single delivery.
  const homes = new Map(w.buildings.filter(b => b.kind === 'house' && b.progress >= 1)
    .map(b => [b.id, b.level * 20 - (b.wear ?? 0)]));
  const households = [...new Set(w.villagers.map(family))];
  households.sort((a,b) => (homes.get(b) ?? 0) - (homes.get(a) ?? 0) || a.localeCompare(b));
  return { from, day: 0, delayed: 0, households };
}

export function beginTransition(w: WorldState, next: EraId) {
  if (next <= w.era) return;
  w.transition ??= begin(w,w.era);
  w.era = next;
  w.terrainVersion++;
}

export function restoreTransition(data: EraTransition | undefined, era: EraId): EraTransition | undefined {
  if (!data || !Number.isInteger(data.from) || data.from < 1 || data.from >= era ||
      !Number.isInteger(data.day) || data.day < 0 || data.day > 2 ||
      !Number.isInteger(data.delayed) || data.delayed < 0 || data.delayed > 2 ||
      !Array.isArray(data.households) || data.households.length > 128 ||
      !data.households.every(id => typeof id === 'string' && id.length <= 256)) return;
  return { from: data.from, day: data.day, delayed: data.delayed, households: [...new Set(data.households)] };
}

export function localEra(w: WorldState, day: 0 | 1 | 2 | 3): EraId {
  const s = w.transition;
  return s ? (s.from + Number(s.day >= day)) as EraId : w.era;
}

export function residentEra(w: WorldState, v: Villager): EraId {
  const s = w.transition;
  if (!s) return w.era;
  const i = s.households.indexOf(family(v));
  const delivery = i < 0 ? 2 : Math.min(i + 1, 1 + Math.floor(i * 3 / s.households.length));
  return s.day >= delivery ? localEra(w,0) : s.from;
}

export function buildingEra(w: WorldState, b: Pick<Building,'kind'>) {
  if (b.kind === 'farm' || b.kind === 'nursery' || b.kind === 'granary') return localEra(w,1);
  if (b.kind === 'lantern' || b.kind === 'fence' || b.kind === 'dock') return localEra(w,3);
  return localEra(w,2);
}

export function delayReason(w: WorldState) {
  if (w.crisis.active) return '灾后继续';
  if ((w.transition?.delayed ?? 0) >= 2) return '';
  if (w.resources.food < 20) return '优先备粮';
  if (w.resources.wood < 5 || w.resources.stone < 3) return '等待建材';
  if (w.society.rating < 35) return '优先安居';
  return '';
}

export function advanceTransition(w: WorldState) {
  const s = w.transition;
  if (!s || w.crisis.active) return;
  if (delayReason(w)) { s.delayed++; return; }
  s.day++;
  w.terrainVersion++;
  if (s.day < 3) return;
  const settled = localEra(w,0);
  addChronicle(w, '「' + ERA_METADATA[settled].name + '」的新衣已送遍各家，街道与公共设施也完成了翻新。', 'growth');
  // If construction overtook daily life, settle one generation at a time.
  if (settled < w.era) w.transition = begin(w,settled);
  else delete w.transition;
}

export const craft = {
  1: { name:'木石', speed:1, field:'野生谷地', street:'土路木栏' },
  2: { name:'木柄', speed:1.04, field:'篱边麦田', street:'木桩小径' },
  3: { name:'铁制', speed:1.08, field:'水渠农田', street:'灰石街巷' },
  4: { name:'精锻', speed:1.11, field:'花圃果园', street:'花灯长街' },
  5: { name:'精工', speed:1.14, field:'玻璃温室', street:'青瓷水巷' },
  6: { name:'蒸汽', speed:1.18, field:'机灌农场', street:'黄铜街灯' },
  7: { name:'星晶', speed:1.22, field:'星辉浮圃', street:'星轨灯道' },
} as const;

export function toolSpeed(w: WorldState) {
  return craft[localEra(w,0)].speed;
}

const facades: Partial<Record<BuildingKind, [string,string,string,string]>> = {
  storehouse: ['原木货棚','砖砌仓库','机械货仓','星晶货仓'],
  clinic: ['草药小屋','药草诊所','蒸汽医馆','星辉医馆'],
  market: ['帆布地摊','花棚商铺','黄铜商廊','星灯商廊'],
  dock: ['木栈船埠','石砌码头','吊装港口','星帆港口'],
  watchtower: ['木哨塔','砖石哨塔','机械瞭望塔','星光哨塔'],
  lantern: ['火把','油灯','燃气街灯','星晶路灯'],
  fence: ['树枝篱笆','石墙木栏','铁艺围栏','星纹围栏'],
};

export function facilityName(w: WorldState, b: Building) {
  const era = buildingEra(w,b);
  return b.kind === 'farm' ? craft[era].field : facades[b.kind]?.[era < 3 ? 0 : era < 6 ? 1 : era === 6 ? 2 : 3];
}
