import type { BiomeType, SeasonType } from '../world/types';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface BiomeArtPalette {
  grassLight: string;
  grassMid: string;
  grassDark: string;
  forestFloor: string;
  sand: string;
  stoneTop: string;
  waterShallow: string;
  waterDeep: string;
  cliffLeft: string;
  cliffRight: string;
  soilLeft: string;
  soilRight: string;
  roadDirt: string;
  roadStone: string;
  treeCanopy: [string, string, string];
  treeHighlight: string;
  snowCovered: boolean;
}

// Store the twelve combinations once. The scene requests this palette on every frame.
const spring: BiomeArtPalette = {
  grassLight: '#c5cd70', grassMid: '#94af55', grassDark: '#628044', forestFloor: '#476443',
  sand: '#e1c795', stoneTop: '#aca394', waterShallow: '#76bba8', waterDeep: '#327d83',
  cliffLeft: '#887560', cliffRight: '#51514a', soilLeft: '#a8895b', soilRight: '#705334',
  roadDirt: '#d7b37a', roadStone: '#c9b594',
  treeCanopy: ['#437441', '#7eab49', '#e8a4a2'], treeHighlight: '#fee4ae', snowCovered: false,
};
const summer: BiomeArtPalette = {
  ...spring,
  grassLight: '#b3c95a', grassMid: '#80a441', grassDark: '#4c773b', forestFloor: '#37563b',
  sand: '#e4c285', stoneTop: '#afa894', waterShallow: '#66bbaa', waterDeep: '#267780',
  treeCanopy: ['#315e39', '#578437', '#8ea63e'], treeHighlight: '#cad956',
};
const autumn: BiomeArtPalette = {
  ...spring,
  grassLight: '#ebca62', grassMid: '#bc9f48', grassDark: '#90692d', forestFloor: '#734c2d',
  sand: '#dfb97a', stoneTop: '#a69481', waterShallow: '#7ab4a4', waterDeep: '#39777d',
  cliffLeft: '#937556', cliffRight: '#5a483e', soilLeft: '#b78552', soilRight: '#78502f',
  roadDirt: '#dcb483', roadStone: '#c7b092',
  treeCanopy: ['#a33824', '#ce5f26', '#e7a339'], treeHighlight: '#ffda6b',
};
const winter: BiomeArtPalette = {
  grassLight: '#fffefa', grassMid: '#dce9ef', grassDark: '#a3bfd3', forestFloor: '#829fb5',
  sand: '#b7c7cb', stoneTop: '#8994a0', waterShallow: '#80bac4', waterDeep: '#356c81',
  cliffLeft: '#706f72', cliffRight: '#40475b', soilLeft: '#957f6e', soilRight: '#58525a',
  roadDirt: '#aebbc4', roadStone: '#c2ced8',
  treeCanopy: ['#254a48', '#3f635f', '#618782'], treeHighlight: '#f7fcff', snowCovered: true,
};

const palettes: Record<BiomeType, Record<SeasonType, BiomeArtPalette>> = {
  meadow: { spring, summer, autumn, winter },
  sakura: {
    spring: {
      ...spring, grassLight: '#d1ce76', grassMid: '#a3b866', forestFloor: '#546d52',
      waterShallow: '#91cabc', waterDeep: '#477f8a', cliffLeft: '#866c66', roadStone: '#c9b6aa',
      treeCanopy: ['#c15b78', '#ec99ac', '#ffbec6'], treeHighlight: '#ffebde',
    },
    summer: {
      ...summer, grassMid: '#8fa957', grassDark: '#517959', waterDeep: '#297a80',
      treeCanopy: ['#587640', '#94ae50', '#ef9b9a'], treeHighlight: '#fff3b6',
    },
    autumn: {
      ...autumn, grassMid: '#bea258', forestFloor: '#704035', stoneTop: '#af988c',
      treeCanopy: ['#a63533', '#cb4739', '#e88d47'], treeHighlight: '#ffe39a',
    },
    winter: {
      ...winter, grassLight: '#fff5ee', grassDark: '#b0bfd1', stoneTop: '#95888c',
      treeCanopy: ['#745561', '#977181', '#ba899b'],
    },
  },
  // Alpine settlements retain snow, with warmer sunlit slopes in summer and autumn.
  alpine: {
    spring: { ...winter, grassLight: '#fffdee', grassMid: '#dae5e4', waterShallow: '#89caba' },
    summer: { ...winter, grassMid: '#d6e0d9', grassDark: '#92aca4', forestFloor: '#628979', waterDeep: '#287782' },
    autumn: { ...winter, grassLight: '#fff0d7', grassMid: '#e9e2d6', stoneTop: '#9f897b', roadDirt: '#b58b65' },
    winter: { ...winter, grassDark: '#90acca', forestFloor: '#7087a1', waterDeep: '#2a5a75' },
  },
};

export function getSeasonalPalette(biome: BiomeType, season: SeasonType, tribeId?: string): BiomeArtPalette {
  const base = palettes[biome][season];
  if (!tribeId) return base;

  // Distinct ground, water, cliff & road identity per tribe so every realm reads at a glance without UI!
  if (tribeId === 'tribe_chitong') {
    // Copper-rust foundry highlands + verdigris canal + basalt industrial rail-roads
    if (base.snowCovered) {
      return {
        ...base,
        grassMid: '#d5cdc8',
        grassDark: '#9e8e86',
        stoneTop: '#6b605c',
        cliffLeft: '#7c5646',
        cliffRight: '#47332e',
        waterShallow: '#689390',
        waterDeep: '#2b4d52',
        roadDirt: '#8b7b72',
        roadStone: '#6c6866',
      };
    }
    return {
      ...base,
      grassLight: '#d39a62',
      grassMid: '#b07446',
      grassDark: '#824f31',
      forestFloor: '#5d3b2b',
      sand: '#c99b6a',
      stoneTop: '#6d5e57',
      waterShallow: '#5d968d',
      waterDeep: '#264d54',
      cliffLeft: '#8a523c',
      cliffRight: '#4c3028',
      soilLeft: '#915738',
      soilRight: '#593322',
      roadDirt: '#8c6a54',
      roadStone: '#5a5654',
      treeCanopy: ['#8f3e26', '#be6530', '#dfa248'],
    };
  }

  if (tribeId === 'tribe_xingqiong') {
    // Floating moonlit celestial jade lawns + luminous starlit waterways + ivory marble avenues
    return {
      ...base,
      grassLight: base.snowCovered ? '#f6f9ff' : '#dce8fa',
      grassMid: base.snowCovered ? '#d8e4f5' : '#b2c8ea',
      grassDark: base.snowCovered ? '#a0b6d6' : '#7f9bc9',
      forestFloor: '#5d76a8',
      sand: '#d4dff2',
      stoneTop: '#96a8c8',
      waterShallow: '#7de3f2',
      waterDeep: '#3574b2',
      cliffLeft: '#73799c',
      cliffRight: '#3f4970',
      soilLeft: '#8793b8',
      soilRight: '#52618a',
      roadDirt: '#cad6eb',
      roadStone: '#e5ecf8',
      treeCanopy: ['#5272ad', '#7ea3d8', '#d4e8ff'],
    };
  }

  if (tribeId === 'tribe_yingxue') {
    // Jiangnan canal town: misty jade canal + blue-grey flagstone alleys + sakura banks
    return {
      ...base,
      waterShallow: base.snowCovered ? '#84bbc4' : '#6cb8aa',
      waterDeep: base.snowCovered ? '#316274' : '#236670',
      roadStone: base.snowCovered ? '#bcc8d4' : '#9ea8b2',
      roadDirt: base.snowCovered ? '#b0bcc6' : '#c6bca8',
    };
  }

  if (tribeId === 'tribe_tongzhou') {
    // Realistic Beijing Tongzhou Sub-Center: Grand Canal parks, asphalt avenues & golden ginkgo autumn!
    if (base.snowCovered) {
      return {
        ...base,
        grassLight: '#f6f9fc',
        grassMid: '#dce6ee',
        grassDark: '#afc1d1',
        waterShallow: '#6ba0b2',
        waterDeep: '#325f73',
        roadDirt: '#68717a',
        roadStone: '#555e68',
      };
    }
    if (season === 'autumn') {
      return {
        ...base,
        grassLight: '#d8c96c',
        grassMid: '#8fa858',
        grassDark: '#647f42',
        forestFloor: '#686b3a',
        sand: '#d5c7a8',
        stoneTop: '#92989e',
        waterShallow: '#5da0ae',
        waterDeep: '#2e687a',
        roadDirt: '#6a7078',
        roadStone: '#4d545d',
        treeCanopy: ['#c48c1d', '#eab832', '#ffe066'],
      };
    }
    return {
      ...base,
      grassLight: '#9bc268',
      grassMid: '#76a452',
      grassDark: '#507d3f',
      forestFloor: '#42663c',
      sand: '#d5c8ae',
      stoneTop: '#959ca3',
      waterShallow: '#58a3b2',
      waterDeep: '#296b7d',
      cliffLeft: '#7d8288',
      cliffRight: '#50565e',
      roadDirt: '#697078',
      roadStone: '#4c535c',
      treeCanopy: ['#3b7042', '#64984a', '#96be5c'],
    };
  }

  return base;
}

interface AtmosphereStop {
  hour: number;
  bgTop: RGB;
  bgBottom: RGB;
  tint: RGB;
  tintAlpha: number;
  nightFactor: number;
}

const ATMO_STOPS: AtmosphereStop[] = [
  { hour: 0, bgTop: { r: 14, g: 22, b: 44 }, bgBottom: { r: 28, g: 40, b: 70 }, tint: { r: 10, g: 22, b: 51 }, tintAlpha: 0.54, nightFactor: 1 },
  { hour: 5.2, bgTop: { r: 34, g: 42, b: 76 }, bgBottom: { r: 118, g: 92, b: 122 }, tint: { r: 56, g: 54, b: 97 }, tintAlpha: 0.32, nightFactor: 0.65 },
  { hour: 6.8, bgTop: { r: 128, g: 167, b: 192 }, bgBottom: { r: 248, g: 204, b: 166 }, tint: { r: 255, g: 200, b: 128 }, tintAlpha: 0.14, nightFactor: 0.1 },
  { hour: 11.0, bgTop: { r: 134, g: 191, b: 204 }, bgBottom: { r: 226, g: 242, b: 240 }, tint: { r: 255, g: 252, b: 240 }, tintAlpha: 0.02, nightFactor: 0 },
  { hour: 16.2, bgTop: { r: 134, g: 184, b: 222 }, bgBottom: { r: 242, g: 234, b: 208 }, tint: { r: 255, g: 226, b: 175 }, tintAlpha: 0.06, nightFactor: 0 },
  { hour: 18.4, bgTop: { r: 68, g: 80, b: 132 }, bgBottom: { r: 246, g: 158, b: 114 }, tint: { r: 234, g: 119, b: 74 }, tintAlpha: 0.2, nightFactor: 0.35 },
  { hour: 20.4, bgTop: { r: 20, g: 30, b: 60 }, bgBottom: { r: 58, g: 56, b: 96 }, tint: { r: 24, g: 34, b: 74 }, tintAlpha: 0.46, nightFactor: 0.88 },
  { hour: 24, bgTop: { r: 14, g: 22, b: 44 }, bgBottom: { r: 28, g: 40, b: 70 }, tint: { r: 10, g: 22, b: 51 }, tintAlpha: 0.54, nightFactor: 1 },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  return {
    r: Math.round(lerp(a.r, b.r, t)),
    g: Math.round(lerp(a.g, b.g, t)),
    b: Math.round(lerp(a.b, b.b, t)),
  };
}

export function rgbCss(c: RGB, alpha = 1): string {
  return alpha >= 1 ? `rgb(${c.r}, ${c.g}, ${c.b})` : `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha.toFixed(3)})`;
}

export interface SampledAtmosphere {
  bgTop: RGB;
  bgBottom: RGB;
  tint: RGB;
  tintAlpha: number;
  nightFactor: number;
  shadowDx: number;
  shadowDy: number;
}

export function sampleAtmosphere(timeOfDay: number, isOvercast: boolean): SampledAtmosphere {
  const h = ((timeOfDay % 24) + 24) % 24;
  let a = ATMO_STOPS[0];
  let b = ATMO_STOPS[ATMO_STOPS.length - 1];
  for (let i = 0; i < ATMO_STOPS.length - 1; i++) {
    if (h >= ATMO_STOPS[i].hour && h <= ATMO_STOPS[i + 1].hour) {
      a = ATMO_STOPS[i];
      b = ATMO_STOPS[i + 1];
      break;
    }
  }
  const t = (h - a.hour) / Math.max(0.001, b.hour - a.hour);
  let bgTop = lerpRGB(a.bgTop, b.bgTop, t);
  let bgBottom = lerpRGB(a.bgBottom, b.bgBottom, t);
  let tint = lerpRGB(a.tint, b.tint, t);
  let tintAlpha = lerp(a.tintAlpha, b.tintAlpha, t);
  const nightFactor = lerp(a.nightFactor, b.nightFactor, t);

  if (isOvercast) {
    bgTop = lerpRGB(bgTop, { r: 64, g: 82, b: 102 }, 0.45);
    bgBottom = lerpRGB(bgBottom, { r: 120, g: 136, b: 150 }, 0.42);
    tint = lerpRGB(tint, { r: 59, g: 85, b: 103 }, 0.8 - nightFactor * 0.7);
    tintAlpha = Math.min(0.58, tintAlpha + 0.11);
  }

  const sunProgress = Math.max(0, Math.min(1, (h - 6) / 12));
  return {
    bgTop,
    bgBottom,
    tint,
    tintAlpha,
    nightFactor,
    shadowDx: (sunProgress - 0.5) * 1.45,
    shadowDy: 0.42 + Math.abs(sunProgress - 0.5) * 0.25,
  };
}
