import { describe, expect, it, vi } from 'vitest';
import { propFor } from '../../render/actorProps';
import { evaluateEraProgress } from '../civilization';
import { finishDuty, startDuty } from '../eraLife';
import {
  advanceTransition, beginTransition, buildingEra, localEra, residentEra, restoreTransition, toolSpeed,
} from '../evolution';
import { createNewWorld, tileAt } from '../mapGen';
import { isWalkable } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { capacity } from '../resources';
import { createShowcase } from '../showcase';
import { stepWorld } from '../simulation';
import { advanceDayAndSeason, runStorytellerBeat } from '../storyteller';
import type { BuildingKind, EraId } from '../types';

function village() {
  const w = createNewWorld('meadow','fixed',23);
  w.timeOfDay = 12;
  w.era = 1;
  w.society.rating = 70;
  w.resources.food = w.resources.wood = w.resources.stone = 100;
  return w;
}

function workplace(kind: BuildingKind, era: EraId) {
  const w = village();
  w.era = era;
  const v = w.villagers[0], b = w.buildings[0];
  Object.assign(b,{ kind, progress:1, wear:8, burning:0 });
  w.buildings = [b];
  const door = w.tiles.find(t => isWalkable(t) && Math.abs(t.gx-b.gx)+Math.abs(t.gy-b.gy) === 1)!;
  Object.assign(v,{ gx:door.gx, gy:door.gy, role:'engineer', stage:'adult', illness:'none',
    path:[], carrying:null, task:'idle' });
  return { w,v,b };
}

describe('分批采用新工艺', () => {
  it('opens the next era at a real milestone and delivers to whole households in order', () => {
    const w = village();
    const site = w.buildings[0];
    w.buildings = [
      {...site, id:'new', kind:'house', level:3, progress:1},
      {...site, id:'old', kind:'house', level:1, progress:1},
      {...site, id:'grain', kind:'farm', progress:1},
    ];
    const [a,b,c,d] = w.villagers;
    a.homeId = b.homeId = 'new';
    c.homeId = 'old';
    d.homeId = null;
    w.villagers = [d,c,b,a];
    const outfits = () => w.villagers.map(v => residentEra(w,v));
    evaluateEraProgress(w);
    expect(w.era).toBe(2);
    expect(toolSpeed(w)).toBe(1.04);
    expect(outfits()).toEqual([1,1,1,1]);
    expect(buildingEra(w,{kind:'farm'})).toBe(1);
    advanceDayAndSeason(w);
    expect(outfits()).toEqual([1,1,2,2]);
    expect(buildingEra(w,{kind:'farm'})).toBe(2);
    expect(buildingEra(w,{kind:'market'})).toBe(1);
    advanceTransition(w);
    expect(outfits()).toEqual([1,2,2,2]);
    expect(buildingEra(w,{kind:'market'})).toBe(2);
    expect(buildingEra(w,{kind:'dock'})).toBe(1);
    advanceTransition(w);
    expect(outfits()).toEqual([2,2,2,2]);
    expect(buildingEra(w,{kind:'dock'})).toBe(2);
    expect(w.transition).toBeUndefined();
  });

  it('waits for the streets phase and never replaces a hand-built timber bridge in rain', () => {
    const w = village();
    const [custom,auto] = w.tiles.filter(t => t.terrain === 'water');
    for (const t of [custom,auto]) {
      t.bridge = true;
      t.bridgeMaterial = 'wood';
      t.handPaved = t === custom;
    }
    w.crisis.mode = 'peaceful';
    w.weather = 'rain';
    w.era = 2;
    beginTransition(w,3);
    const rain = () => {
      // Skip raids and illness, trigger the peaceful reinforcement event.
      const random = vi.spyOn(Math,'random').mockReturnValue(.98)
        .mockReturnValueOnce(.98).mockReturnValueOnce(.98).mockReturnValueOnce(.01);
      try { runStorytellerBeat(w); } finally { random.mockRestore(); }
    };
    rain();
    expect(auto.bridgeMaterial).toBe('wood');
    for (let i=0;i<3;i++) advanceTransition(w);
    rain();
    expect(auto.bridgeMaterial).toBe('stone');
    expect(custom.bridgeMaterial).toBe('wood');
  });

  it('preserves successive milestones without skipping an intermediate generation', () => {
    const w = village();
    beginTransition(w,2);
    advanceTransition(w);
    beginTransition(w,3);
    expect(w.transition?.day).toBe(1);
    expect(localEra(w,0)).toBe(2);
    advanceTransition(w);
    advanceTransition(w);
    expect(localEra(w,0)).toBe(3);
    expect(localEra(w,3)).toBe(2);
    expect(w.transition).toMatchObject({day:0,from:2});
    for (let i=0;i<3;i++) advanceTransition(w);
    expect(localEra(w,3)).toBe(3);
    expect(w.transition).toBeUndefined();
  });

  it('pauses throughout a disaster, then allows at most two more days of shortages', () => {
    const w = village();
    beginTransition(w,2);
    w.resources.wood = 0;
    w.crisis.active = createShowcase('chitong','quake').activeWorld.crisis.active;
    expect(w.crisis.active).toBeTruthy();
    for (let i=0;i<4;i++) advanceTransition(w);
    expect(w.transition).toMatchObject({day:0,delayed:0});
    w.crisis.active = null;
    for (let i=0;i<3;i++) advanceTransition(w);
    expect(w.transition).toMatchObject({day:1,delayed:2});
  });

  it('round trips the queue, tolerates malformed data and leaves settled older saves alone', () => {
    const w = village();
    w.era = 6;
    const legacy = hydrateWorldFromJson(serializeWorld(w))!;
    expect(residentEra(legacy,legacy.villagers[0])).toBe(6);
    expect(legacy.transition).toBeUndefined();
    beginTransition(w,7);
    advanceTransition(w);
    const restored = hydrateWorldFromJson(serializeWorld(w))!;
    expect(restored.transition).toEqual(w.transition);
    expect(restoreTransition({...w.transition!,day:3},7)).toBeUndefined();
    expect(restoreTransition({...w.transition!,from:7},7)).toBeUndefined();
    expect(restoreTransition({...w.transition!,households:Array(129).fill('home')},7)).toBeUndefined();
    expect(toolSpeed(restored)).toBe(1.22);
    advanceTransition(restored);
    expect(restored.transition?.day).toBe(2);
  });
});

describe('工具、田畜与居民生活', () => {
  it('uses actual work and material instead of the job title, and speeds up the simulation timer', () => {
    const {w,v} = workplace('farm',7);
    v.task = 'gather';
    v.gatherTool = 'pick';
    v.taskTimer = 5;
    expect(propFor(v,'none',false)).toBe('pick');
    stepWorld(w,.05,1);
    expect(v.taskTimer).toBeCloseTo(5-.05*1.22);
  });

  it('requires the right era and a usable facility, and rewards completed maintenance once', () => {
    const {w,v,b} = workplace('steam_works',5);
    beginTransition(w,6);
    expect(startDuty(w,v)).toBe(false);
    advanceDayAndSeason(w);
    advanceDayAndSeason(w);
    b.progress = .8;
    expect(startDuty(w,v)).toBe(false);
    w.dayCount++;
    b.progress = 1;
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('service');
    expect(propFor(v,'none',false)).toBe('wrench');
    const xp = v.skillXp;
    finishDuty(w,v);
    expect(v.skillXp).toBe(xp+1);
    expect(b.wear).toBe(6);
    expect(startDuty(w,v)).toBe(false);
  });

  it('respects the time of day and sends children to school only from the academic era', () => {
    const {w,v,b} = workplace('library',7);
    v.role = 'scholar';
    w.timeOfDay = 21;
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('stars');
    finishDuty(w,v);
    w.dayCount++;
    v.stage = 'child';
    b.kind = 'school';
    expect(startDuty(w,v)).toBe(false);
    w.timeOfDay = 9;
    w.era = 4;
    expect(startDuty(w,v)).toBe(false);
    w.era = 5;
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('study');
  });

  it('rejects an inaccessible entrance, cancels during illness and clears transient tasks on load', () => {
    const {w,v,b} = workplace('balloon_port',7);
    const doors = w.tiles.filter(t => Math.abs(t.gx-b.gx)+Math.abs(t.gy-b.gy) === 1);
    const unlocked = doors.map(t => t.unlocked);
    for (const t of doors) t.unlocked = false;
    expect(startDuty(w,v)).toBe(false);
    doors.forEach((t,i) => { t.unlocked = unlocked[i]; });
    w.dayCount++;
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('crystal');
    const saved = hydrateWorldFromJson(serializeWorld(w))!.villagers[0];
    expect(saved.task).toBe('idle');
    expect(saved.targetBuildingId).toBeNull();
    expect(saved.duty).toBeUndefined();
    const xp = v.skillXp;
    v.illness = 'cold';
    v.illnessTimer = 30;
    stepWorld(w,.05,1);
    expect(v.duty).toBeUndefined();
    expect(v.skillXp).toBe(xp);
    expect(b.wear).toBe(8);
  });

  it('keeps livestock separate from pets, introduces it by stage and respects food capacity', () => {
    const {w,v,b} = workplace('farm',1);
    const pets = w.pets.length;
    w.buildings.push({...b,kind:'market',id:'other'});
    const livestock = () => w.wildlife.filter(a => a.kind === 'ox' || a.kind === 'horse');
    stepWorld(w,.05,1);
    expect(livestock()).toHaveLength(0);
    w.era = 2;
    w.elapsed += 3;
    stepWorld(w,.05,1);
    expect(livestock().map(a => a.kind)).toEqual(['ox']);
    expect(tileAt(w,livestock()[0].gx,livestock()[0].gy)?.unlocked).toBe(true);
    w.era = 3;
    w.elapsed += 3;
    stepWorld(w,.05,1);
    expect(livestock().map(a => a.kind)).toEqual(['ox','horse']);
    expect(w.pets.length).toBe(pets);
    Object.assign(v,{role:'farmer',task:'idle',path:[],carrying:null,lastDutyDay:undefined});
    w.season = 'spring';
    w.resources.food = capacity.food-1;
    expect(startDuty(w,v)).toBe(true);
    expect(v.duty).toBe('pasture');
    finishDuty(w,v);
    expect(w.resources.food).toBe(capacity.food);
  });
});
