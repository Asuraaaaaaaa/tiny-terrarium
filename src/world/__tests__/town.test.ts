import { describe, expect, it, vi } from 'vitest';
import manifest from '../../render/artManifest.json';
import { buildingDesign } from '../../render/villageArt';
import { buildRiverBridge, buildingDisplayName, placeProject, planNextCivilizationStep, unlockIslandZone } from '../civilization';
import { extendTerritory, reachableTiles } from '../frontier';
import { finishConstruction } from '../houses';
import { createVillager, tileAt } from '../mapGen';
import { findPath } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { createShowcase } from '../showcase';
import { findHobbyDestination, startCommunityEvent } from '../eventsAndHobbies';
import { stepWorld } from '../simulation';
import { isTownKind, planTownStreet, startTownVisit, townPlans, type TownKind } from '../town';
import { develop, plans } from '../townEditor';

function expanded() {
  const w = createShowcase('xingqiong').activeWorld;
  buildRiverBridge(w, 'south');
  unlockIslandZone(w, 'north_highland');
  w.resources.food = w.resources.wood = w.resources.stone = 260;
  w.society.rating = 90;
  const names = new Set(w.villagers.map(v => v.name));
  while (w.villagers.length < 24) {
    const resident = createVillager(w,17,20,'builder',names);
    names.add(resident.name);
    w.villagers.push(resident);
  }
  expect(extendTerritory(w)).toBe(true);
  return w;
}

describe('街区建筑', () => {
  it('maps each workshop plan to a distinct, selectable frame and local name', () => {
    const w = expanded();
    const frames = new Set();
    for (const kind of Object.keys(townPlans) as TownKind[]) {
      const b = { ...w.buildings[0], kind };
      const [sheet, index] = buildingDesign(w,b);
      expect(sheet).toBe('town');
      expect(manifest.town.frames[index].m).toBeTruthy();
      expect(buildingDisplayName(b)).toBeTruthy();
      expect(plans[kind]).toEqual(townPlans[kind]);
      frames.add(index);
    }
    expect(frames.size).toBe(16);
  });

  it('keeps food, building reserves and the cost of the next expansion, and waits out disasters', () => {
    const w = expanded();
    expect(planTownStreet(w)?.kind).toBe('joinery');
    w.resources.wood = 25 + 52 + 9;
    expect(planTownStreet(w)).toBeUndefined();
    w.resources.wood = 200;
    w.resources.stone = 20 + 40 + 3;
    expect(planTownStreet(w)).toBeUndefined();
    w.resources.stone = 200;
    w.resources.food = 79;
    expect(planTownStreet(w)).toBeUndefined();
    w.resources.food = 80;
    w.society.rating = 54;
    expect(planTownStreet(w)).toBeUndefined();
    w.society.rating = 55;
    w.crisis.active = createShowcase('chitong','quake').activeWorld.crisis.active;
    expect(planTownStreet(w)).toBeUndefined();
  });

  it('honors a player-planted garden, counts manual construction and resumes from a save', () => {
    const w = expanded();
    const garden = planTownStreet(w)!.lot;
    garden.protectedPark = true;
    garden.garden = 'cherry';
    const chosen = planTownStreet(w)!;
    expect(chosen.lot).not.toBe(garden);
    expect(chosen.lane).not.toContain(garden);
    const {wood,stone} = w.resources;
    const built = develop(w, chosen.lot, 'joinery');
    expect(built.building?.kind).toBe('joinery');
    expect(w.resources).toMatchObject({ wood:wood-12, stone:stone-4 });
    const restored = hydrateWorldFromJson(serializeWorld(w))!;
    expect(planTownStreet(restored)?.kind).toBe('bakery');
    expect(tileAt(restored,garden.gx,garden.gy)?.garden).toBe('cherry');
  });

  it('rejects a disconnected manual plot even when A* returns a partial route', () => {
    const w = expanded();
    const { lot } = planTownStreet(w)!;
    for (const t of w.tiles) {
      if (Math.abs(t.gx-lot.gx)+Math.abs(t.gy-lot.gy) === 1) t.unlocked = false;
    }
    const v = w.villagers[0];
    expect(findPath(w,v.gx,v.gy,lot.gx,lot.gy).length).toBeGreaterThan(0);
    const stock = { ...w.resources };
    expect(develop(w,lot,'school').error).toContain('无法抵达');
    expect(w.resources).toEqual(stock);
    expect(lot.buildingId).toBeNull();
  });

  it('keeps the only way out open when building by hand', () => {
    const w = expanded();
    const { lot } = planTownStreet(w)!;
    const visitor = w.villagers[0];
    Object.assign(visitor, { gx:lot.gx-1, gy:lot.gy });
    for (const t of w.tiles) {
      if (Math.abs(t.gx-visitor.gx)+Math.abs(t.gy-visitor.gy) === 1 && t !== lot) t.unlocked = false;
    }
    const stock = { ...w.resources };
    expect(develop(w,lot,'inn').error).toContain('唯一通道');
    expect(w.resources).toEqual(stock);
  });

  it('fills all three quarters, retains routes and stops requesting duplicate shops', () => {
    let seed = 674538;
    const rng = vi.spyOn(Math, 'random').mockImplementation(() => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    try {
      const w = expanded();
      const hub = w.buildings.find(b => b.kind === 'campfire')!;
      const oldRoads = w.tiles.filter(t => t.handPaved);
      for (let day = 0; day < 185; day++) {
        w.dayCount++;
        w.resources.food = w.resources.wood = w.resources.stone = 260;
        planNextCivilizationStep(w);
        for (const b of w.buildings) if (b.progress < 1) finishConstruction(w,b);
      }
      const shops = w.buildings.filter(b => isTownKind(b.kind));
      expect(w.villagers.length).toBe(72);
      expect(new Set(shops.map(b => b.kind)).size).toBe(16);
      expect(shops).toHaveLength(52);
      expect(planTownStreet(w)).toBeUndefined();
      expect(oldRoads.every(t => t.handPaved && !t.buildingId)).toBe(true);
      const reachable = reachableTiles(w.tiles,w.gridW,hub);
      for (const b of shops) {
        const local = tileAt(w,b.gx,b.gy)!;
        expect(local.buildingId).toBe(b.id);
        expect(local.garden).toBeUndefined();
        const doors = [[0,1],[1,0],[-1,0],[0,-1]].map(([x,y]) => tileAt(w,b.gx+x,b.gy+y));
        expect(doors.some(t => t && t.roadLevel && reachable.has(t)),b.kind).toBe(true);
      }
      const district = (kind: TownKind) => {
        const b = shops.find(b => b.kind === kind)!;
        return tileAt(w,b.gx,b.gy)?.frontier;
      };
      expect(district('joinery')).toBe('east_grove');
      expect(district('granary')).toBe('south_fields');
      expect(district('town_hall')).toBe('cape_town');
    } finally { rng.mockRestore(); }
  });

  it('lets adults cross town for a show and leaves an occupied theatre door free', () => {
    const w = expanded();
    const {lot, lane} = planTownStreet(w)!;
    for (const t of lane) t.roadLevel = 2;
    const theatre = placeProject(w,'theatre',lot.gx,lot.gy);
    finishConstruction(w,theatre);
    const [visitor, other] = w.villagers;
    for (const v of [visitor, other]) {
      Object.assign(v,{ gx:17, gy:20, homeId:null, stage:'adult', illness:'none', carrying:null });
    }
    expect(Math.hypot(visitor.gx-lot.gx, visitor.gy-lot.gy)).toBeGreaterThan(13);
    w.timeOfDay = 19;
    const rng = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      expect(startTownVisit(w,visitor)).toBe(true);
      const door = visitor.path.at(-1)!;
      expect(Math.abs(door.gx-lot.gx)+Math.abs(door.gy-lot.gy)).toBe(1);
      other.path = [];
      startTownVisit(w,other);
      expect(other.path.at(-1)).not.toEqual(door);
    } finally { rng.mockRestore(); }
  });

  it('only sends visitors to finished venues with a reachable door, during opening hours', () => {
    const w = expanded();
    const {lot, lane} = planTownStreet(w)!;
    for (const t of lane) t.roadLevel = 2;
    const theatre = placeProject(w,'theatre',lot.gx,lot.gy);
    const v = w.villagers[0];
    const start = w.tiles.find(t => t.frontier === 'east_grove' && t.roadLevel &&
      Math.hypot(t.gx-lot.gx,t.gy-lot.gy) > 2 && Math.hypot(t.gx-lot.gx,t.gy-lot.gy) < 12)!;
    Object.assign(v,{ gx:start.gx, gy:start.gy, homeId:null, hobby:'music', stage:'adult', illness:'none' });
    w.timeOfDay = 19;
    expect(startTownVisit(w,v)).toBe(false);
    finishConstruction(w,theatre);
    w.timeOfDay = 13;
    expect(startTownVisit(w,v)).toBe(false);
    w.timeOfDay = 19;
    expect(startTownVisit(w,v)).toBe(true);
    expect(v.task).toBe('hobby');
    const door = v.path.at(-1)!;
    expect(Math.abs(door.gx-lot.gx)+Math.abs(door.gy-lot.gy)).toBe(1);
    expect(tileAt(w,door.gx,door.gy)?.roadLevel).toBeGreaterThan(0);
    v.path = [];
    for (const t of w.tiles) if (Math.abs(t.gx-start.gx)+Math.abs(t.gy-start.gy) === 1) t.unlocked = false;
    expect(startTownVisit(w,v)).toBe(false);
    expect(v.path).toHaveLength(0);
  });

  it('draws core residents to outer-district venues, hosts festivals in frontiers, and returns distant residents home', () => {
    const w = expanded();
    const { lot, lane } = planTownStreet(w)!;
    for (const t of lane) t.roadLevel = 2;
    const teahouse = placeProject(w, 'teahouse', lot.gx, lot.gy);
    finishConstruction(w, teahouse);
    const frontierHomeLot = w.tiles.find(
      t => t.frontier === 'east_grove' && t.unlocked && t.terrain === 'grass' && !t.buildingId && !t.roadLevel &&
        Math.hypot(t.gx - lot.gx, t.gy - lot.gy) >= 2 && Math.hypot(t.gx - lot.gx, t.gy - lot.gy) <= 6,
    )!;
    const frontierHome = placeProject(w, 'house', frontierHomeLot.gx, frontierHomeLot.gy);
    finishConstruction(w, frontierHome);

    // 1. Core resident can cross town to an outer-district teahouse during dusk (18:06)
    const coreResident = w.villagers[0];
    Object.assign(coreResident, { gx: 17, gy: 20, homeId: null, stage: 'adult', illness: 'none', carrying: null, path: [] });
    w.timeOfDay = 18.1;
    const rngZero = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      expect(startTownVisit(w, coreResident)).toBe(true);
      const door = coreResident.path.at(-1)!;
      expect(tileAt(w, door.gx, door.gy)?.frontier).toBe('east_grove');

      // 2. Community festival can rotate into the newly opened outer district
      w.activeEvent = null;
      const evt = startCommunityEvent(w, 'outdoor_cinema');
      expect(evt).not.toBeNull();
      expect(evt!.neighborhood).toBe('east_grove');
      w.activeEvent = null;

      // 3. Baking/music hobby for an outer-district resident picks local venue instead of old core
      const outerResident = w.villagers[1];
      Object.assign(outerResident, {
        gx: 17, gy: 20, homeId: frontierHome.id, role: 'scholar', hobby: 'baking', stage: 'adult',
        illness: 'none', carrying: null, task: 'idle', taskTimer: 0, path: [],
      });
      const hDest = findHobbyDestination(w, outerResident);
      expect(hDest).not.toBeNull();
      expect(tileAt(w, hDest!.gx, hDest!.gy)?.frontier).toBe('east_grove');

      // 4. Stranded outer-district resident in the core walks back to their home district at dusk
      w.pets = [];
      w.wildlife = [];
      w.crisis.active = null;
      stepWorld(w, 0.2, 1);
      const dest = outerResident.path.at(-1);
      expect(dest).toBeTruthy();
      expect(tileAt(w, dest!.gx, dest!.gy)?.frontier).toBe('east_grove');
    } finally {
      rngZero.mockRestore();
    }
  });
});
