import { describe, expect, it, vi } from 'vitest';
import { drawVillager } from '../../render/actorVillager';
import * as paint from '../../render/actorPaint';
import { attireFor, eraAttire } from '../../render/eraAttire';
import { createNewWorld } from '../mapGen';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { ERA_METADATA, type EraId } from '../types';

const ages = Object.values(ERA_METADATA).map(meta => meta.id);

describe('七代居民衣装', () => {
  it('keeps personal colours and hairstyles in the save when viewing any era', () => {
    const w = createNewWorld();
    const before = JSON.stringify(w.villagers);
    for (const v of w.villagers) {
      const looks = ages.map(era => attireFor(v,era));
      expect(new Set(looks.map(look => eraAttire[look.era].name)).size).toBe(7);
      expect(new Set(looks.map(look => look.tunic)).size).toBeGreaterThanOrEqual(5);
      for (const look of looks) {
        expect(look.tunic).toMatch(/^#[0-9a-f]{6}$/i);
        expect(look.accentColor).toBe(v.appearance.accentColor);
        expect(look.outfitStyle).toBe(v.appearance.outfitStyle);
      }
    }
    expect(JSON.stringify(w.villagers)).toBe(before);
  });

  it('ties long hair up for work, restores it later and keeps personal accessories', () => {
    const v = createNewWorld().villagers[0];
    v.appearance.hairStyle = 'long_wavy';
    v.appearance.accessory = 'glasses';
    expect(ages.map(era => attireFor(v,era).hairStyle)).toEqual([
      'long_wavy','ponytail','long_wavy','bun','bun','ponytail','long_wavy',
    ]);
    expect(attireFor(v,1).accessory).toBe('none');
    expect(attireFor(v,3).accessory).toBe('glasses');
    v.stage = 'child';
    v.appearance.hairStyle = 'twin_buns';
    expect(ages.every(era => attireFor(v,era).hairStyle === 'twin_buns')).toBe(true);
  });

  it('shortens working clothes and children’s hems without changing an adult’s saved style', () => {
    const v = createNewWorld().villagers[0];
    v.role = 'scholar';
    const original = attireFor(v,7);
    expect(original.shortCut).toBe(false);
    expect(attireFor({ ...v, role: 'builder' },7).shortCut).toBe(true);
    expect(attireFor({ ...v, stage: 'child' },7).shortCut).toBe(true);
    expect(attireFor(v,7)).toEqual(original);
  });

  it('keeps ceremonial dress separate from work clothes', () => {
    const v = createNewWorld().villagers[0];
    for (const role of ['bride','groom'] as const) {
      for (const era of ages) expect(attireFor(v,era,role)).toEqual(attireFor(v,1,role));
    }
    expect(attireFor(v,7,'bride').tunic).not.toBe(attireFor(v,7,'groom').tunic);
  });

  it('immediately dresses a restored resident in the host island style', () => {
    const world = createNewWorld();
    world.era = 7;
    const v = world.villagers[0];
    const restored = hydrateWorldFromJson(serializeWorld(world))!;
    expect(restored.era).toBe(7);
    expect(attireFor(restored.villagers[0],restored.era)).toEqual(attireFor(v,7));
    expect(attireFor(restored.villagers[0],1)).toEqual(attireFor(v,1));
  });

  it('separates action strips by era, but reuses the same outfit across positions', () => {
    const v = createNewWorld().villagers[0];
    const stamp = vi.spyOn(paint,'stamp').mockImplementation(() => {});
    try {
      const draw = (era: EraId, x: number) => {
        drawVillager({} as paint.Brush, v, x, 3, 1, false, era);
        return stamp.mock.calls.at(-1)![5];
      };
      expect(new Set(ages.map(era => draw(era,1))).size).toBe(7);
      expect(draw(2,0)).toBe(draw(2,128));
    } finally {
      stamp.mockRestore();
    }
  });
});
