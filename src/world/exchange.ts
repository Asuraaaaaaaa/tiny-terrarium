import { goods, sail, type Cargo } from './voyages';
import { bond, updateBond } from './relations';
import { portsClosed } from './hazards';
import { nextId, formatClock } from './mapGen';
import { sendPostcardFromWorld } from './postoffice';
import type { RealmState } from './realm';
import { capacity } from './resources';
import { addChronicle } from './storyteller';
import type { ResourceKey, SerializedWorldV3, WorldState } from './types';

interface Specialty {
  name: string;
  key: ResourceKey;
  quantity: number;
  carrier: string;
}

export const specialties: Record<string, Specialty> = {
  tribe_qinglan: { name: '水磨面粉', key: 'food', quantity: 6, carrier: '河谷驮队' },
  tribe_yingxue: { name: '水乡香草', key: 'herbs', quantity: 3, carrier: '乌篷船' },
  tribe_lindong: { name: '雪松原木', key: 'wood', quantity: 6, carrier: '雪橇队' },
  tribe_chitong: { name: '精切石材', key: 'stone', quantity: 5, carrier: '蒸汽船' },
  tribe_xingqiong: { name: '星辉水晶', key: 'crystal', quantity: 1, carrier: '云海飞舟' },
};
export { goods } from './voyages';

function specialty(id: string): Specialty {
  if (Object.hasOwn(specialties, id)) return specialties[id];
  const all = Object.values(specialties);
  return all[Array.from(id).reduce((n, ch) => n + ch.charCodeAt(0), 0) % all.length];
}

// A newly discovered island can share a founding speciality. In that
// pairing the explorer offers a different local product to avoid trading like for like.
export function tradePair(origin: string, destination: string) {
  const give = specialty(origin), take = specialty(destination);
  if (give.key !== take.key) return { give, take };
  const all = Object.values(specialties);
  const alternate = all[(all.indexOf(give) + 1) % all.length];
  const varyOrigin = Object.hasOwn(specialties, destination) ||
    (!Object.hasOwn(specialties, origin) && origin > destination);
  return varyOrigin ? { give:alternate, take } : { give, take:alternate };
}

// A manual exchange is committed as one realm. Edit only the partner's ledger
// and chronicle. Hydrating and resaving it here would reset its offline clock.
export function exchangeGoods(realm: RealmState, w: WorldState, destination: string): string {
  const origin = w.tribeId;
  const slot = realm.tribes.find(t => t.id === destination);
  const { give, take } = tradePair(origin, destination);
  if (origin !== realm.activeTribeId || !slot || origin === destination) return '航线不可用';
  if (w.lastTradeDay === w.dayCount) return '今天的商队已出发，明天再来吧。';
  let other: SerializedWorldV3;
  try { other = JSON.parse(slot.worldJson); }
  catch { return '对方的存档无法读取，未交换物资。'; }
  if (other?.tribeId !== destination || !other.resources || !Array.isArray(other.chronicle)) return '对方存档异常，未交换物资。';
  if (portsClosed(w.crisis) || portsClosed(other.crisis)) return '航道暂时封闭，重建完成后再来吧。';
  const route = bond(realm, origin, destination);
  if (route.embargo) return '两地暂时停市，可派使者调停。';
  const a = w.resources, b = other.resources;
  if (!(a[give.key] >= give.quantity && b[take.key] >= take.quantity)) return '有一方货物不足，等补货后再试。';
  if (!(a[take.key] + take.quantity <= capacity[take.key] && b[give.key] + give.quantity <= capacity[give.key])) {
    return '有一方仓库已满，暂时无法收货。';
  }
  sail(realm, origin, destination, 'trade', { [give.key]: give.quantity });
  sail(realm, destination, origin, 'trade', { [take.key]: take.quantity });
  b[take.key] -= take.quantity;
  const sent = give.name + ' ×' + give.quantity;
  const received = take.name + ' ×' + take.quantity;
  other.chronicle.unshift({
    id: nextId('chr'), day: other.dayCount, season: other.season, clock: formatClock(other.timeOfDay),
    tone: 'life', text: `${w.tribeName}的${give.carrier}装载${sent}启航，我们也已送出${received}。`,
  });
  other.chronicle.length = Math.min(other.chronicle.length, 160);
  slot.worldJson = JSON.stringify(other);
  a[give.key] -= give.quantity;
  w.lastTradeDay = w.dayCount;
  const line = `商船已启航，送往${slot.name}的${sent}和返航的${received}将在抵港时入库。`;
  updateBond(realm, route, 8, w.tribeName + '与' + slot.name + '启航交换' + sent + '和' + received + '。');
  addChronicle(w, line);
  sendPostcardFromWorld(w, { title: `${slot.name}的回礼`, message: line, stamp: slot.emblem });
  return line;
}

// As with manual trade, debit the inactive slot without resetting its offline
// clock. Try once on reaching the response phase, never once per frame.
export function sendRelief(realm: RealmState, w: WorldState) {
  const c = w.crisis.active;
  if (realm.activeTribeId !== w.tribeId || !c || c.phase !== 'response' || c.aidFrom ||
      portsClosed(w.crisis) || (w.resources.food > 60 && c.severity === 1)) return false;
  if (realm.voyages?.some(v => v.kind === 'relief' && v.to === w.tribeId && v.incident === c.kind + '/' + c.day)) return false;
  const trust = (id: string) => bond(realm, w.tribeId, id).trust;
  for (const slot of [...realm.tribes].sort((a,b) => trust(b.id) - trust(a.id))) {
    if (slot.id === w.tribeId) continue;
    let other: SerializedWorldV3;
    try { other = JSON.parse(slot.worldJson); } catch { continue; }
    if (other?.tribeId !== slot.id || !other.resources || other.crisis?.active ||
        !Array.isArray(other.chronicle) || other.dayCount < 5 || other.crisis?.mode === 'peaceful') continue;
    const gifts: string[] = [];
    const cargo: Cargo = {};
    for (const key of ['food', 'herbs', 'wood', 'stone'] as const) {
      const stock = other.resources[key];
      const reserve = key === 'herbs' ? 30 : 65;
      if (!Number.isFinite(stock) || stock <= reserve) continue;
      const amount = Math.floor(Math.min(stock - reserve, capacity[key] - w.resources[key], key === 'herbs' ? 4 : 10));
      if (amount <= 0) continue;
      other.resources[key] -= amount;
      cargo[key] = amount;
      gifts.push(goods[key] + ' ×' + amount);
      if (gifts.length === 2) break;
    }
    if (!gifts.length) continue;
    const manifest = gifts.join('、');
    other.chronicle.unshift({
      id: nextId('chr'), day: other.dayCount, season: other.season, clock: formatClock(other.timeOfDay),
      tone: 'life', text: `向受灾的${w.tribeName}送去${manifest}。`,
    });
    other.chronicle.length = Math.min(other.chronicle.length, 160);
    slot.worldJson = JSON.stringify(other);
    sail(realm, slot.id, w.tribeId, 'relief', cargo, undefined, c);
    const route = bond(realm, w.tribeId, slot.id);
    route.embargo = 0;
    updateBond(realm, route, 14, slot.name + '向' + w.tribeName + '送去' + manifest + '。');
    addChronicle(w, `${slot.name}的救援船已启航，正运来${manifest}。`, 'life');
    return true;
  }
  return false;
}
