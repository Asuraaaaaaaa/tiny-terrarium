import { addChronicle } from './chronicle';
import { recordHome } from './households';
import { resolveNeighborhood } from './mapGen';
import { hasWork, townStage, type Memory } from './society';
import { NEIGHBORHOOD_META, type Building, type NeighborhoodId, type WorldState } from './types';

export function remember(w: WorldState, kind: Memory['kind'], text: string, announce = true) {
  w.society.memories.unshift({ day: w.dayCount, text, kind });
  if (w.society.memories.length > 40) w.society.memories.length = 40;
  if (announce) addChronicle(w, text, 'milestone');
}

export function maintained(b: Building) {
  return b.progress >= 1 && !['memorial','campfire','fence','lantern','sky_wonder'].includes(b.kind);
}

export function ageingSites(w: WorldState) {
  return w.buildings.filter(b => maintained(b) && (b.wear ?? 0) >= 60)
    .sort((a, b) => b.wear! - a.wear!);
}

export function repairCost(w: WorldState, b: Building) {
  const old = (b.wear ?? 0) >= 85;
  return { wood: (old ? 12 : 8) - (hasWork(w, 'guild') ? 3 : 0), stone: old ? 6 : 4 };
}

export function repair(w: WorldState, site: string, free = false) {
  const b = w.buildings.find(b => b.id === site);
  if (!b || !maintained(b) || (b.wear ?? 0) < 60) return false;
  if (w.crisis.active || b.burning > 0) return false;
  const cost = repairCost(w, b);
  if (!free) {
    if (w.resources.wood < cost.wood || w.resources.stone < cost.stone) return false;
    w.resources.wood -= cost.wood;
    w.resources.stone -= cost.stone;
  }
  b.wear = 0;
  if (b.kind === 'house') recordHome(b, w.dayCount, '邻里合力翻修宅院');
  w.society.repairs++;
  w.terrainVersion++;
  return true;
}

export function districts(w: WorldState) {
  const stats = new Map<NeighborhoodId, { sites: Building[]; residents: number; worn: number }>();
  for (const b of w.buildings) {
    if (!maintained(b)) continue;
    const id = resolveNeighborhood(w, b.gx, b.gy);
    const row = stats.get(id) ?? { sites: [], residents: 0, worn: 0 };
    row.sites.push(b);
    if ((b.wear ?? 0) >= 60) row.worn++;
    row.residents += w.villagers.filter(v => v.homeId === b.id).length;
    stats.set(id, row);
  }
  return [...stats].map(([id, row]) => ({ id, ...row, ...NEIGHBORHOOD_META[id] }));
}

function rotateQuarter(w: WorldState) {
  const options = districts(w).filter(d => d.sites.length > d.worn && d.residents > 0);
  const previous = w.society.quarter;
  if (previous && w.dayCount % 5 !== 1 && options.some(d => d.id === previous)) return;
  const next = options.filter(d => d.id !== previous);
  const chosen = next.length ? next[Math.floor(Math.random() * next.length)] : options[0];
  w.society.quarter = chosen?.id;
  if (!chosen || previous === chosen.id) return;
  w.terrainVersion++;
  addChronicle(w, chosen.name + '接过街坊花灯，居民轮流开集，邻居们也来搭把手。');
}

export function prosperityFactors(w: WorldState) {
  const count = Math.max(1, w.villagers.length);
  const average = w.villagers.reduce((n, v) => n + (v.mood + v.health) / 2, 0) / count;
  const reserves = Math.min(24, Math.floor(w.resources.food / count * 5));
  const health = Math.round(average * .35);
  const homes = Math.round(20 * w.villagers.filter(v => v.homeId).length / count);
  const materials = Math.min(21, Math.floor((w.resources.wood + w.resources.stone) / 9));
  const wear = Math.min(30, 3 * ageingSites(w).length);
  return { reserves, health, homes, materials, wear };
}

// World age on disk is not a maintenance bill. Give older saved towns a
// staggered first cycle, then accrue wear only for days actually simulated.
export function upkeep(w: WorldState) {
  const s = w.society;
  if (w.dayCount < 5 || w.villagers.length < 7) return;
  const calm = w.crisis.mode === 'peaceful';
  const severe = w.weather === 'storm' || w.weather === 'blizzard';
  for (const b of w.buildings) {
    if (!maintained(b) || b.builtDay >= w.dayCount) continue;
    const offset = (b.gx * 37 + b.gy * 13) % 53;
    const before = b.wear ?? Math.min(offset, Math.max(0, (w.dayCount - (b.builtDay ?? w.dayCount)) * 2));
    const damage = 2 + ((w.dayCount + offset) % 3) + (severe ? 2 : 0);
    b.wear = Math.min(calm ? 59 : 100, before + damage);
    if ((before < 60) !== (b.wear < 60)) w.terrainVersion++;
  }
  if (!w.crisis.active) {
    const workers = w.villagers.filter(v => v.stage !== 'child' && v.illness === 'none' &&
      (v.role === 'engineer' || v.role === 'builder')).length;
    const crews = 1 + Number(workers >= 2) + Number(hasWork(w, 'guild'));
    for (const b of ageingSites(w).slice(0, crews)) {
      const cost = repairCost(w, b);
      if (w.resources.wood >= cost.wood + 20 && w.resources.stone >= cost.stone + 12) repair(w, b.id);
      else if (b.wear! >= 90 && w.dayCount % 3 === 0) {
        // Salvage arrests decay, without supplying free finished renovations.
        b.wear = 68;
      }
    }
  }
  rotateQuarter(w);
  if (!w.crisis.active) {
    for (const v of w.villagers) {
      const home = w.buildings.find(b => b.id === v.homeId);
      if (home && (home.wear ?? 0) >= 60) v.mood = Math.max(10, v.mood - 4);
      else if (home && v.neighborhood === s.quarter) v.mood = Math.min(100, v.mood + 5);
    }
  }
  const f = prosperityFactors(w);
  const old = townStage(s.rating);
  if (!w.crisis.active) s.unrest = Math.max(0, s.unrest - (hasWork(w, 'beacon') ? 13 : 8));
  const goal = Math.max(0, Math.min(100, f.reserves + f.health + f.homes + f.materials - f.wear - s.unrest));
  s.rating += Math.min(10, Math.max(-18, goal - s.rating));
  if (townStage(s.rating) !== old) {
    const reason = s.unrest ? '灾后人心尚未安定' : f.wear >= 9 ? '多处建筑年久失修' :
      f.reserves < 14 ? '粮食储备吃紧' : f.materials < 10 ? '工地缺少建材' : '居民在街巷间安居乐业';
    remember(w, 'town', `村庄从「${old}」转为「${townStage(s.rating)}」，${reason}。`);
  }
}
