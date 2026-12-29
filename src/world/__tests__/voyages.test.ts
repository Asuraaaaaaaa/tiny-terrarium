import { describe, expect, it } from 'vitest';
import { SeaCamera } from '../../render/seaCamera';
import { course, pickVessel, vesselPosition } from '../../render/voyageCourse';
import { startIncident, tickCrisis } from '../crisis';
import { exchangeGoods, tradePair } from '../exchange';
import { discoverNewTribeInRealm, hydrateRealmFromJson, removeTribeFromRealm, serializeRealm, switchActiveTribeInRealm } from '../realm';
import { createShowcase } from '../showcase';
import { advanceVoyages, sail, type Voyage } from '../voyages';

describe('跨岛航运', () => {
  it('keeps a manifest in transit through a reload, switch and blockade, then credits it once', () => {
    const { realm, activeWorld: w } = createShowcase('qinglan');
    const partner = realm.tribes[1];
    const stock = JSON.parse(partner.worldJson).resources.food;
    expect(exchangeGoods(realm,w,partner.id)).toContain('启航');
    expect(advanceVoyages(realm,w,12)).toBe(false);
    expect(advanceVoyages(realm,w,0)).toBe(false);
    const saved = hydrateRealmFromJson(serializeRealm(realm,w))!;
    expect(saved.realm.voyages![0].elapsed).toBe(12);
    const world = switchActiveTribeInRealm(saved.realm,saved.activeWorld,partner.id)!.world;
    expect(world.resources.food).toBe(stock);
    world.crisis.wait = 0;
    expect(startIncident(world,'blockade')).toBe(true);
    tickCrisis(world, world.crisis.active!.remaining+1);
    const before = world.resources.food;
    expect(advanceVoyages(saved.realm,world,120)).toBe(true);
    expect(saved.realm.voyages).toHaveLength(1);
    expect(saved.realm.voyages![0].waiting).toBe(true);
    expect(world.resources.food).toBe(before);
    world.crisis.active = null;
    expect(advanceVoyages(saved.realm,world,5)).toBe(true);
    expect(advanceVoyages(saved.realm,world,120)).toBe(false);
    expect(world.resources.food).toBe(before+6);
    expect(world.chronicle[0].text).toContain('已签收');
    expect(hydrateRealmFromJson(serializeRealm(saved.realm,world))!.realm.voyages).toHaveLength(0);
  });

  it('offers different goods in both directions even when two newly discovered specialities match', () => {
    for (const a of ['tribe_qinglan','island1']) for (const b of ['island2','island6','island7','island8']) {
      const pair = tradePair(a,b);
      expect(pair.give.key).not.toBe(pair.take.key);
      expect(pair.take).toEqual(tradePair(b,a).give);
    }
  });

  it('guards discovered ports while occupied and rejects duplicate or broken manifests', () => {
    const {realm,activeWorld:w} = createShowcase('lindong');
    const extra = discoverNewTribeInRealm(realm,'cycle')!;
    sail(realm,w.tribeId,extra.id,'trade',{ food:6 });
    expect(removeTribeFromRealm(realm,w,extra.id)).toBeNull();
    const parsed = JSON.parse(serializeRealm(realm,w));
    const v = parsed.voyages[0];
    for (const voyages of [[v,v],[{...v, to:'gone'}],[{...v, cargo:{wood:-5}}],[{...v, kind:'move',cargo:{},passenger:w.villagers[0]}]]) {
      expect(hydrateRealmFromJson(JSON.stringify({...parsed,voyages}))).toBeNull();
    }
    advanceVoyages(realm,w,120);
    expect(removeTribeFromRealm(realm,w,extra.id)).toBeTruthy();
  });

  it('navigates all 72 directions, with picking and tracking on the same course', () => {
    const camera = new SeaCamera();
    camera.layout(Array.from({length:9},(_,i)=>({id:'t'+i})),1440,900);
    camera.restore();
    for (const a of camera.islands) for (const b of camera.islands) {
      if (a === b) continue;
      const v: Voyage = {id:'s',from:a.id,to:b.id,kind:'trade',cargo:{wood:5},elapsed:25,duration:50};
      expect(course(camera.islands,a.id,b.id).length).toBeGreaterThan(1);
      const p = vesselPosition(camera.islands,v)!;
      expect(pickVessel(camera,camera.project(p),[v])).toBe(v);
      camera.track(v.id,p);
      camera.advance(1,false);
      expect(camera.following).toBe('s');
      camera.pan(50,50);
      expect(camera.following).toBeUndefined();
    }
  });
});
