import { buildingDisplayName, evaluateEraProgress, planNextCivilizationStep } from './civilization';
import { addChronicle, advanceDayAndSeason, runStorytellerBeat } from './storyteller';
import { SEASON_LABEL, type OfflineReport, type WorldState } from './types';

export function simulateOfflineProgress(world: WorldState, nowMs = Date.now()): OfflineReport | null {
  const diffMs = nowMs - (world.lastSavedAt || nowMs);
  const elapsedMinutes = Math.floor(diffMs / 60000);
  if (elapsedMinutes < 2) return null;

  const cappedMinutes = Math.min(elapsedMinutes, 48 * 60);
  const ticks = Math.max(1, Math.min(36, Math.floor(cappedMinutes / 8)));

  const startEra = world.era;
  const startPop = world.villagers.length;
  const startDead = world.deceasedCount;
  const startZones = world.unlockedZones.length;

  let woodGained = 0;
  let stoneGained = 0;
  let foodGained = 0;
  const completedNames: string[] = [];

  for (let i = 0; i < ticks; i++) {
    const lumber = Math.max(1, world.villagers.filter((v) => v.role === 'lumberjack' || v.role === 'pioneer').length);
    const farmers = Math.max(1, world.villagers.filter((v) => v.role === 'farmer').length);
    const miners = world.villagers.filter((v) => v.role === 'miner').length;
    const hasQuarry = world.buildings.some((b) => b.kind === 'quarry' && b.progress >= 1);

    const wGain = Math.round(lumber * 1.6);
    const fGain = Math.round(farmers * (world.season === 'winter' ? 0.6 : 1.9));
    const sGain = hasQuarry ? Math.round((miners + 1) * 1.6) : world.era >= 2 ? 1 : 0;

    world.resources.wood = Math.min(240, world.resources.wood + wGain);
    world.resources.food = Math.min(240, world.resources.food + fGain);
    world.resources.stone = Math.min(240, world.resources.stone + sGain);
    world.resources.herbs = Math.min(120, world.resources.herbs + 1);
    woodGained += wGain;
    foodGained += fGain;
    stoneGained += sGain;

    for (const b of world.buildings) {
      if (b.progress < 1) {
        b.progress = Math.min(1, b.progress + 0.5);
        if (b.progress >= 1) {
          b.level = b.targetLevel;
          if (b.builtBy.length === 0 && world.villagers.length > 0) {
            b.builtBy.push(world.villagers[0].name);
          }
          completedNames.push(buildingDisplayName(b));
        }
      }
    }

    planNextCivilizationStep(world);
    evaluateEraProgress(world);

    if (i % 6 === 3) {
      advanceDayAndSeason(world);
      runStorytellerBeat(world);
    }
  }

  const daysPassed = Math.max(0, Math.floor(ticks / 6));
  const summaryLines: string[] = [];
  summaryLines.push(`当前季节「${SEASON_LABEL[world.season]}」· 采集木材 +${woodGained}、石料 +${stoneGained}、粮食 +${foodGained}`);
  if (completedNames.length > 0) {
    summaryLines.push(`落成 / 升级：${Array.from(new Set(completedNames)).slice(0, 4).join('、')}`);
  }
  if (world.unlockedZones.length > startZones) {
    summaryLines.push(`成功开拓了 ${world.unlockedZones.length - startZones} 座新岛屿领土！`);
  }
  const popDelta = world.villagers.length - startPop;
  if (popDelta > 0) summaryLines.push(`人口净增 ${popDelta} 位（含新生与旅人定居）`);
  const deadDelta = world.deceasedCount - startDead;
  if (deadDelta > 0) summaryLines.push(`有 ${deadDelta} 位老居民安详离世，已立碑纪念`);
  if (world.era > startEra) summaryLines.push(`文明跃迁至时代 ${world.era}！`);

  const timeDesc =
    elapsedMinutes >= 60
      ? `${Math.floor(elapsedMinutes / 60)} 小时 ${elapsedMinutes % 60} 分钟`
      : `${elapsedMinutes} 分钟`;

  addChronicle(world, `离开 ${timeDesc} 后的归来日报：${summaryLines.join('；')}。`, 'wonder');

  const report: OfflineReport = {
    elapsedMinutes,
    daysPassed,
    summaryLines,
  };
  world.offlineReport = report;
  world.lastSavedAt = nowMs;
  return report;
}
