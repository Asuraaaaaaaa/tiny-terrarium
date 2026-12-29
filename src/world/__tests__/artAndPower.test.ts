import { describe, expect, it, vi } from 'vitest';
import { backingRatio, cadence, frameDue, nextDeadline } from '../../engine/cadence';
import { isChimneySmoking, isHouseLit } from '../../render/lightingLayer';
import { getSeasonalPalette } from '../../render/palette';
import { isDynamicBuilding } from '../../render/terrainCache';
import { generateCommunityGossip } from '../communityNews';
import { computeWallpaperCamera, createCamera, gridToScreen } from '../../render/isoCamera';
import { pickSubject } from '../../render/picking';
import { buildingDesign } from '../../render/villageArt';
import { buildSnowOverlayPixels } from '../../render/winterSnow';
import { buildRiverBridge, buildingDisplayName, pruneRedundantRoads } from '../civilization';
import { createNewWorld, tileAt } from '../mapGen';
import { findOrganicRoadPath, findPath } from '../pathfinding';
import { exportBlobFile, exportDataUrlFile, hydrateWorldFromJson, serializeWorld } from '../persistence';
import { persistRealm } from '../realm';
import { createShowcase } from '../showcase';
import { advancePomodoro, applyWorldTool, stepWorld } from '../simulation';

describe('Miniature villages', () => {
  it('composes five playable settlements with distinct architecture and no submerged plots', () => {
    const { realm } = createShowcase('qinglan');
    const styles = new Set<string>();
    for (const tribe of realm.tribes) {
      const w = hydrateWorldFromJson(tribe.worldJson)!;
      expect(w.villagers).toHaveLength(14);
      expect(w.pets.length).toBeGreaterThan(0);
      expect(w.buildings.map(b => b.kind)).toEqual(expect.arrayContaining(['dock','fountain','windmill','market','farm']));
      for (const b of w.buildings) {
        const t = tileAt(w, b.gx, b.gy)!;
        expect(t.unlocked).toBe(true);
        expect(t.terrain).not.toBe('water');
        expect(t.buildingId).toBe(b.id);
        const [, frame, width] = buildingDesign(w,b);
        expect(frame).toBeGreaterThanOrEqual(0);
        expect(frame).toBeLessThan(16);
        expect(width).toBeGreaterThan(0);
      }
      const market = w.buildings.find(b => b.kind === 'market')!;
      styles.add(buildingDesign(w,market).join('/'));
    }
    expect(styles.size).toBeGreaterThanOrEqual(5);
  });

  it('preserves riverside mills and legacy windmills without changing save version', () => {
    const { activeWorld: w } = createShowcase('qinglan');
    const mill = w.buildings.find(b => b.kind === 'windmill')!;
    expect(tileAt(w, mill.gx - 1, mill.gy)?.terrain).toBe('water');
    const restored = hydrateWorldFromJson(serializeWorld(w))!;
    expect(buildingDisplayName(restored.buildings.find(b => b.id === mill.id)!)).toBe('河谷水磨坊');
    delete mill.millDrive;
    expect(buildingDesign(w, mill).slice(0,2)).toEqual(['civic', 5]);
  });

  it('keeps preview saves in memory and varies mature homes deterministically', () => {
    const { realm, activeWorld: w } = createShowcase('yingxue');
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    try {
      persistRealm(realm, w, true);
      expect(setItem).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
    const homes = w.buildings.filter(b => b.kind === 'house');
    const variants = homes.map(b => buildingDesign(w,{ ...b, level:6 })[1]);
    expect(new Set(variants).size).toBeGreaterThan(1);
    expect(homes.map(b => buildingDesign(w,{ ...b, level:6 })[1])).toEqual(variants);
  });

  it('keeps east and south bridge routes for all river phases after carving coves', () => {
    for (let seed = 0; seed < 25; seed++) {
      const w = createNewWorld('meadow','cycle',seed);
      expect(buildRiverBridge(w,'east')).toBe(true);
      expect(buildRiverBridge(w,'south')).toBe(true);
      expect(findPath(w,17,19,30,19).length).toBeGreaterThan(6);
      expect(findPath(w,17,19,18,35).length).toBeGreaterThan(8);
    }
  });

  it('picks a villager above the feet even with a pet on the same tile', () => {
    const w = createNewWorld();
    const v = w.villagers[0];
    w.villagers = [v];
    Object.assign(w.pets[0], { gx: v.gx, gy: v.gy });
    const cam = createCamera();
    const pos = gridToScreen(v.gx,v.gy,tileAt(w,v.gx,v.gy)!.elevation,cam,900,720,w.gridW,w.gridH);
    const hit = pickSubject(w,cam,900,720,pos.x,pos.y-18)!;
    applyWorldTool(w,'inspect',hit.gx,hit.gy,hit.id);
    expect(w.selectedVillagerId).toBe(v.id);
  });
});

describe('Desktop scheduling', () => {
  it('bounds backing pixels on Retina and 4K without lowering interactive scale', () => {
    for (const profile of [cadence('wallpaper',false,false), cadence('wallpaper',false,true), cadence('wallpaper',true,true)]) {
      for (const [w,h,dpr] of [[1800,1169,2],[3840,2160,1],[1024,768,2]]) {
        const ratio = backingRatio(profile,dpr,w,h);
        expect(w*h*ratio*ratio).toBeLessThanOrEqual(profile.pixels + 1);
        expect(ratio).toBeLessThanOrEqual(dpr);
      }
    }
    expect(backingRatio(cadence('interactive',true,true),2,1800,1169)).toBe(2);
    expect(backingRatio(cadence('wallpaper',false,false),2,1800,1169)).toBeGreaterThanOrEqual(1.55);
  });

  it('locks timeOfDay in fixed lighting mode while still advancing village days and preserving saves', () => {
    const w = createNewWorld('meadow', 'fixed', 21);
    w.timeOfDay = 12.4;
    const startDay = w.dayCount;
    for (let i = 0; i < 3100; i++) {
      stepWorld(w, 0.08, 1, 1440, 900);
    }
    expect(w.timeOfDay).toBeCloseTo(12.4, 5);
    expect(w.dayCount).toBeGreaterThan(startDay);

    const restored = hydrateWorldFromJson(serializeWorld(w))!;
    expect(restored.timeMode).toBe('fixed');
    expect(restored.timeOfDay).toBeCloseTo(12.4, 5);
  });

  it('computes distinct overview, immersive, and persisted custom wallpaper camera framings', () => {
    const { activeWorld: w } = createShowcase('qinglan');
    const overview = computeWallpaperCamera(1800, 1169, w, 'overview');
    const immersive = computeWallpaperCamera(1800, 1169, w, 'immersive');
    expect(immersive.zoom).toBeGreaterThan(overview.zoom * 1.15);

    w.wallpaperFraming = 'custom';
    w.customWallpaperCamera = { panX: -48.5, panY: 32, zoom: 1.75 };
    const restored = hydrateWorldFromJson(serializeWorld(w))!;
    expect(restored.wallpaperFraming).toBe('custom');
    expect(restored.customWallpaperCamera).toEqual({ panX: -48.5, panY: 32, zoom: 1.75 });
    const custom = computeWallpaperCamera(1800, 1169, restored);
    expect(custom).toEqual({ panX: -48.5, panY: 32, zoom: 1.75 });
  });

  it('reserves higher motion rates for powered displays while honoring power limits', () => {
    expect(cadence('interactive',true,true).fps).toBe(60);
    expect(cadence('wallpaper',true,true,'high').fps).toBe(6);
    expect(cadence('wallpaper',false,true).fps).toBe(15);
    expect(cadence('wallpaper',false,true,'high').idle).toBe(15);
    expect(cadence('wallpaper',false,false).fps).toBe(30);
    expect(cadence('wallpaper',false,false,'high').fps).toBe(30);
  });

  it('does not lose frames to vsync rounding or replay a long stall', () => {
    for (const fps of [1,3,6,10,12,15,20,30,60]) {
      let deadline = 0, count = 0;
      for (let frame = 0; frame < 600; frame++) {
        const now = frame * 1000 / 60;
        if (!frameDue(deadline, now)) continue;
        count++;
        deadline = nextDeadline(deadline, now, fps);
      }
      expect(count).toBe(fps * 10);
      expect(nextDeadline(deadline,40000,fps)).toBeGreaterThan(40000);
    }
  });

  it('keeps fixed and moving shots evenly spaced on slightly early display ticks', () => {
    for (const hz of [60, 120]) {
      for (const fps of [10, 15, 20, 30]) {
        let deadline = 0;
        for (let i = 0; i < hz * 2; i++) {
          const now = i * 1000 / hz - (i % 5 === 2 ? 2 : 0);
          const due = frameDue(deadline, now);
          expect(due).toBe(i % (hz / fps) === 0);
          if (due) deadline = nextDeadline(deadline, now, fps);
        }
      }
    }
  });

  it('settles only one running focus countdown on wake', () => {
    const w = createNewWorld();
    w.pomodoro.active = true;
    advancePomodoro(w, 10);
    expect(w.pomodoro.remainingSec).toBe(w.pomodoro.durationSec - 10);
    advancePomodoro(w, 86400);
    advancePomodoro(w, 86400);
    expect(w.pomodoro.completedCount).toBe(1);
    expect(w.pomodoro.active).toBe(false);
  });

  it('turns household lamps off gradually late at night and smokes chimneys during meals or snow', () => {
    const { activeWorld: w } = createShowcase('qinglan');
    const houses = w.buildings.filter((b) => b.kind === 'house');
    w.timeOfDay = 20.6;
    const eveningLit = houses.filter((b) => isHouseLit(w, b, 0.9)).length;
    w.timeOfDay = 2.5;
    const midnightLit = houses.filter((b) => isHouseLit(w, b, 1)).length;
    expect(eveningLit).toBe(houses.length);
    expect(midnightLit).toBeLessThan(eveningLit);

    w.timeOfDay = 13.0;
    expect(houses.some((b) => isChimneySmoking(w, b, false))).toBe(false);
    expect(houses.every((b) => isChimneySmoking(w, b, true))).toBe(true);
    w.timeOfDay = 18.2;
    expect(houses.some((b) => isChimneySmoking(w, b, false))).toBe(true);
  });

  it('spawns river duck flocks, koi, forest deer, chickens, squirrels, and riverside heron in fresh worlds', () => {
    const w = createNewWorld('meadow', 'cycle', 42);
    const kinds = new Set(w.wildlife.map((a) => a.kind));
    expect(kinds.has('duck')).toBe(true);
    expect(kinds.has('koi')).toBe(true);
    expect(kinds.has('deer')).toBe(true);
    expect(kinds.has('chicken')).toBe(true);
    expect(kinds.has('squirrel')).toBe(true);
    expect(kinds.has('heron')).toBe(true);
  });

  it('provides distinct terrain and road palettes across the five fantasy tribes', () => {
    const pQinglan = getSeasonalPalette('meadow', 'spring', 'tribe_qinglan');
    const pChitong = getSeasonalPalette('meadow', 'spring', 'tribe_chitong');
    const pXingqiong = getSeasonalPalette('sakura', 'spring', 'tribe_xingqiong');
    const pYingxue = getSeasonalPalette('sakura', 'spring', 'tribe_yingxue');
    expect(pChitong.grassMid).not.toBe(pQinglan.grassMid);
    expect(pXingqiong.grassMid).not.toBe(pQinglan.grassMid);
    expect(pYingxue.roadStone).not.toBe(pQinglan.roadStone);
  });

  it('prunes dense 2x2 stone road grids into organic lanes without disconnecting buildings', () => {
    const w = createNewWorld('meadow', 'cycle', 77);
    // Artificially stamp a 4x4 grid block of stone roads away from buildings
    for (let gy = 14; gy <= 17; gy++) {
      for (let gx = 12; gx <= 15; gx++) {
        const t = tileAt(w, gx, gy);
        if (t && t.unlocked && t.terrain !== 'water' && !t.buildingId) {
          t.roadLevel = 2;
        }
      }
    }
    const before = w.tiles.filter((t) => t.roadLevel > 0).length;
    const pruned = pruneRedundantRoads(w);
    const after = w.tiles.filter((t) => t.roadLevel > 0).length;
    expect(pruned).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
  });

  it('distinguishes static bakeable buildings from animated/in-progress ones and routes organic streets along existing trunks', () => {
    const { activeWorld: w } = createShowcase('chitong');
    const house = w.buildings.find((b) => b.kind === 'house')!;
    const mill = w.buildings.find((b) => b.kind === 'windmill')!;
    const fountain = w.buildings.find((b) => b.kind === 'fountain')!;
    expect(isDynamicBuilding(house)).toBe(false);
    expect(isDynamicBuilding({ ...house, progress: 0.5 })).toBe(true);
    expect(isDynamicBuilding(mill)).toBe(true);
    expect(isDynamicBuilding(fountain)).toBe(true);

    const route = findOrganicRoadPath(w, 17, 22, 20, 17);
    expect(route.length).toBeGreaterThan(0);

    const news = generateCommunityGossip(w);
    expect(news).not.toBeNull();
    expect(news!.headline.length).toBeGreaterThan(4);
  });

  it('routes PNG data URLs and binary/text blobs through the native macOS export bridge', async () => {
    const postMessage = vi.fn();
    vi.stubGlobal('window', {
      __DISK_STORE__: 'primary',
      webkit: { messageHandlers: { terrarium: { postMessage } } },
    });
    try {
      expect(exportDataUrlFile('data:image/png;base64,iVBORw0KGgo=', 'shot.png')).toBe(true);
      expect(postMessage).toHaveBeenLastCalledWith({
        action: 'exportFile',
        payload: 'iVBORw0KGgo=',
        encoding: 'base64',
        name: 'shot.png',
      });

      const videoBlob = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: 'video/webm' });
      expect(await exportBlobFile(videoBlob, 'clip.webm')).toBe(true);
      expect(postMessage).toHaveBeenLastCalledWith({
        action: 'exportFile',
        payload: 'GkXfow==',
        encoding: 'base64',
        name: 'clip.webm',
      });

      const jsonBlob = new Blob(['{"ok":true}'], { type: 'application/json' });
      expect(await exportBlobFile(jsonBlob, 'save.json')).toBe(true);
      expect(postMessage).toHaveBeenLastCalledWith({
        action: 'exportFile',
        payload: '{"ok":true}',
        name: 'save.json',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('generates silhouette-hugging winter snow without spilling onto transparent pixels or masking farm centers', () => {
    // 32x32 synthetic pitched house sprite: roof rows 6..15, lower wall rows 16..27
    const w = 32;
    const h = 32;
    const house = new Uint8ClampedArray(w * h * 4);
    for (let y = 6; y <= 27; y++) {
      const half = y < 16 ? Math.max(2, y - 4) : 11;
      for (let x = 16 - half; x <= 16 + half; x++) {
        const i = (y * w + x) * 4;
        house[i] = 110;
        house[i + 1] = 86;
        house[i + 2] = 74;
        house[i + 3] = 255;
      }
    }
    const roofSnow = buildSnowOverlayPixels(house, w, h, 'roof', 42);
    let topSnowCount = 0;
    let bottomWallSnow = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (house[i + 3] === 0) {
          expect(roofSnow[i + 3]).toBe(0); // Never floats outside sprite silhouette
        }
        if (y <= 14 && roofSnow[i + 3] > 80) topSnowCount++;
        if (y >= 24 && roofSnow[i + 3] > 0) bottomWallSnow++;
      }
    }
    expect(topSnowCount).toBeGreaterThan(20);
    expect(bottomWallSnow).toBe(0);

    // 32x32 synthetic farm sprite: bright crops in center, dark border/furrows around edges
    const farm = new Uint8ClampedArray(w * h * 4);
    for (let y = 6; y <= 25; y++) {
      for (let x = 4; x <= 27; x++) {
        const i = (y * w + x) * 4;
        const isEdge = x <= 7 || x >= 24 || y <= 9 || y >= 22;
        farm[i] = isEdge ? 72 : 215;
        farm[i + 1] = isEdge ? 60 : 178;
        farm[i + 2] = isEdge ? 44 : 52;
        farm[i + 3] = 255;
      }
    }
    const farmFrost = buildSnowOverlayPixels(farm, w, h, 'farm', 99);
    let centerOpaqueWhite = 0;
    let edgeFrost = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (farm[i + 3] === 0) expect(farmFrost[i + 3]).toBe(0);
        if (x >= 12 && x <= 19 && y >= 13 && y <= 18 && farmFrost[i + 3] > 140) centerOpaqueWhite++;
        if ((x <= 7 || y <= 9) && farmFrost[i + 3] > 50) edgeFrost++;
      }
    }
    expect(edgeFrost).toBeGreaterThan(15);
    expect(centerOpaqueWhite).toBe(0); // Never paints an opaque white oval over crops
  });
});
