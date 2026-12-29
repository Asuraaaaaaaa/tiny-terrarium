import { expect, it, vi } from 'vitest';
import { buildRiverBridge, planNextCivilizationStep, unlockIslandZone } from '../civilization';
import { finishConstruction } from '../houses';
import { SHIFT_SECONDS, simulateOfflineProgress } from '../offlineSim';
import { spawnStrayPet } from '../pets';
import { discoverNewTribeInRealm, hydrateRealmFromJson, readNeighbor, summarizeWorldSlot } from '../realm';
import { createShowcase } from '../showcase';

it('round-trips nine full towns before and after 120 village days of unattended shifts', () => {
  let seed = 674538;
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  try {
    const { realm } = createShowcase('xingqiong');
    for (let i = 0; i < 4; i++) discoverNewTribeInRealm(realm, 'fixed');
    expect(realm.tribes).toHaveLength(9);
    realm.tribes = realm.tribes.map(slot => {
      const w = readNeighbor(slot)!;
      w.era = 7;
      if (!w.unlockedZones.includes('east_farmland')) buildRiverBridge(w);
      if (!w.unlockedZones.includes('south_harbor')) buildRiverBridge(w,'south');
      unlockIslandZone(w, 'north_highland');
      unlockIslandZone(w, 'sky_isle');
      w.society.rating = 90;
      // Build the load fixture with abundant supplies. No interventions or
      // additional resources are allowed during the actual shift simulation.
      for (let i = 0; i < 130; i++) {
        w.dayCount++;
        w.resources.wood = w.resources.food = w.resources.stone = 260;
        planNextCivilizationStep(w);
        for (const b of w.buildings) if (b.progress < 1) finishConstruction(w,b);
        spawnStrayPet(w);
      }
      expect([w.gridW,w.villagers.length,w.pets.length]).toEqual([72,72,24]);
      return summarizeWorldSlot(w,slot.mapX,slot.mapY);
    });
    const saved = hydrateRealmFromJson(JSON.stringify(realm))!.realm;
    saved.tribes = saved.tribes.map(slot => {
      const w = readNeighbor(slot)!;
      const start = w.dayCount;
      for (let i = 0; i < 20; i++) {
        simulateOfflineProgress(w,w.lastSavedAt + 36 * SHIFT_SECONDS * 1000,true);
        expect(Object.values(w.resources).every(n => Number.isFinite(n) && n >= 0)).toBe(true);
        expect(w.villagers.length).toBeLessThanOrEqual(72);
        expect(w.pets.length).toBeLessThanOrEqual(24);
      }
      expect(w.dayCount).toBe(start+120);
      expect(new Set(w.villagers.map(v => v.id)).size).toBe(w.villagers.length);
      return summarizeWorldSlot(w,slot.mapX,slot.mapY);
    });
    expect(hydrateRealmFromJson(JSON.stringify(saved))?.realm.tribes).toHaveLength(9);
  } finally {
    random.mockRestore();
  }
}, 30000);
