import { describe, expect, it } from 'vitest';
import { startWeddingCeremony, startBirthCeremony, startFuneralCeremony, wedding } from '../ceremonies';
import { createNewWorld, createPet, tileAt } from '../mapGen';
import { isWalkable, routeTo } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { playDogs } from '../outings';
import { updatePets } from '../pets';
import { restoreFooting } from '../footing';

function island() {
  const w = createNewWorld('meadow', 'fixed', 217);
  w.weather = 'clear';
  w.beasts = [];
  w.buildings = [];
  for (const t of w.tiles) Object.assign(t, {
    unlocked: t.gx >= 10 && t.gx <= 20 && t.gy >= 10 && t.gy <= 20,
    zone: 'east_farmland', terrain: 'grass', buildingId: null, bridge: false,
    resource: null, roadLevel: 0, garden: false, handPaved: false,
  });
  const [a, b] = w.villagers;
  w.villagers = [a, b];
  for (const [i,v] of w.villagers.entries()) Object.assign(v, {
    gx: 12 + i * 6, gy: 15, tribeId: 'heartland', stage: 'adult', illness: 'none',
    partnerId: undefined, partnerName: null, carrying: null, task: 'idle',
  });
  Object.assign(tileAt(w,15,15)!, { unlocked: false, terrain: 'sky_void' });
  return { w, a, b };
}

describe('扩建区域的合法落脚点', () => {
  it('selects a reachable clearing across zone boundaries for a couple separated by a hole', () => {
    const {w,a,b} = island();
    const origins = [a,b].map(({gx,gy}) => ({gx,gy}));
    const site = startWeddingCeremony(w,a,b)!;
    for (const p of origins) expect(routeTo(w,p,site)).toBeDefined();
    for (const p of [a,b]) expect(isWalkable(tileAt(w,p.gx,p.gy))).toBe(true);
  });
  it('does not marry across disconnected banks or create ceremonies on protected land', () => {
    const {w,a,b} = island();
    for (const t of w.tiles) if (t.gx === 15) t.unlocked = false;
    expect(wedding(w,a,b)).toBeNull();
    expect(a.partnerName).toBeFalsy();
    for (const t of w.tiles) t.handPaved = true;
    expect(startFuneralCeremony(w,a,'age','纪念')).toBeNull();
    expect(startBirthCeremony(w,a,b)).toBeNull();
    expect(w.ceremonies).toHaveLength(0);
  });
  it('repairs stranded families and pets on load, preserving cargo, IDs, bridges and roofs', () => {
    const {w,a,b} = island();
    Object.assign(a,{gx:14.65, gy:15.25, partnerId:b.id,partnerName:b.name,carrying:{type:'wood',amount:3}});
    Object.assign(b,{gx:15.35, gy:15.25, partnerId:a.id,partnerName:a.name});
    const cat = createPet(w,10,12,{species:'cat'});
    Object.assign(cat, {gx:15,gy:15});
    w.pets = [cat];
    const saved = hydrateWorldFromJson(serializeWorld(w))!;
    for (const actor of [...saved.villagers, ...saved.pets]) {
      expect(isWalkable(tileAt(saved,actor.gx,actor.gy))).toBe(true);
      expect(restoreFooting(saved,actor)).toBe(false);
    }
    expect(saved.villagers[0]).toMatchObject({id:a.id,partnerId:b.id,carrying:a.carrying});
    Object.assign(tileAt(w,15,15)!, {unlocked:true,terrain:'water',bridge:true});
    expect(restoreFooting(w,a)).toBe(false);
    Object.assign(tileAt(w,15,15)!, {terrain:'grass',bridge:false,buildingId:'roof'});
    cat.roofId = 'roof';
    expect(restoreFooting(w,cat)).toBe(false);
  });
  it('follows all three steps around a corner in both directions', () => {
    const {w} = island();
    w.villagers = [];
    tileAt(w,11,10)!.buildingId = 'wall';
    w.pets = [[10,10],[12,11]].map(([gx,gy]) => Object.assign(
      createPet(w,gx,gy,{species:'dog'}), {gx,gy,state:'wander' as const,status:'stray' as const},
    ));
    expect(playDogs(w,w.pets[0])).toBe(true);
    for (let i=0;i<41;i++) {
      updatePets(w,.05);
      for (const p of w.pets) expect(isWalkable(tileAt(w,p.gx,p.gy))).toBe(true);
    }
    expect(w.pets[0]).toMatchObject({gx:12,gy:11});
    expect(w.pets[1]).toMatchObject({gx:10,gy:10});
  });
});

describe('陪伴、收获与巡游', () => {
  it('slows the leading companion, without holding back a separated partner', async () => {
    const {planOuting, pairedPace} = await import('../outings');
    const {w,a,b} = island();
    w.timeOfDay = 10;
    b.gx = 12;
    b.gy = 14;
    b.stage = 'elder';
    a.friends = [b.name];
    w.buildings.push({id:'town',kind:'fountain',progress:1,gx:18,gy:14} as typeof w.buildings[number]);
    expect(planOuting(w)).toBe(true);
    expect(pairedPace(a,1.38)).toBeLessThanOrEqual(.95);
    a.path.splice(1);
    expect(pairedPace(a,1.38)).toBeLessThan(.95);
    expect(pairedPace(b,.95)).toBe(.95);
  });
  it('shows the attended plot as ripe and cut without modifying food or other fields', async () => {
    const {tendPlot, cropStage} = await import('../seasons');
    const {w} = island();
    w.season = 'spring';
    const farm = {id:'f',gx:15,gy:14} as typeof w.buildings[number];
    const next = {...farm,id:'g'};
    const previous = cropStage(w,next), food = w.resources.food;
    tendPlot(w,farm,false);
    expect(cropStage(w,farm)).toBe('ripe');
    tendPlot(w,farm,true);
    expect(cropStage(w,farm)).toBe('cut');
    expect(cropStage(w,next)).toBe(previous);
    w.elapsed += 13;
    expect(cropStage(w,farm)).toBe(previous);
    expect(w.resources.food).toBe(food);
  });
  it('does not charge the last quiet second to a new camera move', async () => {
    const {ScenicTour} = await import('../../render/scenicTour');
    const {createCamera} = await import('../../render/isoCamera');
    const w = createNewWorld('meadow','fixed',10);
    const start = createCamera(), slow = createCamera(), normal = createCamera();
    new ScenicTour().advance(w,slow,1,false,1440,900,1/6);
    new ScenicTour().advance(w,normal,1/6,false,1440,900,1/6);
    expect(slow).toEqual(normal);
    expect(Math.abs(slow.panX-start.panX)).toBeLessThan(1);
  });
});
