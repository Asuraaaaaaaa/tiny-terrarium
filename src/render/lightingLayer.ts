import { tileAt } from '../world/mapGen';
import type { Building, WorldState } from '../world/types';
import { variation } from './illustrations';
import { type CameraState, gridToScreen } from './isoCamera';
import { rgbCss, type SampledAtmosphere } from './palette';

export type LightColor = 'warm' | 'fire' | 'cool' | 'crimson';

interface PointLight {
  x: number;
  y: number;
  r: number;
  kind: LightColor;
  strength: number;
}

const glowSprites = new Map<LightColor | 'cut' | 'mist_warm' | 'mist_cool', HTMLCanvasElement>();

export function getGlowSprite(kind: LightColor | 'cut' | 'mist_warm' | 'mist_cool'): HTMLCanvasElement {
  let cvs = glowSprites.get(kind);
  if (cvs) return cvs;
  cvs = document.createElement('canvas');
  cvs.width = cvs.height = 96;
  const g = cvs.getContext('2d')!;
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  if (kind === 'cut') {
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.55)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else if (kind === 'mist_warm') {
    grad.addColorStop(0, 'rgba(255, 248, 236, 0.9)');
    grad.addColorStop(0.55, 'rgba(255, 248, 236, 0.38)');
    grad.addColorStop(1, 'rgba(255, 248, 236, 0)');
  } else if (kind === 'mist_cool') {
    grad.addColorStop(0, 'rgba(210, 224, 242, 0.9)');
    grad.addColorStop(0.55, 'rgba(210, 224, 242, 0.38)');
    grad.addColorStop(1, 'rgba(210, 224, 242, 0)');
  } else if (kind === 'fire') {
    grad.addColorStop(0, 'rgba(255, 174, 82, 1)');
    grad.addColorStop(0.45, 'rgba(255, 132, 48, 0.48)');
    grad.addColorStop(1, 'rgba(255, 110, 35, 0)');
  } else if (kind === 'cool') {
    grad.addColorStop(0, 'rgba(176, 234, 255, 1)');
    grad.addColorStop(0.48, 'rgba(142, 206, 255, 0.42)');
    grad.addColorStop(1, 'rgba(130, 196, 255, 0)');
  } else if (kind === 'crimson') {
    grad.addColorStop(0, 'rgba(255, 128, 86, 1)');
    grad.addColorStop(0.46, 'rgba(232, 82, 58, 0.44)');
    grad.addColorStop(1, 'rgba(210, 56, 40, 0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 218, 132, 1)');
    grad.addColorStop(0.45, 'rgba(255, 188, 88, 0.42)');
    grad.addColorStop(1, 'rgba(255, 170, 68, 0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  glowSprites.set(kind, cvs);
  return cvs;
}

/**
 * Natural dusk-to-dawn household lighting schedule:
 * - Houses turn on in staggered order from ~18:05 to ~20:10.
 * - Late at night (22:30–01:20), households gradually turn lights off as residents sleep,
 *   unless a scholar/night-owl lives there or a community festival/event is active.
 * - Early risers (farmers/bakers) switch lamps back on around 05:25–06:45.
 */
export function isHouseLit(world: WorldState, b: Building, nightFactor: number): boolean {
  if (b.kind !== 'house' || b.progress < 1) return false;
  if (nightFactor <= 0.16 || b.burning) return false;
  const seed = variation(world.seed, b.gx, b.gy);
  const h = ((world.timeOfDay % 24) + 24) % 24;

  // Evening staggered switch-on threshold
  if (h >= 17 && h < 21) {
    const early = world.villagers.some(v=>v.homeId===b.id && (v.stage==='child' || v.stage==='elder'));
    return nightFactor > 0.17 + (seed % 7) * 0.048 - (early ? .1 : 0);
  }
  // Festival or active nightlife keeps the neighborhood awake!
  if (world.festival || world.activeEvent) {
    return nightFactor > 0.18;
  }
  // Early morning risers (05:15 - 07:00)
  if (h >= 5.2 && h <= 7.1) {
    return nightFactor > .17 && ((seed % 5)<2 ||
      world.villagers.some(v=>v.homeId===b.id && v.role==='farmer'));
  }
  // Late-night breathing rhythm: most cottages sleep between 22:30 and 05:15,
  // while ~28% (night owls / scholars / hearth keepers) stay softly lit.
  if (h >= 22.4 || h < 5.2) {
    const early = world.villagers.some(v=>v.homeId===b.id && v.stage==='child');
    const bedtime = (early?21.9:22.4) + (seed % 11) * 0.24; // 22:24 .. 00:48
    const lateHour = h < 6 ? h + 24 : h;
    if (lateHour < bedtime) return true;
    // Check if an awake scholar/guard/healer resides here
    const hasNightOwl = world.villagers.some(
      (v) => v.homeId === b.id && (v.role === 'scholar' || v.role === 'healer' || v.hobby === 'stargazing'),
    );
    return hasNightOwl || (seed % 11) === 0;
  }
  return nightFactor > 0.2;
}

export function isChimneySmoking(world: WorldState, b: Building, snowCovered: boolean): boolean {
  if (b.progress < 1) return false;
  if (b.kind !== 'house' && b.kind !== 'steam_works' && b.kind !== 'clinic' && b.kind !== 'market') {
    return false;
  }
  if (b.burning) return false;
  if (b.kind === 'steam_works') return true;
  if (snowCovered) return true;
  const h = ((world.timeOfDay % 24) + 24) % 24;
  // Morning breakfast & evening supper hearth smoke
  const shift=(variation(world.seed,b.gx,b.gy)%7)*.15;
  const mealTime = (h>=6+shift && h<8.7+shift) || (h>=16.8+shift && h<20.4+shift);
  if (!mealTime) return false;
  return b.kind!=='house' || world.villagers.some(v=>v.homeId===b.id && v.illness==='none');
}

/**
 * Low-resolution (1/3 viewport) offscreen lighting & atmosphere compositor.
 * Punches warm glowing pools out of the deep twilight/night veil and renders
 * soft dawn valley mist, drifting chimney smoke, and rain surface puddles at
 * negligible CPU/GPU cost.
 */
export class LightingLayer {
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;

  public releaseBuffer(): void {
    if (this.lightCanvas) {
      this.lightCanvas.width = 0;
      this.lightCanvas.height = 0;
      this.lightCanvas = null;
      this.lightCtx = null;
    }
  }

  private ensureBuffer(viewW: number, viewH: number): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    const lw = Math.max(64, Math.ceil(viewW / 3));
    const lh = Math.max(64, Math.ceil(viewH / 3));
    if (!this.lightCanvas) {
      this.lightCanvas = document.createElement('canvas');
      this.lightCtx = this.lightCanvas.getContext('2d');
    }
    if (!this.lightCtx) return null;
    if (this.lightCanvas.width !== lw || this.lightCanvas.height !== lh) {
      this.lightCanvas.width = lw;
      this.lightCanvas.height = lh;
    }
    return this.lightCtx;
  }

  public drawChimneySmoke(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    snowCovered: boolean,
    nightFactor: number,
  ): void {
    const s = cam.zoom;
    const windDrift = world.weather === 'storm' ? 24 : world.weather === 'breeze' ? 16 : 8.5;
    const smokeColor = nightFactor > 0.55 ? 'rgba(205, 218, 236, 0.34)' : 'rgba(252, 249, 242, 0.46)';
    ctx.save();
    ctx.fillStyle = smokeColor;

    for (const b of world.buildings) {
      if (!isChimneySmoking(world, b, snowCovered)) continue;
      const t = tileAt(world, b.gx, b.gy);
      if (!t?.unlocked) continue;
      const pos = gridToScreen(b.gx, b.gy, t.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -60 || pos.x > viewW + 60 || pos.y < -60 || pos.y > viewH + 60) continue;

      const isSteam = b.kind === 'steam_works';
      const puffs = s < 1.18 ? (isSteam ? 3 : 2) : (isSteam ? 5 : 3);
      const baseH = (b.kind === 'house' ? 19 + b.level * 2.4 : isSteam ? 34 : 24) * s;
      const seed = variation(world.seed, b.gx, b.gy);
      const offsetX = ((seed & 4) ? -5 : 5) * s;

      for (let i = 0; i < puffs; i++) {
        const phase = ((world.elapsed * (isSteam ? 0.55 : 0.32) + b.smokePhase + i / puffs) % 1);
        const rise = phase * (isSteam ? 36 : 25) * s;
        const drift = phase * windDrift * s + Math.sin(world.elapsed * 1.4 + i * 1.7 + b.gx) * 2.4 * s * phase;
        const radius = (isSteam ? 3.2 : 2.1) * s * (0.65 + phase * 1.65);
        const alpha = Math.sin(phase * Math.PI) * (isSteam ? 0.52 : 0.38);
        if (alpha <= 0.02) continue;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.ellipse(pos.x + offsetX + drift, pos.y - baseH - rise, radius * 1.25, radius * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Soft swaying golden dappled sunbeams filtering across sunny meadows & forest edges.
   * Uses the pre-baked warm sprite with screen blending for near-zero CPU/GPU cost.
   */
  public drawDappledSunlight(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    atmo: SampledAtmosphere,
    snowCovered: boolean,
  ): void {
    if (snowCovered || atmo.nightFactor > 0.14) return;
    if (world.weather === 'rain' || world.weather === 'storm' || world.weather === 'blizzard') return;
    const h = ((world.timeOfDay % 24) + 24) % 24;
    if (h < 8.2 || h > 16.8) return;

    const sunArc = Math.sin(((h - 8.2) / 8.6) * Math.PI);
    const strength = sunArc * 0.11;
    if (strength <= 0.015) return;

    const s = cam.zoom;
    const warm = getGlowSprite('warm');
    ctx.save();
    // Keep standard source-over blending (avoids forcing a GPU render-pass flush for 'screen' during daytime!)
    const spots: ReadonlyArray<[number, number, number]> = [
      [15, 16, 46],
      [21, 18, 52],
      [18, 22, 42],
      [29, 19, 48],
      [16, 32, 44],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [gx, gy, radius] = spots[i];
      const t = tileAt(world, gx, gy);
      if (!t?.unlocked || t.terrain === 'water') continue;
      const pos = gridToScreen(gx, gy, t.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      const r = radius * s;
      if (pos.x + r < 0 || pos.x - r > viewW || pos.y + r < 0 || pos.y - r > viewH) continue;
      const swayX = Math.sin(world.elapsed * 0.45 + i * 1.7) * 6 * s;
      const swayY = Math.cos(world.elapsed * 0.38 + i * 2.1) * 3 * s;
      ctx.globalAlpha = strength * (0.78 + 0.22 * Math.sin(world.elapsed * 0.6 + i));
      ctx.drawImage(warm, pos.x + swayX - r, pos.y + swayY - r * 0.56, r * 2, r * 1.12);
    }
    ctx.restore();
  }

  public drawMorningMist(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    world: WorldState,
    atmo: SampledAtmosphere,
  ): void {
    const h = ((world.timeOfDay % 24) + 24) % 24;
    const isDawnMist = h >= 5.2 && h <= 8.9;
    const isRainMist = world.weather === 'rain' || world.weather === 'storm';
    const isPostRain = world.rainbowTimer > 12;
    if (!isDawnMist && !isRainMist && !isPostRain) return;

    let intensity = 0;
    if (isDawnMist) {
      intensity = Math.max(intensity, Math.sin(((h - 5.2) / 3.7) * Math.PI) * 0.24);
    }
    if (isRainMist) intensity = Math.max(intensity, 0.16);
    if (isPostRain) intensity = Math.max(intensity, 0.12);
    if (intensity <= 0.01) return;

    ctx.save();
    const mistSprite = getGlowSprite(atmo.nightFactor > 0.35 ? 'mist_cool' : 'mist_warm');
    for (let i = 0; i < 4; i++) {
      const bandW = viewW * (0.58 + (i % 2) * 0.18);
      const bandH = viewH * (0.14 + (i % 3) * 0.04);
      const speed = 7 + i * 2.5;
      const cx = ((world.elapsed * speed + i * viewW * 0.37) % (viewW + bandW)) - bandW * 0.5;
      const cy = viewH * (0.34 + i * 0.13) + Math.sin(world.elapsed * 0.25 + i * 1.9) * 14;
      ctx.globalAlpha = Math.max(0.01, intensity * (0.85 - i * 0.1));
      ctx.drawImage(mistSprite, cx - bandW * 0.52, cy - bandH * 0.65, bandW * 1.04, bandH * 1.3);
    }
    ctx.restore();
  }

  public drawRainSurfaceRipples(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
  ): void {
    if (world.weather !== 'rain' && world.weather !== 'storm') return;
    const s = cam.zoom;
    const count = world.weather === 'storm' ? 14 : 9;
    ctx.save();
    ctx.lineWidth = 1.0 * s;
    for (let i = 0; i < count; i++) {
      const cycle = (world.elapsed * 1.45 + i * 0.37) % 1;
      const gx = 10 + ((i * 7 + Math.floor(world.elapsed * 0.5 + i)) % Math.max(10, world.gridW - 20));
      const gy = 10 + ((i * 11 + Math.floor(world.elapsed * 0.35 + i * 3)) % Math.max(10, world.gridH - 20));
      const t = tileAt(world, gx, gy);
      if (!t?.unlocked) continue;
      if (t.terrain !== 'water' && !t.roadLevel) continue;
      const pos = gridToScreen(gx, gy, t.terrain === 'water' ? 0 : t.elevation, cam, viewW, viewH, world.gridW, world.gridH);
      if (pos.x < -20 || pos.x > viewW + 20 || pos.y < -20 || pos.y > viewH + 20) continue;
      const rad = (2 + cycle * 9.5) * s;
      const alpha = (1 - cycle) * (t.terrain === 'water' ? 0.38 : 0.24);
      ctx.strokeStyle = `rgba(224, 245, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, rad, rad * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Renders atmospheric time-of-day grading with localized warm light cutouts
   * plus soft screen-blended halos for lanterns, hearths, night guards, and boats.
   */
  public renderLightingPass(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    atmo: SampledAtmosphere,
  ): void {
    const lights: PointLight[] = [];
    const s = cam.zoom;
    const isCanal = world.archStyle === 'oriental' || world.tribeId === 'tribe_yingxue';
    const isAstral = world.tribeId === 'tribe_xingqiong';

    const pushLight = (gx: number, gy: number, elev: number, radius: number, kind: LightColor, strength: number, offsetY = -6) => {
      if (strength <= 0.02) return;
      const pos = gridToScreen(gx, gy, elev, cam, viewW, viewH, world.gridW, world.gridH);
      const r = radius * s;
      const y = pos.y + offsetY * s;
      if (pos.x + r < 0 || pos.x - r > viewW || y + r < 0 || y - r > viewH) return;
      lights.push({ x: pos.x, y, r, kind, strength });
    };

    const night = atmo.nightFactor;
    const baseStrength = Math.max(0.16, night * 1.15);

    for (const b of world.buildings) {
      if (b.progress < 1) continue;
      const elev = tileAt(world, b.gx, b.gy)?.elevation ?? 1;
      if (b.kind === 'campfire' || b.burning > 0) {
        const pulse = 1 + Math.sin(world.elapsed * 9 + b.smokePhase) * 0.08;
        pushLight(b.gx, b.gy, elev, 56 * pulse, 'fire', 0.44 * baseStrength);
      } else if (b.kind === 'watchtower') {
        const pulse = 1 + Math.sin(world.elapsed * 7 + b.smokePhase) * 0.06;
        pushLight(b.gx, b.gy, elev + 1.8, 52 * pulse, isAstral ? 'cool' : 'fire', 0.38 * baseStrength);
      } else if (b.kind === 'lantern' || b.kind === 'dock') {
        if (night > 0.16) {
          pushLight(b.gx, b.gy, elev + 0.8, 48, isCanal ? 'crimson' : isAstral ? 'cool' : 'warm', 0.44 * baseStrength);
        }
      } else if (b.kind === 'market' || b.kind === 'clinic' || b.kind === 'inn' || b.kind === 'bazaar') {
        if (night > 0.18) {
          pushLight(b.gx, b.gy, elev + 0.7, 46, isCanal ? 'crimson' : 'warm', 0.34 * baseStrength);
        }
      } else if (b.kind === 'house') {
        if (isHouseLit(world, b, night)) {
          pushLight(b.gx, b.gy, elev + 0.5, 24 + b.level * 4.5, isCanal ? 'crimson' : 'warm', 0.28 * baseStrength);
        }
      } else if (b.kind === 'sky_wonder' && b.level >= 3) {
        pushLight(b.gx, b.gy, elev + 2.2, 64, 'cool', 0.42 * baseStrength);
      } else if ((b.kind === 'clocktower' || b.kind === 'observatory' || b.kind === 'library' || b.kind === 'town_hall' || b.kind === 'theatre') && night > 0.18) {
        pushLight(b.gx, b.gy, elev + 1.4, 58, isAstral ? 'cool' : 'warm', 0.28 * baseStrength);
      }
    }

    // Night-patrolling guards & late strollers carrying swaying warm lanterns!
    if (night > 0.24) {
      for (const v of world.villagers) {
        if (v.role !== 'guard' && v.task !== 'patrol' && v.task !== 'socialize') continue;
        if (v.role !== 'guard' && v.task === 'socialize' && (Math.round(v.gx) * 7 + Math.round(v.gy)) % 3 !== 0) continue;
        const elev = tileAt(world, v.gx, v.gy)?.elevation ?? 1;
        const sway = Math.sin(world.elapsed * 5 + v.animPhase) * 1.5;
        pushLight(v.gx, v.gy, elev + 0.4, v.role === 'guard' ? 30 : 20, isCanal ? 'crimson' : 'warm', 0.36 * night, -10 + sway);
      }

      // Glowing bow lanterns on night-sailing boats!
      for (const w of world.wildlife) {
        if (w.kind !== 'boat') continue;
        pushLight(w.gx, w.gy, 0.2, 26, isCanal ? 'crimson' : 'warm', 0.34 * night, -4);
      }

      // Warm bridgehead lanterns illuminating stone/wood arch bridges & water beneath!
      let bridgeLights = 0;
      for (const t of world.tiles) {
        if (!t.unlocked || !t.bridge) continue;
        // Sample every other bridge span tile to keep glow soft and well-spaced
        if ((t.gx + t.gy) % 2 !== 0) continue;
        pushLight(
          t.gx,
          t.gy,
          1.35,
          34,
          isCanal ? 'crimson' : isAstral ? 'cool' : 'warm',
          0.3 * night,
          -6,
        );
        if (++bridgeLights >= 8) break;
      }
    }

    // 1. Atmospheric veil with localized warm light cutouts on the 1/3-scale offscreen canvas
    // Skip imperceptible midday tint fills (tintAlpha <= 0.035) to avoid a wasted full-screen GPU pass.
    if (atmo.tintAlpha > 0.035 || night > 0.18) {
      const veilAlpha = atmo.tintAlpha * (night > 0.25 ? 1.05 : 0.72);
      if (night > 0.18 && lights.length > 0) {
        const lctx = this.ensureBuffer(viewW, viewH);
        if (lctx && this.lightCanvas) {
          const lw = this.lightCanvas.width;
          const lh = this.lightCanvas.height;
          const sx = lw / viewW;
          const sy = lh / viewH;

          lctx.save();
          lctx.globalCompositeOperation = 'source-over';
          lctx.clearRect(0, 0, lw, lh);
          lctx.fillStyle = rgbCss(atmo.tint, veilAlpha);
          lctx.fillRect(0, 0, lw, lh);

          // Punch soft holes in the darkness where lamps/windows shine
          lctx.globalCompositeOperation = 'destination-out';
          const cutSprite = getGlowSprite('cut');
          for (const l of lights) {
            lctx.globalAlpha = Math.min(0.88, l.strength * 1.45);
            const r = l.r * 1.15;
            lctx.drawImage(cutSprite, (l.x - r) * sx, (l.y - r) * sy, r * 2 * sx, r * 2 * sy);
          }
          lctx.restore();

          ctx.drawImage(this.lightCanvas, 0, 0, viewW, viewH);
        } else {
          ctx.fillStyle = rgbCss(atmo.tint, veilAlpha);
          ctx.fillRect(0, 0, viewW, viewH);
        }
      } else {
        ctx.fillStyle = rgbCss(atmo.tint, veilAlpha);
        ctx.fillRect(0, 0, viewW, viewH);
      }
    }

    // Use additive light sprites. Screen blending triggers a full backdrop read on WebKit.
    if (lights.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const l of lights) {
        ctx.globalAlpha = Math.min(0.7, l.strength * (night > 0.15 ? 0.78 : 0.46));
        ctx.drawImage(getGlowSprite(l.kind), l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      }
      ctx.restore();
    }
  }
}
