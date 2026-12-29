import { houseFamilies } from './households';
import type { Building, VillagerRole, WorldState } from './types';

export const houseNames = ['麦穗庄园','渔灯小筑','集市商宅','炉火工坊','藏书小楼','庭园公馆','烘焙人家','花草温室'];
const vocation: Partial<Record<VillagerRole, number>> = {
  farmer: 0, miner: 3, builder: 3, engineer: 3, healer: 7, scholar: 4, lumberjack: 6,
};

// Select once when the house grows its first wing. Names, household changes,
// deaths and later upgrades must not reshuffle the neighbourhood.
export function settleHouse(w: WorldState, b: Building) {
  if (b.kind !== 'house') return;
  if (b.level < 4 || (b.facade !== undefined && houseNames[b.facade])) return;
  const scores = houseNames.map((_, i) => {
    const salt = Math.imul(w.seed ^ (b.gx * 71 + b.gy * 131 + b.variant * 17), 101 + 7321*i);
    return ((salt ^ (salt >>> 12)) & 1023) / 512;
  });
  for (const t of w.tiles) {
    if (t.terrain === 'water' && Math.abs(t.gx - b.gx) + Math.abs(t.gy - b.gy) <= 2) {
      scores[1] += 4;
      break;
    }
  }
  const owner = w.villagers.find(v => v.homeId === b.id && v.stage !== 'child');
  if (owner) {
    scores[vocation[owner.role] ?? 5] += 3;
    if (owner.hobby === 'baking') scores[6] += 2;
    if (owner.hobby === 'gardening') scores[7] += 2;
  }
  for (const other of w.buildings) {
    if (other === b) continue;
    const distance = Math.hypot(other.gx - b.gx, other.gy - b.gy);
    if (other.kind === 'house' && other.facade !== undefined && houseNames[other.facade]) {
      scores[other.facade] -= 2.5 + (distance < 5.5 ? 9 : 0);
    } else if (distance < 5) {
      if (other.kind === 'market') scores[2] += 2;
      if (other.kind === 'farm') scores[0] += 1;
      if (other.kind === 'library') scores[4] += 2;
    }
  }
  b.facade = scores.indexOf(Math.max(...scores));
}

export function settleTown(w: WorldState) {
  for (const b of w.buildings) settleHouse(w, b);
}

export function finishConstruction(w: WorldState, b: Building) {
  b.wear = 0;
  b.level = b.targetLevel;
  b.progress = 1;
  if (b.kind === 'house') {
    houseFamilies(w);
    settleHouse(w, b);
  } else w.terrainVersion++;
}
