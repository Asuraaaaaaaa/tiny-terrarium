import type { AccessoryKind, EraId, HairStyle, Villager } from '../world/types';

export type Wedding = 'none' | 'bride' | 'groom';

export const eraAttire = {
  1: { name: '荒野短褐', detail: '毛皮搭肩，粗绳束腰，短衣下摆留着不齐的裁边。' },
  2: { name: '麦穗麻衣', detail: '本色麻布罩衣，系上染布腰带，换穿轻便布鞋。' },
  3: { name: '市镇常服', detail: '衣料染上各家的颜色，配上皮革腰带与长靴。' },
  4: { name: '花灯锦衣', detail: '锦缎交领，腰间垂下流苏，衣摆绣着金边。' },
  5: { name: '书院长衫', detail: '深色长衫配浅色披领，腰侧悬着一册小书。' },
  6: { name: '黄铜风衣', detail: '双排扣风衣，配上黄铜肩甲和一只链式怀表。' },
  7: { name: '星轨华裳', detail: '星纹披风随步伐起伏，水晶映着金色星轨。' },
} as const satisfies Record<EraId, { name: string; detail: string }>;

// Re-style the resident's own hair. A ponytail, loose locks and an updo
// share a length. Short cuts, children's twin buns and curls keep their outline.
function hairForEra(base: HairStyle, era: EraId): HairStyle {
  if (base !== 'long_wavy' && base !== 'bun' && base !== 'ponytail') return base;
  switch (era) {
    case 1: case 7: return 'long_wavy';
    case 2: case 6: return 'ponytail';
    case 4: case 5: return 'bun';
    case 3: return base;
  }
}

// Keep a hex result so the painter can shade both sides of the same cloth.
function dye(hex: string, pigment: number, amount: number) {
  const base = parseInt(hex.slice(1), 16);
  const mix = (shift: number) =>
    Math.round(((base >> shift) & 255) * (1 - amount) + ((pigment >> shift) & 255) * amount);
  return '#' + ((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, '0');
}

// Only derive this on a strip miss (or for a portrait). Never rewrite saved
// appearance, so villagers can travel between islands without losing identity.
export function attireFor(v: Villager, worldEra: EraId, wedding: Wedding = 'none') {
  const { hairStyle, accentColor, outfitStyle, accessory } = v.appearance;
  const base = v.tunicColor;
  const formal = wedding !== 'none';
  // Ceremonial dress uses the classic tailored cut and boots in every era.
  const era = formal ? 3 : worldEra;
  const ornament: AccessoryKind = era < 3 && (accessory === 'beret' || accessory === 'glasses') ? 'none' : accessory;
  const tunic = formal ? (wedding === 'bride' ? '#fff4e6' : '#2b3547')
    : era === 1 ? dye(base, 0x905631, .68)
    : era === 2 ? dye(base, 0xe8ce94, .54)
    : era === 5 ? dye(base, 0x163857, .53)
    : era === 6 ? dye(base, 0x392534, .39)
    : era === 7 ? dye(base, 0x382681, .46)
    : base;
  const shortCut = v.stage === 'child' || v.role === 'builder' || v.role === 'miner' ||
    v.role === 'guard' || v.role === 'lumberjack' || v.role === 'engineer';
  const sleeves = formal ? tunic : era === 1 ? v.skinColor : era === 2 ? '#f5dfb5'
    : era === 5 ? '#e8ede5' : era === 6 ? '#443443' : era === 7 ? '#b4eaef'
    : ['apron','vest','overalls'].includes(outfitStyle) ? '#f3dfbd' : tunic;
  const trousers = formal || era >= 5 ? '#252738' : era === 1 ? '#855131'
    : era === 2 ? '#73614a' : outfitStyle === 'overalls' ? '#3e5363' : '#634b37';
  return {
    era, wedding, tunic, sleeves, trousers, accentColor, outfitStyle, shortCut,
    hairStyle: formal ? hairStyle : hairForEra(hairStyle, era),
    accessory: ornament,
  };
}

export type Attire = ReturnType<typeof attireFor>;
