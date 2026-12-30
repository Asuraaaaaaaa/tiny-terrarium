import { assert, describe, expect, it } from 'vitest';
import { createBottleBlob, parseBottleText, renameVillagerAndLinks } from '../bottle';
import { startFuneralCeremony, startWeddingCeremony, updateCeremonies } from '../ceremonies';
import { buildRiverBridge, evaluateEraProgress, planNextCivilizationStep } from '../civilization';
import { generateCommunityGossip, likeCommunityNews, runNeighborhoodAwards } from '../communityNews';
import { maybeSpawnDilemma, resolveDilemma } from '../dilemmas';
import { completeHobbySession, startCommunityEvent } from '../eventsAndHobbies';
import { createNewWorld, tileAt } from '../mapGen';
import { simulateOfflineProgress } from '../offlineSim';
import { findPath } from '../pathfinding';
import { hydrateWorldFromJson, serializeWorld } from '../persistence';
import { petAnimalByUser, spawnStrayPet } from '../pets';
import {
  discoverRelic,
  markAllPostcardsRead,
  RELIC_CATALOG,
  replyToPostcard,
  sendPostcardFromWorld,
} from '../postoffice';
import {
  createFreshRealm,
  discoverNewTribeInRealm,
  hydrateRealmFromJson,
  serializeRealm,
  switchActiveTribeInRealm,
} from '../realm';
import { applyWorldTool, stepWorld, triggerQuickMiracle } from '../simulation';
import {
  advanceDayAndSeason,
  igniteForestFire,
  infectRandomVillager,
  spawnMerchantShip,
  spawnWildBeast,
} from '../storyteller';

describe('Tiny Terrarium v3.0 — Living Archipelago, Crisis & 7-Era Evolution', () => {
  it('generates a 42x42 single-tribe archipelago starting on heartland island', () => {
    const world = createNewWorld('meadow', 'cycle', 42);
    expect(world.tiles).toHaveLength(42 * 42);
    expect(world.unlockedZones).toEqual(['heartland']);
    expect(world.tiles.some((t) => t.zone === 'sky_isle' && !t.unlocked)).toBe(true);
    expect(world.villagers).toHaveLength(5);
    expect(world.buildings.length).toBeGreaterThanOrEqual(2);
  });

  it('expands across river bridges, evolves through all 7 eras to Lv.6 Steam Lofts & Floating Sky Wonder', () => {
    const world = createNewWorld('meadow', 'cycle', 2026);
    world.resources = { wood: 180, stone: 180, food: 180, herbs: 60, crystal: 30 };

    for (let cycle = 0; cycle < 55; cycle++) {
      planNextCivilizationStep(world);
      for (const b of world.buildings) {
        if (b.progress < 1) {
          b.progress = 1;
          b.level = b.targetLevel;
          if (!b.builtBy.includes('阿木')) b.builtBy.push('阿木');
        }
      }
      evaluateEraProgress(world);
      world.resources.wood += 45;
      world.resources.stone += 45;
      world.resources.food += 35;
      world.resources.herbs += 8;
      world.resources.crystal += 4;
    }

    expect(world.era).toBe(7);
    expect(world.unlockedZones).toContain('east_farmland');
    expect(world.unlockedZones).toContain('north_highland');
    expect(world.unlockedZones).toContain('south_harbor');
    expect(world.unlockedZones).toContain('sky_isle');
    expect(world.buildings.some((b) => b.kind === 'house' && b.level === 6)).toBe(true);
    expect(world.buildings.some((b) => b.kind === 'steam_works')).toBe(true);
    expect(world.buildings.some((b) => b.kind === 'balloon_port')).toBe(true);
    expect(world.buildings.some((b) => b.kind === 'sky_wonder' && b.level >= 3)).toBe(true);
    expect(world.skyCrafts.length).toBeGreaterThan(0);
  });

  it('handles crises dynamically: illness -> clinic/healing, beasts -> watchtower, forest fire, and merchant ships', () => {
    const world = createNewWorld('meadow', 'cycle', 777);
    expect(infectRandomVillager(world, 'cold')).toBe(true);
    expect(world.villagers.some((v) => v.illness === 'cold')).toBe(true);

    // Demand-driven AI prioritizes clinic when someone is sick!
    world.resources.wood = 40;
    planNextCivilizationStep(world);
    expect(world.buildings.some((b) => b.kind === 'clinic')).toBe(true);

    // Beasts & forest fire
    expect(spawnWildBeast(world, 'wolf')).toBe(true);
    expect(world.beasts.length).toBe(1);
    expect(igniteForestFire(world)).toBe(true);

    // Heal blessing cures & repels beasts
    const sick = world.villagers.find((v) => v.illness !== 'none')!;
    applyWorldTool(world, 'heal_bless', Math.round(sick.gx), Math.round(sick.gy));
    expect(sick.illness).toBe('none');

    // Merchant ship docking when dock is built
    const waterAdj = world.tiles.find(
      (t) =>
        t.unlocked &&
        t.terrain === 'sand' &&
        !t.buildingId &&
        world.tiles.some((w) => w.terrain === 'water' && Math.hypot(w.gx - t.gx, w.gy - t.gy) <= 1.5),
    )!;
    world.buildings.push({
      id: 'test_dock',
      kind: 'dock',
      gx: waterAdj.gx,
      gy: waterAdj.gy,
      level: 1,
      targetLevel: 1,
      progress: 1,
      variant: 0,
      builtDay: 1,
      builtBy: ['阿木'],
      burning: 0,
      smokePhase: 0,
    });
    expect(spawnMerchantShip(world)).toBe(true);
    expect(world.merchantShip).not.toBeNull();
  });

  it('cycles seasons, ages villagers to silver-haired elders, erects memorials on passing, and never goes extinct', () => {
    const world = createNewWorld('meadow', 'cycle', 999);
    world.lifePace = 'rapid';
    world.resources.food = 200;
    const seasonsSeen = new Set<string>([world.season]);

    for (let d = 0; d < 45; d++) {
      advanceDayAndSeason(world);
      seasonsSeen.add(world.season);
    }

    expect(seasonsSeen.size).toBe(4); // spring, summer, autumn, winter!
    expect(world.deceasedCount).toBeGreaterThan(0);
    expect(world.buildings.some((b) => b.kind === 'memorial')).toBe(true);
    expect(world.villagers.length).toBeGreaterThanOrEqual(2); // anti-extinction safeguard
  });

  it('survives 600 continuous simulation ticks, multi-island bridge pathing, JSON persistence & offline catch-up with zero NaNs', () => {
    const world = createNewWorld('sakura', 'cycle', 314);
    expect(buildRiverBridge(world, 'east')).toBe(true);
    expect(buildRiverBridge(world, 'south')).toBe(true);
    const eastPath = findPath(world, 17, 19, 30, 19);
    expect(eastPath.length).toBeGreaterThan(6);
    const southPath = findPath(world, 17, 19, 18, 35);
    expect(southPath.length).toBeGreaterThan(8);

    for (let i = 0; i < 600; i++) {
      stepWorld(world, 0.06, 2);
    }
    for (const v of world.villagers) {
      expect(Number.isFinite(v.gx)).toBe(true);
      expect(Number.isFinite(v.gy)).toBe(true);
    }

    const raw = serializeWorld(world);
    const restored = hydrateWorldFromJson(raw);
    expect(restored).not.toBeNull();
    restored!.lastSavedAt = Date.now() - 5 * 60 * 60 * 1000;
    const report = simulateOfflineProgress(restored!, Date.now());
    expect(report).not.toBeNull();
    expect(report!.summaryLines.length).toBeGreaterThan(0);
  });

  it('supports dilemmas, architectural style persistence, and Pomodoro focus fireworks completion', () => {
    const world = createNewWorld('meadow', 'cycle', 520);
    world.era = 3;
    world.resources.food = 40;

    // Spawn & resolve a resident dilemma
    const d = maybeSpawnDilemma(world);
    expect(d).not.toBeNull();
    expect(world.pendingDilemma?.options.length).toBeGreaterThanOrEqual(2);
    resolveDilemma(world, d!.options[0].id, false);
    expect(world.pendingDilemma).toBeNull();

    // Auto-resolve fallback when user ignores a dilemma
    const d2 = maybeSpawnDilemma(world);
    expect(d2).not.toBeNull();
    world.pendingDilemma!.ttl = 0.02;
    stepWorld(world, 0.05, 1);
    expect(world.pendingDilemma).toBeNull();

    // Pomodoro timer completes and launches celebration fireworks!
    world.pomodoro.active = true;
    world.pomodoro.remainingSec = 0.02;
    stepWorld(world, 0.05, 1);
    expect(world.pomodoro.active).toBe(false);
    expect(world.pomodoro.completedCount).toBe(1);
    expect(world.fireworks.length).toBe(5);

    // Architectural style persists cleanly
    world.archStyle = 'oriental';
    const restored = hydrateWorldFromJson(serializeWorld(world));
    expect(restored?.archStyle).toBe('oriental');
    expect(restored?.pomodoro.completedCount).toBe(1);
  });

  it('supports gardener road/bridge/park tools, villager renaming, history trends, and .terrarium bottle export/import', async () => {
    const world = createNewWorld('meadow', 'cycle', 888);

    // Gardener builds cobblestone road and hand-builds a stone bridge over river
    const grass = world.tiles.find((t) => t.unlocked && t.terrain === 'grass' && !t.buildingId && !t.protectedPark)!;
    applyWorldTool(world, 'pave_road', grass.gx, grass.gy);
    expect(tileAt(world, grass.gx, grass.gy)?.roadLevel).toBe(2);

    const water = world.tiles.find((t) => t.unlocked && t.terrain === 'water' && !t.bridge)!;
    applyWorldTool(world, 'pave_road', water.gx, water.gy);
    expect(tileAt(world, water.gx, water.gy)?.bridge).toBe(true);
    expect(tileAt(world, water.gx, water.gy)?.bridgeMaterial).toBe('stone');

    // Gardener creates a protected flower park
    const parkGrass = world.tiles.find((t) => t.unlocked && t.terrain === 'grass' && !t.buildingId && t.roadLevel === 0)!;
    applyWorldTool(world, 'garden_park', parkGrass.gx, parkGrass.gy);
    expect(tileAt(world, parkGrass.gx, parkGrass.gy)?.protectedPark).toBe(true);

    // Rename villager with honor title and propagate links
    const v0 = world.villagers[0];
    const v1 = world.villagers[1];
    v1.friends.push(v0.name);
    expect(renameVillagerAndLinks(world, v0.id, '星辰架构师', '初代传奇')).toBe(true);
    expect(v0.name).toBe('星辰架构师');
    expect(v0.honorTitle).toBe('初代传奇');
    expect(v1.friends).toContain('星辰架构师');

    // History tracking
    advanceDayAndSeason(world);
    expect(world.history.length).toBeGreaterThanOrEqual(2);

    // Export & import .terrarium bottle
    const blob = createBottleBlob(world, '阿修罗的微境');
    const text = await blob.text();
    const parsed = parseBottleText(text);
    expect(parsed).not.toBeNull();
    expect(parsed!.townName).toBe('阿修罗的微境');
    expect(parsed!.world.villagers.some((m) => m.name === '星辰架构师' && m.honorTitle === '初代传奇')).toBe(true);
  });

  it('runs community gossip, neighborhood awards, stray pet adoption, and 1500-frame memory-bounded endurance', () => {
    const world = createNewWorld('meadow', 'cycle', 2027);
    expect(world.pets.length).toBeGreaterThanOrEqual(3);

    // Community gossip, neighborhood award & like boost
    const gossip = generateCommunityGossip(world);
    expect(gossip).not.toBeNull();
    const award = runNeighborhoodAwards(world);
    expect(award.category).toBe('award');
    const likesBefore = award.likes;
    expect(likeCommunityNews(world, award.id)).toBe(true);
    expect(award.likes).toBe(likesBefore + 1);

    // Stray pet spawned & adopted via petting affection
    const stray = spawnStrayPet(world, 'cat', 17, 19)!;
    expect(stray.status).toBe('stray');
    petAnimalByUser(world, stray);
    petAnimalByUser(world, stray);
    petAnimalByUser(world, stray);
    expect(stray.status).toBe('adopted');
    expect(stray.ownerName).not.toBeNull();

    // 1500-frame endurance stress test verifying bounded collections & zero NaNs
    for (let i = 0; i < 1500; i++) {
      stepWorld(world, 0.06, 2);
    }
    expect(world.particles.length).toBeLessThanOrEqual(280);
    expect(world.communityNews.length).toBeLessThanOrEqual(60);
    expect(world.chronicle.length).toBeLessThanOrEqual(160);
    expect(world.history.length).toBeLessThanOrEqual(45);
    expect(world.pets.length).toBeLessThanOrEqual(12);
    for (const p of world.pets) {
      expect(Number.isFinite(p.gx)).toBe(true);
      expect(Number.isFinite(p.gy)).toBe(true);
    }

    // Full persistence roundtrip preserves pets & community news
    const restored = hydrateWorldFromJson(serializeWorld(world));
    expect(restored?.pets.length).toBe(world.pets.length);
    expect(restored?.communityNews.length).toBe(world.communityNews.length);
  });

  it('supports hobbies, community nightlife events, post office replies, curio museum, rainbows/aurora & 2000-frame stability', () => {
    const world = createNewWorld('meadow', 'cycle', 909);

    // 1. Every villager starts with a valid hobby and completes a hobby session cleanly
    for (const v of world.villagers) {
      expect(v.hobby).toBeTruthy();
    }
    completeHobbySession(world, world.villagers[0]);

    // 2. Community nightlife event starts & populates world.activeEvent
    const evt = startCommunityEvent(world, 'outdoor_cinema');
    expect(evt).not.toBeNull();
    expect(world.activeEvent?.kind).toBe('outdoor_cinema');

    // 3. Post Office postcards, unread counter, reply gifts & Curio Museum deduplication
    expect(world.postcards.length).toBeGreaterThanOrEqual(1);
    const newCard = sendPostcardFromWorld(world);
    expect(newCard).not.toBeNull();
    expect(newCard?.read).toBe(false);

    const replied = replyToPostcard(world, newCard!.id, 'starlight');
    expect(replied).toBe(true);
    expect(newCard?.repliedGift).toBe('starlight');
    // Replying twice to same postcard is safely ignored
    expect(replyToPostcard(world, newCard!.id, 'pastry')).toBe(false);
    markAllPostcardsRead(world);
    expect(world.postcards.every((p) => p.read)).toBe(true);

    const relic1 = discoverRelic(world, { catalogId: 'aurora_prism' });
    expect(relic1?.catalogId).toBe('aurora_prism');
    expect(discoverRelic(world, { catalogId: 'aurora_prism' })).toBeNull();

    // 4. Daytime rain -> clear miracle triggers double rainbow; winter night builds aurora glow
    world.season = 'spring';
    world.timeOfDay = 11;
    world.weather = 'rain';
    triggerQuickMiracle(world, 'rain');
    expect(world.rainbowTimer).toBeGreaterThan(20);

    world.season = 'winter';
    world.timeOfDay = 23;
    world.weather = 'clear';
    for (let i = 0; i < 40; i++) stepWorld(world, 0.08, 1);
    expect(world.auroraIntensity).toBeGreaterThan(0.5);

    // 5. 2000-frame stress test verifying strict memory bounds & zero NaNs
    for (let i = 0; i < 2000; i++) {
      stepWorld(world, 0.06, 2);
    }
    expect(world.particles.length).toBeLessThanOrEqual(280);
    expect(world.communityNews.length).toBeLessThanOrEqual(60);
    expect(world.postcards.length).toBeLessThanOrEqual(36);
    expect(world.relics.length).toBeLessThanOrEqual(RELIC_CATALOG.length);
    expect(world.chronicle.length).toBeLessThanOrEqual(160);
    expect(world.pets.length).toBeLessThanOrEqual(12);
    for (const v of world.villagers) {
      expect(Number.isFinite(v.gx)).toBe(true);
      expect(Number.isFinite(v.gy)).toBe(true);
    }

    // 6. Legacy v3 save migration (without hobby/postcards/relics) hydrates gracefully
    const serialized = JSON.parse(serializeWorld(world)) as Record<string, unknown>;
    delete serialized.postcards;
    delete serialized.relics;
    for (const v of serialized.villagers as Array<Record<string, unknown>>) {
      delete v.hobby;
    }
    const migrated = hydrateWorldFromJson(JSON.stringify(serialized));
    expect(migrated).not.toBeNull();
    expect(migrated!.postcards.length).toBeGreaterThanOrEqual(1);
    expect(migrated!.villagers.every((v) => Boolean(v.hobby))).toBe(true);

    // 7. Full roundtrip preserves postcards & discovered relics
    const roundtrip = hydrateWorldFromJson(serializeWorld(world));
    expect(roundtrip?.postcards.length).toBe(world.postcards.length);
    expect(roundtrip?.relics.length).toBe(world.relics.length);
  });

  it('runs distinct villager appearances, wedding & funeral life-cycle ceremonies, and multi-tribe persistence', () => {
    const world = createNewWorld('meadow', 'cycle', 1234);

    // 1. Villagers have rich diverse appearance genes (hair/outfit/accessories)
    const hairSet = new Set(world.villagers.map((v) => v.appearance.hairStyle));
    const outfitSet = new Set(world.villagers.map((v) => v.appearance.outfitStyle));
    expect(hairSet.size).toBeGreaterThanOrEqual(3);
    expect(outfitSet.size).toBeGreaterThanOrEqual(3);

    // 2. Romantic wedding ceremony spawns floral arch & moves couple into attend_ceremony
    const [a, b] = world.villagers;
    const wed = startWeddingCeremony(world, a, b);
    assert(wed);
    expect(wed.kind).toBe('wedding');
    expect(world.ceremonies.some((c) => c.id === wed.id)).toBe(true);
    expect(a.task).toBe('attend_ceremony');
    expect(b.task).toBe('attend_ceremony');

    // 3. Funeral farewell ceremony completes and erects a permanent memorial stone
    const memorialsBefore = world.buildings.filter((bld) => bld.kind === 'memorial').length;
    const fun = startFuneralCeremony(world, world.villagers[2], 'age', '测试墓志铭');
    assert(fun);
    expect(fun.kind).toBe('funeral');
    updateCeremonies(world, 30);
    expect(world.ceremonies.some((c) => c.id === fun.id)).toBe(false);
    const memorialsAfter = world.buildings.filter((bld) => bld.kind === 'memorial').length;
    expect(memorialsAfter).toBeGreaterThanOrEqual(memorialsBefore + 1);

    // 4. Multi-tribe Realm atlas: 5 independent fantasy 42x42 worlds, seamless switching, discovery & legacy v3 migration
    const { realm, activeWorld } = createFreshRealm('cycle');
    expect(realm.tribes).toHaveLength(5);
    expect(activeWorld.tribeId).toBe('tribe_qinglan');
    const biomes = new Set(realm.tribes.map((t) => t.biome));
    expect(biomes.size).toBeGreaterThanOrEqual(3);

    // Switch to another completely independent tribe world
    const switched = switchActiveTribeInRealm(realm, activeWorld, realm.tribes[1].id);
    expect(switched).not.toBeNull();
    expect(switched!.world.tribeId).toBe(realm.tribes[1].id);
    expect(switched!.world.seed).not.toBe(activeWorld.seed);

    // Discover a brand-new 6th tribe outward in the world atlas
    const discovered = discoverNewTribeInRealm(switched!.realm, 'cycle');
    expect(discovered).not.toBeNull();
    expect(switched!.realm.tribes).toHaveLength(6);

    // Full v4 realm persistence roundtrip
    const restoredRealm = hydrateRealmFromJson(serializeRealm(switched!.realm, switched!.world));
    expect(restoredRealm?.realm.tribes).toHaveLength(6);
    expect(restoredRealm?.activeWorld.tribeId).toBe(switched!.world.tribeId);

    // Legacy v3 single-world save seamlessly migrates into Tribe #1 + 4 neighboring tribes!
    const migratedFromV3 = hydrateRealmFromJson(serializeWorld(world));
    expect(migratedFromV3?.realm.tribes).toHaveLength(5);
    expect(migratedFromV3?.activeWorld.seed).toBe(world.seed);
  });
});
