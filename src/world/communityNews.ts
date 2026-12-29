import { extensions } from './frontier';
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
  for (const site of extensions) {
    if (world.tiles[site.y * world.gridW + site.x]?.frontier === site.id) active.push(site.id);
  }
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

  // Tribe-signature civilization gossip (~42% chance for distinct realm personality!)
  const tribeFlavor: Record<string, Array<{ headline: string; body: string }>> = {
    tribe_yingxue: [
      {
        headline: `🌸 樱雪水乡风雅事：${vA.name} 在青石拱桥边举办“落樱茶会”`,
        body: `运河微风吹过，漫天粉樱落在乌篷画舫顶棚上。${vA.name} 泡了一壶新采春茶，邀 ${vB.name} 和街坊们听水声品茗，好不惬意！`,
      },
      {
        headline: `🏮 运河夜话：画舫红灯映清波，谁在桥头忘了油纸伞？`,
        body: `昨晚细雨初歇，${vB.name} 在青石埠头捡到一把手绘樱花油纸伞，全水乡都在帮着打听失主，最后发现竟是 ${vA.name} 顾着赏灯落下的！`,
      },
    ],
    tribe_lindong: [
      {
        headline: `❄️ 凛冬松林奇闻：${vA.name} 在极光下堆出“两米巨型雪人”`,
        body: `趁着昨夜漫天翡翠极光，${vA.name} 和 ${vB.name} 协力堆了个戴红围巾的大雪人，连巡逻护卫路过都忍不住多看两眼。`,
      },
      {
        headline: `🔥 松林暖炉报：肉桂烤苹果派香飘整座雪谷！`,
        body: `外头飘着细雪，屋里壁炉劈啪作响。${vA.name} 刚烤出一炉热腾腾的松果苹果派，立刻成了今晚最受欢迎的串门理由。`,
      },
    ],
    tribe_chitong: [
      {
        headline: `⚙️ 赤铜蒸汽快讯：${vA.name} 改良了铁道道岔，拉矿车稳如丝滑！`,
        body: `北崖蒸汽工坊传来好消息！${vA.name} 给铁轨转盘加了黄铜减震簧，${vB.name} 试推了一圈直夸“再也不颠洒一滴热咖啡啦”。`,
      },
      {
        headline: `🎈 蒸汽城趣事：黄铜热气球试飞，顺路帮山坡送信`,
        body: `今天晴空朗照，蒸汽明轮船鸣笛启航，天上的热气球也慢悠悠飘过钟楼，居民们纷纷仰头挥手。`,
      },
    ],
    tribe_xingqiong: [
      {
        headline: `✨ 云海星穹秘闻：${vA.name} 在浮岛崖边钓起一缕“会发光的云雾”`,
        body: `星穹隐族的日常总是自带浪漫滤镜——${vA.name} 声称昨夜星轨共振时，浮岛边缘的水晶石笋齐齐哼起了竖琴般的微鸣！`,
      },
      {
        headline: `🔭 观星台早报：今夜银河清晰度 100%，飞舟夜游排起长队`,
        body: `${vB.name} 擦亮了观星台的星辰铜镜，相约 ${vA.name} 趁着云海翻涌，一起驾驶月光飞舟绕星轨圣殿航行一圈。`,
      },
    ],
  };

  const tribeStories = tribeFlavor[world.tribeId];
  if (tribeStories && Math.random() < 0.45) {
    const chosenTribe = tribeStories[Math.floor(Math.random() * tribeStories.length)];
    return pushCommunityNews(world, {
      neighborhood: hood,
      category: 'gossip',
      headline: chosenTribe.headline,
      body: chosenTribe.body,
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
    east_grove: [{
      headline: '东湾林场开了木雕小摊',
      body: `${vA.name}把松枝削成一排小船，${vB.name}挑了最小的一艘，打算放进漂流瓶。`,
    }],
    south_fields: [{
      headline: '梯田旁的第一顿野餐',
      body: `${vA.name}带着饭团去田埂上等${vB.name}，回家时篮子里多了两把新摘的香草。`,
    }],
    cape_town: [{
      headline: '远岬新城挂起了回航灯',
      body: `${vA.name}和${vB.name}在窗台摆了两盏灯，希望远航的人在海面上就能认出家门。`,
    }],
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
