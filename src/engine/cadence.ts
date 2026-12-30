import type { AppMode, WallpaperQuality } from '../world/types';

export const qualities: Record<WallpaperQuality, { label: string; description: string }> = {
  high: { label: '细腻', description: '插电时目标 30 FPS，优先流畅度和清晰度，耗电较高' },
  balanced: { label: '均衡', description: '插电时固定镜头 15 FPS，移动镜头 30 FPS' },
  economy: { label: '节能', description: '静景每秒 3 帧，保留天气、灯火和角色动画' },
  quiet: { label: '极省', description: '静景每秒 1 帧，简化光效，模拟照常推进' },
};

const interactive = { fps: 60, idle: 60, busy: 60, maxRatio: 2, pixels: 12_000_000 };
// A stationary camera still shows residents, boats and water in motion. Keep
// the frame budget independent of population and of the selected camera mode.
const high = { fps: 30, idle: 30, busy: 30, maxRatio: 2, pixels: 7_200_000 };
const desktop = { fps: 30, idle: 15, busy: 20, maxRatio: 1.6, pixels: 5_400_000 };
const battery = { fps: 15, idle: 10, busy: 15, maxRatio: 1.35, pixels: 3_800_000 };
const batteryHigh = { ...battery, idle: 15 };
const economy = { fps: 10, idle: 3, busy: 6, maxRatio: 1.2, pixels: 2_800_000 };
const saver = { fps: 6, idle: 3, busy: 3, maxRatio: 1, pixels: 1_800_000 };
const quiet = { ...saver, idle: 1 };

export function cadence(mode: AppMode, lowPower: boolean, onBattery: boolean, quality: WallpaperQuality = 'balanced') {
  if (mode === 'interactive') return interactive;
  if (quality === 'quiet') return quiet;
  if (lowPower) return saver;
  if (quality === 'economy') return economy;
  if (onBattery) return quality === 'high' ? batteryHigh : battery;
  return quality === 'high' ? high : desktop;
}

export function backingRatio(profile: typeof desktop, dpr: number, width: number, height: number) {
  return Math.min(dpr, profile.maxRatio, Math.sqrt(profile.pixels / Math.max(1, width * height)));
}

// WebKit can deliver a display tick a couple of milliseconds early. Rejecting
// it would alternate 50 and 83 ms frames at 15 FPS on a 60 Hz display.
export function frameDue(deadline: number, now: number) {
  return now + 3 >= deadline;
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
