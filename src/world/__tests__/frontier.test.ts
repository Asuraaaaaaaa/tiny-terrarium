import { describe, expect, it } from 'vitest';
import { computeFitCameraForUnlocked, gridToIsoLocal } from '../../render/isoCamera';
import { buildRiverBridge, placeProject, planNextCivilizationStep, unlockIslandZone } from '../civilization';
import { invite } from '../companions';
import { extendTerritory, extensions, frontierStatus } from '../frontier';
import { homes, populationRoom } from '../households';
import { finishConstruction } from '../houses';
import { findPath } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { spawnStrayPet } from '../pets';
import { createShowcase } from '../showcase';

function village() {
  const w = createShowcase('xingqiong').activeWorld;
  buildRiverBridge(w, 'south');
  unlockIslandZone(w, 'north_highland');
  w.society.rating = 80;
  w.resources = { food:260, stone:260, wood:260, herbs:120, crystal:80 };
  for (const b of homes(w)) b.level = b.targetLevel = 6;
  const t = w.tiles.find(t => t.terrain === 'grass' && t.unlocked && !t.buildingId)!;
  for (let i = w.villagers.length; i < 24; i++) invite(w,t,'farmer');
  return w;
}

describe('领土开拓', () => {
  it('waits for peace, food, materials and prosperity without spending or moving anyone', () => {
    const w = village(), tiles = w.tiles, people = w.villagers;
    w.resources.food = 94;
    expect(extendTerritory(w)).toBe(false);
    w.resources.food = 95;
    w.resources.wood = 62;
    expect(extendTerritory(w)).toBe(false);
    w.resources.wood++;
    w.society.rating = 54;
    expect(extendTerritory(w)).toBe(false);
    w.society.rating++;
    w.crisis.active = createShowcase('chitong','quake').activeWorld.crisis.active;
    expect(frontierStatus(w).reason).toContain('灾');
    expect(extendTerritory(w)).toBe(false);
    expect(w.tiles).toBe(tiles);
    expect(w.villagers).toBe(people);
    expect(w.resources.wood).toBe(63);
  });

  it('retains old addresses and the camera anchor, connects each district and reloads it', () => {
    let w = village();
    w.customWallpaperCamera = { panX:18, panY:21, zoom:1.4 };
    const anchor = w.villagers[0];
    const y = () => gridToIsoLocal(anchor.gx,anchor.gy,1,w.gridW,w.gridH).iy + w.customWallpaperCamera!.panY;
    const initial = y();
    for (const site of extensions) {
      const old = w.tiles.filter(t => t.terrain !== 'sky_void');
      const cost = w.resources.wood;
      expect(extendTerritory(w), site.name+frontierStatus(w).reason).toBe(true);
      expect(w.resources.wood).toBe(cost-site.wood);
      expect(w.gridW).toBe(site.size);
      expect(w.tiles).toHaveLength(site.size ** 2);
      expect(old.every(t => w.tiles[t.gy*w.gridW+t.gx] === t)).toBe(true);
      expect(y()).toBeCloseTo(initial);
      const fire = w.buildings.find(b => b.kind === 'campfire')!;
      expect(findPath(w, fire.gx,fire.gy,site.x,site.y).at(-1)).toEqual({gx:site.x,gy:site.y});
      const t = w.tiles[site.y*w.gridW+site.x];
      const lot = w.tiles.find(a => a.unlocked && a.gx >= 42 && !a.buildingId && !a.roadLevel && a.terrain === 'grass')!;
      const home = placeProject(w, 'house', lot.gx, lot.gy);
      home.targetLevel = 6;
      finishConstruction(w,home);
      for (let i = w.villagers.length; i < Math.min(50,site.people+14); i++) invite(w,t,'builder');
      w = hydrateWorldFromJson(serializeWorld(w))!;
    }
    const fit = computeFitCameraForUnlocked(1280,800,w);
    for (const t of w.tiles.filter(t => t.unlocked)) {
      const {ix,iy} = gridToIsoLocal(t.gx,t.gy,t.elevation,w.gridW,w.gridH);
      if (Math.abs(ix+fit.panX)*fit.zoom>640 || Math.abs(iy+fit.panY)*fit.zoom>380) throw Error('offscreen tile');
    }
    expect(extendTerritory(w)).toBe(false);
  });

  it('grows through three planning stages and stops at 72 residents and 24 pets', () => {
    const w = village();
    for (let day = 0; day < 70; day++) {
      w.dayCount++;
      w.resources.wood = w.resources.food = w.resources.stone = 260;
      planNextCivilizationStep(w);
      for (const b of w.buildings) if (b.progress < 1) finishConstruction(w,b);
      spawnStrayPet(w);
    }
    expect(w.gridW).toBe(72);
    for (const site of extensions) {
      const built = w.buildings.filter(b => w.tiles[b.gy*w.gridW+b.gx].frontier === site.id);
      expect(built.some(b => b.kind === 'house')).toBe(true);
    }
    expect(w.villagers).toHaveLength(72);
    expect(w.pets).toHaveLength(24);
    expect(w.buildings.filter(b => b.gx>=42 || b.gy>=42).length).toBeGreaterThan(10);
    expect(populationRoom(w)).toMatchObject({ automatic:72, petLimit:24 });
    w.resources.food = 0;
    planNextCivilizationStep(w);
    expect(w.villagers).toHaveLength(72);
    expect(w.pets).toHaveLength(24);
  });
});
