import { hydrateWorldFromJson, serializeWorld } from './persistence';
import type { WorldState } from './types';

export interface TerrariumBottleFile {
  format: 'tiny-terrarium-bottle';
  version: 1;
  townName: string;
  exportedAt: string;
  era: number;
  dayCount: number;
  population: number;
  worldJson: string;
}

export function createBottleBlob(world: WorldState, townName = '微境群岛'): Blob {
  const pkg: TerrariumBottleFile = {
    format: 'tiny-terrarium-bottle',
    version: 1,
    townName,
    exportedAt: new Date().toISOString(),
    era: world.era,
    dayCount: world.dayCount,
    population: world.villagers.length,
    worldJson: serializeWorld(world),
  };
  return new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
}

export function parseBottleText(text: string): { townName: string; world: WorldState } | null {
  try {
    const parsed = JSON.parse(text) as Partial<TerrariumBottleFile>;
    if (parsed.format === 'tiny-terrarium-bottle' && typeof parsed.worldJson === 'string') {
      if (parsed.version !== 1 || (parsed.townName !== undefined && typeof parsed.townName !== 'string')) return null;
      const world = hydrateWorldFromJson(parsed.worldJson);
      if (world) {
        return { townName: parsed.townName?.trim().slice(0, 48) || '远方旅人的小镇', world };
      }
    }
    // Raw single-world saves can be visited. Full realms use the restore flow.
    const direct = hydrateWorldFromJson(text);
    if (direct) {
      return { townName: '导入的微境世界', world: direct };
    }
    return null;
  } catch {
    return null;
  }
}

export function renameVillagerAndLinks(world: WorldState, villagerId: string, newName: string, honorTitle?: string): boolean {
  const trimmed = newName.trim().slice(0, 12);
  const v = world.villagers.find((m) => m.id === villagerId);
  if (!v || !trimmed || world.villagers.some(o => o !== v && o.name === trimmed)) return false;

  const oldName = v.name;
  v.name = trimmed;
  v.namedByPlayer = true;
  if (honorTitle !== undefined) {
    v.honorTitle = honorTitle.trim().slice(0, 10) || undefined;
  }

  if (oldName !== trimmed) {
    for (const other of world.villagers) {
      if (other.mentorId === v.id) other.mentorName = trimmed;
      if (other.partnerId === v.id || (!other.partnerId && other.partnerName === oldName)) other.partnerName = trimmed;
      other.friends = other.friends.map((n) => (n === oldName ? trimmed : n));
      other.parents = other.parents.map((n) => (n === oldName ? trimmed : n));
      other.children = other.children.map((n) => (n === oldName ? trimmed : n));
    }
    for (const b of world.buildings) {
      b.builtBy = b.builtBy.map((n) => (n === oldName ? trimmed : n));
    }
    for (const p of world.pets) {
      if (p.ownerId === v.id || (!p.ownerId && p.ownerName === oldName)) p.ownerName = trimmed;
    }
  }
  return true;
}
