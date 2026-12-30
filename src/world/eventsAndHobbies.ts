import { reserved } from './pathfinding';
import { deposit } from './resources';
import { soundEngine } from '../engine/sound';
import { getActiveNeighborhoods, pushCommunityNews } from './communityNews';
import { nextId, resolveNeighborhood, tileAt } from './mapGen';
import { discoverRelic } from './postoffice';
import { addChronicle, appendDiary } from './storyteller';
import {
  HOBBY_META,
  NEIGHBORHOOD_META,
  type CommunityEvent,
  type CommunityEventKind,
  type NeighborhoodId,
  type Villager,
  type WorldState,
} from './types';

const EVENT_SPECS: Record<
  CommunityEventKind,
  {
    title: string;
    subtitle: string;
    preferredHood: NeighborhoodId;
    relicId: string;
    bubble: string;
    newsHeadline: string;
    newsBody: string;
  }
> = {
  bbq_night: {
    title: '老街深夜烧烤摊',
    subtitle: '炭火滋滋冒香，邻里围坐畅聊八卦',
    preferredHood: 'hearth_square',
    relicId: 'ember_amber',
    bubble: '真香呀🍢',
    newsHeadline: '🍢 篝火老街支起深夜烧烤摊，香味勾出了半个小镇的馋虫！',
    newsBody: '炭火红彤彤、红灯笼高高挂，居民们拎着小板凳围成一圈撸串聊天，连流浪猫狗都在摊位边排队等投喂！',
  },
  outdoor_cinema: {
    title: '花巷露天星空电影',
    subtitle: '白幕映星光，全街捧着爆米花共赏老胶片',
    preferredHood: 'riverside_lane',
    relicId: 'cinema_ticket_001',
    bubble: '电影开场🎬',
    newsHeadline: '🎬 溪畔花巷今夜放映「露天星空电影」，草坡秒变梦幻影院！',
    newsBody: '放映机打出一道温柔的光束落在白色幕布上，大伙儿带着家里的小猫小狗一起席地而坐，夏夜微风吹过浪漫极了。',
  },
  river_lanterns: {
    title: '南港河灯祈福夜市',
    subtitle: '点点莲花灯顺流而下，许下温柔心愿',
    preferredHood: 'south_watertown',
    relicId: 'river_lotus_lamp',
    bubble: '放河灯🪷',
    newsHeadline: '🪷 河面亮起万点莲花灯！微境河畔举办唯美河灯祈福夜',
    newsBody: '一盏盏暖光莲花河灯顺着清波轻轻漂远，映红了石桥与居民的笑脸，成为了微境最治愈的夜景。',
  },
  lawn_concert: {
    title: '草坪民谣音乐会',
    subtitle: '吉他轻拨、音符随风在草坡上起舞',
    preferredHood: 'east_terrace',
    relicId: 'guitar_pick_wood',
    bubble: '好好听🎵',
    newsHeadline: '🎸 草坪民谣音乐会开唱！音符顺着风车叶片飘满山谷',
    newsBody: '小镇里的弹唱高手们抱着木吉他同台演出，街坊邻居跟着节奏轻轻拍手，连蝴蝶与萤火虫都被歌声吸引了过来。',
  },
  steam_expo: {
    title: '北崖奇想蒸汽发明展',
    subtitle: '齿轮转不停，展示居民们天马行空的小发明',
    preferredHood: 'north_ridge',
    relicId: 'clockwork_sparrow',
    bubble: '太酷啦⚙️',
    newsHeadline: '⚙️ 极客狂欢！奇想蒸汽发明展亮出“自动烤面包机”与发条飞鸟',
    newsBody: '工匠和学者们在广场摆出各自捣鼓的铜齿轮小发明，冒着七彩蒸汽的演示台引来阵阵惊叹！',
  },
};

function findEventLocation(world: WorldState, kind: CommunityEventKind, hood: NeighborhoodId): { gx: number; gy: number } {
  if (kind === 'river_lanterns') {
    const bank = world.tiles.find(
      (t) =>
        t.unlocked &&
        t.terrain === 'sand' &&
        !t.buildingId &&
        !t.resource &&
        Math.hypot(t.gx - 22, t.gy - 22) < 12,
    );
    if (bank) return { gx: bank.gx, gy: bank.gy };
  }

  // Try to locate an open scenic grass or square tile in the chosen neighborhood
  const hoodTiles = world.tiles.filter(
    (t) =>
      t.unlocked &&
      (t.terrain === 'grass' || t.roadLevel > 0) &&
      !t.bridge &&
      !t.buildingId &&
      !t.resource &&
      resolveNeighborhood(world, t.gx, t.gy) === hood,
  );
  if (hoodTiles.length > 0) {
    // Prefer scenic grass near roads/shops when hosting in a newer district
    const grass = hoodTiles.filter((t) => t.terrain === 'grass');
    const pool = grass.length > 0 ? grass : hoodTiles;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { gx: pick.gx, gy: pick.gy };
  }

  // Fallback near heartland campfire
  const fallback = world.tiles.find(
    (t) =>
      t.unlocked &&
      t.terrain === 'grass' &&
      !t.buildingId &&
      !t.resource &&
      Math.hypot(t.gx - 17, t.gy - 19) <= 6,
  );
  return fallback ? { gx: fallback.gx, gy: fallback.gy } : { gx: 16, gy: 20 };
}

export function startCommunityEvent(world: WorldState, forcedKind?: CommunityEventKind): CommunityEvent | null {
  if (world.activeEvent) return null;
  const activeHoods = getActiveNeighborhoods(world);

  let kind: CommunityEventKind;
  if (forcedKind) {
    kind = forcedKind;
  } else {
    const candidates: CommunityEventKind[] = ['bbq_night', 'outdoor_cinema', 'lawn_concert', 'river_lanterns'];
    if (world.era >= 3 || activeHoods.includes('north_ridge')) {
      candidates.push('steam_expo');
    }
    kind = candidates[Math.floor(Math.random() * candidates.length)];
  }

  const spec = EVENT_SPECS[kind];
  const frontierHoods = activeHoods.filter(
    (h) => h === 'east_grove' || h === 'south_fields' || h === 'cape_town',
  );
  // Rotate community events into newly developed outer districts so festivals
  // bring lively crowds across the whole archipelago, not only the old core.
  const hostInFrontier =
    kind !== 'river_lanterns' && frontierHoods.length > 0 && Math.random() < 0.55;
  const hood: NeighborhoodId = hostInFrontier
    ? frontierHoods[Math.floor(Math.random() * frontierHoods.length)]
    : activeHoods.includes(spec.preferredHood)
      ? spec.preferredHood
      : activeHoods[Math.floor(Math.random() * activeHoods.length)];
  const loc = findEventLocation(world, kind, hood);

  const evt: CommunityEvent = {
    id: nextId('evt'),
    kind,
    title: spec.title,
    subtitle: spec.subtitle,
    neighborhood: hood,
    gx: loc.gx,
    gy: loc.gy,
    timer: 42,
    maxTimer: 42,
    attendeeNames: [],
  };

  world.activeEvent = evt;
  soundEngine.playBuildDone();

  addChronicle(world, `🎉 ${NEIGHBORHOOD_META[hood].name}举办限时活动「${evt.title}」！`, 'wonder');
  pushCommunityNews(world, {
    neighborhood: hood,
    category: 'event',
    headline: spec.newsHeadline,
    body: spec.newsBody,
  });

  // Chance to discover this event's signature souvenir relic!
  if (Math.random() < 0.42) {
    discoverRelic(world, {
      catalogId: spec.relicId,
      neighborhood: hood,
    });
  }

  return evt;
}

export function updateCommunityEvent(world: WorldState, dt: number): void {
  const evt = world.activeEvent;
  if (!evt) return;

  evt.timer -= dt;

  // Ambient celebratory particles at event site
  if (world.particles.length < 240 && Math.random() < dt * 3.5) {
    if (evt.kind === 'lawn_concert') {
      world.particles.push({
        kind: 'note',
        x: evt.gx + (Math.random() - 0.5) * 0.8,
        y: evt.gy + (Math.random() - 0.5) * 0.8,
        z: 1.4,
        vx: (Math.random() - 0.5) * 0.4,
        vy: -0.25,
        vz: 0.9,
        life: 1.9,
        maxLife: 1.9,
        size: 1,
        color: Math.random() > 0.5 ? '#ffe07d' : '#ff9bc2',
      });
    } else if (evt.kind === 'bbq_night') {
      world.particles.push({
        kind: 'smoke',
        x: evt.gx + (Math.random() - 0.5) * 0.4,
        y: evt.gy + (Math.random() - 0.5) * 0.4,
        z: 1.1,
        vx: 0.12,
        vy: -0.08,
        vz: 0.65,
        life: 1.6,
        maxLife: 1.6,
        size: 2.8,
        color: 'rgba(255, 244, 224, 0.55)',
      });
    } else if (evt.kind === 'steam_expo') {
      world.particles.push({
        kind: 'spark',
        x: evt.gx,
        y: evt.gy,
        z: 1.3,
        vx: (Math.random() - 0.5) * 1.4,
        vy: (Math.random() - 0.5) * 1.4,
        vz: 1.2 + Math.random() * 0.8,
        life: 0.9,
        maxLife: 0.9,
        size: 2.2,
        color: Math.random() > 0.5 ? '#7ce2ff' : '#ffd26a',
      });
    }
  }

  // Track nearby villagers attending
  const spec = EVENT_SPECS[evt.kind];
  for (const v of world.villagers) {
    if (Math.hypot(v.gx - evt.gx, v.gy - evt.gy) < 3.2) {
      if (!evt.attendeeNames.includes(v.name)) {
        evt.attendeeNames.push(v.name);
        v.mood = Math.min(100, v.mood + 10);
        v.bubble = { text: spec.bubble, ttl: 3.0 };
        appendDiary(v, `第 ${world.dayCount} 天和街坊一起逛了「${evt.title}」，超开心！`);
      }
    }
  }

  if (evt.timer <= 0) {
    addChronicle(
      world,
      `「${evt.title}」在欢声笑语中圆满落幕，共有 ${Math.max(2, evt.attendeeNames.length)} 位居民打卡留念。`,
      'life',
    );
    world.activeEvent = null;
  }
}

function pickSpotAroundBuilding(
  world: WorldState,
  b: { gx: number; gy: number },
): { gx: number; gy: number } | null {
  const candidates = [
    [b.gx + 1, b.gy + 1],
    [b.gx - 1, b.gy + 1],
    [b.gx + 1, b.gy - 1],
    [b.gx - 1, b.gy - 1],
    [b.gx, b.gy + 1],
    [b.gx + 1, b.gy],
    [b.gx, b.gy - 1],
    [b.gx - 1, b.gy],
  ];
  for (const [cx, cy] of candidates) {
    const t = tileAt(world, cx, cy);
    if (t && t.unlocked && t.terrain !== 'water' && t.terrain !== 'sky_void' && !t.buildingId && !reserved(world,undefined,t)) {
      return { gx: cx, gy: cy };
    }
  }
  return null;
}

function pickLocalOrFrontierVenue(
  world: WorldState,
  anchor: { gx: number; gy: number },
  kinds: string[],
  allowOuterOuting = true,
) {
  const candidates = world.buildings.filter(
    (b) => b.progress >= 1 && !b.burning && kinds.includes(b.kind),
  );
  if (candidates.length === 0) return null;
  const anchorFrontier = tileAt(world, anchor.gx, anchor.gy)?.frontier;
  // Sometimes invite core residents out to scenic outer-district venues
  if (allowOuterOuting && !anchorFrontier && Math.random() < 0.38) {
    const outer = candidates.filter((b) => !!tileAt(world, b.gx, b.gy)?.frontier);
    if (outer.length > 0) return outer[Math.floor(Math.random() * outer.length)];
  }
  // Prefer venues in the resident's own district, else nearest overall
  const sameDistrict = candidates.filter(
    (b) => tileAt(world, b.gx, b.gy)?.frontier === anchorFrontier,
  );
  const pool = sameDistrict.length > 0 ? sameDistrict : candidates;
  pool.sort(
    (a, b) => Math.hypot(a.gx - anchor.gx, a.gy - anchor.gy) - Math.hypot(b.gx - anchor.gx, b.gy - anchor.gy),
  );
  return pool[Math.floor(Math.random() * Math.min(3, pool.length))];
}

export function findHobbyDestination(world: WorldState, v: Villager): { gx: number; gy: number } | null {
  const home = v.homeId ? world.buildings.find((b) => b.id === v.homeId && b.progress >= 1) : null;
  const anchor = home ?? v;
  const anchorFrontier = tileAt(world, anchor.gx, anchor.gy)?.frontier;

  if (v.hobby === 'fishing') {
    const bank = world.tiles.find(
      (t) =>
        t.unlocked &&
        t.terrain === 'sand' &&
        !t.buildingId &&
        Math.hypot(t.gx - v.gx, t.gy - v.gy) < 14,
    );
    return bank ? { gx: bank.gx, gy: bank.gy } : null;
  }
  if (v.hobby === 'stargazing') {
    const obs = world.buildings.find((b) => b.kind === 'observatory' && b.progress >= 1);
    if (obs && (!anchorFrontier || Math.random() < 0.45)) {
      return pickSpotAroundBuilding(world, obs) ?? { gx: obs.gx, gy: obs.gy + 1 };
    }
    const localHigh = world.tiles.filter(
      (t) =>
        t.unlocked &&
        t.elevation >= 2 &&
        !t.buildingId &&
        !t.resource &&
        t.frontier === anchorFrontier,
    );
    if (localHigh.length > 0) {
      const pick = localHigh[Math.floor(Math.random() * localHigh.length)];
      return { gx: pick.gx, gy: pick.gy };
    }
    if (obs) return pickSpotAroundBuilding(world, obs) ?? { gx: obs.gx, gy: obs.gy + 1 };
    const high = world.tiles.find(
      (t) => t.unlocked && t.elevation >= 2 && !t.buildingId && !t.resource,
    );
    return high ? { gx: high.gx, gy: high.gy } : null;
  }
  if (v.hobby === 'gardening') {
    const venue = pickLocalOrFrontierVenue(world, anchor, ['florist', 'nursery']);
    if (venue) {
      const spot = pickSpotAroundBuilding(world, venue);
      if (spot) return spot;
    }
    const parks = world.tiles.filter((t) => t.unlocked && t.protectedPark && !t.buildingId);
    if (parks.length > 0) {
      parks.sort(
        (a, b) => Math.hypot(a.gx - anchor.gx, a.gy - anchor.gy) - Math.hypot(b.gx - anchor.gx, b.gy - anchor.gy),
      );
      return { gx: parks[0].gx, gy: parks[0].gy };
    }
    return null;
  }
  if (v.hobby === 'baking') {
    const venue = pickLocalOrFrontierVenue(world, anchor, ['bakery', 'teahouse', 'cider_house', 'market', 'campfire']);
    if (venue) {
      const spot = pickSpotAroundBuilding(world, venue);
      if (spot) return spot;
    }
    return null;
  }
  // music / painting gather near local theatre, town hall, bazaar, teahouse, or plaza
  const plaza = pickLocalOrFrontierVenue(
    world,
    anchor,
    ['theatre', 'town_hall', 'bazaar', 'teahouse', 'school', 'fountain', 'market', 'campfire'],
  );
  if (plaza) {
    return pickSpotAroundBuilding(world, plaza);
  }
  return null;
}

export function completeHobbySession(world: WorldState, v: Villager): void {
  const meta = HOBBY_META[v.hobby];
  v.mood = Math.min(100, v.mood + 12);
  v.energy = Math.min(100, v.energy + 8);
  v.skillXp += 5;

  if (v.hobby === 'fishing') {
    const roll = Math.random();
    if (roll < 0.14) {
      v.bubble = { text: '钓起旧靴子😅', ttl: 3.0 };
      pushCommunityNews(world, {
        neighborhood: v.neighborhood,
        category: 'gossip',
        headline: `🎣 河畔笑闻：钓鱼佬 ${v.name} 苦蹲一小时，拉起一只防水胶靴！`,
        body: `路过的街坊原本以为是条大锦鲤，结果水面一响拉出只旧靴子，${v.name} 尴尬地表示“下次一定不空军！”`,
      });
    } else {
      deposit(world.resources, 'food', 4);
      v.bubble = { text: '上大鱼啦🐟!', ttl: 3.0 };
      if (roll > 0.88) {
        discoverRelic(world, { catalogId: 'singing_clam', discoveredBy: v.name, neighborhood: v.neighborhood });
      }
    }
  } else if (v.hobby === 'music') {
    v.bubble = { text: '弹唱一曲🎸🎵', ttl: 3.0 };
    for (const peer of world.villagers) {
      if (peer.id !== v.id && Math.hypot(peer.gx - v.gx, peer.gy - v.gy) < 5) {
        peer.mood = Math.min(100, peer.mood + 8);
      }
    }
  } else if (v.hobby === 'baking') {
    deposit(world.resources, 'food', 3);
    v.bubble = { text: '面包出炉🥐', ttl: 3.0 };
  } else if (v.hobby === 'painting') {
    v.bubble = { text: '画完风景啦🎨', ttl: 3.0 };
    if (Math.random() < 0.15) {
      discoverRelic(world, { catalogId: 'sakura_glass_bottle', discoveredBy: v.name, neighborhood: v.neighborhood });
    }
  } else if (v.hobby === 'stargazing') {
    v.bubble = { text: '星轨好美🔭', ttl: 3.0 };
    if (world.auroraIntensity > 0.35 && Math.random() < 0.3) {
      discoverRelic(world, { catalogId: 'aurora_prism', discoveredBy: v.name, neighborhood: v.neighborhood });
    } else if (Math.random() < 0.14) {
      discoverRelic(world, { catalogId: 'star_iron_shard', discoveredBy: v.name, neighborhood: v.neighborhood });
    }
  } else if (v.hobby === 'gardening') {
    deposit(world.resources, 'herbs', 2);
    v.bubble = { text: '花开正好🌷', ttl: 3.0 };
  }

  v.thought = `沉浸在「${meta.label}」的时光里，一整天都充满能量！`;
}
