import type { WorldState } from '../world/types';
import { getSprite, paint } from './illustrations';
import type { CameraState } from './isoCamera';
import { getGlowSprite } from './lightingLayer';
import type { BiomeArtPalette, SampledAtmosphere } from './palette';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Renders living outer-sea story elements around the central archipelago:
 * - Distant lighthouse reef & tribe-specific horizon islets in the open top-left/top-right waters
 * - Passing distant sailing / steam / canal vessels with soft wakes
 * - Periodic gentle whale surface & ripple rings in the open waters
 * - Drifting sea gulls & soft high-altitude cloud shadows
 * - Floating crystal islets for the Astral cloud-sea tribe
 *
 * Designed with low visual clutter and soft aerial perspective so desktop icons
 * around the screen corners stay completely readable.
 */
export function drawOuterSeaWorld(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  world: WorldState,
  cam: CameraState,
  pal: BiomeArtPalette,
  atmo: SampledAtmosphere,
  economy: boolean,
): void {
  const t = world.elapsed;
  const night = atmo.nightFactor;
  // Gentle parallax anchored to camera pan so distant reefs feel further away than the main island
  const px = cam.panX * 0.28;
  const py = cam.panY * 0.22;

  if (world.tribeId === 'tribe_xingqiong') {
    drawAstralOuterIslets(ctx, viewW, viewH, t, night, px, py, economy);
    return;
  }

  // 1. Subtle distant neighboring archipelago silhouettes along the upper-left / upper-right horizon
  drawDistantHorizonIslets(ctx, viewW, viewH, world, pal, night, px, py);

  // 2. Signature outer reef landmark in the open upper-left sea (hand-painted watercolor islet sprite)
  const reefX = viewW * 0.168 + px * 0.65;
  const reefY = viewH * 0.245 + py * 0.65;
  if (reefX > -160 && reefX < viewW + 160 && reefY > -140 && reefY < viewH + 140) {
    drawOuterLandmarkReef(ctx, reefX, reefY, world, pal, t, night);
  }

  // 3. Tribe-specific scattered outer rocks / drifting ice floes / buoys in open margins
  drawOuterSeaAccents(ctx, viewW, viewH, world, pal, t, night, px, py, economy);

  // 4. Gentle surfacing whale / dolphin ripple in the calm lower-center & upper-left sea
  if (!economy) {
    drawDistantWhale(ctx, viewW * 0.44 + px * 0.45, viewH * 0.915 + py * 0.45, t, night, 0);
    drawDistantWhale(ctx, viewW * 0.26 + px * 0.45, viewH * 0.125 + py * 0.45, t, night, 19);
  }

  // 5. Distant outer-sea vessels cruising calmly outside the main island silhouette
  drawOuterVessel(ctx, viewW, viewH, world, t, night, 0, px, py);
  if (!economy) {
    drawOuterVessel(ctx, viewW, viewH, world, t, night, 1, px, py);
    drawSeaGulls(ctx, viewW, viewH, t, night, px, py);
  }
}

/**
 * Draws broad, feather-soft drifting cloud shadows across the ocean and island fringes
 * during sunny/breezy daytime, giving the water depth and breathing motion.
 */
export function drawOceanCloudShadows(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  world: WorldState,
  atmo: SampledAtmosphere,
  economy: boolean,
): void {
  if (economy || world.tribeId === 'tribe_xingqiong') return;
  if (atmo.nightFactor > 0.35 || world.weather === 'rain' || world.weather === 'storm' || world.weather === 'blizzard') {
    return;
  }
  const strength = (1 - atmo.nightFactor * 2.5) * 0.052;
  if (strength <= 0.008) return;

  ctx.save();
  ctx.fillStyle = `rgba(12, 38, 54, ${strength.toFixed(3)})`;
  const count = 3;
  const t = world.elapsed;
  for (let i = 0; i < count; i++) {
    const speed = 7.5 + i * 2.4;
    const span = viewW + 640;
    const cx = ((t * speed + i * (span / count) + 120) % span) - 320;
    const cy = viewH * (0.2 + i * 0.31) + Math.sin(t * 0.08 + i * 2.1) * 28;
    const rx = 180 + (i % 2) * 58;
    const ry = 62 + (i % 3) * 18;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.18, 0, Math.PI * 2);
    ctx.ellipse(cx + rx * 0.45, cy - ry * 0.25, rx * 0.65, ry * 0.72, -0.14, 0, Math.PI * 2);
    ctx.ellipse(cx - rx * 0.42, cy + ry * 0.18, rx * 0.58, ry * 0.64, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDistantHorizonIslets(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  world: WorldState,
  pal: BiomeArtPalette,
  night: number,
  px: number,
  py: number,
): void {
  ctx.save();
  const isYingxue = world.tribeId === 'tribe_yingxue';
  const isChitong = world.tribeId === 'tribe_chitong';
  const isCold = pal.snowCovered || world.tribeId === 'tribe_lindong';

  // Soft misty distant islands along the top edge (aerial perspective: low contrast, zero desktop icon clash)
  const islets = [
    { x: viewW * 0.30 + px * 0.3, y: viewH * 0.085 + py * 0.3, rx: 92, h: 21, peak: -0.18 },
    { x: viewW * 0.77 + px * 0.3, y: viewH * 0.098 + py * 0.3, rx: 82, h: 17, peak: 0.24 },
  ];

  const baseColor = night > 0.5
    ? 'rgba(18, 36, 60, 0.32)'
    : isCold
      ? 'rgba(176, 202, 214, 0.34)'
      : isChitong
        ? 'rgba(84, 72, 68, 0.25)'
        : isYingxue
          ? 'rgba(48, 96, 102, 0.24)'
          : 'rgba(42, 92, 92, 0.24)';

  const ridgeColor = night > 0.5
    ? 'rgba(34, 58, 88, 0.26)'
    : isCold
      ? 'rgba(240, 248, 254, 0.38)'
      : isYingxue
        ? 'rgba(228, 176, 194, 0.24)'
        : 'rgba(136, 174, 134, 0.22)';

  for (const isl of islets) {
    // Pale watercolor coastal shoal fading softly into the sea
    ctx.fillStyle = night > 0.5 ? 'rgba(88, 136, 170, 0.06)' : 'rgba(216, 248, 238, 0.1)';
    ctx.beginPath();
    ctx.ellipse(isl.x, isl.y + 3.5, isl.rx * 1.18, isl.h * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft double-peaked distant island silhouette
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    ctx.moveTo(isl.x - isl.rx, isl.y + 1.5);
    ctx.quadraticCurveTo(isl.x - isl.rx * 0.56, isl.y - isl.h * 0.85, isl.x + isl.rx * isl.peak, isl.y - isl.h);
    ctx.quadraticCurveTo(isl.x + isl.rx * 0.22, isl.y - isl.h * 0.42, isl.x + isl.rx * 0.52, isl.y - isl.h * 0.68);
    ctx.quadraticCurveTo(isl.x + isl.rx * 0.82, isl.y - isl.h * 0.3, isl.x + isl.rx, isl.y + 1.5);
    ctx.closePath();
    ctx.fill();

    // Secondary sunlit slope
    ctx.fillStyle = ridgeColor;
    ctx.beginPath();
    ctx.moveTo(isl.x - isl.rx * 0.72, isl.y + 0.5);
    ctx.quadraticCurveTo(isl.x + isl.rx * isl.peak, isl.y - isl.h * 0.94, isl.x + isl.rx * 0.26, isl.y - isl.h * 0.22);
    ctx.closePath();
    ctx.fill();

    // Soft horizon mist seam at waterline (broken watercolor strokes, no rigid box)
    ctx.strokeStyle = night > 0.5 ? 'rgba(156, 198, 224, 0.12)' : 'rgba(244, 253, 248, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(isl.x - isl.rx * 0.82, isl.y + 1.8);
    ctx.quadraticCurveTo(isl.x - isl.rx * 0.12, isl.y + 3.4, isl.x + isl.rx * 0.35, isl.y + 2.1);
    ctx.moveTo(isl.x + isl.rx * 0.48, isl.y + 2.2);
    ctx.quadraticCurveTo(isl.x + isl.rx * 0.72, isl.y + 3.1, isl.x + isl.rx * 0.9, isl.y + 1.6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOuterLandmarkReef(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  world: WorldState,
  pal: BiomeArtPalette,
  t: number,
  night: number,
): void {
  const isYingxue = world.tribeId === 'tribe_yingxue';
  const isChitong = world.tribeId === 'tribe_chitong';
  const isCold = pal.snowCovered || world.tribeId === 'tribe_lindong';

  // Pick tribe-matching hand-painted watercolor islet sprite (0: Qinglan, 1: Yingxue, 2: Lindong/Winter, 3: Chitong)
  const spriteIndex = isYingxue ? 1 : isChitong ? 3 : isCold ? 2 : 0;
  const sprite = getSprite('sealandmarks', spriteIndex);

  ctx.save();
  ctx.translate(x, y);

  // 1. Soft watercolor shallow-water reef shelf + gentle animated surf crescents
  const surfPulse = Math.sin(t * 1.35) * 2.1;
  ctx.fillStyle = night > 0.5 ? 'rgba(58, 120, 148, 0.2)' : 'rgba(154, 228, 212, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 6, 76 + surfPulse, 27 + surfPulse * 0.45, -0.05, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = night > 0.5 ? 'rgba(170, 212, 232, 0.22)' : 'rgba(246, 254, 250, 0.42)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 6, 66 + surfPulse * 0.8, 22 + surfPulse * 0.3, -0.04, 0.14, Math.PI * 0.86);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-3, 5, 58 + surfPulse * 0.5, 19 + surfPulse * 0.2, -0.04, Math.PI * 1.12, Math.PI * 1.72);
  ctx.stroke();

  // Soft water contact shadow beneath rock islet
  ctx.fillStyle = 'rgba(10, 32, 46, 0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 7.5, 56, 19, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Render crisp hand-painted watercolor landmark islet
  const drawW = 132;
  let beaconX = -6;
  let beaconY = -88;
  let beaconColor: 'warm' | 'crimson' | 'cool' = 'warm';

  if (sprite) {
    paint(ctx, sprite, 0, 18, drawW);
    if (spriteIndex === 0) {
      // Qinglan stone lighthouse lantern room
      beaconX = -10;
      beaconY = -86;
      beaconColor = 'warm';
    } else if (spriteIndex === 1) {
      // Yingxue lakeside pavilion hanging lanterns
      beaconX = 12;
      beaconY = -56;
      beaconColor = 'crimson';
    } else if (spriteIndex === 2) {
      // Lindong snowy cliff lighthouse
      beaconX = -9;
      beaconY = -92;
      beaconColor = 'cool';
    } else {
      // Chitong brass-dome beacon tower
      beaconX = 2;
      beaconY = -84;
      beaconColor = 'warm';
    }
  }

  // 3. Sweeping soft lighthouse beacon beam & warm lantern glow at dusk / night
  if (night > 0.2) {
    const beamAlpha = Math.min(0.32, (night - 0.18) * 0.42);
    if (spriteIndex !== 1) {
      const sweepAngle = 0.22 + Math.sin(t * 0.42) * 0.72;
      ctx.save();
      ctx.translate(beaconX, beaconY);
      ctx.rotate(sweepAngle);
      const beam = ctx.createLinearGradient(0, 0, 170, 0);
      beam.addColorStop(0, `rgba(255, 236, 170, ${(beamAlpha * 1.15).toFixed(3)})`);
      beam.addColorStop(0.55, `rgba(255, 224, 140, ${(beamAlpha * 0.35).toFixed(3)})`);
      beam.addColorStop(1, 'rgba(255, 224, 140, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, -2.5);
      ctx.lineTo(170, -28);
      ctx.lineTo(170, 28);
      ctx.lineTo(0, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const glow = getGlowSprite(beaconColor);
    ctx.save();
    ctx.globalAlpha = Math.min(0.8, night * 0.88);
    ctx.drawImage(glow, beaconX - 28, beaconY - 28, 56, 56);
    if (spriteIndex === 1) {
      // Second red lantern on left eaves of Jiangnan pavilion
      ctx.drawImage(glow, -18 - 22, -56 - 22, 44, 44);
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawOuterSeaAccents(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  world: WorldState,
  pal: BiomeArtPalette,
  t: number,
  night: number,
  px: number,
  py: number,
  economy: boolean,
): void {
  const isCold = pal.snowCovered || world.tribeId === 'tribe_lindong';
  const isChitong = world.tribeId === 'tribe_chitong';
  const isYingxue = world.tribeId === 'tribe_yingxue';

  ctx.save();
  if (isCold) {
    // Drifting watercolor ice floes & miniature icebergs across open waters
    const floes = [
      { x: 0.09, y: 0.14, rx: 22, ry: 9, h: 8, drift: 3.2 },
      { x: 0.35, y: 0.90, rx: 28, ry: 10, h: 10, drift: 2.6 },
      { x: 0.61, y: 0.92, rx: 19, ry: 7.5, h: 6, drift: 3.8 },
      { x: 0.84, y: 0.25, rx: 24, ry: 9, h: 9, drift: 2.4 },
      { x: 0.28, y: 0.29, rx: 14, ry: 5.5, h: 4, drift: 3.0 },
    ];
    for (let i = 0; i < (economy ? 3 : floes.length); i++) {
      const f = floes[i];
      const fx = viewW * f.x + Math.sin(t * 0.25 + i * 1.9) * f.drift + px * 0.55;
      const fy = viewH * f.y + Math.cos(t * 0.2 + i * 1.3) * 1.4 + py * 0.55;
      // Submerged pale cyan shelf
      ctx.fillStyle = night > 0.5 ? 'rgba(92, 152, 184, 0.16)' : 'rgba(182, 232, 240, 0.24)';
      ctx.beginPath();
      ctx.ellipse(fx, fy + 3, f.rx * 1.18, f.ry * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ice facet underside
      ctx.fillStyle = night > 0.5 ? '#5b7b96' : '#96bccd';
      ctx.beginPath();
      ctx.ellipse(fx, fy + 1.5, f.rx, f.ry, -0.05, 0, Math.PI * 2);
      ctx.fill();
      // Snow cap
      ctx.fillStyle = night > 0.5 ? '#a2bed4' : '#f2f9fc';
      ctx.beginPath();
      ctx.ellipse(fx - 1, fy - 1.5, f.rx * 0.9, f.ry * 0.78, -0.05, 0, Math.PI * 2);
      ctx.fill();
      // Miniature ice ridge peak
      ctx.fillStyle = night > 0.5 ? '#bed4e6' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(fx - f.rx * 0.45, fy - 2);
      ctx.lineTo(fx - f.rx * 0.08, fy - f.h);
      ctx.lineTo(fx + f.rx * 0.36, fy - 1.5);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Hand-painted mossy coastal rock skerries with soft turquoise shoals & gentle surf
    const rockSprite = getSprite('sealandmarks', 7);
    const stacks = [
      { x: 0.285, y: 0.905, w: 46, flip: 1 },
      { x: 0.655, y: 0.912, w: 38, flip: -1 },
      { x: 0.838, y: 0.288, w: 42, flip: 1 },
    ];
    for (let i = 0; i < (economy ? 2 : stacks.length); i++) {
      const st = stacks[i];
      const sx = viewW * st.x + px * 0.52;
      const sy = viewH * st.y + py * 0.52;
      const pulse = Math.sin(t * 1.45 + i * 2.1) * 1.2;

      // Soft submerged shallow turquoise tint
      ctx.fillStyle = night > 0.5 ? 'rgba(60, 118, 144, 0.14)' : 'rgba(154, 226, 208, 0.22)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 3, st.w * 0.68, st.w * 0.25, -0.06, 0, Math.PI * 2);
      ctx.fill();

      // Broken hand-painted perspective surf arc
      ctx.strokeStyle = night > 0.5 ? 'rgba(165, 206, 224, 0.18)' : 'rgba(244, 253, 250, 0.38)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 3.5, st.w * 0.56 + pulse, st.w * 0.2 + pulse * 0.35, -0.04, 0.16, Math.PI * 0.84);
      ctx.stroke();

      if (rockSprite) {
        ctx.save();
        ctx.translate(sx, sy);
        if (st.flip < 0) ctx.scale(-1, 1);
        paint(ctx, rockSprite, 0, 8, st.w);
        ctx.restore();
      }

      // Steam tribe copper channel buoys with gentle blinking lantern
      if (isChitong && i === 0) {
        const bob = Math.sin(t * 2.2) * 1.1;
        ctx.fillStyle = '#c86a3b';
        ctx.beginPath();
        ctx.ellipse(sx + 30, sy + 1 + bob, 4.2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d9a452';
        ctx.fillRect(sx + 29.2, sy - 6.5 + bob, 1.6, 7.5);
        if (night > 0.22 || Math.sin(t * 2.8) > 0.2) {
          ctx.fillStyle = '#ffe082';
          ctx.beginPath();
          ctx.arc(sx + 30, sy - 7.5 + bob, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Yingxue tribe: drifting sakura petal ribbons across the outer waters
    if (isYingxue && !economy) {
      ctx.fillStyle = night > 0.5 ? 'rgba(232, 168, 192, 0.34)' : 'rgba(255, 206, 222, 0.55)';
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const bx = ((t * (6 + (i % 3) * 2) + i * 113) % (viewW + 80)) - 40;
        const by = (i % 2 === 0 ? viewH * 0.14 : viewH * 0.88) + Math.sin(t * 0.8 + i * 1.7) * 28;
        ctx.moveTo(bx + 2.4, by);
        ctx.ellipse(bx, by, 2.4, 1.3, 0.4 + i * 0.2, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDistantWhale(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  t: number,
  night: number,
  offsetSec: number,
): void {
  // Periodic calm surfacing cycle: appears gently for ~8s every 34s
  const cycle = (t + offsetSec) % 34;
  if (cycle > 9.5) return;

  const progress = cycle / 9.5;
  const alpha = smoothstep(0, 0.18, progress) * (1 - smoothstep(0.75, 1, progress));
  if (alpha <= 0.01) return;

  const wx = baseX + (progress - 0.5) * 68;
  const wy = baseY + Math.sin(progress * Math.PI) * -5;
  const arch = Math.sin(progress * Math.PI);

  ctx.save();
  ctx.translate(wx, wy);

  // Expanding calm concentric sea ripples
  ctx.strokeStyle = night > 0.5
    ? `rgba(170, 218, 240, ${(alpha * 0.28).toFixed(3)})`
    : `rgba(242, 254, 250, ${(alpha * 0.44).toFixed(3)})`;
  ctx.lineWidth = 1.1;
  for (let r = 0; r < 2; r++) {
    const ring = (progress * 1.3 + r * 0.35) % 1;
    ctx.beginPath();
    ctx.ellipse(0, 2, 16 + ring * 26, 5 + ring * 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Deep submerged shadow silhouette
  ctx.fillStyle = `rgba(12, 42, 58, ${(alpha * 0.36).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(-2, 3, 21, 6.2, -0.04, 0, Math.PI * 2);
  ctx.fill();

  // Arched smooth whale back gliding above water
  ctx.fillStyle = night > 0.5
    ? `rgba(42, 74, 102, ${(alpha * 0.85).toFixed(3)})`
    : `rgba(48, 86, 104, ${(alpha * 0.82).toFixed(3)})`;
  ctx.beginPath();
  ctx.moveTo(-14, 1.5);
  ctx.quadraticCurveTo(0, -6.5 * arch, 14, 1.5);
  ctx.quadraticCurveTo(0, 3.2, -14, 1.5);
  ctx.closePath();
  ctx.fill();

  // Gentle sunlit rim along the back
  ctx.strokeStyle = night > 0.5
    ? `rgba(160, 206, 236, ${(alpha * 0.4).toFixed(3)})`
    : `rgba(220, 246, 248, ${(alpha * 0.55).toFixed(3)})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.quadraticCurveTo(1, -5.8 * arch, 10, 0.2);
  ctx.stroke();

  // Soft misty water spout near peak of surfacing
  if (progress > 0.22 && progress < 0.62) {
    const spoutP = (progress - 0.22) / 0.4;
    const spoutA = Math.sin(spoutP * Math.PI) * 0.55;
    const spoutH = 9 + spoutP * 11;
    ctx.strokeStyle = `rgba(244, 253, 255, ${spoutA.toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(8, -2);
    ctx.quadraticCurveTo(9, -spoutH, 4, -spoutH - 2);
    ctx.moveTo(8, -2);
    ctx.quadraticCurveTo(10, -spoutH, 13, -spoutH - 1.5);
    ctx.stroke();
  }

  // Graceful tail fluke dipping near the end of the dive
  if (progress > 0.62) {
    const tailP = (progress - 0.62) / 0.38;
    const tailLift = Math.sin(tailP * Math.PI) * 8;
    ctx.fillStyle = night > 0.5
      ? `rgba(38, 66, 94, ${(alpha * 0.85).toFixed(3)})`
      : `rgba(44, 78, 96, ${(alpha * 0.82).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(-14, 1);
    ctx.lineTo(-20, -tailLift);
    ctx.lineTo(-14, -tailLift * 0.55);
    ctx.lineTo(-9, -tailLift * 0.95);
    ctx.lineTo(-11, 1);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawOuterVessel(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  world: WorldState,
  t: number,
  night: number,
  lane: 0 | 1,
  px: number,
  py: number,
): void {
  // Lane 0: glides gently along the open lower sea (left -> right)
  // Lane 1: glides gently across the open upper-left sea (right -> left)
  const dir = lane === 0 ? 1 : -1;
  const speed = lane === 0 ? 11.5 : 8.8;
  const span = viewW + 220;
  const raw = (t * speed + lane * (span * 0.47) + 180) % span;
  const x = (dir === 1 ? raw - 110 : viewW + 110 - raw) + px * 0.5;
  const baseY = lane === 0 ? viewH * 0.895 : viewH * 0.145;
  const y = baseY + Math.sin(t * 0.35 + lane * 2.4) * 9 + py * 0.5;
  const bob = Math.sin(t * 2.1 + lane * 1.7) * 0.9;
  const scale = lane === 0 ? 1 : 0.78;

  const isChitong = world.tribeId === 'tribe_chitong';
  const isYingxue = world.tribeId === 'tribe_yingxue';
  const vesselIdx = isChitong ? 6 : isYingxue ? 5 : 4;
  const vesselSprite = getSprite('sealandmarks', vesselIdx);

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(dir * scale, scale);

  // Soft V-shaped trailing wake behind the hull
  ctx.strokeStyle = night > 0.5 ? 'rgba(176, 214, 236, 0.22)' : 'rgba(244, 253, 250, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-16, 2.5);
  ctx.lineTo(-56, -4.5);
  ctx.moveTo(-16, 3.5);
  ctx.lineTo(-54, 9.5);
  ctx.stroke();

  // Hull reflection in water
  ctx.fillStyle = 'rgba(12, 36, 50, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 5.5, 22, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (vesselSprite) {
    paint(ctx, vesselSprite, 0, 8, vesselIdx === 4 ? 54 : 52);
  }

  // Soft glowing bow lamp at night
  if (night > 0.22) {
    const glow = getGlowSprite(isYingxue ? 'crimson' : 'warm');
    ctx.save();
    ctx.globalAlpha = Math.min(0.68, night * 0.76);
    ctx.drawImage(glow, 2, -20, 28, 28);
    ctx.restore();
  }

  ctx.restore();
}

export function drawSeaGulls(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  t: number,
  night: number,
  px: number,
  py: number,
): void {
  if (night > 0.65) return;
  ctx.save();
  ctx.strokeStyle = `rgba(248, 252, 255, ${(0.62 * (1 - night)).toFixed(3)})`;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const orbitX = viewW * (i < 2 ? 0.21 : 0.74) + px * 0.55;
    const orbitY = viewH * (i < 2 ? 0.26 : 0.85) + py * 0.55;
    const ang = t * (0.36 + i * 0.08) + i * 2.1;
    const gx = orbitX + Math.cos(ang) * (44 + i * 16);
    const gy = orbitY + Math.sin(ang) * (16 + i * 6);
    const flap = Math.sin(t * 5.2 + i * 1.9) * 2.8;
    ctx.beginPath();
    ctx.moveTo(gx - 5.5, gy - flap * 0.5);
    ctx.quadraticCurveTo(gx - 2.5, gy - 3 + flap * 0.4, gx, gy);
    ctx.quadraticCurveTo(gx + 2.5, gy - 3 + flap * 0.4, gx + 5.5, gy - flap * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAstralOuterIslets(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  t: number,
  night: number,
  px: number,
  py: number,
  economy: boolean,
): void {
  const islets = [
    { x: 0.16, y: 0.22, w: 34, h: 16, phase: 0.2, spire: true },
    { x: 0.84, y: 0.21, w: 26, h: 13, phase: 1.9, spire: false },
    { x: 0.42, y: 0.89, w: 30, h: 14, phase: 3.1, spire: true },
    { x: 0.76, y: 0.87, w: 22, h: 11, phase: 4.5, spire: false },
  ];

  ctx.save();
  for (let i = 0; i < (economy ? 2 : islets.length); i++) {
    const isl = islets[i];
    const bob = Math.sin(t * 0.75 + isl.phase) * 5.5;
    const ix = viewW * isl.x + px * 0.45;
    const iy = viewH * isl.y + bob + py * 0.45;

    // Soft halo behind floating crystal shard
    const glow = getGlowSprite('cool');
    ctx.save();
    ctx.globalAlpha = night > 0.35 ? 0.32 : 0.18;
    ctx.drawImage(glow, ix - isl.w * 1.2, iy - isl.h * 1.4, isl.w * 2.4, isl.w * 2.4);
    ctx.restore();

    // Jagged crystal underbelly
    ctx.fillStyle = night > 0.45 ? '#3c4c7a' : '#6e7ca8';
    ctx.beginPath();
    ctx.moveTo(ix - isl.w, iy);
    ctx.lineTo(ix - isl.w * 0.45, iy + isl.h * 1.2);
    ctx.lineTo(ix - isl.w * 0.1, iy + isl.h * 0.85);
    ctx.lineTo(ix + isl.w * 0.12, iy + isl.h * 1.65);
    ctx.lineTo(ix + isl.w * 0.55, iy + isl.h * 0.9);
    ctx.lineTo(ix + isl.w, iy);
    ctx.closePath();
    ctx.fill();

    // Luminous crystal facet highlight
    ctx.fillStyle = night > 0.45 ? '#6d8cc8' : '#a8c6f0';
    ctx.beginPath();
    ctx.moveTo(ix - isl.w * 0.45, iy + 1);
    ctx.lineTo(ix + isl.w * 0.12, iy + isl.h * 1.65);
    ctx.lineTo(ix + isl.w * 0.15, iy + 1);
    ctx.closePath();
    ctx.fill();

    // Moonlit grass top
    ctx.fillStyle = night > 0.45 ? '#7596c8' : '#b7d0f2';
    ctx.beginPath();
    ctx.ellipse(ix, iy, isl.w, isl.h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isl.spire) {
      // Tiny astral crystal obelisk
      ctx.fillStyle = night > 0.45 ? '#b8e8ff' : '#e6f4ff';
      ctx.beginPath();
      ctx.moveTo(ix - 3.5, iy - 1);
      ctx.lineTo(ix, iy - 17);
      ctx.lineTo(ix + 3.5, iy - 1);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}
