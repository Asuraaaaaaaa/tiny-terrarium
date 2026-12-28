import { describe, expect, it } from 'vitest';
import { cadence, playbackFps } from '../../engine/cadence';
import manifest from '../../render/artManifest.json';
import { createCamera, gridToScreen } from '../../render/isoCamera';
import { pickSubject } from '../../render/picking';
import { ScenicTour } from '../../render/scenicTour';
import { buildingDesign, roofLift } from '../../render/villageArt';
import { startWeddingCeremony } from '../ceremonies';
import { settleTown } from '../houses';
import { createNewWorld, createPet, tileAt } from '../mapGen';
import { isWalkable } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { sunbathe } from '../pets';
import { bridalFlowers, fishingSide, marketOpen, startEvening } from '../rituals';
import { createShowcase } from '../showcase';
import { pruneRedundantRoads, streetPlan } from '../streets';

describe('wallpaper playback', () => {
  it('holds the shot between moves and resets on exit', () => {
    const w = createShowcase('qinglan').activeWorld;
    const tour = new ScenicTour(), cam = createCamera();
    const cruise = cadence('wallpaper', false, false, true);
    expect(playbackFps(cruise, tour.advance(w, cam, 1, false), false)).toBe(20);
    expect(playbackFps(cruise, tour.advance(w, cam, 3, false), false)).toBe(5);
    const still = { ...cam };
    expect(tour.advance(w, cam, 23, false)).toBe(false);
    expect(cam).toEqual(still);
    expect(tour.advance(w, cam, .5, false)).toBe(true);
    expect(cam).not.toEqual(still);
    tour.reset();
    tour.advance(w, cam, 4, false);
    expect(cam).toEqual(still);
  });

  it('keeps the high resolution profile while reducing idle draw calls', () => {
    const city = cadence('wallpaper', false, false, false, 25);
    expect(city.pixels).toBe(5_400_000);
    expect(playbackFps(city, false, false)).toBe(5);
    expect(playbackFps(city, false, true)).toBe(12);
    expect(playbackFps(cadence('wallpaper', false, false), false, false)).toBe(6);
    expect(playbackFps(cadence('wallpaper', false, true), false, false)).toBe(4);
    expect(playbackFps(cadence('wallpaper', true, true), false, false)).toBe(3);
    expect(playbackFps(cadence('interactive', true, true), false, false)).toBe(60);
  });
});

describe('street and home upgrades', () => {
  it('previews without mutation, then retains a connected route to doorways, bridges and hand paving', () => {
    const w = createNewWorld('meadow', 'cycle', 99);
    const at = (x: number, y: number) => tileAt(w, x, y)!;
    for (const t of w.tiles) {
      t.roadLevel = t.gx >= 13 && t.gx <= 18 && t.gy >= 15 && t.gy <= 19 ? 2 : 0;
      t.bridge = false;
      t.unlocked = true;
      t.buildingId = null;
    }
    at(12,15).buildingId = 'home';
    at(19,19).buildingId = 'market';
    at(13,19).bridge = true;
    at(18,15).handPaved = true;
    const before = JSON.stringify(w.tiles);
    const spare = streetPlan(w);
    expect(spare.size).toBeGreaterThan(0);
    expect(JSON.stringify(w.tiles)).toBe(before);
    expect(pruneRedundantRoads(w)).toBe(spare.size);
    const reached = new Set([at(13,15)]);
    for (const t of reached) {
      expect(t.roadLevel).toBe(2);
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const n = at(t.gx + dx, t.gy + dy);
        if (n.roadLevel) reached.add(n);
      }
    }
    for (const t of [at(18,19), at(13,19), at(18,15)]) expect(reached.has(t)).toBe(true);
    expect(pruneRedundantRoads(w)).toBe(0);
  });

  it('keeps a diagonal trail spanning two doorways', () => {
    const w = createNewWorld('meadow', 'cycle', 99);
    for (const t of w.tiles) {
      t.unlocked = true;
      t.terrain = 'grass';
      t.roadLevel = t.gx === t.gy && t.gx >= 11 && t.gx <= 19 ? 1 : 0;
      t.bridge = false;
      t.buildingId = null;
    }
    tileAt(w,10,10)!.buildingId = 'house';
    tileAt(w,20,20)!.buildingId = 'mill';
    expect(pruneRedundantRoads(w)).toBe(0);
  });

  it('gives old saves stable homes across reloads, upgrades and household changes', () => {
    const w = createShowcase('qinglan').activeWorld;
    const home = w.buildings.find(b => b.kind === 'house')!;
    w.buildings = Array.from({ length: 16 }, (_, i) => ({
      ...home, id: 'legacy'+i, gx: 11 + (i%4)*3, gy: 12 + Math.floor(i/4)*3, level: 4, facade: undefined,
    }));
    const old = serializeWorld(w);
    const town = hydrateWorldFromJson(old)!;
    const faces = town.buildings.map(b => b.facade);
    expect(faces).not.toContain(undefined);
    expect(new Set(faces).size).toBe(8);
    expect(hydrateWorldFromJson(old)!.buildings.map(b => b.facade)).toEqual(faces);
    town.buildings.forEach(b => b.level = 6);
    town.villagers[0].homeId = 'legacy3';
    settleTown(town);
    expect(hydrateWorldFromJson(serializeWorld(town))!.buildings.map(b => b.facade)).toEqual(faces);
  });

  it('resolves eight distinct frames in each tribe', () => {
    for (const name of ['qinglan', 'yingxue', 'lindong', 'chitong', 'xingqiong']) {
      const w = createShowcase(name).activeWorld;
      const house = w.buildings.find(b => b.kind === 'house')!;
      const sprites = Array.from({ length: 8 }, (_, facade) => {
        const [sheet, index, size] = buildingDesign(w, { ...house, level: 6, facade });
        if (sheet === 'lifestyle' || sheet === 'tribe_craft') throw new Error('Missing core sprite');
        expect(manifest[sheet].frames[index].w).toBeGreaterThan(0);
        expect(size).toBeGreaterThan(0);
        return sheet + index;
      });
      expect(new Set(sprites).size).toBe(8);
    }
  });
});

describe('daily life', () => {
  it('selects an accessible bank once a day and a hearth in winter', () => {
    const w = createNewWorld('meadow', 'cycle', 99);
    const v = w.villagers[0];
    v.stage = 'elder';
    w.timeOfDay = 18;
    w.weather = 'clear';
    w.season = 'spring';
    const bank = w.tiles.find(t => isWalkable(t) && !t.bridge && t.elevation <= 1 &&
      t.resource?.type !== 'tree' && fishingSide(w, { ...v, gx: t.gx, gy: t.gy }))!;
    v.gx = bank.gx;
    v.gy = bank.gy;
    expect(startEvening(w,v)).toBe(true);
    expect(v.task).toBe('angling');
    expect(v.path).toHaveLength(0);
    expect(startEvening(w,v)).toBe(false);
    w.dayCount++;
    w.season = 'winter';
    v.task = 'idle';
    const fire = w.buildings.find(b => b.kind === 'campfire')!;
    v.gx = fire.gx + 1;
    v.gy = fire.gy;
    expect(startEvening(w,v)).toBe(true);
    expect(v.task).toBe('warm');
  });

  it('responds to rain and retires the wedding garland on day four', () => {
    const w = createShowcase('qinglan').activeWorld;
    w.weather = 'clear';
    w.timeOfDay = 10;
    expect(marketOpen(w)).toBe(true);
    w.weather = 'rain';
    expect(marketOpen(w)).toBe(false);
    const home = w.buildings.find(b => b.kind === 'house')!;
    const [a,b] = w.villagers;
    a.homeId = home.id;
    startWeddingCeremony(w,a,b);
    expect(bridalFlowers(w,home)).toBe(true);
    w.dayCount += 2;
    expect(bridalFlowers(w,home)).toBe(true);
    w.dayCount++;
    expect(bridalFlowers(w,home)).toBe(false);
  });

  it('picks a napping cat at roof height and brings it down in the rain', () => {
    const w = createShowcase('qinglan').activeWorld;
    w.weather = 'clear';
    w.timeOfDay = 13;
    w.season = 'summer';
    const home = w.buildings.find(b => b.kind === 'house')!;
    const owner = w.villagers[0];
    owner.homeId = home.id;
    const p = createPet(w, home.gx, home.gy, { species: 'cat', ownerId: owner.id, status: 'adopted' });
    w.pets = [p];
    expect(sunbathe(w,p,.1)).toBe(true);
    expect(p.roofId).toBe(home.id);
    expect(p.state).toBe('nap');
    p.stateTimer = 15;
    const lift = roofLift(w,p);
    expect(lift).toBeGreaterThan(0);
    const cam = createCamera();
    const t = tileAt(w,p.gx,p.gy)!;
    const pos = gridToScreen(p.gx,p.gy,t.elevation,cam,900,700,w.gridW,w.gridH);
    expect(pickSubject(w,cam,900,700,pos.x,pos.y-(lift+6)*cam.zoom)?.id).toBe(p.id);
    w.weather = 'rain';
    expect(sunbathe(w,p,.1)).toBe(false);
    expect(roofLift(w,p)).toBe(0);
  });
});
