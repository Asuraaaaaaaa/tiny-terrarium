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
export const goods = { food: '粮', wood: '木', herbs: '草药', stone: '石', crystal: '水晶' };

// A manual exchange is committed as one realm. Edit only the partner's ledger
// and chronicle. Hydrating and resaving it here would reset its offline clock.
export function exchangeGoods(realm: RealmState, w: WorldState, destination: string): string {
  const origin = w.tribeId;
  const slot = realm.tribes.find(t => t.id === destination);
  const give = specialties[origin], take = specialties[destination];
  if (origin !== realm.activeTribeId || !slot || !give || !take || origin === destination) return '航线不可用';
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
  b[give.key] += give.quantity;
  b[take.key] -= take.quantity;
  const sent = give.name + ' ×' + give.quantity;
  const received = take.name + ' ×' + take.quantity;
  other.chronicle.unshift({
    id: nextId('chr'), day: other.dayCount, season: other.season, clock: formatClock(other.timeOfDay),
    tone: 'life', text: `${w.tribeName}的${give.carrier}送达${sent}，带走了${received}。`,
  });
  other.chronicle.length = Math.min(other.chronicle.length, 160);
  slot.worldJson = JSON.stringify(other);
  a[give.key] -= give.quantity;
  a[take.key] += take.quantity;
  w.lastTradeDay = w.dayCount;
  const line = `送往${slot.name}的${sent}已签收，${take.carrier}带回了${received}。`;
  updateBond(realm, route, 8, w.tribeName + '与' + slot.name + '互换了' + sent + '和' + received + '。');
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
  const trust = (id: string) => bond(realm, w.tribeId, id).trust;
  for (const slot of [...realm.tribes].sort((a,b) => trust(b.id) - trust(a.id))) {
    if (slot.id === w.tribeId) continue;
    let other: SerializedWorldV3;
    try { other = JSON.parse(slot.worldJson); } catch { continue; }
    if (other?.tribeId !== slot.id || !other.resources || other.crisis?.active ||
        !Array.isArray(other.chronicle) || other.dayCount < 5 || other.crisis?.mode === 'peaceful') continue;
    const gifts: string[] = [];
    for (const key of ['food', 'herbs', 'wood', 'stone'] as const) {
      const stock = other.resources[key];
      const reserve = key === 'herbs' ? 30 : 65;
      if (!Number.isFinite(stock) || stock <= reserve) continue;
      const amount = Math.floor(Math.min(stock - reserve, capacity[key] - w.resources[key], key === 'herbs' ? 4 : 10));
      if (amount <= 0) continue;
      other.resources[key] -= amount;
      w.resources[key] += amount;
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
    c.aidFrom = slot.name;
    const route = bond(realm, w.tribeId, slot.id);
    route.embargo = 0;
    updateBond(realm, route, 14, slot.name + '向' + w.tribeName + '送去' + manifest + '。');
    addChronicle(w, `${slot.name}送来${manifest}，援助队加入抢险。`, 'life');
    return true;
  }
  return false;
}
