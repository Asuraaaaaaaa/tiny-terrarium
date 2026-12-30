import { drawGarden, drawPlanks } from './garden';
import { cropStage, scarStage } from '../world/seasons';
import { marketOpen } from '../world/rituals';
import type { Building, Tile, WorldState } from '../world/types';
import { tileAt } from '../world/mapGen';
import { drawBuilding } from './buildingRenderer';
import { getSeasonalPalette, sampleAtmosphere } from './palette';
import { drawGrove } from './grove';
import { getSprite, paint } from './illustrations';
import { isHouseLit } from './lightingLayer';
import { project } from './terrainGeometry';
import { paintLandscape } from './terrainLandscape';
import { paintRoads } from './terrainRoads';

export { bridgeElevation } from './terrainBridge';

function layer(): CanvasRenderingContext2D {
  const brush = document.createElement('canvas').getContext('2d');
  if (!brush) throw new Error('2D context unavailable');
  return brush;
}

export function isDynamicBuilding(b: Building): boolean {
  return (
    b.progress < 1 ||
    b.burning > 0 ||
    b.kind === 'market' ||
    b.kind === 'windmill' ||
    b.kind === 'fountain' ||
    b.kind === 'campfire' ||
    b.kind === 'clocktower' ||
    b.kind === 'sky_wonder' ||
    b.kind === 'steam_works'
  );
}

export interface WaterfrontReflection {
  buildingId: string;
  gx: number;
  gy: number;
  waterGx: number;
  waterGy: number;
}

// Cache only the visible island bounds and retain one world at a time. Static
// terrain, roads, mature trees, and completed static buildings bake into one
// composite layer so large Era-7 cities cost a single drawImage per frame.
export class TerrainCache {
  // A distant settlement flattens windmills, scaffolds and swaying trees
  // into the same depth pass. Only its transparent composite stays resident.
  constructor(private readonly miniature = false) {}

  private landscape = layer();
  private composite = layer();
  private tiles?: Tile[];
  private staticPlants = new Set<Tile>();
  private staticBuildings = new Set<string>();
  private wind = false;
  private lightStep = -1;
  private lastPlantCheck = -1;
  private buildingsSig = '';
  private pixelBudget = 4_800_000;
  private keepLandscapeCache = true;

  // Precomputed indices so SceneRenderer never scans 1,764 tiles every frame.
  public waterShimmerTiles: Tile[] = [];
  public sandReedTiles: Tile[] = [];
  public resourceTiles: Tile[] = [];
  public roadTiles: Tile[] = [];
  public waterfrontReflections: WaterfrontReflection[] = [];
  private buildingIndexKey = '';

  public setPixelBudget(maxPixels: number, retainLandscape = true): void {
    const next = Math.max(this.miniature ? 320_000 : 1_600_000, Math.min(7_200_000, maxPixels));
    this.keepLandscapeCache = retainLandscape;
    if (!retainLandscape && this.landscape.canvas.width > 0) {
      this.landscape.canvas.width = 0;
      this.landscape.canvas.height = 0;
      this.geography = '';
    }
    if (Math.abs(next - this.pixelBudget) > 150_000) {
      this.pixelBudget = next;
      this.version = -1;
      this.geography = '';
    }
  }

  public releaseTransientLayers(full = false): void {
    if (this.landscape.canvas.width > 0) {
      this.landscape.canvas.width = 0;
      this.landscape.canvas.height = 0;
      this.geography = '';
    }
    if (full) {
      this.composite.canvas.width = 0;
      this.composite.canvas.height = 0;
      this.key = '';
      this.version = -1;
      this.buildingsSig = '';
      this.tiles = undefined;
      this.resourceTiles = [];
      this.roadTiles = [];
      this.waterShimmerTiles = [];
      this.sandReedTiles = [];
      this.waterfrontReflections = [];
      this.buildingIndexKey = '';
      this.staticPlants.clear();
      this.staticBuildings.clear();
    }
  }

  public baked(tile: Tile) {
    return this.staticPlants.has(tile);
  }

  public bakedBuilding(buildingId: string): boolean {
    return this.staticBuildings.has(buildingId);
  }

  private computeBuildingsSig(world: WorldState, nightFactor: number): string {
    const nightCivic = nightFactor > 0.22 ? 1 : 0;
    let sig = `${world.buildings.length}:${nightCivic}:${world.dayCount}:${marketOpen(world)}:`;
    for (const b of world.buildings) {
      if (isDynamicBuilding(b)) continue;
      const lit = b.kind === 'house' ? (isHouseLit(world, b, nightFactor) ? 1 : 0) : nightCivic;
      if (b.kind==='farm') sig+=cropStage(world,b);
      if (b.scar) sig+=scarStage(world,b) ?? '';
      sig += `${b.id}@${b.level},${lit};`;
    }
    return sig;
  }

  private plantsOrBuildingsChanged(world: WorldState, nightFactor: number): boolean {
    const quarterHour = Math.floor(world.timeOfDay * 4);
    const strongWind = world.weather === 'storm' || world.weather === 'blizzard';
    if (this.wind !== strongWind) return true;
    if (Math.floor(this.lightStep / 4) !== Math.floor(quarterHour / 4)) return true;
    if (Math.abs(world.elapsed - this.lastPlantCheck) < 0.65 && this.lightStep === quarterHour) {
      return false;
    }
    this.lastPlantCheck = world.elapsed;
    this.lightStep = quarterHour;
    if (this.computeBuildingsSig(world, nightFactor) !== this.buildingsSig) return true;
    // Miniatures intentionally include young plants and burning trees.
    // Their mere presence is not a reason to repaint the entire coastline.
    if (this.miniature) return false;
    for (const t of this.staticPlants) {
      if (t.buildingId || !t.resource || t.resource.burning > 0 || t.resource.growth < 1) return true;
    }
    return false;
  }

  private version = -1;
  private key = '';
  private geography = '';
  public originX = 0;
  public originY = 0;
  public width = 0;
  public height = 0;

  public refreshWaterfrontIndex(world: WorldState): WaterfrontReflection[] {
    // getCanvas invalidates this index whenever the terrain or building set changes.
    const bKey = `${world.tribeId}/${world.terrainVersion}/${world.buildings.length}`;
    if (bKey === this.buildingIndexKey) return this.waterfrontReflections;
    this.buildingIndexKey = bKey;
    const refs: WaterfrontReflection[] = [];
    for (const b of world.buildings) {
      if (b.progress < 1) continue;
      const nearWater = [
        tileAt(world, b.gx + 1, b.gy),
        tileAt(world, b.gx + 2, b.gy),
        tileAt(world, b.gx - 1, b.gy),
        tileAt(world, b.gx, b.gy + 1),
        tileAt(world, b.gx, b.gy + 2),
      ].find((nt) => nt?.unlocked && nt.terrain === 'water');
      if (nearWater) {
        refs.push({
          buildingId: b.id,
          gx: b.gx,
          gy: b.gy,
          waterGx: nearWater.gx,
          waterGy: nearWater.gy,
        });
      }
    }
    this.waterfrontReflections = refs;
    return refs;
  }

  public getCanvas(world: WorldState): HTMLCanvasElement {
    const key = [world.tribeId, world.seed, world.gridW, world.gridH, world.biome, world.season, world.archStyle, ...world.unlockedZones].join('/');
    const changed = this.tiles !== world.tiles || this.key !== key;
    const strongWind = world.weather === 'storm' || world.weather === 'blizzard';
    const isOvercast = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'blizzard';
    const light = sampleAtmosphere(world.timeOfDay, isOvercast);
    if (!changed && world.terrainVersion === this.version && !this.plantsOrBuildingsChanged(world, light.nightFactor)) {
      return this.composite.canvas;
    }

    const visible = world.tiles.filter(t => t.unlocked && t.terrain !== 'sky_void');
    const pal = getSeasonalPalette(world.biome, world.season, world.tribeId);

    // Rebuild lightweight per-frame dynamic tile lists only when terrain invalidates
    const shimmers: Tile[] = [];
    const reeds: Tile[] = [];
    const resources: Tile[] = [];
    const roads: Tile[] = [];
    for (const t of visible) {
      if (t.terrain === 'water' && !t.bridge && (t.gx + t.gy) % 2 === 0) {
        shimmers.push(t);
      } else if (t.terrain === 'sand' && !t.buildingId && !t.resource && (t.gx * 13 + t.gy * 7) % 5 === 0) {
        reeds.push(t);
      }
      if (t.resource && !t.buildingId) {
        resources.push(t);
      }
      if (t.roadLevel > 0 && !t.bridge && !t.buildingId) {
        roads.push(t);
      }
    }
    this.waterShimmerTiles = shimmers;
    this.sandReedTiles = reeds;
    this.resourceTiles = resources;
    this.roadTiles = roads;
    this.buildingIndexKey = '';

    // Scan topology only on invalidation. Farming a meadow changes its building
    // and path, while unlocking an additional bridge tile can change the coast.
    const geography = visible.map(t => [t.gx, t.gy, t.elevation, t.terrain === 'farmland' ? 'grass' : t.terrain, t.zone].join(',')).join('/');
    const landscapeMissing = this.landscape.canvas.width === 0 || this.landscape.canvas.height === 0;
    if (changed || this.geography !== geography || landscapeMissing) {
      this.fit(world, visible);
      paintLandscape(this.landscape, world, visible, pal);
      this.geography = geography;
    }

    const ctx = this.composite;
    ctx.save();
    ctx.resetTransform();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(this.landscape.canvas, 0, 0);
    ctx.restore();
    if (!this.keepLandscapeCache) {
      this.landscape.canvas.width = 0;
      this.landscape.canvas.height = 0;
      this.geography = '';
    }
    paintRoads(ctx, world, visible, pal);
    for (const t of roads) if (t.boardwalk) {
      const p = project(world,t);
      const alongX = tileAt(world,t.gx-1,t.gy)?.boardwalk || tileAt(world,t.gx+1,t.gy)?.boardwalk;
      drawPlanks(ctx,p.x,p.y,1,alongX ? 1 : -1);
    }

    // Bake shoreline reeds into the static composite when using crisp hand-painted reed sprites!
    const reedSprite = !pal.snowCovered ? getSprite('props', 13) : undefined;
    if (reedSprite) {
      for (const t of reeds) {
        const { x, y } = project(world, t);
        paint(ctx, reedSprite, x, y + 3, 15 + (t.gx * 7 + t.gy) % 9);
      }
      this.sandReedTiles = [];
    }

    // Bake mature still plants AND completed static buildings in strict depth order!
    // Anything that could obscure a dynamic building (windmill, fountain, scaffold) or
    // moving tree stays in the per-frame depth pass.
    this.staticPlants.clear();
    this.staticBuildings.clear();
    this.wind = strongWind;
    this.lightStep = Math.floor(world.timeOfDay * 4);
    this.lastPlantCheck = world.elapsed;
    this.buildingsSig = this.computeBuildingsSig(world, light.nightFactor);

    const dynamicObstacles: Array<{ gx: number; gy: number }> = [];
    for (const b of world.buildings) {
      if (!this.miniature && isDynamicBuilding(b)) dynamicObstacles.push(b);
    }

    type BakeItem =
      | { kind: 'garden'; depth: number; tile: Tile }
      | { kind: 'plant'; depth: number; tile: Tile }
      | { kind: 'building'; depth: number; building: Building; tile: Tile };
    const bakeQueue: BakeItem[] = [];
    for (const tile of visible) {
      if (tile.garden && !tile.buildingId) {
        bakeQueue.push({ kind: 'garden', depth: tile.gx + tile.gy + .12, tile });
      } else if (tile.resource && !tile.buildingId) {
        bakeQueue.push({ kind: 'plant', depth: tile.gx + tile.gy + 0.15, tile });
      }
    }
    for (const b of world.buildings) {
      if (!this.miniature && isDynamicBuilding(b)) continue;
      const t = tileAt(world, b.gx, b.gy);
      if (!t?.unlocked) continue;
      bakeQueue.push({ kind: 'building', depth: b.gx + b.gy + 0.35, building: b, tile: t });
    }
    bakeQueue.sort((a, b) => a.depth - b.depth);

    const blocksDynamic = (gx: number, gy: number) =>
      dynamicObstacles.some((obs) => {
        const dx = gx - obs.gx;
        const dy = gy - obs.gy;
        return dx + dy > 0 && dx + dy <= 4.2 && Math.abs(dx - dy) < 1.85;
      });

    for (const entry of bakeQueue) {
      if (entry.kind === 'garden') {
        const t = entry.tile, p = project(world,t);
        drawGarden(ctx, t.garden!, t, world.seed, p.x, p.y, 1, light.nightFactor > .22, pal.snowCovered);
      } else if (entry.kind === 'plant') {
        const tile = entry.tile;
        const r = tile.resource!;
        if (!this.miniature && (r.growth < 1 || r.burning > 0 || (r.type === 'tree' && (strongWind || blocksDynamic(tile.gx, tile.gy))))) {
          if (r.type === 'tree') dynamicObstacles.push(tile);
          continue;
        }
        const { x, y } = project(world, tile);
        if (drawGrove(ctx, world, tile, x, y, 1, pal.snowCovered, light)) {
          this.staticPlants.add(tile);
        }
      } else {
        const { building: b, tile } = entry;
        if (blocksDynamic(b.gx, b.gy)) {
          dynamicObstacles.push(b);
          continue;
        }
        const { x, y } = project(world, tile);
        drawBuilding(ctx, world, b, x, y, 1, light, pal.snowCovered, false);
        this.staticBuildings.add(b.id);
      }
    }

    this.key = key;
    this.tiles = world.tiles;
    this.version = world.terrainVersion;
    return ctx.canvas;
  }

  private fit(world: WorldState, tiles: Tile[]): void {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const tile of tiles) {
      const { x, y } = project(world, tile);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (!tiles.length) left = right = top = bottom = 0;
    // Allow for offshore reflections, cut banks and floating rock formations.
    this.originX = 116 - Math.floor(left);
    this.originY = 102 - Math.floor(top);
    this.width = this.originX + Math.ceil(right) + 116;
    this.height = this.originY + Math.ceil(bottom) + 148;
    // Keep large Era-7 archipelagos above 1.15x native scale so baked roofs, roads
    // and foliage stay crisp on Retina wallpapers without double-downsampling blur.
    const scale = Math.min(1.85, Math.sqrt(this.pixelBudget / Math.max(1, this.width * this.height)));
    for (const ctx of [this.landscape, this.composite]) {
      // A released landscape must not force a second allocation of the
      // retained composite at exactly the same size after every uncover.
      const width = Math.ceil(this.width * scale), height = Math.ceil(this.height * scale);
      if (ctx.canvas.width !== width) ctx.canvas.width = width;
      if (ctx.canvas.height !== height) ctx.canvas.height = height;
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.scale(ctx.canvas.width / this.width, ctx.canvas.height / this.height);
      ctx.translate(this.originX, this.originY);
    }
  }
}

export type { Building };
