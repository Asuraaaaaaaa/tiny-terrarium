import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewWorld, createPet, tileAt } from '../mapGen';
import { activity, checkVisit, planOuting, playDogs, restWithOwner, shelterCat } from '../outings';
import { advanceConditions, conditions, cropStage, scarStage } from '../seasons';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { photoIndex, albumKey, appendPhotos, comparison, legacyFrames, TribeAlbum, type TimelapseFrame } from '../timelapse';
import { eraGoals, evaluateEraProgress } from '../civilization';
import { chooseShot, ScenicTour } from '../../render/scenicTour';
import { createCamera } from '../../render/isoCamera';
import { backingRatio, cadence } from '../../engine/cadence';
import type { BuildingKind, EraId, WorldState } from '../types';

function street() {
  const w = createNewWorld('meadow', 'fixed', 217);
  w.weather = 'clear';
  w.season = 'spring';
  w.timeOfDay = 11;
  const [a, b] = w.villagers;
  w.villagers = [a, b];
  const template = w.buildings[0];
  w.buildings = [];
  for (const t of w.tiles)
    Object.assign(t, {
      unlocked: t.gx >= 10 && t.gx <= 20 && t.gy >= 10 && t.gy <= 20,
      terrain: 'grass',
      buildingId: null,
      bridge: false,
      resource: null,
      roadLevel: 0,
    });
  for (const [i, v] of [a, b].entries()) {
    Object.assign(v, {
      gx: 12,
      gy: 14 + i,
      task: 'idle',
      stage: 'adult',
      illness: 'none',
      path: [],
      friends: [],
      carrying: null,
      partnerId: undefined,
      parentIds: [],
      homeId: undefined,
    });
  }
  const add = (kind: BuildingKind, x = 17, y = 14) => {
    const item = { ...template, kind, id: 'place' + w.buildings.length, gx: x, gy: y, progress: 1, burning: 0 };
    w.buildings.push(item);
    tileAt(w, x, y)!.buildingId = item.id;
    return item;
  };
  return { w, a, b, add };
}

describe('共同出行与宠物', () => {
  it.each(['home', 'couple', 'family', 'friends', 'shade'] as const)(
    'makes two complete, distinct routes for %s',
    (kind) => {
      const { w, a, b, add } = street();
      const home = add('house');
      a.homeId = b.homeId = home.id;
      if (kind === 'couple' || kind === 'home') {
        a.partnerId = b.id;
        b.partnerId = a.id;
        if (kind === 'home') w.timeOfDay = 19;
      } else if (kind === 'family') {
        a.stage = 'child';
        a.parentIds = [b.id];
        add('fountain', 16, 12);
      } else if (kind === 'shade') {
        a.stage = b.stage = 'elder';
        Object.assign(tileAt(w, 15, 15)!, { resource: { type: 'tree', growth: 1, burning: 0 } });
      } else a.friends = [b.name];
      expect(planOuting(w)).toBe(true);
      expect(activity(a)).toBe(kind);
      expect(activity(b)).toBe(kind);
      const x = a.path.at(-1)!,
        y = b.path.at(-1)!;
      expect(Math.abs(x.gx - y.gx) + Math.abs(x.gy - y.gy)).toBe(1);
      expect(planOuting(w)).toBe(false);
      checkVisit(w, a, true);
      checkVisit(w, b, false);
      expect(a.task).toBe('idle');
      expect(b.path).toEqual([]);
    },
  );
  it('keeps a healer available without cancelling other families’ plans', () => {
    const { w, a, b, add } = street();
    add('fountain');
    a.stage = 'child';
    a.parentIds = [b.id];
    b.role = 'healer';
    expect(planOuting(w, true)).toBe(false);
    b.role = 'builder';
    a.role = 'farmer';
    expect(planOuting(w, true)).toBe(true);
  });
  it('does not send one partner alone to the other bank or commit both to an unreachable home', () => {
    const { w, a, b, add } = street();
    w.timeOfDay = 19;
    a.partnerId = b.id;
    b.partnerId = a.id;
    a.homeId = b.homeId = add('house').id;
    for (const t of w.tiles) if (t.gx === 14) t.terrain = 'water';
    expect(planOuting(w)).toBe(false);
    expect([a.path, b.path]).toEqual([[], []]);
    expect(a.lastReturnDay).toBeUndefined();
  });
  it('sends a cat to a dry porch, releases it after rain and pairs two nearby dogs', () => {
    const { w, a, add } = street();
    const house = add('house');
    a.homeId = house.id;
    const p = createPet(w, 12, 14, { species: 'cat' });
    Object.assign(p, { gx: 12, gy: 14 });
    w.weather = 'rain';
    expect(planOuting(w)).toBe(true);
    expect(activity(a)).toBe('shelter');
    for (let i = 0; i < 100; i++) shelterCat(w, p, 0.06);
    expect(p.state).toBe('nap');
    expect(Math.abs(p.gx - house.gx) + Math.abs(p.gy - house.gy)).toBe(1);
    w.weather = 'clear';
    expect(shelterCat(w, p, 0.05)).toBe(false);
    expect(p.state).toBe('wander');
    const dogs = [12, 13].map((x) =>
      Object.assign(createPet(w, x, 14, { species: 'dog' }), { state: 'wander' as const, gx: x, gy: 14 }),
    );
    w.pets = dogs;
    expect(playDogs(w, dogs[0])).toBe(true);
    expect(dogs[1].state).toBe('play');
    a.path = [];
    a.task = 'idle';
    expect(restWithOwner(dogs[0], a)).toBe(true);
    expect(a.task).toBe('pet_care');
    expect(dogs[0].state).toBe('nap');
  });
});

describe('天气与建成区', () => {
  it('retracts stalls, dries puddles and thaws snow on simulation time without bleeding across islands', () => {
    const { w } = street();
    expect(conditions(w).stalls).toBe(1);
    w.weather = 'rain';
    advanceConditions(w, 2);
    expect(conditions(w).stalls).toBe(0.5);
    w.weather = 'clear';
    advanceConditions(w, 16);
    expect(conditions(w).wet).toBeCloseTo(0.5);
    w.season = 'winter';
    advanceConditions(w, 1);
    w.season = 'spring';
    advanceConditions(w, 0.1);
    expect(conditions(w).thaw).toBe(1);
    expect(conditions(street().w).thaw).toBe(0);
    advanceConditions(w, 46);
    expect(conditions(w)).toMatchObject({ wet: 0, thaw: 0, stalls: 1 });
  });
  it('cycles fields in fixed and cycle mode, rests in winter and preserves recent burn marks', () => {
    const { w, add } = street();
    const farm = add('farm', 16, 12);
    for (const mode of ['fixed', 'cycle'] as const) {
      w.timeMode = mode;
      expect(
        [0, 1, 2, 3].map((i) => {
          w.ecologySeconds = i * 60;
          w.timeOfDay = i * 6;
          return cropStage(w, farm);
        }),
      ).toEqual(['seed', 'sprout', 'ripe', 'cut']);
    }
    w.season = 'winter';
    expect(cropStage(w, farm)).toBe('fallow');
    farm.scar = { day: w.dayCount, burned: true };
    const reloaded = hydrateWorldFromJson(serializeWorld(w))!;
    expect(scarStage(reloaded, reloaded.buildings[0])).toBe('ash');
    reloaded.dayCount += 3;
    expect(scarStage(reloaded, reloaded.buildings[0])).toBeUndefined();
  });
});

describe('年鉴与镜头', () => {
  it.each([1, 2, 3, 4, 5, 6] as EraId[])('uses the displayed era %i goals as promotion criteria', (era) => {
    const { w, add } = street();
    w.era = era;
    w.unlockedZones.push('east_farmland');
    for (let i = 0; i < 3; i++) add('house', 12 + i).level = 6;
    const kinds: BuildingKind[][] = [
      [],
      ['farm'],
      ['quarry'],
      ['market', 'fountain'],
      ['library', 'clocktower'],
      ['steam_works', 'balloon_port'],
      ['sky_wonder'],
    ];
    for (const kind of kinds[era]) add(kind, 14, w.buildings.length + 10).level = 2;
    const last = w.buildings.at(-1)!;
    last.progress = 0.99;
    expect(eraGoals(w).some((g) => !g.done)).toBe(true);
    evaluateEraProgress(w);
    expect(w.era).toBe(era);
    last.progress = 1;
    expect(eraGoals(w).every((g) => g.done)).toBe(true);
    evaluateEraProgress(w);
    expect(w.era).toBe(era + 1);
    if (w.era === 7) expect(eraGoals(w)).toEqual([]);
  });
  it('changes streets and interrupts a long hold for a birth without jumping on the first frame', () => {
    const { w, add } = street();
    const mill = add('windmill', 11, 11);
    add('fountain', 12, 11);
    const dock = add('dock', 19, 19);
    expect(chooseShot(w, [mill]).id).toBe(dock.id);
    const tour = new ScenicTour(),
      cam = createCamera();
    tour.advance(w, cam, 6, false);
    const x = cam.panX;
    w.ceremonies = [{ id: 'baby', gx: 19, gy: 12, timer: 14, kind: 'birth' } as WorldState['ceremonies'][number]];
    expect(tour.advance(w, cam, 0.05, false)).toBe(true);
    expect(Math.abs(cam.panX - x)).toBeLessThan(0.1);
    tour.advance(w, cam, 4, false);
    expect(cam.panX).not.toBe(x);
    expect(
      backingRatio(cadence('interactive', false, false), 2, 5120, 2880) ** 2 * 5120 * 2880,
    ).toBeLessThanOrEqual(12000001);
  });
});

const frame = (n: number, pair?: string): TimelapseFrame => ({
  id: String(n),
  day: 1,
  season: 'spring',
  era: 1,
  label: '留影',
  dataUrl: 'data:image/jpeg;base64,AA==',
  capturedAt: n,
  pair,
});
afterEach(() => vi.unstubAllGlobals());
describe('分岛影集', () => {
  it('keeps upgrade pairs intact when regular photos roll out', () => {
    const frames = [frame(0, 'pair'), frame(1, 'pair')];
    for (let i = 2; i <= 40; i++) frames.push(frame(i));
    expect(appendPhotos(frames.slice(0, 36), frames.slice(36)).map((f) => f.id)).toEqual([
      '0',
      '1',
      ...frames.slice(7).map((f) => f.id),
    ]);
  });
  it('compares the original against the renovated town while preserving the upgrade frame', () => {
    const history = new TribeAlbum({ tribeId: 'a', seed: 80 }, () => {}, true);
    history.add(frame(1, '1'), frame(2, '1'));
    history.add(frame(3));
    history.renovated(frame(4));
    expect(comparison(history.frames).map((f) => f.id)).toEqual(['1', '4']);
    expect(history.frames).toHaveLength(4);
  });
  it('keeps an older selected photo across appends and eviction, including comparison pairs', () => {
    const photos = [frame(1),frame(2,'2'),frame(3,'2'),frame(4)];
    expect(photoIndex(photos,'3')).toBe(2);
    expect(photoIndex(photos.slice(1),'3')).toBe(1);
    expect(photoIndex(photos)).toBe(3);
    expect(photoIndex([], '3')).toBe(0);
  });
  it('isolates album reads, new worlds with reused ids, deletion and legacy photos', async () => {
    const disk = new Map([['tiny_terrarium_timelapse_v1', JSON.stringify([frame(1)])]]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => disk.get(k),
      setItem: (k: string, v: string) => disk.set(k, v),
      removeItem: (k: string) => disk.delete(k),
    });
    const a = { tribeId: 'a', seed: 10 },
      b = { tribeId: 'b', seed: 10 };
    expect(albumKey(a)).not.toBe(albumKey({ ...a, seed: 11 }));
    const open = (id: typeof a) =>
      new Promise<TribeAlbum>(
        (resolve) =>
          new TribeAlbum(id, (album) => {
            if (album.ready) resolve(album);
          }),
      );
    expect((await open(a)).firstVisit).toBe(true);
    (await open(a)).add(frame(2));
    (await open(b)).add(frame(3));
    expect((await open(a)).frames[0].id).toBe('2');
    (await open(b)).clear();
    expect((await open(b)).frames).toHaveLength(0);
    expect((await open(b)).firstVisit).toBe(false);
    expect((await open(a)).frames).toHaveLength(1);
    expect(legacyFrames()[0].id).toBe('1');
  });
});
