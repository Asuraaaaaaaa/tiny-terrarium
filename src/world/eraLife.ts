import { appendDiary } from './chronicle';
import { production } from './hazards';
import { deposit } from './resources';
import { marketOpen } from './rituals';
import { localEra } from './evolution';
import { tileAt } from './mapGen';
import { isWalkable, reserved, routeTo } from './pathfinding';
import type { Building, BuildingKind, Villager, WorldState } from './types';

export const duties = {
  hearth: { title:'添柴守火', thought:'拣几根干柴，让营火一直亮着。', prop:'torch', sites:['campfire'], era:1 },
  pasture: { title:'照料田畜', thought:'把谷糠拌好，给田边的牲畜添食。', prop:'bucket', sites:['farm','granary'], era:2 },
  forge: { title:'修整农具', thought:'把磨钝的刃口重新敲平。', prop:'hammer', sites:['joinery','quarry','lumber_camp'], era:3 },
  bazaar: { title:'摆摊换货', thought:'带上新鲜的面包，去集市换些干果。', prop:'baking', sites:['market','bazaar'], era:3 },
  lights: { title:'点灯巡街', thought:'沿着街道点亮晚归的路。', prop:'torch', sites:['lantern','clocktower','fountain'], era:4 },
  study: { title:'研读典籍', thought:'去查一查前人留下的笔记。', prop:'book', sites:['school','library'], era:5 },
  herbs: { title:'培育药草', thought:'给药草换土，记下发芽的时节。', prop:'gardening', sites:['nursery','clinic'], era:5 },
  service: { title:'检修蒸汽机', thought:'听一听齿轮的声音，给轴承上油。', prop:'wrench', sites:['steam_works','windmill'], era:6 },
  flight: { title:'校验飞行航线', thought:'在泊塔核对风向与飞行图。', prop:'letter', sites:['balloon_port'], era:6 },
  stars: { title:'观测星轨', thought:'记录今晚星辰经过天顶的时刻。', prop:'stargazing', sites:['observatory','library'], era:7 },
  crystal: { title:'维护浮空装置', thought:'在地面控制站校准浮空岛的星晶。', prop:'wrench', sites:['balloon_port','steam_works'], era:7 },
  survey: { title:'勘察古迹', thought:'拓印碑文，给旧迹绘一张新图。', prop:'painting', sites:['memorial','watchtower'], era:7 },
} as const;
export type Duty = keyof typeof duties;

function choices(w: WorldState, v: Villager): Duty[] {
  const hour = w.timeOfDay;
  if (v.stage === 'child') return hour >= 8 && hour < 16 ? ['study'] : [];
  if (hour >= 18 || hour < 6) {
    if (v.role === 'guard') return ['lights','hearth'];
    if (v.role === 'scholar' || v.role === 'pioneer') return ['stars','lights','study'];
    if (hour >= 18 && hour < 22) {
      if (v.role === 'engineer') return ['service','flight','lights'];
      if (v.role === 'healer') return ['herbs','lights','hearth'];
      if (v.role === 'farmer') return ['bazaar','lights','hearth'];
      if (v.role === 'builder') return ['forge','lights','hearth'];
    }
    return hour < 22 && hour >= 18 ? ['lights','hearth'] : [];
  }
  switch (v.role) {
    case 'engineer': return ['crystal','service','forge','hearth'];
    case 'builder': return ['service','forge','hearth'];
    case 'healer': return ['herbs','study','pasture','hearth'];
    case 'farmer': return ['pasture','bazaar','hearth'];
    case 'miner': case 'lumberjack': return ['forge','pasture','hearth'];
    case 'guard': return ['survey','flight','bazaar','hearth'];
    case 'scholar': return ['study','flight','bazaar','hearth'];
    case 'pioneer': return ['survey','flight','study','bazaar','hearth'];
  }
}

const preferences: Record<Villager['trait'], readonly Duty[]> = {
  勤劳:['service','pasture','forge'], 细腻:['herbs','crystal','study'], 热心:['hearth','lights','pasture'],
  好奇:['flight','study','survey'], 勇敢:['survey','flight'], 浪漫:['stars','lights'], 顽强:['forge','service'],
};

// Prefer a different feasible duty next time. Never displace an urgent job:
// this list is only consulted by the optional activity branch of the AI.
function priority(v: Villager, job: Duty, rank: number) {
  const affinity = preferences[v.trait]?.includes(job) ? 1.25 : 0;
  return affinity - rank - (v.lastDuty === job ? 6 : 0) - (job === 'hearth' ? 1 : 0);
}

const offsets = [[1,0],[0,1],[-1,0],[0,-1]];

// A* may return the closest reachable tile. Only accept a real entrance.
export function entrance(w: WorldState, v: Villager, b: Building, purpose: 'home' | 'delivery' | 'duty' = 'duty') {
  const area = tileAt(w,b.gx,b.gy)?.frontier;
  const doors = offsets.map(([dx,dy]) => tileAt(w,b.gx+dx,b.gy+dy))
    .filter(t => t && isWalkable(t) && (purpose !== 'home' || t.frontier === area))
    .map(t => ({ tile:t!, rank:t!.roadLevel - (reserved(w,v,t!) ? 4 : 0) }))
    .sort((a,b) => b.rank - a.rank);
  for (const {tile,rank} of doors) {
    if (rank < 0 && purpose === 'duty') continue;
    const path = routeTo(w,v,tile);
    if (path) return path;
  }
}

// Back off expensive searches without consuming today's visit. A new day
// or a terrain edit (e.g. a repaired bridge) permits an immediate retry.
type Retry = { day:number; version:number; until:number };
const missedHome = new WeakMap<Villager,Retry>();
const missedDuty = new WeakMap<Villager,Retry>();

function waiting(w: WorldState, attempt?: Retry) {
  return attempt && attempt.day === w.dayCount && attempt.version === w.terrainVersion && w.elapsed < attempt.until;
}

function retry(w: WorldState): Retry {
  return {day:w.dayCount,version:w.terrainVersion,until:w.elapsed+5};
}

export function returnForDusk(w: WorldState, v: Villager) {
  if (waiting(w,missedHome.get(v)) || v.lastReturnDay === w.dayCount || !v.homeId || w.timeOfDay < 18 || w.timeOfDay >= 22 ||
      v.carrying || v.illness !== 'none' || w.crisis.active) return false;
  const home = w.buildings.find(b => b.id === v.homeId && b.progress >= 1 && !b.burning);
  if (!home || tileAt(w,v.gx,v.gy)?.frontier === tileAt(w,home.gx,home.gy)?.frontier) return false;
  const route = entrance(w,v,home,'home');
  if (!route?.length) {
    missedHome.set(v,retry(w));
    return false;
  }
  v.lastReturnDay = w.dayCount;
  v.path = route;
  v.task = 'wander';
  v.taskTimer = 4;
  v.thought = '收工了，回自家街坊吃晚饭。';
  return true;
}

function usable(b: Building) {
  return b.progress >= 1 && !b.burning && (b.wear ?? 0) < 60;
}

export function startDuty(w: WorldState, v: Villager) {
  if (waiting(w,missedDuty.get(v)) || v.lastDutyDay === w.dayCount || v.carrying || w.crisis.active || v.illness !== 'none' || v.path.length) return false;
  const era = localEra(w,2);
  const jobs = choices(w,v).filter(id => {
    if (duties[id].era > era) return false;
    if (id === 'bazaar') return marketOpen(w);
    if (id === 'pasture') return w.season !== 'winter' &&
      w.wildlife.some(a => a.kind === 'ox' || a.kind === 'chicken' || a.kind === 'sheep');
    return true;
  });
  if (!jobs.length) return false;
  const working = w.villagers.filter(o => o.task === 'duty');
  if (working.length >= Math.ceil(w.villagers.length/6)) return false;
  const ranked = jobs.map((job,i) => ({job,score:priority(v,job,i)})).sort((a,b) => b.score-a.score);
  for (const {job} of ranked) {
    const spec = duties[job];
    const kinds: readonly BuildingKind[] = spec.sites;
    const sites = w.buildings.filter(b => kinds.includes(b.kind) && usable(b) &&
      !working.some(o => o.targetBuildingId === b.id)).sort((a,b) =>
        Math.hypot(a.gx-v.gx,a.gy-v.gy) - Math.hypot(b.gx-v.gx,b.gy-v.gy));
    for (const site of sites) {
      const path = entrance(w,v,site);
      if (!path) continue;
      v.path = path;
      v.lastDutyDay = w.dayCount;
      v.task = 'duty';
      v.duty = job;
      v.taskTimer = 5.5;
      v.targetBuildingId = site.id;
      v.thought = spec.thought;
      v.bubble = { text: spec.title, ttl: 2.8 };
      return true;
    }
  }
  missedDuty.set(v,retry(w));
  return false;
}

export function finishDuty(w: WorldState, v: Villager, interrupted = false) {
  const site = w.buildings.find(b => b.id === v.targetBuildingId);
  if (!interrupted && !w.crisis.active && v.illness === 'none' && v.duty && site && usable(site) &&
      Math.abs(site.gx-Math.round(v.gx))+Math.abs(site.gy-Math.round(v.gy)) === 1) {
    v.lastDuty = v.duty;
    const job = duties[v.duty];
    if (v.duty === 'service' || v.duty === 'crystal') site.wear = Math.max(0,(site.wear ?? 0)-2);
    if (v.duty === 'pasture' && w.season !== 'winter') deposit(w.resources,'food',production(w,'food',1));
    v.skillXp += 1;
    v.mood = Math.min(100,v.mood+2);
    v.bubble = { text: job.title + '完成', ttl: 2 };
    if (v.diary.length === 0 || w.dayCount % 4 === 0) appendDiary(v,'第 '+w.dayCount+' 天，'+job.thought);
  }
  v.task = 'idle';
  v.taskTimer = interrupted ? 0 : 1;
  v.targetBuildingId = null;
  v.path = [];
  delete v.duty;
}
