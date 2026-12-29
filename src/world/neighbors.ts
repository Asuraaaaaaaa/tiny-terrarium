import { soundEngine } from '../engine/sound';
import { SHIFT_SECONDS, simulateOfflineProgress } from './offlineSim';
import { readNeighbor, summarizeWorldSlot, type RealmState } from './realm';

// At most one due neighbour per turn. The slot is the source of truth:
// relief, trade and resettlement may have edited its JSON since the last frame.
export class NeighborClock {
  private wait = 0;
  private index = 0;
  private paused?: { realm: RealmState; since: number };

  // Shift just the outer clock on save, landing and resume. This keeps
  // pending trade intact and avoids rewriting every JSON while paused.
  pause(realm: RealmState, paused: boolean, now = Date.now()) {
    if (this.paused?.realm === realm) {
      const elapsed = Math.max(0, now - this.paused.since);
      for (const slot of realm.tribes) {
        if (slot.id !== realm.activeTribeId && Number.isFinite(slot.lastSavedAt)) {
          slot.lastSavedAt = Math.min(now, slot.lastSavedAt + elapsed);
        }
      }
    }
    this.paused = paused ? { realm, since: now } : undefined;
  }

  advance(realm: RealmState, dt: number, now = Date.now()): boolean {
    if (this.paused?.realm === realm) return false;
    this.wait += dt;
    if (this.wait < 6) return false;
    this.wait = 0;
    for (let i = 0; i < realm.tribes.length; i++) {
      const index = this.index++ % realm.tribes.length;
      const slot = realm.tribes[index];
      if (slot.id === realm.activeTribeId || now - slot.lastSavedAt < SHIFT_SECONDS * 1000) continue;
      const world = readNeighbor(slot, realm);
      if (!world || !Number.isFinite(world.lastSavedAt) || now - world.lastSavedAt < SHIFT_SECONDS * 1000) continue;
      soundEngine.silently(() => simulateOfflineProgress(world, now, true));
      realm.tribes[index] = summarizeWorldSlot(world, slot.mapX, slot.mapY, now);
      return true;
    }
    return false;
  }
}
