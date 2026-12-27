import { type CameraState } from '../render/isoCamera';
import { rgbCss, sampleAtmosphere, type SampledAtmosphere } from '../render/palette';
import { drawCitySprite, getCitySprite } from './cityAtlas';
import { CITY_DISTRICTS, getTrafficSignal } from './citySim';
import type { CityLandmark, CityWorldState } from './cityTypes';

const CITY_TILE_W = 46;
const CITY_TILE_H = 23;

export interface CityHitBox {
  landmark: CityLandmark;
  left: number;
  top: number;
  width: number;
  height: number;
  depth: number;
}

export function cityGridToLocal(gx: number, gy: number, gridSize: number, elev = 0): { ix: number; iy: number } {
  const half = gridSize * 0.5;
  const cx = gx - half;
  const cy = gy - half;
  return {
    ix: (cx - cy) * (CITY_TILE_W * 0.5),
    iy: (cx + cy) * (CITY_TILE_H * 0.5) - elev * 14,
  };
}

export function cityGridToScreen(
  gx: number,
  gy: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  gridSize: number,
  elev = 0,
): { x: number; y: number } {
  const { ix, iy } = cityGridToLocal(gx, gy, gridSize, elev);
  return {
    x: viewW * 0.5 + (ix + cam.panX) * cam.zoom,
    y: viewH * 0.53 + (iy + cam.panY) * cam.zoom,
  };
}

export function computeCityFitCamera(viewW: number, viewH: number, gridSize: number): {
  panX: number;
  panY: number;
  zoom: number;
} {
  const spanW = gridSize * CITY_TILE_W + 170;
  const spanH = gridSize * CITY_TILE_H + 220;
  const zoom = Math.max(0.55, Math.min(1.85, Math.min((viewW * 0.92) / spanW, (viewH * 0.88) / spanH)));
  return { panX: 0, panY: 20, zoom };
}

type CityGlowKind = 'cut' | 'warm' | 'cool' | 'neon';
const cityGlowCache = new Map<CityGlowKind, HTMLCanvasElement>();

function getCityGlow(kind: CityGlowKind): HTMLCanvasElement {
  let c = cityGlowCache.get(kind);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  if (kind === 'cut') {
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.52)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (kind === 'neon') {
    grad.addColorStop(0, 'rgba(130, 224, 255, 1)');
    grad.addColorStop(0.42, 'rgba(255, 174, 232, 0.55)');
    grad.addColorStop(1, 'rgba(120, 170, 255, 0)');
  } else if (kind === 'cool') {
    grad.addColorStop(0, 'rgba(182, 232, 255, 1)');
    grad.addColorStop(0.45, 'rgba(138, 202, 255, 0.42)');
    grad.addColorStop(1, 'rgba(120, 188, 255, 0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 222, 138, 1)');
    grad.addColorStop(0.45, 'rgba(255, 186, 86, 0.42)');
    grad.addColorStop(1, 'rgba(255, 168, 66, 0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  cityGlowCache.set(kind, c);
  return c;
}

export class CityRenderer {
  private lastHitBoxes: CityHitBox[] = [];
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;

  public pickLandmark(x: number, y: number): CityLandmark | null {
    // Test front-to-back (higher depth first)
    const sorted = [...this.lastHitBoxes].sort((a, b) => b.depth - a.depth);
    for (const box of sorted) {
      if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) {
        return box.landmark;
      }
    }
    return null;
  }

  public render(
    canvas: HTMLCanvasElement,
    state: CityWorldState,
    cam: CameraState,
    showLabels: boolean,
    dpr = Math.min(window.devicePixelRatio || 1, 2),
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

    const isOvercast = state.weather === 'rain' || state.weather === 'blizzard';
    const atmo = sampleAtmosphere(state.timeOfDay, isOvercast);
    const cfg = CITY_DISTRICTS[state.districtId];
    const s = cam.zoom;
    const gs = state.gridSize;
    const snow = state.season === 'winter';
    const pt = (gx: number, gy: number, elev = 0) => cityGridToScreen(gx, gy, cam, viewW, viewH, gs, elev);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Museum architectural studio backdrop (never a fantasy ocean!)
    this.drawStudioBackdrop(ctx, viewW, viewH, atmo);

    // 2. Architectural walnut + limestone miniature diorama plinth & ground plane
    this.drawDioramaBase(ctx, state, pt, s, snow);

    // 3. North Grand Canal water channel + riverside greenway promenades
    this.drawGrandCanal(ctx, state, cfg.canalCenterX, cfg.canalHalfWidth, pt, s, snow, atmo.nightFactor);

    // 4. Realistic Beijing multi-lane asphalt roads, crosswalks & live traffic lights
    this.drawAsphaltRoads(ctx, state, pt, s, snow, atmo.nightFactor);

    // 5. Iconic modern bridges across the Grand Canal (Qianhe Xielu white arch bridge!)
    this.drawModernBridges(ctx, state, cfg.canalCenterX, cfg.canalHalfWidth, pt, s, atmo.nightFactor);

    // 6. Moving modern Grand Canal electric sightseeing boats
    this.drawCanalBoats(ctx, state, cfg.canalCenterX, pt, s, atmo.nightFactor);

    // 7. Moving cars, EVs, Beijing blue-white city buses & ambulances obeying traffic signals
    this.drawVehicles(ctx, state, pt, s, atmo.nightFactor);

    // 8. Elevated Beijing Subway Batong Line concrete viaduct + red-white metro trains!
    this.drawElevatedMetro(ctx, state, pt, s, atmo.nightFactor);

    // 9. Depth-sorted photorealistic Tongzhou landmark sprites, ginkgo trees & strolling citizens
    this.lastHitBoxes = [];
    const depthItems: Array<{ depth: number; draw: () => void }> = [];

    // Ginkgo & willow scale-model trees
    const treeSprite = getCitySprite('beijing_ginkgo_trees');
    for (const tr of state.trees) {
      const p = pt(tr.gx, tr.gy);
      depthItems.push({
        depth: tr.gx + tr.gy - 0.15,
        draw: () => {
          ctx.fillStyle = 'rgba(18, 24, 30, 0.22)';
          ctx.beginPath();
          ctx.ellipse(p.x + atmo.shadowDx * 6 * s, p.y + 2 * s, 14 * tr.scale * s, 6.2 * tr.scale * s, 0, 0, Math.PI * 2);
          ctx.fill();
          if (treeSprite) {
            drawCitySprite(ctx, treeSprite, p.x, p.y + 4 * s, 46 * tr.scale * s, tr.flip);
          } else {
            ctx.fillStyle = state.season === 'autumn' ? '#eab634' : snow ? '#dbe8f2' : '#568d4c';
            ctx.beginPath();
            ctx.arc(p.x, p.y - 12 * s, 10 * tr.scale * s, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    }

    // Strolling urban pedestrians
    for (const ped of state.pedestrians) {
      const p = pt(ped.gx, ped.gy);
      depthItems.push({
        depth: ped.gx + ped.gy + 0.05,
        draw: () => {
          const bob = Math.abs(Math.sin(ped.phase)) * 1.1 * s;
          ctx.fillStyle = 'rgba(18, 24, 30, 0.28)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 0.5 * s, 2.2 * s, 1.0 * s, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = ped.coatColor;
          ctx.fillRect(p.x - 1.2 * s, p.y - 5.2 * s - bob, 2.4 * s, 4.2 * s);
          ctx.fillStyle = '#f2d2b6';
          ctx.beginPath();
          ctx.arc(p.x, p.y - 6.4 * s - bob, 1.25 * s, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }

    // Photorealistic Tongzhou Landmarks!
    for (const lm of state.landmarks) {
      const p = pt(lm.gx, lm.gy);
      const selected = state.selectedLandmarkId === lm.id;
      depthItems.push({
        depth: lm.gx + lm.gy + 0.2,
        draw: () => {
          const w = lm.width * s;
          // Realistic architectural contact + directional shadow
          ctx.fillStyle = 'rgba(14, 20, 28, 0.24)';
          ctx.beginPath();
          ctx.ellipse(
            p.x + atmo.shadowDx * 14 * s,
            p.y + 4 * s + atmo.shadowDy * 6 * s,
            w * 0.44,
            w * 0.21,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();

          if (selected) {
            ctx.save();
            ctx.strokeStyle = '#ffdf85';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y + 2 * s, w * 0.48, w * 0.23, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          const sprite = getCitySprite(lm.sprite);
          if (sprite) {
            const box = drawCitySprite(ctx, sprite, p.x, p.y + w * 0.16, w);
            this.lastHitBoxes.push({ landmark: lm, ...box, depth: lm.gx + lm.gy + 0.2 });
          } else {
            // Brief loading placeholder before WebP decode completes
            ctx.fillStyle = '#cfd8e3';
            ctx.fillRect(p.x - w * 0.25, p.y - w * 0.35, w * 0.5, w * 0.35);
            this.lastHitBoxes.push({
              landmark: lm,
              left: p.x - w * 0.25,
              top: p.y - w * 0.35,
              width: w * 0.5,
              height: w * 0.35,
              depth: lm.gx + lm.gy + 0.2,
            });
          }
        },
      });
    }

    depthItems.sort((a, b) => a.depth - b.depth);
    for (const item of depthItems) item.draw();

    // 10. Evening Universal Beijing Resort fireworks & weather precipitation
    this.drawCityEffects(ctx, state, pt, viewW, viewH, s);

    // 11. Realistic twilight/night lighting cutouts + landmark/street illuminations
    this.drawCityLighting(ctx, state, pt, viewW, viewH, s, atmo);

    // 12. Optional clean architectural callout pins in interactive mode
    if (showLabels) {
      this.drawLandmarkBadges(ctx, state, pt, s);
    }

    ctx.restore();
  }

  private drawStudioBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, atmo: SampledAtmosphere) {
    const night = atmo.nightFactor;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (night > 0.5) {
      grad.addColorStop(0, '#0f1726');
      grad.addColorStop(0.55, '#19263b');
      grad.addColorStop(1, '#101824');
    } else if (night > 0.15) {
      grad.addColorStop(0, '#445473');
      grad.addColorStop(0.5, '#c48f78');
      grad.addColorStop(1, '#2c3645');
    } else {
      // Crisp Beijing blue studio atmosphere
      grad.addColorStop(0, '#bfd5e6');
      grad.addColorStop(0.52, '#dce7ee');
      grad.addColorStop(1, '#c3d0d9');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle gallery vignette
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.2, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    rad.addColorStop(0, 'rgba(255,255,255,0)');
    rad.addColorStop(1, night > 0.5 ? 'rgba(4,8,16,0.45)' : 'rgba(28,42,56,0.18)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  private drawDioramaBase(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number, elev?: number) => { x: number; y: number },
    s: number,
    snow: boolean,
  ) {
    const gs = state.gridSize;
    const pN = pt(0, 0);
    const pE = pt(gs, 0);
    const pS = pt(gs, gs);
    const pW = pt(0, gs);
    const slabH = 26 * s;

    // Soft floating gallery shadow underneath the walnut architectural plinth
    ctx.save();
    ctx.fillStyle = 'rgba(10, 16, 24, 0.28)';
    ctx.beginPath();
    ctx.moveTo(pW.x, pW.y + slabH + 14 * s);
    ctx.lineTo(pS.x, pS.y + slabH + 22 * s);
    ctx.lineTo(pE.x, pE.y + slabH + 14 * s);
    ctx.lineTo(pN.x, pN.y + slabH + 8 * s);
    ctx.closePath();
    ctx.fill();

    // Left bevel face (warm architectural walnut wood plinth + limestone rim)
    ctx.fillStyle = '#5c4330';
    ctx.beginPath();
    ctx.moveTo(pW.x, pW.y);
    ctx.lineTo(pS.x, pS.y);
    ctx.lineTo(pS.x, pS.y + slabH);
    ctx.lineTo(pW.x, pW.y + slabH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a89f94';
    ctx.beginPath();
    ctx.moveTo(pW.x, pW.y);
    ctx.lineTo(pS.x, pS.y);
    ctx.lineTo(pS.x, pS.y + 5 * s);
    ctx.lineTo(pW.x, pW.y + 5 * s);
    ctx.closePath();
    ctx.fill();

    // Right bevel face (deeper walnut shade)
    ctx.fillStyle = '#3d2c20';
    ctx.beginPath();
    ctx.moveTo(pS.x, pS.y);
    ctx.lineTo(pE.x, pE.y);
    ctx.lineTo(pE.x, pE.y + slabH);
    ctx.lineTo(pS.x, pS.y + slabH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#857e75';
    ctx.beginPath();
    ctx.moveTo(pS.x, pS.y);
    ctx.lineTo(pE.x, pE.y);
    ctx.lineTo(pE.x, pE.y + 5 * s);
    ctx.lineTo(pS.x, pS.y + 5 * s);
    ctx.closePath();
    ctx.fill();

    // Top realistic urban terrain surface (clipped cleanly to the architectural diorama slab)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pN.x, pN.y);
    ctx.lineTo(pE.x, pE.y);
    ctx.lineTo(pS.x, pS.y);
    ctx.lineTo(pW.x, pW.y);
    ctx.closePath();
    ctx.fillStyle = snow ? '#e2ebf2' : state.season === 'autumn' ? '#cfc9bc' : '#d2d4cc';
    ctx.fill();
    ctx.clip();

    // Lush urban parks: Grand Canal Forest Park (East) + Urban Green Heart (Southeast) + Resort greenery (Southwest)
    const parkFill = snow ? '#eef5fa' : state.season === 'autumn' ? '#95ad64' : '#7ba65a';
    const parkDeep = snow ? '#d6e4ef' : state.season === 'autumn' ? '#7a964e' : '#5e8c45';
    const fillZone = (x0: number, y0: number, x1: number, y1: number, col: string) => {
      const a = pt(x0, y0), b = pt(x1, y0), c = pt(x1, y1), d = pt(x0, y1);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    };
    // Urban Green Heart & Grand Canal Forest Park
    fillZone(14.5, 0.4, 24.6, 24.6, parkFill);
    fillZone(19.2, 10.0, 24.4, 23.6, parkDeep);
    // West riverside park & Universal resort landscaped grounds
    fillZone(0.6, 0.6, 11.4, 8.8, parkFill);
    fillZone(0.6, 17.8, 12.2, 24.4, snow ? '#e8f1f8' : '#b7c7a2');

    // Subtle urban city block paving pads beneath commercial & residential districts
    const blockPad = snow ? '#d9e3ec' : '#dcd9d0';
    fillZone(1.2, 10.2, 10.8, 16.2, blockPad);
    fillZone(15.2, 2.0, 21.8, 8.6, blockPad);
    fillZone(1.2, 17.8, 11.4, 23.6, blockPad);

    ctx.restore();
    // Crisp architectural tabletop rim line
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pN.x, pN.y);
    ctx.lineTo(pE.x, pE.y);
    ctx.lineTo(pS.x, pS.y);
    ctx.lineTo(pW.x, pW.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  private drawGrandCanal(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    canalCenterX: (y: number) => number,
    halfW: number,
    pt: (gx: number, gy: number) => { x: number; y: number },
    s: number,
    snow: boolean,
    night: number,
  ) {
    const gs = state.gridSize;
    const steps = 28;
    const leftPts: Array<{ x: number; y: number }> = [];
    const rightPts: Array<{ x: number; y: number }> = [];
    const leftBank: Array<{ x: number; y: number }> = [];
    const rightBank: Array<{ x: number; y: number }> = [];

    for (let i = 0; i <= steps; i++) {
      const y = (i / steps) * gs;
      const cx = canalCenterX(y);
      leftPts.push(pt(cx - halfW, y));
      rightPts.push(pt(cx + halfW, y));
      leftBank.push(pt(cx - halfW - 0.45, y));
      rightBank.push(pt(cx + halfW + 0.45, y));
    }

    // Stone riverside promenade embankment
    ctx.fillStyle = snow ? '#d4e1ec' : '#c9c4b8';
    ctx.beginPath();
    leftBank.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    for (let i = rightBank.length - 1; i >= 0; i--) ctx.lineTo(rightBank[i].x, rightBank[i].y);
    ctx.closePath();
    ctx.fill();

    // Rich North Grand Canal water channel
    const topP = pt(canalCenterX(0), 0);
    const botP = pt(canalCenterX(gs), gs);
    const waterGrad = ctx.createLinearGradient(topP.x, topP.y, botP.x, botP.y);
    if (night > 0.5) {
      waterGrad.addColorStop(0, '#183850');
      waterGrad.addColorStop(1, '#10263a');
    } else {
      waterGrad.addColorStop(0, snow ? '#679eb0' : '#4a95a8');
      waterGrad.addColorStop(0.5, snow ? '#4c8398' : '#357e94');
      waterGrad.addColorStop(1, snow ? '#396b82' : '#2a697f');
    }
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    leftPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.fill();

    // Subtle animated canal ripples
    ctx.strokeStyle = night > 0.4 ? 'rgba(170, 218, 245, 0.22)' : 'rgba(232, 250, 255, 0.36)';
    ctx.lineWidth = 1.1 * s;
    for (let i = 1; i < steps; i += 2) {
      const y = (i / steps) * gs;
      const cx = canalCenterX(y) + Math.sin(state.elapsed * 1.4 + i) * 0.25;
      const p = pt(cx, y);
      ctx.beginPath();
      ctx.moveTo(p.x - 8 * s, p.y);
      ctx.lineTo(p.x + 8 * s, p.y);
      ctx.stroke();
    }
  }

  private drawAsphaltRoads(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number) => { x: number; y: number },
    s: number,
    snow: boolean,
    night: number,
  ) {
    ctx.save();
    ctx.lineCap = 'butt';

    // 1. Sidewalk curbs + dark asphalt surfaces
    for (const r of state.roads) {
      const a = r.axis === 'x' ? pt(r.start, r.coord) : pt(r.coord, r.start);
      const b = r.axis === 'x' ? pt(r.end, r.coord) : pt(r.coord, r.end);
      const w = (r.lanes === 4 ? 26 : 18) * s;

      // Pale concrete sidewalks
      ctx.strokeStyle = snow ? '#dbe6f0' : '#c8c6be';
      ctx.lineWidth = w + 6 * s;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();

      // Asphalt carriageway
      ctx.strokeStyle = snow ? '#5e6873' : '#4a5159';
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();

      // Double yellow center line for 4-lane boulevards, white dashed for 2-lane
      ctx.save();
      if (r.lanes === 4) {
        ctx.strokeStyle = 'rgba(242, 198, 72, 0.85)';
        ctx.lineWidth = 1.4 * s;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(248, 248, 244, 0.8)';
        ctx.lineWidth = 1.0 * s;
        ctx.setLineDash([5 * s, 5 * s]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Intersections: clean zebra crosswalks + live traffic signal poles!
    const sig = getTrafficSignal(state);
    const sigColor = (c: 'green' | 'yellow' | 'red') =>
      c === 'green' ? '#49e682' : c === 'yellow' ? '#ffd24d' : '#ff5447';

    for (const cx of [6.2, 18.8]) {
      for (const cy of [9.5, 17.0]) {
        const p = pt(cx, cy);
        // Clean asphalt box
        ctx.fillStyle = snow ? '#5e6873' : '#4a5159';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 17 * s, 9 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp white zebra stripes
        ctx.fillStyle = 'rgba(250, 250, 246, 0.82)';
        for (let k = -2; k <= 2; k++) {
          ctx.fillRect(p.x + k * 2.8 * s - 0.7 * s, p.y - 8.5 * s, 1.4 * s, 3.0 * s);
          ctx.fillRect(p.x + k * 2.8 * s - 0.7 * s, p.y + 5.5 * s, 1.4 * s, 3.0 * s);
        }

        // Traffic light pole on corner with live EW / NS signal dots
        const lx = p.x + 15 * s;
        const ly = p.y - 4 * s;
        ctx.strokeStyle = '#333b44';
        ctx.lineWidth = 1.3 * s;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly - 13 * s);
        ctx.stroke();

        ctx.fillStyle = sigColor(sig.ew);
        ctx.beginPath();
        ctx.arc(lx - 1.6 * s, ly - 12 * s, (night > 0.25 ? 2.2 : 1.7) * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = sigColor(sig.ns);
        ctx.beginPath();
        ctx.arc(lx + 1.8 * s, ly - 10.6 * s, (night > 0.25 ? 2.0 : 1.5) * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawModernBridges(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    canalCenterX: (y: number) => number,
    halfW: number,
    pt: (gx: number, gy: number) => { x: number; y: number },
    s: number,
    night: number,
  ) {
    for (const by of state.bridgesY) {
      const cx = canalCenterX(by);
      const a = pt(cx - halfW - 0.8, by);
      const b = pt(cx + halfW + 0.8, by);
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;

      // Bridge shadow on canal water
      ctx.strokeStyle = 'rgba(10, 22, 34, 0.32)';
      ctx.lineWidth = 22 * s;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 5 * s);
      ctx.lineTo(b.x, b.y + 5 * s);
      ctx.stroke();

      // Sleek white modern deck + iconic Qianhe Xielu sculpted white steel arch!
      ctx.strokeStyle = '#e7edf2';
      ctx.lineWidth = 24 * s;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = '#4e5660';
      ctx.lineWidth = 19 * s;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();

      // White twin sweeping arches + stay cables
      ctx.strokeStyle = night > 0.3 ? '#fff3d6' : '#f8fbff';
      ctx.lineWidth = 2.8 * s;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 3 * s);
      ctx.quadraticCurveTo(midX, midY - 28 * s, b.x, b.y - 3 * s);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(182, 226, 250, 0.72)';
      ctx.lineWidth = 0.8 * s;
      for (let k = 1; k <= 5; k++) {
        const t = k / 6;
        const u = 1 - t;
        const dx = a.x + (b.x - a.x) * t;
        const dy = a.y + (b.y - a.y) * t - 2 * s;
        const ax = u * u * a.x + 2 * u * t * midX + t * t * b.x;
        const ay = u * u * (a.y - 3 * s) + 2 * u * t * (midY - 28 * s) + t * t * (b.y - 3 * s);
        ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(ax, ay); ctx.stroke();
      }
    }
  }

  private drawCanalBoats(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    canalCenterX: (y: number) => number,
    pt: (gx: number, gy: number) => { x: number; y: number },
    s: number,
    night: number,
  ) {
    const gs = state.gridSize;
    for (const boat of state.boats) {
      const y = boat.t * gs;
      const x = canalCenterX(y) + (boat.dir > 0 ? 0.35 : -0.35);
      const p = pt(x, y);
      ctx.save();
      ctx.translate(p.x, p.y);
      // Soft V-wake
      ctx.strokeStyle = 'rgba(235, 252, 255, 0.55)';
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-10 * s * boat.dir, -5 * s * boat.dir);
      ctx.moveTo(0, 0);
      ctx.lineTo(-6 * s * boat.dir, 6 * s * boat.dir);
      ctx.stroke();

      // White-and-blue modern electric Grand Canal sightseeing cruise boat
      ctx.fillStyle = '#f4f8fc';
      ctx.beginPath();
      ctx.ellipse(0, 0, 10.5 * s, 4.4 * s, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2b77b8';
      ctx.fillRect(-5.5 * s, -3.5 * s, 11 * s, 2.8 * s);
      ctx.fillStyle = night > 0.25 ? '#ffe79e' : '#b8e8ff';
      ctx.fillRect(-4.5 * s, -3.0 * s, 9 * s, 1.5 * s);
      ctx.restore();
    }
  }

  private drawVehicles(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number) => { x: number; y: number },
    s: number,
    night: number,
  ) {
    for (const v of state.vehicles) {
      const gx = v.axis === 'x' ? v.pos : v.lanePos;
      const gy = v.axis === 'x' ? v.lanePos : v.pos;
      const p = pt(gx, gy);
      const angle = v.axis === 'x' ? 0.46 : -0.46;
      const isBus = v.kind === 'bus';
      const isAmb = v.kind === 'ambulance';
      const len = (isBus ? 11.5 : isAmb ? 8.2 : 6.8) * s;
      const h = (isBus ? 4.8 : 3.4) * s;

      ctx.save();
      ctx.translate(p.x, p.y - 1.2 * s);
      ctx.rotate(angle);
      if (v.dir < 0) ctx.scale(-1, 1);

      // Contact shadow
      ctx.fillStyle = 'rgba(12, 18, 24, 0.36)';
      ctx.fillRect(-len * 0.52, 0.4 * s, len * 1.04, 2.2 * s);

      // Body
      ctx.fillStyle = v.color;
      ctx.fillRect(-len * 0.5, -h, len, h);
      if (isBus) {
        ctx.fillStyle = '#f4f8fc';
        ctx.fillRect(-len * 0.5, -h, len, h * 0.55);
        ctx.fillStyle = night > 0.25 ? '#ffe89c' : '#8cc8e8';
        ctx.fillRect(-len * 0.42, -h * 0.85, len * 0.84, h * 0.35);
      } else if (isAmb) {
        ctx.fillStyle = '#e03c36';
        ctx.fillRect(-len * 0.45, -h * 0.52, len * 0.9, h * 0.22);
        // Blinking blue-red beacon
        ctx.fillStyle = Math.sin(state.elapsed * 12) > 0 ? '#4cb8ff' : '#ff473d';
        ctx.beginPath();
        ctx.arc(0, -h - 0.8 * s, 1.3 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#dce8f2';
        ctx.fillRect(-len * 0.26, -h - 1.4 * s, len * 0.52, 1.5 * s);
      }

      // Headlights & taillights at dusk/night
      if (night > 0.22) {
        ctx.fillStyle = '#fff5bd';
        ctx.beginPath(); ctx.arc(len * 0.52, -h * 0.35, 1.4 * s, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff4438';
        ctx.beginPath(); ctx.arc(-len * 0.52, -h * 0.35, 1.1 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawElevatedMetro(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number, elev?: number) => { x: number; y: number },
    s: number,
    night: number,
  ) {
    const y = state.metroLineY - 0.55;
    const elev = 1.45;
    const gs = state.gridSize;
    const a = pt(0.5, y, elev);
    const b = pt(gs - 0.5, y, elev);

    // Concrete viaduct piers standing along the Batong Line corridor
    ctx.strokeStyle = '#8b949e';
    ctx.lineWidth = 4.2 * s;
    for (let x = 2; x <= gs - 2; x += 3.2) {
      const gnd = pt(x, y, 0);
      const top = pt(x, y, elev);
      ctx.beginPath(); ctx.moveTo(gnd.x, gnd.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    }

    // Elevated light-grey box girder beam & twin steel rails
    ctx.strokeStyle = '#b9c2cc';
    ctx.lineWidth = 10.5 * s;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.strokeStyle = '#68737f';
    ctx.lineWidth = 7.2 * s;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 1.4 * s); ctx.lineTo(b.x, b.y - 1.4 * s); ctx.stroke();

    // Classic Beijing Subway Batong Line 4-car silver-and-crimson trains!
    for (const train of state.metroTrains) {
      for (let car = 0; car < 4; car++) {
        const cx = train.x - train.dir * car * 0.92;
        if (cx < 0.2 || cx > gs - 0.2) continue;
        const p = pt(cx, train.y - 0.55, elev + 0.12);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(0.46);
        // Silver-white metro car body
        ctx.fillStyle = '#eff4f8';
        ctx.fillRect(-7.5 * s, -5.2 * s, 15 * s, 5.2 * s);
        // Iconic Beijing Subway Line 1 / Batong Line crimson stripe!
        ctx.fillStyle = '#c9332b';
        ctx.fillRect(-7.5 * s, -2.0 * s, 15 * s, 1.3 * s);
        // Lit windows
        ctx.fillStyle = night > 0.25 ? '#ffe794' : '#3a546b';
        for (let w = -5.4; w <= 3.6; w += 3.0) {
          ctx.fillRect(w * s, -4.4 * s, 2.0 * s, 1.8 * s);
        }
        ctx.restore();
      }
    }
  }

  private drawCityEffects(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number, elev?: number) => { x: number; y: number },
    viewW: number,
    viewH: number,
    s: number,
  ) {
    // Universal Beijing Resort evening fireworks
    if (state.sparks.length > 0) {
      ctx.save();
      for (const sp of state.sparks) {
        const p = pt(sp.x, sp.y, sp.z);
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Rain / snow weather overlays
    if (state.weather === 'rain' || state.weather === 'blizzard') {
      ctx.save();
      const snow = state.weather === 'blizzard' || state.season === 'winter';
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 89 + state.elapsed * (snow ? 28 : 110)) % (viewW + 40)) - 20;
        const ry = ((i * 67 + state.elapsed * (snow ? 52 : 340)) % (viewH + 40)) - 20;
        if (snow) {
          ctx.fillStyle = 'rgba(255,255,255,0.78)';
          ctx.beginPath(); ctx.arc(rx, ry, 1.8, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(195, 226, 255, 0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 14); ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawCityLighting(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number, elev?: number) => { x: number; y: number },
    viewW: number,
    viewH: number,
    s: number,
    atmo: SampledAtmosphere,
  ) {
    const night = atmo.nightFactor;
    if (atmo.tintAlpha <= 0.01) return;

    const lights: Array<{ x: number; y: number; r: number; kind: 'warm' | 'cool' | 'neon'; alpha: number }> = [];
    if (night > 0.16) {
      for (const lm of state.landmarks) {
        const p = pt(lm.gx, lm.gy, 0.8);
        lights.push({
          x: p.x,
          y: p.y - 16 * s,
          r: lm.lightRadius * s,
          kind: lm.lightColor,
          alpha: Math.min(0.88, night * 0.82),
        });
      }
    }

    const veilAlpha = atmo.tintAlpha * (night > 0.25 ? 1.05 : 0.65);
    if (night > 0.18 && lights.length > 0 && typeof document !== 'undefined') {
      const lw = Math.max(64, Math.ceil(viewW / 3));
      const lh = Math.max(64, Math.ceil(viewH / 3));
      if (!this.lightCanvas) {
        this.lightCanvas = document.createElement('canvas');
        this.lightCtx = this.lightCanvas.getContext('2d');
      }
      if (this.lightCanvas && this.lightCtx) {
        if (this.lightCanvas.width !== lw || this.lightCanvas.height !== lh) {
          this.lightCanvas.width = lw;
          this.lightCanvas.height = lh;
        }
        const lctx = this.lightCtx;
        const sx = lw / viewW;
        const sy = lh / viewH;
        lctx.save();
        lctx.globalCompositeOperation = 'source-over';
        lctx.clearRect(0, 0, lw, lh);
        lctx.fillStyle = rgbCss(atmo.tint, veilAlpha);
        lctx.fillRect(0, 0, lw, lh);
        lctx.globalCompositeOperation = 'destination-out';
        const cut = getCityGlow('cut');
        for (const l of lights) {
          lctx.globalAlpha = Math.min(0.9, l.alpha * 1.1);
          const r = l.r * 1.15;
          lctx.drawImage(cut, (l.x - r) * sx, (l.y - r) * sy, r * 2 * sx, r * 2 * sy);
        }
        lctx.restore();
        ctx.drawImage(this.lightCanvas, 0, 0, viewW, viewH);
      }
    } else {
      ctx.fillStyle = rgbCss(atmo.tint, veilAlpha);
      ctx.fillRect(0, 0, viewW, viewH);
    }

    if (lights.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const l of lights) {
        ctx.globalAlpha = l.alpha * 0.56;
        ctx.drawImage(getCityGlow(l.kind), l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      }
      ctx.restore();
    }
  }

  private drawLandmarkBadges(
    ctx: CanvasRenderingContext2D,
    state: CityWorldState,
    pt: (gx: number, gy: number) => { x: number; y: number },
    s: number,
  ) {
    const featuredIds = new Set([
      'universal_resort',
      'wanli_outlets',
      'taiyiyuan_east',
      'randeng_pagoda',
      'beijing_library',
      'canal_museum',
      'art_center',
      'canal_cbd',
      'batong_station',
    ]);
    ctx.save();
    ctx.font = '600 11px "SF Pro Rounded", "PingFang SC", -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const lm of state.landmarks) {
      if (!featuredIds.has(lm.id) && state.selectedLandmarkId !== lm.id) continue;
      const p = pt(lm.gx, lm.gy);
      const bx = p.x;
      const by = p.y - Math.max(46, lm.width * 0.48) * s;
      const tw = ctx.measureText(lm.name).width + 14;
      const selected = state.selectedLandmarkId === lm.id;

      ctx.fillStyle = selected ? 'rgba(235, 188, 102, 0.94)' : 'rgba(18, 24, 34, 0.78)';
      ctx.beginPath();
      ctx.roundRect(bx - tw * 0.5, by - 10, tw, 20, 999);
      ctx.fill();
      ctx.strokeStyle = selected ? '#fff6dc' : 'rgba(255, 244, 220, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = selected ? '#1d160b' : '#f7f3ea';
      ctx.fillText(lm.name, bx, by + 0.5);
    }
    ctx.restore();
  }
}
