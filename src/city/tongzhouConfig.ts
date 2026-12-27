import type { CityDistrictConfig, CityTree } from './cityTypes';

export function tongzhouCanalCenterX(y: number): number {
  // North Grand Canal sweeping gracefully from north-center toward southeast, keeping Wanli Outlets & Library cleanly on dry land
  return 13.0 + Math.sin(y * 0.2 - 0.8) * 1.4 + Math.max(0, y - 14) * 0.14;
}

function buildTongzhouTrees(): CityTree[] {
  const trees: CityTree[] = [];
  // Golden Beijing ginkgo avenues + Grand Canal Forest Park lush groves
  const spots: Array<[number, number, number]> = [
    // Grand Canal west & east riverside greenway
    [10.2, 4.2, 0.9], [10.4, 7.6, 1.0], [9.8, 13.8, 0.95], [10.1, 19.6, 0.9],
    [15.4, 3.8, 1.05], [15.8, 7.2, 0.95], [15.1, 14.4, 1.0], [16.2, 18.8, 1.0],
    // Grand Canal Forest Park & Urban Green Heart (East / Southeast)
    [21.6, 4.2, 1.05], [22.2, 7.4, 0.92], [21.8, 12.8, 1.1], [22.4, 15.6, 0.95],
    [17.4, 21.8, 1.05], [20.6, 21.4, 1.0], [22.2, 20.6, 0.92],
    // Street boulevard ginkgos along avenues
    [3.2, 5.2, 0.88], [3.2, 10.6, 0.92], [3.2, 16.4, 0.9], [3.2, 21.8, 0.95],
    [7.4, 21.6, 0.88], [13.2, 21.8, 0.94],
    [7.2, 3.0, 0.9], [18.8, 2.8, 0.95],
  ];
  spots.forEach(([gx, gy, scale], idx) => {
    trees.push({ gx, gy, scale, flip: idx % 2 === 1, seed: idx * 37 + 11 });
  });
  return trees;
}

export const TONGZHOU_CONFIG: CityDistrictConfig = {
  id: 'beijing_tongzhou',
  cityName: '北京市',
  districtName: '通州区 · 城市副中心',
  emblem: '🏙️',
  motto: '大运河畔燃灯塔 · 环球湾里太医院 · 森林书苑绿心城',
  gridSize: 25,
  canalCenterX: tongzhouCanalCenterX,
  canalHalfWidth: 1.55,
  metroLineY: 17.0,
  metroStationX: 9.2,
  bridgesY: [9.5, 17.0],
  roads: [
    // East-West arterial boulevards
    { axis: 'x', coord: 9.5, start: 1.2, end: 23.8, lanes: 4, label: '运河东大街' },
    { axis: 'x', coord: 17.0, start: 1.2, end: 23.8, lanes: 4, label: '环球大道 · 八通线走廊' },
    // North-South boulevards
    { axis: 'y', coord: 6.2, start: 1.2, end: 23.8, lanes: 4, label: '通朝大街 · 翠屏西路' },
    { axis: 'y', coord: 18.8, start: 1.2, end: 23.8, lanes: 2, label: '绿心森林大道' },
  ],
  landmarks: [
    // 1. North-West heritage: Randeng Pagoda + Old Tongzhou Siheyuan
    {
      id: 'randeng_pagoda',
      name: '燃灯佛舍利塔',
      subtitle: '北运河千年古塔 · 通州三庙一塔',
      category: 'heritage',
      sprite: 'randeng_pagoda',
      gx: 8.8,
      gy: 4.8,
      width: 122,
      description: '矗立北运河北岸千年的八角十三层密檐古砖塔，是大运河北首最具代表性的历史坐标。',
      statusTag: '古塔风铃轻响 · 免费开放中',
      lightColor: 'warm',
      lightRadius: 72,
    },
    {
      id: 'nandajie_siheyuan',
      name: '老通州南大街四合院',
      subtitle: '青砖灰瓦 · 糖火烧烟火胡同',
      category: 'residential',
      sprite: 'beijing_siheyuan',
      gx: 3.8,
      gy: 5.0,
      width: 110,
      description: '保留老通州胡同肌理的青砖灰瓦院落，清晨飘着刚出炉糖火烧与豆汁焦圈的香气。',
      statusTag: '早市烟火正浓',
      lightColor: 'warm',
      lightRadius: 56,
    },

    // 2. North-East CBD along Grand Canal: Canal CBD Skyscrapers
    {
      id: 'canal_cbd',
      name: '通州运河商务区',
      subtitle: '新光大中心 · 副中心天际线',
      category: 'cbd',
      sprite: 'canal_cbd',
      gx: 17.8,
      gy: 5.2,
      width: 162,
      description: '五河交汇畔的现代玻璃幕墙摩天大楼群，承载北京城市副中心金融与总部经济活力。',
      statusTag: '商务区活力指数 94%',
      lightColor: 'cool',
      lightRadius: 96,
    },

    // 3. West-Center Healthcare: Taiyiyuan East (Dongzhimen Hospital Tongzhou Campus)
    {
      id: 'taiyiyuan_east',
      name: '太医院东区',
      subtitle: '东直门医院通州院区 · 三甲医康综合体',
      category: 'hospital',
      sprite: 'taiyiyuan_east',
      gx: 3.4,
      gy: 13.0,
      width: 156,
      description: '融合现代化三甲诊疗与典雅中式建筑气韵的通州医疗地标，全天候守护城市副中心居民健康。',
      statusTag: '门诊秩序顺畅 · 急救通道畅通',
      lightColor: 'cool',
      lightRadius: 84,
    },

    // 4. Center Residential Community
    {
      id: 'tongzhou_community_a',
      name: '运河畔现代社区',
      subtitle: '通州滨河宜居住宅区',
      category: 'residential',
      sprite: 'modern_apartment',
      gx: 8.8,
      gy: 13.0,
      width: 126,
      description: '紧邻运河绿道与地铁走廊的现代高层居住社区，推窗即见大运河四季风光。',
      statusTag: '邻里和睦 · 绿道慢跑热门',
      lightColor: 'warm',
      lightRadius: 68,
    },

    // 5. East Urban Green Heart: Three Iconic Beijing Cultural Landmarks!
    {
      id: 'beijing_library',
      name: '北京城市图书馆',
      subtitle: '森林书苑 · 银杏叶片大屋顶',
      category: 'culture',
      sprite: 'beijing_library',
      gx: 18.2,
      gy: 12.8,
      width: 146,
      description: '以金色银杏叶片为灵感的通透玻璃森林书苑，内部层层书山是通州人周末最爱的静谧去处。',
      statusTag: '今日在馆读者 3,420 人',
      lightColor: 'warm',
      lightRadius: 86,
    },
    {
      id: 'canal_museum',
      name: '北京大运河博物馆',
      subtitle: '运河之舟 · 千年漕运画卷',
      category: 'culture',
      sprite: 'canal_museum',
      gx: 22.0,
      gy: 13.0,
      width: 140,
      description: '形似扬帆起航的白色“运河之舟”，珍藏大运河千年历史文物与数字沉浸展厅。',
      statusTag: '特展预约火热',
      lightColor: 'cool',
      lightRadius: 82,
    },
    {
      id: 'art_center',
      name: '北京艺术中心',
      subtitle: '文化粮仓 · 歌剧院与音乐厅',
      category: 'culture',
      sprite: 'art_center',
      gx: 21.4,
      gy: 20.2,
      width: 144,
      description: '造型致敬通州古运河粮仓的现代化演艺殿堂，常年上演交响乐、歌剧与话剧盛宴。',
      statusTag: '晚间音乐会 19:30 开演',
      lightColor: 'warm',
      lightRadius: 84,
    },

    // 6. South Transit & Cultural-Tourism Core: Batong Metro -> Wanli WellTown -> Universal Beijing Resort!
    {
      id: 'batong_station',
      name: '地铁八通线 · 花庄/环球站',
      subtitle: '站城融合 TOD 高架轨道枢纽',
      category: 'transit',
      sprite: 'batong_station',
      gx: 9.2,
      gy: 16.0,
      width: 136,
      description: '连接中心城区与湾里奥莱、环球度假区的高架轨道站点，红白涂装列车定时穿梭而过。',
      statusTag: '八通线行车间隔 3 分钟 · 准点',
      lightColor: 'cool',
      lightRadius: 74,
    },
    {
      id: 'wanli_outlets',
      name: '湾里 · 王府井 WellTown 奥莱',
      subtitle: '飞碟玻璃穹顶 · 裸眼 3D 屏文旅商圈',
      category: 'mall',
      sprite: 'wanli_outlets',
      gx: 8.6,
      gy: 21.4,
      width: 158,
      description: '毗邻环球影城的华北非标奥莱新地标，三大飞碟玻璃穹顶、垂直退台花园与巨幅裸眼 3D 屏熠熠生辉。',
      statusTag: '商圈热度 98% · 露台咖啡人气高',
      lightColor: 'neon',
      lightRadius: 102,
    },
    {
      id: 'universal_resort',
      name: '北京环球影城',
      subtitle: 'Universal Beijing Resort · 地球仪广场与魔法城堡',
      category: 'resort',
      sprite: 'universal_resort',
      gx: 3.1,
      gy: 21.2,
      width: 174,
      description: '通州享誉世界的主题公园地标！标志性旋转蓝金地球仪喷泉、复古弧形大门与魔法城堡日夜闪耀。',
      statusTag: '花车巡游中 · 20:00 城堡灯光秀',
      lightColor: 'neon',
      lightRadius: 118,
    },

    // 7. South-East residential block balancing skyline
    {
      id: 'tongzhou_community_b',
      name: '梨园 · 临河里小区',
      subtitle: '银杏树影下的通州生活圈',
      category: 'residential',
      sprite: 'modern_apartment',
      gx: 16.8,
      gy: 21.2,
      width: 118,
      description: '地铁沿线的成熟温馨居住片区，傍晚总能看到遛狗散步与跳广场舞的通州邻里。',
      statusTag: '晚霞宜人 · 社区生活圈',
      lightColor: 'warm',
      lightRadius: 68,
    },
  ],
  bulletins: [
    '🌍 北京环球影城今日客流舒适，旋转地球仪喷泉前阳光正好，20:00 魔法城堡灯光秀准时开启！',
    '🛍️ 湾里 · 王府井 WellTown 奥莱飞碟穹顶光影秀亮起，裸眼 3D 大屏前聚集了不少打卡市民。',
    '🏥 太医院东区（东直门医院通州院区）今日门诊秩序井然，绿色急救通道一路畅通。',
    '🚇 北京地铁八通线全线准点运行，花庄站直连湾里奥莱，早晚高峰通勤丝滑顺畅。',
    '🍂 大运河森林公园与城市绿心银杏进入最佳观赏期，北京城市图书馆临窗阅读座人气十足！',
    '🛥️ 北运河现代观光游船从二号码头准点启航，缓缓驶过千荷泻露桥与燃灯佛舍利塔。',
  ],
  trees: buildTongzhouTrees(),
};
