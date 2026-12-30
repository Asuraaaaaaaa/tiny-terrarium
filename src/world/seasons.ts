import { marketOpen } from './rituals';
import type { Building, WorldState } from './types';

// Weather residue and canvas motion are local to a world, never serialized.
interface Conditions {
  wet: number;
  thaw: number;
  winter: boolean;
  stalls: number;
}
const local = new WeakMap<WorldState, Conditions>();
const raining = (w: WorldState) => w.weather === 'rain' || w.weather === 'storm';
export function conditions(w: WorldState) {
  let s = local.get(w);
  if (!s) {
    s = { wet: Number(raining(w)), thaw: 0, winter: w.season === 'winter', stalls: Number(marketOpen(w)) };
    local.set(w, s);
  }
  return s;
}
export function advanceConditions(w: WorldState, dt: number) {
  const s = conditions(w);
  s.wet = raining(w) ? 1 : Math.max(0, s.wet - dt / 32);
  s.thaw = s.winter && w.season !== 'winter' ? 1 : Math.max(0, s.thaw - dt / 45);
  s.winter = w.season === 'winter';
  s.stalls = Math.max(0, Math.min(1, s.stalls + (marketOpen(w) ? dt : -dt) / 4));
}

// Plots show the village-day crop rotation, independently of household deliveries.
export function cropStage(w: WorldState, b: Building) {
  if (w.season === 'winter') return 'fallow';
  const phase = w.timeMode === 'cycle' ? w.timeOfDay / 24 : w.ecologySeconds / 240;
  const quarter = (Math.floor(phase * 4) + b.gx * 3 + b.gy) % 4;
  return (['seed', 'sprout', 'ripe', 'cut'] as const)[quarter];
}

export function scarStage(w: WorldState, b: Building) {
  if (!b.scar || b.scar.day > w.dayCount) return;
  const incident = w.crisis.active;
  if (incident?.sites.includes(b.id) && incident.phase === 'rebuilding') return 'repairs';
  if (w.dayCount - b.scar.day >= 3) return;
  return b.scar.burned ? 'ash' : 'rubble';
}
