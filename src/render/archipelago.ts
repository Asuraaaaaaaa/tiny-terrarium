import { setActorCacheBudget } from './actorPaint';
import { localEra, residentEra } from '../world/evolution';
import { course, vesselPosition } from './voyageCourse';
import { portsClosed } from '../world/hazards';
import { tileAt } from '../world/mapGen';
import { hydrateWorldFromJson } from '../world/persistence';
import type { RealmState } from '../world/realm';
import type { WorldState } from '../world/types';
import { drawPet, drawVillager } from './characterRenderer';
import { getSprite, paint } from './illustrations';
import { gridToIsoLocal } from './isoCamera';
import { getGlowSprite, isHouseLit } from './lightingLayer';
import { drawSeaGulls } from './outerSea';
import { sampleAtmosphere, rgbCss } from './palette';
import { paintSea } from './sea';
import type { Island, SeaCamera } from './seaCamera';
import { TerrainCache, bridgeElevation } from './terrainCache';
import { project, type Brush, type Point } from './terrainGeometry';

interface Coast {
  source: string | WorldState;
  world: WorldState;
  terrain: TerrainCache;
  image: HTMLCanvasElement;
  offset: Point;
  scale: number;
  high: boolean;
  refreshed: number;
  night: boolean;
}

// Only the current settlement supplies live positions. The other canvases
// are read-only views, never written back to a slot (including on landing).
export class Archipelago {
  private cache = new Map<string, Coast>();
  loading = true;
  private labels = new Map<string, HTMLElement>();

  label(id: string, element: HTMLElement | null) {
    if (element) this.labels.set(id, element);
    else this.labels.delete(id);
  }

  release() {
    for (const coast of this.cache.values()) coast.terrain.releaseTransientLayers(true);
    this.cache.clear();
    this.loading = true;
  }

  pick(camera: SeaCamera, pointer: Point) {
    const p = camera.unproject(pointer);
    for (const island of camera.islands) {
      const coast = this.cache.get(island.id);
      if (!coast) continue;
      const { world, offset, terrain } = coast;
      const x = (p.x - island.x) / coast.scale - offset.x, y = (p.y - island.y) / coast.scale - offset.y;
      if (Math.abs(x + offset.x) > terrain.width / 2 || Math.abs(y + offset.y) > terrain.height / 2) continue;
      // Include the canopies, rooftops and banks that extend above the tile.
      for (const tile of world.tiles) {
        if (!tile.unlocked || tile.terrain === 'sky_void') continue;
        const pos = project(world, tile);
        const lift = tile.buildingId ? 76 : tile.resource?.type === 'tree' ? 54 : 0;
        if (Math.abs(pos.x - x) < 31 && y >= pos.y - 17 - lift && y <= pos.y + 22) return island.id;
      }
    }
  }

  private bake(island: Island, source: WorldState | string, active: WorldState, high: boolean, night: boolean) {
    const old = this.cache.get(island.id);
    const world = typeof source !== 'string' ? source :
      old?.source === source ? old.world : hydrateWorldFromJson(source);
    if (!world || world.tribeId !== island.id) return;
    const terrain = old?.terrain ?? new TerrainCache(true);
    // Only the foreground changes its roads and trees frequently. Keep
    // its ground layer, so this does not repaint every cliff and sandbank.
    terrain.setPixelBudget(high ? 4_800_000 : 620_000, world === active);
    // One sun over the sea. Local time settings still apply inside each town.
    const lighting = world === active ? world : { ...world, timeOfDay: active.timeOfDay };
    const image = terrain.getCanvas(lighting);
    const offset = { x: terrain.originX - terrain.width / 2, y: terrain.originY - terrain.height / 2 };
    const scale = Math.min(1, 1840 / terrain.width, 1000 / terrain.height);
    const coast = { scale, source, world, terrain, image, offset, high, night, refreshed: active.elapsed };
    this.cache.set(island.id, coast);
    return coast;
  }

  render(canvas: HTMLCanvasElement, realm: RealmState, active: WorldState, camera: SeaCamera,
    ratio: number, interactive: boolean, economy: boolean, selected?: string) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const s = camera.scale, time = active.elapsed;
    setActorCacheBudget((economy ? 12 : 24) * 1024 * 1024);
    const atmo = sampleAtmosphere(active.timeOfDay, active.weather === 'rain' || active.weather === 'storm');
    const night = atmo.nightFactor;
    ctx.save();
    ctx.scale(ratio, ratio);
    paintSea(ctx, width, height, '#236f80', '#80c6bd', night > .5);
    const origin = camera.project({ x: 0, y: 0 });
    ctx.save();
    ctx.translate(origin.x, origin.y);
    ctx.scale(s, s);
    this.drawSea(ctx, camera, realm, active, interactive, selected, economy);
    ctx.restore();

    // Pay for at most one new terrain composite per frame. Prefer the active
    // settlement. Do not hydrate any neighbour outside the viewport.
    let baked = false;
    this.loading = false;
    const visible = camera.islands.filter(i => {
      const p = camera.project(i);
      const show = p.x > -1000 * s && p.x < width + 1000 * s && p.y > -540 * s && p.y < height + 540 * s;
      const label = this.labels.get(i.id);
      if (label) {
        label.hidden = !show;
        if (show) {
          const cached = this.cache.get(i.id);
          const y = p.y - (cached ? cached.terrain.height * cached.scale : 900) * .43 * s;
          const transform = 'translate(' + p.x + 'px,' + y + 'px) translate(-50%,-50%)';
          if (label.style.transform !== transform) label.style.transform = transform;
        }
      }
      return show;
    });
    // Discard detailed buffers on departure from a close-up, bounding memory
    // during long tours across all nine islands.
    for (const [id, coast] of this.cache) {
      if (!camera.islands.some(i => i.id === id) || (coast.high && !visible.some(i => i.id === id))) {
        coast.terrain.releaseTransientLayers(true);
        this.cache.delete(id);
      }
    }
    // Reserve one Retina composite for the subject of a settled shot. Keep
    // the current resolution while crossing so movement never rebakes a fleet.
    const detail = !economy && !camera.moving ? camera.nearest()?.id : undefined;
    const priority = (i: Island) => i.id === detail ? 2 : Number(i.id === active.tribeId);
    visible.sort((a, b) => priority(b) - priority(a));
    const lights: Point[] = [];
    for (const island of visible) {
      const slot = realm.tribes.find(t => t.id === island.id)!;
      const source = slot.id === active.tribeId ? active : slot.worldJson;
      let coast = this.cache.get(island.id);
      const high = camera.moving ? !economy && !!coast?.high :
        island.id === detail && s * ratio > (coast?.high ? .94 : 1.08);
      if (!coast || coast.source !== source || coast.high !== high ||
          coast.night !== (night > .22) || (source === active && time - coast.refreshed > 1.5)) {
        if (baked) this.loading = true;
        else {
          coast = this.bake(island, source, active, high, night > .22);
          baked = true;
        }
      }
      if (!coast) continue;
      const { world, terrain, offset, image } = coast;
      const p = camera.project(island);
      const localScale = s * coast.scale;
      const x = p.x + offset.x * localScale, y = p.y + offset.y * localScale;
      ctx.drawImage(image, p.x - terrain.width * localScale / 2, p.y - terrain.height * localScale / 2, terrain.width * localScale, terrain.height * localScale);

      if (night > .15) {
        for (const b of world.buildings) {
          if (b.progress < 1 || (b.kind === 'house' ? !isHouseLit(world, b, night) :
              !['campfire', 'clocktower', 'market', 'balloon_port', 'sky_wonder', 'town_hall', 'theatre', 'inn', 'bazaar'].includes(b.kind))) continue;
          const t = tileAt(world, b.gx, b.gy);
          if (t?.unlocked) {
            const q = project(world, t);
            lights.push({ x: x + q.x * localScale, y: y + (q.y - 12) * localScale });
          }
        }
      }
      if (world === active || localScale > .44) {
        const place = ({ gx, gy }: { gx: number; gy: number }) => {
          const tile = tileAt(world, gx, gy);
          const elev = tile?.bridge ? bridgeElevation(world, tile, gx, gy) : tile?.elevation ?? 1;
          const pos = gridToIsoLocal(gx, gy, elev, world.gridW, world.gridH);
          return { x: x + pos.ix * localScale, y: y + pos.iy * localScale };
        };
        // Neighbours run on shifts. Animate their idle poses off the shared
        // clock, without moving them along stale paths or changing their saves.
        const visiting = world !== active && !economy;
        for (const v of world.villagers) {
          const pos = place(v);
          if (pos.x < -50 || pos.y < -50 || pos.x > width+50 || pos.y > height+50) continue;
          const pose = visiting ? { ...v, path: [], animPhase: v.animPhase + time * 2.6 } : v;
          drawVillager(ctx, pose, pos.x, pos.y, localScale, false, residentEra(world,v), false, 'none', localEra(world,0));
        }
        for (const pet of world.pets) {
          const pos = place(pet);
          if (pos.x < -50 || pos.y < -50 || pos.x > width+50 || pos.y > height+50) continue;
          const pose = visiting ? { ...pet, targetGx: pet.gx, targetGy: pet.gy, phase: pet.phase + time * 2 } : pet;
          drawPet(ctx, pose, pos.x, pos.y, localScale, false, localEra(world,1));
        }
      }
    }
    if (!economy) drawSeaGulls(ctx, width, height, time, night, 0, 0);
    ctx.fillStyle = rgbCss(atmo.tint, atmo.tintAlpha);
    ctx.fillRect(0, 0, width, height);
    if (lights.length) {
      const glow = getGlowSprite('warm'), r = 39 * s;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = night * .84;
      for (const p of lights) ctx.drawImage(glow, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  private drawSea(ctx: Brush, camera: SeaCamera, realm: RealmState, active: WorldState,
    interactive: boolean, selected: string | undefined, economy: boolean) {
    const time = active.elapsed, s = camera.scale;
    // Shallow reefs and crests are fixed in world space, not screen space.
    for (const [x, y, index] of [[-1380, 515, 0], [937, -755, 1], [1460, 1470, 7], [-320, -515, 7], [-2930, 580, 3]]) {
      const sprite = getSprite('sealandmarks', index);
      if (!sprite) continue;
      ctx.fillStyle = '#a3ecdc4a';
      ctx.beginPath();
      ctx.ellipse(x, y, 99, 29 + Math.sin(time + x) * 2, -.1, 0, Math.PI * 2);
      ctx.fill();
      paint(ctx, sprite, x, y + 12, 175);
    }
    ctx.strokeStyle = '#ebfff959';
    ctx.lineWidth = 1 / s;
    ctx.beginPath();
    for (let i = 0; i < (economy ? 65 : 230); i++) {
      const x = i * 877 % 7601 - 3800 + Math.cos(time * .8 + i) * 14;
      const y = i * 617 % 4409 - 2200;
      ctx.moveTo(x, y);
      ctx.lineTo(x + 17 + 11 * Math.sin(time + i * 2), y - 1);
    }
    ctx.stroke();

    const focus = selected ?? active.tribeId;
    const routes = realm.routes ?? [];
    for (const route of routes) {
      const a = camera.islands.find(i => i.id === route.a), b = camera.islands.find(i => i.id === route.b);
      if (!a || !b) continue;
      const closed = route.embargo > 0 || [a, b].some(i => {
        const town = i.id === active.tribeId ? active : this.cache.get(i.id)?.world;
        return town && portsClosed(town.crisis);
      });
      if (interactive && (a.id === focus || b.id === focus)) {
        ctx.setLineDash([4 / s, 6 / s]);
        ctx.lineWidth = 1.4 / s;
        ctx.strokeStyle = closed ? '#ff8975' : route.trust >= 75 ? '#a3ffcd' : '#ffe6a2c9';
        ctx.beginPath();
        for (const p of course(camera.islands, a.id, b.id)) ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    for (const ship of realm.voyages ?? []) {
      const pos = vesselPosition(camera.islands, ship);
      if (!pos) continue;
      const { x, y, dx } = pos;
      const sprite = getSprite('sealandmarks', ship.kind === 'move' ? 5 : ship.kind === 'relief' ? 6 : 4);
      if (!sprite) continue;
      ctx.save();
      ctx.translate(x, y + Math.sin(time * 1.9) * 2);
      if (interactive) {
        ctx.strokeStyle = ship.id === camera.following ? '#ffde87' : '#ffffffe0';
        ctx.lineWidth = 1.6 / s;
        ctx.beginPath();
        ctx.ellipse(0, 0, 67, 33, 0, 0, Math.PI*2);
        ctx.stroke();
      }
      ctx.scale(dx >= 0 ? 1 : -1, 1);
      ctx.strokeStyle = '#f1fcf999';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-23, 2); ctx.lineTo(-103, -12);
      ctx.moveTo(-23, 4); ctx.lineTo(-97, 14);
      ctx.stroke();
      paint(ctx, sprite, 0, 9, 111);
      ctx.restore();
    }
  }
}
