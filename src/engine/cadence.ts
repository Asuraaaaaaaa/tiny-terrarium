import type { AppMode, WallpaperQuality } from '../world/types';

export const qualities: Record<WallpaperQuality, { label: string; description: string }> = {
  high: { label: '细腻', description: '插电时提高分辨率和动画帧率' },
  balanced: { label: '均衡', description: '保留高分辨率，镜头停稳后降低帧率' },
  economy: { label: '节能', description: '静景每秒 3 帧，保留天气、灯火和角色动画' },
  quiet: { label: '极省', description: '静景每秒 1 帧，简化光效，模拟照常推进' },
};

const interactive = { fps: 60, idle: 60, busy: 60, maxRatio: 2, pixels: Infinity };
const high = { fps: 24, idle: 12, busy: 18, maxRatio: 2, pixels: 7_200_000 };
const cruise = { fps: 20, idle: 5, busy: 14, maxRatio: 1.6, pixels: 5_400_000 };
const desktop = { ...cruise, fps: 15, idle: 6 };
const city = { ...cruise, fps: 12, busy: 12 };
const battery = { fps: 10, idle: 4, busy: 8, maxRatio: 1.35, pixels: 3_800_000 };
const economy = { fps: 10, idle: 3, busy: 6, maxRatio: 1.2, pixels: 2_800_000 };
const saver = { fps: 6, idle: 3, busy: 3, maxRatio: 1, pixels: 1_800_000 };
const quiet = { ...saver, idle: 1 };

export function cadence(mode: AppMode, lowPower: boolean, onBattery: boolean, moving = false, population = 0,
  quality: WallpaperQuality = 'balanced') {
  if (mode === 'interactive') return interactive;
  if (quality === 'quiet') return quiet;
  if (lowPower) return saver;
  if (quality === 'economy') return economy;
  if (onBattery) return battery;
  if (quality === 'high') return high;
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

// A shot uses one backing store, including during the move.
export function playbackFps(profile: ReturnType<typeof cadence>, travelling: boolean, busy: boolean): number {
  return travelling ? profile.fps : busy ? profile.busy : profile.idle;
}
