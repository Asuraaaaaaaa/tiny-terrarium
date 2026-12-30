import { tileAt } from './mapGen';
import type { Tile, Villager, WorldState } from './types';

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

// A* may end at the nearest accessible bank. Jobs, visits and trips home
// require a complete route. An empty array means we are already there.
export function routeTo(w: WorldState, start: GridPoint, goal: GridPoint) {
  if (!isWalkable(tileAt(w,goal.gx,goal.gy))) return;
  if (Math.round(start.gx) === goal.gx && Math.round(start.gy) === goal.gy) return [];
  const path = findPath(w,start.gx,start.gy,goal.gx,goal.gy);
  const last = path.at(-1);
  return last?.gx === goal.gx && last.gy === goal.gy ? path : undefined;
}

export function reserved(w: WorldState, v: Villager | undefined, door: GridPoint) {
  return w.villagers.some(other => {
    if (other === v) return false;
    const goal = other.path.at(-1) ?? other;
    return Math.round(goal.gx) === door.gx && Math.round(goal.gy) === door.gy;
  });
}

// Reusable scratch buffers to eliminate 5x TypedArray allocations per A* call.
let scratchSize = 0;
let gScoreBuf = new Float32Array(0);
let fScoreBuf = new Float32Array(0);
let cameFromBuf = new Int32Array(0);
let closedBuf = new Uint8Array(0);
let inOpenBuf = new Uint8Array(0);

function ensureScratch(total: number): void {
  if (scratchSize < total) {
    scratchSize = total;
    gScoreBuf = new Float32Array(total);
    fScoreBuf = new Float32Array(total);
    cameFromBuf = new Int32Array(total);
    closedBuf = new Uint8Array(total);
    inOpenBuf = new Uint8Array(total);
  }
  gScoreBuf.fill(Infinity, 0, total);
  fScoreBuf.fill(Infinity, 0, total);
  cameFromBuf.fill(-1, 0, total);
  closedBuf.fill(0, 0, total);
  inOpenBuf.fill(0, 0, total);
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
  ensureScratch(total);
  const gScore = gScoreBuf;
  const fScore = fScoreBuf;
  const cameFrom = cameFromBuf;
  const closed = closedBuf;
  const inOpen = inOpenBuf;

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
  while (open.length > 0 && iterations < (world.gridW > 42 ? total : 520)) {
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

/**
 * Organic village street planner: strongly prefers reusing existing roads and
 * discourages laying double-wide parallel stone lanes or carving through forests.
 */
export function findOrganicRoadPath(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>,
  startGx: number,
  startGy: number,
  goalGx: number,
  goalGy: number,
): GridPoint[] {
  const sx = Math.max(0, Math.min(world.gridW - 1, Math.round(startGx)));
  const sy = Math.max(0, Math.min(world.gridH - 1, Math.round(startGy)));
  const gx = Math.max(0, Math.min(world.gridW - 1, Math.round(goalGx)));
  const gy = Math.max(0, Math.min(world.gridH - 1, Math.round(goalGy)));
  if (sx === gx && sy === gy) return [];

  const total = world.gridW * world.gridH;
  ensureScratch(total);
  const gScore = gScoreBuf;
  const fScore = fScoreBuf;
  const cameFrom = cameFromBuf;
  const closed = closedBuf;
  const inOpen = inOpenBuf;

  const idx = (x: number, y: number) => y * world.gridW + x;
  const startIdx = idx(sx, sy);
  const goalIdx = idx(gx, gy);

  const open: number[] = [startIdx];
  inOpen[startIdx] = 1;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.abs(gx - sx) + Math.abs(gy - sy);

  // Cardinal-first with light diagonal shortcuts avoids jagged zig-zags while allowing organic bends
  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.55],
    [1, -1, 1.55],
    [-1, 1, 1.55],
    [-1, -1, 1.55],
  ];

  let bestIdx = startIdx;
  let bestDist = Math.hypot(gx - sx, gy - sy);
  let iterations = 0;

  while (open.length > 0 && iterations < (world.gridW > 42 ? total : 640)) {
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
      if (!isWalkable(nTile, isGoal ? nTile?.buildingId ?? null : null)) continue;
      if (nTile?.protectedPark && !isGoal) continue;

      if (dx !== 0 && dy !== 0) {
        const sideA = tileAt(world, cx + dx, cy);
        const sideB = tileAt(world, cx, cy + dy);
        if (!isWalkable(sideA) || !isWalkable(sideB)) continue;
      }

      let stepCost = baseCost;
      if (nTile) {
        if (nTile.roadLevel > 0 || nTile.bridge) {
          // Heavily favor snapping onto existing village trunks!
          stepCost *= 0.24;
        } else {
          // Penalize laying a new road directly parallel to existing roads (prevents 2x2 grid blocks)
          let adjRoads = 0;
          if (tileAt(world, nx + 1, ny)?.roadLevel) adjRoads++;
          if (tileAt(world, nx - 1, ny)?.roadLevel) adjRoads++;
          if (tileAt(world, nx, ny + 1)?.roadLevel) adjRoads++;
          if (tileAt(world, nx, ny - 1)?.roadLevel) adjRoads++;
          if (adjRoads >= 2 && !isGoal) stepCost += 2.6;
          else if (adjRoads === 1 && !curTile?.roadLevel && !isGoal) stepCost += 1.2;

          if (nTile.resource?.type === 'tree') stepCost += 1.6;
          if (curTile && Math.abs(nTile.elevation - curTile.elevation) > 0) stepCost += 0.55;
        }
      }

      const tentativeG = gScore[current] + stepCost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(gx - nx, gy - ny) * 0.9;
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
