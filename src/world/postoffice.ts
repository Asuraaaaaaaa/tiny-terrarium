import { soundEngine } from '../engine/sound';
import { pushCommunityNews } from './communityNews';
import { nextId } from './mapGen';
import { appendDiary, addChronicle } from './storyteller';
import {
  NEIGHBORHOOD_META,
  type DiscoveredRelic,
  type NeighborhoodId,
  type Postcard,
  type PostcardGiftKind,
  type RelicRarity,
  type Villager,
  type WorldState,
} from './types';

export interface RelicCatalogEntry {
  id: string;
  name: string;
  icon: string;
  rarity: RelicRarity;
  sourceHint: string;
  flavor: string;
}

export const RELIC_CATALOG: RelicCatalogEntry[] = [
  {
    id: 'singing_clam',
    name: '会唱歌的河蚌',
    icon: '🐚',
    rarity: 'common',
    sourceHint: '河畔垂钓 / 水乡偶遇',
    flavor: '凑近耳边能听见去年夏天河水拍打石拱桥的轻柔潮声。',
  },
  {
    id: 'cat_clover',
    name: '阿橘叼回的四叶草',
    icon: '🍀',
    rarity: 'common',
    sourceHint: '毛孩子街区寻宝',
    flavor: '带着一点点小猫爪印的幸运草，被居民夹进了早报合订本。',
  },
  {
    id: 'ember_amber',
    name: '初代篝火琥珀余烬',
    icon: '🔥',
    rarity: 'rare',
    sourceHint: '篝火老街 / 深夜烧烤',
    flavor: '封存着拓荒第一夜暖橙火光的温热琥珀，冬天握在手里暖洋洋的。',
  },
  {
    id: 'copper_pocket_watch',
    name: '老铁匠的铜怀表',
    icon: '⏱️',
    rarity: 'rare',
    sourceHint: '北崖采矿 / 蒸汽发明展',
    flavor: '指针走得很慢，表盖里刻着一行小字：“慢一点，风景才好看”。',
  },
  {
    id: 'sakura_glass_bottle',
    name: '花巷樱雪琉璃瓶',
    icon: '🌸',
    rarity: 'common',
    sourceHint: '溪畔写生 / 园艺照料',
    flavor: '摇一摇就会下起一场永不融化的粉色花瓣雨。',
  },
  {
    id: 'golden_wheat_crown',
    name: '丰收金穗花环',
    icon: '🌾',
    rarity: 'common',
    sourceHint: '东岸农耕 / 烘焙坊',
    flavor: '用东岸风车别院最饱满的九十九颗麦穗编织而成。',
  },
  {
    id: 'star_iron_shard',
    name: '星陨流光铁片',
    icon: '☄️',
    rarity: 'legendary',
    sourceHint: '观星许愿 / 流星雨之夜',
    flavor: '从天际划落的微光碎片，在满月之夜会轻轻哼出风铃般的共鸣。',
  },
  {
    id: 'clockwork_sparrow',
    name: '迷你发条机械雀',
    icon: '🐦',
    rarity: 'rare',
    sourceHint: '蒸汽发明展 / 工坊灵感',
    flavor: '上紧发条就能扑棱着黄铜小翅膀在屋檐间绕飞三圈。',
  },
  {
    id: 'merchant_compass',
    name: '云海商船青铜罗盘',
    icon: '🧭',
    rarity: 'rare',
    sourceHint: '南港商船贸易',
    flavor: '它的指针不指向北方，而是永远指向镇上最热闹的那个夜市摊。',
  },
  {
    id: 'aurora_prism',
    name: '冬夜极光棱镜',
    icon: '💎',
    rarity: 'legendary',
    sourceHint: '极光之夜 / 观星迷发现',
    flavor: '将微境的寒冬夜空折射成一抹梦幻青紫光带，全岛仅此一枚。',
  },
  {
    id: 'cinema_ticket_001',
    name: '露天影院 001 号手绘票',
    icon: '🎟️',
    rarity: 'common',
    sourceHint: '露天星空电影夜',
    flavor: '背面写着“凭此票可在溪畔花巷免费领取一袋焦糖爆米花”。',
  },
  {
    id: 'river_lotus_lamp',
    name: '不灭莲花河灯芯',
    icon: '🪷',
    rarity: 'rare',
    sourceHint: '南港河灯夜市',
    flavor: '用蜂蜡与星辉草药揉制的灯芯，在水面漂一整夜也不会熄灭。',
  },
  {
    id: 'stray_bell_collar',
    name: '初代街区巡逻铃铛',
    icon: '🔔',
    rarity: 'common',
    sourceHint: '宠物陪伴 / 驱赶野兽',
    flavor: '叮当声一响，全街的小猫小狗就知道开饭时间到了。',
  },
  {
    id: 'rainbow_dewdrop',
    name: '雨后双虹露珠匣',
    icon: '🌈',
    rarity: 'rare',
    sourceHint: '雨后双彩虹天象',
    flavor: '采自雨后第一缕阳光下的花瓣露水，打开盒子会有淡淡虹光。',
  },
  {
    id: 'guitar_pick_wood',
    name: '旧樱木吉他拨片',
    icon: '🎵',
    rarity: 'common',
    sourceHint: '街头弹唱 / 草坪音乐会',
    flavor: '边缘已经被磨得温润发亮，弹过微境每一首夏夜民谣。',
  },
  {
    id: 'sky_island_feather',
    name: '浮空星环白羽',
    icon: '🪶',
    rarity: 'legendary',
    sourceHint: '浮空时代 / 天空奇观',
    flavor: '来自云端浮空岛的轻盈羽翼，仿佛连重力都对它格外温柔。',
  },
];

export const RELIC_BY_ID: Record<string, RelicCatalogEntry> = Object.fromEntries(
  RELIC_CATALOG.map((r) => [r.id, r]),
);

const MAX_POSTCARDS = 36;

export function discoverRelic(
  world: WorldState,
  opts?: {
    catalogId?: string;
    discoveredBy?: string;
    neighborhood?: NeighborhoodId;
    customStory?: string;
  },
): DiscoveredRelic | null {
  const ownedIds = new Set(world.relics.map((r) => r.catalogId));
  let entry: RelicCatalogEntry | undefined;

  if (opts?.catalogId) {
    if (ownedIds.has(opts.catalogId)) return null;
    entry = RELIC_BY_ID[opts.catalogId];
  } else {
    const remaining = RELIC_CATALOG.filter((c) => !ownedIds.has(c.id));
    if (remaining.length === 0) return null;
    // Prefer common/rare slightly over legendary unless era is high
    const pool = remaining.filter((c) => c.rarity !== 'legendary' || world.era >= 4 || Math.random() < 0.35);
    const pickList = pool.length > 0 ? pool : remaining;
    entry = pickList[Math.floor(Math.random() * pickList.length)];
  }

  if (!entry) return null;

  const finder =
    opts?.discoveredBy ??
    (world.villagers.length > 0
      ? world.villagers[Math.floor(Math.random() * world.villagers.length)].name
      : '微境居民');
  const hood: NeighborhoodId =
    opts?.neighborhood ??
    world.villagers.find((v) => v.name === finder)?.neighborhood ??
    'hearth_square';

  const story =
    opts?.customStory ??
    `第 ${world.dayCount} 天，${finder} 在${NEIGHBORHOOD_META[hood].name}意外拾获了「${entry.name}」，大家决定将它珍藏进微境藏馆！`;

  const relic: DiscoveredRelic = {
    id: nextId('rel'),
    catalogId: entry.id,
    discoveredDay: world.dayCount,
    discoveredBy: finder,
    neighborhood: hood,
    story,
  };

  world.relics.unshift(relic);
  soundEngine.playBuildDone();

  const rarityTag =
    entry.rarity === 'legendary' ? '传世奇物' : entry.rarity === 'rare' ? '稀有奇物' : '微境奇物';

  addChronicle(world, `${entry.icon} 藏馆上新！${finder} 发现了${rarityTag}「${entry.name}」！`, 'wonder');
  pushCommunityNews(world, {
    neighborhood: hood,
    category: 'event',
    headline: `${entry.icon} 奇物出土！${finder} 发现${rarityTag}「${entry.name}」`,
    body: `${story}（${entry.flavor}）`,
  });

  return relic;
}

export function sendPostcardFromWorld(
  world: WorldState,
  opts?: {
    sender?: Villager;
    title?: string;
    message?: string;
    stamp?: string;
  },
): Postcard | null {
  if (world.villagers.length === 0) return null;
  const sender =
    opts?.sender ?? world.villagers[Math.floor(Math.random() * world.villagers.length)];
  const hoodMeta = NEIGHBORHOOD_META[sender.neighborhood];
  const pet = world.pets.find((p) => p.ownerId === sender.id) ?? world.pets[0];

  const templates: Array<{ title: string; message: string; stamp: string }> = [
    {
      title: `来自${hoodMeta.name}的晚风问候`,
      message: `云端的守护者你好呀！今天${hoodMeta.name}的天空特别温柔，我刚忙完手头的活计，抬头感觉你也在悄悄看着我们。记得按时休息喝口水，小镇这边一切安好！`,
      stamp: '🌤️',
    },
    {
      title: pet ? `关于「${pet.name}」的小报告` : '今天在街口捡到的好心情',
      message: pet
        ? `向你汇报！今天${pet.species === 'cat' ? '小猫' : '小狗'}「${pet.name}」一路尾随我走过了石拱桥，还偷偷蹭走了半块点心。有这些毛孩子在，整个小区每天都笑声不断。`
        : `今天走在花巷石板路上，忽然飘来一阵刚出炉的面包香，邻里们互相打招呼的样子真让人觉得，能生活在这片微境里太幸福啦。`,
      stamp: '🐾',
    },
    {
      title: `微境第 ${world.dayCount} 天的手绘明信片`,
      message: `你知道吗？大家常说每次你赐下微雨或者放起烟花，空气里都会有种让人安心的魔力。我们正齐心协力把小镇建得越来越热闹，希望你随时回来逛逛！`,
      stamp: '📮',
    },
    {
      title: '给屏幕前的你留了一盏灯',
      message: `无论外面现在是忙碌的白天还是安静的深夜，${hoodMeta.name}的篝火与暖灯都会一直为你亮着。累了的话，就看看我们发发呆吧。`,
      stamp: '🏮',
    },
    {
      title: '今天的八卦悄悄讲给你听',
      message: `嘘，别告诉别人——隔壁街坊今天为了“谁家屋顶的烟囱冒烟更圆”认真争论了半小时，最后干脆约着晚上一起吃烤红薯和好了，哈哈！`,
      stamp: '💌',
    },
  ];

  if (world.tribeId === 'tribe_yingxue') {
    templates.push({
      title: '运河画舫寄来的一片樱花',
      message: `刚坐着乌篷画舫穿过青石拱桥，风把几片粉白樱花吹进了信封里！今晚河面的红灯笼倒影特别美，希望你也喜欢这份江南水乡的慢时光。`,
      stamp: '🌸',
    });
  } else if (world.tribeId === 'tribe_lindong') {
    templates.push({
      title: '来自雪谷壁炉旁的暖意',
      message: `外面雪花落得沙沙响，我刚往松木壁炉里添了一块柴火，窗外隐约有极光泛起。祝屏幕前的你不管天气怎么变，心里永远暖烘烘的！`,
      stamp: '❄️',
    });
  } else if (world.tribeId === 'tribe_chitong') {
    templates.push({
      title: '赤铜工坊的黄铜小发明汇报',
      message: `蒸汽齿轮今天转得格外欢快！我在铁轨转盘边喝着热茶看明轮船驶过运河，随信寄上一枚刚抛光的黄铜齿轮纪念章。`,
      stamp: '⚙️',
    });
  } else if (world.tribeId === 'tribe_xingqiong') {
    templates.push({
      title: '云海浮岛上的星轨回信',
      message: `站在云海边缘俯瞰群星的感觉太奇妙啦！星轨圣殿今晚泛着月白色微光，飞舟从云瀑旁掠过时，我替你许了一个顺心如意的小愿望。`,
      stamp: '✨',
    });
  }

  const picked = templates[Math.floor(Math.random() * templates.length)];
  const card: Postcard = {
    id: nextId('mail'),
    day: world.dayCount,
    season: world.season,
    senderName: sender.name,
    senderRole: sender.role,
    neighborhood: sender.neighborhood,
    title: opts?.title ?? picked.title,
    message: opts?.message ?? picked.message,
    stamp: opts?.stamp ?? picked.stamp,
    accentColor: hoodMeta.color,
    read: false,
  };

  world.postcards.unshift(card);
  if (world.postcards.length > MAX_POSTCARDS) {
    world.postcards.length = MAX_POSTCARDS;
  }

  sender.bubble = { text: '寄出明信片📮', ttl: 3.0 };
  appendDiary(sender, `第 ${world.dayCount} 天给云端守护者寄出了一张明信片。`);
  return card;
}

export function markAllPostcardsRead(world: WorldState): void {
  for (const p of world.postcards) {
    p.read = true;
  }
}

export function replyToPostcard(
  world: WorldState,
  postcardId: string,
  gift: PostcardGiftKind,
): boolean {
  const card = world.postcards.find((p) => p.id === postcardId);
  if (!card || card.repliedGift) return false;
  card.read = true;
  card.repliedGift = gift;

  const sender = world.villagers.find((v) => v.name === card.senderName);
  const giftLabel =
    gift === 'starlight' ? '一束温柔星光✨' : gift === 'pastry' ? '一篮香甜点心🥐' : '一封手写回信✉️';

  if (gift === 'starlight') {
    world.resources.crystal = Math.min(180, world.resources.crystal + 2);
    world.deityHarmony = Math.min(100, world.deityHarmony + 4);
  } else if (gift === 'pastry') {
    world.resources.food = Math.min(260, world.resources.food + 8);
  } else {
    world.deityHarmony = Math.min(100, world.deityHarmony + 5);
  }

  if (sender) {
    sender.mood = Math.min(100, sender.mood + 22);
    sender.energy = Math.min(100, sender.energy + 12);
    sender.bubble = { text: `收到回信啦${gift === 'starlight' ? '✨' : gift === 'pastry' ? '🥐' : '💌'}`, ttl: 4.0 };
    sender.thought = `天哪！云端守护者真的给我回了${giftLabel}，我要好好珍藏起来！`;
    appendDiary(sender, `第 ${world.dayCount} 天收到了守护者寄来的${giftLabel}，开心了一整天！`);
  }

  soundEngine.playBuildDone();
  pushCommunityNews(world, {
    neighborhood: card.neighborhood,
    category: 'event',
    headline: `💌 邮局奇闻：${card.senderName} 收到了来自云端的神秘回礼！`,
    body: `今天邮筒里突然多出一份${giftLabel}，${card.senderName} 激动得拿着给全小区的邻里传看，大家都说守护者一直在默默回应着微境！`,
  });
  return true;
}
