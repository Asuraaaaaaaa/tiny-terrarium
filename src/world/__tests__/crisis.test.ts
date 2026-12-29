import { advanceVoyages } from '../voyages';
import { describe, expect, it, vi } from 'vitest';
import { planNextCivilizationStep } from '../civilization';
import { riskWeight, setWorldMode, startIncident, tickCrisis } from '../crisis';
import { exchangeGoods, sendRelief } from '../exchange';
import { hazards, production, type Hazard } from '../hazards';
import { createNewWorld } from '../mapGen';
import { triggerQuickMiracle } from '../miracles';
import { simulateOfflineProgress } from '../offlineSim';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { hydrateRealmFromJson, serializeRealm } from '../realm';
import { createShowcase } from '../showcase';
import { stepWorld } from '../simulation';
import { spawnMerchantShip } from '../storyteller';
import type { WorldState } from '../types';

function village() {
  const w = createShowcase('chitong').activeWorld;
  w.crisis.wait = 0;
  w.weather = 'clear';
  w.resources = { wood: 200, stone: 200, food: 210, herbs: 90, crystal: 30 };
  return w;
}
const reload = (w: WorldState) => hydrateWorldFromJson(serializeWorld(w))!;
const advance = (w: WorldState) => tickCrisis(w, w.crisis.active!.remaining + .1);

describe('部落风云', () => {
  it('previews an eligible disaster only in the isolated showcase', () => {
    const sample = createShowcase('qinglan', 'flood');
    const c = sample.activeWorld.crisis.active!;
    expect(c.kind).toBe('flood');
    expect(c.phase).toBe('warning');
    const w = reload(sample.activeWorld);
    expect(w.crisis.active!.evacuated).toEqual(c.evacuated);
    advance(w);
    expect(w.crisis.active!.injured.some(id => c.evacuated.includes(id))).toBe(false);
    expect(createShowcase('qinglan', 'explosion').activeWorld.crisis.active).toBeNull();
    expect(createShowcase('qinglan').activeWorld.crisis.active).toBeNull();
  });

  it('protects young, small and peaceful villages, including after a switch mid-warning', () => {
    const newTown = createNewWorld('meadow', 'fixed', 31);
    tickCrisis(newTown, 4000);
    expect(newTown.crisis.active).toBeNull();
    const w = village();
    w.dayCount = 4;
    tickCrisis(w, 800);
    expect(w.crisis.active).toBeNull();
    w.dayCount = 5;
    const people = w.villagers.splice(6);
    tickCrisis(w, 800);
    expect(w.crisis.active).toBeNull();
    w.villagers.push(...people);
    const stock = { ...w.resources };
    tickCrisis(w, .2);
    expect(w.crisis.active?.phase).toBe('warning');
    setWorldMode(w, 'peaceful');
    tickCrisis(w, 9000);
    expect(w.crisis.active).toBeNull();
    expect(w.resources).toEqual(stock);
    expect(w.crisis.defenses).toHaveLength(0);
    expect(reload(w).crisis.mode).toBe('peaceful');
  });

  it('uses actual facilities, weather, seasons and local risks', () => {
    const w = village();
    const elevated = riskWeight(w, 'explosion');
    w.tribeId = 'tribe_qinglan';
    expect(elevated).toBeGreaterThan(riskWeight(w,'explosion'));
    w.buildings = w.buildings.filter(b => b.kind !== 'steam_works');
    expect(riskWeight(w,'explosion')).toBe(0);
    const dry = riskWeight(w, 'flood');
    w.weather = 'rain';
    expect(riskWeight(w,'flood')).toBeGreaterThan(dry);
    expect(riskWeight(w,'drought')).toBe(0);
    expect(riskWeight(w,'wildfire')).toBe(0);
    w.season = 'winter';
    expect(riskWeight(w, 'blizzard')).toBeGreaterThan(0);
    expect(riskWeight(w,'locust')).toBe(0);
  });

  it.each(Object.keys(hazards) as Hazard[])('saves each phase of %s and recovers once without erasing structures', kind => {
    let w = village();
    if (kind === 'blizzard') w.season = 'winter';
    const initial = w.buildings.map(b => [b.id, b.level, b.gx, b.gy]);
    const bridges = w.tiles.filter(t => t.bridge).map(t => [t.gx, t.gy, t.bridgeMaterial]);
    expect(startIncident(w, kind)).toBe(true);
    expect(startIncident(w, kind)).toBe(false);
    w = reload(w);
    advance(w);
    expect(w.crisis.active?.phase).toBe('response');
    const stock = { ...w.resources };
    w = reload(w);
    tickCrisis(w, .1);
    expect(w.resources).toEqual(stock);
    planNextCivilizationStep(w);
    expect(w.resources).toEqual(stock);
    advance(w);
    w = reload(w);
    expect(w.crisis.active?.phase).toBe('rebuilding');
    advance(w);
    expect(w.crisis.active).toBeNull();
    expect(w.crisis.history).toHaveLength(1);
    expect(w.crisis.defenses[0].kind).toBe(hazards[kind].defense);
    expect(w.villagers.some(v => v.task === 'respond')).toBe(false);
    expect(w.buildings.map(b => [b.id, b.level, b.gx, b.gy])).toEqual(initial);
    expect(w.tiles.filter(t => t.bridge).map(t => [t.gx, t.gy, t.bridgeMaterial])).toEqual(bridges);
    expect(reload(w).crisis).toEqual(w.crisis);
    expect(startIncident(w, kind)).toBe(false);
  });

  it('keeps the clock, pauses construction, slows harvest, dispatches real crews and resumes work', () => {
    const w = village();
    const site = w.buildings.find(b => b.kind === 'house')!;
    site.progress = .4;
    startIncident(w, 'granary');
    expect(production(w,'food', 6)).toBe(6);
    advance(w);
    expect(production(w,'food', 6)).toBe(0);
    const remaining = w.crisis.active!.remaining;
    stepWorld(w, .08, 0);
    expect(w.crisis.active!.remaining).toBe(remaining);
    for (let i=0; i<160; i++) stepWorld(w, .05, 2);
    expect(w.crisis.active!.crewSeconds).toBeGreaterThan(0);
    expect(site.progress).toBe(.4);
    advance(w);
    expect(production(w,'food', 6)).toBe(3);
    w.resources.wood = w.resources.stone = 0;
    for (let i=0; i<1400 && w.crisis.active; i++) stepWorld(w, .08, 4);
    expect(w.crisis.active).toBeNull();
    expect(production(w,'food', 6)).toBe(6);
    for (let i=0; i<300 && site.progress < 1; i++) stepWorld(w, .08, 4);
    expect(site.progress).toBe(1);
  });

  it('reduces repeated damage through permanent defenses and allows one miracle bonus', () => {
    const w = village();
    startIncident(w, 'granary');
    const ordinary = reload(w), fortified = reload(w);
    fortified.crisis.defenses.push({ kind: 'fire', siteId: w.crisis.active!.sites[0] });
    triggerQuickMiracle(w, 'bless');
    w.resources.food = 210;
    advance(w);
    advance(ordinary);
    advance(fortified);
    expect(w.resources.food).toBeGreaterThan(fortified.resources.food);
    expect(fortified.resources.food).toBeGreaterThan(ordinary.resources.food);
    const remaining = w.crisis.active!.remaining;
    triggerQuickMiracle(w, 'bless');
    expect(w.crisis.active!.remaining).toBe(remaining);
  });

  it('balances relief against an inactive partner without consuming its offline interval', () => {
    const {realm,activeWorld:w} = createShowcase('xingqiong');
    const partner = realm.tribes[0], other = JSON.parse(partner.worldJson);
    other.resources.food = 100;
    partner.worldJson = JSON.stringify(other);
    w.resources.food = 30;
    w.crisis.wait = 0;
    startIncident(w, 'quake');
    advance(w);
    const food = w.resources.food;
    expect(sendRelief(realm,w)).toBe(true);
    expect(sendRelief(realm,w)).toBe(false);
    expect(w.resources.food).toBe(food);
    expect(w.crisis.active!.aidFrom).toBeUndefined();
    expect(advanceVoyages(realm,w,120)).toBe(true);
    const saved = JSON.parse(partner.worldJson);
    expect(saved.lastSavedAt).toBe(other.lastSavedAt);
    expect(w.resources.food + saved.resources.food).toBe(food + 100);
    const restored = hydrateRealmFromJson(serializeRealm(realm, w))!;
    expect(restored.activeWorld.crisis.active!.aidFrom).toBe(partner.name);
    expect(sendRelief(restored.realm, restored.activeWorld)).toBe(false);
  });

  it('rejects both sides of a blockaded route and stops merchant cargo', () => {
    const {realm, activeWorld:w} = createShowcase('qinglan');
    w.crisis.wait = 0;
    expect(startIncident(w,'blockade')).toBe(true);
    advance(w);
    expect(spawnMerchantShip(w)).toBe(false);
    expect(exchangeGoods(realm, w, 'tribe_lindong')).toContain('封闭');
    const target = realm.tribes.find(t => t.id === 'tribe_lindong')!;
    const neighbor = hydrateWorldFromJson(target.worldJson)!;
    realm.tribes[0].worldJson = serializeWorld(w);
    realm.activeTribeId = neighbor.tribeId;
    expect(exchangeGoods(realm,neighbor,w.tribeId)).toContain('封闭');
    expect(sendRelief(realm,w)).toBe(false);
  });

  it('never charges a warning or inflicts a disaster death offline, even in harsh mode', () => {
    const w = village();
    setWorldMode(w,'harsh');
    startIncident(w,'explosion');
    const away = reload(w);
    simulateOfflineProgress(away, away.lastSavedAt + 8*60000);
    expect(away.crisis.active).toBeNull();
    expect(away.crisis.defenses).toHaveLength(0);
    w.crisis.active!.severity = 3;
    advance(w);
    const pop = w.villagers.length;
    const report = simulateOfflineProgress(w,w.lastSavedAt + 7*86400000);
    expect(report?.summaryLines.join('')).toContain('重建已完成');
    expect(w.crisis.history).toHaveLength(1);
    expect(w.crisis.active).toBeNull();
    expect(w.villagers.length).toBeGreaterThanOrEqual(pop);
    expect(w.deceasedCount).toBe(0);
  });

  it('only an untreated severe casualty in harsh mode can trigger a funeral, with a survivor floor', () => {
    const w = village();
    setWorldMode(w,'harsh');
    startIncident(w,'collapse');
    w.crisis.active!.severity = 3;
    advance(w);
    expect(w.crisis.active!.injured.length).toBeGreaterThan(0);
    const small = reload(w), natural = reload(w), treated = reload(w);
    small.villagers = small.villagers.slice(0, 6);
    setWorldMode(natural,'natural');
    triggerQuickMiracle(treated,'heal');
    for (const town of [small, natural, treated]) {
      advance(town);
      expect(town.deceasedCount).toBe(0);
    }
    advance(w);
    expect(w.deceasedCount).toBe(1);
    expect(w.ceremonies.some(c => c.kind==='funeral')).toBe(true);
  });

  it('keeps a critical injury open for a real rescue and halts sky construction', () => {
    const w = village();
    setWorldMode(w,'harsh');
    w.buildings = w.buildings.filter(b => b.kind !== 'clinic');
    const wonder = w.buildings.find(b => b.kind === 'library')!;
    wonder.kind = 'sky_wonder';
    wonder.progress = .3;
    for (const v of w.villagers) {
      v.role = 'farmer';
      v.task = 'rest_sick';
      v.taskTimer = 300;
    }
    startIncident(w,'collapse');
    w.crisis.active!.severity = 3;
    advance(w);
    // No rescuers can get to the quarry, no one has medicine.
    for (const v of w.villagers) {
      v.task = 'mourn';
      v.path = [];
      v.taskTimer = 300;
    }
    for (let i=0; i<240; i++) stepWorld(w, .08, 4);
    expect(wonder.progress).toBe(.3);
    expect(w.villagers.some(v => v.illness === 'injured')).toBe(true);
    for (let i=0; i<400 && w.crisis.active?.phase === 'response'; i++) stepWorld(w, .08, 4);
    expect(w.deceasedCount).toBe(1);
    expect(w.crisis.active?.phase).toBe('rebuilding');
  });

  it('ignites only nearby trees and rain stops the fire front', () => {
    const w = village();
    const t = w.tiles.find(t => t.resource?.type === 'tree' && t.unlocked && !t.buildingId)!;
    for (const other of w.tiles) {
      if (other.resource?.type === 'tree') other.resource = null;
    }
    for (const tree of w.tiles.filter(p => p.unlocked && p.terrain !== 'water' && !p.buildingId &&
        Math.hypot(p.gx-t.gx,p.gy-t.gy) < 2.1)) {
      tree.resource = { type: 'tree', growth: 1, burning: 0, amount: 10, maxAmount: 10, variant: 0 };
    }
    startIncident(w, 'wildfire');
    advance(w);
    expect(w.crisis.active?.fires).toHaveLength(1);
    tickCrisis(w, 10);
    expect(w.crisis.active?.fires).toHaveLength(2);
    triggerQuickMiracle(w, 'rain');
    tickCrisis(w, 10);
    expect(w.tiles.some(t => (t.resource?.burning ?? 0) > 0)).toBe(false);
  });

  it('migrates old worlds and ignores malformed incident payloads', () => {
    const raw = JSON.parse(serializeWorld(village()));
    delete raw.crisis;
    const restored = hydrateWorldFromJson(JSON.stringify(raw))!;
    expect(restored.crisis.mode).toBe('natural');
    expect(restored.crisis.active).toBeNull();
    for (const bad of [null, {}, {mode:'constructor', active:{kind:'toString'}, history:[null], defenses:[null]}]) {
      raw.crisis = bad;
      expect(hydrateWorldFromJson(JSON.stringify(raw))!.crisis.active).toBeNull();
    }
  });

  it('develops different histories from identical towns over seven days with stable seeds', () => {
    let seed = 7941;
    const random = vi.spyOn(Math,'random').mockImplementation(() => {
      seed = seed * 16807 % 2147483647;
      return seed / 2147483647;
    });
    try {
      const original = village();
      // Spread the first draws across the risk pool. Small consecutive seeds
      // all select the first entry, which can be the only event in seven days.
      const runs = [3, 60123, 116322].map(s => {
        seed = 3291;
        const w = reload(original);
        seed = s;
        for (let i=0;i<7*500;i++) stepWorld(w,.08,4);
        expect(w.dayCount - original.dayCount).toBe(7);
        expect(w.crisis.history.length).toBeGreaterThan(0);
        return w.crisis.history.map(h => h.kind).join(',');
      });
      expect(new Set(runs).size).toBeGreaterThan(1);
    } finally { random.mockRestore(); }
  });
});
