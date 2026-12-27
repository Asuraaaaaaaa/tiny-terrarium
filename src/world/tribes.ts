import { createVillager, nextId, tileAt } from './mapGen';
import { addChronicle } from './storyteller';
import {
  ERA_METADATA,
  type ArchStyle,
  type Building,
  type BuildingKind,
  type EraId,
  type TribeId,
  type TribeState,
  type VillagerRole,
  type WorldState,
} from './types';

export const TRIBE_SPECS: Record<
  TribeId,
  {
    name: string;
    emblem: string;
    color: string;
    archStyle: ArchStyle;
    centerGx: number;
    centerGy: number;
    motto: string;
    minInitEra: EraId;
    maxInitEra: EraId;
  }
> = {
  heartland: {
    name: '青岚部落',
    emblem: '🌿',
    color: '#7ec96e',
    archStyle: 'mixed',
    centerGx: 17,
    centerGy: 19,
    motto: '河谷篝火起，四季耕读生',
    minInitEra: 1,
    maxInitEra: 3,
  },
  east_farmland: {
    name: '风车部落',
    emblem: '🌾',
    color: '#e5b85c',
    archStyle: 'nordic',
    centerGx: 31,
    centerGy: 21,
    motto: '麦浪千重暖，北欧木构风',
    minInitEra: 1,
    maxInitEra: 4,
  },
  south_harbor: {
    name: '云水部落',
    emblem: '🏮',
    color: '#6ec4e0',
    archStyle: 'oriental',
    centerGx: 18,
    centerGy: 34,
    motto: '飞檐映画舫，南港商帆忙',
    minInitEra: 2,
    maxInitEra: 5,
  },
  north_highland: {
    name: '苍岩部落',
    emblem: '⚙️',
    color: '#b49ee8',
    archStyle: 'euro',
    centerGx: 18,
    centerGy: 6,
    motto: '松风绕矿崖，蒸汽齿轮鸣',
    minInitEra: 2,
    maxInitEra: 5,
  },
  sky_isle: {
    name: '星穹隐族',
    emblem: '✨',
    color: '#ff9ec2',
    archStyle: 'euro',
    centerGx: 35,
    centerGy: 6,
    motto: '浮空揽星河，云端筑奇观',
    minInitEra: 1,
    maxInitEra: 6,
  },
};

export const ALL_TRIBE_IDS: TribeId[] = [
  'heartland',
  'east_farmland',
  'south_harbor',
  'north_highland',
  'sky_isle',
];

function randRangeInt(min: number, max: number, rand: () => number): number {
  return min + Math.floor(rand() * (max - min + 1));
}

export function createInitialTribes(rand: () => number): TribeState[] {
  return ALL_TRIBE_IDS.map((id) => {
    const spec = TRIBE_SPECS[id];
    const era = randRangeInt(spec.minInitEra, spec.maxInitEra, rand) as EraId;
    return {
      id,
      name: spec.name,
      emblem: spec.emblem,
      color: spec.color,
      archStyle: spec.archStyle,
      era,
      centerGx: spec.centerGx,
      centerGy: spec.centerGy,
      motto: spec.motto,
      growthRate: 0.72 + rand() * 0.75,
      resources: {
        wood: 16 + era * 8,
        stone: 8 + era * 6,
        food: 24 + era * 6,
        herbs: 6 + era * 2,
        crystal: era >= 5 ? 6 : 0,
      },
    };
  });
}

function findTribeSpot(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH' | 'buildings'>,
  tribe: TribeState,
  minDist = 2.0,
): { gx: number; gy: number } | null {
  const candidates: Array<{ gx: number; gy: number; dist: number }> = [];
  for (const t of world.tiles) {
    if (!t.unlocked || t.zone !== tribe.id) continue;
    if (t.terrain === 'water' || t.terrain === 'sky_void' || t.buildingId || t.protectedPark) continue;
    if (world.buildings.some((b) => Math.hypot(b.gx - t.gx, b.gy - t.gy) < minDist)) continue;
    candidates.push({ gx: t.gx, gy: t.gy, dist: Math.hypot(t.gx - tribe.centerGx, t.gy - tribe.centerGy) });
  }
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0] ? { gx: candidates[0].gx, gy: candidates[0].gy } : null;
}

function placeSeededBuilding(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH' | 'buildings'>,
  tribe: TribeState,
  kind: BuildingKind,
  level: Building['level'],
): Building | null {
  const spot = findTribeSpot(world, tribe, kind === 'sky_wonder' ? 1.5 : 2.1);
  if (!spot) return null;
  const t = tileAt(world, spot.gx, spot.gy);
  if (!t) return null;
  t.resource = null;
  if (kind === 'farm') t.terrain = 'farmland';
  const b: Building = {
    id: nextId('bld'),
    tribeId: tribe.id,
    kind,
    gx: spot.gx,
    gy: spot.gy,
    level,
    targetLevel: level,
    progress: 1,
    variant: Math.floor(Math.random() * 4),
    builtDay: 1,
    builtBy: [tribe.name],
    burning: 0,
    smokePhase: Math.random() * Math.PI * 2,
  };
  t.buildingId = b.id;
  t.roadLevel = tribe.era >= 3 ? 2 : 1;
  world.buildings.push(b);
  return b;
}

// Seed each non-heartland tribe with buildings & settlers matching its random starting era!
export function seedOuterTribes(world: WorldState, usedNames: Set<string>): void {
  for (const tribe of world.tribes) {
    if (tribe.id === 'heartland') {
      // Heartland already has starter campfire & house; upgrade/add slightly if random era > 1
      if (tribe.era >= 2) {
        placeSeededBuilding(world, tribe, 'farm', 1);
        placeSeededBuilding(world, tribe, 'house', 2);
      }
      if (tribe.era >= 3) {
        placeSeededBuilding(world, tribe, 'clinic', 1);
        placeSeededBuilding(world, tribe, 'market', 1);
      }
      continue;
    }

    // Starter center structure per tribe
    placeSeededBuilding(world, tribe, tribe.id === 'sky_isle' ? 'observatory' : 'campfire', 1);

    // Houses scaled to tribe's random starting era!
    const houseLv = Math.min(6, Math.max(1, tribe.era)) as Building['level'];
    const houseCount = tribe.id === 'sky_isle' ? 1 : Math.min(3, 1 + Math.floor(tribe.era / 2));
    const homes: Building[] = [];
    for (let i = 0; i < houseCount; i++) {
      const lv = Math.max(1, houseLv - (i % 2)) as Building['level'];
      const h = placeSeededBuilding(world, tribe, 'house', lv);
      if (h) homes.push(h);
    }

    // Cultural signature landmarks based on tribe & random era!
    if (tribe.id === 'east_farmland') {
      placeSeededBuilding(world, tribe, 'farm', 1);
      if (tribe.era >= 2) placeSeededBuilding(world, tribe, 'windmill', 1);
      if (tribe.era >= 4) placeSeededBuilding(world, tribe, 'fountain', 1);
    } else if (tribe.id === 'south_harbor') {
      placeSeededBuilding(world, tribe, 'market', 1);
      if (tribe.era >= 3) placeSeededBuilding(world, tribe, 'lantern', 1);
      if (tribe.era >= 4) placeSeededBuilding(world, tribe, 'library', 1);
    } else if (tribe.id === 'north_highland') {
      placeSeededBuilding(world, tribe, 'quarry', 1);
      if (tribe.era >= 3) placeSeededBuilding(world, tribe, 'watchtower', 1);
      if (tribe.era >= 5) placeSeededBuilding(world, tribe, 'steam_works', 1);
    } else if (tribe.id === 'sky_isle') {
      if (tribe.era >= 4) {
        placeSeededBuilding(world, tribe, 'sky_wonder', Math.min(4, tribe.era - 2) as Building['level']);
      }
    }

    // 2~3 unique settlers belonging to this tribe!
    const settlerCount = tribe.id === 'sky_isle' ? 2 : 3;
    const rolePool: VillagerRole[] =
      tribe.id === 'north_highland'
        ? ['miner', 'engineer', 'guard']
        : tribe.id === 'south_harbor'
          ? ['scholar', 'builder', 'healer']
          : tribe.id === 'east_farmland'
            ? ['farmer', 'builder', 'lumberjack']
            : ['scholar', 'engineer'];

    for (let i = 0; i < settlerCount; i++) {
      const spot = findTribeSpot(world, tribe, 0.4) ?? { gx: tribe.centerGx, gy: tribe.centerGy };
      const v = createVillager(world, spot.gx, spot.gy, rolePool[i % rolePool.length], usedNames, {
        tribeId: tribe.id,
      });
      usedNames.add(v.name);
      if (homes[i % homes.length]) v.homeId = homes[i % homes.length].id;
      world.villagers.push(v);
    }
  }

  // Sync top-level world.era to highest tribe era
  const maxEra = world.tribes.reduce<number>((m, t) => Math.max(m, t.era), 1) as EraId;
  world.era = maxEra;
}

// Independent per-tribe autonomous evolution tick!
export function stepTribesAutonomously(world: WorldState): void {
  for (const tribe of world.tribes) {
    // Each tribe gathers & grows at its own random growthRate
    tribe.resources.wood = Math.min(200, tribe.resources.wood + 2.2 * tribe.growthRate);
    tribe.resources.stone = Math.min(200, tribe.resources.stone + 1.5 * tribe.growthRate);
    tribe.resources.food = Math.min(200, tribe.resources.food + 2.0 * tribe.growthRate);

    const tribeBuildings = world.buildings.filter((b) => (b.tribeId ?? 'heartland') === tribe.id);
    const activeCount = tribeBuildings.filter((b) => b.progress < 1).length;
    if (activeCount >= 1) continue;

    // Occasionally upgrade a tribe house or add a new landmark autonomously!
    if (Math.random() > 0.36 * tribe.growthRate) continue;

    const houses = tribeBuildings.filter((b) => b.kind === 'house' && b.progress >= 1);
    const upgradable = houses.find((h) => h.level < Math.min(6, tribe.era + 1));
    if (upgradable && tribe.resources.wood >= 12 && tribe.resources.stone >= 8) {
      tribe.resources.wood -= 12;
      tribe.resources.stone -= 8;
      upgradable.targetLevel = Math.min(6, upgradable.level + 1) as Building['level'];
      upgradable.progress = 0.15;
      continue;
    }

    if (tribeBuildings.length < (tribe.id === 'sky_isle' ? 4 : 9) && tribe.resources.wood >= 14) {
      const spot = findTribeSpot(world, tribe, 2.2);
      if (spot) {
        const pool: BuildingKind[] =
          tribe.id === 'south_harbor'
            ? ['house', 'lantern', 'market', 'library']
            : tribe.id === 'north_highland'
              ? ['house', 'watchtower', 'steam_works', 'clocktower']
              : tribe.id === 'east_farmland'
                ? ['house', 'farm', 'windmill', 'fountain']
                : tribe.id === 'sky_isle'
                  ? ['house', 'observatory', 'sky_wonder']
                  : ['house', 'farm', 'clinic', 'market'];
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const t = tileAt(world, spot.gx, spot.gy);
        if (t) {
          tribe.resources.wood -= 12;
          t.resource = null;
          if (kind === 'farm') t.terrain = 'farmland';
          const b: Building = {
            id: nextId('bld'),
            tribeId: tribe.id,
            kind,
            gx: spot.gx,
            gy: spot.gy,
            level: 1,
            targetLevel: 1,
            progress: 0.12,
            variant: Math.floor(Math.random() * 4),
            builtDay: world.dayCount,
            builtBy: [],
            burning: 0,
            smokePhase: 0,
          };
          t.buildingId = b.id;
          world.buildings.push(b);
          world.terrainVersion += 1;
        }
      }
    }

    // Advance tribe's independent era!
    const doneHouses = houses.length;
    const maxLv = houses.reduce((m, h) => Math.max(m, h.level), 1);
    let nextEra = tribe.era;
    if (tribe.era === 1 && doneHouses >= 2) nextEra = 2;
    else if (tribe.era === 2 && maxLv >= 2 && tribeBuildings.length >= 4) nextEra = 3;
    else if (tribe.era === 3 && maxLv >= 3 && tribeBuildings.length >= 5) nextEra = 4;
    else if (tribe.era === 4 && maxLv >= 4) nextEra = 5;
    else if (tribe.era === 5 && maxLv >= 5) nextEra = 6;
    else if (tribe.era === 6 && maxLv >= 6) nextEra = 7;

    if (nextEra > tribe.era) {
      tribe.era = nextEra;
      if (nextEra > world.era) world.era = nextEra;
      addChronicle(
        world,
        `${tribe.emblem} 「${tribe.name}」独立演进迈入时代 ${nextEra}「${ERA_METADATA[nextEra].name}」！`,
        'milestone',
      );
    }
  }
}

export function getTribeAtGrid(world: WorldState, gx: number, gy: number): TribeState {
  const t = tileAt(world, gx, gy);
  if (t) {
    const found = world.tribes.find((tr) => tr.id === t.zone);
    if (found) return found;
  }
  // Fallback to closest tribe center
  let best = world.tribes[0];
  let bestD = Infinity;
  for (const tr of world.tribes) {
    const d = Math.hypot(tr.centerGx - gx, tr.centerGy - gy);
    if (d < bestD) {
      bestD = d;
      best = tr;
    }
  }
  return best;
}
