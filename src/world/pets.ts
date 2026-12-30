import { restoreFooting } from './footing';
import { advancePetTrip, petTrip, shelterCat, restWithOwner, playDogs, wetWeather } from './outings';
import { BASE_PET_LIMIT, populationRoom } from './households';
import { soundEngine } from '../engine/sound';
import { pushCommunityNews } from './communityNews';
import { createPet, resolveNeighborhood, tileAt } from './mapGen';
import { findPath, isWalkable, type GridPoint } from './pathfinding';
import { discoverRelic } from './postoffice';
import { addChronicle, appendDiary } from './storyteller';
import { NEIGHBORHOOD_META, type Pet, type PetSpecies, type Villager, type WorldState } from './types';

const FOLLOW_SPEED = 1.45;

export function spawnStrayPet(world: WorldState, species?: PetSpecies, nearGx?: number, nearGy?: number): Pet | null {
  if (world.pets.length >= (world.gridW > 42 ? populationRoom(world).petLimit : BASE_PET_LIMIT)) return null;

  let sx = nearGx;
  let sy = nearGy;
  if (sx === undefined || sy === undefined) {
    const candidates = world.tiles.filter(
      (t) => t.unlocked && (t.terrain === 'grass' || t.terrain === 'sand') && !t.buildingId,
    );
    if (candidates.length === 0) return null;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    sx = pick.gx;
    sy = pick.gy;
  }

  const existingNames = new Set([...world.pets, ...world.petMemories].map((p) => p.name));
  const pet = createPet(world, sx, sy, {
    species,
    status: 'stray',
    existingNames,
  });
  world.pets.push(pet);

  const hoodMeta = NEIGHBORHOOD_META[pet.neighborhood];
  const sp = pet.species === 'cat' ? '流浪小猫' : '流浪小狗';
  pushCommunityNews(world, {
    neighborhood: pet.neighborhood,
    category: 'pet',
    headline: `🐾 新来客！一只${sp}「${pet.name}」溜进了${hoodMeta.name}`,
    body: `它看起来有点怕生但又忍不住东闻西嗅，最喜欢${pet.favoriteThing}。路过的居民纷纷准备拿点小鱼干和肉骨头去交朋友。`,
  });
  addChronicle(world, `一只可爱的${sp}「${pet.name}」出现在${hoodMeta.name}街头。`, 'wonder');
  return pet;
}

export function adoptStrayPet(world: WorldState, pet: Pet, owner: Villager): void {
  pet.status = 'adopted';
  pet.ownerId = owner.id;
  pet.ownerName = owner.name;
  world.terrainVersion++;
  pet.affection = 88;
  pet.state = 'follow';
  pet.bubble = { text: '有家啦❤', ttl: 3.6 };

  if (!owner.petIds.includes(pet.id)) {
    owner.petIds.push(pet.id);
  }
  owner.mood = Math.min(100, owner.mood + 18);
  owner.bubble = { text: `收养${pet.name}啦🐾`, ttl: 3.6 };
  owner.thought = `终于把「${pet.name}」接回家啦，以后一起晒太阳！`;
  appendDiary(owner, `第 ${world.dayCount} 天收养了${pet.species === 'cat' ? '小猫' : '小狗'}「${pet.name}」。`);
  soundEngine.playBuildDone();

  const hoodMeta = NEIGHBORHOOD_META[owner.neighborhood];
  const sp = pet.species === 'cat' ? '流浪小猫' : '流浪小狗';
  addChronicle(world, `暖心喜讯：${owner.name} 正式收养了${sp}「${pet.name}」！`, 'wonder');
  pushCommunityNews(world, {
    neighborhood: owner.neighborhood,
    category: 'pet',
    headline: `🏠 暖心收养：${owner.name} 把${sp}「${pet.name}」正式领回了家！`,
    body: `经过这几天的投喂和陪伴，「${pet.name}」终于彻底敞开心扉，摇着尾巴跟着 ${owner.name} 进了${hoodMeta.name}的小屋，左邻右舍都送上了祝福。`,
  });
}

export function petAnimalByUser(world: WorldState, pet: Pet): void {
  pet.affection = Math.min(100, pet.affection + 20);
  pet.mood = Math.min(100, pet.mood + 15);
  pet.bubble = { text: pet.species === 'cat' ? '呼噜噜❤' : '摇尾巴❤', ttl: 2.8 };
  soundEngine.playPlop(pet.species === 'cat' ? 720 : 500);

  // If stray reaches high affection from user petting, closest resident happily adopts it!
  if (pet.status === 'stray' && pet.affection >= 60) {
    const candidate = world.villagers
      .filter((v) => v.stage !== 'child' && v.petIds.length < 2)
      .sort((a, b) => Math.hypot(a.gx - pet.gx, a.gy - pet.gy) - Math.hypot(b.gx - pet.gx, b.gy - pet.gy))[0];
    if (candidate) {
      adoptStrayPet(world, pet, candidate);
    }
  }
}

// Paths are transient, just like resident paths. Only the nap and its day
// travel with the save. Walk to an occupied tile via its legal approaches.
const trips = new WeakMap<Pet, GridPoint[]>();

export function sunbathe(w: WorldState, p: Pet, dt: number): boolean {
  if (p.species !== 'cat') return false;
  const sunny = w.weather === 'clear' && w.season !== 'winter' && w.timeOfDay >= 12 && w.timeOfDay < 16;
  const owner = p.ownerId && w.villagers.find(v => v.id === p.ownerId);
  const home = owner && w.buildings.find(b => b.id === owner.homeId && b.kind === 'house' && b.progress >= 1 && !b.burning);
  if (p.roofId) {
    if (sunny && home && home.id === p.roofId && p.state === 'nap' && p.stateTimer > 0) return true;
    p.roofId = undefined;
    p.state = 'wander';
    p.stateTimer = 0;
    p.targetGx = p.gx;
    p.targetGy = p.gy;
    return false;
  }
  if (!sunny || !home) {
    trips.delete(p);
    return false;
  }
  let route = trips.get(p);
  if (!route) {
    if (p.sunbathedDay === w.dayCount || w.pets.some(q => q.roofId === home.id)) return false;
    p.sunbathedDay = w.dayCount;
    route = findPath(w,p.gx,p.gy,home.gx,home.gy,home.id);
    const end = route[route.length - 1] ?? p;
    if (Math.round(end.gx) !== home.gx || Math.round(end.gy) !== home.gy || route.length > 22) return false;
    trips.set(p,route);
  }
  const goal = route[0] ?? home;
  const tile = tileAt(w,goal.gx,goal.gy);
  if (!tile?.unlocked || (tile.terrain === 'water' && !tile.bridge) ||
      (tile.buildingId && tile.buildingId !== home.id) || w.pets.some(q => q.roofId === home.id)) {
    trips.delete(p);
    return false;
  }
  const dx = goal.gx - p.gx, dy = goal.gy - p.gy;
  const d = Math.hypot(dx,dy);
  p.targetGx = goal.gx;
  p.targetGy = goal.gy;
  p.state = 'wander';
  if (d > dt * 1.6) {
    p.gx += dx * 1.6 * dt / d;
    p.gy += dy * 1.6 * dt / d;
    if (dx !== dy) p.facing = dx > dy ? 1 : -1;
  } else {
    p.gx = goal.gx;
    p.gy = goal.gy;
    route.shift();
    if (goal.gx === home.gx && goal.gy === home.gy) {
      trips.delete(p);
      p.roofId = home.id;
      p.state = 'nap';
      p.stateTimer = 20;
      p.bubble = { text: '暖烘烘的…', ttl: 3 };
    }
  }
  p.neighborhood = resolveNeighborhood(w,p.gx,p.gy);
  return true;
}

// Keep open-ground following cheap. Only plan a detour when the next step
// would enter water or hit an obstacle. Never persist waypoints across loads.
const detours = new WeakMap<Pet, { goal: GridPoint; steps: GridPoint[]; retryAt: number }>();
const tracking = new WeakMap<Pet, GridPoint & { since:number }>();

// Watch displacement, not animation. If a follower oscillates against the
// same wall, force A* once. Sleeping and resting near the owner never qualify.
function stalled(w: WorldState, p: Pet) {
  const anchor = tracking.get(p);
  if (!anchor || Math.hypot(anchor.gx-p.gx,anchor.gy-p.gy) > .6) {
    tracking.set(p,{gx:p.gx,gy:p.gy,since:w.elapsed});
    return false;
  }
  if (w.elapsed-anchor.since < 3) return false;
  tracking.delete(p);
  return true;
}

function followOwner(w: WorldState, p: Pet, owner: Villager, dt: number) {
  let plan = detours.get(p);
  if (plan && plan.retryAt > w.elapsed && Math.hypot(owner.gx-plan.goal.gx,owner.gy-plan.goal.gy) < 2) return;
  const stuck = stalled(w,p);
  if (stuck) plan = undefined;
  if (plan && (p.state !== 'follow' || Math.hypot(owner.gx-plan.goal.gx, owner.gy-plan.goal.gy) > 2)) plan = undefined;
  if (plan?.steps.length) {
    const next = plan.steps[0];
    if (Math.hypot(next.gx-p.gx, next.gy-p.gy) <= .2) plan.steps.shift();
  }
  let next = plan?.steps[0];
  if (!next || !isWalkable(tileAt(w,next.gx,next.gy))) {
    detours.delete(p);
    const gx = owner.gx + (Math.random() - .5) * .8;
    const gy = owner.gy + (Math.random() - .5) * .8;
    const step = FOLLOW_SPEED * dt / Math.hypot(gx-p.gx,gy-p.gy);
    if (!stuck && isWalkable(tileAt(w,p.gx+(gx-p.gx)*step,p.gy+(gy-p.gy)*step))) {
      next = {gx,gy};
    } else {
      const goal = tileAt(w,owner.gx,owner.gy);
      if (!goal) return;
      const steps = findPath(w,p.gx,p.gy,goal.gx,goal.gy);
      const end = steps.at(-1);
      // A* may return the nearest reachable bank for an isolated island.
      // Let the pet roam locally instead of retrying every frame at the edge.
      if (!end || Math.hypot(end.gx-owner.gx,end.gy-owner.gy) > 1.5) {
        detours.set(p,{goal,steps:[],retryAt:w.elapsed+4});
        p.state = 'wander';
        p.stateTimer = 0;
        p.targetGx = p.gx;
        p.targetGy = p.gy;
        return;
      }
      detours.set(p,{goal,steps,retryAt:0});
      next = steps[0];
    }
  }
  p.state = 'follow';
  p.targetGx = next.gx;
  p.targetGy = next.gy;
}

export function updatePets(world: WorldState, dt: number): void {
  const activeBeast = world.beasts.find((b) => b.state !== 'flee');

  for (const p of world.pets) {
    if (restoreFooting(world, p)) {
      detours.delete(p);
      tracking.delete(p);
      trips.delete(p);
    }
    p.phase += dt * (p.state === 'bark_beast' ? 9 : p.state === 'nap' ? 1.5 : 4.5);
    p.stateTimer -= dt;
    if (p.bubble) {
      p.bubble.ttl -= dt;
      if (p.bubble.ttl <= 0) p.bubble = null;
    }

    // Check if owner passed away -> pet becomes a cherished neighborhood stray again (seeking new loving home)
    if (p.status === 'adopted' && p.ownerId) {
      const owner = world.villagers.find((v) => v.id === p.ownerId);
      if (!owner) {
        p.status = 'stray';
        p.ownerId = null;
        p.ownerName = null;
        p.affection = 35;
        p.bubble = { text: '想念主人…', ttl: 3.2 };
      } else {
        p.ownerName = owner.name;
      }
    }

    // Brave dogs bark at & help chase away approaching wild beasts!
    if (p.species === 'dog' && activeBeast && Math.hypot(activeBeast.gx - p.gx, activeBeast.gy - p.gy) < 7.5) {
      p.state = 'bark_beast';
      const dx = activeBeast.gx - p.gx;
      const dy = activeBeast.gy - p.gy;
      const dist = Math.hypot(dx, dy) || 1;
      if (dx - dy !== 0) p.facing = dx - dy >= 0 ? 1 : -1;
      if (dist > 1.3) {
        const nx = p.gx + (dx / dist) * 2.1 * dt;
        const ny = p.gy + (dy / dist) * 2.1 * dt;
        const nt = tileAt(world, nx, ny);
        if (isWalkable(nt)) {
          p.gx = nx;
          p.gy = ny;
        }
      } else {
        activeBeast.hp -= dt * 1.4;
        if (!p.bubble) p.bubble = { text: '汪汪!冲呀!', ttl: 2.0 };
        if (activeBeast.hp <= 0) {
          activeBeast.state = 'flee';
          activeBeast.timer = 6;
          pushCommunityNews(world, {
            neighborhood: p.neighborhood,
            category: 'pet',
            headline: `🐕 社区英雄！小狗「${p.name}」勇敢吠退了闯入的${activeBeast.kind === 'wolf' ? '野狼' : '野猪'}！`,
            body: `居民们目睹「${p.name}」毫不畏惧地冲到镇口狂吠驱兽，全小区一致决定今晚给它加双份肉骨头！`,
          });
          if (Math.random() < 0.45) {
            discoverRelic(world, {
              catalogId: 'stray_bell_collar',
              discoveredBy: p.ownerName ?? p.name,
              neighborhood: p.neighborhood,
            });
          }
        }
      }
      p.neighborhood = resolveNeighborhood(world, p.gx, p.gy);
      continue;
    }

    // Stray interaction: nearby friendly villager pets & feeds it -> organic adoption!
    if (p.status === 'stray' && Math.random() < dt * 0.45) {
      const friendly = world.villagers.find(
        (v) => v.stage !== 'child' && v.petIds.length < 2 && Math.hypot(v.gx - p.gx, v.gy - p.gy) < 2.2,
      );
      if (friendly) {
        p.affection = Math.min(100, p.affection + 22);
        p.bubble = { text: p.species === 'cat' ? '蹭蹭~' : '摇尾巴!', ttl: 2.2 };
        friendly.bubble = { text: `摸摸${p.name}🐾`, ttl: 2.0 };
        friendly.mood = Math.min(100, friendly.mood + 6);
        if (p.affection >= 60) {
          adoptStrayPet(world, p, friendly);
          continue;
        }
      }
    }

    if (sunbathe(world, p, dt)) continue;
    if (!world.crisis.active && shelterCat(world,p,dt)) {
      detours.delete(p);
      tracking.delete(p);
      p.neighborhood=resolveNeighborhood(world,p.gx,p.gy);
      continue;
    }

    // Adopted pets comfort their owner when close
    if (p.status === 'adopted' && p.ownerId) {
      const owner = world.villagers.find((v) => v.id === p.ownerId);
      if (owner) {
        const distOwner = Math.hypot(owner.gx - p.gx, owner.gy - p.gy);
        if (distOwner < 2.0) {
          owner.mood = Math.min(100, owner.mood + dt * 1.2);
          if (owner.illness !== 'none') {
            owner.health = Math.min(100, owner.health + dt * 0.6);
          }
        }
        if (!world.crisis.active && distOwner<1.25 && !tileAt(world,p.gx,p.gy)?.bridge &&
            (owner.task==='pet_care' || Math.random()<dt*.32)) restWithOwner(p,owner);
        // Dogs love sticking close; cats follow half the time and nap the rest
        const followThreshold = p.species === 'dog' ? 2.4 : 5.5;
        if (p.state !== 'nap' && (distOwner > followThreshold ||
            (distOwner > 1.2 && tileAt(world,p.gx,p.gy)?.bridge))) {
          followOwner(world,p,owner,dt);
        } else { detours.delete(p); tracking.delete(p); }
        // Cats occasionally bring home a lucky clover / curio gift!
        if (p.species === 'cat' && distOwner < 2.2 && Math.random() < dt * 0.006) {
          discoverRelic(world, {
            catalogId: 'cat_clover',
            discoveredBy: `${owner.name}的${p.name}`,
            neighborhood: p.neighborhood,
          });
          p.bubble = { text: '叼来礼物🍀', ttl: 3.0 };
        }
      }
    }

    // Playful cats & dogs occasionally chase passing butterflies!
    if (!world.crisis.active && p.state==='wander' && !wetWeather(world) && Math.random()<dt*.55 && !playDogs(world,p)) {
      const butterfly = world.wildlife.find(
        (w) => w.kind === 'butterfly' && Math.hypot(w.gx - p.gx, w.gy - p.gy) < 3.4,
      );
      if (butterfly) {
        p.state = 'play';
        if (!petTrip(world, p, butterfly, 5)) p.state = 'wander';
        else p.stateTimer = 2.6;
        if (p.state === 'play' && !p.bubble) p.bubble = { text: '追蝴蝶🦋', ttl: 2.0 };
      }
    }

    advancePetTrip(world, p);
    // State movement
    if (p.state === 'nap') {
      if (p.stateTimer <= 0) {
        p.state = 'wander';
        p.stateTimer = 3 + Math.random() * 4;
      }
      continue;
    }

    const dx = p.targetGx - p.gx;
    const dy = p.targetGy - p.gy;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.2) {
      const spd = p.state === 'play' ? 1.75 : p.state === 'follow' ? FOLLOW_SPEED : 0.95;
      if (dx - dy !== 0) p.facing = dx - dy >= 0 ? 1 : -1;
      const step = Math.min(dist, spd * dt);
      const nx = p.gx + (dx / dist) * step;
      const ny = p.gy + (dy / dist) * step;
      const nt = tileAt(world, nx, ny);
      // A roof nap or building placement can leave the start cell occupied.
      // Let the pet walk out, but never enter another blocked tile.
      if (isWalkable(nt) || (nt?.buildingId && nt === tileAt(world,p.gx,p.gy))) {
        p.gx = nx;
        p.gy = ny;
      } else {
        detours.delete(p);
        p.stateTimer = 0;
        p.targetGx = p.gx;
        p.targetGy = p.gy;
      }
    } else if (p.stateTimer <= 0) {
      // Pick next playful or cozy pet behavior
      const roll = Math.random();
      if (p.species === 'cat' && roll < 0.38) {
        p.state = 'nap';
        p.stateTimer = 5 + Math.random() * 5;
        p.bubble = { text: 'zZ 🐱', ttl: 2.4 };
      } else if (p.status === 'stray' && roll < 0.62) {
        p.state = 'beg';
        p.stateTimer = 3.5;
        p.bubble = { text: p.species === 'cat' ? '喵~求投喂' : '汪~求摸摸', ttl: 2.6 };
      } else {
        p.state = roll < 0.82 ? 'wander' : 'play';
        p.stateTimer = 3 + Math.random() * 4;
        const rx = Math.max(6, Math.min(world.gridW - 6, Math.round(p.gx + (Math.random() - 0.5) * 6)));
        const ry = Math.max(6, Math.min(world.gridH - 6, Math.round(p.gy + (Math.random() - 0.5) * 6)));
        const dest = tileAt(world, rx, ry);
        if (dest && isWalkable(dest)) petTrip(world, p, dest, 8);
      }
    }

    p.neighborhood = resolveNeighborhood(world, p.gx, p.gy);
  }

  // Occasionally a new stray cat or dog wanders into town so streets stay lively
  const strayCount = world.pets.filter((p) => p.status === 'stray').length;
  if (strayCount < 2 && Math.random() < dt * 0.008 && world.pets.length < populationRoom(world).petLimit) {
    spawnStrayPet(world);
  }
}
