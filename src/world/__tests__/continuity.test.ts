import { advanceVoyages } from '../voyages';
import { exchangeGoods } from '../exchange';
import { buildingDesign } from '../../render/villageArt';
import { assert, afterEach, describe, expect, it, vi } from 'vitest';
import { cadence, playbackFps } from '../../engine/cadence';
import { chooseShot } from '../../render/scenicTour';
import { parseBottleText, renameVillagerAndLinks } from '../bottle';
import { startWeddingCeremony } from '../ceremonies';
import { maybeInviteSettler } from '../civilization';
import { closeKin, expectantCouple, homes, houseFamilies, migrateKin, residents } from '../households';
import { lifeTicks } from '../lifeClock';
import { createNewWorld } from '../mapGen';
import { simulateOfflineProgress } from '../offlineSim';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { createFreshRealm, evolveTribeToRandomEra, hydrateRealmFromJson, loadPersistedRealm, persistRealm, serializeRealm, switchActiveTribeInRealm } from '../realm';
import { capacity, deposit } from '../resources';
import { createShowcase } from '../showcase';
import { nearbyWater, stepWorld } from '../simulation';
import { advanceDayAndSeason, processLifeCycleDay } from '../storyteller';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const village = () => createNewWorld('meadow', 'fixed', 314);
const reload = (w: ReturnType<typeof village>) => hydrateWorldFromJson(serializeWorld(w))!;

describe('save boundaries', () => {
  it('rejects malformed visitor names, future bottles and incomplete legacy saves before replacement', () => {
    const bottle = { format: 'tiny-terrarium-bottle', version: 1, worldJson: serializeWorld(village()) };
    expect(parseBottleText(JSON.stringify({ ...bottle, townName: {} }))).toBeNull();
    expect(parseBottleText(JSON.stringify({ ...bottle, version: 2 }))).toBeNull();
    expect(parseBottleText('{"version":2}')).toBeNull();
    expect(parseBottleText('{"version":2,"resources":{"wood":31},"villagers":[{"name":"阿南"}]}')?.world.villagers[0].name).toBe('阿南');
    const invalid = { ...JSON.parse(bottle.worldJson), resources: { food: '20' } };
    expect(hydrateWorldFromJson(JSON.stringify(invalid))).toBeNull();
  });

  it('refuses a broken inactive world, duplicate slot or wrong identity', () => {
    const { realm, activeWorld } = createShowcase('qinglan');
    const json = () => serializeRealm(realm, activeWorld);
    expect(hydrateRealmFromJson(json())?.realm.tribes).toHaveLength(5);
    realm.tribes[2].worldJson = realm.tribes[1].worldJson;
    expect(hydrateRealmFromJson(json())).toBeNull();
    realm.tribes[2].id = realm.tribes[1].id;
    expect(hydrateRealmFromJson(json())).toBeNull();
    realm.tribes[2].id = 'tribe_lindong';
    realm.tribes[2].worldJson = '{';
    const before = JSON.stringify(realm);
    expect(switchActiveTribeInRealm(realm, activeWorld, 'tribe_lindong')).toBeNull();
    expect(JSON.stringify(realm)).toBe(before);
    expect(hydrateRealmFromJson(json())).toBeNull();
  });

  it('distinguishes missing, unavailable, malformed and valid storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(loadPersistedRealm()).toBeNull();
    vi.stubGlobal('localStorage', { getItem: () => { throw Error('access denied'); } });
    expect(loadPersistedRealm()).toBe('unreadable');
    vi.stubGlobal('localStorage', { getItem: () => serializeWorld(village()) });
    vi.stubGlobal('window', { __INITIAL_WORLD_JSON__: '{' });
    expect(loadPersistedRealm()).toBe('unreadable');
    expect(loadPersistedRealm()).toHaveProperty('activeWorld');
  });

  it('does not mirror native writes into a full browser quota, or save from a secondary display', () => {
    const { realm, activeWorld } = createShowcase('yingxue');
    const postMessage = vi.fn(), setItem = vi.fn(() => { throw Error('quota'); });
    vi.stubGlobal('localStorage', { setItem });
    expect(persistRealm(realm, activeWorld)).toBe(false);
    vi.stubGlobal('window', { __DISK_STORE__: 'primary', webkit: { messageHandlers: { terrarium: { postMessage } } } });
    expect(persistRealm(realm, activeWorld, false, true)).toBe(true);
    expect(postMessage.mock.calls[0][0].checkpoint).toBe(true);
    window.__DISK_STORE__ = 'secondary';
    persistRealm(realm, activeWorld);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledTimes(1);
  });
});

describe('time and inventory', () => {
  it('never removes old surplus on deposit or creates fake gains', () => {
    const w = village();
    w.resources = { ...capacity, herbs: 201 };
    expect(deposit(w.resources, 'herbs', 2)).toBe(0);
    const report = simulateOfflineProgress(w, w.lastSavedAt + 120000)!;
    expect(report.summaryLines[0]).toContain('库存未变');
    expect(w.resources).toEqual({ ...capacity, herbs: 201 });
    expect(simulateOfflineProgress(w, w.lastSavedAt)).toBeNull();
  });

  it('credits partial shifts once, and reports the exact village day and net stock changes', () => {
    let w = village();
    const start = w.dayCount;
    expect(simulateOfflineProgress(w, w.lastSavedAt + 40 * 60000)?.daysPassed).toBe(0);
    w = reload(w);
    const food = w.resources.food;
    const report = simulateOfflineProgress(w, w.lastSavedAt + 8 * 60000)!;
    expect(report.daysPassed).toBe(1);
    expect(w.dayCount - start).toBe(1);
    const change = w.resources.food - food;
    if (change) expect(report.summaryLines[0]).toContain('粮食 ' + (change > 0 ? '+' : '') + change);
    expect(w.offlineSeconds).toBe(0);
  });

  it('bounds time away and preserves ages, ecology and fractional birthdays across saves', () => {
    const w = village();
    const age = w.villagers[0].ageDays;
    w.ecologySeconds = 239.99;
    expect(lifeTicks(w, 21600 - .04)).toBe(0);
    const restored = reload(w);
    stepWorld(restored, .02, 4);
    expect(restored.dayCount).toBe(w.dayCount + 1);
    expect(restored.villagers[0].ageDays).toBe(age);
    stepWorld(restored, .02, 1);
    expect(restored.villagers[0].ageDays).toBe(age + 1);
    const report = simulateOfflineProgress(restored, restored.lastSavedAt + 7 * 86400000)!;
    expect(report.daysPassed).toBe(6);
    expect(restored.villagers[0].ageDays).toBe(age + 9);
    restored.lifePace = 'long';
    expect(lifeTicks(restored, 36 * 3600)).toBe(1);
  });

  it('keeps ordinary residents through 45 seasonal days and offers the original fast cycle', () => {
    const w = village(), ages = w.villagers.map(v => v.ageDays);
    for (let i = 0; i < 45; i++) advanceDayAndSeason(w);
    expect(w.villagers.map(v => v.ageDays)).toEqual(ages);
    w.lifePace = 'rapid';
    advanceDayAndSeason(w);
    expect(w.villagers[0].ageDays).toBe(ages[0] + 1);
  });
});

describe('household continuity', () => {
  it('migrates crowded legacy homes without moving a settled family on the next load', () => {
    const w = createShowcase('qinglan').activeWorld;
    const [a,b,c] = w.villagers;
    a.partnerName = b.name;
    b.partnerName = a.name;
    a.children = [c.name];
    c.parents = [a.name];
    c.stage = 'child';
    w.villagers.forEach(v => { v.homeId = homes(w)[0].id; });
    const town = reload(w);
    const [first, second, child] = town.villagers;
    expect(first.partnerId).toBe(second.id);
    expect(first.homeId).toBe(second.homeId);
    expect(first.homeId).toBe(child.homeId);
    expect(child.parentIds).toContain(first.id);
    expect(closeKin(first, child)).toBe(true);
    expect(homes(town).every(h => residents(town, h).length <= h.level + 2)).toBe(true);
    const addresses = town.villagers.map(v => v.homeId);
    expect(addresses).not.toContain(null);
    expect(new Set(addresses).size).toBeGreaterThan(2);
    expect(reload(town).villagers.map(v => v.homeId)).toEqual(addresses);
    expect(renameVillagerAndLinks(town, first.id, second.name)).toBe(false);
    expect(renameVillagerAndLinks(town, first.id, '星河')).toBe(true);
    expect(second.partnerName).toBe('星河');
    expect(child.parents).toContain('星河');
  });

  it('reserves a bed for children, passes down a craft and keeps a pet with the family', () => {
    const w = createShowcase('qinglan').activeWorld;
    const [a,b] = w.villagers;
    a.partnerName = b.name;
    b.partnerName = a.name;
    migrateKin(w);
    houseFamilies(w);
    w.resources.food = 60;
    expect(expectantCouple(w)?.parent).toBe(a);
    vi.spyOn(Math, 'random').mockReturnValue(.1);
    processLifeCycleDay(w, false);
    const child = w.villagers.at(-1)!;
    expect(child.parentIds).toEqual([a.id, b.id]);
    expect(child.homeId).toBe(a.homeId);
    child.ageDays = 3;
    processLifeCycleDay(w);
    expect(child.mentorId).toBe(a.id);
    expect(child.role).toBe(a.role);
    const pet = w.pets[0];
    pet.ownerId = a.id;
    a.ageDays = a.maxAgeDays - 1;
    processLifeCycleDay(w);
    expect(pet.ownerId).toBe(b.id);
    expect(b.petIds).toContain(pet.id);
    expect(b.partnerId).toBeUndefined();
  });

  it('never admits a new settler without a bed', () => {
    const w = village();
    houseFamilies(w);
    expect(maybeInviteSettler(w)).toBe(false);
    expect(residents(w, homes(w)[0]).length).toBe(3);
  });
});

describe('wallpaper direction', () => {
  it('prioritizes ceremonies, life scenes and favorite residents with a cooldown', () => {
    const w = createShowcase('qinglan').activeWorld;
    const [a,b,c] = w.villagers;
    c.favorite = true;
    expect(chooseShot(w).id).toBe(c.id);
    c.task = 'angling';
    c.taskTimer = 11;
    const wedding = startWeddingCeremony(w, a, b);
    assert(wedding);
    expect(chooseShot(w).id).toBe(wedding.id);
    expect(chooseShot(w, [wedding]).id).toBe(c.id);
    wedding.timer = 2;
    expect(chooseShot(w, [c]).id).not.toBe(c.id);
  });

  it('respects low-power limits even when detail is selected', () => {
    const fps = (p: ReturnType<typeof cadence>) => playbackFps(p, false, false);
    expect(fps(cadence('wallpaper', false, false, 'high'))).toBe(30);
    expect(fps(cadence('wallpaper', true, false, 'high'))).toBe(3);
    expect(fps(cadence('wallpaper', false, true, 'economy'))).toBe(3);
    expect(fps(cadence('wallpaper', true, true, 'quiet'))).toBe(1);
    expect(fps(cadence('interactive', true, true, 'quiet'))).toBe(60);
  });
});

describe('local character and exchange', () => {
  it('develops neighboring settlements beyond the same starter template without advancing an existing primary', () => {
    const w = village();
    evolveTribeToRandomEra(w, 7);
    expect(w.era).toBe(7);
    expect(w.unlockedZones).toContain('sky_isle');
    const fresh = createFreshRealm();
    expect(new Set(fresh.realm.tribes.map(t => t.era)).size).toBeGreaterThanOrEqual(4);
    const primary = createShowcase('chitong').activeWorld;
    const saved = hydrateRealmFromJson(serializeWorld(primary))!;
    expect(saved.activeWorld.era).toBe(primary.era);
    expect(new Set(saved.realm.tribes.map(t => t.id)).size).toBe(5);
  });

  it('exchanges actual inventories, remembers the visit, and preserves the inactive clock', () => {
    const { realm, activeWorld: w } = createShowcase('qinglan');
    const target = realm.tribes[1];
    const before = JSON.parse(target.worldJson);
    const food = w.resources.food, herbs = w.resources.herbs;
    expect(exchangeGoods(realm, w, target.id)).toContain('已启航');
    expect(w.resources.herbs).toBe(herbs);
    expect(JSON.parse(target.worldJson).resources.food).toBe(before.resources.food);
    expect(advanceVoyages(realm,w,120)).toBe(true);
    const after = JSON.parse(target.worldJson);
    expect(after.lastSavedAt).toBe(before.lastSavedAt);
    expect(w.resources.food).toBe(food - 6);
    expect(w.resources.herbs).toBe(herbs + 3);
    expect(after.resources.food).toBe(before.resources.food + 6);
    expect(after.resources.herbs).toBe(before.resources.herbs - 3);
    expect(after.chronicle[0].text).toContain(w.tribeName);
    expect(w.postcards[0].title).toContain(target.name);
    const restored = hydrateRealmFromJson(serializeRealm(realm, w))!;
    expect(exchangeGoods(restored.realm, restored.activeWorld, target.id)).toContain('明天');
  });

  it('never consumes goods on full stock, shortage, a guest in the wrong slot, or a broken destination', () => {
    const { realm, activeWorld: w } = createShowcase('qinglan');
    const target = realm.tribes[1];
    const untouched = target.worldJson;
    w.resources.food = 1;
    expect(exchangeGoods(realm, w, target.id)).toContain('不足');
    w.resources.food = 60;
    w.resources.herbs = 160;
    expect(exchangeGoods(realm, w, target.id)).toContain('已满');
    expect(exchangeGoods(realm, { ...w, tribeId: 'other' }, target.id)).toContain('不可用');
    expect(target.worldJson).toBe(untouched);
    target.worldJson = 'invalid';
    expect(exchangeGoods(realm, w, target.id)).toContain('无法读取');
    expect(w.resources.food).toBe(60);
    expect(w.lastTradeDay).toBeUndefined();
  });

  it('avoids repeating four identical crop sprites and keeps boats in their lane', () => {
    const w = createShowcase('qinglan').activeWorld;
    const field = w.buildings.find(b => b.kind === 'farm')!;
    const plots = Array.from({ length: 4 }, (_, i) => ({ ...field, id: 'farm_' + i, gx: 9 + i }));
    w.buildings = plots;
    const cropIds = () => plots.map(b => buildingDesign(w, b)[1]);
    expect(new Set(cropIds()).size).toBe(4);
    const spring = cropIds();
    w.season = 'summer';
    expect(cropIds()).not.toEqual(spring);
    const bank = w.tiles.filter(t => t.gy === 20 && t.gx >= 17 && t.gx <= 19);
    for (const t of bank) t.terrain = 'water';
    expect(nearbyWater(w, 18.2, 20)?.gx).toBe(18);
    bank[1].terrain = 'grass';
    expect(nearbyWater(w, 18.2, 20)?.gx).toBe(19);
  });
});
