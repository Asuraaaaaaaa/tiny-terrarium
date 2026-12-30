import { restoreFooting } from './footing';
import { advanceConditions, cropStage, tendPlot } from './seasons';
import { pairedPace, scheduleOuting, checkVisit, wetWeather } from './outings';
import { entrance, finishDuty, returnForDusk, startDuty } from './eraLife';
import { localEra, toolSpeed } from './evolution';
import { extensions, frontierLevel } from './frontier';
import { startTownVisit } from './town';
import { tickCrisis } from './crisis';
import { atBridge, hazards, production, workSuspended } from './hazards';
import { advanceMiracle, triggerQuickMiracle } from './miracles';
import { lifeTicks } from './lifeClock';
import { houseFamilies, populationRoom } from './households';
import { capacity, deposit } from './resources';
import { fishingSide, startEvening } from './rituals';
import { finishConstruction } from './houses';
import { soundEngine } from '../engine/sound';
import {
  buildingDisplayName,
  evaluateEraProgress,
  planNextCivilizationStep,
} from './civilization';
import { updateCeremonies } from './ceremonies';
import { generateCommunityGossip } from './communityNews';
import { maybeSpawnDilemma, resolveDilemma } from './dilemmas';
import {
  completeHobbySession,
  findHobbyDestination,
  startCommunityEvent,
  updateCommunityEvent,
} from './eventsAndHobbies';
import { createVillager, getRealtimeHours, resolveNeighborhood, tileAt } from './mapGen';
import { findPath, isWalkable, reserved, routeTo } from './pathfinding';
import { rebuildSkyCrafts } from './persistence';
import { petAnimalByUser, updatePets } from './pets';
import { discoverRelic, sendPostcardFromWorld } from './postoffice';
import {
  addChronicle,
  advanceDayAndSeason,
  processLifeCycleDay,
  appendDiary,
  clearExpiredFestivals,
  healVillager,
  runStorytellerBeat,
} from './storyteller';
import type { ResourceKey, Tile, ToolType, Villager, WorldState } from './types';

const TRIBE_CHAT_SNIPPETS: Record<string, Array<[string, string]>> = {
  tribe_yingxue: [
    ['今晚去画舫听水声吗?', '好呀，顺路看桥头红灯!'],
    ['樱花落满青石巷啦', '风一吹像下粉雪一样🌸'],
  ],
  tribe_lindong: [
    ['昨晚的极光好绚丽!', '雪地脚印都被映成淡绿啦'],
    ['壁炉烤了热苹果派', '快进屋暖暖手吧🔥'],
  ],
  tribe_chitong: [
    ['铁轨转盘刚上完油⚙️', '难怪矿车今天跑得飞快!'],
    ['明轮蒸汽船进港啦', '去码头看看新到的铜材!'],
  ],
  tribe_xingqiong: [
    ['今天的云海像棉花糖☁️', '乘飞舟兜一圈肯定超爽!'],
    ['观星台测到新星轨啦', '今夜圣殿一定会更亮✨'],
  ],
};

const CHAT_SNIPPETS: Array<[string, string]> = [
  ['听说明年还要扩建东岸', '一起攒够砖石吧!'],
  ['昨晚看见野狼的眼睛了', '幸好有护卫在镇口巡逻'],
  ['医馆熬的草药真暖胃', '冬天不怕受凉啦'],
  ['你看天上的热气球!', '真想坐上去看看浮空岛'],
  ['商船带来好多星辉水晶', '今晚广场一定很热闹'],
  ['这一季的枫叶真好看', '走，去河边石桥吹吹风'],
];

const MAX_PARTICLES = 280;

function spawnParticle(
  world: WorldState,
  p: Omit<WorldState['particles'][number], 'life'> & { life?: number },
): void {
  if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
  world.particles.push({ ...p, life: p.life ?? p.maxLife });
}

export function isNightHour(h: number): boolean {
  return h >= 20.5 || h < 5.5;
}

function findNearestResourceTile(
  world: WorldState,
  gx: number,
  gy: number,
  types: Array<'tree' | 'berry' | 'rock' | 'herb'>,
): Tile | null {
  let best: Tile | null = null;
  let bestDist = Infinity;
  for (const t of resourceTiles(world)) {
    if (!t.unlocked || !t.resource || t.buildingId) continue;
    if (t.protectedPark && t.resource.type === 'tree') continue;
    if (!types.includes(t.resource.type)) continue;
    if (t.resource.type === 'tree' && (t.resource.growth < 0.65 || t.resource.burning > 0)) continue;
    const d = Math.hypot(t.gx - gx, t.gy - gy);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

function sendDelivery(w: WorldState, v: Villager) {
  // Prefer a nearby warehouse. Use the campfire when roads to the depot
  // are cut. No cargo is consumed until we reach a real entrance.
  const depots = w.buildings.filter(b => b.progress >= 1 && !b.burning &&
    (b.kind === 'storehouse' || b.kind === 'campfire'));
  depots.sort((a,b) => Number(a.kind === 'campfire') - Number(b.kind === 'campfire') ||
    Math.hypot(a.gx-v.gx,a.gy-v.gy) - Math.hypot(b.gx-v.gx,b.gy-v.gy));
  for (const depot of depots) {
    const route = entrance(w,v,depot,'delivery');
    if (!route) continue;
    v.path = route;
    v.targetBuildingId = depot.id;
    v.task = 'deliver';
    return;
  }
  v.task = 'idle';
  v.taskTimer = 4;
}

function findAdjacentWalkable(world: WorldState, gx: number, gy: number): { gx: number; gy: number } {
  const offsets = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  let fallback;
  for (const [dx, dy] of offsets) {
    const t = tileAt(world, gx + dx, gy + dy);
    if (!t || !isWalkable(t)) continue;
    if (!reserved(world,undefined,t)) return { gx:t.gx, gy:t.gy };
    fallback ??= t;
  }
  return fallback ? {gx:fallback.gx,gy:fallback.gy} : {gx,gy};
}

function assignWalkTo(world: WorldState, v: Villager, goalGx: number, goalGy: number): void {
  v.path = findPath(world, v.gx, v.gy, goalGx, goalGy, null);
}

// Only monitor active trips. A worker standing at a job or a social visit
// must not be treated as a stuck walker.
const walking = new WeakMap<Villager, { x: number; y: number; since: number }>();
function stalledWalker(w: WorldState, v: Villager) {
  const last = walking.get(v);
  if (!last || Math.abs(last.x - v.gx) + Math.abs(last.y - v.gy) > .7) {
    walking.set(v, { x: v.gx, y: v.gy, since: w.elapsed });
    return false;
  }
  if (w.elapsed - last.since < 6) return false;
  walking.delete(v);
  return true;
}

// A new building or a removed crossing can invalidate a route after assignment.
// Never treat the blocked bank as arrival, especially for deliveries and duties.
function stepVillagerMovement(world: WorldState, v: Villager, dt: number): boolean {
  if (restoreFooting(world, v)) return false;
  if (v.path.length === 0) { walking.delete(v); return true; }
  let next = v.path[0];
  if (!isWalkable(tileAt(world,next.gx,next.gy)) || stalledWalker(world, v)) {
    const route = routeTo(world,v,v.path.at(-1)!);
    if (!route) {
      if (v.task === 'duty') finishDuty(world,v,true);
      v.path = [];
      v.task = 'idle';
      v.taskTimer = 2;
      v.targetBuildingId = null;
      v.targetEntityId = null;
      v.targetTile = null;
      return false;
    }
    v.path = route;
    if (!route.length) return true;
    next = route[0];
  }
  const dx = next.gx - v.gx;
  const dy = next.gy - v.gy;
  const dist = Math.hypot(dx, dy);

  const curTile = tileAt(world, v.gx, v.gy);
  let speed =
    v.task === 'flee' || v.task === 'chase_beast' || v.task === 'extinguish'
      ? 2.4
      : v.stage === 'elder'
        ? 0.95
        : v.stage === 'child'
          ? 1.55
          : 1.38;
  if (v.task === 'deliver' && v.carrying) speed *= toolSpeed(world);
  if (v.illness !== 'none') speed *= 0.6;
  if (curTile) {
    if (curTile.roadLevel === 2 || curTile.bridge) speed *= 1.3;
    else if (curTile.roadLevel === 1) speed *= 1.15;
  }

  if (v.task === 'socialize') speed = pairedPace(v, speed);
  const c = world.crisis.active;
  if (c && c.phase !== 'warning') {
    if (curTile?.bridge && atBridge(c, curTile)) speed *= .36;
    else if (hazards[c.kind].slowsTravel) speed *= .65;
  }

  if (dx - dy !== 0) {
    v.facing = dx - dy >= 0 ? 1 : -1;
  }

  if (dist <= speed * dt + 0.05) {
    v.gx = next.gx;
    v.gy = next.gy;
    v.neighborhood = resolveNeighborhood(world, v.gx, v.gy);
    v.path.shift();

    const stepped = tileAt(world, v.gx, v.gy);
    if (stepped && stepped.unlocked && stepped.terrain === 'grass' && !stepped.buildingId && !stepped.protectedPark && stepped.roadLevel === 0) {
      // Only wear natural footpaths inside active residential/work zones and never widen into 2x2 grids
      const inVillage = world.buildings.some((b) => Math.hypot(b.gx - stepped.gx, b.gy - stepped.gy) <= 4.6);
      if (inVillage) {
        stepped.footTraffic += 1;
        if (stepped.footTraffic >= 22) {
          let adjRoads = 0;
          if (tileAt(world, stepped.gx + 1, stepped.gy)?.roadLevel) adjRoads++;
          if (tileAt(world, stepped.gx - 1, stepped.gy)?.roadLevel) adjRoads++;
          if (tileAt(world, stepped.gx, stepped.gy + 1)?.roadLevel) adjRoads++;
          if (tileAt(world, stepped.gx, stepped.gy - 1)?.roadLevel) adjRoads++;
          // Avoid creating parallel streets wherever a nearby lane already serves this plot.
          const parallel = [-1, 1].some(dx => [-1, 1].some(dy =>
            tileAt(world, stepped.gx + dx, stepped.gy + dy)?.roadLevel));
          if (adjRoads <= 1 && !parallel) {
            stepped.roadLevel = 1;
            world.terrainVersion += 1;
          } else {
            stepped.footTraffic = 0;
          }
        }
      }
    }
    return v.path.length === 0;
  }

  v.gx += (dx / dist) * speed * dt;
  v.gy += (dy / dist) * speed * dt;
  return false;
}

// Patients and beasts can move behind a closed crossing. A partial path
// is usable only when the last step actually puts the target in reach.
function approachMovingTarget(w: WorldState, v: Villager, target: {gx:number;gy:number}, reach: number) {
  const path = findPath(w,v.gx,v.gy,target.gx,target.gy);
  const last = path.at(-1);
  if (last && Math.hypot(last.gx-target.gx,last.gy-target.gy) <= reach) {
    v.path = path;
    return;
  }
  v.targetEntityId = null;
  v.task = 'idle';
  v.taskTimer = 4;
}

function updateBeasts(world: WorldState, dt: number): void {
  const farms = world.buildings.filter((b) => b.kind === 'farm' && b.progress >= 1);
  const towers = world.buildings.filter((b) => b.kind === 'watchtower' && b.progress >= 1);

  for (let i = world.beasts.length - 1; i >= 0; i--) {
    const beast = world.beasts[i];
    beast.phase += dt * 4;
    beast.timer -= dt;

    // Watchtowers deter nearby beasts
    const nearTower = towers.some((tw) => Math.hypot(tw.gx - beast.gx, tw.gy - beast.gy) < 5.5);
    if (nearTower && beast.state !== 'flee') {
      beast.hp -= dt * 0.8;
      if (beast.hp <= 0) {
        beast.state = 'flee';
        beast.timer = 8;
        addChronicle(world, '守夜瞭望塔的火光吓退了靠近的荒野猛兽！', 'life');
      }
    }

    if (beast.timer <= 0 || beast.hp <= 0) {
      beast.state = 'flee';
    }

    if (beast.state === 'flee') {
      const awayX = beast.gx < 18 ? -1 : 1;
      const awayY = beast.gy < 19 ? -1 : 1;
      beast.gx += awayX * 2.1 * dt;
      beast.gy += awayY * 2.1 * dt;
      const t = tileAt(world, beast.gx, beast.gy);
      if (!t || !t.unlocked || beast.timer < -6) {
        world.beasts.splice(i, 1);
      }
      continue;
    }

    // Target farm (boar) or village outskirts (wolf)
    const target =
      beast.kind === 'boar' && farms.length > 0
        ? farms[0]
        : world.buildings.find((b) => b.kind === 'campfire') ?? { gx: 17, gy: 19 };
    const dx = target.gx - beast.gx;
    const dy = target.gy - beast.gy;
    const d = Math.hypot(dx, dy) || 1;
    if (d > 1.4) {
      const nx = beast.gx + (dx / d) * 1.15 * dt;
      const ny = beast.gy + (dy / d) * 1.15 * dt;
      const nt = tileAt(world, nx, ny);
      if (nt && nt.unlocked && nt.terrain !== 'water') {
        beast.gx = nx;
        beast.gy = ny;
      }
    } else if (beast.kind === 'boar') {
      // Boar nibbles some stored food if not driven away
      if (Math.random() < dt * 0.5 && world.resources.food > 2) {
        world.resources.food -= 1;
      }
    }
  }
}

function updateMerchantShip(world: WorldState, dt: number): void {
  const ship = world.merchantShip;
  if (!ship) return;

  if (ship.state === 'arriving') {
    const dy = ship.targetGy - ship.gy;
    if (Math.abs(dy) < 0.25) {
      ship.gy = ship.targetGy;
      ship.state = 'docked';
      ship.timer = 18;
      soundEngine.playPlop(420);
    } else {
      ship.gy += Math.sign(dy) * 1.2 * dt;
    }
  } else if (ship.state === 'docked') {
    ship.timer -= dt;
    if (!ship.traded && ship.timer < 12) {
      ship.traded = true;
      deposit(world.resources, 'crystal', 4);
      deposit(world.resources, 'herbs', 6);
      deposit(world.resources, 'stone', 10);
      deposit(world.resources, 'food', 10);
      soundEngine.playBuildDone();
      addChronicle(
        world,
        `商船完成交易，为小镇带来星辉水晶 +4、草药 +6 与紧缺物资，正准备扬帆离港。`,
        'wonder',
      );
      if (Math.random() < 0.45) {
        discoverRelic(world, { catalogId: 'merchant_compass', neighborhood: 'south_watertown' });
      }
    }
    if (ship.timer <= 0) {
      ship.state = 'departing';
    }
  } else {
    ship.gy += 1.35 * dt;
    if (ship.gy > world.gridH - 4) {
      world.merchantShip = null;
    }
  }
}

function updateSkyCrafts(world: WorldState, dt: number): void {
  for (const craft of world.skyCrafts) {
    craft.angle += dt * (craft.kind === 'airship' ? 0.16 : 0.22);
    craft.gx = craft.centerGx + Math.cos(craft.angle) * craft.radius;
    craft.gy = craft.centerGy + Math.sin(craft.angle) * craft.radius * 0.72;
  }

  // Sky crafts remotely assist floating Sky Wonder construction!
  const skyWonder = world.buildings.find((b) => b.kind === 'sky_wonder' && b.progress < 1);
  if (skyWonder && world.skyCrafts.length > 0 && !workSuspended(world)) {
    skyWonder.progress = Math.min(1, skyWonder.progress + dt * 0.028);
    if (skyWonder.progress >= 1) {
      skyWonder.level = skyWonder.targetLevel;
      soundEngine.playBuildDone();
      addChronicle(world, `云端奇迹「${buildingDisplayName(skyWonder)}」震撼落成，光芒照彻群岛！`, 'milestone');
      evaluateEraProgress(world);
    }
  }
}

const resourceIndex = new WeakMap<WorldState, { version: number; tiles: WorldState['tiles'] }>();
function resourceTiles(world: WorldState) {
  let entry = resourceIndex.get(world);
  if (!entry || entry.version !== world.terrainVersion) {
    entry = { version: world.terrainVersion, tiles: world.tiles.filter(t => t.unlocked && t.resource) };
    resourceIndex.set(world, entry);
  }
  return entry.tiles;
}

function updateVillagers(world: WorldState, dt: number): void {
  const night = isNightHour(world.timeOfDay);
  const efficiency = toolSpeed(world);
  const suspended = workSuspended(world);
  const incident = world.crisis.active;
  const activeLandSites = suspended ? [] : world.buildings.filter((b) => b.progress < 1 && b.kind !== 'sky_wonder');
  const completedFarms = world.buildings.filter(b => b.kind === 'farm' && b.progress >= 1 &&
    !(incident?.phase === 'response' && incident.sites.includes(b.id)));
  const burningTile = resourceTiles(world).find(t => t.resource && t.resource.burning > 0);
  const sickVillager = world.villagers.find((m) => m.illness !== 'none');
  const activeBeast = world.beasts.find((b) => b.state !== 'flee');
  const clinic = world.buildings.find((b) => b.kind === 'clinic' && b.progress >= 1);
  const hub =
    world.buildings.find((b) => b.kind === 'fountain' && b.progress >= 1) ??
    world.buildings.find((b) => b.kind === 'campfire' && b.progress >= 1);

  const danger = !!(incident || burningTile || activeBeast);
  if (!danger) scheduleOuting(world,!!sickVillager);
  for (const v of world.villagers) {
    checkVisit(world,v,danger);
    v.animPhase += dt * (v.path.length > 0 ? 5.2 : 2.6);
    if (v.bubble) {
      v.bubble.ttl -= dt;
      if (v.bubble.ttl <= 0) v.bubble = null;
    }

    // Illness progression & natural recovery
    if (v.illness !== 'none') {
      v.illnessTimer -= dt;
      // Incident injuries are settled explicitly, once. Do not also kill the
      // same patient via the ordinary day boundary or offline birthday pass.
      const protectedPatient = incident?.injured.includes(v.id);
      v.health = Math.max(protectedPatient ? 20 : 0, v.health - dt * (clinic ? 0.25 : 0.65));
      const needsRescue = protectedPatient && incident?.phase === 'response' &&
        incident.severity === 3 && world.crisis.mode === 'harsh' && !incident.relief;
      if (!needsRescue && v.illnessTimer <= 0 && v.health > 15) {
        healVillager(v, undefined, world.dayCount);
      }
      // Small contagion risk if chatting closely while sick
      if (v.illness !== 'injured' && Math.random() < dt * 0.04) {
        const nearbyHealthy = world.villagers.find(
          (o) => o.id !== v.id && o.illness === 'none' && Math.hypot(o.gx - v.gx, o.gy - v.gy) < 1.3,
        );
        if (nearbyHealthy) {
          nearbyHealthy.illness = v.illness;
          nearbyHealthy.illnessTimer = 38;
          nearbyHealthy.bubble = { text: '被传染了🤧', ttl: 2.8 };
        }
      }
    } else {
      v.health = Math.min(100, v.health + dt * 0.8);
    }

    if (v.task === 'duty' && (incident || v.illness !== 'none' || burningTile || activeBeast)) finishDuty(world,v,true);
    if (v.task !== 'duty' && v.duty) delete v.duty;
    const arrived = stepVillagerMovement(world, v, dt);
    if (!arrived) continue;

    v.taskTimer -= dt * (v.task === 'farm' || v.task === 'gather' ? efficiency : 1);
    if (v.task === 'duty') {
      if (v.taskTimer <= 0) finishDuty(world,v);
      continue;
    }

    // 1. Delivering carried resources
    if (v.task === 'deliver' && v.carrying) {
      const depot = world.buildings.find(b => b.id === v.targetBuildingId);
      if (!depot || depot.burning || depot.progress < 1 ||
          (depot.kind !== 'storehouse' && depot.kind !== 'campfire') ||
          Math.abs(Math.round(v.gx)-depot.gx) + Math.abs(Math.round(v.gy)-depot.gy) !== 1) {
        sendDelivery(world,v);
        continue;
      }
      v.targetBuildingId = null;
      const k: ResourceKey = v.carrying.type;
      const stored = deposit(world.resources, k, production(world, k, v.carrying.amount));
      v.resourcesGathered += stored;
      v.skillXp += 4;
      const icon = k === 'wood' ? '🪵' : k === 'stone' ? '🪨' : k === 'herbs' ? '🌿' : '🌾';
      v.bubble = { text: `${icon} ${stored ? `+${stored}` : world.resources[k] >= capacity[k] ? '满仓' : '停产'}`, ttl: 2.0 };
      v.carrying = null;
      v.task = 'idle';
      v.taskTimer = 1.0 + Math.random() * 1.4;
      continue;
    }

    // 2. Healing a sick villager!
    if (v.task === 'heal') {
      const patient = world.villagers.find((m) => m.id === v.targetEntityId && m.illness !== 'none');
      if (!patient) {
        v.task = 'idle';
        v.taskTimer = 1;
        continue;
      }
      if (Math.hypot(patient.gx - v.gx, patient.gy - v.gy) > 1.8) {
        approachMovingTarget(world,v,patient,1.8);
        continue;
      }
      if (world.resources.herbs > 0) world.resources.herbs -= 1;
      healVillager(patient, v.name, world.dayCount);
      v.skillXp += 14;
      v.bubble = { text: '药到病除💚', ttl: 2.8 };
      if (clinic) clinic.curedCount = (clinic.curedCount ?? 0) + 1;
      soundEngine.playPlop(640);
      for (let k = 0; k < 8; k++) {
        spawnParticle(world, {
          kind: 'heal',
          x: patient.gx + (Math.random() - 0.5) * 0.4,
          y: patient.gy + (Math.random() - 0.5) * 0.4,
          z: 0.9,
          vx: (Math.random() - 0.5) * 0.3,
          vy: (Math.random() - 0.5) * 0.3,
          vz: 0.9,
          maxLife: 0.9,
          size: 2.2,
          color: '#88f2a8',
        });
      }
      v.task = 'idle';
      v.taskTimer = 1.5;
      continue;
    }

    // 3. Chasing wild beasts away!
    if (v.task === 'chase_beast') {
      const beast = world.beasts.find((b) => b.id === v.targetEntityId && b.state !== 'flee');
      if (!beast) {
        v.task = 'idle';
        v.taskTimer = 1.2;
        continue;
      }
      if (Math.hypot(beast.gx - v.gx, beast.gy - v.gy) > 2.0) {
        approachMovingTarget(world,v,beast,2);
        continue;
      }
      beast.hp -= 2.2;
      beast.state = 'flee';
      beast.timer = 6;
      v.skillXp += 12;
      v.bubble = { text: '走开!🔥', ttl: 2.6 };
      appendDiary(v, `第 ${world.dayCount} 天勇敢驱散了闯入小镇的${beast.kind === 'wolf' ? '夜影灰狼' : '野猪'}。`);
      addChronicle(
        world,
        `${v.name} 举着火把冲上前去，成功赶走了${beast.kind === 'wolf' ? '夜影灰狼' : '偷麦野猪'}！`,
        'life',
      );
      if (Math.random() < 0.22) {
        v.illness = 'injured';
        v.illnessTimer = 28;
        v.health = Math.max(45, v.health - 18);
        v.bubble = { text: '擦伤了🩹', ttl: 2.8 };
      }
      v.task = 'idle';
      v.taskTimer = 1.8;
      continue;
    }

    // 4. Extinguishing forest fire!
    if (v.task === 'extinguish') {
      const t = v.targetTile ? tileAt(world, v.targetTile.gx, v.targetTile.gy) : null;
      if (!t?.resource || t.resource.burning <= 0 || Math.hypot(v.gx - t.gx, v.gy - t.gy) > 1.8) {
        v.task = 'idle';
        v.taskTimer = 1.2;
        continue;
      }
      t.resource.burning = Math.max(0, t.resource.burning - dt * 10);
      if (t.resource.burning <= 0) {
        v.bubble = { text: '扑灭啦💧', ttl: 2.6 };
        v.mood = Math.min(100, v.mood + 10);
        addChronicle(world, `${v.name} 与伙伴们奋力泼水，成功扑灭了林火！`, 'life');
        v.task = 'idle';
        v.taskTimer = 1.5;
      }
      continue;
    }

    // 5. Collaborative construction / upgrade!
    if (v.task === 'build') {
      const site = !suspended && world.buildings.find((b) => b.id === v.targetBuildingId && b.progress < 1);
      if (!site) {
        v.task = 'idle';
        v.taskTimer = 1;
        continue;
      }
      const masterBonus = v.skillXp >= 100 ? 1.45 : 1;
      const focusBonus = world.pomodoro.active ? 1.85 : 1;
      site.progress = Math.min(1, site.progress + dt * 0.095 * masterBonus * focusBonus * efficiency);
      if (!site.builtBy.includes(v.name)) site.builtBy.push(v.name);

      if (Math.random() < dt * 3) {
        spawnParticle(world, {
          kind: 'dust',
          x: site.gx + (Math.random() - 0.5) * 0.4,
          y: site.gy + (Math.random() - 0.5) * 0.4,
          z: 0.7,
          vx: (Math.random() - 0.5) * 0.3,
          vy: (Math.random() - 0.5) * 0.3,
          vz: 0.6,
          maxLife: 0.55,
          size: 1.8,
          color: '#e5c899',
        });
      }

      if (site.progress >= 1) {
        const wasUpgrade = site.targetLevel > site.level;
        finishConstruction(world, site);
        v.buildingsHelped += 1;
        v.skillXp += 16;
        v.mood = Math.min(100, v.mood + 14);
        soundEngine.playBuildDone();
        if (site.kind === 'balloon_port') {
          world.skyCrafts = rebuildSkyCrafts(world);
        }
        const title = buildingDisplayName(site);
        v.bubble = { text: `${title}完工!`, ttl: 3.4 };
        const builders = site.builtBy.slice(0, 3).join('、') || v.name;
        appendDiary(v, `第 ${world.dayCount} 天参与${wasUpgrade ? '升级' : '建成'}了「${title}」。`);
        addChronicle(
          world,
          wasUpgrade
            ? `${builders} 协力完成升级，焕然一新的「${title}」落成！`
            : `${builders} 合力建成了「${title}」！`,
          'milestone',
        );
        evaluateEraProgress(world);
        v.task = 'celebrate';
        v.taskTimer = 2.4;
      }
      continue;
    }

    // 6. Gathering wood / stone / herbs / berries
    if (v.task === 'gather') {
      const t = v.targetTile ? tileAt(world, v.targetTile.gx, v.targetTile.gy) : null;
      if (t?.resource && Math.random() < dt * 2.6) {
        const resKind = t.resource.type;
        spawnParticle(world, {
          kind: resKind === 'rock' ? 'spark' : 'dust',
          x: t.gx + (Math.random() - 0.5) * 0.35,
          y: t.gy + (Math.random() - 0.5) * 0.35,
          z: resKind === 'tree' ? 0.9 : 0.45,
          vx: (Math.random() - 0.5) * 0.7,
          vy: (Math.random() - 0.5) * 0.7,
          vz: resKind === 'rock' ? 1.15 : 0.65,
          maxLife: 0.48,
          size: resKind === 'rock' ? 1.5 : 1.7,
          color:
            resKind === 'rock'
              ? '#ffe394'
              : resKind === 'tree'
                ? '#c89258'
                : resKind === 'herb'
                  ? '#8de086'
                  : '#f2787c',
        });
      }
      if (v.taskTimer > 0) continue;
      if (t?.resource) {
        const type: ResourceKey =
          t.resource.type === 'rock'
            ? 'stone'
            : t.resource.type === 'herb'
              ? 'herbs'
              : t.resource.type === 'berry'
                ? 'food'
                : 'wood';
        const amount = type === 'stone' ? 4 : type === 'herbs' ? 3 : 5;
        v.carrying = { type, amount };
        if (t.resource.type === 'tree') t.resource.growth = 0.28;
        sendDelivery(world,v);
        continue;
      }
      v.task = 'idle';
      v.taskTimer = 1.2;
      continue;
    }

    // 7. Farming (paused in harsh winter!)
    if (v.task === 'farm') {
      const plot = completedFarms.find(f => f.id === v.targetBuildingId);
      if (!plot || Math.abs(plot.gx - v.gx) + Math.abs(plot.gy - v.gy) > 1.5) {
        // Reloaded paths and demolished fields cannot yield food from afar.
        v.task = 'idle';
        v.taskTimer = 0;
        v.targetBuildingId = null;
        continue;
      }
      tendPlot(world, plot, v.taskTimer <= 0);
      if (Math.random() < dt * 2.1) {
        spawnParticle(world, {
          kind: 'dust',
          x: v.gx + (Math.random() - 0.5) * 0.5,
          y: v.gy + (Math.random() - 0.5) * 0.5,
          z: 0.45,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.45,
          vz: 0.55,
          maxLife: 0.55,
          size: 1.6,
          color: world.season === 'autumn' ? '#f5cf6e' : '#b7d46c',
        });
      }
      if (v.taskTimer > 0) continue;
      const seasonYield = world.season === 'autumn' ? 7 : world.season === 'winter' ? 2 : 5;
      v.carrying = { type: 'food', amount: seasonYield };
      sendDelivery(world,v);
      continue;
    }

    if (v.task === 'angling') {
      const side = fishingSide(world, v);
      if (!side || world.weather === 'storm' || world.weather === 'blizzard' || burningTile || activeBeast) {
        v.task = 'idle';
        v.taskTimer = 0;
        continue;
      }
      v.facing = side[0] - side[1] > 0 ? 1 : -1;
      if (Math.random() < dt * .8) {
        spawnParticle(world, {
          kind: 'ripple', x: v.gx + side[0], y: v.gy + side[1], z: .04,
          vx: 0, vy: 0, vz: 0, maxLife: 1.3, size: 2, color: '#ecf8ffb0',
        });
      }
      if (v.taskTimer <= 0) {
        v.mood = Math.min(100, v.mood + 7);
        v.task = 'idle';
        v.taskTimer = 2;
        v.bubble = { text: '明天还来', ttl: 2.5 };
        appendDiary(v, `第 ${world.dayCount} 天，${world.season === 'autumn' ? '一片红叶落在浮漂旁，像条小金鱼。' : '收竿的时候，河对岸的灯一盏盏亮了。'}`);
      }
      continue;
    }

    if (v.task === 'hobby') {
      // Emit cozy visual storytelling cues for each hobby!
      if (v.hobby === 'music' && Math.random() < dt * 2.4) {
        spawnParticle(world, {
          kind: 'note',
          x: v.gx,
          y: v.gy,
          z: 1.5,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -0.22,
          vz: 0.85,
          maxLife: 1.6,
          size: 1,
          color: Math.random() > 0.5 ? '#ffe07d' : '#96e6ff',
        });
      } else if (v.hobby === 'fishing' && Math.random() < dt * 1.1) {
        spawnParticle(world, {
          kind: 'ripple',
          x: v.gx + (v.facing > 0 ? 0.55 : -0.55),
          y: v.gy + 0.3,
          z: 0.05,
          vx: 0,
          vy: 0,
          vz: 0,
          maxLife: 0.85,
          size: 1.6,
          color: 'rgba(218, 248, 255, 0.78)',
        });
      } else if (v.hobby === 'gardening' && Math.random() < dt * 1.8) {
        spawnParticle(world, {
          kind: 'heal',
          x: v.gx + (Math.random() - 0.5) * 0.4,
          y: v.gy + (Math.random() - 0.5) * 0.4,
          z: 0.65,
          vx: 0,
          vy: 0,
          vz: -0.45,
          maxLife: 0.55,
          size: 1.35,
          color: '#bfeaff',
        });
      }
      if (v.taskTimer <= 0) {
        completeHobbySession(world, v);
        v.task = 'idle';
        v.taskTimer = 1.6 + Math.random() * 1.8;
      }
      continue;
    }

    if (v.task === 'pet_care') {
      if (Math.random() < dt * 1.5) {
        spawnParticle(world, {
          kind: 'heal',
          x: v.gx + (Math.random() - 0.5) * 0.35,
          y: v.gy + (Math.random() - 0.5) * 0.35,
          z: 1.0,
          vx: 0,
          vy: 0,
          vz: 0.65,
          maxLife: 0.85,
          size: 1.8,
          color: '#ff9ec0',
        });
      }
      if (v.taskTimer <= 0) {
        v.task = 'idle';
        v.taskTimer = 1.4 + Math.random() * 1.6;
      }
      continue;
    }

    if (
      v.task === 'celebrate' ||
      v.task === 'socialize' ||
      v.task === 'warm' ||
      v.task === 'rest_sick' ||
      v.task === 'mourn' ||
      v.task === 'trade' ||
      v.task === 'patrol' ||
      v.task === 'skate' ||
      v.task === 'event_hangout' ||
      v.task === 'attend_ceremony' ||
      v.task === 'respond' ||
      v.task === 'flee'
    ) {
      if (v.taskTimer <= 0) {
        v.task = 'idle';
        v.taskTimer = 1.2 + Math.random() * 1.8;
      }
      continue;
    }

    if (v.taskTimer > 0) continue;

    // A disrupted delivery retains its cargo. Re-plan at a bounded rate
    // instead of dropping it, depositing remotely or starting another job.
    if (v.carrying) {
      sendDelivery(world,v);
      continue;
    }

    // === DECISION TREE ===

    // A. Sick villager rests at clinic or home
    if (v.illness !== 'none') {
      const restSpot = clinic ?? world.buildings.find((b) => b.id === v.homeId) ?? hub;
      if (restSpot) {
        const adj = findAdjacentWalkable(world, restSpot.gx, restSpot.gy);
        v.task = 'rest_sick';
        v.taskTimer = 5;
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    if (v.stage === 'child' && !burningTile && !activeBeast && world.timeOfDay >= 8 &&
        world.timeOfDay < 16 && world.era >= 5 && startDuty(world,v)) continue;
    if (v.stage === 'child' && world.timeOfDay >= 8 && world.timeOfDay < 16 &&
        !burningTile && !activeBeast && Math.random() < .3 && startTownVisit(world, v)) continue;

    // B. Children play joyfully around the plaza / meadow
    if (v.stage === 'child') {
      const rx = Math.max(8, Math.min(world.gridW - 8, Math.round(v.gx + (Math.random() - 0.5) * 6)));
      const ry = Math.max(8, Math.min(world.gridH - 8, Math.round(v.gy + (Math.random() - 0.5) * 6)));
      const t = tileAt(world, rx, ry);
      if (t && t.unlocked && t.terrain !== 'water' && !t.buildingId) {
        v.task = 'wander';
        v.taskTimer = 2.0;
        assignWalkTo(world, v, rx, ry);
      } else {
        v.taskTimer = 1.5;
      }
      continue;
    }

    // C. Emergency response: Fire -> Beast -> Healing!
    if (burningTile && Math.random() < 0.72) {
      const adj = findAdjacentWalkable(world, burningTile.gx, burningTile.gy);
      v.task = 'extinguish';
      v.targetTile = { gx: burningTile.gx, gy: burningTile.gy };
      v.bubble = { text: '快救火💧!', ttl: 2.4 };
      assignWalkTo(world, v, adj.gx, adj.gy);
      continue;
    }

    if (activeBeast && (v.role === 'guard' || v.trait === '勇敢')) {
      v.task = 'chase_beast';
      v.targetEntityId = activeBeast.id;
      v.bubble = { text: '休想捣乱!', ttl: 2.4 };
      assignWalkTo(world, v, Math.round(activeBeast.gx), Math.round(activeBeast.gy));
      continue;
    }

    if (sickVillager && (v.role === 'healer' || (clinic && Math.random() < 0.25))) {
      v.task = 'heal';
      v.targetEntityId = sickVillager.id;
      v.bubble = { text: '我来给你看病🩺', ttl: 2.6 };
      assignWalkTo(world, v, Math.round(sickVillager.gx), Math.round(sickVillager.gy));
      continue;
    }

    // The last trip home takes priority over optional work and social calls.
    if (!burningTile && !activeBeast && returnForDusk(world,v)) continue;

    // D. Visit docked merchant ship!
    if (world.merchantShip?.state === 'docked' && Math.random() < 0.28) {
      const dock = world.buildings.find((b) => b.kind === 'dock');
      if (dock) {
        const adj = findAdjacentWalkable(world, dock.gx, dock.gy);
        v.task = 'trade';
        v.taskTimer = 4.5;
        v.bubble = { text: '商船来啦⛵', ttl: 2.6 };
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    // D1. Attend active Wedding, Funeral, or Birth ceremony in this tribe!
    const tribeCeremony = world.ceremonies.find((c) => c.tribeId === v.tribeId);
    if (tribeCeremony && Math.random() < 0.58) {
      const ang = Math.random() * Math.PI * 2;
      const ox = Math.max(4, Math.min(world.gridW - 5, Math.round(tribeCeremony.gx + Math.cos(ang) * 1.8)));
      const oy = Math.max(4, Math.min(world.gridH - 5, Math.round(tribeCeremony.gy + Math.sin(ang) * 1.8)));
      const ot = tileAt(world, ox, oy);
      const route = ot && ot.terrain !== 'water' && routeTo(world, v, ot);
      if (route) {
        v.task = 'attend_ceremony';
        v.taskTimer = 10;
        v.bubble = {
          text:
            tribeCeremony.kind === 'wedding'
              ? '百年好合💐'
              : tribeCeremony.kind === 'funeral'
                ? '一路走好🕯'
                : tribeCeremony.kind === 'birthday' ? '生日快乐！' : '恭喜添丁👶',
          ttl: 3.6,
        };
        v.path = route;
        continue;
      }
    }

    const homeBuilding = v.homeId
      ? world.buildings.find((b) => b.id === v.homeId && b.progress >= 1) ?? null
      : null;
    const homeFrontier = homeBuilding ? tileAt(world, homeBuilding.gx, homeBuilding.gy)?.frontier : undefined;

    // D2. Gather around active neighborhood event (outdoor cinema, BBQ stall, river lanterns, concert, steam expo)!
    // Prioritize locals from the hosting neighborhood so other districts don't empty out.
    if (world.activeEvent) {
      const ev = world.activeEvent;
      const localToEvent = v.neighborhood === ev.neighborhood || homeFrontier === ev.neighborhood;
      if (Math.random() < (localToEvent ? 0.62 : 0.22)) {
        const ox = Math.max(5, Math.min(world.gridW - 6, Math.round(ev.gx + (Math.random() - 0.5) * 3)));
        const oy = Math.max(5, Math.min(world.gridH - 6, Math.round(ev.gy + (Math.random() - 0.5) * 3)));
        const ot = tileAt(world, ox, oy);
        if (ot && ot.unlocked && ot.terrain !== 'water' && !ot.buildingId) {
          v.task = 'event_hangout';
          v.taskTimer = 7.5;
          v.thought = `听说正在办「${ev.title}」，赶紧过去凑个热闹！`;
          assignWalkTo(world, v, ox, oy);
          continue;
        }
      }
    }

    if (!danger && !wetWeather(world) && startEvening(world, v)) continue;
    if (!burningTile && !activeBeast && !incident && v.lastDutyDay !== world.dayCount &&
        world.resources.food >= 16 && (!activeLandSites.length || (v.role !== 'engineer' && v.role !== 'builder')) &&
        Math.random() < .23 && startDuty(world,v)) continue;

    if (v.stage === 'elder' && !burningTile && !activeBeast && Math.random() < .56 && startTownVisit(world, v)) continue;

    // E. Elders mentor around their own district's teahouse/hall/library/fountain instead of all crowding the old core
    if (v.stage === 'elder') {
      const anchor = homeBuilding ?? v;
      const elderSpots = world.buildings.filter(
        (b) =>
          b.progress >= 1 &&
          !b.burning &&
          (b.kind === 'teahouse' || b.kind === 'town_hall' || b.kind === 'library' || b.kind === 'fountain' || b.kind === 'inn'),
      );
      const localSpots = elderSpots.filter((b) => tileAt(world, b.gx, b.gy)?.frontier === homeFrontier);
      const spotPool = localSpots.length > 0 ? localSpots : elderSpots;
      spotPool.sort(
        (a, b) => Math.hypot(a.gx - anchor.gx, a.gy - anchor.gy) - Math.hypot(b.gx - anchor.gx, b.gy - anchor.gy),
      );
      const spot = spotPool[0] ?? hub;
      if (spot) {
        const adj = findAdjacentWalkable(world, spot.gx, spot.gy);
        v.task = 'warm';
        v.taskTimer = 6;
        v.thought = '年轻人们真有干劲，我在一旁给他们讲讲过去的建镇故事。';
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    // F. Collaborative construction!
    if (activeLandSites.length > 0 && (v.role === 'builder' || v.role === 'engineer' || Math.random() < 0.5)) {
      const site = activeLandSites[0];
      const adj = findAdjacentWalkable(world, site.gx, site.gy);
      v.task = 'build';
      v.targetBuildingId = site.id;
      v.thought = `去和伙伴们一起修建「${buildingDisplayName(site)}」！`;
      assignWalkTo(world, v, adj.gx, adj.gy);
      continue;
    }

    // G. Guard patrol across watchtowers, town halls, and opened outer districts
    if (v.role === 'guard' && (night || Math.random() < 0.45)) {
      const posts: Array<{ gx: number; gy: number }> = world.buildings
        .filter((b) => b.progress >= 1 && (b.kind === 'watchtower' || b.kind === 'town_hall'))
        .map((b) => ({ gx: b.gx, gy: b.gy }));
      for (const site of extensions) {
        if (world.tiles[site.y * world.gridW + site.x]?.frontier === site.id) {
          posts.push({ gx: site.x, gy: site.y });
        }
      }
      const patrolTarget =
        posts.length > 0 ? posts[Math.floor(Math.random() * posts.length)] : hub;
      if (patrolTarget) {
        const adj = findAdjacentWalkable(world, patrolTarget.gx, patrolTarget.gy);
        v.task = 'patrol';
        v.taskTimer = 5;
        v.thought = '手握火把巡逻街巷，绝不让野狼靠近半步。';
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    // H. Role-driven economy gathering
    if (world.resources.food < capacity.food && v.role === 'farmer' && completedFarms.length > 0 && world.season !== 'winter' && Math.random() < 0.72) {
      const ripe = completedFarms.filter(f => cropStage(world, f) === 'ripe' &&
        !world.villagers.some(other => other.task === 'farm' && other.targetBuildingId === f.id));
      const fields = ripe.length ? ripe : completedFarms;
      const farm = fields[Math.floor(Math.random() * fields.length)];
      const path = entrance(world, v, farm, 'delivery');
      if (path) {
        v.task = 'farm';
        v.targetBuildingId = farm.id;
        v.taskTimer = 3.2;
        v.path = path;
        continue;
      }
    }

    if (v.role === 'healer' && world.resources.herbs < 16) {
      const herb = findNearestResourceTile(world, v.gx, v.gy, ['herb', 'berry']);
      if (herb) {
        const adj = findAdjacentWalkable(world, herb.gx, herb.gy);
        v.task = 'gather';
        v.gatherTool = 'gardening';
        v.targetTile = { gx: herb.gx, gy: herb.gy };
        v.taskTimer = 3.0;
        v.thought = '去林边采些新鲜草药备在医馆里。';
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    if (world.resources.stone < capacity.stone && (v.role === 'miner' || (world.resources.stone < 30 && world.era >= 2)) && Math.random() < 0.65) {
      const rock = findNearestResourceTile(world, v.gx, v.gy, ['rock']);
      if (rock) {
        const adj = findAdjacentWalkable(world, rock.gx, rock.gy);
        v.task = 'gather';
        v.gatherTool = 'pick';
        v.targetTile = { gx: rock.gx, gy: rock.gy };
        v.taskTimer = 3.2;
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    if ((v.role === 'lumberjack' && world.resources.wood < capacity.wood) || world.resources.wood < 34) {
      const tree = findNearestResourceTile(world, v.gx, v.gy, ['tree', 'berry']);
      if (tree && Math.random() < 0.68) {
        const adj = findAdjacentWalkable(world, tree.gx, tree.gy);
        v.task = 'gather';
        v.gatherTool = 'axe';
        v.targetTile = { gx: tree.gx, gy: tree.gy };
        v.taskTimer = 3.0;
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
    }

    // I. Crouch to pet a nearby cat or dog (brings the crouching pet_care pose to life!)
    const nearbyPet = world.pets.find(
      (p) => p.state !== 'bark_beast' && Math.hypot(p.gx - v.gx, p.gy - v.gy) < 2.2,
    );
    if (nearbyPet && Math.random() < 0.28) {
      const dx = nearbyPet.gx - v.gx;
      const dy = nearbyPet.gy - v.gy;
      if (dx - dy !== 0) v.facing = dx - dy >= 0 ? 1 : -1;
      v.task = 'pet_care';
      v.taskTimer = 3.2;
      v.mood = Math.min(100, v.mood + 6);
      nearbyPet.affection = Math.min(100, nearbyPet.affection + 8);
      if (!nearbyPet.bubble) nearbyPet.bubble = { text: nearbyPet.species === 'cat' ? '呼噜~❤' : '汪!❤', ttl: 2.2 };
      v.thought = `在路边遇到了可爱的「${nearbyPet.name}」，蹲下来陪它玩一会儿！`;
      continue;
    }

    // I0. Return pull: residents who drifted far from their home district gravitate
    // back to their own neighborhood streets & shops instead of getting stranded in the old core.
    if (
      homeBuilding &&
      !burningTile &&
      !activeBeast &&
      Math.hypot(homeBuilding.gx - v.gx, homeBuilding.gy - v.gy) > 18 &&
      Math.random() < 0.55
    ) {
      if (startTownVisit(world, v, { preferDistrict: homeFrontier })) continue;
      const adj = findAdjacentWalkable(world, homeBuilding.gx, homeBuilding.gy);
      v.task = 'wander';
      v.taskTimer = 3.2;
      v.thought = '在外面逛了一圈，回自家街坊这边溜达溜达。';
      assignWalkTo(world, v, adj.gx, adj.gy);
      continue;
    }

    // I1. Socialize face-to-face & deepen friendships
    const peer = world.villagers.find(
      (o) => o.id !== v.id && o.task === 'idle' && o.illness === 'none' && Math.hypot(o.gx - v.gx, o.gy - v.gy) < 3.6,
    );
    if (peer && Math.random() < 0.36) {
      const tribePool = TRIBE_CHAT_SNIPPETS[world.tribeId];
      const pool = tribePool && Math.random() < 0.55 ? tribePool : CHAT_SNIPPETS;
      const [lineA, lineB] = pool[Math.floor(Math.random() * pool.length)];
      const dx = peer.gx - v.gx;
      const dy = peer.gy - v.gy;
      if (dx - dy !== 0) {
        v.facing = dx - dy >= 0 ? 1 : -1;
        peer.facing = -v.facing as 1 | -1;
      }
      v.task = 'socialize';
      peer.task = 'socialize';
      v.taskTimer = 3.4;
      peer.taskTimer = 3.4;
      v.bubble = { text: lineA, ttl: 2.8 };
      peer.bubble = { text: lineB, ttl: 2.8 };
      if (!v.friends.includes(peer.name)) {
        v.friends.push(peer.name);
        if (!peer.friends.includes(v.name)) peer.friends.push(v.name);
      }
      continue;
    }

    const townVisitChance = frontierLevel(world) > 0 ? 0.48 : 0.32;
    if (!burningTile && !activeBeast && Math.random() < townVisitChance && startTownVisit(world, v)) continue;

    // I2. Personal hobby session (fishing, music busking, painting, baking, stargazing, gardening)!
    if (!wetWeather(world) && Math.random() < (night && v.hobby === 'stargazing' ? 0.55 : 0.24)) {
      const hDest = findHobbyDestination(world, v);
      const outing = hDest && routeTo(world,v,hDest);
      if (outing) {
        v.task = 'hobby';
        v.taskTimer = 5.5 + Math.random() * 2.5;
        v.bubble = {
          text:
            v.hobby === 'fishing'
              ? '去钓鱼🎣'
              : v.hobby === 'music'
                ? '弹唱会儿🎸'
                : v.hobby === 'painting'
                  ? '写生去🎨'
                  : v.hobby === 'baking'
                    ? '烤面包🥐'
                    : v.hobby === 'stargazing'
                      ? '看星星🔭'
                      : '照料花圃🌷',
          ttl: 2.8,
        };
        v.path = outing;
        continue;
      }
    }

    // J. Winter ice skating on frozen riverbanks, night warm gathering, or scenic stroll!
    if (world.season === 'winter' && Math.random() < 0.22) {
      const riverEdge = world.tiles.find(
        (t) => t.unlocked && t.terrain === 'sand' && !t.buildingId && Math.hypot(t.gx - v.gx, t.gy - v.gy) < 10,
      );
      if (riverEdge) {
        v.task = 'skate';
        v.taskTimer = 5.5;
        v.bubble = { text: '⛸️ 冰面好滑!', ttl: 3.0 };
        v.mood = Math.min(100, v.mood + 8);
        assignWalkTo(world, v, riverEdge.gx, riverEdge.gy);
        continue;
      }
    }

    // Evening neighborhood wind-down (works even when time is pinned to dusk e.g. 18:06)
    const evening = world.timeOfDay >= 18 && world.timeOfDay < 22.5;
    if (evening && homeBuilding && !burningTile && !activeBeast && Math.random() < 0.42) {
      if (startTownVisit(world, v, { preferDistrict: homeFrontier })) continue;
      const adj = findAdjacentWalkable(world, homeBuilding.gx, homeBuilding.gy);
      v.task = 'wander';
      v.taskTimer = 4.5;
      v.thought = '傍晚灯火亮起来了，回自家街口吹吹晚风。';
      assignWalkTo(world, v, adj.gx, adj.gy);
      continue;
    }

    if (night) {
      const lateNight = world.timeOfDay >= 22.5 || world.timeOfDay < 5.0;
      const home = homeBuilding;
      if (lateNight && home && v.role !== 'guard' && v.hobby !== 'stargazing' && Math.random() < 0.62) {
        const adj = findAdjacentWalkable(world, home.gx, home.gy);
        v.task = 'warm';
        v.taskTimer = 6.5;
        v.thought = '夜深了，回屋点上暖灯歇息，明天继续照料小镇。';
        assignWalkTo(world, v, adj.gx, adj.gy);
        continue;
      }
      if (Math.random() < 0.55) {
        const warmSpot =
          (homeFrontier
            ? world.buildings.find(
                (b) =>
                  b.progress >= 1 &&
                  (b.kind === 'inn' || b.kind === 'teahouse' || b.kind === 'town_hall') &&
                  tileAt(world, b.gx, b.gy)?.frontier === homeFrontier,
              ) ?? home
            : hub) ?? hub;
        if (warmSpot) {
          const adj = findAdjacentWalkable(world, warmSpot.gx, warmSpot.gy);
          v.task = 'warm';
          v.taskTimer = 5.5;
          assignWalkTo(world, v, adj.gx, adj.gy);
          continue;
        }
      }
    }

    const rx = Math.max(6, Math.min(world.gridW - 6, Math.round(v.gx + (Math.random() - 0.5) * 8)));
    const ry = Math.max(6, Math.min(world.gridH - 6, Math.round(v.gy + (Math.random() - 0.5) * 8)));
    const dest = tileAt(world, rx, ry);
    if (dest && dest.unlocked && dest.terrain !== 'water' && dest.terrain !== 'sky_void' && !dest.buildingId) {
      v.task = 'wander';
      v.taskTimer = 2.4;
      assignWalkTo(world, v, rx, ry);
    } else {
      v.taskTimer = 1.4;
    }
  }
}

// Follow the channel in the local row. A full map scan used to pull all boats,
// ducks and koi toward the leftmost tile and run once per animal per substep.
export function nearbyWater(world: WorldState, gx: number, gy: number) {
  const center = Math.round(gx);
  const local = tileAt(world, center, gy);
  if (local?.unlocked && local.terrain === 'water') return local;
  const direction = gx >= center ? 1 : -1;
  for (const x of [center + direction, center - direction]) {
    const tile = tileAt(world, x, gy);
    if (tile?.unlocked && tile.terrain === 'water') return tile;
  }
  return null;
}

const wildlifeCheck = new WeakMap<WorldState, number>();
function backfillWildlife(world: WorldState) {
  const era = localEra(world,1);
  for (const kind of ['ox','horse'] as const) {
    if (era < (kind === 'ox' ? 2 : 3) || world.wildlife.some(a => a.kind === kind)) continue;
    const site = world.buildings.find(b => b.progress >= 1 &&
      (kind === 'ox' ? b.kind === 'farm' : b.kind === 'storehouse' || b.kind === 'market'));
    if (!site) continue;
    const pasture = world.tiles.find(t => t.unlocked && t.terrain === 'grass' && !t.buildingId && !t.resource &&
      Math.hypot(t.gx-site.gx,t.gy-site.gy) <= 4 && !t.roadLevel);
    if (pasture) world.wildlife.push({id:kind+'_'+site.id, kind, gx:pasture.gx, gy:pasture.gy, z:0,
      vx:.21, vy:0, phase:0, color:'#ab6c3d'});
  }
  // Backfill cozy micro-fauna (ducks, forest deer, river koi, chickens, squirrels, heron) for legacy saves too
  let duckCount = 0;
  let deerCount = 0;
  let koiCount = 0;
  let chickenCount = 0;
  let squirrelCount = 0;
  let heronCount = 0;
  for (const w of world.wildlife) {
    if (w.kind === 'duck') duckCount++;
    else if (w.kind === 'deer') deerCount++;
    else if (w.kind === 'koi') koiCount++;
    else if (w.kind === 'chicken') chickenCount++;
    else if (w.kind === 'squirrel') squirrelCount++;
    else if (w.kind === 'heron') heronCount++;
  }
  if (duckCount < 2) {
    const waterTile = world.tiles.find((t) => t.unlocked && t.terrain === 'water' && !t.bridge && t.gy > 13 && t.gy < 27);
    if (waterTile) {
      world.wildlife.push({
        id: `duck_${duckCount}_${Math.floor(world.elapsed)}`,
        kind: 'duck',
        gx: waterTile.gx,
        gy: waterTile.gy,
        z: 0,
        vx: 0,
        vy: duckCount % 2 === 0 ? 0.34 : -0.32,
        phase: Math.random() * 6,
        color: '#276b53',
      });
    }
  }
  if (koiCount < 3) {
    const waterTile = world.tiles.find(
      (t) => t.unlocked && t.terrain === 'water' && t.gy > 15 + koiCount * 3 && t.gy < 28,
    );
    if (waterTile) {
      world.wildlife.push({
        id: `koi_${koiCount}_${Math.floor(world.elapsed)}`,
        kind: 'koi',
        gx: waterTile.gx,
        gy: waterTile.gy,
        z: 0,
        vx: 0.14,
        vy: koiCount % 2 === 0 ? 0.24 : -0.22,
        phase: Math.random() * 6,
        color: koiCount % 2 === 0 ? '#e8683a' : '#f2b844',
      });
    }
  }
  if (deerCount < 2) {
    const forestTile = world.tiles.find(
      (t) =>
        t.unlocked &&
        (t.terrain === 'forest_floor' || t.terrain === 'grass') &&
        !t.buildingId &&
        !t.roadLevel &&
        Math.hypot(t.gx - 12, t.gy - 16) < 8,
    );
    if (forestTile) {
      world.wildlife.push({
        id: `deer_${deerCount}_${Math.floor(world.elapsed)}`,
        kind: 'deer',
        gx: forestTile.gx,
        gy: forestTile.gy,
        z: 0,
        vx: 0.25,
        vy: 0.15,
        phase: Math.random() * 6,
        color: '#b97b49',
      });
    }
  }
  if (chickenCount < 2) {
    const farmOrHome = world.buildings.find((b) => b.kind === 'farm' || b.kind === 'house');
    const spot = farmOrHome
      ? tileAt(world, farmOrHome.gx + 1, farmOrHome.gy + 1) ?? tileAt(world, farmOrHome.gx - 1, farmOrHome.gy)
      : world.tiles.find((t) => t.unlocked && t.terrain === 'grass' && !t.buildingId);
    if (spot && spot.unlocked && spot.terrain !== 'water') {
      world.wildlife.push({
        id: `chicken_${chickenCount}_${Math.floor(world.elapsed)}`,
        kind: 'chicken',
        gx: spot.gx,
        gy: spot.gy,
        z: 0,
        vx: 0.2,
        vy: -0.15,
        phase: Math.random() * 6,
        color: chickenCount % 2 === 0 ? '#fbf6ea' : '#e2a35b',
      });
    }
  }
  if (squirrelCount < 2) {
    const woodTile = world.tiles.find((t) => t.unlocked && t.terrain === 'forest_floor' && !t.buildingId);
    if (woodTile) {
      world.wildlife.push({
        id: `squirrel_${squirrelCount}_${Math.floor(world.elapsed)}`,
        kind: 'squirrel',
        gx: woodTile.gx,
        gy: woodTile.gy,
        z: 0,
        vx: 0.4,
        vy: 0.25,
        phase: Math.random() * 6,
        color: '#b45f2c',
      });
    }
  }
  if (heronCount < 1) {
    const bankTile = world.tiles.find((t) => t.unlocked && t.terrain === 'sand' && !t.buildingId && !t.resource);
    if (bankTile) {
      world.wildlife.push({
        id: `heron_${Math.floor(world.elapsed)}`,
        kind: 'heron',
        gx: bankTile.gx,
        gy: bankTile.gy,
        z: 0,
        vx: 0.08,
        vy: 0.05,
        phase: Math.random() * 6,
        color: '#ffffff',
      });
    }
  }

}

function updateWildlife(world: WorldState, dt: number) {
  // Wildlife is never removed. Retry missing habitats on a short timer instead
  // of searching every simulation step while a coast remains locked.
  if ((wildlifeCheck.get(world) ?? -1) <= world.elapsed) {
    backfillWildlife(world);
    wildlifeCheck.set(world, world.elapsed + 2);
  }
  for (const w of world.wildlife) {
    w.phase += dt * 2.5;
    const call = world.miracle;
    if (call?.kind === 'gather' && ['deer','squirrel','bird','butterfly','chicken'].includes(w.kind)) {
      const dx = call.gx-w.gx, dy = call.gy-w.gy, distance = Math.hypot(dx,dy);
      const speed = w.kind === 'bird' ? 4 : 1.4;
      if (distance < 1.4) continue;
      const nx = w.gx + speed*dx/distance*dt, ny = w.gy + speed*dy/distance*dt;
      const t = tileAt(world,nx,ny);
      if (w.kind === 'bird' || w.kind === 'butterfly' ||
          (t?.unlocked && !t.buildingId && (t.terrain === 'grass' || t.terrain === 'forest_floor'))) {
        w.gx = nx; w.gy = ny;
        continue;
      }
    }
    if (w.kind === 'bird') {
      // Birds swoop slightly faster when passing over busy villagers (startled flutter feel)
      const nearBusy = world.villagers.some((v) => Math.abs(v.gx - w.gx) < 2.2 && Math.abs(v.gy - w.gy) < 2.2);
      const boost = nearBusy ? 1.55 : 1;
      w.gx += w.vx * boost * dt;
      w.gy += w.vy * boost * dt;
      if (w.gx < 0) w.gx = world.gridW - 1;
      if (w.gx > world.gridW) w.gx = 1;
      if (w.gy < 0) w.gy = world.gridH - 1;
      if (w.gy > world.gridH) w.gy = 1;
    } else if (w.kind === 'butterfly' || w.kind === 'firefly') {
      w.gx = Math.max(4, Math.min(world.gridW - 4, w.gx + Math.sin(w.phase * 0.9) * 0.4 * dt));
      w.gy = Math.max(4, Math.min(world.gridH - 4, w.gy + Math.cos(w.phase * 0.7) * 0.4 * dt));
    } else if (w.kind === 'sheep' || w.kind === 'ox' || w.kind === 'horse') {
      // Construction or planting can occupy the pasture while a sheep rests.
      const standing = tileAt(world, w.gx, w.gy);
      if (standing?.buildingId || standing?.resource || standing?.terrain !== 'grass') {
        let nearest = Infinity;
        let field = null;
        for (const t of world.tiles) {
          if (!t.unlocked || t.terrain !== 'grass' || t.buildingId || t.resource) continue;
          const d = (t.gx - w.gx)**2 + (t.gy - w.gy)**2;
          if (d < nearest) { nearest = d; field = t; }
        }
        if (field) { w.gx = field.gx; w.gy = field.gy; }
      }
      if (Math.random() < dt * 0.35) {
        w.vx = (Math.random() - 0.5) * 0.5;
        w.vy = (Math.random() - 0.5) * 0.5;
      }
      const nx = w.gx + w.vx * dt;
      const ny = w.gy + w.vy * dt;
      const t = tileAt(world, nx, ny);
      if (t && t.unlocked && t.terrain === 'grass' && !t.buildingId && !t.resource) {
        w.gx = nx;
        w.gy = ny;
      } else {
        w.vx = -w.vx;
        w.vy = -w.vy;
      }
    } else if (w.kind === 'deer') {
      // Forest deer graze peacefully, then raise heads & trot away if a villager gets close!
      const closeVillager = world.villagers.find((v) => Math.hypot(v.gx - w.gx, v.gy - w.gy) < 3.6);
      if (closeVillager) {
        const dx = w.gx - closeVillager.gx;
        const dy = w.gy - closeVillager.gy;
        const dist = Math.max(0.2, Math.hypot(dx, dy));
        w.vx = (dx / dist) * 1.15;
        w.vy = (dy / dist) * 1.15;
      } else if (Math.random() < dt * 0.4) {
        w.vx = (Math.random() - 0.5) * 0.52;
        w.vy = (Math.random() - 0.5) * 0.52;
      }
      const nx = w.gx + w.vx * dt;
      const ny = w.gy + w.vy * dt;
      const t = tileAt(world, nx, ny);
      if (t && t.unlocked && (t.terrain === 'grass' || t.terrain === 'forest_floor') && !t.buildingId) {
        w.gx = nx;
        w.gy = ny;
      } else {
        w.vx = -w.vx * 0.7;
        w.vy = -w.vy * 0.7;
      }
    } else if (w.kind === 'duck' || w.kind === 'koi') {
      const speedScale = w.kind === 'koi' ? 0.7 : 1;
      const nextY = w.gy + w.vy * speedScale * dt;
      const nextX = w.gx + Math.sin(w.phase * 0.45) * 0.16 * dt;
      const waterAtNext = nearbyWater(world, nextX, nextY);
      if (waterAtNext && nextY > 11 && nextY < 30) {
        w.gy = nextY;
        w.gx += (waterAtNext.gx - w.gx) * Math.min(1, dt * 1.6);
      } else {
        w.vy = -w.vy;
      }
    } else if (w.kind === 'chicken') {
      // Chickens peck happily around farms and cottages
      if (Math.random() < dt * 0.65) {
        const homeFarm = world.buildings.find((b) => b.kind === 'farm' || b.kind === 'house');
        if (homeFarm && Math.hypot(w.gx - homeFarm.gx, w.gy - homeFarm.gy) > 4.5) {
          w.vx = Math.sign(homeFarm.gx - w.gx) * 0.45;
          w.vy = Math.sign(homeFarm.gy - w.gy) * 0.45;
        } else {
          w.vx = (Math.random() - 0.5) * 0.55;
          w.vy = (Math.random() - 0.5) * 0.55;
        }
      }
      const nx = w.gx + w.vx * dt;
      const ny = w.gy + w.vy * dt;
      const t = tileAt(world, nx, ny);
      if (t && t.unlocked && (t.terrain === 'grass' || t.terrain === 'farmland') && !t.buildingId) {
        w.gx = nx;
        w.gy = ny;
      } else {
        w.vx = -w.vx;
        w.vy = -w.vy;
      }
    } else if (w.kind === 'squirrel') {
      // Squirrels dart briskly around woodland edges & dart away from walkers
      if (Math.random() < dt * 0.85) {
        w.vx = (Math.random() - 0.5) * 1.05;
        w.vy = (Math.random() - 0.5) * 1.05;
      }
      const nx = w.gx + w.vx * dt;
      const ny = w.gy + w.vy * dt;
      const t = tileAt(world, nx, ny);
      if (t && t.unlocked && (t.terrain === 'forest_floor' || t.terrain === 'grass') && !t.buildingId) {
        w.gx = nx;
        w.gy = ny;
      } else {
        w.vx = -w.vx;
        w.vy = -w.vy;
      }
    } else if (w.kind === 'heron') {
      // Herons wade serenely along sandy riverbanks
      if (Math.random() < dt * 0.25) {
        w.vx = (Math.random() - 0.5) * 0.24;
        w.vy = (Math.random() - 0.5) * 0.24;
      }
      const nx = w.gx + w.vx * dt;
      const ny = w.gy + w.vy * dt;
      const t = tileAt(world, nx, ny);
      if (t && t.unlocked && t.terrain === 'sand' && !t.buildingId) {
        w.gx = nx;
        w.gy = ny;
      } else {
        w.vx = -w.vx;
        w.vy = -w.vy;
      }
    } else if (w.kind === 'boat') {
      const nextY = w.gy + w.vy * dt;
      const waterAtNext = nearbyWater(world, w.gx, nextY);
      if (waterAtNext && nextY > 11 && nextY < 29) {
        w.gy = nextY;
        w.gx += (waterAtNext.gx - w.gx) * Math.min(1, dt * 2);
      } else {
        w.vy = -w.vy;
      }
    }
  }
}

function updateEnvironment(world: WorldState, dt: number, viewW: number, viewH: number): void {
  clearExpiredFestivals(world, dt);

  world.weatherTimer -= dt;
  if (!world.syncRealWeather && world.weatherTimer <= 0) {
    const prevWeather = world.weather;
    const r = Math.random();
    if (world.season === 'winter') {
      world.weather = r < 0.45 ? 'clear' : r < 0.85 ? 'rain' : 'blizzard';
    } else {
      world.weather = r < 0.54 ? 'clear' : r < 0.82 ? 'breeze' : 'rain';
    }
    world.weatherTimer = 42 + Math.random() * 48;
    // Rain clearing into sunny daytime summons a magical double rainbow!
    if (
      (prevWeather === 'rain' || prevWeather === 'storm') &&
      (world.weather === 'clear' || world.weather === 'breeze') &&
      world.season !== 'winter' &&
      world.timeOfDay >= 6.5 &&
      world.timeOfDay <= 18.2
    ) {
      world.rainbowTimer = 36;
      addChronicle(world, '雨后初霁！天边架起一道柔和的双彩虹，全镇居民纷纷抬头驻足观赏！', 'wonder');
      for (const v of world.villagers) {
        v.mood = Math.min(100, v.mood + 10);
        if (Math.random() < 0.5) v.bubble = { text: '彩虹🌈!', ttl: 3.4 };
      }
      if (Math.random() < 0.45) {
        discoverRelic(world, { catalogId: 'rainbow_dewdrop' });
      }
    }
  }

  // Smooth rainbow countdown & winter / high-harmony aurora glow!
  if (world.rainbowTimer > 0) {
    world.rainbowTimer = Math.max(0, world.rainbowTimer - dt);
  }
  const wantAurora =
    isNightHour(world.timeOfDay) &&
    world.weather !== 'rain' &&
    world.weather !== 'storm' &&
    (world.season === 'winter' || world.deityHarmony >= 42 || world.era >= 5);
  const targetAurora = wantAurora ? (world.season === 'winter' ? 0.92 : 0.62) : 0;
  world.auroraIntensity += (targetAurora - world.auroraIntensity) * Math.min(1, dt * 0.45);

  const isColdSnow = world.biome === 'alpine' || world.season === 'winter';
  if (!soundEngine.isMuted()) {
    soundEngine.updateRainAmbience(world.weather === 'rain' || world.weather === 'blizzard' ? (isColdSnow ? 0.25 : 0.72) : 0);
    soundEngine.tickDynamicSoundscape({
      nowMs: Date.now(),
      isNight: isNightHour(world.timeOfDay),
      isRaining: world.weather === 'rain' || world.weather === 'storm',
      hasCampfire: world.buildings.some((b) => b.kind === 'campfire'),
      hasClocktower: world.buildings.some((b) => b.kind === 'clocktower' && b.progress >= 1),
      hasSteamWorks: world.buildings.some((b) => b.kind === 'steam_works' && b.progress >= 1),
      tribeId: world.tribeId,
      timeOfDay: world.timeOfDay,
    });
  }

  // Update shooting stars across the night sky
  for (let i = world.shootingStars.length - 1; i >= 0; i--) {
    const st = world.shootingStars[i];
    st.life -= dt;
    st.x += st.vx * dt;
    st.y += st.vy * dt;
    if (st.life <= 0) world.shootingStars.splice(i, 1);
  }
  if (isNightHour(world.timeOfDay) && world.shootingStars.length < 2 && Math.random() < dt * 0.08) {
    world.shootingStars.push({
      x: 0.2 + Math.random() * 0.7,
      y: 0.04 + Math.random() * 0.18,
      vx: -0.26,
      vy: 0.14,
      life: 1.1,
      maxLife: 1.1,
    });
  }

  // Weather & seasonal particles
  if (world.weather === 'rain' || world.weather === 'blizzard') {
    const rate = isColdSnow ? (world.weather === 'blizzard' ? 32 : 16) : 44;
    for (let drops = Math.floor(dt * rate + Math.random()); drops > 0; drops--) {
      spawnParticle(world, {
        kind: isColdSnow ? 'snow' : 'rain',
        x: Math.random() * (viewW + 140) - 40,
        y: -10,
        z: 0,
        vx: isColdSnow ? (world.weather === 'blizzard' ? -60 : -18 + Math.random() * 34) : -90,
        vy: isColdSnow ? 42 + Math.random() * 34 : 490,
        vz: 0,
        maxLife: isColdSnow ? 9 : 1.9,
        size: isColdSnow ? 2.5 : 1.2,
        color: '#f2f8ff',
      });
    }
  } else if (world.weather === 'breeze' || world.season === 'spring' || world.season === 'autumn' || world.biome === 'sakura') {
    const rate = world.season === 'spring' || world.biome === 'sakura' ? 9 : world.season === 'autumn' ? 8 : 4;
    if (Math.random() < dt * rate) {
      const isAutumn = world.season === 'autumn';
      spawnParticle(world, {
        kind: isAutumn ? 'leaf_autumn' : 'petal',
        x: Math.random() * viewW,
        y: -8,
        z: 0,
        vx: 28 + Math.random() * 26,
        vy: 26 + Math.random() * 22,
        vz: 0,
        maxLife: 11,
        size: 3.2,
        color: isAutumn
          ? Math.random() > 0.45
            ? '#d96c3b'
            : '#e8ad4a'
          : world.biome === 'sakura' || world.season === 'spring'
            ? '#ffc4d8'
            : '#b7dc82',
      });
    }
  }

  // Tree fire & natural regrowth
  for (const t of resourceTiles(world)) {
    if (!t.unlocked || !t.resource) continue;
    if (t.resource.burning > 0) {
      t.resource.burning -= dt * (world.weather === 'rain' ? 5 : 1);
      if (Math.random() < dt * 8) {
        spawnParticle(world, {
          kind: 'spark',
          x: t.gx + (Math.random() - 0.5) * 0.4,
          y: t.gy + (Math.random() - 0.5) * 0.4,
          z: 1.2,
          vx: (Math.random() - 0.5) * 0.4,
          vy: (Math.random() - 0.5) * 0.4,
          vz: 1.4,
          maxLife: 0.6,
          size: 2.2,
          color: Math.random() > 0.5 ? '#ff7c3b' : '#ffe066',
        });
      }
      if (t.resource.burning <= 0) {
        t.resource.growth = 0.2;
      }
    } else if (t.resource.type === 'tree' && t.resource.growth < 1) {
      const rate = world.season === 'spring' ? 0.024 : world.season === 'winter' ? 0.004 : 0.012;
      t.resource.growth = Math.min(1, t.resource.growth + dt * rate);
    }
  }

  // Campfire embers/smoke particles (house & steam_works chimney smoke is handled smoothly by LightingLayer)
  for (const b of world.buildings) {
    if (b.progress < 1) continue;
    if (b.kind === 'campfire') {
      b.smokePhase += dt;
      if (b.smokePhase >= 0.55) {
        b.smokePhase = 0;
        spawnParticle(world, {
          kind: 'smoke',
          x: b.gx,
          y: b.gy,
          z: 0.8,
          vx: 0.14,
          vy: -0.06,
          vz: 0.62,
          maxLife: 2.1,
          size: 2.3,
          color: 'rgba(244, 247, 252, 0.34)',
        });
      }
    }
  }

  // Fireworks & Meteors
  for (let i = world.fireworks.length - 1; i >= 0; i--) {
    const fw = world.fireworks[i];
    fw.z += fw.vz * dt;
    if (fw.z >= fw.targetZ) {
      soundEngine.playFireworkBurst();
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        const spd = 1.6 + Math.random() * 2.2;
        spawnParticle(world, {
          kind: 'firework',
          x: fw.gx,
          y: fw.gy,
          z: fw.z,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          vz: (Math.random() - 0.3) * 2.2,
          maxLife: 1.2 + Math.random() * 0.4,
          size: 2.2,
          color: k % 4 === 0 ? '#ffffff' : fw.color,
        });
      }
      for (const v of world.villagers) {
        if (v.illness === 'none' && Math.random() < 0.65) {
          v.task = 'celebrate';
          v.taskTimer = 2.6;
          v.mood = Math.min(100, v.mood + 12);
          v.bubble = { text: ['好美✨', '烟花!!', '太治愈啦'][Math.floor(Math.random() * 3)], ttl: 2.8 };
        }
      }
      world.fireworks.splice(i, 1);
    }
  }

  for (let i = world.meteors.length - 1; i >= 0; i--) {
    const m = world.meteors[i];
    m.gx += m.vgx * dt;
    m.gy += m.vgy * dt;
    m.z += m.vz * dt;
    spawnParticle(world, {
      kind: 'spark',
      x: m.gx,
      y: m.gy,
      z: m.z,
      vx: (Math.random() - 0.5) * 1.1,
      vy: (Math.random() - 0.5) * 1.1,
      vz: 0.4,
      maxLife: 0.45,
      size: 2.4,
      color: '#ff9c4a',
    });
    if (m.z <= 0.3) {
      world.shake = 7;
      world.flash = 0.5;
      soundEngine.playMeteorImpact();
      for (let k = 0; k < 24; k++) {
        const a = Math.random() * Math.PI * 2;
        spawnParticle(world, {
          kind: 'spark',
          x: m.targetGx,
          y: m.targetGy,
          z: 0.5,
          vx: Math.cos(a) * (1.5 + Math.random() * 2.4),
          vy: Math.sin(a) * (1.5 + Math.random() * 2.4),
          vz: 1.5 + Math.random() * 2.4,
          maxLife: 0.85,
          size: 2.2,
          color: k % 2 === 0 ? '#ffd166' : '#ff7b47',
        });
      }
      // Drops 2 bonus star crystals on landing!
      deposit(world.resources, 'crystal', 2);
      world.meteors.splice(i, 1);
    }
  }

  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.kind === 'firework' || p.kind === 'spark') p.vz -= 2.4 * dt;
    if ((p.kind === 'rain' || p.kind === 'snow' || p.kind === 'petal' || p.kind === 'leaf_autumn') && p.y > viewH + 20) {
      world.particles.splice(i, 1);
    }
  }
}

export function applyWorldTool(world: WorldState, tool: ToolType, gx: number, gy: number, subjectId?: string): void {
  const tile = tileAt(world, gx, gy);
  if (!tile || !tile.unlocked) return;

  if (tool === 'inspect') {
    const hitPet = world.pets.find((p) => subjectId ? p.id === subjectId : Math.hypot(p.gx - gx, p.gy - gy) < 1.15);
    if (hitPet) {
      world.selectedPetId = hitPet.id;
      world.selectedVillagerId = null;
      world.selectedBuildingId = null;
      petAnimalByUser(world, hitPet);
      for (let k = 0; k < 4; k++) {
        spawnParticle(world, {
          kind: 'heal',
          x: hitPet.gx + (Math.random() - 0.5) * 0.4,
          y: hitPet.gy + (Math.random() - 0.5) * 0.4,
          z: 0.7,
          vx: (Math.random() - 0.5) * 0.25,
          vy: (Math.random() - 0.5) * 0.25,
          vz: 0.85,
          maxLife: 0.85,
          size: 1.9,
          color: '#ff9ec0',
        });
      }
      return;
    }
    const hitVillager = world.villagers.find((v) => subjectId ? v.id === subjectId : Math.hypot(v.gx - gx, v.gy - gy) < 1.2);
    if (hitVillager) {
      world.selectedVillagerId = hitVillager.id;
      world.selectedBuildingId = null;
      world.selectedPetId = null;
      hitVillager.mood = Math.min(100, hitVillager.mood + 5);
      hitVillager.bubble = { text: '你好呀 ♥', ttl: 2.2 };
      soundEngine.playPlop(580);
      return;
    }
    if (tile.buildingId) {
      world.selectedBuildingId = tile.buildingId;
      world.selectedVillagerId = null;
      world.selectedPetId = null;
      soundEngine.playPlop(460);
      return;
    }
    world.selectedVillagerId = null;
    world.selectedBuildingId = null;
    world.selectedPetId = null;
    return;
  }

  if (tool === 'bless_growth') {
    if (tile.terrain === 'water') {
      spawnParticle(world, {
        kind: 'ripple',
        x: gx,
        y: gy,
        z: 0.1,
        vx: 0,
        vy: 0,
        vz: 0,
        maxLife: 0.9,
        size: 2,
        color: 'rgba(220, 248, 255, 0.85)',
      });
      soundEngine.playPlop(520);
      return;
    }
    if (!tile.buildingId && !tile.resource && !tile.garden && !tile.roadLevel) {
      tile.resource = {
        type: Math.random() < 0.7 ? 'tree' : 'herb',
        amount: 10,
        maxAmount: 10,
        growth: 0.4,
        variant: Math.floor(Math.random() * 3),
        burning: 0,
      };
      world.terrainVersion += 1;
    } else if (tile.resource) {
      tile.resource.growth = 1;
      tile.resource.burning = 0;
    }
    for (const b of world.buildings) {
      if (b.progress < 1 && Math.hypot(b.gx - gx, b.gy - gy) < 4) {
        b.progress = Math.min(1, b.progress + 0.22);
        if (b.progress >= 1) finishConstruction(world, b);
      }
    }
    soundEngine.playPlop(480);
    return;
  }

  if (tool === 'heal_bless') {
    let healed = 0;
    for (const v of world.villagers) {
      if (Math.hypot(v.gx - gx, v.gy - gy) < 5) {
        if (v.illness !== 'none') {
          healVillager(v, undefined, world.dayCount);
          healed += 1;
        } else {
          v.mood = Math.min(100, v.mood + 12);
          v.health = Math.min(100, v.health + 15);
        }
      }
    }
    for (const beast of world.beasts) {
      if (Math.hypot(beast.gx - gx, beast.gy - gy) < 6) {
        beast.state = 'flee';
        beast.timer = 6;
      }
    }
    for (let k = 0; k < 12; k++) {
      spawnParticle(world, {
        kind: 'heal',
        x: gx + (Math.random() - 0.5) * 2.2,
        y: gy + (Math.random() - 0.5) * 2.2,
        z: 0.6,
        vx: 0,
        vy: 0,
        vz: 1.1,
        maxLife: 1.0,
        size: 2.6,
        color: '#8ff5ae',
      });
    }
    soundEngine.playBuildDone();
    if (healed > 0) {
      addChronicle(world, `一道温柔的治愈微光降下，${healed} 位病痛中的居民立刻康复了！`, 'wonder');
    }
    return;
  }

  if (tool === 'pave_road') {
    if (tile.terrain === 'water') {
      tile.bridge = true;
      tile.bridgeMaterial = 'stone';
      world.terrainVersion += 1;
      soundEngine.playPlop(440);
      addChronicle(world, '园丁之手在水面亲手架起了一座精致的石拱桥。', 'wonder');
      return;
    }
    if (!tile.buildingId) {
      tile.roadLevel = tile.roadLevel === 2 ? 0 : 2;
      tile.handPaved = tile.roadLevel === 2;
      tile.protectedPark = false;
      world.terrainVersion += 1;
      soundEngine.playPlop(490);
    }
    return;
  }

  if (tool === 'garden_park') {
    if (tile.terrain === 'water' || tile.buildingId) return;
    tile.protectedPark = true;
    tile.handPaved = false;
    tile.roadLevel = 0;
    if (!tile.resource) {
      tile.resource = {
        type: Math.random() < 0.65 ? 'tree' : 'herb',
        amount: 12,
        maxAmount: 12,
        growth: 0.9,
        variant: 1,
        burning: 0,
      };
    }
    world.terrainVersion += 1;
    soundEngine.playPlop(560);
    return;
  }

  if (tool === 'rain') {
    triggerQuickMiracle(world, 'rain');
    return;
  }

  if (tool === 'firework') {
    const colors = ['#ff85b3', '#ffd166', '#72efdd', '#90dbf4', '#cdb4db', '#ff9f68'];
    world.fireworks.push({
      gx,
      gy,
      z: 0.6,
      vz: 4.8,
      targetZ: 5.5 + Math.random() * 2.2,
      color: colors[Math.floor(Math.random() * colors.length)],
    });
    soundEngine.playPlop(540);
    return;
  }

  if (tool === 'invite') {
    const limit = populationRoom(world).limit;
    if (world.villagers.length >= limit) {
      addChronicle(world, '暂无新名额，可以在住户与家谱查看定居条件。', 'life');
      return;
    }
    if (tile.terrain === 'water') return;
    const used = new Set(world.villagers.map((v) => v.name));
    const v = createVillager(world, gx, gy, 'builder', used);
    v.settledDay = world.dayCount;
    world.villagers.push(v);
    houseFamilies(world);
    soundEngine.playBuildDone();
    addChronicle(world, `新旅人「${v.name}」应召而来，加入了群岛建设！`, 'wonder');
    return;
  }

  if (tool === 'meteor') {
    world.meteors.push({
      gx: gx - 4.5,
      gy: gy - 4.5,
      z: 9.5,
      vgx: 4.5,
      vgy: 4.5,
      vz: -9.5,
      targetGx: gx,
      targetGy: gy,
    });
    addChronicle(world, '一颗星辉流星划过天际，落下了珍贵的星辉水晶！', 'wonder');
  }
}

export { triggerQuickMiracle };

export function stepWorld(
  world: WorldState,
  rawDt: number,
  speedMultiplier: number,
  viewW = 1440,
  viewH = 900,
): void {
  const dt = Math.min(0.08, rawDt) * speedMultiplier;
  if (dt <= 0) return;

  if (world.miracle) advanceMiracle(world, rawDt);
  world.elapsed += dt;
  world.shake = Math.max(0, world.shake - dt * 15);
  world.flash = Math.max(0, world.flash - dt * 2.4);

  if (lifeTicks(world, Math.min(0.08, rawDt))) processLifeCycleDay(world);
  if (world.timeMode !== 'cycle') {
    if (world.timeMode === 'realtime') world.timeOfDay = getRealtimeHours();
    world.ecologySeconds += dt;
    if (world.ecologySeconds >= 240 - 1e-8) {
      world.ecologySeconds = Math.max(0, world.ecologySeconds - 240);
      advanceDayAndSeason(world);
    }
  } else {
    const prev = world.timeOfDay;
    world.timeOfDay = (world.timeOfDay + (dt / 160) * 24) % 24;
    if (world.timeOfDay < prev) {
      advanceDayAndSeason(world);
    }
  }

  advanceConditions(world,dt);
  tickCrisis(world, dt);
  updateVillagers(world, dt);
  updatePets(world, dt);
  updateCommunityEvent(world, dt);
  updateCeremonies(world, dt);
  updateBeasts(world, dt);
  updateMerchantShip(world, dt);
  updateSkyCrafts(world, dt);
  updateWildlife(world, dt);
  updateEnvironment(world, dt, viewW, viewH);

  world.plannerTimer -= dt;
  if (world.plannerTimer <= 0) {
    world.plannerTimer = 8;
    planNextCivilizationStep(world);
  }

  world.storyTimer -= dt;
  if (world.storyTimer <= 0) {
    world.storyTimer = 26 + Math.random() * 20;
    runStorytellerBeat(world);
  }

  // Living neighborhood gossip & community newspaper beats!
  world.newsTimer -= dt;
  if (world.newsTimer <= 0) {
    world.newsTimer = 30 + Math.random() * 22;
    generateCommunityGossip(world);
  }

  // Neighborhood night markets, outdoor cinemas, concerts & expos!
  if (!world.activeEvent && !world.crisis.active) {
    world.eventTimer -= dt;
    if (world.eventTimer <= 0) {
      world.eventTimer = 58 + Math.random() * 36;
      startCommunityEvent(world);
    }
  }

  // Cozy postcards written by villagers to the user!
  world.postcardTimer -= dt;
  if (world.postcardTimer <= 0) {
    world.postcardTimer = 85 + Math.random() * 55;
    sendPostcardFromWorld(world);
  }

  // Pending Dilemma auto-resolution & spawning (keeps autonomous world flowing even in wallpaper mode)
  if (world.pendingDilemma && !world.crisis.active) {
    world.pendingDilemma.ttl -= rawDt;
    if (world.pendingDilemma.ttl <= 0) {
      const autoOpt =
        world.pendingDilemma.options[Math.floor(Math.random() * world.pendingDilemma.options.length)];
      resolveDilemma(world, autoOpt.id, true);
    }
  } else if (!world.crisis.active) {
    world.dilemmaTimer -= dt;
    if (world.dilemmaTimer <= 0) {
      world.dilemmaTimer = 75 + Math.random() * 45;
      maybeSpawnDilemma(world);
    }
  }

  advancePomodoro(world, rawDt);
}

// A sleeping desktop can finish one active countdown without replaying thousands of ticks.
export function advancePomodoro(world: WorldState, rawDt: number): void {
  if (world.pomodoro.active) {
    world.pomodoro.remainingSec = Math.max(0, world.pomodoro.remainingSec - rawDt);
    if (world.pomodoro.remainingSec <= 0) {
      world.pomodoro.active = false;
      world.pomodoro.completedCount += 1;
      world.pomodoro.remainingSec = world.pomodoro.durationSec;
      for (let i = 0; i < 5; i++) {
        applyWorldTool(world, 'firework', 13 + i * 2.5, 16 + (i % 2) * 3);
      }
      soundEngine.playBuildDone();
      addChronicle(
        world,
        `🍅 恭喜完成第 ${world.pomodoro.completedCount} 轮桌面专注！全镇燃放盛大烟花为你喝彩！`,
        'milestone',
      );
    }
  }
}
