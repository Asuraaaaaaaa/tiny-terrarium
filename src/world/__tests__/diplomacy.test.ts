import { advanceVoyages } from '../voyages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renameVillagerAndLinks } from '../bottle';
import { advanceRelations, visit } from '../diplomacy';
import { exchangeGoods } from '../exchange';
import { hydrateRealmFromJson, serializeRealm, switchActiveTribeInRealm } from '../realm';
import { bond, relationshipName } from '../relations';
import { createShowcase } from '../showcase';
import type { SerializedWorldV3 } from '../types';

afterEach(() => vi.restoreAllMocks());

function neighbors() {
  const { realm, activeWorld: w } = createShowcase('chitong');
  const dest = realm.tribes[0];
  const remote = (): SerializedWorldV3 => JSON.parse(dest.worldJson);
  const target = remote();
  w.resources = { food:180, wood:32, stone:120, crystal:30, herbs:60 };
  target.resources = { ...w.resources, wood:150, food:80 };
  dest.worldJson = JSON.stringify(target);
  const link = () => bond(realm, w.tribeId, dest.id);
  return { w, realm, dest, remote, link };
}

describe('群岛往来', () => {
  it('trades only surplus, conserves goods on both sides and keeps the partner clock', () => {
    const {realm, w, dest, remote, link} = neighbors();
    const last = remote().lastSavedAt;
    vi.spyOn(Math,'random').mockReturnValue(.8);
    expect(visit(realm,w,dest.id,'caravan')).toContain('换回');
    expect(w.resources).toMatchObject({ food:172, wood:32 });
    expect(remote().resources).toMatchObject({ food:80, wood:142 });
    expect(advanceVoyages(realm,w,120)).toBe(true);
    expect(w.resources).toMatchObject({ food:172, wood:40 });
    expect(remote().resources).toMatchObject({ food:88, wood:142 });
    expect(remote().lastSavedAt).toBe(last);
    expect(link().trust).toBe(57);
    expect(w.lastTradeDay).toBeUndefined();
    expect(exchangeGoods(realm,w,dest.id)).toContain('已启航');
    expect(link().trust).toBe(65);
    const loaded = hydrateRealmFromJson(serializeRealm(realm,w))!;
    expect(bond(loaded.realm,dest.id,w.tribeId)).toEqual(link());
  });

  it('suspends mutual trade during a dispute and settles once at the price of a banquet', () => {
    const {realm, w, dest, remote, link} = neighbors();
    vi.spyOn(Math,'random').mockReturnValue(.01);
    expect(visit(realm,w,dest.id,'caravan')).toContain('停市');
    expect(relationshipName(link())).toBe('争端');
    expect(exchangeGoods(realm,w,dest.id)).toContain('停市');
    const before = remote().resources;
    const switched = switchActiveTribeInRealm(realm,w,dest.id)!;
    expect(exchangeGoods(realm,switched.world,w.tribeId)).toContain('停市');
    expect(visit(realm,switched.world,w.tribeId,'gift')).toContain('恢复');
    expect(visit(realm,switched.world,w.tribeId,'gift')).toContain('明天');
    expect(switched.world.resources.food).toBe(before.food - 12);
    expect(link().embargo).toBe(0);
  });

  it('ticks a contested route once per village day and leaves other routes alone', () => {
    const {realm,w,dest,link} = neighbors();
    const random = vi.spyOn(Math,'random').mockReturnValue(.01);
    visit(realm,w,dest.id,'caravan');
    const days = link().embargo;
    random.mockReturnValue(.95);
    for (let i=0;i<days;i++) {
      w.dayCount++;
      advanceRelations(realm,w);
      advanceRelations(realm,w);
      expect(link().embargo).toBe(days-i-1);
    }
    expect(w.chronicle[0].text).toContain('恢复通航');
  });

  it('keeps identities, home, diary and numbers across a move, switch and reload', () => {
    const {realm,w,dest,remote} = neighbors();
    const before = remote();
    const n = w.villagers.length;
    const person = w.villagers.at(-1)!;
    w.villagers.forEach(v => v.favorite = v !== person);
    person.name = '渡海人';
    person.friends = [w.villagers[0].name];
    w.villagers[0].friends = [person.name];
    visit(realm,w,dest.id,'gift');
    dest.worldJson = JSON.stringify({ ...remote(), populationCap: before.villagers.length });
    expect(visit(realm,w,dest.id,'settle')).toContain('暂无');
    expect(w.villagers).toContain(person);
    dest.worldJson = JSON.stringify({ ...remote(), populationCap: before.villagers.length + 1 });
    expect(visit(realm,w,dest.id,'settle')).toContain('渡海人');
    expect(w.villagers).toHaveLength(n-1);
    expect(w.villagers[0].friends).not.toContain('渡海人');
    expect(remote().lastSavedAt).toBe(before.lastSavedAt);
    expect(remote().resources.food).toBe(before.resources.food-10);
    expect(dest.villagerCount).toBe(before.villagers.length);
    expect(realm.voyages?.[0].passenger?.id).toBe(person.id);
    advanceVoyages(realm,w,8);
    const saved = hydrateRealmFromJson(serializeRealm(realm,w))!;
    const switched = switchActiveTribeInRealm(saved.realm,saved.activeWorld,dest.id)!;
    expect(saved.realm.voyages?.[0].elapsed).toBe(8);
    expect(switched.world.incomingResidents).toBe(1);
    // A smaller cap applies to new departures, not people already at sea.
    switched.world.populationCap = before.villagers.length;
    const secondLoad = hydrateRealmFromJson(serializeRealm(saved.realm,switched.world))!;
    expect(secondLoad.activeWorld.incomingResidents).toBe(1);
    expect(advanceVoyages(saved.realm,switched.world,120)).toBe(true);
    expect(advanceVoyages(saved.realm,switched.world,120)).toBe(false);
    expect(switched.world.incomingResidents).toBe(0);
    expect(switched.world.villagers).toHaveLength(before.villagers.length+1);
    const moved = switched.world.villagers.find(v=>v.id===person.id)!;
    expect(moved.homeId).toBeTruthy();
    expect(moved.originTown).toBe(w.tribeName);
    expect(moved.diary[0]).toContain(w.tribeName);
    expect(moved.parents).toEqual(person.parents);
    expect(moved.friends).toHaveLength(0);
    expect(switched.world.society.memories[0].text).toContain('渡海人');
    expect(visit(saved.realm,switched.world,w.tribeId,'settle')).toContain('间隔');
  });

  it('does not displace a family, favorite, pet owner, named resident or anyone without a bed', () => {
    const {realm,w,dest,remote} = neighbors();
    visit(realm,w,dest.id,'gift');
    w.villagers.forEach(v=>v.favorite=true);
    const [owner,partner,child,named] = w.villagers;
    for (const v of [owner,partner,child,named]) v.favorite=false;
    partner.partnerName = '家人';
    child.parents = ['家人'];
    renameVillagerAndLinks(w,named.id,'特邀来宾');
    const before = JSON.stringify({ realm, w });
    expect(visit(realm,w,dest.id,'settle')).toContain('暂无');
    expect(JSON.stringify({ realm, w })).toBe(before);
    w.villagers.forEach(v=>v.favorite=false);
    const neighbor = remote();
    neighbor.buildings = neighbor.buildings.filter(b=>b.kind!=='house');
    dest.worldJson = JSON.stringify(neighbor);
    expect(visit(realm,w,dest.id,'settle')).toContain('暂无');
  });

  it('retains the stay-local setting across reload and still permits trade', () => {
    const {realm,w,dest} = neighbors();
    visit(realm, w, dest.id, 'gift');
    w.society.stayLocal = true;
    w.society.rating = 20;
    const saved = hydrateRealmFromJson(serializeRealm(realm, w))!;
    expect(saved.activeWorld.society.stayLocal).toBe(true);
    const draw = vi.spyOn(Math,'random').mockReturnValue(.37);
    const count = w.villagers.length;
    expect(visit(saved.realm,saved.activeWorld,dest.id,'caravan')).toContain('换回');
    expect(saved.activeWorld.villagers).toHaveLength(count);
    draw.mockRestore();
  });

  it('ignores invalid, extraneous or duplicated diplomatic routes in a backup', () => {
    const {realm,w,dest} = neighbors();
    visit(realm,w,dest.id,'gift');
    const data = JSON.parse(serializeRealm(realm,w));
    const r = data.routes[0];
    data.routes.push(null, {...r,a:r.b,b:r.a}, {...r,b:'missing'}, {...r,trust:500,b:realm.tribes[1].id});
    expect(hydrateRealmFromJson(JSON.stringify(data))!.realm.routes).toEqual([r]);
  });

  it('respects peaceful towns, invalid destinations and the owner boundary', () => {
    const {realm,w,dest,remote} = neighbors();
    const other = remote();
    other.crisis!.mode = 'peaceful';
    dest.worldJson = JSON.stringify(other);
    expect(visit(realm,w,dest.id,'caravan')).toContain('休养');
    expect(visit(realm,{...w,tribeId:'visitor'},dest.id,'gift')).toContain('找不到');
    dest.worldJson = '{';
    const stock = {...w.resources};
    expect(visit(realm,w,dest.id,'gift')).toContain('无法读取');
    expect(w.resources).toEqual(stock);
    expect(realm.routes).toBeUndefined();
  });
});
