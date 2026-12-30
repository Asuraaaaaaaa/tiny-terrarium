import { afterEach, describe, expect, it, vi } from 'vitest';
import { actorBudget, setActorCacheBudget, stamp, trimActorCache, type Brush } from '../../render/actorPaint';
import { hydrateRealmFromJson, persistRealm, serializeRealm } from '../realm';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { createShowcase } from '../showcase';
import { NeighborClock } from '../neighbors';

afterEach(() => {
  trimActorCache(0);
  setActorCacheBudget(14*1024*1024);
  vi.unstubAllGlobals();
});

function canvasStub() {
  const noop = () => {};
  const canvas = { width:0, height:0, getContext: () => c };
  const c = {canvas,save:noop,restore:noop,translate:noop,scale:noop,
    beginPath:noop,rect:noop,clip:noop,drawImage:noop} as unknown as Brush;
  return c;
}

describe('大部落绘制预算', () => {
  it('sizes the LRU for the visible cast and bounds its maximum size', () => {
    const full = actorBudget(72,24,.72,false);
    const wet = actorBudget(72,24,.72,true);
    expect(full).toBeGreaterThan(actorBudget(10,3,.72,false));
    expect(wet).toBeGreaterThanOrEqual(full);
    expect(actorBudget(72,24,1.8,true)).toBeGreaterThan(wet);
    expect(actorBudget(300,300,2.5,true)).toBeLessThanOrEqual(56*1024*1024);
  });

  it.each([.65,1.15,1.6])('keeps all 72 umbrellas and 24 pets through a second pass at %s', scale => {
    const createElement = vi.fn(() => canvasStub().canvas);
    vi.stubGlobal('document',{createElement});
    setActorCacheBudget(actorBudget(72,24,scale,true));
    const screen = canvasStub();
    const pass = () => {
      for (let i=0;i<96;i++) {
        stamp(screen,0,0,scale,1,'person'+i,i<72 ? [12,42,i%2 ? 36 : 29,46] : [15,17,26,21],
          i<72 ? 12 : 10,0,()=>{});
      }
    };
    pass();
    pass();
    expect(createElement).toHaveBeenCalledTimes(96);
    trimActorCache(0);
    expect(createElement.mock.results.every(r => r.value.width===0 && r.value.height===0)).toBe(true);
  });

  it('distinguishes frame counts at the same density and keeps the selected figure sharp', () => {
    const created: HTMLCanvasElement[] = [];
    vi.stubGlobal('document',{createElement:() => {
      const canvas = canvasStub().canvas;
      created.push(canvas);
      return canvas;
    }});
    const draw = (zoom:number,selected=false) =>
      stamp(canvasStub(),0,0,zoom,1,'zoom',[12,35,29,39],12,0,()=>{},selected);
    draw(.65);
    draw(1);
    draw(.65);
    draw(2.1,true);
    expect(created.map(c=>c.width)).toEqual([29*2*6,29*2*8,29*4*12]);
  });
});

describe('群岛存档和后台时钟', () => {
  it('round trips quotes, clocks and in-place neighbour changes without retaining a stale world', () => {
    const {realm,activeWorld} = createShowcase('qinglan');
    const neighbor = realm.tribes[1];
    const saved = serializeRealm(realm,activeWorld);
    const other = hydrateWorldFromJson(neighbor.worldJson)!;
    const name = '岛 "风" 🌱\\n\n}],"tribes":[';
    other.tribeName = name;
    other.resources.food = 203;
    neighbor.worldJson = serializeWorld(other);
    neighbor.name = name;
    neighbor.lastSavedAt += 333;
    const changed = serializeRealm(realm,activeWorld);
    expect(hydrateRealmFromJson(saved)?.realm.tribes[1].name).not.toBe(name);
    expect(hydrateRealmFromJson(changed)?.realm.tribes[1]).toEqual(neighbor);
    neighbor.lastSavedAt += 999;
    const setItem = vi.fn();
    vi.stubGlobal('localStorage',{setItem});
    expect(persistRealm(realm,activeWorld)).toBe(true);
    expect(JSON.parse(setItem.mock.calls[0][1])).toEqual(JSON.parse(JSON.stringify(realm)));
    expect(hydrateRealmFromJson(setItem.mock.calls[0][1])?.realm.tribes[1]).toEqual(neighbor);
  });

  it('does not rescan sleeping islands, wakes when due, and settles at most one per turn', () => {
    const {realm} = createShowcase('qinglan');
    const clock = new NeighborClock();
    const now = Date.now();
    const slot = realm.tribes[1];
    for (const t of realm.tribes) t.lastSavedAt = now;
    let reads = 0;
    Object.defineProperty(slot,'lastSavedAt',{get(){reads++;return now;}});
    expect(clock.advance(realm,6,now)).toBe(false);
    const first = reads;
    expect(first).toBeGreaterThan(0);
    for (let i=1;i<10;i++) expect(clock.advance(realm,6,now+i*6000)).toBe(false);
    expect(reads).toBe(first);
    expect(clock.advance(realm,6,now+480001)).toBe(true);
    expect(realm.tribes.filter(t=>t.lastSavedAt>now)).toHaveLength(1);
  });
});
