import { describe, expect, it } from 'vitest';
import { entrance, finishDuty, returnForDusk, startDuty } from '../eraLife';
import { createNewWorld, createPet, tileAt } from '../mapGen';
import { isWalkable, routeTo } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { updatePets } from '../pets';
import { stepWorld } from '../simulation';
import type { BuildingKind } from '../types';

function village() {
  const w = createNewWorld('meadow','fixed',21);
  w.timeOfDay = 12;
  w.era = 7;
  w.weather = 'clear';
  const v = w.villagers[0], base = w.buildings[0];
  Object.assign(v,{gx:12,gy:15,role:'engineer',stage:'adult',trait:'勇敢',illness:'none',task:'idle',
    carrying:null,path:[],taskTimer:0});
  w.villagers = [v];
  w.buildings = [];
  w.pets = [];
  for (const t of w.tiles) Object.assign(t,{unlocked:t.gx>=10 && t.gx<=19 && t.gy>=12 && t.gy<=18,
    terrain:'grass',buildingId:null,bridge:false,resource:null,roadLevel:0});
  const add = (kind: BuildingKind,gx=15,gy=15) => {
    const site = {...base,kind,gx,gy,id:'site'+w.buildings.length,progress:1,burning:0,wear:0};
    w.buildings.push(site);
    tileAt(w,gx,gy)!.buildingId = site.id;
    return site;
  };
  return {w,v,add};
}

describe('居民作息与通行', () => {
  it('backs off without spending a turn, then takes a job on the same day', () => {
    const {w,v,add} = village();
    const site = add('steam_works');
    site.progress = .95;
    expect(startDuty(w,v)).toBe(false);
    expect(v.lastDutyDay).toBeUndefined();
    site.progress = 1;
    expect(startDuty(w,v)).toBe(false);
    w.elapsed += 6;
    expect(startDuty(w,v)).toBe(true);
    expect(v.lastDutyDay).toBe(w.dayCount);
    finishDuty(w,v,true);
    expect(startDuty(w,v)).toBe(false);
    expect(v.lastDuty).toBeUndefined();
  });

  it('rotates completed work and preserves preferences across a reload', () => {
    const {w,v,add} = village();
    add('steam_works',13,15);
    v.trait = '勤劳';
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('service');
    finishDuty(w,v);
    const restored = hydrateWorldFromJson(serializeWorld(w))!;
    const person = restored.villagers[0];
    expect(person.lastDuty).toBe('service');
    restored.dayCount++;
    expect(startDuty(restored,person)).toBe(true);
    expect(person.duty).toBe('crystal');
  });

  it('selects evening work by profession while keeping the fixed sky', () => {
    const {w,v,add} = village();
    w.timeOfDay = 18.1;
    add('lantern');
    add('steam_works');
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('service');
    expect(w.timeOfDay).toBe(18.1);
  });

  it('prefers free doors and does not count an unreachable return trip', () => {
    const {w,v,add} = village();
    const home = add('house');
    tileAt(w,16,15)!.roadLevel = 2;
    w.villagers.push({...v,id:'other',path:[{gx:16,gy:15}]});
    expect(entrance(w,v,home)?.at(-1)).not.toEqual({gx:16,gy:15});
    w.timeOfDay = 19;
    v.homeId = home.id;
    for (const t of w.tiles) {
      if (t.gx >= 14) t.frontier = 'east_grove';
      if (t.gx === 13) t.terrain = 'water';
    }
    expect(returnForDusk(w,v)).toBe(false);
    expect(v.lastReturnDay).toBeUndefined();
    tileAt(w,13,15)!.bridge = true;
    w.terrainVersion++;
    expect(returnForDusk(w,v)).toBe(true);
    expect(v.path.some(t=>t.gx === 13 && t.gy === 15)).toBe(true);
  });

  it('reroutes a walk after construction instead of crossing the new building', () => {
    const {w,v,add} = village();
    const goal = {gx:17,gy:15};
    v.path = routeTo(w,v,goal)!;
    const next = v.path[0];
    add('house',next.gx,next.gy);
    stepWorld(w,.05,1);
    expect(v.path).not.toContainEqual(next);
    expect(v.path.at(-1)).toEqual(goal);
  });

  it('keeps cargo when a bridge closes and deposits once after it reopens', () => {
    const {w,v,add} = village();
    const depot = add('storehouse',16,15);
    const crossing = tileAt(w,13,15)!;
    for (const t of w.tiles) if (t.gx === 13) t.terrain = 'water';
    v.task = 'deliver';
    v.targetBuildingId = depot.id;
    v.path = [{gx:13,gy:15},{gx:14,gy:15},{gx:15,gy:15}];
    v.carrying = {type:'wood',amount:3};
    w.society.rating = 65;
    w.plannerTimer = 60; // Isolate delivery from automatic construction costs.
    const stock = w.resources.wood;
    for (let i=0;i<50;i++) stepWorld(w,.08,1);
    expect(w.resources.wood).toBe(stock);
    expect(v.carrying?.amount).toBe(3);
    crossing.bridge = true;
    for (let i=0;i<140 && v.carrying;i++) stepWorld(w,.08,1);
    expect(v.carrying).toBeNull();
    expect(w.resources.wood).toBe(stock+3);
  });

  it('lets a following dog round a wall without entering a house or the river', () => {
    const {w,v,add} = village();
    v.gx = 18;
    const dog = createPet(w,12,15,{species:'dog',status:'adopted',ownerId:v.id});
    Object.assign(dog,{gx:12,gy:15,state:'follow'});
    w.pets = [dog];
    for (const t of w.tiles) if (t.gy === 18) t.terrain = 'water';
    for (let y=13;y<18;y++) add('house',14,y);
    let closest = Infinity;
    for (let i=0;i<240;i++) {
      w.elapsed += .05;
      updatePets(w,.05);
      expect(isWalkable(tileAt(w,dog.gx,dog.gy))).toBe(true);
      closest = Math.min(closest, Math.hypot(dog.gx-v.gx,dog.gy-v.gy));
    }
    // Once back in range a dog may wander off again.
    expect(closest).toBeLessThanOrEqual(2.4);
  });
});
