import { advanceTransition, localEra } from './evolution';
import { advanceSociety } from './heritage';
import { remember } from './renewal';
import { addChronicle, appendDiary } from './chronicle';
import { agePets, welcomeYoung } from './petLife';
import { portsClosed } from './hazards';
import { finishConstruction } from './houses';
import { closeKin, expectantCouple, houseFamilies, passPetsToFamily, populationRoom, recordHome } from './households';
import { deposit } from './resources';
import { soundEngine } from '../engine/sound';
import { startBirthCeremony, startFuneralCeremony, startWeddingCeremony } from './ceremonies';
import { createVillager, nextId, tileAt } from './mapGen';
import { discoverRelic, sendPostcardFromWorld } from './postoffice';
import {
  SEASON_LABEL,
  type Building,
  type SeasonType,
  type Villager,
  type VillagerRole,
  type WorldState,
} from './types';

export { addChronicle, appendDiary };

const SEASONS_ORDER: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];

export function advanceDayAndSeason(world: WorldState): void {
  world.dayCount += 1;
  advanceTransition(world);
  for (const v of world.villagers) {
    if (v.thanksDue && v.thanksDue <= world.dayCount) {
      delete v.thanksDue;
      sendPostcardFromWorld(world, { sender: v, title: '那份点心，我记得', stamp: '🌾',
        message: '你送来的点心，我留了一半给邻居。今早我们坐在屋檐下一起吃完了。下次路过，记得来坐坐。' });
    }
  }

  // Record daily snapshot for Almanac history charts
  world.history.push({
    day: world.dayCount,
    pop: world.villagers.length,
    food: Math.floor(world.resources.food),
    wood: Math.floor(world.resources.wood),
    stone: Math.floor(world.resources.stone),
    buildings: world.buildings.length,
  });
  if (world.history.length > 45) {
    world.history.shift();
  }

  // Daily food consumption & winter survival pressure
  const foodNeeded = Math.max(2, Math.ceil(world.villagers.length * (world.season === 'winter' ? 1.15 : 0.7)));
  if (world.resources.food >= foodNeeded) {
    world.resources.food -= foodNeeded;
  } else {
    world.resources.food = 0;
    // Food shortage lowers mood & weakens health slightly
    for (const v of world.villagers) {
      v.mood = Math.max(15, v.mood - 12);
      v.health = Math.max(30, v.health - 6);
    }
    addChronicle(world, '粮仓告急！居民们勒紧腰带，急需开垦更多麦田或盼望商船补给。', 'crisis');
  }

  // Season rotation every 5 days
  if (world.autoSeason) {
    world.seasonDay += 1;
    if (world.seasonDay > 5) {
      world.seasonDay = 1;
      const nextIdx = (SEASONS_ORDER.indexOf(world.season) + 1) % SEASONS_ORDER.length;
      world.season = SEASONS_ORDER[nextIdx];
      world.terrainVersion += 1;

      const festName =
        world.season === 'spring'
          ? '春樱播种节'
          : world.season === 'summer'
            ? '仲夏流萤夜'
            : world.season === 'autumn'
              ? '金秋丰收集市'
              : '冬日暖灯节';
      world.festival = { name: festName, timer: 32 };
      addChronicle(
        world,
        `季节更迭，微境步入「${SEASON_LABEL[world.season]}」，全镇欢庆「${festName}」！`,
        'wonder',
      );
      for (const v of world.villagers) {
        v.mood = Math.min(100, v.mood + 14);
        v.bubble = { text: `${festName}✨`, ttl: 3.5 };
      }
      sendPostcardFromWorld(world, {
        title: `换季问候：欢迎来到${SEASON_LABEL[world.season]}`,
        message: `微境正式换上了「${SEASON_LABEL[world.season]}」的新装，大家正在热闹筹备「${festName}」！别忘了抬头看看云端和街巷的变化呀。`,
        stamp: world.season === 'spring' ? '🌸' : world.season === 'summer' ? '🌻' : world.season === 'autumn' ? '🍁' : '❄️',
      });
    }
  }

  processLifeCycleDay(world, world.lifePace === 'rapid');
  welcomeYoung(world);
  advanceSociety(world);
  world.history[world.history.length - 1].prosperity = world.society.rating;
}

function erectMemorialFor(world: WorldState, v: Villager, cause: 'age' | 'illness' | 'disaster'): void {
  const epitaph = cause === 'disaster'
    ? v.name + '（' + v.ageDays + ' 岁）· 在灾难中离世，故乡会永远记得你。'
    : cause === 'age'
      ? `${v.name}（享年 ${v.ageDays} 岁）· 参与修建 ${v.buildingsHelped} 座建筑，化作微境星辰。`
      : `${v.name}（年仅 ${v.ageDays} 岁）· 遗憾病逝，激励小镇更加重视杏林医术。`;

  // Hold a tender funeral farewell ceremony first (memorial stone is erected upon ceremony completion,
  // or immediately placed alongside if many ceremonies are running).
  const cer = startFuneralCeremony(world, v, cause, epitaph);

  // Also ensure a permanent memorial is erected cleanly for immediate chronicle/state consistency
  const bestTile = cer && tileAt(world, cer.gx, cer.gy);
  if (
    cer && bestTile &&
    bestTile.unlocked &&
    bestTile.terrain !== 'water' &&
    !bestTile.buildingId && !bestTile.garden && !bestTile.handPaved &&
    world.buildings.filter((b) => b.kind === 'memorial').length < 10
  ) {
    const memorial: Building = {
      id: nextId('bld'),
      tribeId: v.tribeId,
      kind: 'memorial',
      gx: bestTile.gx,
      gy: bestTile.gy,
      level: 1,
      targetLevel: 1,
      progress: 1,
      variant: 0,
      builtDay: world.dayCount,
      builtBy: world.villagers.slice(0, 2).map((m) => m.name),
      burning: 0,
      smokePhase: 0,
      note: epitaph,
    };
    bestTile.buildingId = memorial.id;
    world.buildings.push(memorial);
    cer.memorialPlaced = true;
  }

  addChronicle(world, epitaph, 'memorial');

  // Friends, partner & children walk over to attend the farewell funeral ceremony!
  for (const other of world.villagers) {
    if (other.id === v.id) continue;
    if (other.partnerId === v.id) {
      other.partnerId = undefined;
      other.partnerName = null;
    }
    if (other.friends.includes(v.name) || other.parents.includes(v.name) || other.tribeId === v.tribeId) {
      other.mood = Math.max(25, other.mood - 14);
      other.task = 'mourn';
      other.taskTimer = 14;
      other.bubble = { text: `送别${v.name}🕯`, ttl: 4.5 };
      appendDiary(other, `第 ${world.dayCount} 天，去草坡烛台前向 ${v.name} 献了一束白花告别。`);
    }
  }
}

// Shared cleanup also preserves family, pets and memorials after a severe incident.
function recordDeparture(world: WorldState, v: Villager, cause: 'age' | 'illness' | 'disaster') {
  world.deceasedCount++;
  remember(world, 'people', `${v.name}走完了 ${v.ageDays} 年，曾参与修建 ${v.buildingsHelped} 座建筑。`, false);
  passPetsToFamily(world, v);
  erectMemorialFor(world, v, cause);
  if (world.selectedVillagerId === v.id) world.selectedVillagerId = null;
}

export function loseResidentToDisaster(world: WorldState, v: Villager) {
  if (world.crisis.mode !== 'harsh' || world.villagers.length <= 6 || v.stage === 'child' || !world.villagers.includes(v)) return;
  world.villagers = world.villagers.filter(o => o !== v);
  recordDeparture(world, v, 'disaster');
  houseFamilies(world);
}

export function processLifeCycleDay(world: WorldState, age = true): void {
  let needsHousing = false;
  const departed: Array<{ v: Villager; cause: 'age' | 'illness' }> = [];

  if (age) agePets(world);
  for (const v of world.villagers) {
    if (age) v.ageDays += 1;

    // Child -> Adult coming of age!
    if (v.stage === 'child' && v.ageDays >= 4) {
      v.stage = 'adult';
      const inheritRoles: VillagerRole[] = ['builder', 'farmer', 'healer', 'guard', 'scholar', 'engineer'];
      const mentor = world.villagers.find(o => o.stage !== 'child' && v.parentIds?.includes(o.id)) ??
        world.villagers.find(o => o.stage === 'elder' || (o.stage === 'adult' && o.skillXp >= 100));
      v.mentorId = mentor?.id;
      v.mentorName = mentor?.name;
      v.role = v.talent ?? mentor?.role ?? inheritRoles[Math.floor(Math.random() * inheritRoles.length)];
      if (mentor) v.skillXp = Math.min(45, Math.floor(mentor.skillXp * 0.25));
      if (v.talent) v.skillXp += 45;
      needsHousing = true;
      v.bubble = { text: '我长大啦!✨', ttl: 3.5 };
      appendDiary(v, `第 ${world.dayCount} 天正式成年，${mentor ? `跟随${mentor.name}学艺` : '加入小镇建设队伍'}。`);
      addChronicle(world, `少年「${v.name}」长大成人，正式加入小镇建设队伍！`, 'growth');
    }

    // Adult -> Silver-haired Elder mentor
    if (v.stage === 'adult' && v.ageDays >= 26) {
      v.stage = 'elder';
      v.hairColor = '#e2e5ec';
      v.skillXp = Math.max(v.skillXp, 120);
      v.thought = '看着年轻一辈把小镇越建越美，心里真踏实。';
      appendDiary(v, `第 ${world.dayCount} 天鬓生银发，开始向年轻人传授手艺。`);
    }

    // Natural passing of old age or untreated critical illness
    if (v.ageDays >= v.maxAgeDays) {
      departed.push({ v, cause: 'age' });
    } else if (v.health <= 0) {
      departed.push({ v, cause: 'illness' });
    }
  }

  if (departed.length > 0) {
    const deadIds = new Set(departed.map((d) => d.v.id));
    world.villagers = world.villagers.filter((v) => !deadIds.has(v.id));
    needsHousing = true;
    for (const d of departed) recordDeparture(world, d.v, d.cause);
  }

  // Couples with a home & enough food can welcome a new child!
  if (needsHousing) houseFamilies(world);
  if (!world.crisis.active && world.resources.food >= 20 && world.villagers.length < populationRoom(world).automatic) {
    const couple = expectantCouple(world);
    if (couple && Math.random() < 0.35) {
      const { parent, partner, home } = couple;
      const used = new Set(world.villagers.map((m) => m.name));
      const child = createVillager(world, parent.gx, parent.gy, 'pioneer', used, {
        stage: 'child',
        familyName: parent.familyName,
        parents: [parent.name, partner.name],
        tribeId: parent.tribeId,
      });
      child.homeId = home.id;
      child.parentIds = [parent.id, partner.id];
      child.generation = 1 + Math.max(parent.generation ?? 1, partner.generation ?? 1);
      child.trait = Math.random() < .5 ? parent.trait : partner.trait;
      if (Math.random() < .09) {
        const crafts = ['builder','healer','engineer','scholar'] as const;
        child.talent = crafts[Math.floor(Math.random() * crafts.length)];
        appendDiary(child, '家人说我从小就有过人的天赋。');
      }
      child.neighborhood = parent.neighborhood;
      child.hairColor = partner.hairColor;
      child.skinColor = parent.skinColor;
      recordHome(home, world.dayCount, child.name + ' 出生');
      parent.children.push(child.name);
      partner.children.push(child.name);
      world.villagers.push(child);
      world.terrainVersion++;
      startBirthCeremony(world, parent, child);
      remember(world, 'people', `${parent.name}与${partner.name}的孩子${child.name}出生，家谱续到了第 ${child.generation} 代。`, false);
      addChronicle(
        world,
        `${parent.name}与${partner.name}迎来了新生命「${child.name}」，部落举行摇篮庆典！`,
        'wonder',
      );
      appendDiary(parent, `第 ${world.dayCount} 天，孩子「${child.name}」出生了！`);
    }
  }

  // Anti-extinction safeguard: if population falls dangerously low, wandering pioneers arrive
  if (world.villagers.length <= 2) {
    const used = new Set(world.villagers.map((m) => m.name));
    const roles: VillagerRole[] = ['builder', 'healer'];
    const names: string[] = [];
    for (const r of roles) {
      const newcomer = createVillager(world, 17, 19, r, used);
      used.add(newcomer.name);
      names.push(newcomer.name);
      world.villagers.push(newcomer);
    }
    houseFamilies(world);
    addChronicle(
      world,
      `危难之际，远方旅人 ${names.join('、')} 闻讯渡河而来，为微境重燃文明火种！`,
      'milestone',
    );
  }
}

export function spawnWildBeast(world: WorldState, forcedKind?: 'wolf' | 'boar'): boolean {
  if (world.beasts.length >= 3) return false;
  const kind: 'wolf' | 'boar' =
    forcedKind ?? (world.season === 'winter' || world.timeOfDay >= 19 || world.timeOfDay < 6 ? 'wolf' : 'boar');

  // Spawn near edge of unlocked wilderness forest
  const edgeTiles = world.tiles.filter(
    (t) =>
      t.unlocked &&
      (t.terrain === 'forest_floor' || t.terrain === 'grass') &&
      !t.buildingId &&
      Math.hypot(t.gx - 17, t.gy - 19) > 6.5,
  );
  if (edgeTiles.length === 0) return false;
  const spawn = edgeTiles[Math.floor(Math.random() * edgeTiles.length)];

  world.beasts.push({
    id: nextId('bst'),
    kind,
    gx: spawn.gx,
    gy: spawn.gy,
    vx: 0,
    vy: 0,
    hp: kind === 'wolf' ? 3 : 2,
    state: 'prowl',
    timer: 26,
    phase: Math.random() * Math.PI * 2,
  });

  addChronicle(
    world,
    kind === 'wolf'
      ? '密林深处潜出了一匹「夜影灰狼」，正在试探小镇边界！'
      : '一头贪吃的「荒野山猪」溜出树林，盯上了村里的麦田！',
    'crisis',
  );
  return true;
}

export function spawnMerchantShip(world: WorldState): boolean {
  if (world.merchantShip || portsClosed(world.crisis)) return false;
  const dock = world.buildings.find((b) => b.kind === 'dock' && b.progress >= 1);
  if (!dock) return false;

  const waterNearDock = world.tiles.find(
    (t) => t.terrain === 'water' && Math.hypot(t.gx - dock.gx, t.gy - dock.gy) <= 2.2,
  );
  if (!waterNearDock) return false;

  const cargos = ['异域星辉水晶与草药', '远方精良石料与织布', '珍稀花卉种子与香料'];
  world.merchantShip = {
    id: nextId('ship'),
    gx: waterNearDock.gx,
    gy: Math.max(10, waterNearDock.gy - 8),
    targetGy: waterNearDock.gy,
    state: 'arriving',
    timer: 24,
    cargoLabel: cargos[Math.floor(Math.random() * cargos.length)],
    traded: false,
  };
  addChronicle(world, `满载「${world.merchantShip.cargoLabel}」的外来商船正驶向河畔码头！`, 'wonder');
  return true;
}

export function infectRandomVillager(world: WorldState, illness: 'cold' | 'fever' = 'cold'): boolean {
  const candidates = world.villagers.filter((v) => v.illness === 'none' && v.stage !== 'child');
  if (candidates.length === 0) return false;
  const victim = candidates[Math.floor(Math.random() * candidates.length)];
  victim.illness = illness;
  victim.illnessTimer = 45;
  victim.health = Math.max(45, victim.health - 16);
  victim.bubble = { text: illness === 'fever' ? '好烫…🤒' : '阿嚏!🤧', ttl: 3.5 };
  victim.thought = '身体有点发冷乏力，好希望能去医馆抓副草药。';
  appendDiary(victim, `第 ${world.dayCount} 天染上了${illness === 'fever' ? '潮热症' : '风寒'}。`);
  addChronicle(
    world,
    `「${victim.name}」染上了${illness === 'fever' ? '潮热症' : '风寒'}，需要医者照料或静养。`,
    'crisis',
  );
  return true;
}

export function igniteForestFire(world: WorldState): boolean {
  const dryTrees = world.tiles.filter(
    (t) => t.unlocked && t.resource?.type === 'tree' && t.resource.burning <= 0 && !t.buildingId,
  );
  if (dryTrees.length === 0) return false;
  const pick = dryTrees[Math.floor(Math.random() * dryTrees.length)];
  if (pick.resource) {
    pick.resource.burning = 22;
    world.flash = 0.55;
    world.shake = 4;
    soundEngine.playThunder();
    addChronicle(world, '突如其来的干雷劈中了树林引发山火，居民们纷纷拎水救火！', 'crisis');
    return true;
  }
  return false;
}

export function runStorytellerBeat(world: WorldState): void {
  if (world.crisis.active) return;
  const roll = Math.random();

  // 1. Merchant ship visit if dock exists
  if (world.buildings.some((b) => b.kind === 'dock' && b.progress >= 1) && !world.merchantShip && roll < 0.22) {
    if (spawnMerchantShip(world)) return;
  }

  // 2. Wild beast raid (higher pressure in winter/night or undeveloped frontier)
  const towerCount = world.buildings.filter((b) => b.kind === 'watchtower' && b.progress >= 1).length;
  const beastChance = world.season === 'winter' ? 0.28 : 0.2 - towerCount * 0.03;
  if (roll < 0.22 + Math.max(0.08, beastChance) && world.beasts.length === 0) {
    if (spawnWildBeast(world)) return;
  }

  // 3. Seasonal illness outbreak (winter/rain risk)
  const sickCount = world.villagers.filter((v) => v.illness !== 'none').length;
  const illChance = world.season === 'winter' || world.weather === 'rain' ? 0.24 : 0.1;
  if (sickCount < 2 && Math.random() < illChance) {
    if (infectRandomVillager(world, world.season === 'summer' ? 'fever' : 'cold')) return;
  }

  // 4. Summer dry-lightning forest fire
  if (world.crisis.mode === 'peaceful' && world.season === 'summer' && world.weather !== 'rain' && Math.random() < 0.14) {
    if (igniteForestFire(world)) return;
  }

  // Keep the old free bridge upgrade only in peaceful villages.
  if (world.crisis.mode === 'peaceful' && world.weather === 'rain' && localEra(world,3) >= 3 && Math.random() < 0.18) {
    const woodBridge = world.tiles.find((t) => t.bridge && !t.handPaved && t.bridgeMaterial === 'wood');
    if (woodBridge) {
      for (const t of world.tiles) {
        if (t.bridge && !t.handPaved && t.bridgeMaterial === 'wood') {
          t.bridgeMaterial = 'stone';
        }
      }
      world.terrainVersion += 1;
      addChronicle(world, '暴雨导致河水暴涨，工匠们连夜把老木桥加固改建为「石拱桥」！', 'milestone');
      return;
    }
  }

  // 6. Serendipitous wonder events (meteor shower, balloon festival, drifting chest, artisan inspiration, romance!)
  const wonderRoll = Math.random();
  if (wonderRoll < 0.16 && (world.timeOfDay >= 20 || world.timeOfDay < 5.5)) {
    // Shooting Star Shower Wish Night!
    for (let i = 0; i < 7; i++) {
      world.shootingStars.push({
        x: 0.15 + Math.random() * 0.75,
        y: 0.04 + Math.random() * 0.22,
        vx: -0.28 - Math.random() * 0.18,
        vy: 0.14 + Math.random() * 0.1,
        life: 0.9 + Math.random() * 0.6,
        maxLife: 1.5,
      });
    }
    deposit(world.resources, 'crystal', 3);
    for (const v of world.villagers) {
      v.mood = Math.min(100, v.mood + 14);
      v.bubble = { text: '快许愿🌠!', ttl: 3.4 };
    }
    addChronicle(world, '罕见的「流星雨之夜」划破群岛夜空，全镇居民仰望许愿，收获星辉水晶 +3！', 'wonder');
    discoverRelic(world, { catalogId: 'star_iron_shard' });
    return;
  } else if (wonderRoll < 0.28 && (world.season === 'summer' || world.season === 'autumn')) {
    world.festival = { name: '天空热气球节', timer: 36 };
    addChronicle(world, '晴空万里！群岛举办盛大「天空热气球节」，五彩气球缓缓升空！', 'wonder');
    return;
  } else if (wonderRoll < 0.52) {
    // Artisan inspiration!
    const worker = world.villagers.find((v) => v.stage === 'adult' && v.illness === 'none');
    if (worker) {
      worker.skillXp += 45;
      worker.mood = Math.min(100, worker.mood + 15);
      worker.bubble = { text: '灵光一闪!💡', ttl: 3.4 };
      const activeSite = world.buildings.find((b) => b.progress < 1);
      if (activeSite) {
        activeSite.progress = Math.min(1, activeSite.progress + 0.35);
        if (activeSite.progress >= 1) finishConstruction(world, activeSite);
      }
      appendDiary(worker, `第 ${world.dayCount} 天突发工艺灵感，技艺大进！`);
      addChronicle(
        world,
        `${worker.name} 在劳作时灵光一闪，改良了工艺手法${worker.skillXp >= 100 ? '，正式晋升为「大师级工匠」' : ''}！`,
        'wonder',
      );
      return;
    }
  } else if (wonderRoll < 0.72) {
    // River drift treasure!
    deposit(world.resources, 'herbs', 5);
    deposit(world.resources, 'crystal', 3);
    addChronicle(world, '河岸冲上一只神秘漂流木箱，居民们从中发现了珍稀草药与星辉水晶！', 'wonder');
    return;
  } else {
    // Romance blossoming -> full romantic floral-arch Wedding Ceremony!
    const single = world.villagers.find((v) => v.stage === 'adult' && !v.partnerName);
    if (single) {
      const match =
        world.villagers.find(
          (o) => !closeKin(single, o) && o.stage === 'adult' && !o.partnerName && single.friends.includes(o.name),
        ) ??
        world.villagers.find(
          (o) => !closeKin(single, o) && o.stage === 'adult' && !o.partnerName && o.tribeId === single.tribeId,
        );
      if (match && match !== single && startWeddingCeremony(world, single, match)) {
        single.partnerName = match.name;
        match.partnerName = single.name;
        single.partnerId = match.id;
        match.partnerId = single.id;
        houseFamilies(world);
        appendDiary(single, `第 ${world.dayCount} 天与 ${match.name} 在花门下举行婚礼，结为伴侣。`);
        appendDiary(match, `第 ${world.dayCount} 天与 ${single.name} 在亲友祝福下步入婚姻殿堂。`);
        addChronicle(world, `💒 喜讯！${single.name} 与 ${match.name} 在鲜花拱门下举行浪漫婚礼！`, 'wonder');
      }
    }
  }
}

export function clearExpiredFestivals(world: WorldState, dt: number): void {
  if (world.festival) {
    world.festival.timer -= dt;
    if (world.festival.timer <= 0) world.festival = null;
  }
}

export function healVillager(v: Villager, healerName?: string, dayCount = 1): void {
  v.illness = 'none';
  v.illnessTimer = 0;
  v.health = Math.min(100, v.health + 38);
  v.mood = Math.min(100, v.mood + 15);
  v.bubble = { text: '康复啦!💚', ttl: 3.0 };
  v.thought = healerName ? `多亏了 ${healerName} 悉心照料，整个人又精神了！` : '暖意流过全身，病痛一扫而空！';
  appendDiary(v, `第 ${dayCount} 天在${healerName ? `医者 ${healerName} 照料下` : '神明祝福下'}重获健康。`);
}

export function checkTileHasHerbOrTree(world: WorldState, gx: number, gy: number): boolean {
  const t = tileAt(world, gx, gy);
  return Boolean(t?.resource);
}
