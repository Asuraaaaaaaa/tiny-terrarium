import { frontierLevel } from './frontier';
import { populationCap, tribeSizes } from './tribeSize';
import { resolveNeighborhood } from './mapGen';
import type { Building, Villager, WorldState } from './types';

export const BASE_PET_LIMIT = 12;

export function homes(w: WorldState) {
  // While adding a storey the existing rooms remain habitable.
  return w.buildings.filter(b => b.kind === 'house' && (b.progress >= 1 || b.targetLevel > b.level));
}

// Keep the original manual invitation allowance in small towns. Mature
// settlements can support a few additional families, never evicting a resident
// because a harvest failed. Automatic arrivals also need a real vacant bed.
export function populationRoom(w: WorldState) {
  const houses = homes(w);
  const beds = houses.reduce((n, h) => n + h.level + 2, 0);
  const upgraded = houses.filter(h => h.level >= 4 && (h.wear ?? 0) < 60).length;
  const food = Math.floor(Math.max(0, w.resources.food - 80) / 35);
  const land = Math.max(0, w.unlockedZones.length - 1);
  const bonus = w.era < 6 || w.crisis.active || w.society.rating < 35 ? 0 :
    Math.max(0, Math.min(4, land, Math.floor(upgraded / 3), beds - 26, food));
  const level = frontierLevel(w);
  const ready = level && !w.crisis.active && w.society.rating >= 35 && w.resources.food >= 55;
  const capacity = ready ? Math.max(26 + bonus, Math.min(tribeSizes[level].limit, beds)) : 26 + bonus;
  const ceiling = Math.min(capacity, populationCap(w));
  const reserved = w.incomingResidents ?? 0;
  const limit = Math.max(0, ceiling - reserved);
  const automatic = Math.max(0, Math.min(beds, ceiling) - reserved);
  // Preserve the pre-expansion allowance for litters. Never evict pets during a shortage.
  const petLimit = ready ? [14, 17, 20, 24][level] : BASE_PET_LIMIT + Math.floor(bonus / 2);
  // A tighter admission policy alone is not an incentive to move away.
  const housing = Math.max(0, Math.min(beds, capacity) - reserved);
  return { beds, limit, automatic, housing, petLimit };
}

export function residents(w: WorldState, b: Building) {
  return w.villagers.filter(v => v.homeId === b.id);
}

export function partnerOf(w: WorldState, v: Villager) {
  return v.partnerId ? w.villagers.find(o => o.id === v.partnerId && o.partnerId === v.id) : undefined;
}

// Old names are not unique across generations. Only migrate an unambiguous,
// reciprocal link. Retain deceased parents' display names in the almanac.
export function migrateKin(w: WorldState) {
  for (const v of w.villagers) {
    if (v.partnerName && !v.partnerId) {
      const options = w.villagers.filter(o => o !== v && o.name === v.partnerName && o.partnerName === v.name);
      if (options.length === 1 && w.villagers.filter(o => o.name === v.name).length === 1) {
        v.partnerId = options[0].id;
      }
    }
    v.parentIds ??= w.villagers.filter(o => o !== v && v.parents.includes(o.name) && o.children.includes(v.name)).map(o => o.id);
  }
  // Rebuild legacy generation numbers from surviving, identified kin.
  // Start with a fallback so a cyclic link in a visitor save cannot recurse.
  const ancestors = new Map(w.villagers.map(v => [v.id, v]));
  function generation(v: Villager): number {
    if (v.generation) return v.generation;
    v.generation = v.parents.length ? 2 : 1;
    for (const id of v.parentIds ?? []) {
      const parent = ancestors.get(id);
      if (parent && parent !== v) v.generation = Math.max(v.generation, generation(parent) + 1);
    }
    return v.generation;
  }
  for (const v of w.villagers) {
    generation(v);
    const partner = partnerOf(w, v);
    v.partnerId = partner?.id;
    v.partnerName = partner?.name ?? null;
  }
}

export function closeKin(a: Villager, b: Villager) {
  return a.id === b.id || a.parentIds?.includes(b.id) || b.parentIds?.includes(a.id) ||
    a.parents.includes(b.name) || b.parents.includes(a.name) || a.parents.some(n => b.parents.includes(n)) ||
    a.parentIds?.some(id => b.parentIds?.includes(id));
}

export function recordHome(b: Building, day: number, line: string) {
  b.homeHistory = [`第 ${day} 天 · ${line}`, ...(b.homeHistory ?? [])].slice(0, 5);
}

// Place whole families first. Maintain separate households when space permits,
// preserving settled addresses on ties. Only run at life and building events.
export function houseFamilies(w: WorldState) {
  const houses = homes(w);
  const groups: Villager[][] = [];
  const placed = new Set<string>();
  for (const v of w.villagers) {
    if (v.stage === 'child' || placed.has(v.id)) continue;
    const group = [v];
    const mate = partnerOf(w, v);
    if (mate && !placed.has(mate.id)) group.push(mate);
    const children = w.villagers.filter(c => c.stage === 'child' && !placed.has(c.id) &&
      group.some(parent => c.parentIds?.includes(parent.id)));
    group.push(...children);
    groups.push(group);
    for (const m of group) placed.add(m.id);
  }
  for (const v of w.villagers) if (!placed.has(v.id)) groups.push([v]);
  const count = new Map<string, number>();
  const assign = (group: Villager[], house?: Building) => {
    const moved = group.filter(v => v.homeId !== (house?.id ?? null));
    if (house) {
      count.set(house.id, (count.get(house.id) ?? 0) + group.length);
      if (moved.length) recordHome(house, w.dayCount, moved.map(v => v.name).join('、') + ' 搬入');
    }
    for (const v of moved) {
      v.homeId = house?.id ?? null;
      if (house) v.neighborhood = resolveNeighborhood(w, house.gx, house.gy);
    }
  };
  const place = (group: Villager[]) => {
    let best: Building | undefined;
    let bestScore = Infinity;
    for (const h of houses) {
      const n = count.get(h.id) ?? 0;
      if (n + group.length > h.level + 2) continue;
      const distance = Math.hypot(h.gx - group[0].gx, h.gy - group[0].gy);
      const score = n * 1000 - group.filter(v => v.homeId === h.id).length * 100 + distance;
      if (score < bestScore) {
        bestScore = score;
        best = h;
      }
    }
    if (best || group.length === 1) assign(group, best);
    else {
      // No single house fits. Keep one parent with a dependent when possible.
      if (group.length >= 3) {
        place([group[0], group[group.length - 1]]);
        place(group.slice(1, -1));
      } else for (const v of group) place([v]);
    }
  };
  // Residents with an address have priority over new arrivals.
  groups.sort((a,b) => b.length - a.length || Number(!!b[0].homeId) - Number(!!a[0].homeId));
  for (const group of groups) place(group);
  if (houses.length) w.terrainVersion++;
}

export function expectantCouple(w: WorldState) {
  for (const h of homes(w)) {
    const group = residents(w, h);
    if (group.length >= h.level + 2) continue;
    const eligible = (v: Villager) => v.stage === 'adult' && v.children.length < 2 && v.illness === 'none';
    for (const v of group) {
      const mate = partnerOf(w, v);
      if (mate && mate.homeId === h.id && eligible(v) && eligible(mate) && !closeKin(v, mate)) {
        return { parent: v, partner: mate, home: h };
      }
    }
  }
}

export function passPetsToFamily(w: WorldState, departed: Villager) {
  const family = w.villagers.filter(o => o.partnerId === departed.id || o.parentIds?.includes(departed.id));
  for (const pet of w.pets.filter(p => p.ownerId === departed.id)) {
    const next = family.find(o => o.petIds.length < 2);
    pet.ownerId = next?.id ?? null;
    pet.ownerName = next?.name ?? null;
    pet.status = next ? 'adopted' : 'stray';
    pet.roofId = undefined;
    pet.state = next ? 'follow' : 'wander';
    if (next && !next.petIds.includes(pet.id)) next.petIds.push(pet.id);
  }
}
