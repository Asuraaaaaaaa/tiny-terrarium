import { afterEach, describe, expect, it, vi } from 'vitest';
import { maybeInviteSettler } from '../civilization';
import { invite } from '../companions';
import { setWorldMode, startIncident } from '../crisis';
import { homes, houseFamilies, migrateKin, populationRoom } from '../households';
import { createPet } from '../mapGen';
import { simulateOfflineProgress } from '../offlineSim';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { agePets, petStage, welcomeYoung } from '../petLife';
import { spawnStrayPet } from '../pets';
import { createShowcase } from '../showcase';
import { advanceDayAndSeason, processLifeCycleDay } from '../storyteller';
import type { WorldState } from '../types';

afterEach(() => vi.restoreAllMocks());
const reload = (w: WorldState) => hydrateWorldFromJson(serializeWorld(w))!;
const green = (w: WorldState) => w.tiles.find(t => t.unlocked && t.terrain === 'grass' && !t.buildingId)!;
function mature() {
  const w = createShowcase('qinglan').activeWorld;
  w.era = 7;
  w.unlockedZones = ['heartland', 'east_farmland', 'north_highland', 'south_harbor', 'sky_isle'];
  w.resources.food = 260;
  for (const h of homes(w)) h.level = h.targetLevel = 6;
  const t = green(w);
  for (let i = w.villagers.length; i < 26; i++) invite(w, t, 'farmer');
  return w;
}

describe('后期定居与传承', () => {
  it('limits immigration by food, land, completed homes and recent arrivals, without evicting residents', () => {
    const w = mature();
    expect(populationRoom(w)).toMatchObject({ limit: 28, petLimit: 13 });
    w.resources.food = 110;
    expect(maybeInviteSettler(w)).toBe(false);
    w.resources.food = 260;
    w.era = 5;
    expect(maybeInviteSettler(w)).toBe(false);
    w.era = 6;
    expect(maybeInviteSettler(w)).toBe(true);
    expect(w.villagers.at(-1)?.generation).toBe(1);
    const town = reload(w);
    expect(town.villagers.at(-1)?.settledDay).toBe(w.dayCount);
    expect(maybeInviteSettler(town)).toBe(false);
    town.dayCount += 3;
    expect(maybeInviteSettler(town)).toBe(true);
    town.unlockedZones = ['heartland'];
    expect(populationRoom(town).limit).toBe(26);
    invite(town, green(town), 'builder');
    expect(reload(town).villagers).toHaveLength(28);
  });

  it('rebuilds legacy generations from family links when available', () => {
    const w = mature();
    const [child, parent, grandparent] = w.villagers;
    child.parentIds = [parent.id];
    child.parents = [parent.name];
    parent.parentIds = [grandparent.id];
    parent.parents = [grandparent.name];
    for (const v of w.villagers) delete v.generation;
    expect(reload(w).villagers.slice(0, 3).map(v => v.generation)).toEqual([3, 2, 1]);
  });

  it('pauses growth during a disaster and protects current residents', () => {
    const w = mature();
    w.crisis.wait = 0;
    startIncident(w, 'flood');
    expect(w.crisis.active).toBeTruthy();
    expect(maybeInviteSettler(w)).toBe(false);
    expect(populationRoom(w)).toMatchObject({ limit: 26, petLimit: 12 });
    expect(w.villagers).toHaveLength(26);
  });

  it('reserves the last place for a passenger and allows births after increasing the cap', () => {
    const w = mature();
    const [a,b] = w.villagers;
    a.partnerName = b.name;
    b.partnerName = a.name;
    migrateKin(w);
    houseFamilies(w);
    vi.spyOn(Math, 'random').mockReturnValue(.03);
    w.populationCap = 27;
    w.incomingResidents = 1;
    processLifeCycleDay(w,false);
    expect(w.villagers).toHaveLength(26);
    expect(invite(w,green(w),'builder')).toContain('暂无');
    expect(maybeInviteSettler(w)).toBe(false);
    w.populationCap = 28;
    processLifeCycleDay(w,false);
    expect(w.villagers).toHaveLength(27);
    expect(w.villagers.at(-1)?.stage).toBe('child');
  });

  it('passes on a trait and a family generation and develops a gifted child’s craft', () => {
    const w = mature();
    const [a, b] = w.villagers;
    a.partnerName = b.name;
    b.partnerName = a.name;
    b.generation = 2;
    migrateKin(w);
    houseFamilies(w);
    vi.spyOn(Math, 'random').mockReturnValue(.03);
    processLifeCycleDay(w, false);
    const child = w.villagers.at(-1)!;
    expect(child).toMatchObject({ stage: 'child', generation: 3, trait: a.trait, talent: 'builder' });
    child.ageDays = 3;
    const town = reload(w);
    processLifeCycleDay(town);
    const grown = town.villagers.find(v => v.id === child.id)!;
    expect(grown).toMatchObject({ stage: 'adult', role: 'builder', generation: 3, mentorId: a.id });
    expect(grown.skillXp).toBeGreaterThanOrEqual(45);
  });
});

describe('猫狗的一生', () => {
  it('gives old saves stable ages and keeps every existing pet through maximum offline catch-up', () => {
    const w = mature();
    w.lifePace = 'steady';
    for (let i = w.pets.length; i < 12; i++) expect(spawnStrayPet(w)).toBeTruthy();
    const data = JSON.parse(serializeWorld(w));
    delete data.petMemories;
    for (const p of data.pets) { delete p.age; delete p.lifespan; }
    const read = () => hydrateWorldFromJson(JSON.stringify(data))!;
    const town = read();
    expect(town.pets).toEqual(read().pets);
    expect(town.petMemories).toEqual([]);
    simulateOfflineProgress(town, town.lastSavedAt + 72 * 3600000);
    expect(town.pets.slice(0, 12).map(p => p.id)).toEqual(w.pets.map(p => p.id));
    expect(town.pets[0].age).toBe(10);
    expect(town.pets[0].ownerId).toBe(w.pets[0].ownerId);
  });

  it('reserves the extra slot for a litter, tracks the parent and ages only on birthdays', () => {
    const w = mature();
    w.lifePace = 'steady';
    const [a, b] = w.villagers;
    const parent = w.pets.find(p => p.ownerId === a.id)!;
    const mate = createPet(w, a.gx, a.gy, { status: 'adopted', species: parent.species, ownerId: b.id, ownerName: b.name });
    b.petIds.push(mate.id);
    w.pets.push(mate);
    for (let i = w.pets.length; i < 12; i++) expect(spawnStrayPet(w)).toBeTruthy();
    expect(spawnStrayPet(w)).toBeNull();
    vi.spyOn(Math, 'random').mockReturnValue(.01);
    advanceDayAndSeason(w);
    welcomeYoung(w);
    expect(w.pets).toHaveLength(13);
    const town = reload(w);
    const young = town.pets.at(-1)!;
    expect(young).toMatchObject({ age: 0, ownerId: a.id, coat: parent.coat, parentName: parent.name });
    expect(town.villagers[0].petIds).toContain(young.id);
    advanceDayAndSeason(town);
    expect(young.age).toBe(0);
    expect(petStage(young)).toBe('幼崽');
    agePets(town);
    agePets(town);
    expect(petStage(young)).toBe('成年');
  });

  it('keeps old pets in peaceful mode and does not resurrect an empty pet list on reload', () => {
    const w = mature();
    const p = w.pets.find(p => p.ownerId)!;
    const owner = w.villagers.find(v => v.id === p.ownerId)!;
    w.pets = [p];
    w.selectedPetId = p.id;
    p.age = p.lifespan - 1;
    expect(petStage(p)).toBe('老年');
    setWorldMode(w, 'peaceful');
    agePets(w);
    expect(w.pets).toEqual([p]);
    setWorldMode(w, 'natural');
    agePets(w);
    expect(owner.petIds).not.toContain(p.id);
    expect(owner.diary[0]).toContain(p.name);
    expect(w.selectedPetId).toBeNull();
    const loaded = reload(w);
    expect(loaded.pets).toEqual([]);
    expect(loaded.petMemories).toEqual([{ name: p.name, species: p.species, owner: owner.name, day: w.dayCount, age: p.lifespan }]);
  });
});
