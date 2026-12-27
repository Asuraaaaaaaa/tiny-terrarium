import type { Building, Tile, WorldState } from '../world/types';
import { tileAt } from '../world/mapGen';
import { getSeasonalPalette, sampleAtmosphere } from './palette';
import { drawGrove } from './grove';
import { project } from './terrainGeometry';
import { paintLandscape } from './terrainLandscape';
import { paintRoads } from './terrainRoads';

export { bridgeElevation } from './terrainBridge';

function layer(): CanvasRenderingContext2D {
  const brush = document.createElement('canvas').getContext('2d');
  if (!brush) throw new Error('2D context unavailable');
  return brush;
}

export interface WaterfrontReflection {
  buildingId: string;
  gx: number;
  gy: number;
  waterGx: number;
  waterGy: number;
}

// Cache only the visible island bounds and retain one world at a time. A busy
// village wears new footpaths frequently, but its land and water rarely change.
export class TerrainCache {
  private landscape = layer();
  private composite = layer();
  private tiles?: Tile[];
  private staticPlants = new Set<Tile>();
  private wind = false;
  private lightStep = -1;
  private lastPlantCheck = -1;
  private pixelBudget = 1_850_000;
  private keepLandscapeCache = true;

  // Precomputed indices so SceneRenderer never scans 1,764 tiles every frame.
  public waterShimmerTiles: Tile[] = [];
  public sandReedTiles: Tile[] = [];
  public resourceTiles: Tile[] = [];
  public roadTiles: Tile[] = [];
  public waterfrontReflections: WaterfrontReflection[] = [];
  private buildingIndexKey = '';

  public setPixelBudget(maxPixels: number, retainLandscape = true): void {
    const next = Math.max(1_300_000, Math.min(2_600_000, maxPixels));
    this.keepLandscapeCache = retainLandscape;
    if (!retainLandscape && this.landscape.canvas.width > 0) {
      this.landscape.canvas.width = 0;
      this.landscape.canvas.height = 0;
      this.geography = '';
    }
    if (Math.abs(next - this.pixelBudget) > 150_000) {
      this.pixelBudget = next;
      this.geography = '';
    }
  }

  public releaseTransientLayers(full = false): void {
    if (this.landscape.canvas.width > 0) {
      this.landscape.canvas.width = 0;
      this.landscape.canvas.height = 0;
      this.geography = '';
    }
    if (full && this.composite.canvas.width > 0) {
      this.composite.canvas.width = 0;
      this.composite.canvas.height = 0;
      this.key = '';
      this.version = -1;
      this.staticPlants.clear();
    }
  }

  public baked(tile: Tile) {
    return this.staticPlants.has(tile);
  }

  private plantsChanged(world: WorldState): boolean {
    if (this.wind !== (world.weather !== 'clear') || this.lightStep !== Math.floor(world.timeOfDay)) {
      return true;
    }
    if (Math.abs(world.elapsed - this.lastPlantCheck) < 0.65) return false;
    this.lastPlantCheck = world.elapsed;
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
    const bKey = `${world.tribeId}/${world.terrainVersion}/${world.buildings.length}/${world.buildings.reduce((s, b) => s + (b.progress >= 1 ? 1 : 0), 0)}`;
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
    const key = [world.tribeId, world.seed, world.gridW, world.gridH, world.biome, world.season, ...world.unlockedZones].join('/');
    const changed = this.tiles !== world.tiles || this.key !== key;
    if (!changed && world.terrainVersion === this.version && !this.plantsChanged(world)) return this.composite.canvas;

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
    // In wallpaper mode, release the redundant landscape backing store immediately
    // after blitting into composite to save ~7–10 MiB of GPU texture memory!
    if (!this.keepLandscapeCache) {
      this.landscape.canvas.width = 0;
      this.landscape.canvas.height = 0;
      this.geography = '';
    }
    paintRoads(ctx, world, visible, pal);

    // Bake mature, still plants into the existing composite. A tree that can
    // obscure a building or another moving tree stays in the depth pass.
    this.staticPlants.clear();
    this.wind = world.weather !== 'clear';
    this.lightStep = Math.floor(world.timeOfDay);
    const light = sampleAtmosphere(world.timeOfDay, this.wind);
    const plants = visible.filter(t => t.resource && !t.buildingId).sort((a, b) => a.gx + a.gy - b.gx - b.gy);
    const obstacles: { gx: number; gy: number }[] = [...world.buildings];
    for (const tile of plants) {
      const r = tile.resource!;
      if (r.growth < 1 || r.burning > 0 || (r.type === 'tree' && (
        this.wind || obstacles.some(b => {
          const dx = tile.gx - b.gx, dy = tile.gy - b.gy;
          return dx + dy > 0 && dx + dy < 7 && Math.abs(dx - dy) < 2.5;
        })
      ))) {
        if (r.type === 'tree') obstacles.push(tile);
        continue;
      }
      const { x, y } = project(world, tile);
      if (drawGrove(ctx, world, tile, x, y, 1, pal.snowCovered, light)) this.staticPlants.add(tile);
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
    // Supersample small islands while bounding pair memory cleanly on large maps.
    const scale = Math.min(1.55, Math.sqrt(this.pixelBudget / Math.max(1, this.width * this.height)));
    for (const ctx of [this.landscape, this.composite]) {
      ctx.canvas.width = Math.ceil(this.width * scale);
      ctx.canvas.height = Math.ceil(this.height * scale);
      ctx.scale(ctx.canvas.width / this.width, ctx.canvas.height / this.height);
      ctx.translate(this.originX, this.originY);
    }
  }
}

export type { Building };
