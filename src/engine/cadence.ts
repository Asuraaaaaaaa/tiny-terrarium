import type { AppMode } from '../world/types';

// Budget the whole backing store. Keep plugged-in Retina wallpapers crisp while
// scaling back cleanly on battery / low-power mode.
const interactive = { fps: 60, maxRatio: 2, pixels: Infinity };
const cruise = { fps: 20, maxRatio: 1.6, pixels: 5_400_000 };
const desktop = { fps: 15, maxRatio: 1.6, pixels: 5_400_000 };
const city = { ...desktop, fps: 12 };
const battery = { fps: 10, maxRatio: 1.35, pixels: 3_800_000 };
const saver = { fps: 6, maxRatio: 1, pixels: 1_800_000 };

export function cadence(mode: AppMode, lowPower: boolean, onBattery: boolean, moving = false, population = 0) {
  if (mode === 'interactive') return interactive;
  if (lowPower) return saver;
  if (onBattery) return battery;
  if (moving) return cruise;
  return population >= 25 ? city : desktop;
}

export function backingRatio(profile: typeof desktop, dpr: number, width: number, height: number) {
  return Math.min(dpr, profile.maxRatio, Math.sqrt(profile.pixels / Math.max(1, width * height)));
}

// Keep phase across vsync jitter without trying to replay skipped frames.
export function nextDeadline(previous: number, now: number, fps: number) {
  const interval = 1000 / fps;
  return (previous === 0 || now - previous >= interval ? now : previous) + interval;
}
