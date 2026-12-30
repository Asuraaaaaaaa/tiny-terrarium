import { drawFacility } from './eraFacilities';
import { buildingEra } from '../world/evolution';
import { stamp } from './actorPaint';
import { conditions } from '../world/seasons';
import { plot, damage } from './seasonDetails';
import { bridalFlowers } from '../world/rituals';
import { tileAt } from '../world/mapGen';
import type { Building, BuildingKind, Pet, VillagerRole, WorldState } from '../world/types';
import { type CourtyardDetailKind, drawCourtyardDetail } from './courtyardDetails';
import { getSprite, groundShadow, paint, variation, type Sheet } from './illustrations';
import { getGlowSprite, isHouseLit } from './lightingLayer';
import type { SampledAtmosphere } from './palette';
import { drawSpriteSnowOverlay } from './winterSnow';

interface HouseholdProfile {
  role: VillagerRole | null;
  hasChild: boolean;
  hasCat: boolean;
  hasPet: boolean;
  happy: boolean;
}

const householdCache = new WeakMap<WorldState, { tick: number; map: Map<string, HouseholdProfile> }>();

function getHouseholdProfile(w: WorldState, buildingId: string): HouseholdProfile | undefined {
  const tick = w.terrainVersion;
  let entry = householdCache.get(w);
  if (!entry || entry.tick !== tick) {
    const map = new Map<string, HouseholdProfile>();
    const catOwners = new Set<string>();
    const petOwners = new Set<string>();
    for (const p of w.pets) {
      if (p.ownerId) {
        petOwners.add(p.ownerId);
        if (p.species === 'cat') catOwners.add(p.ownerId);
      }
    }
    for (const v of w.villagers) {
      if (!v.homeId) continue;
      const cur = map.get(v.homeId) ?? {
        role: null,
        hasChild: false,
        hasCat: false,
        hasPet: false,
        happy: false,
      };
      if (!cur.role && v.stage !== 'child') cur.role = v.role;
      if (v.stage === 'child') cur.hasChild = true;
      if (catOwners.has(v.id)) cur.hasCat = true;
      if (petOwners.has(v.id)) cur.hasPet = true;
      if (v.mood >= 78) cur.happy = true;
      map.set(v.homeId, cur);
    }
    entry = { tick, map };
    householdCache.set(w, entry);
  }
  return entry.map.get(buildingId);
}

interface YardSlot {
  kind?: CourtyardDetailKind;
  sheet?: Sheet;
  idx?: number;
  dx: number;
  dy: number;
  w?: number;
}

function pickCourtyardProps(w: WorldState, b: Building, seed: number): YardSlot[] {
  const out: YardSlot[] = [];

  if (b.kind === 'farm') {
    const details: CourtyardDetailKind[] = ['scarecrow', 'woodpile', 'signpost', 'trellis'];
    out.push({ kind: details[(seed >>> 5) % 4], dx: (seed & 1) ? .36 : -.36, dy: 0 });
    return out;
  }
  if (b.kind === 'market') {
    if (conditions(w).stalls>0) out.push({ kind: 'awning_stall', dx: .42, dy: 2 });
    else out.push({ sheet: 'props', idx: 4, dx: .44, dy: 2, w: 12 });
    out.push({ kind: 'signpost', dx: -0.44, dy: 2 });
    return out;
  }
  if (b.kind === 'theatre' || b.kind === 'town_hall') {
    for (const dx of [-.44,.44]) out.push({ kind: 'stone_lantern', dx, dy: 3 });
  } else if (b.kind === 'school' || b.kind === 'teahouse') {
    out.push({ kind: 'bench', dx: -.44, dy: 2 });
  } else if (b.kind === 'granary' || b.kind === 'joinery') {
    out.push({ sheet: 'props', idx: 4, dx: .42, dy: 2, w: 19 });
  } else if (b.kind === 'bazaar' || b.kind === 'inn' || b.kind === 'post_office') {
    out.push({ sheet: 'props', idx: 9, dx: -.46, dy: 1, w: 12 });
  }
  if (b.kind === 'fountain') {
    out.push({ kind: 'bench', dx: 0.48, dy: 2 });
    return out;
  }
  if (b.kind === 'clinic' || b.kind === 'library') {
    out.push({ kind: b.kind === 'clinic' ? 'trellis' : 'bench', dx: 0.44, dy: 2 });
    return out;
  }
  if (b.kind === 'storehouse') {
    out.push({ sheet: 'props', idx: 4, dx: 0.38, dy: 2, w: 15 });
    return out;
  }
  if (b.kind === 'lumber_camp') {
    out.push({ kind: 'woodpile', dx: 0.38, dy: 2 });
    return out;
  }
  if (b.kind !== 'house') return out;

  const hh = getHouseholdProfile(w, b.id);
  const nearWater = [
    tileAt(w, b.gx + 1, b.gy),
    tileAt(w, b.gx - 1, b.gy),
    tileAt(w, b.gx, b.gy + 1),
    tileAt(w, b.gx, b.gy - 1),
  ].some((t) => t?.terrain === 'water');

  let primary: CourtyardDetailKind;
  if (b.facade !== undefined) {
    const trades: CourtyardDetailKind[] = ['veggie_patch','fish_rack','signpost','workbench','bench','well','stone_oven','trellis'];
    primary = trades[b.facade] ?? 'bench';
  } else if (hh?.hasChild) primary = (seed & 1) ? 'swing' : 'laundry';
  else if (nearWater) primary = 'fish_rack';
  else if (hh?.role === 'lumberjack' || hh?.role === 'miner') primary = 'woodpile';
  else if (hh?.role === 'builder' || hh?.role === 'engineer') primary = 'workbench';
  else if (hh?.role === 'farmer') primary = 'veggie_patch';
  else if (hh?.role === 'scholar' || hh?.role === 'healer') primary = 'trellis';
  else if (hh?.happy && b.level >= 3) primary = 'stone_oven';
  else {
    const fallbackPool: CourtyardDetailKind[] = [
      'laundry', 'well', 'veggie_patch', 'bench', 'trellis', 'woodpile', 'stone_oven', 'signpost',
    ];
    primary = fallbackPool[seed % fallbackPool.length];
  }
  out.push({ kind: primary, dx: 0.42, dy: 2 });

  // Leave space for a real pet rather than painting a second cat in the yard.
  if (hh?.hasChild && b.facade !== undefined && b.level >= 5) {
    out.push({ kind: (seed & 1) ? 'swing' : 'laundry', dx: -.44, dy: 2 });
  } else if (hh?.hasCat) {
    out.push({ kind: 'bench', dx: -.4, dy: 2 });
  } else if (w.tribeId === 'tribe_chitong' && b.level >= 2 && (seed % 2) === 0) {
    out.push({ kind: 'brass_valve', dx: -0.4, dy: 2 });
  } else if ((w.tribeId === 'tribe_yingxue' || w.tribeId === 'tribe_xingqiong') && b.level >= 2 && (seed % 2) === 0) {
    out.push({ kind: 'stone_lantern', dx: -0.4, dy: 2 });
  } else if (b.level >= 4 && (seed % 3) === 0) {
    out.push({ kind: (seed & 2) ? 'well' : 'bench', dx: -0.42, dy: 2 });
  }
  return out;
}

type Brush = CanvasRenderingContext2D;
type Design = readonly [Sheet, number, number]; // sheet, frame, projected width at zoom 1
type District = 'valley' | 'canal' | 'alpine' | 'foundry' | 'astral';

const civic: Record<Exclude<BuildingKind, 'house'>, Design> = {
  joinery: ['town', 0, 65], pottery: ['town', 1, 58], tailor: ['town', 2, 53], nursery: ['town', 3, 66],
  granary: ['town', 4, 68], bakery: ['town', 5, 57], cider_house: ['town', 6, 59], apiary: ['town', 7, 54],
  town_hall: ['town', 8, 84], theatre: ['town', 9, 78], post_office: ['town', 10, 51], school: ['town', 11, 63],
  inn: ['town', 12, 62], teahouse: ['town', 13, 58], florist: ['town', 14, 52], bazaar: ['town', 15, 67],
  campfire: ['props', 8, 25], fence: ['props', 6, 42], farm: ['props', 0, 56], lantern: ['props', 9, 15],
  storehouse: ['civic', 0, 51], lumber_camp: ['civic', 1, 51], quarry: ['civic', 2, 53],
  clinic: ['civic', 3, 46], watchtower: ['civic', 4, 40], windmill: ['civic', 5, 47],
  market: ['civic', 6, 42], dock: ['civic', 7, 51], clocktower: ['civic', 8, 43],
  library: ['civic', 9, 64], steam_works: ['civic', 10, 62], balloon_port: ['civic', 11, 55],
  observatory: ['civic', 12, 58], sky_wonder: ['civic', 13, 70], fountain: ['civic', 14, 42],
  memorial: ['civic', 15, 28],
};

const landmarks: Record<District, Partial<Record<BuildingKind, Design>>> = {
  valley: {},
  canal: { watchtower: ['scenic', 0, 46], market: ['scenic', 1, 41], library: ['scenic', 2, 65], clinic: ['scenic', 3, 51] },
  alpine: { lumber_camp: ['scenic', 4, 50], market: ['scenic', 5, 42], clocktower: ['scenic', 6, 36], library: ['scenic', 7, 65] },
  foundry: { market: ['scenic', 8, 40], observatory: ['scenic', 9, 54], storehouse: ['scenic', 10, 53], library: ['scenic', 11, 66] },
  astral: { market: ['scenic', 12, 44], clocktower: ['scenic', 13, 32], library: ['scenic', 14, 62], clinic: ['scenic', 15, 49] },
};
const homeTypes = [[0, 1], [2, 3, 15], [4, 5], [6, 7], [8, 9, 14], [10, 11]];
// Higher levels gain a yard and varied wings. Even fully upgraded neighbourhoods
// retain cottages, workshops and courtyard houses in the local roof palette.
const stages = [[0], [1], [1, 2], [2, 3], [2, 3], [1, 2, 3, 3]];
const districtRows = { canal: 0, alpine: 4, foundry: 8, astral: 12 };

function district(w: WorldState, b: Building): District {
  if (w.archStyle === 'oriental') return 'canal';
  if (w.archStyle === 'nordic') return 'alpine';
  if (w.tribeId === 'tribe_xingqiong') return 'astral';
  if (w.tribeId === 'tribe_chitong') return 'foundry';
  if (w.archStyle === 'mixed') {
    const z = w.tiles[b.gy * w.gridW + b.gx]?.zone;
    if (z === 'sky_isle') return 'astral';
    if (z === 'north_highland') return 'alpine';
    if (z === 'south_harbor') return 'canal';
  }
  return 'valley';
}

export function houseFacesLeft(w: WorldState, b: Building) {
  return b.kind === 'house' && (variation(w.seed, b.gx, b.gy) & 4) !== 0;
}

export function buildingDesign(w: WorldState, b: Building): Design {
  const region = district(w, b);
  if (b.kind === 'house') {
    const choice = variation(w.seed ^ b.variant, b.gx, b.gy);
    const width = [35, 40, 44, 47, 52, 54][b.level - 1] + choice % 4;
    if (b.level >= 4 && b.facade !== undefined && b.facade >= 0 && b.facade < 8) {
      const id = b.facade;
      if (region === 'valley') {
        const size = [1.11, 1, .85, 1.02, .96, 1.06, 1, 1.09][id];
        return ['residences', id, width * size];
      }
      const row = districtRows[region];
      if (id < 4) return ['districts', row + id, width * 1.05];
      if (id < 6) return ['residences', 8 + row / 2 + id - 4, width * 1.07];
      return ['regions', row + id - 4, width * 1.15];
    }
    if (region !== 'valley') {
      const choices = stages[b.level - 1];
      const index = choices[choice % choices.length];
      return ['regions', districtRows[region] + index, width * 1.15];
    }
    const row = homeTypes[b.level - 1];
    return ['homes', row[choice % row.length], width];
  }
  if (b.kind === 'windmill' && b.millDrive === 'water') return ['homes', 12 + b.variant % 2, 64];
  if (b.kind === 'sky_wonder') return ['civic', 13, 57 + b.level * 5];
  if (b.kind === 'farm') {
    // Stagger neighbouring plots instead of synchronising every second farm.
    const slot = w.buildings.filter(other => other.kind === 'farm').findIndex(other => other.id === b.id);
    const rotation = { spring: 0, summer: 1, autumn: 2, winter: 3 }[w.season];
    const crop = (Math.max(0, slot) + rotation + (w.seed & 3)) % 4;
    return ['props', crop, 49 + variation(w.seed, b.gx, b.gy) % 6];
  }
  if (b.kind === 'fence') return buildingEra(w,b) < 3 ? ['props',6,42] : ['props',7,39];
  if (b.kind === 'storehouse' && buildingEra(w,b) < 3) return ['civic',1,46];
  return landmarks[region][b.kind] ?? civic[b.kind];
}

function ellipse(ctx: Brush, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function paddles(ctx: Brush, left: number, top: number, w: number, h: number, time: number, index: number) {
  ctx.save();
  ctx.translate(left + w * (index === 12 ? .215 : .175), top + h * .79);
  ctx.scale(w * .172, h * .204);
  ctx.rotate(time * .58);
  ellipse(ctx, 0, 0, 1, 1, '#42291be8');
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = '#996235';
    ctx.fillRect(-.058, -.93, .116, .92);
    ctx.fillStyle = '#deb372';
    ctx.fillRect(-.058, -.93, .026, .88);
    ctx.fillRect(-.145, -1.03, .29, .065);
    ctx.rotate(Math.PI / 5);
  }
  ctx.lineWidth = .12;
  ctx.strokeStyle = '#ba8a50';
  ctx.beginPath(); ctx.arc(0, 0, .91, 0, Math.PI * 2); ctx.stroke();
  ellipse(ctx, 0, 0, .19, .19, '#764727');
  ellipse(ctx, -.03, -.04, .115, .115, '#ddb576');
  ctx.restore();
  for (let i = 0; i < 6; i++) {
    const t = (time * 1.8 + i * .43) % 1;
    ellipse(ctx, left + w * (.27 + t * .2), top + h * .98 - Math.sin(t * Math.PI) * (3 + i), 1.1, .65, '#f2fff9af');
  }
}

const millPaint = [
  ['#50362a', '#946045', '#fff2ce', '#976538'],
  ['#233845', '#427577', '#f6ecd6', '#42676a'],
  ['#523029', '#aa5340', '#fce6bb', '#ac5036'],
  ['#34374a', '#5a6682', '#f9e2b4', '#865c36'],
];

// Rotate the canvas around the hub. Cache the whole set of sails as one transparent
// stamp so each frame needs a single blit instead of 40+ rotating rectangles.
function sails(ctx: Brush, style: number) {
  const [, , cloth, rib] = millPaint[style];
  const blades = style === 3 ? 6 : 4;
  const r = [34, 30, 32, 27][style];
  for (let i = 0; i < blades; i++) {
    ctx.rotate(2 * Math.PI / blades);
    ctx.fillStyle = '#553424';
    ctx.fillRect(-.9, -r, 1.8, r + 1);
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.moveTo(.9, -r+1); ctx.lineTo(7, -r+1);
    ctx.lineTo(style ? 4 : 7, -9); ctx.lineTo(.9, -9); ctx.fill();
    ctx.fillStyle = rib;
    if (style) ctx.fillRect(0, -r+2, 7, 2.5);
    for (let j = 0; j <= 6; j++) {
      ctx.fillRect(0, 1-r+(r-10)*j/6, style ? 7 - j*.5 : 7, .6);
    }
    if (!style) ctx.fillRect(6.8, 1-r, .65, r-10);
  }
  ellipse(ctx, 0, 0, 2.9, 2.9, '#623d2a');
  ellipse(ctx, -.25, -.3, 2.1, 2.1, '#f0be79');
}

function windmill(ctx: Brush, width: number, y: number, elapsed: number, scale: number, style: number) {
  ctx.save();
  ctx.translate(-width * .06, y);
  const [shade, highlight] = millPaint[style];
  const brick = ctx.createLinearGradient(-11, 0, 11, 0);
  brick.addColorStop(0, '#e9ad75'); brick.addColorStop(.5, '#c1734b'); brick.addColorStop(1, '#653b34');
  ctx.fillStyle = brick;
  ctx.beginPath(); ctx.moveTo(-8, -1); ctx.lineTo(8, -1);
  ctx.lineTo(12, 16); ctx.lineTo(-12, 16); ctx.fill();
  ctx.fillStyle = '#4e3024'; ctx.fillRect(-1.8, 6, 3.6, 5.6);
  ctx.fillStyle = '#fff0bb'; ctx.fillRect(-1.4, 6.4, 2.8, 4.5);
  ctx.fillStyle = '#6f4932'; ctx.fillRect(-15, 14, 30, 2);
  ctx.fillStyle = '#dfb678'; ctx.fillRect(-15, 14, 30, .7);
  ctx.fillStyle = shade;
  ctx.beginPath(); ctx.moveTo(-12, 0);
  if (style % 2) { ctx.lineTo(0, -14); ctx.lineTo(12, 0); }
  else ctx.quadraticCurveTo(0,-19,12,0);
  ctx.fill();
  ctx.fillStyle = highlight; ctx.beginPath(); ctx.moveTo(-11, -.5);
  if (style % 2) ctx.lineTo(0, -13);
  else ctx.quadraticCurveTo(-5,-10,1,-9);
  ctx.lineTo(0,-.5); ctx.fill();
  ctx.rotate(elapsed * (.41 + style*.035));
  ctx.scale(1 / scale, 1 / scale);
  stamp(ctx, 0, 0, scale, 1, 'mill|' + style, [36,36,72,72], 1, 0, c => sails(c, style));
  ctx.restore();
}

function clock(ctx: Brush, x: number, y: number, r: number, hour: number) {
  ellipse(ctx, x, y, r + 1, r + 1, '#66472e');
  ellipse(ctx, x, y, r, r, '#fff3cf');
  ctx.strokeStyle = '#42302a'; ctx.lineWidth = .95;
  ctx.beginPath();
  for (const [period, length] of [[12, .58], [1, .85]]) {
    const a = hour * Math.PI * 2 / period;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(a) * r * length, y - Math.cos(a) * r * length);
  }
  ctx.stroke();
}

// Window anchors in frame space. Houses light up in different order every dusk.
const windows = [
  [.29, .7], [.39, .74], [.59, .7], [.28, .67], [.27, .51], [.33, .56],
  [.42, .54], [.25, .53], [.24, .53], [.32, .31], [.53, .43], [.2, .51],
  [.41, .43], [.37, .43], [.33, .63], [.35, .46],
];

const shopWindows = [
  [.31,.54], [.80,.75], [.41,.38], [.44,.56], [.52,.56], [.30,.40], [.70,.64], [.60,.45],
  [.51,.68], [.53,.59], [.41,.75], [.47,.53], [.34,.49], [.56,.40], [.45,.39], [.46,.65],
];

const residentialWindows = [
  [.24,.6],[.26,.48],[.31,.50],[.48,.56],[.60,.55],[.38,.54],[.46,.46],[.24,.57],
  [.36,.61],[.30,.55],[.23,.70],[.50,.55],[.74,.58],[.28,.66],[.46,.56],[.39,.63],
];

// Shared by paint, speech and hit-testing so a rooftop pet stays selectable.
export function roofLift(w: WorldState, p: Pet) {
  if (!p.roofId || p.state !== 'nap') return 0;
  const home = w.buildings.find(b => b.id === p.roofId);
  if (!home) return 0;
  const [sheet, i, width] = buildingDesign(w,home);
  const sprite = getSprite(sheet,i);
  const height = sprite ? width * sprite.h / sprite.w : width;
  const t = Math.max(0, Math.min(1, (20 - p.stateTimer) * 1.9, p.stateTimer * 1.9));
  return (height * .76 - Math.min(9,width * .15)) * t * (2 - t);
}

export function drawVillageBuilding(
  ctx: Brush,
  w: WorldState,
  b: Building,
  x: number,
  y: number,
  scale: number,
  light: SampledAtmosphere,
  selected: boolean,
  snowCovered = false,
): boolean {
  const [sheet, index, width] = buildingDesign(w, b);
  const sprite = getSprite(sheet, index);
  if (!sprite) return false;
  const seed = variation(w.seed, b.gx, b.gy);
  const height = width * sprite.h / sprite.w;
  const bottom = Math.min(9, width * .15);
  const top = bottom - height;
  const time = w.elapsed + (seed % 71) * .1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const shadow = Math.min(26, width * .45);
  groundShadow(ctx, light.shadowDx * 8, 2 + light.shadowDy * 4, shadow * 1.6, shadow * .81);
  if (selected) {
    ctx.strokeStyle = '#ffe7a1'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 2, shadow + 5, shadow * .51, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (b.progress < 1) {
    // Reveal courses from the foundation upwards, with a braced timber scaffold.
    const built = Math.max(.12, b.progress);
    const deck = bottom - height * built;
    ctx.drawImage(sprite.image, sprite.x, sprite.y + sprite.h * (1 - built), sprite.w, sprite.h * built,
      -width/2, deck, width, height * built);
    const span = width * .43;
    for (const [ink, thickness] of [['#563423', 1.9], ['#d2a56b', .85]] as const) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      for (const u of [-span, 0, span]) {
        ctx.moveTo(u, deck - 5); ctx.lineTo(u, bottom);
        if (u < span) { ctx.moveTo(u, bottom); ctx.lineTo(u+span, deck); }
      }
      ctx.moveTo(-span-2, deck); ctx.lineTo(span+2, deck);
      ctx.moveTo(-span-2, bottom-3); ctx.lineTo(span+2, bottom-3);
      ctx.stroke();
    }
    const logs = getSprite('props',11);
    if (logs) paint(ctx, logs, span, bottom + 2, 16);
    ctx.fillStyle = '#423022c2'; ctx.fillRect(-12, deck-11, 24, 2.6);
    ctx.fillStyle = '#d5ed81'; ctx.fillRect(-12, deck-11, 24*b.progress, 2.6);
    ctx.restore();
    return true;
  }
  if (houseFacesLeft(w, b)) ctx.scale(-1, 1);
  if (b.kind === 'house' && sheet === 'regions' && b.level >= 4) {
    const wingIdx = index - index % 4 + (seed >> 8 & 1);
    const wing = getSprite('regions', wingIdx);
    if (wing) {
      const wingW = width * (.44 + (seed % 4) * .045);
      paint(ctx, wing, -width * .33, bottom - 3, wingW);
      if (snowCovered) drawSpriteSnowOverlay(ctx, 'regions', wingIdx, wing, 'roof', -width * .33, bottom - 3, wingW);
    }
  }
  if (b.kind === 'windmill' && !b.millDrive) {
    // Only draw the masonry. A separate set of four sails pivots at the hub.
    const crop = Math.round(sprite.h * .69);
    ctx.drawImage(sprite.image, sprite.x, sprite.y + crop, sprite.w, sprite.h - crop,
      -width / 2, bottom - height * .31, width, height * .31);
    const region = district(w, b);
    const style = region === 'valley' ? b.variant % 4
      : region === 'canal' ? 2 : region === 'alpine' ? 1 : region === 'foundry' ? 3 : 1;
    windmill(ctx, width, bottom - height * .31 - 15, time, scale, style);
  } else if (b.kind === 'sky_wonder' && b.level < 3) {
    const ratio = b.level === 1 ? .18 : .62;
    ctx.drawImage(sprite.image, sprite.x, sprite.y + sprite.h * (1 - ratio), sprite.w, sprite.h * ratio,
      -width / 2, bottom - height * ratio, width, height * ratio);
    ellipse(ctx, 0, bottom - height * ratio, width * .46, width * .12, '#ebc578');
    ellipse(ctx, 0, bottom - height * ratio - 1, width * .4, width * .1, '#fff1ce');
  } else {
    paint(ctx, sprite, 0, bottom, width);
    if (snowCovered && b.kind !== 'campfire' && b.kind !== 'fountain' && b.kind !== 'lantern') {
      const snowMode = b.kind === 'farm' ? 'farm' : (b.kind === 'fence' || b.kind === 'memorial') ? 'wall' : 'roof';
      drawSpriteSnowOverlay(ctx, sheet, index, sprite, snowMode, 0, bottom, width, height);
    }
  }
  if (b.kind === 'windmill' && b.millDrive === 'water') paddles(ctx, -width/2, top, width, height, time, index);
  if (b.kind==='farm' && !snowCovered) plot(ctx,w,b,width,bottom);
  if (b.scar) damage(ctx,w,b,width,bottom);
  const yardProps = pickCourtyardProps(w, b, seed);
  for (const yp of yardProps) {
    if (yp.kind==='awning_stall' && b.kind==='market') {
      ctx.save();
      ctx.translate(width*yp.dx,bottom+yp.dy);
      ctx.scale(1,.12+.88*conditions(w).stalls);
      drawCourtyardDetail(ctx,yp.kind,0,0,time,snowCovered,light.nightFactor);
      ctx.restore();
    } else if (yp.kind) {
      drawCourtyardDetail(ctx, yp.kind, width * yp.dx, bottom + yp.dy, time, snowCovered, light.nightFactor);
    } else if (yp.sheet && yp.idx !== undefined) {
      const detail = getSprite(yp.sheet, yp.idx);
      if (detail) paint(ctx, detail, width * yp.dx, bottom + yp.dy, yp.w ?? 15);
    }
  }
  if (b.kind === 'house') {
    const age = Math.max(0, w.dayCount - b.builtDay);
    if (age >= 6 && !snowCovered && seed % 3 !== 0) {
      // Slow growth follows the wall, never the age of the whole world.
      const n = Math.min(13, 2 + Math.floor(age / 3));
      for (let j = 0; j < n; j++) {
        const vx = width * (-.32 + .04*Math.sin(j*.81 + seed));
        const vy = bottom - height * (.12 + .032*j);
        ellipse(ctx, vx, vy, 1.9, 1.2, j % 2 ? '#416334d6' : '#74933eee');
        ellipse(ctx, vx + 1.6, vy - .82, 1.2, .85, '#a2b950de');
      }
    }
    if (bridalFlowers(w,b)) {
      for (let j = -6; j <= 6; j++) {
        const fx = width * j * .048, fy = bottom - height * (.19 + j*j*.003);
        ellipse(ctx, fx, fy, 2.3, 1.9, '#416739');
        ellipse(ctx, fx, fy-.8, 1.75, 1.55, j % 2 ? '#fff2df' : '#e54a60');
        ellipse(ctx, fx-.4, fy-1, .64, .64, '#ffc26e');
      }
    }
  }
  ctx.save();
  ctx.translate(0,bottom);
  drawFacility(ctx,w,b,width,height,snowCovered);
  ctx.restore();
  if (b.kind === 'farm' && !snowCovered && buildingEra(w,b) >= 3) {
    ctx.save();
    ctx.strokeStyle = 'rgba(136, 206, 224, 0.58)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-width * 0.32, bottom + 1);
    ctx.lineTo(width * 0.3, bottom - 3.5);
    ctx.stroke();
    ctx.restore();
  }
  if (b.kind === 'clocktower' && sheet === 'civic') clock(ctx, -width*.045, top+height*.393, width*.092, w.timeOfDay);
  if (b.kind === 'fountain') {
    for (let i = 0; i < 8; i++) {
      const t = (time * 1.2 + i * .29) % 1;
      ellipse(ctx, (i % 2 ? -1 : 1) * t * 9, top + 5 + t * t * 18 - 10 * Math.sin(t * Math.PI), .65, 1, '#cdf6ffcf');
    }
  }
  if (b.kind === 'campfire' || b.burning > 0) {
    for (let i = 0; i < 4; i++) {
      const t = (time * 1.4 + i * .27) % 1;
      ellipse(ctx, 3 * Math.sin(t * 4 + i), -8 - t * 14, 1.65 - t, (1 - t) * 7, i % 2 ? '#ffb62bcc' : '#fff191ad');
    }
  }
  if (b.kind === 'sky_wonder' && b.level >= 3) {
    ctx.save();
    ctx.translate(0, top - 4 + 2 * Math.sin(time));
    ctx.rotate(time * .7);
    ctx.strokeStyle = '#f7db87'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, 0, 12, 4, 0, 0, Math.PI*2); ctx.stroke();
    ellipse(ctx, 0, 0, 3, 3, b.level === 4 ? '#d4ffff' : '#ffe492');
    ctx.restore();
  }
  if (b.kind === 'house' && sheet === 'regions' && index < 4 && b.level >= 3) {
    const px = width * .31, py = top + height * .49;
    ctx.fillStyle = '#785533'; ctx.fillRect(px, py - 3, .65, 8);
    ellipse(ctx, px, py+2, 1.85, 2.65, '#c43c24');
    ellipse(ctx, px-.49, py+2, .78, 2.3, light.nightFactor > .25 ? '#ffbc54' : '#ed6740');
  }
  if (sheet === 'town' && light.nightFactor > .22 && b.kind !== 'apiary') {
    const [wx, wy] = shopWindows[index];
    const px = width * (wx - .5), py = top + height * wy;
    const radius = b.kind === 'theatre' || b.kind === 'town_hall' ? 23 : 15;
    ctx.drawImage(getGlowSprite('warm'), px - radius, py - radius, radius*2, radius*2);
    ellipse(ctx, px, py, 1.6, 2.2, '#ffe4a4');
  } else if (isHouseLit(w, b, light.nightFactor)) {
    const [wx, wy] = sheet === 'homes' ? windows[index] : sheet === 'residences' ? residentialWindows[index] : [.36, .64];
    const px = width * (wx - .5), py = top + height * wy;
    const isAstral = w.tribeId === 'tribe_xingqiong';
    ctx.drawImage(getGlowSprite(isAstral ? 'cool' : 'warm'), px - 10, py - 10, 20, 20);
    ctx.fillStyle = isAstral ? '#e2f6ff' : '#ffefa8';
    ctx.fillRect(px - 1.5, py - 1.8, 1.3, 3.6);
    ctx.fillRect(px + .25, py - 1.8, 1.3, 3.6);
  } else if (
    light.nightFactor > 0.22 &&
    (b.kind === 'market' || b.kind === 'clinic' || b.kind === 'library' || b.kind === 'observatory')
  ) {
    const px = width * 0.1, py = top + height * 0.62;
    const isAstral = w.tribeId === 'tribe_xingqiong';
    ctx.drawImage(getGlowSprite(isAstral ? 'cool' : 'warm'), px - 12, py - 12, 24, 24);
    ctx.fillStyle = isAstral ? '#dcf5ff' : '#fff0b2';
    ctx.fillRect(px - 1.8, py - 1.4, 3.6, 2.8);
  }
  ctx.restore();
  return true;
}
