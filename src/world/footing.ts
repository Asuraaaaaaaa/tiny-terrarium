import { reachableTiles } from './frontier';
import { resolveNeighborhood, tileAt } from './mapGen';
import { isWalkable } from './pathfinding';
import type { Pet, Tile, Villager, WorldState } from './types';

// Bridges, temporary construction under a walker and a cat's rooftop nap
// are valid. Never move someone just because their island is disconnected.
function outside(t: Tile | null) {
  return !t?.unlocked || t.terrain === 'sky_void' || (t.terrain === 'water' && !t.bridge);
}

export function restoreFooting(w: WorldState, actor: Villager | Pet) {
  if (!outside(tileAt(w, actor.gx, actor.gy))) return false;
  const hub = w.buildings.find(b => b.kind === 'campfire');
  const town = hub && reachableTiles(w.tiles, w.gridW, hub);
  const occupied = new Set(w.villagers.map(v => Math.round(v.gy) * w.gridW + Math.round(v.gx)));
  let spot: Tile | undefined;
  let best = Infinity;
  for (const t of w.tiles) {
    if (!isWalkable(t) || t.bridge || t.terrain === 'water') continue;
    const distance = Math.hypot(t.gx - actor.gx, t.gy - actor.gy);
    const score = (town && !town.has(t) ? w.gridW + w.gridH : 0) + distance + (occupied.has(t.gy * w.gridW + t.gx) ? 2 : 0);
    if (score < best) { spot = t; best = score; }
  }
  if (!spot) return false;
  actor.gx = spot.gx;
  actor.gy = spot.gy;
  actor.neighborhood = resolveNeighborhood(w, spot.gx, spot.gy);
  if ('task' in actor) {
    // Keep carried goods, family and employment. The dispatcher will resume delivery.
    actor.path = [];
    actor.task = 'idle';
    actor.taskTimer = 0;
    actor.targetTile = actor.targetEntityId = actor.targetBuildingId = null;
    actor.duty = undefined;
  } else {
    actor.targetGx = spot.gx;
    actor.targetGy = spot.gy;
    actor.state = 'wander';
    actor.stateTimer = 0;
    actor.roofId = undefined;
  }
  return true;
}
