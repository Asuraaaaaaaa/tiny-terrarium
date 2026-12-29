import { afterEach, describe, expect, it, vi } from 'vitest';
import { startIncident, tickCrisis } from '../crisis';
import { advanceSociety, startWork, takeChance, workStatus } from '../heritage';
import { maybeInviteSettler } from '../civilization';
import { production } from '../hazards';
import { simulateOfflineProgress } from '../offlineSim';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { ageingSites, districts, remember, repair, upkeep } from '../renewal';
import { townStage, works } from '../society';
import { createShowcase } from '../showcase';
import { advanceDayAndSeason } from '../storyteller';
import type { WorldState } from '../types';

afterEach(() => vi.restoreAllMocks());
const reload = (w: WorldState) => hydrateWorldFromJson(serializeWorld(w))!;
function town() {
  const w = createShowcase('chitong').activeWorld;
  w.society.nextChance = w.dayCount + 10;
  w.resources = { wood: 240, stone: 230, food: 245, herbs: 80, crystal: 50 };
  return w;
}

describe('街区与兴衰', () => {
  it('migrates a mature legacy world without retroactive charges and ignores invalid state', () => {
    const w = town();
    w.dayCount = 900;
    const old = JSON.parse(serializeWorld(w));
    delete old.society;
    const loaded = hydrateWorldFromJson(JSON.stringify(old))!;
    expect(loaded.resources).toEqual(w.resources);
    expect(loaded.society.nextChance).toBe(902);
    advanceSociety(loaded);
    expect(ageingSites(loaded)).toHaveLength(0);
    expect(loaded.society.repairs).toBe(0);
    old.society = { finished: [{id:'toString'}], project: {id:'guild', days:1000, site:'none'},
      opportunity: {id:'__proto__',expires:901}, rating:-20, memories:[null, {kind:'town', text:{}}] };
    old.buildings[0].wear = -100;
    const safe = hydrateWorldFromJson(JSON.stringify(old))!;
    expect(safe.society).toMatchObject({ rating:60, memories:[], finished:[] });
    expect(safe.society.project).toBeUndefined();
    expect(safe.society.opportunity).toBeUndefined();
    expect(safe.buildings[0].wear).toBe(0);
  });

  it('repairs once against inventory, keeping the same building and household', () => {
    const w = town();
    const house = w.buildings.find(b => b.kind === 'house')!;
    house.wear = 95;
    const ids = w.villagers.map(v => v.homeId);
    const level = house.level;
    expect(repair(w, house.id)).toBe(true);
    expect(repair(w, house.id)).toBe(false);
    expect(w.resources).toMatchObject({ wood:228, stone:224 });
    expect(house).toMatchObject({ wear:0, level });
    expect(w.villagers.map(v => v.homeId)).toEqual(ids);
    expect(reload(w).society.repairs).toBe(1);
    house.wear = 65;
    w.resources.wood = 1;
    expect(repair(w, house.id)).toBe(false);
    expect(w.resources.stone).toBe(224);
  });

  it('lets low stocks and disrepair cause decline, then recovers without erasing progress', () => {
    const w = town();
    const population = w.villagers.length;
    const buildings = w.buildings.length;
    w.resources.food = w.resources.wood = w.resources.stone = 0;
    w.buildings.forEach(b => b.wear = 90);
    for (let i = 0; i < 5; i++) advanceDayAndSeason(w);
    expect(townStage(w.society.rating)).toBe('衰退');
    expect(production(w,'wood',10)).toBe(8);
    w.resources.food = 160;
    expect(maybeInviteSettler(w)).toBe(false);
    for (let i = 0; i < 20; i++) {
      w.dayCount++;
      w.villagers.forEach(v => v.mood = 95);
      w.resources.wood = w.resources.stone = 225;
      upkeep(w);
    }
    expect(townStage(w.society.rating)).toBe('繁荣');
    expect(w.villagers).toHaveLength(population);
    expect(w.buildings).toHaveLength(buildings);
    expect(w.society.repairs).toBeGreaterThan(0);
    expect(districts(w).some(d => d.id === w.society.quarter)).toBe(true);
    expect(w.history.at(-1)?.prosperity).toBeLessThan(35);
  });

  it('records damage and restores confidence at the end of reconstruction', () => {
    const w = town();
    w.crisis.wait = 0;
    expect(startIncident(w, 'explosion')).toBe(true);
    const impact = () => tickCrisis(w, w.crisis.active!.remaining + 1);
    impact();
    const unrest = w.society.unrest;
    expect(unrest).toBeGreaterThan(0);
    const sites = w.buildings.filter(b => w.crisis.active!.sites.includes(b.id));
    expect(sites.some(b => b.wear)).toBe(true);
    impact(); impact();
    expect(w.society.unrest).toBeLessThan(unrest);
    expect(sites.every(b => b.wear === 0)).toBe(true);
    expect(w.society.memories[0].kind).toBe('town');
  });
});

describe('工程、机遇与记忆', () => {
  it('never bills a day twice and pauses at a shortage, manual stop and crisis', () => {
    const w = town();
    expect(startWork(w, 'guild')).toBe(true);
    advanceSociety(w);
    const after = { ...w.resources };
    expect(w.society.project?.days).toBe(1);
    advanceSociety(w);
    expect(w.resources).toEqual(after);
    const saved = reload(w);
    saved.society.pause = true;
    saved.dayCount++; advanceSociety(saved);
    expect(saved.resources).toEqual(after);
    saved.society.pause = false;
    saved.resources.stone = 25;
    saved.dayCount++; advanceSociety(saved);
    expect(workStatus(saved)).toBeTruthy();
    saved.resources.stone = 180;
    saved.crisis.wait = 0;
    startIncident(saved, 'explosion');
    saved.dayCount++; advanceSociety(saved);
    expect(saved.society.project?.days).toBe(1);
  });

  it('completes each landmark once, including when returning from offline', () => {
    const w = town();
    startWork(w, 'canals');
    w.society.project!.days = works.canals.days - 1;
    const saved = reload(w);
    simulateOfflineProgress(saved, saved.lastSavedAt + 48*60000);
    expect(saved.society.finished[0]).toMatchObject({ id:'canals' });
    expect(startWork(saved, 'canals')).toBe(false);
    saved.society.rating = 70;
    expect(production(saved, 'food', 10)).toBe(12);
    expect(reload(saved).society.finished).toHaveLength(1);
  });

  it('lets a player claim a single opportunity or lets residents act independently', () => {
    const w = town();
    w.society.opportunity = { id:'seeds', expires:w.dayCount+2 };
    expect(takeChance(w,'fair')).toBe(false);
    expect(takeChance(w,'seeds')).toBe(true);
    expect(takeChance(reload(w),'seeds')).toBe(false);
    expect(production(w,'food',10)).toBe(13);
    w.dayCount += 3;
    expect(production(w,'food',10)).toBe(10);
    w.society.opportunity = { id:'fair', expires:w.dayCount };
    advanceSociety(w);
    expect(w.society.opportunity).toBeUndefined();
    expect(w.festival?.name).toContain('戏班');
    for (let i=0;i<58;i++) remember(w,'town',String(i),false);
    const saved = reload(w);
    expect(saved.society.memories).toHaveLength(40);
    expect(saved.society.memories[0].text).toBe('57');
  });
});
