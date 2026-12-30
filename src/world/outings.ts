import { tileAt } from './mapGen';
import { isWalkable, reserved, routeTo, type GridPoint } from './pathfinding';
import type { Pet, Villager, WorldState } from './types';

const names = {
  family: '陪孩子去广场玩',
  shade: '在树下歇脚聊天',
  friends: '和好友散步',
  couple: '一起在街巷散步',
  home: '结伴回家',
  shelter: '去屋檐下避雨雪',
};
type Activity = keyof typeof names;
interface Visit {
  kind: Activity;
  friend?: Villager;
  until: number;
}
const visits = new WeakMap<Villager, Visit>();
const invited = new WeakMap<Villager, number>();
const next = new WeakMap<WorldState, number>();
const distance = (a: GridPoint, b: GridPoint) => Math.hypot(a.gx - b.gx, a.gy - b.gy);
const free = (v: Villager) =>
  (v.task === 'idle' || v.task === 'wander') && !v.path.length && !v.carrying && v.illness === 'none';
export const wetWeather = (w: WorldState) => ['rain', 'storm', 'blizzard'].includes(w.weather);

export function activity(v: Villager) {
  return v.task === 'socialize' ? visits.get(v)?.kind : undefined;
}

// Walk at the slower partner's pace on a shared stretch. A resident
// trailing by several steps keeps their own speed until they catch up.
export function pairedPace(v: Villager, speed: number) {
  const friend = visits.get(v)?.friend;
  if (!friend?.path.length || friend.task !== 'socialize' || visits.get(friend)?.friend !== v) return speed;
  const remaining = (p: Villager) => p.path.length - 1 + distance(p, p.path[0]);
  const lead = remaining(friend) - remaining(v);
  if (lead < -1) return speed;
  const pace = friend.stage === 'elder' ? .95 : friend.stage === 'child' ? 1.55 : 1.38;
  return Math.min(speed, pace) * Math.max(.55, 1 - Math.max(0, lead - 1) * .2);
}

// Both participants must have complete routes before either one leaves.
// Keep paired visits transient, so a reload simply finishes two ordinary social tasks.
function invite(w: WorldState, kind: Activity, spot: GridPoint, a: Villager, b?: Villager) {
  const places = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ]
    .map(([x, y]) => tileAt(w, spot.gx + x, spot.gy + y))
    .filter((t) => t && isWalkable(t) && !t.bridge && t.resource?.type !== 'tree' && !reserved(w, a, t))
    .sort((x, y) => distance(x!, a) - distance(y!, a));
  for (const t of places.slice(0, 3)) {
    const route = routeTo(w, a, t!);
    if (!route || route.length > 18) continue;
    const other = b && places.find((p) => distance(p!, t!) === 1 && !reserved(w, b, p!));
    const second = b && other && routeTo(w, b, other);
    if (b && (!second || second.length > 18)) continue;
    const start = (v: Villager, path: GridPoint[], friend?: Villager) => {
      v.task = 'socialize';
      v.path = path;
      v.taskTimer = 8;
      v.thought = friend ? friend.name + ' 和我约好' + names[kind] + '。' : names[kind] + '。';
      if (kind === 'home') v.lastReturnDay = w.dayCount;
      visits.set(v, { kind, friend, until: w.elapsed + 32 });
      invited.set(v, w.elapsed + 42);
    };
    start(a, route, b);
    if (b && second) start(b, second, a);
    return true;
  }
  return false;
}

export function planOuting(w: WorldState, needsHealer = false) {
  if (w.crisis.active || w.ceremonies.length || w.timeOfDay < 7 || w.timeOfDay >= 22) return false;
  const idle = w.villagers.filter(
    (v) => (!needsHealer || v.role !== 'healer') && free(v) && (invited.get(v) ?? 0) <= w.elapsed,
  );
  if (!idle.length) return false;
  const rain = wetWeather(w);
  const dusk = w.timeOfDay >= 18;
  const sites = w.buildings.filter((b) => b.progress >= 1 && !b.burning);
  const square = sites.find((b) => b.kind === 'fountain') ?? sites.find((b) => b.kind === 'campfire');
  const close = (a: Villager, b: Villager) => a !== b && distance(a, b) < 9;
  const origin = Math.floor(w.elapsed / 4) % idle.length;
  for (let i = 0; i < idle.length; i++) {
    const a = idle[(origin + i) % idle.length];
    const home = a.homeId && sites.find((b) => b.id === a.homeId);
    const mate = a.partnerId && idle.find((v) => v.id === a.partnerId && v.partnerId === a.id && close(a, v));
    if (
      home &&
      (dusk || rain) &&
      mate &&
      mate.homeId === a.homeId &&
      a.lastReturnDay !== w.dayCount &&
      mate.lastReturnDay !== w.dayCount
    ) {
      return invite(w, 'home', home, a, mate);
    }
    if (rain) {
      if (home && distance(a, home) < 12) return invite(w, 'shelter', home, a);
      continue;
    }
    if (dusk) continue;
    if (a.stage === 'child' && square) {
      const parent = idle.find((v) => a.parentIds?.includes(v.id) && close(a, v));
      if (parent) return invite(w, 'family', square, a, parent);
    }
    if (a.stage === 'elder') {
      const peer = idle.find((v) => v.stage === 'elder' && close(a, v));
      const tree = w.tiles.find(
        (t) =>
          t.unlocked &&
          t.resource?.type === 'tree' &&
          !t.resource.burning &&
          t.resource.growth >= 0.75 &&
          distance(t, a) < 6,
      );
      if (tree) return invite(w, 'shade', tree, a, peer);
    }
    const friend =
      mate || idle.find((v) => close(a, v) && (a.friends.includes(v.name) || v.friends.includes(a.name)));
    if (!friend) continue;
    const stops = sites.filter((b) => distance(a, b) > 2 && distance(a, b) < 10);
    const stop = stops.length ? stops[Math.floor(w.elapsed / 4) % stops.length] : square;
    if (stop) return invite(w, mate ? 'couple' : 'friends', stop, a, friend);
  }
  return false;
}

export function scheduleOuting(w: WorldState, needsHealer: boolean) {
  if ((next.get(w) ?? 4) > w.elapsed) return;
  next.set(w, w.elapsed + 4);
  planOuting(w, needsHealer);
}

export function checkVisit(w: WorldState, v: Villager, danger: boolean) {
  const visit = visits.get(v);
  if (!visit) return;
  const { friend, kind } = visit;
  if (v.task !== 'socialize') {
    visits.delete(v);
    return;
  }
  if (
    danger ||
    v.illness !== 'none' ||
    visit.until <= w.elapsed ||
    (friend && (visits.get(friend)?.friend !== v || !w.villagers.includes(friend))) ||
    (kind !== 'home' && wetWeather(w) !== (kind === 'shelter'))
  ) {
    visits.delete(v);
    v.task = 'idle';
    v.taskTimer = 0;
    v.path = [];
    return;
  }
  if (friend && !v.path.length) {
    if (friend.path.length) v.taskTimer = 8;
    else v.facing = friend.gx - friend.gy > v.gx - v.gy ? 1 : -1;
  }
}

const sheltered = new WeakMap<Pet, { path: GridPoint[]; home: string }>();
const retry = new WeakMap<Pet, number>();

export function shelterCat(w: WorldState, p: Pet, dt: number) {
  if (p.species !== 'cat') return false;
  if (!wetWeather(w)) {
    if (sheltered.delete(p)) {
      p.state = 'wander';
      p.stateTimer = 0;
    }
    return false;
  }
  if (w.elapsed < (retry.get(p) ?? 0)) return false;
  let plan = sheltered.get(p);
  if (!plan) {
    retry.set(p, w.elapsed + 5);
    const homes = w.buildings
      .filter((b) => b.kind === 'house' && b.progress >= 1 && !b.burning && distance(b, p) < 12)
      .sort((a, b) => distance(a, p) - distance(b, p));
    for (const b of homes.slice(0, 2)) {
      for (const [x, y] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]) {
        const path = routeTo(w, p, { gx: b.gx + x, gy: b.gy + y });
        if (!path || path.length > 16) continue;
        plan = { path, home: b.id };
        break;
      }
      if (plan) break;
    }
    if (!plan) return false;
    sheltered.set(p, plan);
    retry.delete(p);
    p.bubble = { text: '躲躲雨雪', ttl: 2 };
  }
  const goal = plan.path[0];
  const homeId = plan.home;
  if (
    !w.buildings.some((b) => b.id === homeId && !b.burning) ||
    (goal && !isWalkable(tileAt(w, goal.gx, goal.gy)))
  ) {
    sheltered.delete(p);
    return false;
  }
  p.stateTimer = 2;
  p.targetGx = goal?.gx ?? p.gx;
  p.targetGy = goal?.gy ?? p.gy;
  if (!goal) {
    p.state = 'nap';
    return true;
  }
  const d = distance(p, goal);
  p.state = 'wander';
  p.facing = goal.gx - p.gx > goal.gy - p.gy ? 1 : -1;
  const step = Math.min(1, (1.65 * dt) / Math.max(d, 0.001));
  p.gx += (goal.gx - p.gx) * step;
  p.gy += (goal.gy - p.gy) * step;
  if (step === 1) plan.path.shift();
  return true;
}

export function restWithOwner(p: Pet, v: Villager) {
  if (
    v.path.length ||
    v.carrying ||
    !['idle', 'socialize', 'pet_care', 'warm'].includes(v.task) ||
    distance(p, v) > 1.25 ||
    p.state === 'nap'
  )
    return false;
  p.state = 'nap';
  p.stateTimer = 5;
  p.targetGx = p.gx;
  p.targetGy = p.gy;
  p.facing = v.gx - v.gy > p.gx - p.gy ? 1 : -1;
  if (v.task === 'idle' && v.illness === 'none') {
    v.task = 'pet_care';
    v.taskTimer = 3;
    v.facing = p.facing === 1 ? -1 : 1;
    v.thought = '揉揉' + p.name + '的耳朵，陪它打个盹。';
    p.bubble = { text: '好舒服…', ttl: 2 };
  }
  return true;
}

// The saved target is always the next safe step, never a point across a wall.
const playRoutes = new WeakMap<Pet, { state: Pet['state']; steps: GridPoint[] }>();
export function petTrip(w: WorldState, p: Pet, goal: GridPoint, limit: number) {
  const path = routeTo(w, p, { gx: Math.round(goal.gx), gy: Math.round(goal.gy) });
  if (!path?.length || path.length > limit) return false;
  playRoutes.set(p, { state: p.state, steps: path });
  p.targetGx = path[0].gx;
  p.targetGy = path[0].gy;
  return true;
}

export function advancePetTrip(w: WorldState, p: Pet) {
  const plan = playRoutes.get(p);
  if (!plan) return;
  const step = plan.steps[0];
  if (p.state !== plan.state || p.targetGx !== step.gx || p.targetGy !== step.gy) {
    playRoutes.delete(p);
    return;
  }
  if (Math.hypot(step.gx - p.gx, step.gy - p.gy) <= .2 && isWalkable(tileAt(w, step.gx, step.gy))) {
    p.gx = step.gx;
    p.gy = step.gy;
    plan.steps.shift();
  }
  const next = plan.steps[0];
  if (!next) { playRoutes.delete(p); return; }
  if (!isWalkable(tileAt(w, next.gx, next.gy))) {
    playRoutes.delete(p);
    if (petTrip(w, p, plan.steps.at(-1)!, 8)) return;
    p.stateTimer = 0;
    p.targetGx = p.gx;
    p.targetGy = p.gy;
    return;
  }
  p.targetGx = next.gx;
  p.targetGy = next.gy;
}

export function playDogs(w: WorldState, p: Pet) {
  if (p.species !== 'dog' || p.state !== 'wander' || wetWeather(w)) return false;
  const friend = w.pets.find((q) => q !== p && q.species === 'dog' && q.state === 'wander' && distance(p, q) < 3);
  if (!friend) return false;
  const start = tileAt(w, p.gx, p.gy);
  if (!start || !isWalkable(start)) return false;
  const path = routeTo(w, p, { gx: Math.round(friend.gx), gy: Math.round(friend.gy) });
  if (!path?.length || path.length > 3) return false;
  // The reverse route uses exactly the same legal corners.
  const back = path.slice(0, -1).reverse().concat({ gx: start.gx, gy: start.gy });
  for (const [dog, target] of [
    [p, friend],
    [friend, p],
  ] as const) {
    dog.state = 'play';
    dog.stateTimer = 2.5;
    const steps = dog === p ? path : back;
    playRoutes.set(dog, { state: 'play', steps });
    dog.targetGx = steps[0].gx;
    dog.targetGy = steps[0].gy;
    dog.facing = target.gx - target.gy > dog.gx - dog.gy ? 1 : -1;
    dog.bubble = { text: '汪！', ttl: 1.4 };
  }
  return true;
}
