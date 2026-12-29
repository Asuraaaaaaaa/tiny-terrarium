import { advanceVoyages } from '../voyages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { menuSnapshot } from '../../engine/menuSnapshot';
import { chart, SeaCamera } from '../../render/seaCamera';
import { exchangeGoods } from '../exchange';
import { NeighborClock } from '../neighbors';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import {
  DEFAULT_TRIBE_BLUEPRINTS, discoverNewTribeInRealm, hydrateRealmFromJson,
  serializeRealm, switchActiveTribeInRealm,
} from '../realm';
import { createShowcase } from '../showcase';

afterEach(() => vi.restoreAllMocks());

describe('群岛镜头', () => {
  const tribes = [...DEFAULT_TRIBE_BLUEPRINTS, ...Array.from({ length: 4 }, (_, i) => ({ id: 'new' + i }))];
  it('keeps sites stable on discovery, with clear channels at full growth', () => {
    const all = chart(tribes);
    for (let n = 5; n <= 9; n++) expect(chart(tribes.slice(0, n))).toEqual(all.slice(0, n));
    for (const a of all) for (const b of all) {
      if (a !== b) expect(Math.abs(a.x - b.x) > 1800 || Math.abs(a.y - b.y) > 940).toBe(true);
    }
    expect(new Set(chart(tribes.map((_, i) => ({ id: 'imported' + i }))).map(p => p.x)).size).toBe(9);
  });

  it('fits nine settlements after resizing and anchors wheel zoom through every frame', () => {
    const camera = new SeaCamera();
    for (const [width, height] of [[1800, 1169], [960, 580], [720, 1180]]) {
      camera.layout(tribes, width, height);
      camera.restore();
      for (const i of camera.islands) {
        const point = camera.project(i);
        expect(Math.abs(point.x - width / 2) + 900 * camera.scale).toBeLessThan(width / 2);
        expect(Math.abs(point.y - height / 2) + 465 * camera.scale).toBeLessThan(height / 2);
      }
      const cursor = { x: width * .61, y: height * .54 };
      const anchor = camera.unproject(cursor);
      camera.zoomBy(2, cursor.x, cursor.y);
      for (let frame = 0; frame < 80; frame++) {
        camera.advance(.016, true);
        const p = camera.project(anchor);
        expect(p.x).toBeCloseTo(cursor.x);
        expect(p.y).toBeCloseTo(cursor.y);
      }
      camera.pan(1e6, -1e6);
      const { x, y } = camera.save();
      expect(Math.abs(x)).toBeLessThan(3300);
      expect(Math.abs(y)).toBeLessThan(1900);
    }
  });

  it('allows composing around desktop icons before zooming and restores that framing', () => {
    const camera = new SeaCamera();
    camera.layout(tribes, 1440, 900);
    const centre = camera.save();
    camera.pan(65, -30);
    const composed = camera.save();
    expect(composed.x).not.toBe(centre.x);
    expect(composed.zoom).toBe(1);
    camera.restore();
    expect(camera.save()).toEqual(centre);
    camera.restore(composed);
    expect(camera.save()).toEqual(composed);
    camera.overview();
    expect(camera.save()).toEqual(centre);
  });

  it('never lands while cruising, allows cancellation and lands only once while paused', () => {
    const camera = new SeaCamera();
    camera.layout(tribes, 1440, 900);
    camera.tour();
    for (let i = 0; i < 600; i++) expect(camera.advance(.5, false)).toBeUndefined();
    const frozen = camera.project(camera.islands[0]);
    camera.advance(8, true);
    expect(camera.project(camera.islands[0])).toEqual(frozen);
    camera.enter('new2');
    camera.pan(12, 0);
    expect(camera.advance(2, false)).toBeUndefined();
    camera.enter('new3');
    expect(camera.advance(.3, true)).toBeUndefined();
    expect(camera.advance(.5, true)).toBe('new3');
    expect(camera.advance(5, true)).toBeUndefined();
  });
});

describe('多部落存档与远方结算', () => {
  it('retains a legacy single world, all its people and its custom wallpaper camera', () => {
    const { activeWorld } = createShowcase('lindong');
    activeWorld.wallpaperFraming = 'custom';
    activeWorld.customWallpaperCamera = { panX: 83, panY: 24, zoom: 1.5 };
    const { realm, activeWorld: w } = hydrateRealmFromJson(serializeWorld(activeWorld))!;
    expect(realm.tribes).toHaveLength(5);
    expect(realm.seaView).toBeUndefined();
    expect(w.villagers.map(v => v.id)).toEqual(activeWorld.villagers.map(v => v.id));
    realm.seaView = { x: 510, y: -80, zoom: 2.55, cruise: true };
    while (realm.tribes.length < 9) expect(discoverNewTribeInRealm(realm, 'fixed')).toBeTruthy();
    const raw = serializeRealm(realm, w);
    const again = hydrateRealmFromJson(raw)!;
    expect(again.realm.seaView).toEqual(realm.seaView);
    expect(again.activeWorld.customWallpaperCamera).toEqual(activeWorld.customWallpaperCamera);
    expect(again.realm.tribes.map(t => t.id)).toEqual(realm.tribes.map(t => t.id));
    const context = { guest: false, protectedSave: false, muted: true, paused: false, lowPower: false, onBattery: false };
    expect(menuSnapshot(w, realm, context)).toMatchObject({ wallpaperFraming: 'sea', wallpaperCruise: true });
    expect(menuSnapshot(w, realm, { ...context, guest: true }).wallpaperFraming).toBe('custom');
    const bad = { ...JSON.parse(raw), seaView: { x: 'bad', y: 44, zoom: 3, cruise: true } };
    expect(hydrateRealmFromJson(JSON.stringify(bad))!.realm.seaView).toBeUndefined();
  });

  it('processes one due neighbour at a time, reading its latest cargo and never replays a shift on landing', () => {
    const now = 1788888888000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const { realm, activeWorld: w } = createShowcase('qinglan');
    const [home, partner, later] = realm.tribes;
    const raw = JSON.parse(partner.worldJson);
    Object.assign(raw.resources, { food: 50, herbs: 25 });
    partner.worldJson = JSON.stringify(raw);
    w.resources.food = 50;
    w.resources.herbs = 10;
    expect(exchangeGoods(realm, w, partner.id)).toContain('已启航');
    expect(advanceVoyages(realm,w,120)).toBe(true);
    const initial = home.worldJson;
    const clock = new NeighborClock();
    expect(clock.advance(realm, 6, now + 479999)).toBe(false);
    const shifted = now + 481001;
    expect(clock.advance(realm, 6, shifted)).toBe(true);
    expect(home.worldJson).toBe(initial);
    expect(realm.tribes[2]).toBe(later);
    const updated = hydrateWorldFromJson(realm.tribes[1].worldJson)!;
    expect(updated.chronicle.some(c => c.text.includes('河谷驮队'))).toBe(true);
    expect(updated.chronicle.some(c => c.text.includes('归来日报'))).toBe(false);
    expect(updated.offlineSeconds).toBeCloseTo(481.001);
    expect(updated.lastSavedAt).toBe(shifted);
    expect(updated.resources.herbs).toBe(23);
    vi.spyOn(Date, 'now').mockReturnValue(shifted);
    const landed = switchActiveTribeInRealm(realm, w, partner.id)!.world;
    expect(landed.resources).toEqual(updated.resources);
    expect(landed.offlineSeconds).toEqual(updated.offlineSeconds);
    expect(clock.advance(realm, 6, shifted)).toBe(true);
    expect(realm.tribes[2].lastSavedAt).toBe(shifted);
  });

  it('excludes a global pause even across a save and immediate landing', () => {
    const { realm, activeWorld } = createShowcase('qinglan');
    const clock = new NeighborClock();
    const slot = realm.tribes[1];
    const start = slot.lastSavedAt;
    clock.pause(realm, true, start);
    expect(clock.advance(realm, 6, start + 480000)).toBe(false);
    clock.pause(realm, true, start + 480000);
    clock.pause(realm, false, start + 960000);
    const saved = hydrateRealmFromJson(serializeRealm(realm, activeWorld))!;
    expect(clock.advance(saved.realm, 6, start + 970000)).toBe(false);
    expect(saved.realm.tribes[1].worldJson).toBe(slot.worldJson);
    vi.spyOn(Date, 'now').mockReturnValue(start + 970000);
    const landing = switchActiveTribeInRealm(saved.realm, saved.activeWorld, slot.id)!;
    expect(landing.world.offlineSeconds).toBe(0);
    expect(landing.world.offlineReport).toBeNull();
  });

  it('leaves damaged neighbours untouched and caps a long absence at six days', () => {
    const { realm } = createShowcase('qinglan');
    realm.tribes[1].worldJson = '{bad';
    const next = realm.tribes[2], clock = new NeighborClock();
    expect(clock.advance(realm, 6, Date.now() + 86400000)).toBe(true);
    expect(realm.tribes[1].worldJson).toBe('{bad');
    expect(realm.tribes[2].dayCount).toBe(next.dayCount + 6);
  });

  it('supports discovering a fresh era-1 frontier tribe or a randomly evolved tribe', () => {
    const { realm } = createShowcase('qinglan');
    // Exhaust all 4 discovery slots in era1 mode: every discovered tribe must start at era 1 day 1
    for (let i = 0; i < 4; i++) {
      const fresh = discoverNewTribeInRealm(realm, 'fixed', 'era1')!;
      expect(fresh).toBeTruthy();
      expect(fresh.era).toBe(1);
      expect(fresh.dayCount).toBe(1);
      const world = hydrateWorldFromJson(fresh.worldJson)!;
      expect(world.era).toBe(1);
      expect(world.dayCount).toBe(1);
    }

    // Random mode keeps organic evolution within blueprint era bounds
    const { realm: randomRealm } = createShowcase('qinglan');
    const evolved = discoverNewTribeInRealm(randomRealm, 'fixed', 'random')!;
    expect(evolved).toBeTruthy();
    expect(evolved.era).toBeGreaterThanOrEqual(1);
    expect(evolved.era).toBeLessThanOrEqual(6);
  });
});
