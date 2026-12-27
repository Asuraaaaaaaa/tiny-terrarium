import { buildingDisplayName } from './civilization';
import { addChronicle, appendDiary, spawnWildBeast } from './storyteller';
import type { ArchStyle, PendingDilemma, WorldState } from './types';
import { nextId } from './mapGen';

export interface DilemmaTemplate {
  id: string;
  condition: (world: WorldState) => boolean;
  build: (world: WorldState, speaker: string) => PendingDilemma;
}

const TEMPLATES: DilemmaTemplate[] = [
  {
    id: 'merchant_blueprint',
    condition: (w) => w.era >= 2 && w.resources.food >= 16,
    build: (_w, speaker) => ({
      id: nextId('dil'),
      title: '商船船长的神秘蓝图',
      speaker,
      prompt: '过路的彩旗商船带来一卷古老的石工与机械手稿，愿用 15 份粮食换取稀有星辉水晶与石料。',
      ttl: 90,
      options: [
        { id: 'trade', label: '欣然交易（粮 -15 → 石 +24, 晶 +5）', tone: 'primary' },
        { id: 'keep_food', label: '留粮过冬（粮 +10, 心情 +8）', tone: 'neutral' },
      ],
    }),
  },
  {
    id: 'wolf_vs_clinic',
    condition: (w) => w.beasts.length > 0 || w.season === 'autumn' || w.season === 'winter',
    build: (_w, speaker) => ({
      id: nextId('dil'),
      title: '边境危机议事会',
      speaker,
      prompt: '夜里密林传来狼嚎，天气也在转凉。大家拿不定主意，想请微境之灵指引优先方向：',
      ttl: 90,
      options: [
        { id: 'fortify', label: '强化巡逻防卫（木 +18, 驱散野兽）', tone: 'primary' },
        { id: 'herbs', label: '大采草药备诊（药 +14, 全体回血）', tone: 'neutral' },
      ],
    }),
  },
  {
    id: 'style_congress',
    condition: (w) => w.era >= 2,
    build: (_w, speaker) => ({
      id: nextId('dil'),
      title: '小镇建筑美学思潮',
      speaker,
      prompt: '随着工坊技艺成熟，年轻建筑师们对未来的建筑风貌各抒己见，你更欣赏哪种气质？',
      ttl: 100,
      options: [
        { id: 'style_oriental', label: '东方水乡飞檐（黛瓦白墙、画舫灯笼）', tone: 'primary' },
        { id: 'style_euro', label: '吉卜力田园蒸汽（红瓦风车、铜顶阁楼）', tone: 'neutral' },
        { id: 'style_mixed', label: '百花齐放群岛混搭（各岛自成风情）', tone: 'neutral' },
      ],
    }),
  },
  {
    id: 'autumn_festival',
    condition: (w) => w.resources.food >= 18,
    build: (_w, speaker) => ({
      id: nextId('dil'),
      title: '广场灯火盛会提案',
      speaker,
      prompt: '大家干活辛苦了好些天，提议今晚在中心广场挂起孔明灯、办一场盛大的庆典！',
      ttl: 85,
      options: [
        { id: 'celebrate', label: '全城放灯狂欢（粮 -10 → 节日 + 烟花）', tone: 'primary' },
        { id: 'work_hard', label: '专注工期建设（所有在建工程进度 +35%）', tone: 'neutral' },
      ],
    }),
  },
  {
    id: 'wandering_master',
    condition: (w) => w.villagers.length < 22,
    build: (_w, speaker) => ({
      id: nextId('dil'),
      title: '流浪大师的拜访',
      speaker,
      prompt: '一位游历四方的工匠大师途经桥头，感叹这里的生机，愿留下传授技艺或留下一批精良石材。',
      ttl: 90,
      options: [
        { id: 'mentor', label: '请大师授艺（全员经验 +35, 诞生新大师）', tone: 'primary' },
        { id: 'materials', label: '接受建材馈赠（木 +22, 石 +22）', tone: 'neutral' },
      ],
    }),
  },
  {
    id: 'crystal_expedition',
    condition: (w) => w.era >= 4,
    build: (_w, speaker) => ({
      id: nextId('dil'),
      title: '高地星辉矿脉勘探',
      speaker,
      prompt: '学者在北境崖壁发现了闪烁微光的矿缝，派队勘探可能收获奇观水晶，但也可能惊动野兽。',
      ttl: 90,
      options: [
        { id: 'expedition', label: '派队冒险勘探（晶 +8, 石 +18，偶遇野兽）', tone: 'primary' },
        { id: 'safe_study', label: '在图书馆稳健研究（晶 +3, 心情 +10）', tone: 'neutral' },
      ],
    }),
  },
];

export function maybeSpawnDilemma(world: WorldState): PendingDilemma | null {
  if (world.pendingDilemma) return null;
  const eligible = TEMPLATES.filter((t) => t.condition(world));
  if (eligible.length === 0) return null;
  const picked = eligible[Math.floor(Math.random() * eligible.length)];
  const speaker = world.villagers[Math.floor(Math.random() * world.villagers.length)]?.name ?? '阿木';
  const dilemma = picked.build(world, speaker);
  world.pendingDilemma = dilemma;
  return dilemma;
}

export function resolveDilemma(world: WorldState, optionId: string, autoChosen = false): void {
  const d = world.pendingDilemma;
  if (!d) return;
  world.pendingDilemma = null;

  const prefix = autoChosen ? '居民们经过热烈商议决定：' : '微境之灵回应了心愿笺：';

  switch (optionId) {
    case 'trade': {
      world.resources.food = Math.max(0, world.resources.food - 15);
      world.resources.stone = Math.min(260, world.resources.stone + 24);
      world.resources.crystal = Math.min(160, world.resources.crystal + 5);
      addChronicle(world, `${prefix}与商船达成蓝图交易，收获石料 +24、星辉水晶 +5！`, 'wonder');
      break;
    }
    case 'keep_food': {
      world.resources.food = Math.min(260, world.resources.food + 10);
      for (const v of world.villagers) v.mood = Math.min(100, v.mood + 8);
      addChronicle(world, `${prefix}优先囤粮安民，粮仓更加充实，居民安心不少。`, 'life');
      break;
    }
    case 'fortify': {
      world.resources.wood = Math.min(260, world.resources.wood + 18);
      for (const b of world.beasts) {
        b.state = 'flee';
        b.timer = 5;
      }
      addChronicle(world, `${prefix}全镇燃起巡夜火把、储备木料加固镇防，野兽望风而逃！`, 'milestone');
      break;
    }
    case 'herbs': {
      world.resources.herbs = Math.min(160, world.resources.herbs + 14);
      for (const v of world.villagers) {
        v.health = Math.min(100, v.health + 22);
        if (v.illness !== 'none') {
          v.illness = 'none';
          v.illnessTimer = 0;
        }
      }
      addChronicle(world, `${prefix}居民上山采得草药 +14，煮了一大锅暖身药汤，病患痊愈！`, 'wonder');
      break;
    }
    case 'style_oriental':
    case 'style_euro':
    case 'style_mixed': {
      const styleMap: Record<string, ArchStyle> = {
        style_oriental: 'oriental',
        style_euro: 'euro',
        style_mixed: 'mixed',
      };
      const labelMap: Record<ArchStyle, string> = {
        oriental: '东方水乡飞檐派',
        euro: '吉卜力田园蒸汽派',
        nordic: '北欧极光木构派',
        mixed: '群岛百花混搭派',
      };
      const nextStyle = styleMap[optionId] ?? 'mixed';
      world.archStyle = nextStyle;
      world.terrainVersion += 1;
      addChronicle(world, `${prefix}小镇建筑美学转向「${labelMap[nextStyle]}」，街头风貌焕然一新！`, 'milestone');
      break;
    }
    case 'celebrate': {
      world.resources.food = Math.max(0, world.resources.food - 10);
      world.festival = { name: '微境祈愿灯会', timer: 38 };
      for (const v of world.villagers) {
        v.mood = Math.min(100, v.mood + 18);
        v.bubble = { text: '祈愿灯会✨', ttl: 3.4 };
      }
      addChronicle(world, `${prefix}全城举办「微境祈愿灯会」，盏盏孔明灯飘向夜空！`, 'wonder');
      break;
    }
    case 'work_hard': {
      let boosted: string[] = [];
      for (const b of world.buildings) {
        if (b.progress < 1) {
          b.progress = Math.min(0.98, b.progress + 0.35);
          boosted.push(buildingDisplayName(b));
        }
      }
      addChronicle(
        world,
        `${prefix}居民齐心赶工${boosted.length > 0 ? `，${boosted.join('、')}进度大幅推进` : '，小镇士气高涨'}！`,
        'growth',
      );
      break;
    }
    case 'mentor': {
      for (const v of world.villagers) {
        v.skillXp += 35;
        appendDiary(v, `第 ${world.dayCount} 天聆听了流浪大师的工艺指点，大受启发。`);
      }
      addChronicle(world, `${prefix}流浪大师倾囊相授，小镇涌现出一批技艺精湛的大师级工匠！`, 'milestone');
      break;
    }
    case 'materials': {
      world.resources.wood = Math.min(260, world.resources.wood + 22);
      world.resources.stone = Math.min(260, world.resources.stone + 22);
      addChronicle(world, `${prefix}收下远方大师留赠的优质木石（木 +22, 石 +22）。`, 'growth');
      break;
    }
    case 'expedition': {
      world.resources.crystal = Math.min(160, world.resources.crystal + 8);
      world.resources.stone = Math.min(260, world.resources.stone + 18);
      if (Math.random() < 0.65) spawnWildBeast(world, 'wolf');
      addChronicle(world, `${prefix}勘探队满载星辉水晶 +8 凯旋，但也惊动了崖边的野狼！`, 'milestone');
      break;
    }
    case 'safe_study':
    default: {
      world.resources.crystal = Math.min(160, world.resources.crystal + 3);
      for (const v of world.villagers) v.mood = Math.min(100, v.mood + 10);
      addChronicle(world, `${prefix}学者们潜心钻研古籍，稳妥提炼出星辉水晶 +3。`, 'life');
      break;
    }
  }
}
