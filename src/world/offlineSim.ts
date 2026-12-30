import { toolSpeed } from './evolution';
import { offlineRescue } from './crisis';
import { hazards, production, workSuspended } from './hazards';
import { lifeTicks } from './lifeClock';
import { deposit } from './resources';
import { finishConstruction } from './houses';
import { buildingDisplayName, evaluateEraProgress, planNextCivilizationStep } from './civilization';
import { addChronicle, advanceDayAndSeason, processLifeCycleDay, runStorytellerBeat } from './storyteller';
import { SEASON_LABEL, type OfflineReport, type WorldState } from './types';

export const SHIFT_SECONDS = 480;

export function simulateOfflineProgress(world: WorldState, nowMs = Date.now(), background = false): OfflineReport | null {
  const diffMs = nowMs - (world.lastSavedAt || nowMs);
  const elapsedMinutes = Math.floor(diffMs / 60000);
  if (elapsedMinutes < 2) return null;

  // Keep partial shifts between visits. One shift lasts eight minutes, six
  // shifts make a village day. Bound unattended changes to six village days.
  const seconds = diffMs / 1000;
  const total = world.offlineSeconds + Math.min(36 * SHIFT_SECONDS, seconds);
  const firstShift = Math.floor(world.offlineSeconds / SHIFT_SECONDS);
  const ticks = Math.floor(total / SHIFT_SECONDS) - firstShift;
  world.offlineSeconds = total % (6 * SHIFT_SECONDS);
  const startDay = world.dayCount;
  const before = { ...world.resources };

  const startEra = world.era;
  const startPop = world.villagers.length;
  const startDead = world.deceasedCount;
  const oldPets = new Set(world.pets.map(p => p.id));
  const startZones = world.unlockedZones.length;

  const incident = world.crisis.active;
  const birthdays = lifeTicks(world, Math.min(seconds, 48 * 3600));
  for (let i = 0; i < birthdays; i++) processLifeCycleDay(world);
  const completedNames: string[] = [];

  for (let i = 0; i < ticks; i++) {
    const lumber = Math.max(1, world.villagers.filter((v) => v.role === 'lumberjack' || v.role === 'pioneer').length);
    const farmers = Math.max(1, world.villagers.filter((v) => v.role === 'farmer').length);
    const miners = world.villagers.filter((v) => v.role === 'miner').length;
    const hasQuarry = world.buildings.some((b) => b.kind === 'quarry' && b.progress >= 1);

    const efficiency = toolSpeed(world);
    const wGain = Math.round(lumber * 1.6 * efficiency);
    const fGain = Math.round(farmers * efficiency * (world.season === 'winter' ? 0.6 : 1.9));
    const sGain = hasQuarry ? Math.round((miners + 1) * 1.6 * efficiency) : world.era >= 2 ? 1 : 0;

    deposit(world.resources, 'wood', production(world, 'wood', wGain));
    deposit(world.resources, 'food', production(world, 'food', fGain));
    deposit(world.resources, 'stone', production(world, 'stone', sGain));
    deposit(world.resources, 'herbs', production(world, 'herbs', 1));

    const suspended = workSuspended(world);
    for (const b of world.buildings) {
      if (!suspended && b.progress < 1) {
        b.progress = Math.min(1, b.progress + 0.5 * efficiency);
        if (b.progress >= 1) {
          finishConstruction(world, b);
          if (b.builtBy.length === 0 && world.villagers.length > 0) {
            b.builtBy.push(world.villagers[0].name);
          }
          completedNames.push(buildingDisplayName(b));
        }
      }
    }

    planNextCivilizationStep(world);
    evaluateEraProgress(world);
    offlineRescue(world);

    if ((firstShift + i + 1) % 6 === 0) {
      advanceDayAndSeason(world);
      runStorytellerBeat(world);
    }
  }

  world.lastSavedAt = nowMs;
  // Neighbouring islands have not been visited. Do not flood the journal
  // with a "welcome back" report for every shift in the background.
  if (background) return null;

  const daysPassed = world.dayCount - startDay;
  const summaryLines: string[] = [];
  const labels = { wood: '木材', stone: '石料', food: '粮食', herbs: '草药', crystal: '水晶' };
  const ledger = (Object.keys(labels) as (keyof typeof labels)[]).flatMap(key => {
    const delta = world.resources[key] - before[key];
    return delta ? [labels[key] + (delta > 0 ? ' +' : ' ') + delta] : [];
  });
  summaryLines.push(`${SEASON_LABEL[world.season]} · 过去 ${daysPassed} 个村庄日 · ${ledger.length ? '库存净变动 ' + ledger.join('、') : '库存未变'}`);
  if (incident && ticks) {
    const progress = !world.crisis.active ? (incident.phase === 'warning' ? '警报已解除' : '重建已完成')
      : incident.phase === 'rebuilding' ? '居民仍在重建' : '居民仍在救援';
    summaryLines.push(hazards[incident.kind].name + ' · ' + progress);
  }
  if (seconds > 36 * SHIFT_SECONDS) summaryLines.push('本次离线生产与季节最多结算 6 个村庄日，日常与长伴模式的年龄最多推进 48 小时。');
  if (completedNames.length > 0) {
    summaryLines.push(`落成 / 升级：${Array.from(new Set(completedNames)).slice(0, 4).join('、')}`);
  }
  if (world.unlockedZones.length > startZones) {
    summaryLines.push(`成功开拓了 ${world.unlockedZones.length - startZones} 座新岛屿领土！`);
  }
  const popDelta = world.villagers.length - startPop;
  if (popDelta > 0) summaryLines.push(`人口净增 ${popDelta} 位（含新生与旅人定居）`);
  const babies = world.pets.filter(p => !oldPets.has(p.id));
  const lost = oldPets.size + babies.length - world.pets.length;
  if (babies.length) summaryLines.push(`新添幼崽 ${babies.map(p => p.name).join('、')}`);
  if (lost) summaryLines.push(`有 ${lost} 只猫狗安静离世，故事记在住户与家谱里`);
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
  return report;
}
