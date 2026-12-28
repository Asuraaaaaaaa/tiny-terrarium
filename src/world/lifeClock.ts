import type { LifePace, WorldState } from './types';

export const lifePaces: Record<LifePace, { label: string; description: string }> = {
  rapid: { label: '快速', description: '每过一个村庄日长一岁，适合看几代人的变迁' },
  steady: { label: '日常', description: '每 6 小时长一岁，新生儿自然寿命约 9 至 12 天' },
  long: { label: '长伴', description: '每 36 小时长一岁，新生儿自然寿命约 51 至 71 天' },
};

// Age independently of the sky and the simulation speed. Preserve fractional
// progress across restarts and pace changes; rapid uses village day boundaries.
export function lifeTicks(w: WorldState, seconds: number): number {
  if (w.lifePace === 'rapid') return 0;
  const period = (w.lifePace === 'long' ? 36 : 6) * 3600;
  w.lifeProgress += seconds / period;
  const days = Math.floor(w.lifeProgress + 1e-9);
  w.lifeProgress = Math.max(0, w.lifeProgress - days);
  return days;
}
