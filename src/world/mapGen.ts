import { newSociety } from './society';
import { freshCrisis } from './hazards';
import type {
  AccessoryKind,
  ArchStyle,
  BiomeType,
  Building,
  HairStyle,
  IslandZone,
  NeighborhoodId,
  OutfitStyle,
  Pet,
  PetCoat,
  PetSpecies,
  Tile,
  TimeMode,
  TribeId,
  Villager,
  VillagerAppearance,
  VillagerHobby,
  VillagerRole,
  VillagerTrait,
  Wildlife,
  WorldState,
} from './types';

export const GRID_W = 42;
export const GRID_H = 42;

const FAMILY_NAMES = ['林', '苏', '温', '青', '松', '沈', '白', '叶', '江', '云', '陆', '南'];
const GIVEN_NAMES = [
  '阿木',
  '溪',
  '小苔',
  '禾',
  '松果',
  '米粒',
  '云朵',
  '砚',
  '糯米',
  '星野',
  '露',
  '茶茶',
  '风',
  '栗子',
  '知秋',
  '月见',
  '清舟',
  '安',
  '青柠',
  '明川',
];

const TRAITS: VillagerTrait[] = ['勤劳', '细腻', '热心', '好奇', '勇敢', '浪漫', '顽强'];
const HOBBIES: VillagerHobby[] = ['fishing', 'music', 'painting', 'baking', 'stargazing', 'gardening'];

export function pickHobbyByName(name: string): VillagerHobby {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return HOBBIES[hash % HOBBIES.length];
}

const ROLE_COLORS: Record<VillagerRole, string[]> = {
  pioneer: ['#cf794b', '#c68d46', '#729457'],
  lumberjack: ['#4e7a56', '#7d6245', '#9d5e43'],
  farmer: ['#cf9b44', '#89a350', '#c77c4c'],
  miner: ['#5a6f87', '#6a6277', '#7b6a5b'],
  builder: ['#c4694c', '#b88243', '#557d78'],
  healer: ['#e2e7e4', '#80b5a4', '#d8ebe2'],
  guard: ['#8c4648', '#465d78', '#7a5248'],
  scholar: ['#526996', '#785d8f', '#3d707a'],
  engineer: ['#b97a3e', '#6f655d', '#9e623c'],
};

const HAIR_COLORS = ['#2f241f', '#4e3629', '#6e4c34', '#262933', '#7f5838'];
const SKIN_COLORS = ['#f6d4b7', '#efc6a5', '#e7b993', '#f9dec6'];

let uidSeq = 1;
export function nextId(prefix: string): string {
  uidSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidSeq}`;
}

export function getRealtimeHours(): number {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

export function formatClock(timeOfDay: number): string {
  const wrapped = ((timeOfDay % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function tileAt(world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>, gx: number, gy: number): Tile | null {
  const ix = Math.round(gx);
  const iy = Math.round(gy);
  if (ix < 0 || iy < 0 || ix >= world.gridW || iy >= world.gridH) return null;
  return world.tiles[iy * world.gridW + ix] ?? null;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function resolveNeighborhood(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>,
  gx: number,
  gy: number,
): NeighborhoodId {
  const t = tileAt(world, gx, gy);
  if (t?.frontier === 'east_grove' || t?.frontier === 'south_fields' || t?.frontier === 'cape_town') return t.frontier;
  if (t?.zone === 'east_farmland') return 'east_terrace';
  if (t?.zone === 'south_harbor') return 'south_watertown';
  if (t?.zone === 'north_highland' || t?.zone === 'sky_isle') return 'north_ridge';
  if (gx >= 20 || gy >= 22) return 'riverside_lane';
  return 'hearth_square';
}

const CAT_NAMES = ['团子', '煤球', '奶糖', '芝麻', '年糕', '布丁', '橘座', '雪球', '泡芙', '招财'];
const DOG_NAMES = ['豆包', '旺财', '可乐', '土豆', '肉松', '大黄', '栗子卷', '来福', '巴顿', '糯团'];
const CAT_COATS: PetCoat[] = ['orange_tabby', 'calico', 'tuxedo', 'cream_cat'];
const DOG_COATS: PetCoat[] = ['shiba', 'corgi', 'golden', 'spotted_dog'];
const PET_FAVS = ['晒太阳打盹', '追着蝴蝶跑', '在市集门口蹭鱼干', '趴在篝火边听八卦', '跟着主人过石桥'];

export function createPet(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>,
  gx: number,
  gy: number,
  opts?: {
    species?: PetSpecies;
    status?: 'stray' | 'adopted';
    ownerId?: string | null;
    ownerName?: string | null;
    existingNames?: Set<string>;
  },
): Pet {
  const species: PetSpecies = opts?.species ?? (Math.random() < 0.54 ? 'cat' : 'dog');
  const pool = species === 'cat' ? CAT_NAMES : DOG_NAMES;
  const used = opts?.existingNames ?? new Set<string>();
  const free = pool.filter((n) => !used.has(n));
  const name =
    free.length > 0
      ? free[Math.floor(Math.random() * free.length)]
      : `${pool[Math.floor(Math.random() * pool.length)]}${Math.floor(Math.random() * 9 + 1)}`;
  const coats = species === 'cat' ? CAT_COATS : DOG_COATS;
  const status = opts?.status ?? 'stray';

  return {
    id: nextId('pet'),
    age: 2 + Math.floor(Math.random() * 4),
    lifespan: 16 + Math.floor(Math.random() * 8),
    name,
    species,
    coat: coats[Math.floor(Math.random() * coats.length)],
    status,
    ownerId: opts?.ownerId ?? null,
    ownerName: opts?.ownerName ?? null,
    neighborhood: resolveNeighborhood(world, gx, gy),
    gx,
    gy,
    facing: Math.random() > 0.5 ? 1 : -1,
    state: status === 'adopted' ? 'follow' : 'wander',
    stateTimer: 2 + Math.random() * 3,
    targetGx: gx,
    targetGy: gy,
    affection: status === 'adopted' ? 80 : 18 + Math.floor(Math.random() * 20),
    mood: 82,
    favoriteThing: PET_FAVS[Math.floor(Math.random() * PET_FAVS.length)],
    bubble: { text: species === 'cat' ? '喵~🐾' : '汪!🐾', ttl: 3.0 },
    phase: Math.random() * Math.PI * 2,
  };
}

const HAIR_STYLES: HairStyle[] = ['short', 'bob', 'bun', 'twin_buns', 'long_wavy', 'ponytail', 'curly'];
const OUTFIT_STYLES: OutfitStyle[] = ['tunic', 'apron', 'cloak', 'vest', 'hanfu', 'overalls'];
const ACCESSORIES: AccessoryKind[] = ['none', 'scarf', 'glasses', 'flower_crown', 'beret', 'backpack', 'beard'];
const ACCENT_COLORS = ['#f0c56e', '#e57c73', '#7ec4cf', '#d699c2', '#8cc77e', '#f2e6cf', '#a292db'];

export function generateAppearance(
  name: string,
  role: VillagerRole,
  stage: Villager['stage'],
  seedHint = 0,
): VillagerAppearance {
  let h = (2166136261 ^ seedHint * 2654435761) >>> 0;
  const key = `${name}_${role}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const hairStyle: HairStyle =
    stage === 'child'
      ? h % 2 === 0
        ? 'twin_buns'
        : 'short'
      : HAIR_STYLES[(h + seedHint) % HAIR_STYLES.length];
  const outfitStyle: OutfitStyle =
    role === 'scholar'
      ? 'hanfu'
      : role === 'farmer' || role === 'builder'
        ? (h + seedHint) % 2 === 0
          ? 'overalls'
          : 'apron'
        : OUTFIT_STYLES[((h >>> 4) + seedHint) % OUTFIT_STYLES.length];
  let accessory: AccessoryKind = ACCESSORIES[((h >>> 8) + seedHint) % ACCESSORIES.length];
  if (stage === 'child' && accessory === 'beard') accessory = 'flower_crown';
  if (stage === 'elder' && h % 2 === 0) accessory = 'beard';

  return {
    hairStyle,
    outfitStyle,
    accessory,
    accentColor: ACCENT_COLORS[((h >>> 12) + seedHint) % ACCENT_COLORS.length],
    blush: (h & 1) === 0 || stage === 'child',
  };
}

export function createVillager(
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>,
  gx: number,
  gy: number,
  role: VillagerRole,
  existingNames: Set<string>,
  opts?: {
    stage?: Villager['stage'];
    familyName?: string;
    parents?: string[];
    tribeId?: TribeId;
  },
): Villager {
  const familyName = opts?.familyName ?? FAMILY_NAMES[Math.floor(Math.random() * FAMILY_NAMES.length)];
  let name = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    const given = GIVEN_NAMES[Math.floor(Math.random() * GIVEN_NAMES.length)];
    const candidate = given.length >= 2 ? given : `${familyName}${given}`;
    if (!existingNames.has(candidate)) {
      name = candidate;
      break;
    }
  }
  if (!name) {
    name = `${familyName}${GIVEN_NAMES[Math.floor(Math.random() * GIVEN_NAMES.length)]}${Math.floor(Math.random() * 9 + 1)}`;
  }

  const original = name;
  for (let i = 2; existingNames.has(name); i++) name = original + i;

  const stage = opts?.stage ?? 'adult';
  const palette = ROLE_COLORS[role];
  const tile = tileAt(world, gx, gy);
  const safeGx = tile && tile.terrain !== 'water' && tile.terrain !== 'sky_void' ? tile.gx : 17;
  const safeGy = tile && tile.terrain !== 'water' && tile.terrain !== 'sky_void' ? tile.gy : 18;

  const resolvedTribe: TribeId = opts?.tribeId ?? tile?.zone ?? 'heartland';

  return {
    id: nextId('vil'),
    generation: opts?.parents?.length ? 2 : 1,
    name,
    familyName,
    tribeId: resolvedTribe,
    neighborhood: resolveNeighborhood(world, safeGx, safeGy),
    petIds: [],
    role,
    trait: TRAITS[Math.floor(Math.random() * TRAITS.length)],
    hobby: pickHobbyByName(name),
    appearance: generateAppearance(name, role, stage),
    stage,
    ageDays: stage === 'child' ? 0 : stage === 'elder' ? 28 : 5 + Math.floor(Math.random() * 6),
    maxAgeDays: 34 + Math.floor(Math.random() * 14),
    health: 100,
    illness: 'none',
    illnessTimer: 0,
    skillXp: stage === 'elder' ? 110 : 10,
    gx: safeGx + (Math.random() - 0.5) * 0.3,
    gy: safeGy + (Math.random() - 0.5) * 0.3,
    facing: Math.random() > 0.5 ? 1 : -1,
    path: [],
    task: 'idle',
    taskTimer: 0.7 + Math.random() * 1.4,
    targetTile: null,
    targetBuildingId: null,
    targetEntityId: null,
    carrying: null,
    tunicColor: palette[Math.floor(Math.random() * palette.length)],
    hairColor: stage === 'elder' ? '#dcdde2' : HAIR_COLORS[Math.floor(Math.random() * HAIR_COLORS.length)],
    skinColor: SKIN_COLORS[Math.floor(Math.random() * SKIN_COLORS.length)],
    mood: 76 + Math.random() * 16,
    energy: 82 + Math.random() * 14,
    thought:
      stage === 'child'
        ? '外面的世界好大呀，我要去追蝴蝶！'
        : '风吹过山谷，感觉大家一起能把这里建成奇迹。',
    diary: [
      stage === 'child'
        ? `在微境呱呱坠地，开启了小小的人生旅程。`
        : `背着行囊来到微境河谷，决心在这里扎根生活。`,
    ],
    bubble: { text: stage === 'child' ? '哇呀!🌱' : '出发啦!', ttl: 3.0 },
    partnerName: null,
    parents: opts?.parents ?? [],
    children: [],
    friends: [],
    buildingsHelped: 0,
    resourcesGathered: 0,
    animPhase: Math.random() * Math.PI * 2,
    homeId: null,
  };
}

export function createWildlife(tiles: Tile[], gridW: number, gridH: number, biome: BiomeType): Wildlife[] {
  const list: Wildlife[] = [];

  for (let i = 0; i < 6; i++) {
    list.push({
      id: nextId('wf'),
      kind: 'bird',
      gx: Math.random() * gridW,
      gy: Math.random() * gridH,
      z: 3.6 + Math.random() * 1.8,
      vx: (Math.random() > 0.5 ? 1 : -1) * (1.1 + Math.random() * 0.7),
      vy: (Math.random() - 0.5) * 0.5,
      phase: Math.random() * Math.PI * 2,
      color: biome === 'alpine' ? '#eef4fa' : '#3a4654',
    });
  }

  for (let i = 0; i < 8; i++) {
    list.push({
      id: nextId('wf'),
      kind: 'butterfly',
      gx: 10 + Math.random() * 22,
      gy: 10 + Math.random() * 22,
      z: 0.9 + Math.random() * 0.4,
      vx: 0,
      vy: 0,
      phase: Math.random() * Math.PI * 2,
      color: biome === 'sakura' ? '#ffd2e0' : i % 2 === 0 ? '#ffe07d' : '#a8e4ff',
    });
  }

  for (let i = 0; i < 28; i++) {
    list.push({
      id: nextId('wf'),
      kind: 'firefly',
      gx: 6 + Math.random() * (gridW - 12),
      gy: 6 + Math.random() * (gridH - 12),
      z: 0.7 + Math.random() * 0.9,
      vx: 0,
      vy: 0,
      phase: Math.random() * Math.PI * 2,
      color: '#eaff94',
    });
  }

  const grassTiles = tiles.filter(
    (t) => t.unlocked && t.terrain === 'grass' && t.elevation === 1 && !t.resource && !t.buildingId,
  );
  for (let i = 0; i < 4 && grassTiles.length > 0; i++) {
    const pick = grassTiles[Math.floor(Math.random() * grassTiles.length)];
    list.push({
      id: nextId('wf'),
      kind: 'sheep',
      gx: pick.gx,
      gy: pick.gy,
      z: 0,
      vx: 0,
      vy: 0,
      phase: Math.random() * Math.PI * 2,
      color: '#faf6ee',
    });
  }

  const riverTiles = tiles.filter((t) => t.unlocked && t.terrain === 'water' && t.gy > 10 && t.gy < 30);
  if (riverTiles.length > 0) {
    const pick = riverTiles[Math.floor(riverTiles.length * 0.5)];
    list.push({
      id: nextId('wf'),
      kind: 'boat',
      gx: pick.gx,
      gy: pick.gy,
      z: 0,
      vx: 0,
      vy: 0.35,
      phase: 0,
      color: '#a36b42',
    });
    // Gliding river duck flocks & shimmering koi beneath bridges!
    for (let d = 0; d < 2; d++) {
      const rp = riverTiles[Math.floor(riverTiles.length * (0.28 + d * 0.42))];
      if (rp) {
        list.push({
          id: nextId('wf'),
          kind: 'duck',
          gx: rp.gx,
          gy: rp.gy,
          z: 0,
          vx: 0,
          vy: d % 2 === 0 ? 0.32 : -0.3,
          phase: d * 2.1,
          color: '#276b53',
        });
      }
    }
    for (let k = 0; k < 3; k++) {
      const rp = riverTiles[Math.floor(riverTiles.length * (0.2 + k * 0.28))];
      if (rp) {
        list.push({
          id: nextId('wf'),
          kind: 'koi',
          gx: rp.gx,
          gy: rp.gy,
          z: 0,
          vx: 0.14,
          vy: k % 2 === 0 ? 0.24 : -0.22,
          phase: k * 1.9,
          color: k % 2 === 0 ? '#e8683a' : '#f2b844',
        });
      }
    }
  }

  // Forest-edge sika deer that graze and alertly trot away when villagers approach
  const deerTiles = tiles.filter(
    (t) => t.unlocked && (t.terrain === 'forest_floor' || t.terrain === 'grass') && !t.buildingId && Math.hypot(t.gx - 11.5, t.gy - 16) < 6,
  );
  for (let i = 0; i < Math.min(2, deerTiles.length); i++) {
    const dtTile = deerTiles[Math.floor((i * 0.6 + 0.2) * deerTiles.length)];
    if (dtTile) {
      list.push({
        id: nextId('wf'),
        kind: 'deer',
        gx: dtTile.gx,
        gy: dtTile.gy,
        z: 0,
        vx: 0.2,
        vy: 0.15,
        phase: i * 2.4,
        color: '#b97b49',
      });
    }
  }

  // Farmyard chickens, woodland squirrels, and graceful riverside herons!
  for (let i = 0; i < 3 && grassTiles.length > 0; i++) {
    const pick = grassTiles[Math.floor(((i + 0.25) / 3) * grassTiles.length)];
    if (pick) {
      list.push({
        id: nextId('wf'),
        kind: 'chicken',
        gx: pick.gx,
        gy: pick.gy,
        z: 0,
        vx: 0.2,
        vy: -0.15,
        phase: i * 1.8,
        color: i === 1 ? '#e2a35b' : '#fbf6ea',
      });
    }
  }
  const forestTiles = tiles.filter((t) => t.unlocked && t.terrain === 'forest_floor' && !t.buildingId);
  for (let i = 0; i < Math.min(2, forestTiles.length); i++) {
    const ft = forestTiles[Math.floor(((i + 0.3) / 2) * forestTiles.length)];
    if (ft) {
      list.push({
        id: nextId('wf'),
        kind: 'squirrel',
        gx: ft.gx,
        gy: ft.gy,
        z: 0,
        vx: 0.35,
        vy: 0.2,
        phase: i * 2.2,
        color: '#b45f2c',
      });
    }
  }
  const sandTiles = tiles.filter((t) => t.unlocked && t.terrain === 'sand' && !t.buildingId && !t.resource);
  if (sandTiles.length > 0) {
    const ht = sandTiles[Math.floor(sandTiles.length * 0.45)];
    list.push({
      id: nextId('wf'),
      kind: 'heron',
      gx: ht.gx,
      gy: ht.gy,
      z: 0,
      vx: 0.08,
      vy: 0.06,
      phase: 0.9,
      color: '#ffffff',
    });
  }

  return list;
}

export function getUnlockedBounds(world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>): {
  minGx: number;
  maxGx: number;
  minGy: number;
  maxGy: number;
} {
  let minGx = world.gridW;
  let maxGx = 0;
  let minGy = world.gridH;
  let maxGy = 0;
  for (const t of world.tiles) {
    if (!t.unlocked || t.terrain === 'sky_void') continue;
    if (t.gx < minGx) minGx = t.gx;
    if (t.gx > maxGx) maxGx = t.gx;
    if (t.gy < minGy) minGy = t.gy;
    if (t.gy > maxGy) maxGy = t.gy;
  }
  if (minGx > maxGx) return { minGx: 8, maxGx: 32, minGy: 8, maxGy: 32 };
  return { minGx, maxGx, minGy, maxGy };
}

export interface CreateWorldOptions {
  tribeId?: string;
  tribeName?: string;
  tribeEmblem?: string;
  tribeColor?: string;
  tribeMotto?: string;
  archStyle?: ArchStyle;
}

export function createNewWorld(
  biome: BiomeType = 'meadow',
  timeMode: TimeMode = 'realtime',
  seed = Math.floor(Math.random() * 999999),
  opts?: CreateWorldOptions,
): WorldState {
  const rand = seededRand(seed);
  const tiles: Tile[] = [];

  // Multi-island archipelago layout inside a spacious 42x42 world:
  // - heartland: central-west fertile island (gx 8..24, gy 10..29) — unlocked at Era 1
  // - east_farmland: across main river (gx 25..36, gy 11..30) — unlocked in Era 2/3 when bridged
  // - south_harbor: southern coastal trade isle (gx 9..26, gy 30..39) — unlocked in Era 4
  // - north_highland: northern mineral & forest ridge (gx 9..28, gy 2..10) — unlocked in Era 3
  // - sky_isle: mystical floating upper-east isle (gx 31..39, gy 2..10) — rises in Era 6/7!
  const riverXForY = (gy: number): number => 24.5 + Math.sin(gy * 0.22 + (seed % 5)) * 1.4;
  const southChannelYForX = (gx: number): number => 29.8 + Math.sin(gx * 0.25) * 0.9;

  for (let gy = 0; gy < GRID_H; gy++) {
    const rX = riverXForY(gy);
    for (let gx = 0; gx < GRID_W; gx++) {
      const sY = southChannelYForX(gx);

      // Determine zone
      let zone: IslandZone = 'heartland';
      let isSkyVoid = false;

      const distSkyIsle = Math.hypot(gx - 35.5, gy - 5.8);
      if (gx >= 30 && gy <= 10) {
        zone = 'sky_isle';
        if (distSkyIsle > 4.6) isSkyVoid = true;
      } else if (gy < 10) {
        zone = 'north_highland';
        if (gx < 7 || gx > 29 || gy < 2) isSkyVoid = true;
      } else if (gy > sY + 0.8) {
        zone = 'south_harbor';
        if (gx < 8 || gx > 29 || gy > 39) isSkyVoid = true;
      } else if (gx > rX + 0.9) {
        zone = 'east_farmland';
        if (gx > 38 || gy < 11 || gy > 31) isSkyVoid = true;
      } else {
        zone = 'heartland';
        if (gx < 6 || gy < 10 || gy > 31) isSkyVoid = true;
      }

      // Each tribe starts on its own heartland island and expands organically across bridges as eras progress!
      const unlocked = zone === 'heartland';

      if (isSkyVoid) {
        tiles.push({
          gx,
          gy,
          zone,
          unlocked: false,
          elevation: 0,
          terrain: 'sky_void',
          roadLevel: 0,
          footTraffic: 0,
          bridge: false,
          bridgeMaterial: 'wood',
          protectedPark: false,
          resource: null,
          buildingId: null,
        });
        continue;
      }

      const distMainRiver = Math.abs(gx - rX);
      const distSouthChannel = Math.abs(gy - sY);

      let elevation = 1;
      let terrain: Tile['terrain'] = 'grass';
      let resource: Tile['resource'] = null;
      let protectedPark = false;

      if (zone === 'sky_isle') {
        elevation = distSkyIsle < 2.2 ? 4 : 3;
        terrain = distSkyIsle < 2.4 ? 'stone' : 'grass';
        if (rand() < 0.28) {
          resource = { type: 'tree', amount: 12, maxAmount: 12, growth: 1, variant: 1, burning: 0 };
        }
      } else if (
        (gy >= 10 && gy <= 32 && distMainRiver < 1.35) ||
        (gx >= 7 && gx <= 29 && distSouthChannel < 1.15)
      ) {
        elevation = 0;
        terrain = 'water';
      } else if (
        (gy >= 10 && gy <= 32 && distMainRiver < 2.15) ||
        (gx >= 7 && gx <= 29 && distSouthChannel < 1.95)
      ) {
        elevation = 1;
        terrain = 'sand';
      } else if (zone === 'north_highland') {
        elevation = gy < 5 ? 3 : 2;
        terrain = gx > 19 ? 'stone' : 'forest_floor';
        if (terrain === 'stone' && rand() < 0.34) {
          resource = { type: 'rock', amount: 16, maxAmount: 16, growth: 1, variant: Math.floor(rand() * 3), burning: 0 };
        } else if (terrain === 'forest_floor' && rand() < 0.52) {
          resource = { type: 'tree', amount: 12, maxAmount: 12, growth: 0.8 + rand() * 0.2, variant: 2, burning: 0 };
        }
      } else if (zone === 'east_farmland') {
        const bluff = Math.hypot(gx - 35, gy - 15);
        if (bluff < 4.2) {
          elevation = bluff < 2.2 ? 3 : 2;
          terrain = 'stone';
          if (rand() < 0.32) {
            resource = { type: 'rock', amount: 15, maxAmount: 15, growth: 1, variant: Math.floor(rand() * 3), burning: 0 };
          }
        } else {
          elevation = 1;
          terrain = 'grass';
          if (rand() < 0.16) {
            resource = { type: 'tree', amount: 10, maxAmount: 10, growth: 0.75 + rand() * 0.25, variant: Math.floor(rand() * 3), burning: 0 };
          } else if (rand() < 0.21) {
            resource = { type: 'herb', amount: 8, maxAmount: 8, growth: 1, variant: 0, burning: 0 };
          }
        }
      } else if (zone === 'south_harbor') {
        elevation = 1;
        terrain = gy > 36 ? 'sand' : 'grass';
        if (terrain === 'grass' && rand() < 0.15) {
          resource = { type: 'tree', amount: 10, maxAmount: 10, growth: 0.85, variant: Math.floor(rand() * 2), burning: 0 };
        }
      } else {
        // Heartland main island
        const westWood = Math.hypot(gx - 9.5, gy - 15.5);
        const parkCenter = Math.hypot(gx - 13.5, gy - 23.5);
        const villageCenter = Math.hypot(gx - 17, gy - 19);

        if (westWood < 4.8) {
          elevation = westWood < 2.2 ? 2 : 1;
          terrain = 'forest_floor';
          if (rand() < 0.58) {
            resource = { type: 'tree', amount: 10, maxAmount: 10, growth: 0.72 + rand() * 0.28, variant: Math.floor(rand() * 3), burning: 0 };
          } else if (rand() < 0.68) {
            resource = { type: 'herb', amount: 8, maxAmount: 8, growth: 1, variant: 0, burning: 0 };
          }
        } else if (parkCenter < 2.3) {
          // Protected scenic mini grove so the town never turns into ugly concrete!
          protectedPark = true;
          terrain = 'grass';
          if (rand() < 0.5) {
            resource = { type: 'tree', amount: 10, maxAmount: 10, growth: 0.9, variant: 1, burning: 0 };
          }
        } else if (villageCenter > 3.6) {
          const r = rand();
          if (r < 0.14) {
            resource = { type: 'tree', amount: 10, maxAmount: 10, growth: 0.7 + rand() * 0.3, variant: Math.floor(rand() * 3), burning: 0 };
          } else if (r < 0.2) {
            resource = { type: 'berry', amount: 7, maxAmount: 7, growth: 1, variant: Math.floor(rand() * 2), burning: 0 };
          } else if (r < 0.25) {
            resource = { type: 'herb', amount: 6, maxAmount: 6, growth: 1, variant: 0, burning: 0 };
          } else if (r < 0.29 && gy < 15) {
            resource = { type: 'rock', amount: 12, maxAmount: 12, growth: 1, variant: Math.floor(rand() * 3), burning: 0 };
          }
        }
      }

      tiles.push({
        gx,
        gy,
        zone,
        unlocked,
        elevation,
        terrain,
        roadLevel: 0,
        footTraffic: 0,
        bridge: false,
        bridgeMaterial: 'wood',
        protectedPark,
        resource,
        buildingId: null,
      });
    }
  }

  // Cut coves after generation so the random sequence in the settled valley
  // stays intact. Leave the river crossings and the eastern quarry connected.
  for (const t of tiles) {
    const { gx: x, gy: y, zone } = t;
    if (t.terrain === 'sky_void' || zone === 'sky_isle') continue;
    const wave = Math.sin(x * .89 + y * .46 + seed) * .7 + Math.sin(y * 1.04 - x * .24) * .55;
    const west = Math.max(0, 12 - x);
    const cut = zone === 'heartland'
      ? x < 6.6 + wave + Math.max(0, y-25) * .65 ||
        y < 10.1 + west * west * .13 + wave + Math.max(0, x - 20) * .6 ||
        y > 30 - west * .6 + wave
      : zone === 'east_farmland'
        ? x > 38 - Math.max(0, y-22) * .7 + wave || y < 11 + Math.abs(x - 32) * .42 + wave
        : zone === 'north_highland'
          ? y < 2.5 + (x-18)**2 * .032 + wave
          : y > 38.5 - (x-18)**2 * .042 + wave;
    if (!cut) continue;
    t.terrain = 'sky_void';
    t.elevation = 0;
    t.resource = null;
    t.protectedPark = false;
    t.unlocked = false;
  }

  // Starter heartland camp: campfire at (17, 19) + Lv.1 Thatch Hut at (15, 18)
  const buildings: Building[] = [];
  const campTile = tiles[19 * GRID_W + 17];
  const hutTile = tiles[18 * GRID_W + 15];
  campTile.resource = null;
  campTile.roadLevel = 1;
  hutTile.resource = null;

  const campfire: Building = {
    id: nextId('bld'),
    kind: 'campfire',
    gx: 17,
    gy: 19,
    level: 1,
    targetLevel: 1,
    progress: 1,
    variant: 0,
    builtDay: 1,
    builtBy: ['阿木', '林溪'],
    burning: 0,
    smokePhase: 0,
  };
  campTile.buildingId = campfire.id;
  buildings.push(campfire);

  const starterHut: Building = {
    id: nextId('bld'),
    kind: 'house',
    gx: 15,
    gy: 18,
    level: 1,
    targetLevel: 1,
    progress: 1,
    variant: 0,
    builtDay: 1,
    builtBy: ['阿木', '小苔'],
    burning: 0,
    smokePhase: 0.4,
  };
  hutTile.buildingId = starterHut.id;
  buildings.push(starterHut);

  // Connect starter hut & campfire with a gentle dirt footpath
  tiles[18 * GRID_W + 16].roadLevel = 1;
  tiles[19 * GRID_W + 16].roadLevel = 1;

  campfire.tribeId = 'heartland';
  starterHut.tribeId = 'heartland';

  // 5 diverse starter settlers
  const used = new Set<string>();
  const dummy = { tiles, gridW: GRID_W, gridH: GRID_H };
  const roles: VillagerRole[] = ['builder', 'lumberjack', 'farmer', 'healer', 'guard'];
  const coords = [
    [16, 19],
    [18, 18],
    [17, 20],
    [16, 20],
    [18, 20],
  ];
  const villagers = roles.map((role, i) => {
    const v = createVillager(dummy, coords[i][0], coords[i][1], role, used);
    used.add(v.name);
    // Guarantee every starter settler looks unmistakably distinct from day 1!
    v.appearance = {
      ...generateAppearance(v.name, role, v.stage, i + 1),
      hairStyle: HAIR_STYLES[i % HAIR_STYLES.length],
      outfitStyle: OUTFIT_STYLES[i % OUTFIT_STYLES.length],
    };
    if (i < starterHut.level + 2) v.homeId = starterHut.id;
    return v;
  });

  // Starter pets: 1 adopted cozy shiba dog + 2 neighborhood stray cats/dogs waiting to be befriended!
  const petNames = new Set<string>();
  const starterDog = createPet(dummy, 16.5, 19.3, {
    species: 'dog',
    status: 'adopted',
    ownerId: villagers[0].id,
    ownerName: villagers[0].name,
    existingNames: petNames,
  });
  petNames.add(starterDog.name);
  villagers[0].petIds.push(starterDog.id);

  const strayCat = createPet(dummy, 18.4, 20.5, {
    species: 'cat',
    status: 'stray',
    existingNames: petNames,
  });
  petNames.add(strayCat.name);

  const strayDog = createPet(dummy, 14.5, 21.2, {
    species: 'dog',
    status: 'stray',
    existingNames: petNames,
  });
  const pets: Pet[] = [starterDog, strayCat, strayDog];

  const timeOfDay = timeMode === 'realtime' ? getRealtimeHours() : 9.4;
  const tribeId = opts?.tribeId ?? 'tribe_qinglan';
  const tribeName = opts?.tribeName ?? '青岚河谷部落';
  const tribeEmblem = opts?.tribeEmblem ?? '🌿';
  const tribeColor = opts?.tribeColor ?? '#7ec96e';
  const tribeMotto = opts?.tribeMotto ?? '河谷篝火起，四季耕读生';
  const archStyle = opts?.archStyle ?? 'mixed';

  const world: WorldState = {
    crisis: freshCrisis(),
    society: newSociety(),
    petMemories: [],
    version: 3,
    seed,
    gridW: GRID_W,
    gridH: GRID_H,
    biome,
    archStyle,
    season: 'spring',
    seasonDay: 1,
    autoSeason: true,
    syncRealWeather: false,
    liveWeatherBadge: null,
    timeMode,
    timeOfDay,
    dayCount: 1,
    era: 1,
    unlockedZones: ['heartland'],
    tribeId,
    tribeName,
    tribeEmblem,
    tribeColor,
    tribeMotto,
    tribes: [],
    activeTribeId: 'heartland',
    ceremonies: [],
    weather: 'clear',
    weatherTimer: 45,
    rainbowTimer: 0,
    auroraIntensity: 0,
    festival: null,
    activeEvent: null,
    pendingDilemma: null,
    pomodoro: { active: false, remainingSec: 25 * 60, durationSec: 25 * 60, completedCount: 0 },
    resources: { wood: 16, stone: 6, food: 24, herbs: 6, crystal: 0 },
    tiles,
    buildings,
    villagers,
    pets,
    deceasedCount: 0,
    beasts: [],
    merchantShip: null,
    skyCrafts: [],
    wildlife: createWildlife(tiles, GRID_W, GRID_H, biome),
    particles: [],
    fireworks: [],
    meteors: [],
    shootingStars: [],
    history: [{ day: 1, pop: villagers.length, food: 24, wood: 16, stone: 6, buildings: buildings.length }],
    communityNews: [
      {
        id: nextId('news'),
        day: 1,
        season: 'spring',
        clock: formatClock(timeOfDay),
        neighborhood: 'hearth_square',
        category: 'pet',
        headline: `创刊头条：${villagers[0].name} 带着小狗「${starterDog.name}」在${tribeName}安家`,
        body: `今天老街口特别热闹，大家还发现两只可爱的流浪萌宠「${strayCat.name}」和「${strayDog.name}」在草坡附近溜达；而在群岛之外的广阔大世界里，还有更多风格迥异的独立部落正在同步演进！`,
        likes: 4,
      },
    ],
    postcards: [
      {
        id: nextId('mail'),
        day: 1,
        season: 'spring',
        senderName: villagers[0].name,
        senderRole: villagers[0].role,
        neighborhood: 'hearth_square',
        title: `来自${tribeName}的第一张手绘明信片`,
        message: `云端的守护者你好！我们在${tribeName}点燃了第一堆篝火，小狗「${starterDog.name}」一直在旁边摇尾巴。听说远方海雾之外还有其他部落各自发展，你也可以随时去大世界地图串门哦！`,
        stamp: tribeEmblem,
        accentColor: tribeColor,
        read: false,
      },
    ],
    relics: [],
    chronicle: [
      {
        id: nextId('chr'),
        day: 1,
        season: 'spring',
        clock: formatClock(timeOfDay),
        text: `春日初晓，${villagers.map((v) => v.name).join('、')} 在「${tribeName}」点燃篝火，开启了属于这座部落的新纪元。`,
        tone: 'milestone',
      },
    ],
    deityHarmony: 20,
    elapsed: 0,
    plannerTimer: 4,
    storyTimer: 16,
    newsTimer: 22,
    eventTimer: 28,
    postcardTimer: 46,
    dilemmaTimer: 32,
    terrainVersion: 1,
    lifePace: 'steady',
    lifeProgress: 0,
    ecologySeconds: 0,
    offlineSeconds: 0,
    wallpaperQuality: 'balanced',
    wallpaperFraming: 'overview',
    customWallpaperCamera: null,
    wallpaperCruise: false,
    shake: 0,
    flash: 0,
    lastSavedAt: Date.now(),
    selectedVillagerId: null,
    selectedBuildingId: null,
    selectedPetId: null,
    offlineReport: null,
  };

  return world;
}
