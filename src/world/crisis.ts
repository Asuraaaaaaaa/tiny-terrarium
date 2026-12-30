import { remember } from './renewal';
import { pushCommunityNews } from './communityNews';
import { defenses, hazards, modes, type Hazard, type Incident, type Point, type WorldMode } from './hazards';
import { recordHome } from './households';
import { resolveNeighborhood, tileAt } from './mapGen';
import { findPath, isWalkable } from './pathfinding';
import { deposit } from './resources';
import { addChronicle, appendDiary, healVillager, loseResidentToDisaster } from './storyteller';
import type { MiracleKind, ResourceKey, Villager, WorldState } from './types';

const localRisks: Record<string, Hazard[]> = {
  tribe_qinglan: ['flood', 'wildfire', 'locust'],
  tribe_yingxue: ['typhoon', 'flood', 'blockade'],
  tribe_lindong: ['blizzard', 'granary', 'collapse'],
  tribe_chitong: ['explosion', 'collapse', 'recession'],
  tribe_xingqiong: ['meteor', 'typhoon', 'epidemic'],
};
const goods = { wood: '木材', stone: '石料', food: '粮食', herbs: '草药', crystal: '水晶' };
const distance = (a: Point, b: Point) => Math.hypot(a.gx - b.gx, a.gy - b.gy);
const nearest = (to: Point) => (a: Point, b: Point) => distance(a, to) - distance(b, to);
const choose = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const point = ({gx, gy}: Point) => ({gx, gy});
const kinds = Object.keys(hazards) as Hazard[];

export function riskWeight(w: WorldState, kind: Hazard) {
  const wet = w.weather === 'rain' || w.weather === 'storm';
  const cold = w.season === 'winter' || w.weather === 'blizzard';
  if (!w.buildings.some(b => b.progress >= 1 && hazards[kind].sites.includes(b.kind))) return 0;
  if (kind === 'blizzard' && !cold && w.biome !== 'alpine') return 0;
  if (kind === 'wildfire' && (wet || cold || !w.tiles.some(t => t.unlocked && t.resource?.type === 'tree' && !t.buildingId))) return 0;
  if ((kind === 'locust' || kind === 'drought') && (cold || wet)) return 0;
  if (kind === 'typhoon' && cold) return 0;
  if (kind === 'flood' && (cold || !w.tiles.some(t => t.unlocked && t.bridge))) return 0;
  const seasonRisk = wet && (kind === 'flood' || kind === 'typhoon') ||
    cold && (kind === 'epidemic' || kind === 'blizzard') ||
    w.season === 'summer' && ['drought', 'locust', 'wildfire'].includes(kind);
  const local = localRisks[w.tribeId]?.includes(kind);
  const repeat = w.crisis.history[0]?.kind === kind;
  const unrest = kind === 'dispute' && w.villagers.some(v => v.mood < 40);
  return (seasonRisk || unrest ? 3 : 1) * (local ? 4 : 1) * (repeat ? .1 : 1);
}

export function likelyRisks(w: WorldState) {
  return kinds.map(kind => ({kind, weight: riskWeight(w, kind)})).filter(x => x.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

function rollRisk(w: WorldState) {
  const pool = likelyRisks(w);
  let roll = Math.random() * pool.reduce((n, risk) => n + risk.weight, 0);
  return pool.find(risk => (roll -= risk.weight) < 0)?.kind;
}

function news(w: WorldState, c: Incident, headline: string, body: string, resolved = false) {
  addChronicle(w, headline + ' · ' + body, resolved ? 'milestone' : 'crisis');
  pushCommunityNews(w, { neighborhood: resolveNeighborhood(w, c.gx, c.gy), category: resolved ? 'event' : 'crisis',
    headline, body });
}

// A* returns the best reachable partial route as well. Only count an actual
// arrival beside a safe work site, never an empty path from the other bank.
function sendTo(w: WorldState, v: Villager, dest: Point, task: 'respond' | 'flee', message: string) {
  const options = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]
    .map(([x,y]) => tileAt(w, dest.gx+x, dest.gy+y))
    .filter(t => t !== null).filter(t => isWalkable(t) && !t.resource?.burning && !t.bridge)
    .sort(nearest(v));
  for (const t of options) {
    const path = findPath(w, v.gx, v.gy, t.gx, t.gy);
    if (distance(path.at(-1) ?? v, t) > .75) continue;
    v.path = path;
    v.task = task;
    v.taskTimer = task === 'flee' ? 32 : 26;
    v.targetTile = point(t);
    v.targetEntityId = v.targetBuildingId = null;
    v.bubble = { text: message, ttl: 3 };
    v.thought = message;
    return true;
  }
  return false;
}

const available = (v: Villager) => !v.carrying && v.illness === 'none' &&
  !['attend_ceremony', 'mourn', 'heal', 'extinguish', 'flee', 'respond'].includes(v.task);

function dispatch(w: WorldState, c: Incident) {
  const repair = c.phase === 'rebuilding';
  const roles = repair ? ['builder', 'engineer'] : ['guard', 'engineer', 'pioneer'];
  const score = (v: Villager) => distance(v,c) - (roles.includes(v.role) ? 15 : 0);
  const people = w.villagers.filter(v => available(v) && v.stage !== 'child' && v.role !== 'healer')
    .sort((a,b) => score(a) - score(b));
  const targets: Point[] = w.buildings.filter(b => c.sites.includes(b.id));
  if (c.bridge) targets.unshift(c.bridge);
  let sent = w.villagers.filter(v => v.task === 'respond').length;
  // Cap route searches on fragmented maps, even if no one can cross.
  for (const v of people.slice(0, 5)) {
    if (sent >= Math.min(4, c.severity + 1)) break;
    const target = targets.length ? targets[sent % targets.length] : c;
    if (sendTo(w, v, target, 'respond', repair ? '一起修好这里！' : '我来搭把手！')) sent++;
  }
}

function eligible(w: WorldState) {
  return w.crisis.mode !== 'peaceful' && w.dayCount >= 5 && w.villagers.length >= 7;
}

export function startIncident(w: WorldState, kind: Hazard) {
  if (!eligible(w) || w.crisis.active || w.crisis.wait > 0 || !riskWeight(w, kind)) return false;
  const spec = hazards[kind];
  const sites = w.buildings.filter(b => b.progress >= 1 && spec.sites.includes(b.kind));
  const bridge = kind === 'flood' ? choose(w.tiles.filter(t => t.bridge && t.unlocked)) : undefined;
  const site = bridge ? sites.sort(nearest(bridge))[0] : choose(sites);
  const severity = w.crisis.mode === 'harsh' ? (Math.random() < .5 ? 3 : 2) : (Math.random() < .35 ? 2 : 1);
  const watch = w.buildings.some(b => b.kind === 'watchtower' && b.progress >= 1);
  const duration = watch ? 32 : 22;
  const c: Incident = {
    ...point(bridge ?? site), kind, day: w.dayCount, severity, phase: 'warning', duration, remaining: duration,
    sites: sites.sort(nearest(site)).slice(0, severity + (bridge ? 1 : 0)).map(b => b.id),
    bridge: bridge && point(bridge), fires: [], relief: false, losses: '', injured: [], evacuated: [], crewSeconds: 0,
  };
  w.crisis.active = c;
  news(w, c, spec.name + '预警', spec.warning);
  const shelter = w.buildings.find(b => b.kind === 'campfire' || b.kind === 'fountain');
  if (shelter) {
    for (const v of w.villagers.filter(v => available(v) && (distance(v, site) < 4 || c.sites.includes(v.homeId ?? ''))).slice(0, 5)) {
      if (sendTo(w, v, shelter, 'flee', '去广场避险！')) c.evacuated.push(v.id);
    }
  }
  return true;
}

function consume(w: WorldState, key: ResourceKey, amount: number) {
  const spent = Math.max(0, Math.min(Math.floor(w.resources[key]), amount));
  w.resources[key] -= spent;
  return spent;
}

function impact(w: WorldState, c: Incident) {
  const spec = hazards[c.kind];
  const fortified = w.crisis.defenses.some(d => d.kind === spec.defense);
  const guard = c.kind === 'raid' && w.villagers.some(v => v.role === 'guard' && v.illness === 'none');
  const stoneBridge = c.bridge && tileAt(w, c.bridge.gx, c.bridge.gy)?.bridgeMaterial === 'stone';
  const severity = c.severity * (fortified ? .65 : 1) * (guard ? .6 : 1) * (c.relief ? .45 : 1) * (stoneBridge ? .8 : 1);
  w.society.unrest = Math.min(65, w.society.unrest + Math.round(22 * severity));
  for (const b of w.buildings) if (c.sites.includes(b.id)) {
    const burned = ['wildfire','explosion','granary','meteor'].includes(c.kind);
    if (burned || ['flood','quake','typhoon','collapse','blizzard'].includes(c.kind)) {
      b.scar = {day:w.dayCount,burned};
    }
    b.wear = Math.min(100, (b.wear ?? 0) + Math.round(18 * severity));
  }
  w.terrainVersion++;
  const loss = spec.stock.map(k => {
    const ratio = (c.kind === 'granary' ? .26 : .14) * severity;
    const lost = consume(w, k, Math.ceil(w.resources[k] * ratio));
    return lost ? goods[k] + ' −' + lost : '';
  }).filter(Boolean);
  c.phase = 'response';
  c.remaining = c.duration = Math.round(58 + 36 * severity);
  if (c.kind === 'wildfire') {
    const trees = w.tiles.filter(t => t.unlocked && !t.buildingId && t.resource?.type === 'tree').sort(nearest(c));
    const first = trees[0];
    if (first) {
      c.fires = [point(first)];
      first.resource!.burning = 36;
      w.terrainVersion++;
    }
  }
  if (spec.tradeClosed && w.merchantShip) w.merchantShip.state = 'departing';
  if (c.kind === 'quake' || c.kind === 'meteor' || c.kind === 'explosion') w.shake = 5;
  if (!w.syncRealWeather && !c.relief && ['flood','typhoon','blizzard'].includes(c.kind)) {
    w.weather = c.kind === 'blizzard' ? 'blizzard' : 'rain';
    w.weatherTimer = 50;
  }

  const hurt = Math.min(w.villagers.length - 6, Math.round((spec.injuries ?? 0) * severity * .66));
  const nearby = w.villagers.filter(v => v.stage !== 'child' && v.illness === 'none' &&
    !c.evacuated.includes(v.id) && v.role !== 'healer' && v.health >= 65).sort(nearest(c));
  for (const v of nearby.slice(0, Math.max(0, hurt))) {
    v.illness = c.kind === 'epidemic' ? 'fever' : 'injured';
    v.illnessTimer = 36 + 6 * c.severity;
    v.health = Math.max(55, v.health - 12 * c.severity);
    c.injured.push(v.id);
    appendDiary(v, `第 ${w.dayCount} 天遭遇${spec.name}，邻居送来了药草。`);
  }
  const morale = c.kind === 'dispute' ? 24 : 8;
  for (const v of w.villagers) v.mood = Math.max(10, v.mood - Math.round(severity * morale));
  if (c.injured.length) loss.push(c.injured.length + ' 人需要救治');
  if (fortified) loss.push(defenses[spec.defense] + '减轻了损失');
  c.losses = loss.join('，') || '居民士气受挫';
  news(w, c, spec.name + ' · 救援', spec.impact + '。' + c.losses + '。新工程暂停。');
  dispatch(w, c);
}

// A still-burning edge can ignite one nearby tree at a time. Firefighters
// and rain can stop propagation before it reaches the rest of the grove.
function spreadFire(w: WorldState, c: Incident) {
  const firebreak = w.crisis.defenses.some(d => d.kind === 'fire');
  if (c.kind !== 'wildfire' || c.relief || firebreak || c.fires.length >= 2 + c.severity ||
      w.weather === 'rain' || w.weather === 'storm') return;
  const edge = c.fires.filter(p => (tileAt(w, p.gx, p.gy)?.resource?.burning ?? 0) > 0);
  if (!edge.length) return;
  const adjacent = w.tiles.filter(t => t.unlocked && !t.buildingId && t.resource?.type === 'tree' &&
    t.resource.growth > .5 && t.resource.burning <= 0 && edge.some(p => distance(p,t) <= 2.5) &&
    !c.fires.some(p => distance(p,t) === 0));
  if (!adjacent.length) return;
  const tree = choose(adjacent);
  tree.resource!.burning = 28;
  c.fires.push(point(tree));
  w.terrainVersion++;
}

function releaseCrew(w: WorldState, c: Incident) {
  for (const v of w.villagers) {
    if (v.task === 'flee' && c.evacuated.includes(v.id)) v.taskTimer = 0;
    if (v.task !== 'respond') continue;
    if (v.path.length === 0) {
      v.skillXp += 6;
      appendDiary(v, `第 ${w.dayCount} 天参与了${hazards[c.kind].name}后的${c.phase === 'rebuilding' ? '重建' : '救援'}。`);
    }
    v.path = [];
    v.targetTile = null;
    v.task = 'idle';
    v.taskTimer = 1;
  }
  for (const p of c.fires) {
    const r = tileAt(w,p.gx,p.gy)?.resource;
    if (r?.burning) r.burning = 0;
  }
  if (c.fires.length) w.terrainVersion++;
  c.fires = [];
}

function rebuild(w: WorldState, c: Incident, offline: boolean) {
  releaseCrew(w, c);
  // No casualty roll on load, in a hidden window, after intervention, or in a small village.
  const patients = w.villagers.filter(v => c.injured.includes(v.id) && v.illness !== 'none');
  const severe = w.crisis.mode === 'harsh' && c.severity === 3 && !c.relief && !offline;
  const protectedSite = w.crisis.defenses.some(d => d.kind === hazards[c.kind].defense);
  if (severe && patients.length && w.villagers.length > 6 && c.crewSeconds < c.duration && !protectedSite) {
    const victim = patients.shift()!;
    loseResidentToDisaster(w, victim);
    c.losses += '，失去居民' + victim.name;
  }
  for (const v of patients) healVillager(v, '救援队', w.dayCount);
  const spec = hazards[c.kind];
  const supplies = ['trade','patrol','health'].includes(spec.defense);
  const first = supplies ? 'food' : 'wood';
  const second = supplies ? 'herbs' : 'stone';
  const cost = 6 + c.severity * 5;
  const a = consume(w, first, cost), b = consume(w, second, cost - 3);
  const short = a + b < 2 * cost - 3;
  c.phase = 'rebuilding';
  // Salvaging slows work if the treasury is empty, but can never deadlock the planner.
  c.remaining = c.duration = (90 + 50 * c.severity) * (short ? 1.45 : 1);
  const bill = `${goods[first]} −${a}、${goods[second]} −${b}`;
  c.losses += ' · 重建耗用' + bill;
  news(w, c, spec.name + '后开始重建', bill + (short ? '。材料不足，居民正在回收旧料。' : '。居民正分批复工。'));
  if (!offline) dispatch(w, c);
}

function finish(w: WorldState, c: Incident, cancelled = false) {
  releaseCrew(w, c);
  const spec = hazards[c.kind];
  const d = spec.defense;
  let result = '警报解除，居民回归日常。';
  if (cancelled) {
    for (const v of w.villagers) {
      if (v.illness !== 'none' && c.injured.includes(v.id)) healVillager(v, '救援队', w.dayCount);
    }
  } else {
    const built = !w.crisis.defenses.some(x => x.kind === d);
    if (built) {
      const siteId = c.sites.find(id => !w.crisis.defenses.some(x => x.siteId === id)) ?? c.sites[0];
      w.crisis.defenses.push({ kind: d, siteId });
      w.terrainVersion++;
    }
    // Restoring a damaged district also restores confidence. Without this
    // release, repeated severe incidents could keep all public works idle.
    w.society.unrest = Math.max(0, Math.round(w.society.unrest * .78) - w.crisis.defenses.length);
    result = (built ? '增设' : '修缮') + defenses[d] + '，生产恢复。';
    if (c.kind === 'meteor') {
      const gain = deposit(w.resources, 'crystal', 12);
      if (gain) result += `从陨石中提炼出 ${gain} 枚水晶。`;
    }
    w.terrainVersion++;
    remember(w, 'town', spec.name + '过后，' + result, false);
    for (const b of w.buildings) if (c.sites.includes(b.id)) {
      b.wear = 0;
      if (b.kind === 'house') recordHome(b, w.dayCount, spec.name + '后翻修');
    }
    for (const v of w.villagers) v.mood = Math.min(100, v.mood + 8);
  }
  const summary = [c.losses, c.aidFrom && c.aidFrom + '送来援助', result].filter(Boolean).join(' · ');
  w.crisis.history.unshift({ day: c.day, kind: c.kind, result: summary });
  w.crisis.history.length = Math.min(12, w.crisis.history.length);
  w.crisis.active = null;
  w.crisis.wait = Math.round((w.crisis.mode === 'harsh' ? 230 : 500) * (1 + Math.random()));
  news(w, c, spec.name + (cancelled ? '解除' : '重建完成'), result, true);
}

export function setWorldMode(w: WorldState, mode: WorldMode) {
  if (!Object.hasOwn(modes, mode) || mode === w.crisis.mode) return;
  w.crisis.mode = mode;
  if (mode === 'peaceful' && w.crisis.active) finish(w, w.crisis.active, true);
}

export function tickCrisis(w: WorldState, dt: number) {
  const state = w.crisis, c = state.active;
  if (!c) {
    if (!eligible(w)) return;
    state.wait = Math.max(0, state.wait - dt);
    if (state.wait > 0) return;
    const next = rollRisk(w);
    if (!next || !startIncident(w, next)) state.wait = 60;
    return;
  }
  if (c.phase === 'warning') {
    c.remaining -= dt;
    if (c.remaining <= 0) impact(w, c);
    return;
  }
  let crew = 0;
  for (const v of w.villagers) {
    if (v.task === 'respond' && v.illness === 'none' && !v.path.length && v.targetTile && distance(v, v.targetTile) < .8) crew++;
  }
  c.crewSeconds += dt * crew;
  const before = c.remaining;
  c.remaining -= dt * (1 + .28 * crew + (c.aidFrom ? .25 : 0));
  if (c.remaining <= 0) {
    if (c.phase === 'response') rebuild(w, c, false);
    else finish(w, c);
  } else if (Math.floor(before / 9) !== Math.floor(c.remaining / 9)) {
    if (c.phase === 'response') spreadFire(w, c);
    dispatch(w, c);
  }
}

// A hidden village can finish an existing effort. Never roll a new disaster
// or replay the impact of one that was already saved.
export function offlineRescue(w: WorldState) {
  const c = w.crisis.active;
  if (!c) return;
  c.remaining -= 40;
  if (c.remaining > 0) return;
  if (c.phase === 'response') rebuild(w, c, true);
  else finish(w, c, c.phase === 'warning');
}

export function helpIncident(w: WorldState, kind: MiracleKind, clearSky: boolean) {
  const c = w.crisis.active;
  if (!c || c.relief) return;
  const weather = clearSky ? ['flood','typhoon','blizzard'] : ['wildfire','drought','granary'];
  const match = (kind === 'rain' && weather.includes(c.kind)) ||
    (kind === 'heal' && (c.injured.length || hazards[c.kind].injuries)) ||
    (kind === 'fireworks' && c.kind === 'dispute') || kind === 'bless';
  if (!match) return;
  c.relief = true;
  if (c.phase !== 'warning') c.remaining *= .55;
  addChronicle(w, '神迹支援了' + hazards[c.kind].name + (c.phase === 'warning' ? '的防备，预计损失减轻。' : '后的工作，进度加快。'), 'wonder');
}
