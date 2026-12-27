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

export function getSeasonalPalette(biome: BiomeType, season: SeasonType): BiomeArtPalette {
  // Winter or Alpine transforms the archipelago into a snowy storybook wonderland
  if (biome === 'alpine' || season === 'winter') {
    return {
      grassLight: '#e6eff7',
      grassMid: '#dce8f2',
      grassDark: '#d0deec',
      forestFloor: '#c5d7e6',
      sand: '#cbd4dc',
      stoneTop: '#8f9ba8',
      waterShallow: '#63a6c2',
      waterDeep: '#4580a6',
      cliffLeft: '#647284',
      cliffRight: '#465263',
      soilLeft: '#768496',
      soilRight: '#546172',
      roadDirt: '#b8c3cd',
      roadStone: '#aeb8c4',
      treeCanopy: ['#35625d', '#497c74', '#63968c'],
      treeHighlight: '#eef6fc',
      snowCovered: true,
    };
  }

  // Autumn paints the valley in rich amber, maple crimson, and golden ochre!
  if (season === 'autumn') {
    return {
      grassLight: '#b9b55c',
      grassMid: '#aba853',
      grassDark: '#9a984b',
      forestFloor: '#8a7a42',
      sand: '#dec79b',
      stoneTop: '#a4a4a6',
      waterShallow: '#58a3b8',
      waterDeep: '#4083a0',
      cliffLeft: '#7e604a',
      cliffRight: '#5a4334',
      soilLeft: '#916e50',
      soilRight: '#6b4e38',
      roadDirt: '#ccb085',
      roadStone: '#c8c2b6',
      treeCanopy: ['#c9573b', '#df853b', '#ebba4c'],
      treeHighlight: '#fce082',
      snowCovered: false,
    };
  }

  // Sakura biome or Spring blossoms
  if (biome === 'sakura' || season === 'spring') {
    const isFullSakura = biome === 'sakura';
    return {
      grassLight: '#97c470',
      grassMid: '#8dba67',
      grassDark: '#82af5e',
      forestFloor: '#6e9656',
      sand: '#e8d4b2',
      stoneTop: '#aba6ad',
      waterShallow: '#63b4cc',
      waterDeep: '#4a96b8',
      cliffLeft: '#84655c',
      cliffRight: '#5f4541',
      soilLeft: '#967268',
      soilRight: '#70514b',
      roadDirt: '#d6bc98',
      roadStone: '#d0c8c4',
      treeCanopy: isFullSakura
        ? ['#e68faa', '#f5b1c7', '#ffd0de']
        : ['#5e9a54', '#79b363', '#f5b8cb'],
      treeHighlight: isFullSakura ? '#ffe8f0' : '#ffdce8',
      snowCovered: false,
    };
  }

  // Lush Summer Meadow
  return {
    grassLight: '#8cbd66',
    grassMid: '#82b35d',
    grassDark: '#77a754',
    forestFloor: '#638f48',
    sand: '#e0cb9f',
    stoneTop: '#a3a8ad',
    waterShallow: '#54b2c7',
    waterDeep: '#3d95b5',
    cliffLeft: '#7e634c',
    cliffRight: '#5a4435',
    soilLeft: '#917053',
    soilRight: '#6b503b',
    roadDirt: '#ceb286',
    roadStone: '#cbc6bb',
    treeCanopy: ['#488346', '#5c9a50', '#77b25c'],
    treeHighlight: '#a6d177',
    snowCovered: false,
  };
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
  { hour: 0, bgTop: { r: 14, g: 22, b: 44 }, bgBottom: { r: 28, g: 40, b: 70 }, tint: { r: 16, g: 28, b: 64 }, tintAlpha: 0.42, nightFactor: 1 },
  { hour: 5.2, bgTop: { r: 34, g: 42, b: 76 }, bgBottom: { r: 118, g: 92, b: 122 }, tint: { r: 62, g: 56, b: 102 }, tintAlpha: 0.24, nightFactor: 0.65 },
  { hour: 6.8, bgTop: { r: 114, g: 164, b: 210 }, bgBottom: { r: 248, g: 204, b: 166 }, tint: { r: 255, g: 196, b: 138 }, tintAlpha: 0.12, nightFactor: 0.1 },
  { hour: 11.0, bgTop: { r: 132, g: 192, b: 230 }, bgBottom: { r: 226, g: 242, b: 240 }, tint: { r: 255, g: 252, b: 240 }, tintAlpha: 0.02, nightFactor: 0 },
  { hour: 16.2, bgTop: { r: 134, g: 184, b: 222 }, bgBottom: { r: 242, g: 234, b: 208 }, tint: { r: 255, g: 226, b: 175 }, tintAlpha: 0.06, nightFactor: 0 },
  { hour: 18.4, bgTop: { r: 68, g: 80, b: 132 }, bgBottom: { r: 246, g: 158, b: 114 }, tint: { r: 240, g: 124, b: 76 }, tintAlpha: 0.2, nightFactor: 0.35 },
  { hour: 20.4, bgTop: { r: 20, g: 30, b: 60 }, bgBottom: { r: 58, g: 56, b: 96 }, tint: { r: 24, g: 34, b: 74 }, tintAlpha: 0.36, nightFactor: 0.88 },
  { hour: 24, bgTop: { r: 14, g: 22, b: 44 }, bgBottom: { r: 28, g: 40, b: 70 }, tint: { r: 16, g: 28, b: 64 }, tintAlpha: 0.42, nightFactor: 1 },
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
  const tint = lerpRGB(a.tint, b.tint, t);
  let tintAlpha = lerp(a.tintAlpha, b.tintAlpha, t);
  const nightFactor = lerp(a.nightFactor, b.nightFactor, t);

  if (isOvercast) {
    bgTop = lerpRGB(bgTop, { r: 64, g: 82, b: 102 }, 0.45);
    bgBottom = lerpRGB(bgBottom, { r: 120, g: 136, b: 150 }, 0.42);
    tintAlpha = Math.min(0.5, tintAlpha + 0.1);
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
