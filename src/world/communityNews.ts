import { formatClock, nextId, resolveNeighborhood } from './mapGen';
import {
  NEIGHBORHOOD_META,
  type CommunityNewsItem,
  type NeighborhoodId,
  type WorldState,
} from './types';

const MAX_NEWS = 60;

export function pushCommunityNews(
  world: WorldState,
  item: Omit<CommunityNewsItem, 'id' | 'day' | 'season' | 'clock' | 'likes'>,
): CommunityNewsItem {
  const entry: CommunityNewsItem = {
    id: nextId('news'),
    day: world.dayCount,
    season: world.season,
    clock: formatClock(world.timeOfDay),
    likes: 1 + Math.floor(Math.random() * 5),
    ...item,
  };
  world.communityNews.unshift(entry);
  if (world.communityNews.length > MAX_NEWS) {
    world.communityNews.length = MAX_NEWS;
  }
  return entry;
}

export function likeCommunityNews(world: WorldState, newsId: string): boolean {
  const item = world.communityNews.find((n) => n.id === newsId);
  if (!item) return false;
  item.likes += 1;
  for (const v of world.villagers) {
    if (v.neighborhood === item.neighborhood) {
      v.mood = Math.min(100, v.mood + 6);
      if (Math.random() < 0.45) {
        v.bubble = { text: '被夸啦✨', ttl: 2.6 };
      }
    }
  }
  return true;
}

export function getActiveNeighborhoods(world: WorldState): NeighborhoodId[] {
  const active: NeighborhoodId[] = ['hearth_square', 'riverside_lane'];
  if (world.unlockedZones.includes('east_farmland')) active.push('east_terrace');
  if (world.unlockedZones.includes('south_harbor')) active.push('south_watertown');
  if (world.unlockedZones.includes('north_highland')) active.push('north_ridge');
  return active;
}

export function runNeighborhoodAwards(world: WorldState): CommunityNewsItem {
  const active = getActiveNeighborhoods(world);
  const awardTypes = ['flower', 'pet', 'cozy'] as const;
  const pickType = awardTypes[Math.floor(Math.random() * awardTypes.length)];

  let winner: NeighborhoodId = active[0];
  let bestScore = -1;

  for (const hood of active) {
    let score = Math.random() * 2;
    if (pickType === 'flower') {
      score += world.tiles.filter(
        (t) => t.unlocked && t.protectedPark && resolveNeighborhood(world, t.gx, t.gy) === hood,
      ).length * 4;
    } else if (pickType === 'pet') {
      score += world.pets.filter((p) => p.neighborhood === hood).length * 5;
    } else {
      score += world.villagers.filter((v) => v.neighborhood === hood).length * 3;
    }
    if (score > bestScore) {
      bestScore = score;
      winner = hood;
    }
  }

  const meta = NEIGHBORHOOD_META[winner];
  const titleMap = {
    flower: '最美花海宜居小区',
    pet: '年度最佳萌宠友好小区',
    cozy: '最具烟火气活力社区',
  };
  const bodyMap = {
    flower: `经过五小区联席评委实地溜达投票，「${meta.name}」凭借花香四溢的街景夺得桂冠，居民们今晚在路口挂起了彩带！`,
    pet: `「${meta.name}」的小猫小狗个个油光水滑、见人就摇尾巴，毫无悬念拿下「${titleMap.pet}」锦旗！`,
    cozy: `清晨的炊烟、傍晚的唠嗑声，「${meta.name}」凭实力当选本周「${titleMap.cozy}」，邻里们开心得互相送刚烤好的面包！`,
  };

  for (const v of world.villagers) {
    if (v.neighborhood === winner) {
      v.mood = Math.min(100, v.mood + 14);
      v.bubble = { text: '小区夺冠🏆', ttl: 3.4 };
    }
  }

  return pushCommunityNews(world, {
    neighborhood: winner,
    category: 'award',
    headline: `🏆 社区评比揭晓：「${meta.name}」荣膺${titleMap[pickType]}！`,
    body: bodyMap[pickType],
  });
}

export function generateCommunityGossip(world: WorldState): CommunityNewsItem | null {
  if (world.villagers.length === 0) return null;

  // Occasionally run an inter-neighborhood award contest!
  if (Math.random() < 0.16) {
    return runNeighborhoodAwards(world);
  }

  const activeHoods = getActiveNeighborhoods(world);
  const vA = world.villagers[Math.floor(Math.random() * world.villagers.length)];
  const vB =
    world.villagers.find((v) => v.id !== vA.id && v.neighborhood === vA.neighborhood) ??
    world.villagers.find((v) => v.id !== vA.id) ??
    vA;
  const hood: NeighborhoodId = activeHoods.includes(vA.neighborhood) ? vA.neighborhood : activeHoods[0];
  const meta = NEIGHBORHOOD_META[hood];

  if (world.tribeId === 'tribe_tongzhou') {
    const tzStories: Array<{ category: CommunityNewsItem['category']; headline: string; body: string; bubble: string }> = [
      {
        category: 'event',
        headline: `🌍 环球影城地球仪前打卡热潮：${vA.name}与${vB.name}偶遇花车巡游！`,
        body: `今天通州天蓝风轻，${vA.name}趁着午后逛进北京环球影城，在旋转地球仪前拍到了金色晚霞，顺手给邻里带回了黄油啤酒。`,
        bubble: '环球影城打卡🌍',
      },
      {
        category: 'event',
        headline: `🛍️ 湾里 · 王府井奥莱周末超热闹，露台咖啡座无虚席！`,
        body: `${vA.name}在湾里王府井奥莱逛完折扣店，坐在阳光中庭喝了一杯拿铁，顺便碰见正在挑运动鞋的${vB.name}。`,
        bubble: '去逛湾里奥莱🛍️',
      },
      {
        category: 'award',
        headline: `🏥 太医院东区今日秩序井然，全区居民点赞暖心义诊！`,
        body: `太医院东区上午开展了贴心健康科普与问诊服务，${vA.name}顺路做了个血压检查，直夸新院区宽敞明亮、大夫专业耐心。`,
        bubble: '太医院东区很赞🏥',
      },
      {
        category: 'gossip',
        headline: `🍂 大运河森林公园银杏全黄，${vA.name}在千荷泻露桥偶遇白鹭！`,
        body: `傍晚的北运河水波温柔，${vA.name}沿着运河绿道慢跑经过燃灯塔和千荷泻露桥，还去北京城市图书馆抢到了临窗好座。`,
        bubble: '运河夜跑好惬意🍂',
      },
      {
        category: 'gossip',
        headline: `🚇 八通线早高峰一路顺畅，${vB.name}在南大街买到了刚出炉糖火烧！`,
        body: `今天通州通勤丝滑顺畅，${vB.name}下班路过南大街顺手买了一袋热乎乎的糖火烧和咯吱盒，整条街都飘着麻酱香。`,
        bubble: '南大街糖火烧真香',
      },
    ];
    const pick = tzStories[Math.floor(Math.random() * tzStories.length)];
    vA.bubble = { text: pick.bubble, ttl: 3.4 };
    return pushCommunityNews(world, {
      neighborhood: hood,
      category: pick.category,
      headline: pick.headline,
      body: pick.body,
    });
  }
  const randomPet = world.pets.length > 0 ? world.pets[Math.floor(Math.random() * world.pets.length)] : null;
  const strayPet = world.pets.find((p) => p.status === 'stray') ?? null;

  // Pet-centric lively neighborhood gossip (~38% chance when pets exist)
  if (randomPet && Math.random() < 0.38) {
    const sp = randomPet.species === 'cat' ? '小猫' : '小狗';
    if (strayPet && Math.random() < 0.45) {
      const ssp = strayPet.species === 'cat' ? '流浪猫' : '流浪狗';
      return pushCommunityNews(world, {
        neighborhood: strayPet.neighborhood,
        category: 'pet',
        headline: `🐾 ${NEIGHBORHOOD_META[strayPet.neighborhood].name}热议：${ssp}「${strayPet.name}」成了全街团宠`,
        body: `据热心居民 ${vA.name} 爆料，${ssp}「${strayPet.name}」每天准时到各家门口打卡蹭饭，好感度已经涨到 ${Math.round(strayPet.affection)}%，大家都在猜谁会最先把它领回家！`,
      });
    }

    const petStories: Array<{ headline: string; body: string }> = [
      {
        headline: `🐾 萌宠趣闻：「${randomPet.name}」在市集上演“顺手牵鱼”大戏`,
        body: `${randomPet.ownerName ? `${randomPet.ownerName} 家的` : '街头的'}${sp}「${randomPet.name}」趁 ${vA.name} 和 ${vB.name} 聊八卦的工夫，叼走半条小鱼干躲到屋檐下美美打盹，最后大家笑着免了它的单。`,
      },
      {
        headline: `🐾 暖心一幕：「${randomPet.name}」陪着 ${vA.name} 看了一整晚篝火`,
        body: `今天 ${meta.name} 格外安静，${sp}「${randomPet.name}」一直窝在 ${vA.name} 脚边呼噜噜打转，邻里路过纷纷表示被治愈到了。`,
      },
      {
        headline: `🐾 ${meta.name}头条：${sp}「${randomPet.name}」当选今日“街区巡逻队长”`,
        body: `今早「${randomPet.name}」一路小跑把所有路口巡视了一遍，还顺路追了两只蝴蝶，神气活现的模样把 ${vB.name} 逗得直乐。`,
      },
    ];
    const picked = petStories[Math.floor(Math.random() * petStories.length)];
    return pushCommunityNews(world, {
      neighborhood: hood,
      category: 'pet',
      headline: picked.headline,
      body: picked.body,
    });
  }

  // Romance & social gossip
  if (vA.partnerName && Math.random() < 0.3) {
    return pushCommunityNews(world, {
      neighborhood: hood,
      category: 'gossip',
      headline: `💌 邻里撒糖：${vA.name} 与 ${vA.partnerName} 在河畔石桥散步被撞见`,
      body: `${meta.name} 的居民都说这对伴侣感情好得让人羡慕——${vA.name} 还顺手摘了朵路边野花别在对方帽檐上，路过的 ${vB.name} 表示“吃饱了，不用回家吃饭了”。`,
    });
  }

  // Distinct flavor gossip per neighborhood!
  const hoodFlavor: Record<NeighborhoodId, Array<{ headline: string; body: string }>> = {
    hearth_square: [
      {
        headline: `🔥 篝火老街八卦：${vA.name} 烤红薯翻车，意外香飘半条街`,
        body: `昨晚 ${vA.name} 在老街篝火边跟 ${vB.name} 聊得太投入，红薯差点烤成炭，结果掰开里头流蜜流油，围观邻居一人分了半块，直呼明天还来。`,
      },
      {
        headline: `☕ 老街早茶摊热聊：谁是小区起得最早的卷王？`,
        body: `今早天刚蒙蒙亮，${vA.name} 就拎着工具出门了，${vB.name} 揉着眼睛在窗口感叹：“咱们老街的风气就是太勤快！”`,
      },
    ],
    riverside_lane: [
      {
        headline: `🌸 溪畔花巷风雅事：${vA.name} 在河边写生画歪了风车`,
        body: `花巷的文艺气氛越来越浓！${vA.name} 坐在芦苇旁画对岸风光，${vB.name} 凑过去一看笑出声：“你这风车叶子画得像电风扇呀！”`,
      },
      {
        headline: `🍃 花巷小道消息：有人在樱花树下悄悄埋了许愿瓶`,
        body: `昨晚月色极美，居民看见一个身影在保护花海边轻轻培土，全小区现在都在猜是不是 ${vA.name} 许了什么浪漫心愿。`,
      },
    ],
    east_terrace: [
      {
        headline: `🌾 东岸风车别院争霸：今年谁家的麦穗最沉？`,
        body: `东岸几户农家在风车底下摆开阵势比拼收成，${vA.name} 拍着粮袋信心满满，${vB.name} 则笑称等磨出新面粉请全岛吃大饼。`,
      },
      {
        headline: `🐑 牧场小插曲：一只绵羊混进了 ${vA.name} 家院子吃花`,
        body: `风车别院的小绵羊越来越不怕生了，今天大摇大摆啃了 ${vA.name} 刚种下的嫩芽，最后被哄着塞了把麦秆才肯走。`,
      },
    ],
    south_watertown: [
      {
        headline: `⛵ 南港水乡坊快讯：码头茶馆传出异域商船新奇闻`,
        body: `南港消息最灵通的 ${vA.name} 刚从栈桥回来，绘声绘色地给 ${vB.name} 讲述远方浮空群岛的传说，听得一众街坊眼睛发亮。`,
      },
      {
        headline: `🏮 水乡夜话：画舫红灯映河面，成情侣约会新地标`,
        body: `自从南港水乡坊亮起红灯笼，每到黄昏石拱桥上就站满了吹晚风的居民，连隔壁老街的邻居都专程过桥来打卡。`,
      },
    ],
    north_ridge: [
      {
        headline: `⚙️ 北崖松风里秘闻：工坊半夜冒出七彩蒸汽`,
        body: `昨晚北崖工坊突然喷出一股淡蓝色烟圈，${vA.name} 赶紧出面澄清：“只是在试验自动暖炉和烤面包齿轮，绝对没有炸锅！”`,
      },
      {
        headline: `🔭 松风里夜谈：${vA.name} 宣称昨晚看见一颗特别亮的星`,
        body: `北崖地势高视野好，${vA.name} 拉着 ${vB.name} 在崖边讨论了整晚星轨与飞艇航线，工匠们越聊越兴奋。`,
      },
    ],
  };

  const stories = hoodFlavor[hood];
  const chosen = stories[Math.floor(Math.random() * stories.length)];
  return pushCommunityNews(world, {
    neighborhood: hood,
    category: 'gossip',
    headline: chosen.headline,
    body: chosen.body,
  });
}
