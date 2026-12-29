import { portsClosed, type Incident } from './hazards';
import { recordHome } from './households';
import { formatClock, nextId, resolveNeighborhood } from './mapGen';
import { isWalkable } from './pathfinding';
import type { RealmState, RealmTribeSummary } from './realm';
import { capacity } from './resources';
import type { ResourceKey, SerializedWorldV3, Villager, WorldState } from './types';

export const goods = { food: '粮', wood: '木', herbs: '草药', stone: '石', crystal: '水晶' };
export const vessels = { trade: '商船', barter: '商队', relief: '救援船', move: '迁居船' };
export type Cargo = Partial<Record<ResourceKey, number>>;
export interface Voyage {
  id: string;
  from: string;
  to: string;
  elapsed: number;
  duration: number;
  waiting?: boolean;
  kind: keyof typeof vessels;
  cargo: Cargo;
  passenger?: Villager;
  incident?: string;
}

export function incoming(realm: Pick<RealmState, 'voyages'>, id: string) {
  return realm.voyages?.filter(v => v.passenger && v.to === id).length ?? 0;
}

export function usesPort(ships: Voyage[] | undefined, id: string) {
  return !!ships?.some(v => v.from === id || v.to === id);
}

export function manifest(v: Voyage) {
  return v.passenger?.name ?? (Object.keys(v.cargo) as ResourceKey[])
    .map(k => goods[k] + ' ×' + v.cargo[k]).join('、');
}

export function voyageTitle(v: Voyage, tribes: RealmTribeSummary[]) {
  const name = (id: string) => tribes.find(t => t.id === id)?.name.replace(/部落$/, '') ?? '';
  return name(v.from) + ' → ' + name(v.to) + ' · ' + vessels[v.kind] + ' · ' + manifest(v);
}

// Dispatchers validate and debit both ledgers before the next realm snapshot.
// Elapsed time belongs to the shared online clock, independent of island days.
export function sail(realm: RealmState, from: string, to: string, kind: Voyage['kind'],
  cargo: Cargo, passenger?: Villager, disaster?: Incident) {
  const a = realm.tribes.find(t => t.id === from)!;
  const b = realm.tribes.find(t => t.id === to)!;
  const distance = Math.hypot(b.mapX - a.mapX, b.mapY - a.mapY);
  const duration = Math.round((30 + Math.min(55, distance * .65)) * (kind === 'relief' ? .5 : 1));
  (realm.voyages ??= []).push({ id: nextId('ship'), from, to, kind, cargo, passenger, elapsed: 0, duration,
    incident: disaster && disaster.kind + '/' + disaster.day });
}

// Never silently discard an invalid manifest. The origin has already paid.
export function validFleet(ships: Voyage[] | undefined, ports: Set<string>, people: Set<string>) {
  if (ships === undefined) return true;
  if (!Array.isArray(ships)) return false;
  const ids = new Set<string>();
  for (const v of ships) {
    if (!v || !v.id || typeof v.id !== 'string' || ids.has(v.id) ||
        !ports.has(v.from) || !ports.has(v.to) || v.from === v.to ||
        typeof v.kind !== 'string' || !Object.hasOwn(vessels, v.kind) || !Number.isFinite(v.elapsed) ||
        !Number.isFinite(v.duration) || v.duration <= 0 || v.duration > 120 || v.elapsed < 0 ||
        v.elapsed > v.duration || !v.cargo || typeof v.cargo !== 'object' || Array.isArray(v.cargo)) return false;
    ids.add(v.id);
    const p = v.passenger;
    if (v.kind === 'move') {
      if (!p || p.stage !== 'adult' || typeof p.role !== 'string' || typeof p.id !== 'string' || !p.id || people.has(p.id) || !p.name || typeof p.name !== 'string' ||
          !p.appearance || !Number.isFinite(p.health) || !Number.isFinite(p.gx) || !Number.isFinite(p.gy) ||
          ![p.path,p.parents,p.children,p.petIds,p.friends,p.diary].every(list =>
            Array.isArray(list) && list.every(item => typeof item === 'string')) || Object.keys(v.cargo).length) return false;
      people.add(p.id);
    } else if (p || !Object.keys(v.cargo).length || Object.entries(v.cargo).some(([key,n]) =>
      !Object.hasOwn(capacity, key) || !Number.isSafeInteger(n) || n <= 0 || n > capacity[key as ResourceKey])) return false;
  }
  return true;
}

type Port = WorldState | SerializedWorldV3;

function land(town: Port, p: Villager) {
  if (town.villagers.some(v => v.id === p.id)) return false;
  // A player can rebuild or move the reserved house while the boat is at sea.
  const houses = town.buildings.filter(b => b.kind === 'house' && !b.burning &&
    (b.progress >= 1 || b.targetLevel > b.level) && town.villagers.filter(v => v.homeId === b.id).length < b.level + 2);
  const home = houses.find(b => b.id === p.homeId) ?? houses[0];
  const target = home ?? town.buildings.find(b => b.kind === 'campfire') ?? p;
  let spot, nearest = Infinity;
  for (const t of town.tiles) {
    if (!isWalkable(t) || t.bridge || t.resource?.burning) continue;
    const d = (t.gx-target.gx)**2 + (t.gy-target.gy)**2;
    if (d < nearest) { spot = t; nearest = d; }
  }
  if (!spot) return false;
  p.gx = spot.gx;
  p.gy = spot.gy;
  p.tribeId = spot.zone;
  p.neighborhood = resolveNeighborhood(town, target.gx, target.gy);
  p.homeId = home?.id ?? null;
  p.settledDay = town.lastArrivalDay = town.dayCount;
  if (home) recordHome(home, town.dayCount, p.name + ' 从外岛迁入');
  town.villagers.push(p);
  return true;
}

function dock(realm: RealmState, active: WorldState, ship: Voyage) {
  const slot = realm.tribes.find(t => t.id === ship.to)!;
  const from = realm.tribes.find(t => t.id === ship.from)!;
  const town: Port = slot.id === active.tribeId ? active : JSON.parse(slot.worldJson);
  if (portsClosed(town.crisis) || (ship.passenger && !land(town, ship.passenger))) return false;
  // Stock may have filled up in transit. Honour the original reservation;
  // regular deposits pause until the surplus has been consumed.
  for (const key of Object.keys(ship.cargo) as ResourceKey[]) town.resources[key] += ship.cargo[key]!;
  const c = town.crisis?.active;
  if (ship.kind === 'relief' && c && ship.incident === c.kind + '/' + c.day) c.aidFrom = from.name;
  const text = from.name + '的' + vessels[ship.kind] + '抵港，' + manifest(ship) +
    (ship.passenger ? '已在' + slot.name + '落脚。' : '已签收。');
  town.chronicle.unshift({ id: nextId('chr'), day: town.dayCount, season: town.season,
    clock: formatClock(town.timeOfDay), tone: ship.passenger ? 'milestone' : 'life', text });
  town.chronicle.length = Math.min(160, town.chronicle.length);
  if (town !== active) slot.worldJson = JSON.stringify(town);
  else if (ship.passenger) {
    active.incomingResidents = Math.max(0, (active.incomingResidents ?? 0) - 1);
    active.terrainVersion++;
  }
  slot.villagerCount = town.villagers.length;
  return true;
}

export function advanceVoyages(realm: RealmState, active: WorldState, seconds: number) {
  const ships = realm.voyages;
  if (!ships?.length || active.tribeId !== realm.activeTribeId || !Number.isFinite(seconds) || seconds <= 0) return false;
  let arrived = false;
  for (let i = ships.length - 1; i >= 0; i--) {
    const ship = ships[i];
    ship.elapsed += seconds;
    if (ship.elapsed < ship.duration) continue;
    if (dock(realm, active, ship)) {
      ships.splice(i, 1);
      arrived = true;
    } else {
      ship.waiting = true;
      ship.elapsed = Math.max(0, ship.duration - 4);
    }
  }
  return arrived;
}
