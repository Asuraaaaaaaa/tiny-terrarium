import { conditions } from '../world/seasons';
import { cargo } from './seasonDetails';
import { actorBudget, setActorCacheBudget } from './actorPaint';
import { localEra, residentEra } from '../world/evolution';
import { drawIncident } from './crisisArt';
import { isTownKind } from '../world/town';
import { drawMiracle } from './miracleLayer';
import { roofLift } from './villageArt';
import { tileAt } from '../world/mapGen';
import type { Tile, ToolType, WorldCeremony, WorldState } from '../world/types';
import { drawFestivalBalloon } from './actorVessels';
import { drawBuilding } from './buildingRenderer';
import {
  drawMerchantShip,
  drawPet,
  drawSkyCraft,
  drawVillager,
  drawWildBeast,
  drawWildlife,
} from './characterRenderer';
import { type CameraState, gridToScreen, TILE_H, TILE_W } from './isoCamera';
import {
  type BiomeArtPalette,
  getSeasonalPalette,
  rgbCss,
  type SampledAtmosphere,
  sampleAtmosphere,
} from './palette';
import { drawGrove } from './grove';
import { drawOceanCloudShadows, drawOuterSeaWorld } from './outerSea';
import { paintSea, trimSeaCache } from './sea';
import { clearWinterSnowCache } from './winterSnow';
import { getSprite, paint } from './illustrations';
import { getGlowSprite, LightingLayer } from './lightingLayer';
import { TerrainCache, bridgeElevation } from './terrainCache';

export interface HoverCursorState {
  gx: number;
  gy: number;
  tool: ToolType;
  label?: string;
}

interface DepthItem {
  depth: number;
  draw: () => void;
}

interface SnowTrack {
  gx: number;
  gy: number;
  elev: number;
  born: number;
  small: boolean;
}

export class SceneRenderer {
  private terrainCache = new TerrainCache();
  private lighting = new LightingLayer();
  private stars: Array<{ x: number; y: number; r: number; phase: number }> = [];
  private readonly rainBands: number[][] = Array.from({ length: 16 }, () => []);
  private sky?: { canvas: HTMLCanvasElement; key: string };
  private trackWorld?:WorldState;
  private snowTracks: SnowTrack[] = [];
  private lastTrackElapsed = -1;

  constructor() {
    for (let i = 0; i < 105; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.65,
        r: 0.7 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public onSuspend(keepComposite = false): void {
    this.lighting.releaseBuffer();
    if (this.sky) {
      this.sky.canvas.width = this.sky.canvas.height = 0;
      this.sky = undefined;
    }
    if (!keepComposite) {
      this.trackWorld = undefined;
      this.snowTracks.length = 0;
    }
    this.terrainCache.releaseTransientLayers(!keepComposite);
    trimSeaCache();
    clearWinterSnowCache();
  }

  public render(
    canvas: HTMLCanvasElement,
    world: WorldState,
    cam: CameraState,
    showBubbles: boolean,
    dpr = Math.min(window.devicePixelRatio || 1, 2),
    hover?: HoverCursorState | null,
    economy = false,
  ): void {
    const viewW = canvas.clientWidth;
    const viewH = canvas.clientHeight;
    if (viewW === 0 || viewH === 0) return;

    const targetW = Math.round(viewW * dpr);
    const targetH = Math.round(viewH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const isOvercast = world.weather === 'rain' || world.weather === 'blizzard';
    const atmo = sampleAtmosphere(world.timeOfDay, isOvercast);
    const pal = getSeasonalPalette(world.biome, world.season, world.tribeId);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Atmospheric gradient backdrop + starry night / winter aurora / soft clouds
    this.drawSkyBackdrop(ctx, viewW, viewH, world, atmo);
    drawOuterSeaWorld(ctx, viewW, viewH, world, cam, pal, atmo, economy);

    if (world.shake > 0.08) {
      ctx.translate((Math.random() - 0.5) * world.shake * 2, (Math.random() - 0.5) * world.shake * 2);
    }

    // 2. Blit cached static 2.5D archipelago terrain (ultra-fast single drawImage!)
    this.terrainCache.setPixelBudget(showBubbles ? 6_400_000 : economy ? 3_100_000 : 4_800_000, true);
    const cachedTerrain = this.terrainCache.getCanvas(world);
    const drawX = viewW * 0.5 + (cam.panX - this.terrainCache.originX) * cam.zoom;
    const drawY = viewH * 0.52 + (cam.panY - this.terrainCache.originY) * cam.zoom;
    ctx.drawImage(
      cachedTerrain,
      drawX,
      drawY,
      this.terrainCache.width * cam.zoom,
      this.terrainCache.height * cam.zoom,
    );
    drawOceanCloudShadows(ctx, viewW, viewH, world, atmo, economy);

    // 3. Dynamic animated water shimmers, soft waterfront reflections, wakes, wet roads & snow tracks
    const s = cam.zoom;
    const overview = !showBubbles && s < 1.18;
    this.drawWaterReflections(ctx, world, cam, viewW, viewH, atmo);
    this.drawWaterWakes(ctx, world, cam, viewW, viewH);
    this.drawWetRoadSheen(ctx, world, cam, viewW, viewH, pal.snowCovered, atmo.nightFactor);
    if (this.trackWorld!==world) {
      this.trackWorld=world;
      this.snowTracks.length=0;
      this.lastTrackElapsed=world.elapsed;
    }
    if (pal.snowCovered || conditions(world).thaw>0) {
      this.updateAndDrawSnowTracks(ctx, world, cam, viewW, viewH);
    } else if (this.snowTracks.length > 0) {
      this.snowTracks.length = 0;
    }
    ctx.strokeStyle = 'rgba(236, 250, 255, 0.34)';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    const hasDriftingFoliage = world.season === 'spring' || world.season === 'autumn';
    const petalPts: Array<[number, number]> = [];
    for (const t of this.terrainCache.waterShimmerTiles) {
      if ((economy || overview) && (t.gx + t.gy) % 3 === 1) continue;
      const pos = gridToScreen(t.gx, t.gy, 0, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -40 || pos.x > viewW + 40 || pos.y < -40 || pos.y > viewH + 40) continue;
      const wave = Math.sin(world.elapsed * 2.3 + t.gx * 0.9 + t.gy * 0.7) * 4 * s;
      ctx.moveTo(pos.x - 9 * s + wave, pos.y + 2 * s);
      ctx.lineTo(pos.x + 6 * s + wave, pos.y + 2 * s);

      if (hasDriftingFoliage && (t.gx * 11 + t.gy * 5) % 4 === 0) {
        const drift = ((world.elapsed * 8 + t.gy * 17) % 16) * s - 8 * s;
        petalPts.push([pos.x + wave * 0.5, pos.y + drift * 0.25]);
      }
    }
    ctx.stroke();
    if (petalPts.length > 0) {
      ctx.fillStyle = world.season === 'spring' ? 'rgba(255, 200, 218, 0.75)' : 'rgba(228, 122, 62, 0.75)';
      ctx.beginPath();
      for (const [px, py] of petalPts) {
        ctx.moveTo(px + 2.2 * s, py);
        ctx.ellipse(px, py, 2.2 * s, 1.3 * s, 0.4, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    for (const t of this.terrainCache.sandReedTiles) {
      if (t.buildingId || t.resource) continue;
      const pos = gridToScreen(t.gx, t.gy, t.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -40 || pos.x > viewW + 40 || pos.y < -40 || pos.y > viewH + 40) continue;
      const reeds = getSprite('props', 13);
      if (reeds && !pal.snowCovered) {
        paint(ctx, reeds, pos.x, pos.y + s * 3, s * (15 + (t.gx * 7 + t.gy) % 9));
        continue;
      }
      const sway = Math.sin(world.elapsed * 2.1 + t.gx) * 1.8 * s;
      ctx.save();
      ctx.strokeStyle = pal.snowCovered ? '#92a8b8' : '#659650';
      ctx.lineWidth = 1.1 * s;
      for (let r = -1; r <= 1; r++) {
        ctx.beginPath();
        ctx.moveTo(pos.x + r * 3 * s, pos.y);
        ctx.lineTo(pos.x + r * 3 * s + sway, pos.y - (5.5 + Math.abs(r)) * s);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Collect & Z-sort all visible vertical objects (with viewport frustum culling!)
    const items: DepthItem[] = [];
    const margin = 124 * s;
    // Reject whole isometric columns before looking up tree occlusion
    // or projecting an actor. This uses the same conservative 124 px margin.
    const left = (-viewW*.5-margin)/s - cam.panX;
    const right = (viewW*.5+margin)/s - cam.panX;
    const inColumn = (x: number, y: number) => {
      const u = (x-y-world.gridW*.5+world.gridH*.5)*TILE_W*.5;
      return u > left && u < right;
    };
    const inView = (x: number, y: number) =>
      x > -margin && x < viewW + margin && y > -margin && y < viewH + margin;

    // Repaint a canopy in front of moving subjects only while they cross it.
    // Index by projected column instead of testing every subject against every tree.
    const foreground = new Map<number, number[]>();
    const mark = ({ gx, gy }: { gx: number; gy: number }) => {
      if (!inColumn(gx,gy)) return;
      const column = Math.round(gx - gy);
      const depths = foreground.get(column);
      if (depths) depths.push(gx + gy);
      else foreground.set(column, [gx + gy]);
    };
    world.villagers.forEach(mark);
    world.pets.forEach(mark);
    world.beasts.forEach(mark);
    world.ceremonies.forEach(mark);
    if (world.activeEvent) mark(world.activeEvent);
    if (world.merchantShip) mark(world.merchantShip);
    for (const a of world.wildlife) if (a.kind === 'ox' || a.kind === 'horse' || a.kind === 'sheep' || a.kind === 'deer' || a.kind === 'boat' || a.kind === 'duck' || a.kind === 'chicken' || a.kind === 'squirrel' || a.kind === 'heron') mark(a);
    const overlaps = (column: number, depth: number, maxSpan = 6) =>
      foreground.get(column)?.some(d => d < depth && d > depth - maxSpan);

    for (const tile of this.terrainCache.resourceTiles) {
      if (!tile.unlocked || !tile.resource || tile.buildingId || !inColumn(tile.gx,tile.gy)) continue;
      const baked = this.terrainCache.baked(tile);
      if (baked) {
        if (tile.resource.type !== 'tree') continue;
        const u = tile.gx - tile.gy, d = tile.gx + tile.gy + .15;
        if (!overlaps(u, d) && !overlaps(u - 1, d) && !overlaps(u + 1, d)) continue;
      }
      const pos = gridToScreen(tile.gx, tile.gy, tile.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      items.push({
        depth: tile.gx + tile.gy + 0.15,
        draw: () => baked
          ? drawGrove(ctx, world, tile, pos.x, pos.y, s, pal.snowCovered, atmo, true)
          : this.drawResource(ctx, world, tile, pos.x, pos.y, s, pal, atmo),
      });
    }

    for (const b of world.buildings) {
      if (!inColumn(b.gx,b.gy)) continue;
      const t = tileAt(world, b.gx, b.gy);
      if (!t?.unlocked) continue;
      const isSelected = world.selectedBuildingId === b.id;
      // Cull before measuring occlusion or scheduling a foreground repaint.
      const pos = gridToScreen(b.gx, b.gy, t.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      if (!isSelected && this.terrainCache.bakedBuilding(b.id)) {
        // Static building is already baked into TerrainCache.composite!
        // Only repaint it in the depth pass if a dynamic actor is immediately behind it.
        const u = b.gx - b.gy;
        const d = b.gx + b.gy + 0.35;
        // The new spires rise up to seven projected rows above street level.
        const span = isTownKind(b.kind) ? 7.5 : 3.8;
        if (!overlaps(u, d, span) && !overlaps(u - 1, d, span) && !overlaps(u + 1, d, span)) {
          continue;
        }
      }
      items.push({
        depth: b.gx + b.gy + 0.35,
        draw: () =>
          drawBuilding(
            ctx,
            world,
            b,
            pos.x,
            pos.y,
            s,
            atmo,
            pal.snowCovered,
            isSelected,
          ),
      });
    }

    if (world.activeEvent) {
      const ev = world.activeEvent;
      const t = tileAt(world, ev.gx, ev.gy);
      const pos = gridToScreen(ev.gx, ev.gy, t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      if (inView(pos.x, pos.y)) {
        items.push({
          depth: ev.gx + ev.gy + 0.38,
          draw: () => this.drawCommunityEvent(ctx, world, pos.x, pos.y, s, atmo.nightFactor),
        });
      }
    }

    // Active life-cycle ceremonies (Wedding floral arch, Funeral candle wreath, Birth cradle!)
    for (const cer of world.ceremonies) {
      const t = tileAt(world, cer.gx, cer.gy);
      const pos = gridToScreen(cer.gx, cer.gy, t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      if (inView(pos.x, pos.y)) {
        items.push({
          depth: cer.gx + cer.gy + 0.36,
          draw: () => this.drawCeremony(ctx, world, cer, pos.x, pos.y, s, atmo.nightFactor),
        });
      }
    }

    const weddingBrideNames = new Set<string>();
    const weddingGroomNames = new Set<string>();
    for (const cer of world.ceremonies) {
      if (cer.kind === 'wedding' && cer.participants.length >= 2) {
        weddingBrideNames.add(cer.participants[0]);
        weddingGroomNames.add(cer.participants[1]);
      }
    }

    const incident = world.crisis.active;
    if (incident) {
      const sites: Array<{gx: number; gy: number}> = world.buildings.filter(b => incident.sites.includes(b.id));
      if (incident.bridge) sites.push(incident.bridge);
      for (const place of sites) {
        const t = tileAt(world, place.gx, place.gy);
        if (!t?.unlocked) continue;
        const height = t.bridge ? bridgeElevation(world, t, place.gx, place.gy) : t.elevation;
        const pos = gridToScreen(place.gx, place.gy, height, cam, viewW, viewH, world.gridW, world.gridH);
        if (!inView(pos.x, pos.y)) continue;
        items.push({
          depth: place.gx + place.gy + .42,
          draw: () => drawIncident(ctx, incident, pos.x, pos.y, s, world.elapsed, t.bridge, economy),
        });
      }
    }

    let visiblePeople = 0, visiblePets = 0;
    const rainUmbrellas = (world.weather === 'rain' || world.weather === 'storm') && !pal.snowCovered;
    for (const v of world.villagers) {
      const t = tileAt(world, v.gx, v.gy);
      const pos = gridToScreen(v.gx, v.gy, t?.bridge ? bridgeElevation(world, t, v.gx, v.gy) : t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      visiblePeople++;
      const wRole = weddingBrideNames.has(v.name)
        ? 'bride'
        : weddingGroomNames.has(v.name)
          ? 'groom'
          : 'none';
      items.push({
        depth: v.gx + v.gy + 0.45,
        draw: () =>
          drawVillager(ctx, v, pos.x, pos.y, s, world.selectedVillagerId === v.id, residentEra(world,v), rainUmbrellas, wRole, localEra(world,0)),
      });
    }

    for (const pet of world.pets) {
      const t = tileAt(world, pet.gx, pet.gy);
      const pos = gridToScreen(pet.gx, pet.gy, t?.bridge ? bridgeElevation(world, t, pet.gx, pet.gy) : t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      visiblePets++;
      items.push({
        depth: pet.gx + pet.gy + 0.44,
        draw: () => drawPet(ctx, pet, pos.x, pos.y - roofLift(world,pet) * s, s, world.selectedPetId === pet.id, localEra(world,1)),
      });
    }

    for (const beast of world.beasts) {
      const t = tileAt(world, beast.gx, beast.gy);
      const pos = gridToScreen(beast.gx, beast.gy, t?.bridge ? bridgeElevation(world, t, beast.gx, beast.gy) : t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      items.push({
        depth: beast.gx + beast.gy + 0.46,
        draw: () => drawWildBeast(ctx, beast, pos.x, pos.y, s),
      });
    }

    if (world.merchantShip) {
      const ship = world.merchantShip;
      const pos = gridToScreen(ship.gx, ship.gy, 0, cam, viewW, viewH, world.gridW, world.gridH);
      if (inView(pos.x, pos.y)) {
        items.push({
          depth: ship.gx + ship.gy + 0.5,
          draw: () => {
            drawMerchantShip(ctx,ship,pos.x,pos.y,s,world.elapsed);
            if (ship.state==='docked') cargo(ctx,pos.x,pos.y,s,ship.timer);
          },
        });
      }
    }

    const boatStyle =
      world.tribeId === 'tribe_xingqiong'
        ? 'astral'
        : world.tribeId === 'tribe_chitong'
          ? 'foundry'
          : world.archStyle === 'oriental' || world.tribeId === 'tribe_yingxue'
            ? 'canal'
            : world.archStyle === 'nordic' || world.tribeId === 'tribe_lindong'
              ? 'alpine'
              : 'valley';
    for (const w of world.wildlife) {
      if (!inColumn(w.gx,w.gy) || (w.kind === 'firefly' && atmo.nightFactor < .22)) continue;
      const t = tileAt(world, w.gx, w.gy);
      if (w.kind !== 'bird' && (!t || !t.unlocked)) continue;
      if ((w.kind === 'boat' || w.kind === 'duck') && t?.bridge) continue;
      const isWaterCreature = w.kind === 'boat' || w.kind === 'duck' || w.kind === 'koi';
      const baseElev = isWaterCreature ? 0 : t?.elevation ?? 1;
      const pos = gridToScreen(w.gx, w.gy, baseElev + w.z, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      items.push({
        depth: w.kind === 'bird' ? 120 : w.kind === 'koi' ? w.gx + w.gy - 0.1 : w.gx + w.gy + 0.42,
        draw: () => drawWildlife(ctx, w, pos.x, pos.y, s, atmo.nightFactor, boatStyle, localEra(world,1)),
      });
    }

    for (const craft of world.skyCrafts) {
      const pos = gridToScreen(craft.gx, craft.gy, craft.z, cam, viewW, viewH, world.gridW, world.gridH);
      if (!inView(pos.x, pos.y)) continue;
      items.push({
        depth: 130 + craft.gy,
        draw: () => drawSkyCraft(ctx, craft, pos.x, pos.y, s, world.elapsed),
      });
    }

    setActorCacheBudget(actorBudget(visiblePeople,visiblePets,s,rainUmbrellas));
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) {
      item.draw();
    }

    // 4.5 Era signature flourishes (Era 4+ festive street bunting/lanterns, Era 7 celestial star-rings)
    this.drawEraFlourishes(ctx, world, cam, viewW, viewH, atmo.nightFactor);

    // 4.6 Chimney smoke, morning valley mist & rain surface ripples
    if (!economy) this.lighting.drawRainSurfaceRipples(ctx, world, cam, viewW, viewH);
    this.lighting.drawChimneySmoke(ctx, world, cam, viewW, viewH, pal.snowCovered, atmo.nightFactor);
    if (!economy) this.lighting.drawMorningMist(ctx, viewW, viewH, world, atmo);

    // 5 & 6. Offscreen twilight/night lighting pass (localized warm cutouts + halos), dappled sun, god rays & seasonal decor
    this.lighting.renderLightingPass(ctx, world, cam, viewW, viewH, atmo);
    this.drawNightAuroraRibbon(ctx, viewW, viewH, world, atmo);
    if (!economy) this.lighting.drawDappledSunlight(ctx, world, cam, viewW, viewH, atmo, pal.snowCovered);
    if (!economy) this.drawVolumetricGodRays(ctx, viewW, viewH, world);
    this.drawPomodoroBeacon(ctx, world, cam, viewW, viewH);
    this.drawSeasonalDecor(ctx, world, cam, viewW, viewH, pal.snowCovered, atmo.nightFactor);

    // 7. Particles, fireworks & meteors
    this.drawAtmosphereEffects(ctx, world, cam, viewW, viewH);
    if (world.miracle) drawMiracle(ctx, world, cam, viewW, viewH, atmo.nightFactor, economy);

    // 8. Speech bubbles & interactive hover tile/subject preview
    if (showBubbles) {
      this.drawVillagerBubbles(ctx, world, cam, viewW, viewH);
      if (hover) {
        this.drawHoverOverlay(ctx, world, cam, viewW, viewH, hover);
      }
    }

    if (world.flash > 0.02) {
      ctx.fillStyle = `rgba(255, 250, 238, ${(world.flash * 0.35).toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, viewH);
    } else if (world.weather === 'storm') {
      // Occasional distant soft lightning glow during storms (subtle, never harsh)
      const pulse = Math.sin(world.elapsed * 0.73) * Math.sin(world.elapsed * 3.17);
      if (pulse > 0.965) {
        const a = ((pulse - 0.965) / 0.035) * 0.16;
        ctx.fillStyle = `rgba(218, 236, 255, ${a.toFixed(3)})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }
    }

    ctx.restore();
  }

  private drawSkyBackdrop(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    world: WorldState,
    atmo: SampledAtmosphere,
  ): void {
    const floating = world.tribeId === 'tribe_xingqiong';
    if (!floating) {
      const pal = getSeasonalPalette(world.biome, world.season, world.tribeId);
      paintSea(ctx, viewW, viewH, pal.waterDeep, pal.waterShallow, atmo.nightFactor > .5);
    } else {
      // This layer contains only the smooth sky colours. Clouds, stars and
      // actors retain their original resolution and independent animation.
      const key = [viewW, viewH, rgbCss(atmo.bgTop), rgbCss(atmo.bgBottom), atmo.nightFactor > .5].join('/');
      if (this.sky?.key !== key) {
        const canvas = this.sky?.canvas ?? document.createElement('canvas');
        const scale = Math.min(1, 800 / Math.max(viewW, viewH));
        const width = Math.ceil(viewW * scale), height = Math.ceil(viewH * scale);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const sky = canvas.getContext('2d', { alpha: false });
        if (!sky) return;
        sky.setTransform(width / viewW, 0, 0, height / viewH, 0, 0);
        const grad = sky.createLinearGradient(0, 0, 0, viewH);
        grad.addColorStop(0, rgbCss(atmo.bgTop));
        grad.addColorStop(1, rgbCss(atmo.bgBottom));
        sky.fillStyle = grad;
        sky.fillRect(0, 0, viewW, viewH);
        const rad = sky.createRadialGradient(viewW * 0.5, viewH * 0.48, 20, viewW * 0.5, viewH * 0.48, viewW * 0.55);
        rad.addColorStop(0, atmo.nightFactor > 0.5 ? 'rgba(92, 130, 198, 0.14)' : 'rgba(255, 248, 224, 0.24)');
        rad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        sky.fillStyle = rad;
        sky.fillRect(0, 0, viewW, viewH);
        this.sky = { canvas, key };
      }
      ctx.drawImage(this.sky.canvas, 0, 0, viewW, viewH);
    }

    if (atmo.nightFactor > 0.2) {
      if (floating) {
        // Subtle diagonal Milky Way nebula band across the floating Astral sky
        ctx.save();
        ctx.translate(viewW * 0.5, viewH * 0.34);
        ctx.rotate(-0.26);
        const neb = ctx.createLinearGradient(0, -viewH * 0.24, 0, viewH * 0.24);
        neb.addColorStop(0, 'rgba(130, 165, 235, 0)');
        neb.addColorStop(0.35, `rgba(148, 178, 245, ${(atmo.nightFactor * 0.085).toFixed(3)})`);
        neb.addColorStop(0.55, `rgba(210, 186, 248, ${(atmo.nightFactor * 0.095).toFixed(3)})`);
        neb.addColorStop(1, 'rgba(130, 165, 235, 0)');
        ctx.fillStyle = neb;
        ctx.fillRect(-viewW * 0.8, -viewH * 0.24, viewW * 1.6, viewH * 0.48);
        ctx.restore();

        for (const st of this.stars) {
          const tw = 0.38 + 0.62 * Math.sin(world.elapsed * 2.1 + st.phase);
          ctx.fillStyle = `rgba(246, 248, 255, ${(atmo.nightFactor * tw * 0.78).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(st.x * viewW, st.y * viewH, st.r * 0.68, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const auroraStrength = Math.max(
        world.auroraIntensity,
        world.biome === 'alpine' || world.season === 'winter' ? atmo.nightFactor * 0.45 : 0,
      );
      if (auroraStrength > 0.04) {
        ctx.save();
        const t = world.elapsed * 0.28;
        const a1 = Math.min(0.28, auroraStrength * atmo.nightFactor * 0.28);
        const aurGrad1 = ctx.createLinearGradient(0, viewH * 0.05, viewW, viewH * 0.28);
        aurGrad1.addColorStop(0, 'rgba(72, 238, 198, 0)');
        aurGrad1.addColorStop(0.28, `rgba(82, 245, 202, ${a1.toFixed(3)})`);
        aurGrad1.addColorStop(0.58, `rgba(116, 188, 255, ${(a1 * 0.92).toFixed(3)})`);
        aurGrad1.addColorStop(0.84, `rgba(184, 134, 255, ${(a1 * 0.78).toFixed(3)})`);
        aurGrad1.addColorStop(1, 'rgba(184, 134, 255, 0)');
        ctx.fillStyle = aurGrad1;
        ctx.beginPath();
        ctx.moveTo(0, viewH * 0.14);
        for (let x = 0; x <= viewW; x += 48) {
          ctx.lineTo(x, viewH * 0.12 + Math.sin(x * 0.0045 + t) * 26 + Math.cos(x * 0.009 - t * 0.6) * 10);
        }
        ctx.lineTo(viewW, viewH * 0.31);
        ctx.lineTo(0, viewH * 0.31);
        ctx.closePath();
        ctx.fill();

        // Second higher ribbon for silky layered aurora depth
        const aurGrad2 = ctx.createLinearGradient(viewW * 0.1, viewH * 0.02, viewW * 0.9, viewH * 0.2);
        aurGrad2.addColorStop(0, 'rgba(140, 255, 214, 0)');
        aurGrad2.addColorStop(0.45, `rgba(140, 255, 214, ${(a1 * 0.62).toFixed(3)})`);
        aurGrad2.addColorStop(0.75, `rgba(218, 146, 255, ${(a1 * 0.52).toFixed(3)})`);
        aurGrad2.addColorStop(1, 'rgba(218, 146, 255, 0)');
        ctx.fillStyle = aurGrad2;
        ctx.beginPath();
        ctx.moveTo(0, viewH * 0.09);
        for (let x = 0; x <= viewW; x += 52) {
          ctx.lineTo(x, viewH * 0.08 + Math.cos(x * 0.0052 - t * 1.1) * 18);
        }
        ctx.lineTo(viewW, viewH * 0.21);
        ctx.lineTo(0, viewH * 0.21);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Post-rain double rainbow arc across the daytime sky!
    if (world.rainbowTimer > 0 && atmo.nightFactor < 0.45) {
      const fade = Math.min(1, world.rainbowTimer / 5, (36 - world.rainbowTimer) / 3 + 0.15);
      const baseAlpha = Math.max(0, Math.min(0.26, fade * (1 - atmo.nightFactor) * 0.26));
      if (baseAlpha > 0.01) {
        ctx.save();
        const cx = viewW * 0.52;
        const cy = viewH * 0.62;
        const radius = Math.min(viewW, viewH) * 0.56;
        const bands = ['#ff7a7a', '#ffb86c', '#ffe87c', '#8ae69a', '#7cc9ff', '#b294ff'];
        bands.forEach((col, idx) => {
          ctx.strokeStyle = col;
          ctx.globalAlpha = baseAlpha;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(cx, cy, radius - idx * 5.2, Math.PI * 1.08, Math.PI * 1.92);
          ctx.stroke();

          // Subtle outer secondary rainbow
          ctx.globalAlpha = baseAlpha * 0.36;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(cx, cy, radius + 24 + idx * 3.6, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        });
        ctx.restore();
      }
    }

    // Shooting stars streaking across the night sky!
    if (world.shootingStars.length > 0) {
      ctx.save();
      for (const st of world.shootingStars) {
        const alpha = Math.max(0, Math.min(1, st.life / st.maxLife));
        const x1 = st.x * viewW;
        const y1 = st.y * viewH;
        const x2 = x1 - st.vx * viewW * 0.22;
        const y2 = y1 - st.vy * viewH * 0.22;
        const g = ctx.createLinearGradient(x1, y1, x2, y2);
        g.addColorStop(0, `rgba(255, 250, 224, ${alpha.toFixed(2)})`);
        g.addColorStop(1, 'rgba(255, 250, 224, 0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (!floating) return;
    // Layered moonlit / sunlit sea of clouds drifting lazily around & beneath the floating Astral archipelago
    const isNightSky = atmo.nightFactor > 0.55;
    // Soft horizon cloud bank haze along the lower edge
    const bankGrad = ctx.createLinearGradient(0, viewH * 0.62, 0, viewH);
    bankGrad.addColorStop(0, 'rgba(180, 206, 245, 0)');
    bankGrad.addColorStop(1, isNightSky ? 'rgba(128, 162, 218, 0.22)' : 'rgba(248, 246, 238, 0.34)');
    ctx.fillStyle = bankGrad;
    ctx.fillRect(0, viewH * 0.62, viewW, viewH * 0.38);

    const cloudAlpha = isNightSky ? 0.14 : 0.32;
    ctx.fillStyle = isNightSky ? `rgba(176, 204, 246, ${cloudAlpha})` : `rgba(255, 252, 246, ${cloudAlpha})`;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const layer = i < 4 ? 0 : 1;
      const speed = layer === 0 ? 3.5 + i * 0.8 : 6.8 + (i - 4) * 1.2;
      const cx = ((world.elapsed * speed + i * 195) % (viewW + 340)) - 170;
      const cy = layer === 0 ? viewH * (0.1 + (i % 3) * 0.08) : viewH * (0.74 + (i % 3) * 0.085);
      const rx = (layer === 0 ? 68 : 112) + (i % 2) * 30;
      const ry = layer === 0 ? 17 : 26;
      ctx.moveTo(cx + rx, cy);
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.moveTo(cx + 36 + rx * 0.66, cy - 9);
      ctx.ellipse(cx + 36, cy - 9, rx * 0.66, ry * 0.82, 0, 0, Math.PI * 2);
      ctx.moveTo(cx - 32 + rx * 0.56, cy - 5);
      ctx.ellipse(cx - 32, cy - 5, rx * 0.56, ry * 0.74, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private drawResource(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    tile: Tile,
    sx: number,
    sy: number,
    s: number,
    pal: BiomeArtPalette,
    atmo: SampledAtmosphere,
  ): void {
    const res = tile.resource;
    if (!res) return;

    if (drawGrove(ctx, world, tile, sx, sy, s, pal.snowCovered, atmo)) return;
    if (res.type === 'tree') {
      const g = Math.max(0.36, res.growth);
      const swayRad =
        Math.sin(world.elapsed * 1.5 + tile.gx * 0.9 + tile.gy * 0.6) *
        (world.weather === 'breeze' ? 0.065 : 0.024);

      // Soft warm elliptical ground shadow under tree
      ctx.fillStyle = `rgba(18, 28, 36, ${(0.24 * (1 - atmo.nightFactor * 0.45)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        sx + atmo.shadowDx * 7 * s * g,
        sy + 2.2 * s + atmo.shadowDy * 3.5 * s * g,
        11 * s * g,
        5.2 * s * g,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // Fallback crisp vector foliage if nature atlas is still loading
      const sway = swayRad * 32 * s * g;
      ctx.fillStyle = res.burning > 0 ? '#3a2216' : '#6c4b34';
      ctx.beginPath();
      ctx.roundRect(sx - 1.8 * s * g, sy - 11 * s * g, 3.6 * s * g, 11.5 * s * g, 1.2 * s);
      ctx.fill();
      const [cDark, cMid, cLight] = pal.treeCanopy;
      const cy = sy - 14 * s * g;
      ctx.fillStyle = cDark;
      ctx.beginPath();
      ctx.arc(sx - 4.5 * s * g + sway, cy + 2 * s * g, 6.5 * s * g, 0, Math.PI * 2);
      ctx.arc(sx + 4.8 * s * g + sway, cy + 2.5 * s * g, 6 * s * g, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cMid;
      ctx.beginPath();
      ctx.arc(sx + sway, cy - 1 * s * g, 8.2 * s * g, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cLight;
      ctx.beginPath();
      ctx.arc(sx - 2.4 * s * g + sway, cy - 3.5 * s * g, 5.2 * s * g, 0, Math.PI * 2);
      ctx.fill();

      if (res.burning > 0) {
        const fl = Math.sin(world.elapsed * 20 + tile.gx) * 2 * s;
        ctx.fillStyle = '#ff6b2b';
        ctx.beginPath();
        ctx.arc(sx, sy - 18 * s * g + fl, 6.5 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe278';
        ctx.beginPath();
        ctx.arc(sx, sy - 19 * s * g, 3.2 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (res.type === 'rock') {
      // Organic jitter & scale variation so highland boulders never look like a rigid grid
      const h = (tile.gx * 53 + tile.gy * 97 + res.variant * 31) % 100;
      const rx = sx + ((h % 11) - 5) * 0.9 * s;
      const ry = sy + (((h >> 2) % 9) - 4) * 0.55 * s;
      const rs = s * (0.76 + (h % 20) * 0.02);

      ctx.fillStyle = 'rgba(18, 26, 34, 0.24)';
      ctx.beginPath();
      ctx.ellipse(rx + 2 * rs, ry + 2.2 * rs, 10.5 * rs, 4.8 * rs, 0, 0, Math.PI * 2);
      ctx.fill();

      // Secondary side rock
      ctx.fillStyle = '#6f7984';
      ctx.beginPath();
      ctx.moveTo(rx + 2 * rs, ry + 2 * rs);
      ctx.lineTo(rx + 5 * rs, ry - 4.5 * rs);
      ctx.lineTo(rx + 10.5 * rs, ry - 2.5 * rs);
      ctx.lineTo(rx + 10 * rs, ry + 2.5 * rs);
      ctx.closePath();
      ctx.fill();

      // Main sculpted granite peak
      ctx.fillStyle = '#7e8893';
      ctx.beginPath();
      ctx.moveTo(rx - 9 * rs, ry + 1.5 * rs);
      ctx.lineTo(rx - 6 * rs, ry - 8.5 * rs);
      ctx.lineTo(rx + 2.5 * rs, ry - 10.2 * rs);
      ctx.lineTo(rx + 7.8 * rs, ry + 1.5 * rs);
      ctx.closePath();
      ctx.fill();

      // Sunlit top-left facet
      ctx.fillStyle = '#b9c2cb';
      ctx.beginPath();
      ctx.moveTo(rx - 6 * rs, ry - 8.5 * rs);
      ctx.lineTo(rx + 2.5 * rs, ry - 10.2 * rs);
      ctx.lineTo(rx + 0.5 * rs, ry - 2.5 * rs);
      ctx.lineTo(rx - 8 * rs, ry - 1 * rs);
      ctx.closePath();
      ctx.fill();

      // Lush moss cushions & shimmering cyan crystal vein
      ctx.fillStyle = pal.snowCovered ? '#eef6ff' : '#699e56';
      ctx.beginPath();
      ctx.ellipse(rx - 3.5 * rs, ry - 6.8 * rs, 3.2 * rs, 1.5 * rs, -0.25, 0, Math.PI * 2);
      ctx.ellipse(rx + 5.2 * rs, ry - 2.5 * rs, 2.2 * rs, 1.1 * rs, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 232, 255, 0.78)';
      ctx.lineWidth = 1.0 * rs;
      ctx.beginPath();
      ctx.moveTo(rx - 1.5 * rs, ry - 4.5 * rs);
      ctx.lineTo(rx + 2.2 * rs, ry - 6.8 * rs);
      ctx.lineTo(rx + 3.4 * rs, ry - 3.2 * rs);
      ctx.stroke();
    } else if (res.type === 'herb') {
      // Rich storybook lavender & chamomile medicinal herb bouquet
      ctx.fillStyle = 'rgba(18, 28, 34, 0.18)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1.5 * s, 6.5 * s, 3.0 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sage leaf base
      ctx.fillStyle = '#488d60';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.ellipse(sx + i * 2.2 * s, sy - 2.2 * s, 2.2 * s, 3.4 * s, i * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      // Lavender purple flower spikes
      const sway = Math.sin(world.elapsed * 2.2 + tile.gx) * 0.9 * s;
      const spikes = [-3.2, -1.0, 1.2, 3.4];
      for (const ox of spikes) {
        ctx.strokeStyle = '#5c9c6b';
        ctx.lineWidth = 0.9 * s;
        ctx.beginPath();
        ctx.moveTo(sx + ox * s, sy - 1.5 * s);
        ctx.lineTo(sx + ox * s + sway, sy - 9.2 * s);
        ctx.stroke();
        ctx.fillStyle = ox % 2 === 0 ? '#a982e8' : '#c6a4ff';
        ctx.beginPath();
        ctx.ellipse(sx + ox * s + sway, sy - 8.5 * s, 1.3 * s, 2.4 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Tiny golden chamomile accents
      ctx.fillStyle = '#fff5d6';
      ctx.beginPath();
      ctx.arc(sx - 2 * s, sy - 4.5 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.arc(sx + 2.4 * s, sy - 4.8 * s, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (res.type === 'berry') {
      ctx.fillStyle = 'rgba(18, 28, 34, 0.2)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1.8 * s, 8.2 * s, 3.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e8a48';
      ctx.beginPath();
      ctx.arc(sx - 3 * s, sy - 2 * s, 4.2 * s, 0, Math.PI * 2);
      ctx.arc(sx + 3 * s, sy - 2 * s, 3.8 * s, 0, Math.PI * 2);
      ctx.arc(sx, sy - 4.5 * s, 4.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e85a64';
      ctx.beginPath();
      ctx.arc(sx - 2 * s, sy - 4 * s, 1.2 * s, 0, Math.PI * 2);
      ctx.arc(sx + 2.5 * s, sy - 2.5 * s, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEraFlourishes(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    nightFactor: number,
  ): void {
    const s = cam.zoom;
    // Era 4+ (Lantern City & beyond): cozy festive bunting / warm lantern strings between adjacent plaza landmarks
    if (world.era >= 4) {
      const anchors = world.buildings.filter(
        (b) =>
          b.progress >= 1 &&
          (b.kind === 'market' || b.kind === 'fountain' || b.kind === 'clocktower' || b.kind === 'lantern'),
      );
      if (anchors.length >= 2) {
        ctx.save();
        let drawn = 0;
        for (let i = 0; i < anchors.length && drawn < 4; i++) {
          for (let j = i + 1; j < anchors.length && drawn < 4; j++) {
            const a = anchors[i];
            const b = anchors[j];
            const dist = Math.hypot(a.gx - b.gx, a.gy - b.gy);
            // Only string festive garlands across tight cozy plaza spans (never stretched across empty fields!)
            if (dist < 1.8 || dist > 3.85) continue;
            const pa = gridToScreen(a.gx, a.gy, (tileAt(world, a.gx, a.gy)?.elevation ?? 1) + 1.15, cam, viewW, viewH, world.gridW, world.gridH);
            const pb = gridToScreen(b.gx, b.gy, (tileAt(world, b.gx, b.gy)?.elevation ?? 1) + 1.15, cam, viewW, viewH, world.gridW, world.gridH);
            if (pa.x < -80 || pa.x > viewW + 80 || pb.x < -80 || pb.x > viewW + 80) continue;
            const sag = (6 + dist * 2.5) * s + Math.sin(world.elapsed * 2.1 + i) * 1.1 * s;
            const mx = (pa.x + pb.x) * 0.5;
            const my = (pa.y + pb.y) * 0.5 + sag;
            ctx.strokeStyle = nightFactor > 0.3 ? 'rgba(130, 108, 86, 0.45)' : 'rgba(110, 86, 64, 0.36)';
            ctx.lineWidth = 0.75 * s;
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
            ctx.stroke();

            const bulbColors = ['#ffd97a', '#ff8b7b', '#fff3c4', '#7ed6ff', '#ffb6c8'];
            for (let k = 1; k <= 5; k++) {
              const t = k / 6;
              const u = 1 - t;
              const bx = u * u * pa.x + 2 * u * t * mx + t * t * pb.x;
              const by = u * u * pa.y + 2 * u * t * my + t * t * pb.y;
              if (nightFactor > 0.25) {
                ctx.fillStyle = 'rgba(255, 224, 132, 0.35)';
                ctx.beginPath();
                ctx.arc(bx, by + 1.4 * s, 3.6 * s, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fff0a8';
                ctx.beginPath();
                ctx.arc(bx, by + 1.4 * s, 1.55 * s, 0, Math.PI * 2);
                ctx.fill();
              } else {
                // Crisp miniature festive pennant triangle by day
                ctx.fillStyle = bulbColors[(k + i) % bulbColors.length];
                ctx.beginPath();
                ctx.moveTo(bx - 1.7 * s, by + 0.3 * s);
                ctx.lineTo(bx + 1.7 * s, by + 0.3 * s);
                ctx.lineTo(bx, by + 3.4 * s);
                ctx.closePath();
                ctx.fill();
              }
            }
            drawn++;
          }
        }
        ctx.restore();
      }
    }

    // Era 7 (Sky Sanctuary): shimmering golden astrolabe orbit & starlight waterfall dust around sky_wonder
    if (world.era >= 7) {
      const wonder = world.buildings.find((b) => b.kind === 'sky_wonder' && b.progress >= 1);
      if (wonder) {
        const elev = tileAt(world, wonder.gx, wonder.gy)?.elevation ?? 4;
        const pos = gridToScreen(wonder.gx, wonder.gy, elev + 2.4, cam, viewW, viewH, world.gridW, world.gridH);
        if (pos.x > -100 && pos.x < viewW + 100 && pos.y > -100 && pos.y < viewH + 100) {
          ctx.save();
          ctx.translate(pos.x, pos.y);
          ctx.strokeStyle = `rgba(247, 220, 140, ${(0.38 + nightFactor * 0.3).toFixed(2)})`;
          ctx.lineWidth = 1.15 * s;
          ctx.beginPath();
          ctx.ellipse(0, 0, 32 * s, 11 * s, Math.sin(world.elapsed * 0.22) * 0.14, 0, Math.PI * 2);
          ctx.stroke();
          // Orbiting star mote
          const ang = world.elapsed * 0.85;
          const ox = Math.cos(ang) * 32 * s;
          const oy = Math.sin(ang) * 11 * s;
          ctx.fillStyle = '#d8ffff';
          ctx.beginPath();
          ctx.arc(ox, oy, 2.2 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  private drawWaterReflections(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    atmo: SampledAtmosphere,
  ): void {
    const refs = this.terrainCache.refreshWaterfrontIndex(world);
    if (!refs.length) return;
    const s = cam.zoom;
    const isNight = atmo.nightFactor > 0.22;
    const isCanal = world.archStyle === 'oriental' || world.tribeId === 'tribe_yingxue';
    const isAstral = world.tribeId === 'tribe_xingqiong';

    ctx.save();
    if (isNight) {
      // Multi-ribbon shimmering lantern/window reflections dancing down the river!
      const colCore = isCanal
        ? `rgba(255, 132, 88, ${(0.38 * atmo.nightFactor).toFixed(3)})`
        : isAstral
          ? `rgba(156, 226, 255, ${(0.38 * atmo.nightFactor).toFixed(3)})`
          : `rgba(255, 212, 126, ${(0.38 * atmo.nightFactor).toFixed(3)})`;
      const colSoft = isCanal
        ? `rgba(255, 178, 122, ${(0.22 * atmo.nightFactor).toFixed(3)})`
        : isAstral
          ? `rgba(216, 246, 255, ${(0.22 * atmo.nightFactor).toFixed(3)})`
          : `rgba(255, 236, 176, ${(0.22 * atmo.nightFactor).toFixed(3)})`;

      ctx.fillStyle = colCore;
      ctx.beginPath();
      for (const ref of refs) {
        const wPos = gridToScreen(ref.waterGx, ref.waterGy, 0, cam, viewW, viewH, world.gridW, world.gridH);
        if (wPos.x < -36 || wPos.x > viewW + 36 || wPos.y < -36 || wPos.y > viewH + 36) continue;
        for (let r = 0; r < 3; r++) {
          const shimmer = Math.sin(world.elapsed * 3.1 + ref.gx * 1.3 + r * 1.9) * (1.8 + r * 0.9) * s;
          const rx = (8.8 - r * 2.1) * s;
          const ry = (2.2 - r * 0.35) * s;
          const ryY = wPos.y + (2.5 + r * 4.4) * s;
          ctx.moveTo(wPos.x + shimmer + rx, ryY);
          ctx.ellipse(wPos.x + shimmer, ryY, rx, ry, 0, 0, Math.PI * 2);
        }
      }
      ctx.fill();

      ctx.fillStyle = colSoft;
      ctx.beginPath();
      for (const ref of refs) {
        const wPos = gridToScreen(ref.waterGx, ref.waterGy, 0, cam, viewW, viewH, world.gridW, world.gridH);
        if (wPos.x < -36 || wPos.x > viewW + 36 || wPos.y < -36 || wPos.y > viewH + 36) continue;
        const shimmer = Math.sin(world.elapsed * 3.6 + ref.gy) * 1.4 * s;
        ctx.moveTo(wPos.x + shimmer + 4.5 * s, wPos.y + 4.5 * s);
        ctx.ellipse(wPos.x + shimmer, wPos.y + 4.5 * s, 4.5 * s, 1.3 * s, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 248, 232, 0.16)';
      ctx.beginPath();
      for (const ref of refs) {
        const wPos = gridToScreen(ref.waterGx, ref.waterGy, 0, cam, viewW, viewH, world.gridW, world.gridH);
        if (wPos.x < -30 || wPos.x > viewW + 30 || wPos.y < -30 || wPos.y > viewH + 30) continue;
        const shimmer = Math.sin(world.elapsed * 2.8 + ref.gx) * 2.2 * s;
        ctx.moveTo(wPos.x + shimmer + 9 * s, wPos.y + 4 * s);
        ctx.ellipse(wPos.x + shimmer, wPos.y + 4 * s, 9 * s, 4.2 * s, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  /** Draws soft V-shaped water wakes trailing behind boats, merchant ships, and swimming ducks. */
  private drawWaterWakes(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
  ): void {
    const s = cam.zoom;
    ctx.save();
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.38)';
    ctx.lineWidth = 1.05 * s;
    ctx.beginPath();

    const addWake = (gx: number, gy: number, vy: number, size: number, phase: number) => {
      const pos = gridToScreen(gx, gy, 0, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -45 || pos.x > viewW + 45 || pos.y < -45 || pos.y > viewH + 45) return;
      const trailDir = vy >= 0 ? -1 : 1;
      for (let k = 1; k <= 3; k++) {
        const pulse = ((world.elapsed * 0.95 + phase + k * 0.33) % 1);
        const dist = (4 + pulse * 14) * size * s;
        const spread = (3.5 + pulse * 8.5) * size * s;
        const bx = pos.x - trailDir * dist * 0.72;
        const by = pos.y + trailDir * dist * 0.38 + 2.5 * s;
        ctx.moveTo(bx - spread * 0.45, by - spread * 0.25);
        ctx.quadraticCurveTo(bx, by + spread * 0.12, bx + spread * 0.55, by + spread * 0.28);
      }
    };

    for (const w of world.wildlife) {
      if (w.kind === 'boat') addWake(w.gx, w.gy, w.vy, 1.0, w.phase * 0.2);
      else if (w.kind === 'duck') addWake(w.gx, w.gy, w.vy, 0.62, w.phase * 0.3);
    }
    if (world.merchantShip && world.merchantShip.state !== 'docked') {
      addWake(
        world.merchantShip.gx,
        world.merchantShip.gy,
        world.merchantShip.state === 'arriving' ? 1 : -1,
        1.35,
        0,
      );
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Subtle cool sky-sheen puddles along stone roads during rain/storms (batched single fill). */
  private drawWetRoadSheen(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    snowCovered: boolean,
    nightFactor: number,
  ): void {
    const {wet,thaw}=conditions(world);
    const moisture=Math.max(wet,thaw);
    if (snowCovered || !moisture) return;
    if (this.terrainCache.roadTiles.length === 0) return;
    const s = cam.zoom;
    ctx.save();
    ctx.globalAlpha*=Math.sqrt(moisture);
    ctx.fillStyle = nightFactor > 0.35 ? 'rgba(176, 205, 240, 0.16)' : 'rgba(216, 238, 250, 0.22)';
    ctx.beginPath();
    for (let i = 0; i < this.terrainCache.roadTiles.length; i += 2) {
      const t = this.terrainCache.roadTiles[i];
      if (t.roadLevel < 2 && !thaw) continue;
      const pos = gridToScreen(t.gx, t.gy, t.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -25 || pos.x > viewW + 25 || pos.y < -25 || pos.y > viewH + 25) continue;
      const rx = (2+moisture*4) * s;
      const ry = (1+moisture*1.5) * s;
      if (thaw && (i%6===0)) {
        ctx.save();
        ctx.fillStyle='#e5f6ff';
        ctx.globalAlpha*=thaw*.74;
        ctx.fillRect(pos.x-4*s,pos.y-2*s,9*s*thaw,2*s);
        ctx.restore();
      }
      ctx.moveTo(pos.x + rx, pos.y + 1 * s);
      ctx.ellipse(pos.x, pos.y + 1 * s, rx, ry, -0.25, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  /** Leaves delicate melting footprints behind villagers & pets walking through winter snow. */
  private updateAndDrawSnowTracks(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
  ): void {
    const now = world.elapsed;
    if (now < this.lastTrackElapsed) {
      this.snowTracks.length = 0;
      this.lastTrackElapsed = now;
    }
    if (world.season==='winter' && now-this.lastTrackElapsed>=.52) {
      this.lastTrackElapsed = now;
      for (const v of world.villagers) {
        if (v.path.length === 0) continue;
        const t = tileAt(world, v.gx, v.gy);
        if (!t || t.terrain === 'water' || t.bridge) continue;
        this.snowTracks.push({ gx: v.gx, gy: v.gy, elev: t.elevation, born: now, small: v.stage === 'child' });
      }
      for (const p of world.pets) {
        if (Math.hypot(p.targetGx - p.gx, p.targetGy - p.gy) <= 0.25) continue;
        const t = tileAt(world, p.gx, p.gy);
        if (!t || t.terrain === 'water' || t.bridge) continue;
        this.snowTracks.push({ gx: p.gx, gy: p.gy, elev: t.elevation, born: now, small: true });
      }
      const excess=this.snowTracks.length-240;
      if (excess>0) this.snowTracks.splice(0,excess);
    }

    const maxAge=world.weather==='blizzard'?3.5:8.5;
    while (this.snowTracks.length > 0 && now - this.snowTracks[0].born > maxAge) {
      this.snowTracks.shift();
    }
    if (this.snowTracks.length === 0) return;

    const s = cam.zoom;
    ctx.save();
    for (const tr of this.snowTracks) {
      const age = now - tr.born;
      const alpha = Math.max(0, (1 - age / maxAge) * 0.34);
      if (alpha <= 0.02) continue;
      const pos = gridToScreen(tr.gx, tr.gy, tr.elev, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -15 || pos.x > viewW + 15 || pos.y < -15 || pos.y > viewH + 15) continue;
      const r = (tr.small ? 1.15 : 1.65) * s;
      ctx.fillStyle = `rgba(116, 146, 174, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(pos.x - r * 0.7, pos.y + 0.5 * s, r, r * 0.55, 0.2, 0, Math.PI * 2);
      ctx.moveTo(pos.x+r*1.7,pos.y+1.4*s);
      ctx.ellipse(pos.x + r * 0.7, pos.y + 1.4 * s, r, r * 0.55, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawNightAuroraRibbon(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    world: WorldState,
    atmo: SampledAtmosphere,
  ): void {
    if (atmo.nightFactor <= 0.35) return;
    const isPolar = world.biome === 'alpine' || world.tribeId === 'tribe_lindong' || world.season === 'winter';
    const strength = Math.max(world.auroraIntensity, isPolar ? atmo.nightFactor * 0.52 : 0);
    if (strength <= 0.08) return;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const t = world.elapsed * 0.24;
    const a = Math.min(0.22, strength * atmo.nightFactor * 0.22);
    const grad = ctx.createLinearGradient(viewW * 0.35, 0, viewW, viewH * 0.32);
    grad.addColorStop(0, 'rgba(72, 238, 198, 0)');
    grad.addColorStop(0.35, `rgba(76, 242, 196, ${a.toFixed(3)})`);
    grad.addColorStop(0.68, `rgba(128, 194, 255, ${(a * 0.85).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(186, 134, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(viewW * 0.32, 0);
    for (let x = viewW * 0.32; x <= viewW + 40; x += 48) {
      ctx.lineTo(x, viewH * 0.07 + Math.sin(x * 0.0055 + t) * 18 + Math.cos(x * 0.011 - t * 0.7) * 8);
    }
    ctx.lineTo(viewW + 40, viewH * 0.26);
    for (let x = viewW + 40; x >= viewW * 0.32; x -= 48) {
      ctx.lineTo(x, viewH * 0.2 + Math.sin(x * 0.0055 + t + 0.8) * 14);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawVolumetricGodRays(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    world: WorldState,
  ): void {
    const h = world.timeOfDay;
    const isDawn = h >= 5.8 && h <= 8.6;
    const isDusk = h >= 16.4 && h <= 18.9;
    if ((!isDawn && !isDusk) || world.weather === 'rain' || world.weather === 'blizzard') return;

    const strength = isDawn
      ? Math.sin(((h - 5.8) / 2.8) * Math.PI) * 0.065
      : Math.sin(((h - 16.4) / 2.5) * Math.PI) * 0.078;
    if (strength <= 0.01) return;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rayColor = isDawn ? `rgba(255, 224, 178, ${strength.toFixed(3)})` : `rgba(255, 174, 108, ${strength.toFixed(3)})`;
    const tilt = isDawn ? 180 : -180;

    for (let i = 0; i < 4; i++) {
      const rx = viewW * (0.18 + i * 0.22) + Math.sin(world.elapsed * 0.2 + i) * 28;
      ctx.save();
      ctx.transform(1, 0, tilt / viewH, 1, rx, 0);
      const grad = ctx.createLinearGradient(-65, 0, 100, 0);
      grad.addColorStop(0, 'rgba(255, 200, 140, 0)');
      grad.addColorStop(.43, rayColor);
      grad.addColorStop(1, 'rgba(255, 200, 140, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-65, 0, 165, viewH);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPomodoroBeacon(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
  ): void {
    if (!world.pomodoro.active) return;
    const hub = world.buildings.find((b) => b.kind === 'fountain') ?? world.buildings.find((b) => b.kind === 'campfire');
    if (!hub) return;
    const pos = gridToScreen(hub.gx, hub.gy, 1, cam, viewW, viewH, world.gridW, world.gridH);
    const pulse = 0.88 + Math.sin(world.elapsed * 3) * 0.12;
    const w = 22 * cam.zoom * pulse;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const grad = ctx.createLinearGradient(pos.x, pos.y, pos.x, 0);
    grad.addColorStop(0, 'rgba(255, 218, 128, 0.34)');
    grad.addColorStop(0.55, 'rgba(255, 218, 128, 0.12)');
    grad.addColorStop(1, 'rgba(255, 218, 128, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pos.x - w * 0.7, pos.y);
    ctx.lineTo(pos.x + w * 0.7, pos.y);
    ctx.lineTo(pos.x + w * 1.6, 0);
    ctx.lineTo(pos.x - w * 1.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawSeasonalDecor(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    isSnowy: boolean,
    nightFactor: number,
  ): void {
    const s = cam.zoom;
    // Cozy winter snowman near village heart!
    if (isSnowy) {
      const hub = world.buildings.find((b) => b.kind === 'fountain') ?? world.buildings.find((b) => b.kind === 'campfire');
      if (hub) {
        const pos = gridToScreen(hub.gx + 1.2, hub.gy + 0.8, 1, cam, viewW, viewH, world.gridW, world.gridH);
        ctx.fillStyle = '#f8fbff';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 3 * s, 4.2 * s, 0, Math.PI * 2);
        ctx.arc(pos.x, pos.y - 8.5 * s, 3 * s, 0, Math.PI * 2);
        ctx.fill();
        // Little crimson scarf
        ctx.fillStyle = '#d9534f';
        ctx.fillRect(pos.x - 2.8 * s, pos.y - 6.8 * s, 5.6 * s, 1.5 * s);
        // Tiny carrot nose
        ctx.fillStyle = '#f08b36';
        ctx.beginPath();
        ctx.arc(pos.x + 2.5 * s, pos.y - 8.6 * s, 1 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Floating festive sky lanterns OR Hot-Air Balloon Festival parade!
    if (world.festival?.name === '天空热气球节') {
      const cols = ['#e06a53', '#529ec4', '#e5b557', '#c972a4', '#6eb878'];
      for (let i = 0; i < 5; i++) {
        const bx = ((i * 210 + world.elapsed * (16 + i * 3)) % (viewW + 120)) - 60;
        const by = viewH * (0.2 + (i % 3) * 0.14) + Math.sin(world.elapsed * 1.5 + i) * 14;
        drawFestivalBalloon(ctx, bx, by, 1 + .18*(i % 3), cols[i]);
      }
    } else if (world.festival || (world.era >= 7 && nightFactor > 0.45 && world.tribeId !== 'tribe_xingqiong')) {
      ctx.save();
      const lanternGlow = getGlowSprite('warm');
      for (let i = 0; i < 10; i++) {
        const lx = ((i * 157 + world.elapsed * (11 + (i % 4) * 2.5)) % (viewW + 80)) - 40;
        const ly = viewH - (((world.elapsed * (16 + (i % 3) * 5) + i * i * 47 + i * 59) % (viewH + 60)));
        ctx.globalAlpha = 0.72;
        ctx.drawImage(lanternGlow, lx - 11, ly - 11, 22, 22);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = '#f39c51';
        ctx.beginPath();
        ctx.roundRect(lx - 2.2, ly - 3.2, 4.4, 5.6, 1.4);
        ctx.fill();
        ctx.fillStyle = '#fff4b3';
        ctx.fillRect(lx - 1.2, ly - 0.8, 2.4, 2.6);
      }
      ctx.restore();
    } else if (world.tribeId === 'tribe_xingqiong' && nightFactor > 0.35) {
      // Delicate drifting star-motes rising softly from the floating crystal islands
      ctx.save();
      const coolGlow = getGlowSprite('cool');
      for (let i = 0; i < 9; i++) {
        const lx = ((i * 179 + world.elapsed * (8 + (i % 3) * 2)) % (viewW + 60)) - 30;
        const ly = viewH * 0.85 - (((world.elapsed * (12 + (i % 3) * 4) + i * 97) % (viewH * 0.65)));
        const tw = 0.4 + 0.6 * Math.sin(world.elapsed * 2.4 + i * 1.9);
        ctx.globalAlpha = 0.45 * tw * nightFactor;
        ctx.drawImage(coolGlow, lx - 8, ly - 8, 16, 16);
        ctx.globalAlpha = 0.85 * tw * nightFactor;
        ctx.fillStyle = '#e8faff';
        ctx.beginPath();
        ctx.arc(lx, ly, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawAtmosphereEffects(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
  ): void {
    const s = cam.zoom;
    for (const p of world.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      if (p.kind === 'rain') {
        if (p.x < 0 || p.x > viewW+4 || p.y < -14 || p.y > viewH) continue;
        this.rainBands[Math.min(15, Math.floor(alpha * 16))].push(p.x, p.y);
      } else if (p.kind === 'snow' || p.kind === 'petal' || p.kind === 'leaf_autumn') {
        if (p.x < -p.size || p.x > viewW+p.size || p.y < -p.size || p.y > viewH+p.size) continue;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.88;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size, p.size * (p.kind === 'snow' ? 1 : 0.62), p.life * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        const pos = gridToScreen(p.x, p.y, p.z, cam, viewW, viewH, world.gridW, world.gridH);
        ctx.globalAlpha = alpha;
        if (p.kind === 'ripple') {
          const rad = (1 - alpha) * 14 * s + 2 * s;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.2 * s;
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y, rad, rad * 0.5, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'note') {
          ctx.fillStyle = p.color;
          ctx.font = `700 ${Math.round(11 * s)}px "SF Pro Rounded", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('♪', pos.x, pos.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, p.size * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    // Batch visible raindrops by opacity without allocating a path per drop.
    for (let i = 0; i < this.rainBands.length; i++) {
      const points = this.rainBands[i];
      if (!points.length) continue;
      ctx.strokeStyle = '#c3e4ff';
      ctx.globalAlpha = (i + .5) / 16 * .65;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let j = 0; j < points.length; j += 2) {
        ctx.moveTo(points[j], points[j + 1]);
        ctx.lineTo(points[j] - 4, points[j + 1] + 14);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      points.length = 0;
    }

    for (const fw of world.fireworks) {
      const pos = gridToScreen(fw.gx, fw.gy, fw.z, cam, viewW, viewH, world.gridW, world.gridH);
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const m of world.meteors) {
      const pos = gridToScreen(m.gx, m.gy, m.z, cam, viewW, viewH, world.gridW, world.gridH);
      const grad = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, 14 * s);
      grad.addColorStop(0, '#fff7cc');
      grad.addColorStop(0.45, '#ff8a3d');
      grad.addColorStop(1, 'rgba(255, 92, 40, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 14 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawVillagerBubbles(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
  ): void {
    ctx.save();
    ctx.font = '500 11px "SF Pro Rounded", "PingFang SC", -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const occupied: { x: number; y: number; width: number; text: string }[] = [];
    function reserve(x: number, y: number, width: number, text: string) {
      if (occupied.length >= 3 || x < width/2 || x > viewW - width/2 || y < 12 || y > viewH - 12) return false;
      if (occupied.some(b => b.text === text ||
        (Math.abs(b.y - y) < 32 && Math.abs(b.x - x) < (b.width + width) / 2 + 18))) return false;
      occupied.push({ x, y, width, text });
      return true;
    }

    for (const v of world.villagers) {
      if (!v.bubble) continue;
      const t = tileAt(world, v.gx, v.gy);
      const pos = gridToScreen(v.gx, v.gy, t?.bridge ? bridgeElevation(world, t, v.gx, v.gy) : t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      const bx = pos.x;
      const by = pos.y - (world.weather === 'rain' || world.weather === 'storm' ? 37 : 30) * cam.zoom - 10;
      const alpha = Math.min(1, v.bubble.ttl * 1.4);
      const textW = ctx.measureText(v.bubble.text).width;
      const bw = textW + 14;
      const bh = 21;
      if (!reserve(bx, by, bw, v.bubble.text)) continue;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(22, 21, 19, 0.8)';
      ctx.beginPath();
      ctx.roundRect(bx - bw * 0.5, by - bh * 0.5, bw, bh, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(246, 226, 188, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f8f3e8';
      ctx.fillText(v.bubble.text, bx, by + 0.5);
    }

    // Cute tiny pet bubbles (meow / woof / zZ / heart)
    for (const pet of world.pets) {
      if (!pet.bubble) continue;
      const t = tileAt(world, pet.gx, pet.gy);
      const pos = gridToScreen(pet.gx, pet.gy, t?.bridge ? bridgeElevation(world, t, pet.gx, pet.gy) : t?.elevation ?? 1, cam, viewW, viewH, world.gridW, world.gridH);
      const bx = pos.x;
      const by = pos.y - (14 + roofLift(world,pet)) * cam.zoom - 9;
      const alpha = Math.min(1, pet.bubble.ttl * 1.4);
      const textW = ctx.measureText(pet.bubble.text).width;
      const bw = textW + 12;
      const bh = 18;
      if (!reserve(bx, by, bw, pet.bubble.text)) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(28, 24, 20, 0.78)';
      ctx.beginPath();
      ctx.roundRect(bx - bw * 0.5, by - bh * 0.5, bw, bh, 8);
      ctx.fill();
      ctx.fillStyle = '#fce8be';
      ctx.fillText(pet.bubble.text, bx, by + 0.5);
    }

    ctx.restore();
  }

  private drawCommunityEvent(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    sx: number,
    sy: number,
    s: number,
    nightFactor: number,
  ): void {
    const ev = world.activeEvent;
    if (!ev) return;

    ctx.save();
    // Soft warm ground halo under the neighborhood gathering
    const halo = ctx.createRadialGradient(sx, sy, 2 * s, sx, sy, 34 * s);
    halo.addColorStop(0, `rgba(255, 206, 118, ${(0.22 + nightFactor * 0.25).toFixed(2)})`);
    halo.addColorStop(1, 'rgba(255, 206, 118, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 34 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (ev.kind === 'outdoor_cinema') {
      // Wooden poles & glowing white movie screen
      ctx.strokeStyle = '#6c4d35';
      ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 15 * s, sy + 1 * s);
      ctx.lineTo(sx - 15 * s, sy - 23 * s);
      ctx.moveTo(sx + 15 * s, sy + 1 * s);
      ctx.lineTo(sx + 15 * s, sy - 23 * s);
      ctx.stroke();

      ctx.fillStyle = '#fbf7ec';
      ctx.fillRect(sx - 14 * s, sy - 22 * s, 28 * s, 16 * s);
      // Animated vintage film scene tint on screen
      const flick = 0.78 + Math.sin(world.elapsed * 9) * 0.14;
      ctx.fillStyle = `rgba(116, 174, 224, ${(flick * 0.42).toFixed(2)})`;
      ctx.fillRect(sx - 12.5 * s, sy - 20.5 * s, 25 * s, 13 * s);
      ctx.fillStyle = '#ffe599';
      ctx.beginPath();
      ctx.arc(sx + Math.sin(world.elapsed * 1.4) * 5 * s, sy - 15 * s, 3 * s, 0, Math.PI * 2);
      ctx.fill();

      // Projector stand & volumetric cone of light
      ctx.fillStyle = '#3c424f';
      ctx.fillRect(sx - 2 * s, sy + 6 * s, 4 * s, 4 * s);
      const beam = ctx.createLinearGradient(sx, sy + 6 * s, sx, sy - 16 * s);
      beam.addColorStop(0, 'rgba(255, 245, 204, 0.35)');
      beam.addColorStop(1, 'rgba(255, 245, 204, 0.03)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 6 * s);
      ctx.lineTo(sx - 14 * s, sy - 22 * s);
      ctx.lineTo(sx + 14 * s, sy - 22 * s);
      ctx.closePath();
      ctx.fill();
    } else if (ev.kind === 'bbq_night') {
      // Red-and-cream striped night BBQ stall + glowing charcoal grill + hanging lanterns
      ctx.fillStyle = '#734b2e';
      ctx.fillRect(sx - 13 * s, sy - 7 * s, 26 * s, 8 * s);
      // Glowing embers on grill
      const ember = 0.7 + Math.sin(world.elapsed * 8) * 0.25;
      ctx.fillStyle = `rgba(255, 118, 52, ${ember.toFixed(2)})`;
      ctx.fillRect(sx - 9 * s, sy - 8.5 * s, 18 * s, 2.5 * s);
      // Canopy poles & awning
      ctx.strokeStyle = '#5c3c24';
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 13 * s, sy + 1 * s);
      ctx.lineTo(sx - 13 * s, sy - 19 * s);
      ctx.moveTo(sx + 13 * s, sy + 1 * s);
      ctx.lineTo(sx + 13 * s, sy - 19 * s);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#d95345' : '#fdf2d8';
        ctx.fillRect(sx - 15 * s + i * 5 * s, sy - 22 * s, 5 * s, 5.5 * s);
      }
      // Swaying red lanterns
      const sway = Math.sin(world.elapsed * 3) * 1.4 * s;
      ctx.fillStyle = '#ff654f';
      ctx.beginPath();
      ctx.arc(sx - 12 * s + sway, sy - 14 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.arc(sx + 12 * s + sway, sy - 14 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (ev.kind === 'river_lanterns') {
      // Floating lotus wish lanterns drifting gently!
      for (let i = 0; i < 6; i++) {
        const lx = sx + (i - 2.5) * 9 * s + Math.sin(world.elapsed * 1.3 + i * 1.5) * 3 * s;
        const ly = sy + Math.cos(world.elapsed * 1.1 + i * 2.1) * 5 * s;
        const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 7 * s);
        glow.addColorStop(0, 'rgba(255, 224, 148, 0.85)');
        glow.addColorStop(1, 'rgba(255, 160, 120, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, ly, 7 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff9eb8';
        ctx.beginPath();
        ctx.ellipse(lx, ly + 0.8 * s, 3.6 * s, 1.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff5b8';
        ctx.beginPath();
        ctx.arc(lx, ly - 0.6 * s, 1.3 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ev.kind === 'lawn_concert') {
      // Cozy picnic rug + acoustic stage + festive bunting flags
      ctx.fillStyle = 'rgba(224, 142, 94, 0.72)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1 * s, 17 * s, 8.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#735036';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 14 * s, sy);
      ctx.lineTo(sx - 14 * s, sy - 18 * s);
      ctx.moveTo(sx + 14 * s, sy);
      ctx.lineTo(sx + 14 * s, sy - 18 * s);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 240, 200, 0.7)';
      ctx.lineWidth = 0.9 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 14 * s, sy - 17 * s);
      ctx.quadraticCurveTo(sx, sy - 12 * s, sx + 14 * s, sy - 17 * s);
      ctx.stroke();
      const flagColors = ['#ff8585', '#ffd86b', '#7be3a8', '#7ac8ff', '#e49bff'];
      for (let i = 0; i < 5; i++) {
        const fx = sx - 10 * s + i * 5 * s;
        ctx.fillStyle = flagColors[i];
        ctx.beginPath();
        ctx.moveTo(fx - 2 * s, sy - 15.2 * s);
        ctx.lineTo(fx + 2 * s, sy - 15.2 * s);
        ctx.lineTo(fx, sy - 11.2 * s);
        ctx.closePath();
        ctx.fill();
      }
    } else if (ev.kind === 'steam_expo') {
      // Spinning brass clockwork exhibition booth!
      ctx.fillStyle = '#5e5045';
      ctx.fillRect(sx - 12 * s, sy - 8 * s, 24 * s, 9 * s);
      ctx.save();
      ctx.translate(sx, sy - 15 * s);
      ctx.rotate(world.elapsed * 1.8);
      ctx.strokeStyle = '#e5b352';
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5 * s, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 5 * s, Math.sin(a) * 5 * s);
        ctx.lineTo(Math.cos(a) * 9 * s, Math.sin(a) * 9 * s);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawCeremony(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cer: WorldCeremony,
    sx: number,
    sy: number,
    s: number,
    nightFactor: number,
  ): void {
    ctx.save();
    if (cer.kind === 'wedding') {
      // Romantic floral wedding arch + crimson carpet + floating pink/ivory balloons!
      const halo = ctx.createRadialGradient(sx, sy, 2 * s, sx, sy, 32 * s);
      halo.addColorStop(0, `rgba(255, 178, 204, ${(0.28 + nightFactor * 0.22).toFixed(2)})`);
      halo.addColorStop(1, 'rgba(255, 178, 204, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 32 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crimson wedding aisle carpet
      ctx.fillStyle = '#c94352';
      ctx.beginPath();
      ctx.moveTo(sx - 9 * s, sy + 1 * s);
      ctx.lineTo(sx + 9 * s, sy + 1 * s);
      ctx.lineTo(sx + 13 * s, sy + 14 * s);
      ctx.lineTo(sx - 13 * s, sy + 14 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f5d27a';
      ctx.lineWidth = 1.0 * s;
      ctx.stroke();

      const arch = getSprite('props', 15);
      if (arch) paint(ctx, arch, sx, sy + 4*s, 44*s);
      else {
        // Sculpted floral arch frame
        ctx.strokeStyle = '#5a8e54';
        ctx.lineWidth = 3.2 * s;
        ctx.beginPath();
        ctx.arc(sx, sy - 11 * s, 14 * s, Math.PI, 0);
        ctx.stroke();
        ctx.strokeStyle = '#6c4d35';
        ctx.lineWidth = 2.0 * s;
        ctx.beginPath();
        ctx.moveTo(sx - 14 * s, sy + 2 * s);
        ctx.lineTo(sx - 14 * s, sy - 11 * s);
        ctx.moveTo(sx + 14 * s, sy + 2 * s);
        ctx.lineTo(sx + 14 * s, sy - 11 * s);
        ctx.stroke();

        // Rose & sakura blossoms clustered along the arch
        const archCols = ['#ff85a8', '#fff4f7', '#ffb5c8', '#ffe085'];
        for (let i = 0; i <= 8; i++) {
          const a = Math.PI + (i / 8) * Math.PI;
          const bx = sx + Math.cos(a) * 14 * s;
          const by = sy - 11 * s + Math.sin(a) * 14 * s;
          ctx.fillStyle = archCols[i % archCols.length];
          ctx.beginPath();
          ctx.arc(bx, by, 2.5 * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Floating twin festive balloons
      const bob = Math.sin(world.elapsed * 2.4) * 2 * s;
      ctx.fillStyle = '#ff94b6';
      ctx.beginPath();
      ctx.arc(sx - 18 * s, sy - 20 * s + bob, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath();
      ctx.arc(sx + 18 * s, sy - 21 * s - bob, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (cer.kind === 'funeral') {
      // Serene white floral wreath + warm glowing memorial candles + ascending soul beam!
      const beam = ctx.createLinearGradient(sx, sy, sx, sy - 44 * s);
      beam.addColorStop(0, 'rgba(255, 244, 206, 0.36)');
      beam.addColorStop(1, 'rgba(206, 232, 255, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(sx - 11 * s, sy + 1 * s);
      ctx.lineTo(sx + 11 * s, sy + 1 * s);
      ctx.lineTo(sx + 5 * s, sy - 44 * s);
      ctx.lineTo(sx - 5 * s, sy - 44 * s);
      ctx.closePath();
      ctx.fill();

      // White lily floral wreath resting on grass
      ctx.strokeStyle = '#5f8760';
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.ellipse(sx, sy - 2 * s, 10 * s, 5.2 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#e6f0ff';
        ctx.beginPath();
        ctx.arc(sx + Math.cos(a) * 10 * s, sy - 2 * s + Math.sin(a) * 5.2 * s, 1.9 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      // Three warm flickering remembrance candles
      const candleOffsets = [-6, 0, 6];
      for (const ox of candleOffsets) {
        const cx = sx + ox * s;
        const cy = sy - 3 * s;
        ctx.fillStyle = '#faf3e3';
        ctx.fillRect(cx - 1.1 * s, cy - 5 * s, 2.2 * s, 5 * s);
        const flicker = Math.sin(world.elapsed * 12 + ox) * 0.4 * s;
        ctx.fillStyle = '#ffcb6b';
        ctx.beginPath();
        ctx.ellipse(cx, cy - 6.5 * s + flicker, 1.3 * s, 2.1 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (cer.kind === 'birthday') {
      ctx.save();
      ctx.translate(sx,sy);
      ctx.scale(s,s);
      for (const [y,r,color] of [[0,16,'#805332'],[-4,16,'#eeb560'],[-7,13,'#983e4d'],[-10,13,'#fff0ce'],[-14,9,'#dc7485'],[-17,9,'#fff4df']] as const) {
        ctx.beginPath(); ctx.ellipse(0,y,r,r*.4,0,0,Math.PI*2); ctx.fillStyle=color; ctx.fill();
      }
      for (const x of [-5,0,5]) {
        ctx.fillStyle = '#efaa58'; ctx.fillRect(x-1,-24,2,8);
        ctx.beginPath(); ctx.ellipse(x,-25,1.5,2.4+.5*Math.sin(world.elapsed*9+x),0,0,Math.PI*2);
        ctx.fillStyle='#fff480'; ctx.fill();
      }
      ctx.restore();
    } else {
      // Birth celebration: cozy woven baby cradle pavilion & pastel star balloons!
      const glow = ctx.createRadialGradient(sx, sy, 2 * s, sx, sy, 24 * s);
      glow.addColorStop(0, 'rgba(255, 232, 152, 0.35)');
      glow.addColorStop(1, 'rgba(255, 232, 152, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 24 * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#c9935b';
      ctx.beginPath();
      ctx.roundRect(sx - 7 * s, sy - 6 * s, 14 * s, 6.5 * s, 3 * s);
      ctx.fill();
      ctx.fillStyle = '#fff5e0';
      ctx.fillRect(sx - 5.2 * s, sy - 5.2 * s, 10.4 * s, 3.2 * s);
      const bob = Math.sin(world.elapsed * 2.8) * 1.8 * s;
      ctx.fillStyle = '#8ee3ff';
      ctx.beginPath();
      ctx.arc(sx - 8 * s, sy - 16 * s + bob, 3.0 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe07d';
      ctx.beginPath();
      ctx.arc(sx + 8 * s, sy - 17 * s - bob, 3.0 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawHoverOverlay(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    hover: HoverCursorState,
  ): void {
    const t = tileAt(world, hover.gx, hover.gy);
    if (!t?.unlocked) return;
    const s = cam.zoom;
    const elev = t.terrain === 'water' && !t.bridge ? 0 : t.elevation;
    const pos = gridToScreen(hover.gx, hover.gy, elev, cam, viewW, viewH, world.gridW, world.gridH);
    if (pos.x < -60 || pos.x > viewW + 60 || pos.y < -60 || pos.y > viewH + 60) return;

    ctx.save();
    if (hover.tool !== 'inspect') {
      const hw = TILE_W * 0.5 * s;
      const hh = TILE_H * 0.5 * s;
      const isBridgePreview = hover.tool === 'pave_road' && t.terrain === 'water';
      const fillCol =
        hover.tool === 'garden_park'
          ? 'rgba(255, 168, 204, 0.28)'
          : hover.tool === 'heal_bless'
            ? 'rgba(130, 240, 170, 0.25)'
            : hover.tool === 'bless_growth'
              ? 'rgba(164, 232, 120, 0.26)'
              : isBridgePreview
                ? 'rgba(255, 214, 128, 0.34)'
                : hover.tool === 'meteor' || hover.tool === 'firework'
                  ? 'rgba(255, 198, 118, 0.24)'
                  : 'rgba(246, 224, 178, 0.24)';
      const strokeCol =
        hover.tool === 'garden_park'
          ? 'rgba(255, 192, 220, 0.85)'
          : hover.tool === 'heal_bless'
            ? 'rgba(154, 248, 192, 0.85)'
            : 'rgba(255, 232, 172, 0.88)';

      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - hh);
      ctx.lineTo(pos.x + hw, pos.y);
      ctx.lineTo(pos.x, pos.y + hh);
      ctx.lineTo(pos.x - hw, pos.y);
      ctx.closePath();
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (hover.tool === 'heal_bless') {
        ctx.strokeStyle = 'rgba(148, 246, 186, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y, hw * 3.4, hh * 3.4, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if (hover.label) {
      ctx.font = '600 11px "SF Pro Rounded", "PingFang SC", -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(hover.label).width + 14;
      const h = 20;
      const bx = pos.x;
      const by = pos.y - (hover.tool === 'inspect' ? 32 * s + 10 : 18 * s + 10);
      ctx.fillStyle = 'rgba(20, 18, 15, 0.82)';
      ctx.beginPath();
      ctx.roundRect(bx - w * 0.5, by - h * 0.5, w, h, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 218, 166, 0.42)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#fcf2dc';
      ctx.fillText(hover.label, bx, by + 0.5);
    }
    ctx.restore();
  }
}
