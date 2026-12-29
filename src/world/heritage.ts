import { addChronicle } from './chronicle';
import { ageingSites, remember, repair, upkeep } from './renewal';
import { chances, hasWork, workIds, works, type Chance, type Work } from './society';
import type { BuildingKind, WorldState } from './types';

const sites: Record<Work, BuildingKind[]> = {
  canals: ['farm','windmill','fountain'],
  guild: ['steam_works','market','library','storehouse'],
  beacon: ['dock','balloon_port','observatory'],
};

function projectSite(w: WorldState, id: Work) {
  for (const kind of sites[id]) {
    const site = w.buildings.find(b => b.kind === kind && b.progress >= 1);
    if (site) return site;
  }
}

export function availableWorks(w: WorldState) {
  return workIds.filter(id => !hasWork(w, id) && projectSite(w, id));
}

export function startWork(w: WorldState, id: Work) {
  const s = w.society;
  if (w.era < 5 || s.project || w.crisis.active || !workIds.includes(id) || hasWork(w, id)) return false;
  const site = projectSite(w, id);
  if (!site) return false;
  s.project = { id, days: 0, site: site.id };
  s.pause = false;
  w.terrainVersion++;
  addChronicle(w, '居民选定了新工程「' + works[id].name + '」，明日起分期备料。', 'growth');
  return true;
}

export function workStatus(w: WorldState) {
  const s = w.society;
  if (w.era < 5) return '时代 5 开放';
  if (s.pause) return '已暂停工程';
  if (w.crisis.active) return '人手调往灾区';
  if (!s.project) return s.finished.length === workIds.length ? '全部落成' :
    availableWorks(w).length ? '居民将在次日选址' : '等待配套建筑落成';
  if (s.rating < 55) return '等村庄恢复安定';
  const { wood, stone } = works[s.project.id];
  if (w.resources.food < 65 || w.resources.wood < wood + 35 || w.resources.stone < stone + 25) return '优先储备口粮和建材';
  return '';
}

function progress(w: WorldState, bonus = 0) {
  const s = w.society, p = s.project;
  if (!p || w.crisis.active || s.pause || (!bonus && workStatus(w))) return false;
  const spec = works[p.id];
  if (!bonus) {
    w.resources.wood -= spec.wood;
    w.resources.stone -= spec.stone;
  }
  const before = Math.floor(p.days * 3 / spec.days);
  p.days += bonus || 1;
  if (p.days >= spec.days) {
    s.finished.push({ id: p.id, day: w.dayCount, site: p.site });
    delete s.project;
    remember(w, 'work', spec.name + '落成。' + spec.effect + '。');
    w.terrainVersion++;
  } else {
    const stage = Math.floor(p.days * 3 / spec.days);
    if (before !== stage) addChronicle(w, spec.name + '进入新阶段，居民开始' + spec.stages[stage] + '。', 'growth');
  }
  return true;
}

export function takeChance(w: WorldState, id: Chance) {
  const s = w.society;
  if (s.opportunity?.id !== id || w.crisis.active || !Object.hasOwn(chances, id)) return false;
  if (id === 'plans' && !progress(w, 2)) return false;
  if (id === 'seeds') s.harvestUntil = w.dayCount + 3;
  if (id === 'artisans') {
    const sites = ageingSites(w).slice(0, 2);
    if (!sites.some(b => !b.burning)) return false;
    for (const b of sites) repair(w, b.id, true);
  }
  if (id === 'fair') {
    for (const v of w.villagers) v.mood = Math.min(100, v.mood + 16);
    s.unrest = Math.max(0, s.unrest - 18);
    w.festival = { name: '春山戏班巡演', timer: 36 };
  }
  delete s.opportunity;
  remember(w, 'chance', chances[id].name + '来到村庄，' + chances[id].benefit + '。');
  return true;
}

function opportunities(w: WorldState) {
  const s = w.society;
  if (s.opportunity) {
    if (s.opportunity.expires > w.dayCount) return;
    // The wallpaper must stay playable without intervention.
    if (!takeChance(w, s.opportunity.id)) {
      const name = chances[s.opportunity.id].name;
      delete s.opportunity;
      for (const v of w.villagers) v.skillXp += 3;
      remember(w, 'chance', name + '暂时派不上用场，居民整理了笔记，学到了一些新手艺。');
    }
    return;
  }
  if (s.nextChance > w.dayCount) return;
  const pool: Chance[] = ['seeds','fair'];
  if (ageingSites(w).length) pool.push('artisans');
  if (s.project && !s.pause) pool.push('plans');
  const id = pool[Math.floor(Math.random() * pool.length)];
  s.opportunity = { id, expires: w.dayCount + 2 };
  s.nextChance = w.dayCount + 5 + Math.floor(Math.random() * 5);
  addChronicle(w, chances[id].text + ' 可在年鉴的「兴衰曲线」中查看。', 'wonder');
}

export function advanceSociety(w: WorldState) {
  const s = w.society;
  if (s.lastDay === w.dayCount) return;
  s.lastDay = w.dayCount;
  upkeep(w);
  if (w.dayCount < 5 || w.villagers.length < 7) return;
  if (w.crisis.active) {
    if (s.opportunity) s.opportunity.expires++;
    return;
  }
  if (w.era >= 5 && !s.pause) {
    if (s.project) progress(w);
    else {
      const pool = availableWorks(w);
      if (pool.length) startWork(w, pool[Math.floor(Math.random() * pool.length)]);
    }
  }
  opportunities(w);
}
