import { buildRiverBridge, placeProject, unlockIslandZone } from './civilization';
import { createNewWorld, createVillager, tileAt } from './mapGen';
import { DEFAULT_TRIBE_BLUEPRINTS, summarizeWorldSlot, type RealmState } from './realm';
import { rebuildSkyCrafts } from './persistence';
import type { Building, BuildingKind, VillagerRole, WorldState } from './types';

// A playable reference composition using the real simulation, never a separate renderer.
type Plot = [BuildingKind, number, number, Building['level']];
const villages: Record<string, Plot[]> = {
  tribe_qinglan: [
    ['house', 18, 15, 4], ['house', 20, 20, 2], ['house', 17, 23, 5],
    ['house', 21, 14, 3], ['house', 30, 21, 5], ['house', 28, 15, 2],
    ['market', 20, 17, 1], ['clinic', 13, 20, 1], ['lumber_camp', 12, 15, 1],
    ['clocktower', 15, 13, 1], ['storehouse', 29, 18, 1], ['fountain', 20, 23, 1],
  ],
  tribe_yingxue: [
    ['market', 21, 18, 1], ['house', 19, 20, 3], ['house', 21, 15, 4],
    ['house', 15, 22, 5], ['house', 20, 24, 2], ['house', 27, 15, 5],
    ['clinic', 18, 13, 1], ['watchtower', 26, 19, 1], ['library', 16, 15, 1],
    ['fountain', 18, 17, 1], ['lantern', 20, 21, 1], ['lantern', 27, 17, 1],
  ],
  tribe_lindong: [
    ['house', 15, 14, 6], ['house', 18, 17, 2], ['house', 20, 22, 5],
    ['market', 15, 21, 1], ['house', 19, 13, 4], ['house', 27, 20, 3],
    ['lumber_camp', 12, 18, 1], ['clocktower', 20, 16, 1], ['fountain', 17, 23, 1],
    ['lantern', 18, 21, 1], ['library', 21, 19, 1],
  ],
  tribe_chitong: [
    ['market', 17, 22, 1], ['house', 17, 15, 3], ['house', 20, 19, 5],
    ['house', 20, 23, 6], ['house', 27, 17, 4], ['house', 30, 21, 5],
    ['steam_works', 21, 14, 1], ['quarry', 34, 15, 1], ['clocktower', 18, 12, 1],
    ['library', 15, 15, 1], ['balloon_port', 29, 14, 1], ['fountain', 20, 17, 1],
    ['storehouse', 29, 18, 1], ['observatory', 28, 23, 1],
  ],
  tribe_xingqiong: [
    ['house', 18, 16, 3], ['house', 21, 18, 5], ['house', 28, 15, 5],
    ['market', 28, 18, 1], ['clinic', 31, 15, 1], ['library', 21, 14, 1],
    ['fountain', 19, 20, 1], ['clocktower', 31, 13, 1], ['balloon_port', 27, 20, 1],
    ['observatory', 34, 5, 1], ['sky_wonder', 36, 7, 4], ['house', 37, 5, 6],
    ['lantern', 34, 7, 1], ['lantern', 27, 16, 1],
  ],
  tribe_tongzhou: [
    ['house', 16, 15, 6], ['house', 20, 15, 6], ['house', 15, 22, 4],
    ['house', 21, 20, 5], ['house', 27, 15, 5], ['house', 30, 19, 4],
    ['house', 14, 15, 2],
    ['market', 19, 18, 1],      // 湾里 · 王府井奥莱
    ['clinic', 14, 18, 1],      // 太医院东区
    ['clocktower', 18, 13, 1],  // 燃灯佛舍利塔
    ['library', 29, 17, 1],     // 北京城市图书馆
    ['observatory', 31, 21, 1], // 大运河博物馆
    ['steam_works', 28, 22, 1], // 北京艺术中心（文化粮仓）
    ['fountain', 18, 21, 1],    // 运河文化广场
    ['sky_wonder', 36, 7, 4],   // 北京环球影城
    ['lantern', 27, 18, 1],
  ],
};
const roles: VillagerRole[] = ['scholar', 'miner', 'engineer', 'pioneer', 'healer', 'farmer', 'lumberjack', 'builder', 'guard'];

function makeVillage(blueprint: typeof DEFAULT_TRIBE_BLUEPRINTS[number]): WorldState {
  const w = createNewWorld(blueprint.biome, 'cycle', 120 + 5 * DEFAULT_TRIBE_BLUEPRINTS.indexOf(blueprint), {
    tribeId: blueprint.id, tribeName: blueprint.name, tribeColor: blueprint.color,
    tribeEmblem: blueprint.emblem, tribeMotto: blueprint.motto, archStyle: blueprint.archStyle,
  });
  const sky = w.tribeId === 'tribe_xingqiong';
  const tongzhou = w.tribeId === 'tribe_tongzhou';
  const copper = w.tribeId === 'tribe_chitong';
  w.era = sky || tongzhou ? 7 : copper ? 6 : 4;
  w.dayCount = 18;
  w.timeOfDay = sky ? 21 : tongzhou ? 15.8 : copper ? 16.5 : w.biome === 'sakura' ? 17.8 : 8.2;
  w.season = w.biome === 'alpine' ? 'winter' : copper || tongzhou ? 'autumn' : 'spring';
  buildRiverBridge(w);
  if (sky || tongzhou) unlockIslandZone(w, 'sky_isle');
  if (w.tribeId === 'tribe_yingxue' || w.biome === 'alpine') w.weather = 'rain';
  const bank = w.tiles.find(t => t.gy === 20 && t.zone === 'east_farmland' && t.unlocked &&
    t.terrain !== 'water' && tileAt(w, t.gx-1, t.gy)?.terrain === 'water')!;
  const plots: Plot[] = [
    ...villages[w.tribeId], ['farm', 31, 18, 1], ['farm', 32, 20, 1], ['dock', 22, 25, 1],
    ['lantern', 22, 17, 1], ['windmill', bank.gx, w.tribeId === 'tribe_yingxue' ? 23 : bank.gy, 1],
  ];
  for (const [kind, x, y, level] of plots) {
    const tile = tileAt(w, x, y);
    if (!tile?.unlocked || tile.terrain === 'water' || tile.buildingId) {
      throw new Error(`Invalid showcase plot ${w.tribeId} ${kind} (${x}, ${y})`);
    }
    const b = placeProject(w, kind, x, y);
    b.level = b.targetLevel = level;
    b.progress = 1;
    b.builtBy = [w.villagers[0].name];
    b.variant = (x * 3 + y) % 4;
    if (kind === 'windmill' && w.tribeId === 'tribe_qinglan') b.millDrive = 'water';
  }
  for (const t of w.tiles) {
    const inFront = w.buildings.some(b => {
      const dx = t.gx - b.gx, dy = t.gy - b.gy;
      return dx + dy >= 0 && dx + dy <= 5 && Math.abs(dx - dy) <= 1;
    });
    if (t.roadLevel || t.buildingId || (inFront && t.resource?.type === 'tree')) t.resource = null;
    if (t.buildingId || t.roadLevel || !t.unlocked || t.terrain !== 'grass' || t.resource) continue;
    if (!inFront && (t.gx * 19 + t.gy * 7 + w.seed) % 8 < 2) {
      t.resource = { type: 'tree', amount: 10, maxAmount: 10, growth: 1, variant: t.gx % 3, burning: 0 };
    } else if ((t.gx * 7 + t.gy) % 5 === 2) t.protectedPark = true;
  }
  const names = new Set(w.villagers.map(v => v.name));
  const houses = w.buildings.filter(b => b.kind === 'house');
  const streets = w.tiles.filter(t => t.roadLevel && !t.buildingId && t.unlocked && !t.bridge);
  roles.forEach((role, i) => {
    const t = streets[Math.floor((i + 0.5) * streets.length / roles.length)];
    const v = createVillager(w, t.gx, t.gy, role, names);
    names.add(v.name);
    v.homeId = houses[(i + 1) % houses.length].id;
    w.villagers.push(v);
  });
  w.skyCrafts = rebuildSkyCrafts(w);
  w.plannerTimer = 45;
  return w;
}

export function createShowcase(scene: string) {
  const worlds = DEFAULT_TRIBE_BLUEPRINTS.map(makeVillage);
  const activeWorld = worlds.find(w => w.tribeId === 'tribe_' + scene) ?? worlds[0];
  const realm: RealmState = {
    version: 4, activeTribeId: activeWorld.tribeId,
    tribes: worlds.map((w, i) => summarizeWorldSlot(w, DEFAULT_TRIBE_BLUEPRINTS[i].mapX, DEFAULT_TRIBE_BLUEPRINTS[i].mapY)),
  };
  return { activeWorld, realm };
}
