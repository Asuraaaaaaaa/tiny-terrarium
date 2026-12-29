import { addChronicle, appendDiary } from './chronicle';
import { goods, incoming, sail } from './voyages';
import { portsClosed } from './hazards';
import { homes, populationRoom, recordHome, residents } from './households';
import { formatClock, nextId, resolveNeighborhood } from './mapGen';
import { isWalkable } from './pathfinding';
import { hydrateWorldFromJson } from './persistence';
import type { RealmState } from './realm';
import { bond, relationshipName, updateBond } from './relations';
import { remember } from './renewal';
import { capacity } from './resources';
import { hasWork, restoreSociety } from './society';
import type { ResourceKey, SerializedWorldV3, WorldState } from './types';

type Visit = 'gift' | 'settle' | 'caravan';
const staples: ResourceKey[] = ['food','wood','stone','herbs'];
const spare = (x: number, k: ResourceKey) => Math.min(8, Math.floor(x - (k === 'herbs' ? 30 : 75)));

// Ship a surplus to the side that needs it most. Automatic exchanges never
// spend emergency stores, exceed capacity or use a player's daily manual trade.
function barter(realm: RealmState, to: string, a: WorldState['resources'], b: WorldState['resources']) {
  const offer = (x: typeof a, y: typeof b) => {
    const items = staples.map(k => ({ k, gap: x[k] - y[k],
      n: Math.min(spare(x[k], k), Math.floor(capacity[k] - y[k])) }));
    return items.filter(i => i.n > 0 && i.gap >= 18).sort((i,j) => j.gap - i.gap)[0];
  };
  const give = offer(a, b), take = offer(b, a);
  if (!give || !take) return;
  a[give.k] -= give.n;
  sail(realm, realm.activeTribeId, to, 'barter', { [give.k]: give.n });
  b[take.k] -= take.n;
  sail(realm, to, realm.activeTribeId, 'barter', { [take.k]: take.n });
  return `${goods[give.k]} ×${give.n}，预计换回${goods[take.k]} ×${take.n}`;
}

// Only unattached adults may volunteer. Never create a second resident or
// remove anyone until the destination, address and actual landing are known.
function resettle(realm: RealmState, w: WorldState, raw: SerializedWorldV3, destination: string) {
  if (w.villagers.length < 12 || w.dayCount - (w.society.lastMove ?? -10) < 6) return;
  const town = hydrateWorldFromJson(JSON.stringify(raw));
  if (!town || incoming(realm, town.tribeId) || town.resources.food < 65 || town.society.rating < 55 ||
      town.villagers.length >= populationRoom(town).automatic ||
      town.dayCount - (town.society.lastMove ?? -10) < 6) return;
  const house = homes(town).find(h => !h.burning && (h.wear ?? 0) < 60 &&
    residents(town, h).length < h.level + 2);
  if (!house) return;
  const spot = town.tiles.find(t => isWalkable(t) && !t.resource?.burning && !t.bridge &&
    Math.hypot(t.gx - house.gx, t.gy - house.gy) < 2);
  if (!spot) return;
  const eligible = w.villagers.filter(v => v.stage === 'adult' && !v.favorite && !v.honorTitle && !v.namedByPlayer &&
    !v.partnerName && !v.partnerId && !v.parents.length && !v.parentIds?.length && !v.children.length && !v.petIds.length &&
    !v.originTown && !v.thanksDue && !v.giftDay && !v.birthdayDay && !v.carrying && v.illness === 'none' && v.health >= 65 &&
    v.id !== w.selectedVillagerId && w.dayCount - (v.settledDay ?? 0) >= 5 &&
    !w.ceremonies.some(c => c.participants.includes(v.name)) && !w.pets.some(p => p.ownerId === v.id) &&
    !w.villagers.some(o => o.mentorId === v.id || o.partnerId === v.id || o.parentIds?.includes(v.id)) &&
    !town.villagers.some(o => o.id === v.id || o.name === v.name || o.parents.includes(v.name) || o.children.includes(v.name)));
  // A bottle can be a copy of a different settlement in this same save.
  // Do not launch a passenger whose identity is still present elsewhere.
  const person = eligible.sort((a,b) => a.friends.length - b.friends.length).find(v =>
    !realm.voyages?.some(s => s.passenger?.id === v.id) &&
    !realm.tribes.some(t => t.id !== w.tribeId && t.id !== raw.tribeId &&
      t.worldJson.includes(JSON.stringify(v.id)) &&
      (JSON.parse(t.worldJson) as SerializedWorldV3).villagers.some(other => other.id === v.id)));
  if (!person) return;
  const moved = { ...person, gx: spot.gx, gy: spot.gy, path: [], homeId: house.id,
    neighborhood: resolveNeighborhood(town, house.gx, house.gy), tribeId: spot.zone, task: 'idle' as const,
    taskTimer: 1, targetTile: null, targetEntityId: null, targetBuildingId: null, bubble: null,
    originTown: w.tribeName, settledDay: town.dayCount, friends: [], diary: [...person.diary],
    thought: '在新家安顿好，再给故乡写封信。' };
  appendDiary(moved, `从${w.tribeName}迁居${destination}。` +
    (person.friends.length ? `想念故乡的${person.friends.slice(0, 3).join('、')}。` : ''));
  raw.resources.food -= 10;
  raw.lastArrivalDay = town.dayCount;
  raw.society = town.society;
  raw.society.lastMove = town.dayCount;
  w.villagers = w.villagers.filter(v => v !== person);
  w.society.lastMove = w.dayCount;
  w.terrainVersion++;
  const oldHome = w.buildings.find(b => b.id === person.homeId);
  if (oldHome) recordHome(oldHome, w.dayCount, person.name + ' 迁往' + destination);
  for (const v of w.villagers) {
    if (v.friends.includes(person.name)) {
      v.friends = v.friends.filter(n => n !== person.name);
      appendDiary(v, `${person.name}去了${destination}，约好下回节日再见。`);
    }
    if (v.targetEntityId === person.id) v.targetEntityId = null;
  }
  return moved;
}

export function visit(realm: RealmState, w: WorldState, destination: string, action: Visit): string {
  const slot = realm.tribes.find(t => t.id === destination);
  if (realm.activeTribeId !== w.tribeId || !slot || slot.id === w.tribeId) return '找不到这条航线。';
  let other: SerializedWorldV3;
  try { other = JSON.parse(slot.worldJson); } catch { return '对方存档无法读取。'; }
  if (other?.version !== 3 || other.tribeId !== slot.id || !Number.isSafeInteger(other.dayCount) ||
    !other.resources || !Array.isArray(other.villagers) ||
    !Array.isArray(other.chronicle) || !Array.isArray(other.buildings) || !other.buildings.every(b => b?.id) ||
    !staples.every(k => Number.isFinite(other.resources[k]) && other.resources[k] >= 0)) return '对方存档异常。';
  if (portsClosed(w.crisis) || portsClosed(other.crisis)) return '航道尚未恢复。';
  if (w.crisis.active || other.crisis?.active) return '一方正在应对灾情，暂缓出航。';
  const r = bond(realm, w.tribeId, destination);
  if (action !== 'gift' && r.embargo) return '两地暂时停市，可派使者调停。';
  const peaceful = w.crisis.mode === 'peaceful' || other.crisis?.mode === 'peaceful';
  const before = relationshipName(r);
  let text: string, change = 0, notable = false;
  const pair = w.tribeName + '与' + slot.name;
  if (action === 'gift') {
    if (w.society.lastGift === w.dayCount) return '今天的使者已出发，明天再来吧。';
    if (w.resources.food < 12) return '派遣使者需要 12 份粮食。';
    w.resources.food -= 12;
    w.society.lastGift = w.dayCount;
    text = pair + (r.embargo ? '在和解宴上达成共识，恢复互市。' : '共办迎宾宴，互赠家书。');
    notable = !!r.embargo;
    r.embargo = 0;
    change = 15;
  } else {
    if (peaceful || w.dayCount < 5 || other.dayCount < 5 || other.villagers.length < 7) return '对方或本村处于休养期，暂缓往来。';
    const overcrowded = w.villagers.length >= populationRoom(w).automatic || w.society.rating < 35;
    const moving = action === 'settle' || (!w.society.stayLocal && overcrowded && r.trust >= 55 && Math.random() < .38);
    const who = moving && r.trust >= 55 && resettle(realm, w, other, slot.name);
    if (who) {
      sail(realm, w.tribeId, destination, 'move', {}, who);
      text = `${who.name}从${w.tribeName}启航，迁往${slot.name}。`;
      change = 6;
      notable = true;
    } else if (action === 'settle') {
      return r.trust < 55 ? '友好度达到 55 后才能迁居。' : '暂无合适人选或空床。两地迁居需各间隔 6 天。';
    } else {
      const strain = w.society.rating < 55 || other.resources.food < 50 || w.resources.food < 50;
      const risk = (strain ? .34 : .15) * (r.trust >= 75 ? .5 : 1) * (hasWork(w, 'beacon') ? .5 : 1);
      if (Math.random() < risk) {
        r.embargo = strain ? 3 : 2;
        text = pair + `因航道使用权发生争执，停市 ${r.embargo} 天。`;
        change = -24;
        notable = true;
      } else {
        const line = barter(realm, destination, w.resources, other.resources);
        text = line ? w.tribeName + '向' + slot.name + '送出' + line + '。' : pair + '互访，交换了耕作与造屋心得。';
        if (!line) {
          for (const v of w.villagers) if (v.stage === 'adult') v.skillXp += 2;
        }
        change = line ? 12 : 7;
      }
    }
  }
  updateBond(realm, r, change, text);
  if (before !== '同盟' && r.trust >= 75 && !r.embargo) {
    text += '两地结为同盟。';
    r.last = text;
    notable = true;
  }
  if (notable) {
    remember(w, 'voyage', text);
    const town = other.society = restoreSociety(other.society, other.dayCount, new Set(other.buildings.map(b => b.id)));
    town.memories.unshift({ kind: 'voyage', text, day: other.dayCount });
    town.memories.length = Math.min(40, town.memories.length);
  } else addChronicle(w, text);
  other.chronicle.unshift({ id: nextId('chr'), day: other.dayCount, clock: formatClock(other.timeOfDay),
    season: other.season, tone: notable ? 'milestone' : 'life', text });
  other.chronicle.length = Math.min(160, other.chronicle.length);
  slot.worldJson = JSON.stringify(other);
  slot.villagerCount = other.villagers.length;
  return text;
}

// The caller only advances the active, writable realm at an online day boundary.
// A disputed route counts days at either end, never real time spent offline.
export function advanceRelations(realm: RealmState, w: WorldState) {
  const s = w.society;
  if (realm.activeTribeId !== w.tribeId || s.lastVisit === w.dayCount) return;
  s.lastVisit = w.dayCount;
  for (const r of realm.routes ?? []) {
    if (r.embargo > 0 && (r.a === w.tribeId || r.b === w.tribeId) && --r.embargo === 0) {
      const peer = realm.tribes.find(t => t.id === (r.a === w.tribeId ? r.b : r.a));
      if (peer) {
        r.last = w.tribeName + '与' + peer.name + '恢复通航。';
        addChronicle(w, r.last);
      }
    }
  }
  if (w.dayCount < 5 || w.villagers.length < 7 || w.crisis.active || w.crisis.mode === 'peaceful' ||
    Math.random() > .65) return;
  const partners = realm.tribes.filter(t => t.id !== w.tribeId && !bond(realm, w.tribeId, t.id).embargo);
  if (partners.length) visit(realm, w, partners[Math.floor(Math.random() * partners.length)].id, 'caravan');
}
