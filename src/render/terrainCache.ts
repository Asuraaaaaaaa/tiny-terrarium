import type { Tile, WorldState } from '../world/types';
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

// Cache only the visible island bounds and retain one world at a time. A busy
// village wears new footpaths frequently, but its land and water rarely change.
export class TerrainCache {
  private landscape = layer();
  private composite = layer();
  private tiles?: Tile[];
  private staticPlants = new Set<Tile>();
  private wind = false;
  private lightStep = -1;

  public baked(tile: Tile) {
    return this.staticPlants.has(tile);
  }

  private plantsChanged(world: WorldState): boolean {
    for (const t of this.staticPlants) {
      if (t.buildingId || !t.resource || t.resource.burning > 0 || t.resource.growth < 1) return true;
    }
    return this.wind !== (world.weather !== 'clear') || this.lightStep !== Math.floor(world.timeOfDay * 2);
  }

  private version = -1;
  private key = '';
  private geography = '';
  public originX = 0;
  public originY = 0;
  public width = 0;
  public height = 0;

  public getCanvas(world: WorldState): HTMLCanvasElement {
    const key = [world.tribeId, world.seed, world.gridW, world.gridH, world.biome, world.season, ...world.unlockedZones].join('/');
    const changed = this.tiles !== world.tiles || this.key !== key;
    if (!changed && world.terrainVersion === this.version && !this.plantsChanged(world)) return this.composite.canvas;

    const visible = world.tiles.filter(t => t.unlocked && t.terrain !== 'sky_void');
    const pal = getSeasonalPalette(world.biome, world.season);
    // Scan topology only on invalidation. Farming a meadow changes its building
    // and path, while unlocking an additional bridge tile can change the coast.
    const geography = visible.map(t => [t.gx, t.gy, t.elevation, t.terrain === 'farmland' ? 'grass' : t.terrain, t.zone].join(',')).join('/');
    if (changed || this.geography !== geography) {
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
    paintRoads(ctx, world, visible, pal);

    // Bake mature, still plants into the existing composite. A tree that can
    // obscure a building or another moving tree stays in the depth pass.
    this.staticPlants.clear();
    this.wind = world.weather !== 'clear';
    this.lightStep = Math.floor(world.timeOfDay * 2);
    const light = sampleAtmosphere(world.timeOfDay, this.wind);
    const plants = visible.filter(t => t.resource && !t.buildingId).sort((a,b) => a.gx + a.gy - b.gx - b.gy);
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
    // Supersample small islands, keeping the pair under 26 MiB on large maps.
    const scale = Math.min(1.65, Math.sqrt(2_800_000 / (this.width * this.height)));
    for (const ctx of [this.landscape, this.composite]) {
      ctx.canvas.width = Math.ceil(this.width * scale);
      ctx.canvas.height = Math.ceil(this.height * scale);
      ctx.scale(ctx.canvas.width / this.width, ctx.canvas.height / this.height);
      ctx.translate(this.originX, this.originY);
    }
  }
}
