import { soundEngine } from '../engine/sound';
import { planNextCivilizationStep } from './civilization';
import { tileAt } from './mapGen';
import { discoverRelic } from './postoffice';
import { deposit } from './resources';
import { addChronicle, appendDiary, healVillager } from './storyteller';
import type { BuildingKind, MiracleKind, Villager, WorldState } from './types';

const festivals: Record<string, string> = {
  tribe_qinglan: '溪谷花火', tribe_yingxue: '樱灯花火', tribe_lindong: '霜林花火',
  tribe_chitong: '熔金花火', tribe_xingqiong: '星灯花火',
};

function skyChange(w: WorldState) {
  if (w.weather === 'rain' || w.weather === 'storm' || w.weather === 'blizzard') return 'clear';
  return w.biome === 'alpine' || w.season === 'winter' ? 'snow' : 'rain';
}

export function miracleMenu(w: WorldState) {
  const next = skyChange(w);
  return [
    {
      id: 'fireworks', title: (festivals[w.tribeId] ?? '花灯焰会') + '　提振心情', symbol: 'sparkles',
      hint: '健康居民的心情提高 12 点。空闲的居民会停下来赏灯。',
    },
    {
      id: 'heal', title: '白鹿祈安　疗伤驱兽', symbol: 'leaf',
      hint: '治愈所有伤病，驱散野兽。即使无人患病，白鹿也会为居民恢复健康和心情。',
    },
    next === 'clear' ? {
      id: 'rain', title: '云开初霁　唤回晴天', symbol: 'sun.max',
      hint: '让雨雪停下。春、夏、秋的白天还有机会收集双虹上的露珠。',
    } : next === 'snow' ? {
      id: 'rain', title: '瑞雪临村　降雪灭火', symbol: 'snowflake',
      hint: '寒冬和雪域会降下雪花，扑灭领地内的林火。再选一次可以放晴。',
    } : {
      id: 'rain', title: '甘霖入画　降雨灭火', symbol: 'cloud.rain',
      hint: '让细雨扑灭领地内的林火。再选一次可以放晴。',
    },
    {
      id: 'bless', title: '金穗归仓　补充物资', symbol: 'shippingbox',
      hint: '白鹤最多送来 14 份木材、12 份石料、16 份粮食和 6 份草药，仓库装满即止。',
    },
    {
      id: 'meteor', title: '星鲸巡天　收集水晶', symbol: 'moon.stars',
      hint: '星鲸最多送来 2 颗水晶。建成星辰观星台后，在夜里召唤它还能发现星陨流光铁片。',
    },
  ] satisfies Array<{ id: MiracleKind; title: string; symbol: string; hint: string }>;
}

const landmarks: Record<MiracleKind, BuildingKind[]> = {
  fireworks: ['market', 'fountain', 'clocktower', 'dock'],
  heal: ['clinic', 'house', 'fountain'],
  bless: ['storehouse', 'windmill', 'farm', 'market'],
  meteor: ['observatory', 'sky_wonder', 'library', 'clocktower'],
  rain: ['windmill', 'farm', 'fountain'],
};

function witness(w: WorldState, prefer: (v: Villager) => boolean, thought: string) {
  const v = w.villagers.find(prefer) ?? w.villagers.find(v => v.favorite) ?? w.villagers[0];
  if (!v) return;
  const line = '第 ' + w.dayCount + ' 天，' + thought;
  if (v.diary[0] !== line) appendDiary(v, line);
  v.thought = thought;
  if (!v.bubble) v.bubble = { text: thought, ttl: 3.5 };
  return v;
}

// Commit the outcome once at invocation. A camera cut, a save, or another
// miracle can replace the visual without losing or duplicating the reward.
export function triggerQuickMiracle(w: WorldState, kind: MiracleKind): void {
  const sites = w.buildings.filter(b => b.progress >= 1 && tileAt(w, b.gx, b.gy)?.unlocked);
  const site = landmarks[kind].map(k => sites.find(b => b.kind === k)).find(Boolean)
    ?? sites.find(b => b.kind === 'campfire') ?? sites[0] ?? w.villagers[0]
    ?? w.tiles.find(t => t.unlocked) ?? { gx: w.gridW / 2, gy: w.gridH / 2 };
  const sky = skyChange(w);
  const patient = kind === 'heal' ? w.villagers.find(v => v.illness !== 'none') : undefined;
  const { gx, gy } = patient ?? site;
  w.miracle = { kind, gx, gy, sky, age: 0, duration: kind === 'rain' ? 6 : 8 };

  if (kind === 'fireworks') {
    const name = festivals[w.tribeId] ?? '花灯焰会';
    for (const v of w.villagers) {
      if (v.illness !== 'none') continue;
      v.mood = Math.min(100, v.mood + 12);
      // Never interrupt a delivery, ceremony, rescue or construction job.
      if ((v.task === 'idle' || v.task === 'wander') && !v.path.length && !v.carrying) {
        v.task = 'celebrate';
        v.taskTimer = 4;
      }
    }
    witness(w, v => v.hobby === 'painting', '灯笼飞到屋顶上了！');
    addChronicle(w, name + '开场了。家家放起一盏灯，孩子们在屋檐下数着花火。', 'wonder');
    soundEngine.playPlop(540);
  } else if (kind === 'heal') {
    let healed = 0, fled = 0;
    for (const v of w.villagers) {
      if (v.illness !== 'none') {
        healVillager(v, undefined, w.dayCount);
        healed++;
      } else {
        v.health = Math.min(100, v.health + 10);
        v.mood = Math.min(100, v.mood + 5);
      }
    }
    for (const beast of w.beasts) {
      if (beast.state === 'flee') continue;
      beast.state = 'flee';
      beast.timer = 6;
      fled++;
    }
    witness(w, v => v === patient || (!patient && v.role === 'healer'), '白鹿从我身旁经过了。');
    const news = [healed && healed + ' 位居民康复', fled && fled + ' 只野兽退回林中'].filter(Boolean);
    addChronicle(w, '白鹿走过街巷，' + (news.join('，') || '枝头的露水让大家精神了些') + '。', 'wonder');
    soundEngine.playBuildDone();
  } else if (kind === 'rain') {
    w.weatherTimer = 45;
    w.weather = sky === 'clear' ? 'clear' : 'rain';
    w.rainbowTimer = 0;
    if (sky === 'clear') {
      const rainbow = w.season !== 'winter' && w.timeOfDay >= 6.5 && w.timeOfDay <= 18.2;
      if (rainbow) {
        w.rainbowTimer = 36;
        if (Math.random() < .5) discoverRelic(w, { catalogId: 'rainbow_dewdrop' });
      }
      addChronicle(w, rainbow ? '云开初霁，双虹越过了屋脊。' : '风把云层吹散，天色又清亮起来。', 'wonder');
    } else {
      let fires = 0;
      for (const t of w.tiles) {
        if (t.unlocked && t.resource && t.resource.burning > 0) {
          t.resource.burning = 0;
          fires++;
        }
      }
      if (fires) w.terrainVersion++;
      const opening = sky === 'snow' ? '雪花落上了屋檐' : '一场甘霖落进田垄';
      addChronicle(w, opening + (fires ? '，扑灭了 ' + fires + ' 处林火。' : '。'), 'wonder');
    }
  } else if (kind === 'bless') {
    const stock = w.resources;
    const gifts = [
      ['木材', deposit(stock, 'wood', 14)], ['石料', deposit(stock, 'stone', 12)],
      ['粮食', deposit(stock, 'food', 16)], ['草药', deposit(stock, 'herbs', 6)],
    ] as const;
    const added = gifts.filter(([, n]) => n > 0).map(([label, n]) => label + ' +' + Number(n.toFixed(2)));
    witness(w, v => v.role === 'farmer', '麦田上飞来了一群白鹤。');
    addChronicle(w, '金穗归仓，' + (added.join('、') || '各处仓库都已满了') + '。', 'wonder');
    planNextCivilizationStep(w);
    soundEngine.playBuildDone();
  } else {
    const n = deposit(w.resources, 'crystal', 2);
    const finder = witness(w, v => v.hobby === 'stargazing' || v.role === 'scholar', '我看到星鲸的尾巴了！');
    if ((w.timeOfDay >= 19 || w.timeOfDay < 5.5) && sites.some(b => b.kind === 'observatory')) {
      discoverRelic(w, { catalogId: 'star_iron_shard', discoveredBy: finder?.name });
    }
    addChronicle(w, '星鲸掠过云海，' + (n ? '星辉水晶 +' + Number(n.toFixed(2)) : '水晶仓已经满了') + '。', 'wonder');
    soundEngine.playPlop(680);
  }
}

// Animation time is independent of simulation speed. No interval or replay
// queue is left behind when the user covers the wallpaper or switches tribes.
export function advanceMiracle(w: WorldState, seconds: number) {
  const m = w.miracle;
  if (!m) return;
  const before = m.age;
  m.age += seconds;
  if (m.kind === 'fireworks' && before < 1.4 && m.age >= 1.4) soundEngine.playFireworkBurst();
  if (m.age >= m.duration) w.miracle = undefined;
}
