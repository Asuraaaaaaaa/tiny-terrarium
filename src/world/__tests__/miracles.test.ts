import { describe, expect, it } from 'vitest';
import { createNewWorld } from '../mapGen';
import { advanceMiracle, miracleMenu, triggerQuickMiracle } from '../miracles';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { DEFAULT_TRIBE_BLUEPRINTS } from '../realm';
import { capacity } from '../resources';
import { createShowcase } from '../showcase';
import { stepWorld } from '../simulation';

const village = () => createNewWorld('meadow', 'fixed', 190);

describe('快捷神迹', () => {
  it('keeps the five native commands stable while adapting the festival to the tribe', () => {
    const w = village();
    const names = DEFAULT_TRIBE_BLUEPRINTS.map(({ id }) => {
      w.tribeId = id;
      const menu = miracleMenu(w);
      expect(menu.map(m => m.id)).toEqual(['fireworks', 'heal', 'rain', 'bless', 'meteor']);
      return menu[0].title;
    });
    expect(new Set(names).size).toBe(5);
    w.tribeId = 'new_tribe';
    expect(miracleMenu(w)[0].title).toContain('花灯焰会');
  });

  it('celebrates with idle residents and leaves deliveries and patients alone', () => {
    const w = village();
    const [a, b, c] = w.villagers;
    Object.assign(a, { mood: 92, task: 'idle', path: [] });
    Object.assign(b, { mood: 42, task: 'deliver', carrying: { type: 'wood', amount: 2 } });
    Object.assign(c, { mood: 50, illness: 'cold' });
    triggerQuickMiracle(w, 'fireworks');
    expect(a).toMatchObject({ mood: 100, task: 'celebrate' });
    expect(b).toMatchObject({ mood: 54, task: 'deliver', carrying: { type: 'wood', amount: 2 } });
    expect(c.mood).toBe(50);
    expect(w.fireworks).toHaveLength(0);
    expect(w.villagers.some(v => v.diary[0]?.includes('灯笼'))).toBe(true);
  });

  it('reaches the patient first, then the clinic, and lets beasts retreat', () => {
    const { activeWorld: w } = createShowcase('qinglan');
    const a = w.villagers[0];
    Object.assign(a, { illness: 'injured', health: 35 });
    w.beasts.push({ id: 'wolf', kind: 'wolf', gx: 16, gy: 19, vx: 0, vy: 0, hp: 2, state: 'raid', timer: 15, phase: 0 });
    triggerQuickMiracle(w, 'heal');
    expect(w.miracle).toMatchObject({ gx: a.gx, gy: a.gy });
    expect(a).toMatchObject({ illness: 'none', health: 73 });
    expect(a.diary[0]).toContain('白鹿');
    expect(w.beasts[0].state).toBe('flee');
    expect(w.chronicle[0].text).toContain('1 位居民康复，1 只野兽');
    triggerQuickMiracle(w, 'heal');
    const clinic = w.buildings.find(b => b.kind === 'clinic')!;
    expect(w.miracle).toMatchObject({ gx: clinic.gx, gy: clinic.gy });
  });

  it('puts out local fires in snow, clears a blizzard and brings back the daytime rainbow', () => {
    const w = village();
    w.villagers = [];
    w.buildings = [];
    w.season = 'winter';
    w.weather = 'clear';
    w.timeOfDay = 12;
    const tree = w.tiles.find(t => t.unlocked && t.resource?.type === 'tree')!.resource!;
    tree.burning = 17;
    const version = w.terrainVersion;
    expect(miracleMenu(w)[2].title).toContain('瑞雪');
    triggerQuickMiracle(w, 'rain');
    expect(w.miracle).toMatchObject({ sky: 'snow', duration: 6 });
    expect(tree.burning).toBe(0);
    expect(w.terrainVersion).toBe(version + 1);
    w.weather = 'blizzard';
    expect(miracleMenu(w)[2].title).toContain('初霁');
    triggerQuickMiracle(w, 'rain');
    expect(w.weather).toBe('clear');
    expect(w.rainbowTimer).toBe(0);
    w.season = 'summer';
    w.biome = 'alpine';
    expect(miracleMenu(w)[2].title).toContain('瑞雪');
    w.biome = 'meadow';
    expect(miracleMenu(w)[2].title).toContain('甘霖');
    triggerQuickMiracle(w, 'rain');
    expect(w.weather).toBe('rain');
    triggerQuickMiracle(w, 'rain');
    expect(w.rainbowTimer).toBeGreaterThan(0);
    triggerQuickMiracle(w, 'rain');
    expect(w.rainbowTimer).toBe(0);
  });

  it('delivers to the storehouse and records only what fitted', () => {
    const { activeWorld: w } = createShowcase('chitong');
    const store = w.buildings.find(b => b.kind === 'storehouse')!;
    Object.assign(w.resources, capacity, { food: capacity.food - 1, herbs: 0 });
    triggerQuickMiracle(w, 'bless');
    expect(w.miracle).toMatchObject({ gx: store.gx, gy: store.gy });
    expect(w.chronicle.find(e => e.text.startsWith('金穗归仓'))?.text).toBe('金穗归仓，粮食 +1、草药 +6。');
    expect(w.resources.food).toBeLessThanOrEqual(capacity.food);
  });

  it('requires a finished observatory at night for the relic and honours storage limits', () => {
    const { activeWorld: w } = createShowcase('xingqiong');
    const tower = w.buildings.find(b => b.kind === 'observatory')!;
    w.resources.crystal = capacity.crystal - 1;
    w.timeOfDay = 12;
    triggerQuickMiracle(w, 'meteor');
    expect(w.miracle).toMatchObject({ gx: tower.gx, gy: tower.gy });
    expect(w.resources.crystal).toBe(capacity.crystal);
    expect(w.chronicle[0].text).toContain('水晶 +1');
    tower.progress = .8;
    w.timeOfDay = 21;
    triggerQuickMiracle(w, 'meteor');
    expect(w.relics).toHaveLength(0);
    tower.progress = 1;
    triggerQuickMiracle(w, 'meteor');
    triggerQuickMiracle(w, 'meteor');
    expect(w.relics.map(r => r.catalogId)).toEqual(['star_iron_shard']);
    expect(w.resources.crystal).toBe(capacity.crystal);
    expect(w.shake).toBe(0);
  });

  it('plays one scene in real time and saves the outcome without replaying it', () => {
    const w = village();
    w.resources.crystal = 0;
    triggerQuickMiracle(w, 'meteor');
    stepWorld(w, .05, 4);
    expect(w.miracle?.age).toBeCloseTo(.05);
    triggerQuickMiracle(w, 'fireworks');
    expect(w.miracle).toMatchObject({ kind: 'fireworks', age: 0, duration: 8 });
    const raw = serializeWorld(w);
    expect(JSON.parse(raw)).not.toHaveProperty('miracle');
    const saved = hydrateWorldFromJson(raw)!;
    expect(saved.resources.crystal).toBe(2);
    expect(saved.miracle).toBeUndefined();
    advanceMiracle(w, 8);
    expect(w.miracle).toBeUndefined();
    expect(w.resources.crystal).toBe(2);
  });
});
