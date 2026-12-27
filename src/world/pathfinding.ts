import { tileAt } from './mapGen';
import type { Tile, WorldState } from './types';

export interface GridPoint {
  gx: number;
  gy: number;
}

export function isWalkable(tile: Tile | null, allowTargetId?: string | null): boolean {
  if (!tile || !tile.unlocked) return false;
  if (tile.terrain === 'sky_void') return false;
  if (tile.terrain === 'water' && !tile.bridge) return false;
  if (tile.buildingId && tile.buildingId !== allowTargetId) return false;
  return true;
}

export function findPath(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>,
  startGx: number,
  startGy: number,
  goalGx: number,
  goalGy: number,
  allowGoalBuildingId: string | null = null,
): GridPoint[] {
  const sx = Math.max(0, Math.min(world.gridW - 1, Math.round(startGx)));
  const sy = Math.max(0, Math.min(world.gridH - 1, Math.round(startGy)));
  const gx = Math.max(0, Math.min(world.gridW - 1, Math.round(goalGx)));
  const gy = Math.max(0, Math.min(world.gridH - 1, Math.round(goalGy)));

  if (sx === gx && sy === gy) return [];

  const total = world.gridW * world.gridH;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const idx = (x: number, y: number) => y * world.gridW + x;
  const startIdx = idx(sx, sy);
  const goalIdx = idx(gx, gy);

  const open: number[] = [startIdx];
  inOpen[startIdx] = 1;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.abs(gx - sx) + Math.abs(gy - sy);

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.41],
    [1, -1, 1.41],
    [-1, 1, 1.41],
    [-1, -1, 1.41],
  ];

  let bestIdx = startIdx;
  let bestDist = Math.hypot(gx - sx, gy - sy);

  let iterations = 0;
  while (open.length > 0 && iterations < 520) {
    iterations += 1;
    let lowestPos = 0;
    let current = open[0];
    let lowestF = fScore[current];
    for (let i = 1; i < open.length; i++) {
      const candidate = open[i];
      if (fScore[candidate] < lowestF) {
        lowestF = fScore[candidate];
        current = candidate;
        lowestPos = i;
      }
    }

    if (current === goalIdx) {
      bestIdx = current;
      break;
    }

    open.splice(lowestPos, 1);
    inOpen[current] = 0;
    closed[current] = 1;

    const cx = current % world.gridW;
    const cy = Math.floor(current / world.gridW);
    const curTile = tileAt(world, cx, cy);
    const dGoal = Math.hypot(gx - cx, gy - cy);
    if (dGoal < bestDist) {
      bestDist = dGoal;
      bestIdx = current;
    }

    for (const [dx, dy, baseCost] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= world.gridW || ny >= world.gridH) continue;
      const nIdx = idx(nx, ny);
      if (closed[nIdx]) continue;

      const nTile = tileAt(world, nx, ny);
      const isGoal = nIdx === goalIdx;
      if (!isWalkable(nTile, isGoal ? allowGoalBuildingId : null)) continue;

      if (dx !== 0 && dy !== 0) {
        const sideA = tileAt(world, cx + dx, cy);
        const sideB = tileAt(world, cx, cy + dy);
        if (!isWalkable(sideA) || !isWalkable(sideB)) continue;
      }

      let stepCost = baseCost;
      if (nTile) {
        if (nTile.roadLevel === 2 || nTile.bridge) stepCost *= 0.6;
        else if (nTile.roadLevel === 1) stepCost *= 0.78;
        if (curTile && Math.abs(nTile.elevation - curTile.elevation) > 0) {
          stepCost += 0.3;
        }
      }

      const tentativeG = gScore[current] + stepCost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(gx - nx, gy - ny);
        if (!inOpen[nIdx]) {
          open.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  const result: GridPoint[] = [];
  let cursor = bestIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    result.push({ gx: cursor % world.gridW, gy: Math.floor(cursor / world.gridW) });
    cursor = cameFrom[cursor];
  }
  result.reverse();
  return result;
}
