import { reachableTiles } from './frontier';
import { isWalkable } from './pathfinding';
import { recordHome, closeKin, houseFamilies } from './households';
import { soundEngine } from '../engine/sound';
import { pushCommunityNews } from './communityNews';
import { nextId, resolveNeighborhood, tileAt } from './mapGen';
import { addChronicle, appendDiary } from './storyteller';
import type { Building, Tile, Villager, WorldCeremony, WorldState } from './types';

// The midpoint is only a preference. An expanded district may be separated
// from the original zone by a gap, even when both residents live there.
function findCeremonySpot(world: WorldState, a: Villager, b?: Villager) {
  const area = reachableTiles(world.tiles, world.gridW, a);
  const other = b && tileAt(world, b.gx, b.gy);
  if (b && (!other || !area.has(other))) return;
  const x = b ? (a.gx + b.gx) / 2 : a.gx;
  const y = b ? (a.gy + b.gy) / 2 : a.gy;
  let spot: Tile | undefined;
  let best = Infinity;
  for (const t of area) {
    if (!isWalkable(t) || t.terrain === 'water' || t.bridge || t.garden || t.handPaved) continue;
    const d = Math.hypot(t.gx - x, t.gy - y);
    const score = d + (d < 1.2 ? 3 : 0) + (t.zone === a.tribeId ? 0 : 2) + (t.resource?.type === 'tree' ? 5 : 0);
    if (score < best) { best = score; spot = t; }
  }
  return spot;
}

export function startWeddingCeremony(world: WorldState, a: Villager, b: Villager): WorldCeremony | null {
  const spot = findCeremonySpot(world, a, b);
  if (!spot) return null;
  const home = world.buildings.find(h => h.kind === 'house' && h.id === a.homeId)
    ?? world.buildings.find(h => h.kind === 'house' && h.id === b.homeId);
  if (home) {
    home.weddingDay = world.dayCount;
    recordHome(home, world.dayCount, a.name + ' 与 ' + b.name + ' 成婚');
    world.terrainVersion++;
  }
  const ceremony: WorldCeremony = {
    id: nextId('cer'),
    kind: 'wedding',
    tribeId: a.tribeId,
    gx: spot.gx,
    gy: spot.gy,
    title: `${a.name} & ${b.name} 的森林婚礼`,
    subjectName: `${a.name} ❤ ${b.name}`,
    participants: [a.name, b.name],
    timer: 28,
    maxTimer: 28,
  };
  world.ceremonies.push(ceremony);
  if (world.ceremonies.length > 3) world.ceremonies.shift();

  // Bring the happy couple directly to the floral arch!
  a.gx = spot.gx - 0.35;
  a.gy = spot.gy + 0.25;
  a.neighborhood = resolveNeighborhood(world, a.gx, a.gy);
  a.path = [];
  a.task = 'attend_ceremony';
  a.taskTimer = 26;
  a.bubble = { text: `嫁给你啦💐❤`, ttl: 4.5 };

  b.gx = spot.gx + 0.35;
  b.gy = spot.gy + 0.25;
  b.neighborhood = resolveNeighborhood(world, b.gx, b.gy);
  b.path = [];
  b.task = 'attend_ceremony';
  b.taskTimer = 26;
  b.bubble = { text: `执子之手💍❤`, ttl: 4.5 };

  soundEngine.playBuildDone();
  pushCommunityNews(world, {
    neighborhood: resolveNeighborhood(world, spot.gx, spot.gy),
    category: 'event',
    headline: `💒 喜结良缘！${a.name} 与 ${b.name} 正在鲜花拱门下举行浪漫婚礼！`,
    body: `部落广场铺上了红地毯、挂起玫瑰花门，街坊邻里和小猫小狗都围过来鼓掌撒花，空气里全是甜甜的幸福味道！`,
  });
  return ceremony;
}

export function startFuneralCeremony(
  world: WorldState,
  departed: Villager,
  cause: 'age' | 'illness' | 'disaster',
  epitaph: string,
): WorldCeremony | null {
  const spot = findCeremonySpot(world, departed);
  if (!spot) return null;
  const ceremony: WorldCeremony = {
    id: nextId('cer'),
    kind: 'funeral',
    tribeId: departed.tribeId,
    gx: spot.gx,
    gy: spot.gy,
    title: `送别 ${departed.name}`,
    subjectName: departed.name,
    participants: [departed.name],
    timer: 24,
    maxTimer: 24,
    epitaph,
    memorialPlaced: false,
  };
  world.ceremonies.push(ceremony);
  if (world.ceremonies.length > 3) world.ceremonies.shift();

  pushCommunityNews(world, {
    neighborhood: resolveNeighborhood(world, spot.gx, spot.gy),
    category: 'crisis',
    headline: `🕯 温柔告别：部落居民正点亮祈福烛台送别「${departed.name}」`,
    body:
      cause === 'age'
        ? `${departed.name} 走完了温暖充实的一生，亲友们手捧白花围在草坡烛台旁，目送点点星光缓缓升向夜空。`
        : `街坊们在草坡为遗憾离世的 ${departed.name} 点起白烛献花，愿微风带去大家最深切的思念。`,
  });
  return ceremony;
}

export function startBirthCeremony(world: WorldState, parent: Villager, child: Villager): WorldCeremony | null {
  const spot = findCeremonySpot(world, parent);
  if (!spot) return null;
  const ceremony: WorldCeremony = {
    id: nextId('cer'),
    kind: 'birth',
    tribeId: parent.tribeId,
    gx: spot.gx,
    gy: spot.gy,
    title: `迎接新生命「${child.name}」`,
    subjectName: child.name,
    participants: [parent.name, child.name],
    timer: 20,
    maxTimer: 20,
  };
  world.ceremonies.push(ceremony);
  if (world.ceremonies.length > 3) world.ceremonies.shift();

  soundEngine.playBuildDone();
  pushCommunityNews(world, {
    neighborhood: resolveNeighborhood(world, spot.gx, spot.gy),
    category: 'event',
    headline: `👶 添丁之喜！${parent.name} 家迎来新生儿「${child.name}」`,
    body: `家门口挂起了暖光摇篮灯笼和彩色气球，邻里们纷纷提着蜂蜜与鲜花前来道喜！`,
  });
  return ceremony;
}

export function canMarry(a: Villager, b: Villager) {
  return a.stage === 'adult' && b.stage === 'adult' && !a.partnerId && !b.partnerId &&
    !a.partnerName && !b.partnerName && !closeKin(a,b) && !a.children.includes(b.name) && !b.children.includes(a.name);
}

export function wedding(w: WorldState, a: Villager, b: Villager) {
  if (!canMarry(a,b) || !w.villagers.includes(a) || !w.villagers.includes(b)) return null;
  if ([a,b].some(v => v.illness !== 'none' || v.carrying || v.task === 'attend_ceremony')) return null;
  const event = startWeddingCeremony(w,a,b);
  if (!event) return null;
  a.partnerName = b.name; b.partnerName = a.name; a.partnerId = b.id; b.partnerId = a.id;
  houseFamilies(w);
  const line = a.name + ' 与 ' + b.name + ' 在花门下结为伴侣。';
  for (const v of [a,b]) appendDiary(v, '第 ' + w.dayCount + ' 天，' + line);
  addChronicle(w,line,'wonder');
  return event;
}

export function hostVillageWedding(w: WorldState) {
  for (const a of w.villagers) {
    for (const b of w.villagers) {
      const event = wedding(w,a,b);
      if (event) return event;
    }
  }
  addChronicle(w,'花门留待下次。暂时没有两位空闲且适合结婚的居民。');
  return null;
}

export function updateCeremonies(world: WorldState, dt: number): void {
  for (let i = world.ceremonies.length - 1; i >= 0; i--) {
    const c = world.ceremonies[i];
    c.timer -= dt;

    // Ambient ceremony particles!
    if (world.particles.length < 240 && Math.random() < dt * 4.2) {
      if (c.kind === 'wedding') {
        world.particles.push({
          kind: 'heart',
          x: c.gx + (Math.random() - 0.5) * 1.4,
          y: c.gy + (Math.random() - 0.5) * 1.4,
          z: 1.4,
          vx: (Math.random() - 0.5) * 0.4,
          vy: (Math.random() - 0.5) * 0.4,
          vz: 0.9,
          life: 1.5,
          maxLife: 1.5,
          size: 2.3,
          color: Math.random() > 0.45 ? '#ff85a8' : '#ffd875',
        });
      } else if (c.kind === 'funeral') {
        // Gentle golden ascending soul starlight
        world.particles.push({
          kind: 'heal',
          x: c.gx + (Math.random() - 0.5) * 0.9,
          y: c.gy + (Math.random() - 0.5) * 0.9,
          z: 0.9,
          vx: (Math.random() - 0.5) * 0.15,
          vy: -0.1,
          vz: 1.05,
          life: 2.1,
          maxLife: 2.1,
          size: 2.1,
          color: Math.random() > 0.4 ? '#fff2be' : '#c9e8ff',
        });
      } else {
        world.particles.push({
          kind: 'spark',
          x: c.gx + (Math.random() - 0.5) * 1.1,
          y: c.gy + (Math.random() - 0.5) * 1.1,
          z: 1.3,
          vx: (Math.random() - 0.5) * 0.7,
          vy: (Math.random() - 0.5) * 0.7,
          vz: 1.1,
          life: 1.1,
          maxLife: 1.1,
          size: 2.0,
          color: Math.random() > 0.5 ? '#ffe680' : '#9ee8ff',
        });
      }
    }

    if (c.timer <= 0) {
      // When a funeral concludes, place the serene permanent memorial stone!
      if (c.kind === 'funeral' && !c.memorialPlaced) {
        c.memorialPlaced = true;
        const tile = tileAt(world, c.gx, c.gy);
        if (
          tile &&
          tile.unlocked &&
          !tile.buildingId && !tile.garden && !tile.handPaved &&
          tile.terrain !== 'water' &&
          world.buildings.filter((b) => b.kind === 'memorial').length < 10
        ) {
          const memorial: Building = {
            id: nextId('bld'),
            tribeId: c.tribeId,
            kind: 'memorial',
            gx: tile.gx,
            gy: tile.gy,
            level: 1,
            targetLevel: 1,
            progress: 1,
            variant: 0,
            builtDay: world.dayCount,
            builtBy: world.villagers.slice(0, 2).map((m) => m.name),
            burning: 0,
            smokePhase: 0,
            note: c.epitaph ?? `${c.subjectName} · 化作微境星辰。`,
          };
          tile.buildingId = memorial.id;
          world.buildings.push(memorial);
          addChronicle(world, `告别仪式落幕，草坡上为「${c.subjectName}」立起了一座静谧纪念碑。`, 'memorial');
        }
      }
      world.ceremonies.splice(i, 1);
    }
  }
}
