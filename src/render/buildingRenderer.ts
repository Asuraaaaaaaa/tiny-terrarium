import { drawCivicDetails } from './civicArt';
import { drawDefense } from './crisisArt';
import { fill, oval, line } from './actorPaint';
import { drawVillageBuilding } from './villageArt';
import { tileAt } from '../world/mapGen';
import type { ArchStyle, Building, WorldState } from '../world/types';
import type { SampledAtmosphere } from './palette';

function resolveStyle(world: WorldState, b: Building): Exclude<ArchStyle, 'mixed'> {
  if (world.archStyle !== 'mixed') return world.archStyle;
  const zone = tileAt(world, b.gx, b.gy)?.zone;
  if (zone === 'south_harbor') return 'oriental';
  if (zone === 'north_highland') return 'nordic';
  return 'euro';
}

function drawOrientalCurvedRoof(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  d: number,
  baseH: number,
  ridgeH: number,
  snowCap: boolean,
): void {
  const hw = w * 0.66;
  const hd = d * 0.62;
  const eavesY = y - baseH;
  const apexY = eavesY - ridgeH;

  // Sweeping upturned dark-slate Jiangnan eaves
  ctx.fillStyle = '#3b4a59';
  ctx.beginPath();
  ctx.moveTo(x - hw, eavesY - 2.5);
  ctx.quadraticCurveTo(x - hw * 0.5, eavesY + hd * 0.45, x, eavesY + hd);
  ctx.quadraticCurveTo(x + hw * 0.5, eavesY + hd * 0.45, x + hw, eavesY - 2.5);
  ctx.quadraticCurveTo(x + hw * 0.45, apexY + ridgeH * 0.55, x, apexY);
  ctx.quadraticCurveTo(x - hw * 0.45, apexY + ridgeH * 0.55, x - hw, eavesY - 2.5);
  ctx.closePath();
  ctx.fill();

  // Lighter left slope highlight
  ctx.fillStyle = '#4e6173';
  ctx.beginPath();
  ctx.moveTo(x - hw, eavesY - 2.5);
  ctx.quadraticCurveTo(x - hw * 0.5, eavesY + hd * 0.45, x, eavesY + hd);
  ctx.lineTo(x, apexY);
  ctx.quadraticCurveTo(x - hw * 0.45, apexY + ridgeH * 0.55, x - hw, eavesY - 2.5);
  ctx.closePath();
  ctx.fill();

  if (snowCap) {
    ctx.fillStyle = 'rgba(244, 250, 255, 0.85)';
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.55, apexY + ridgeH * 0.5);
    ctx.quadraticCurveTo(x, eavesY + hd * 0.25, x + hw * 0.55, apexY + ridgeH * 0.5);
    ctx.lineTo(x, apexY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
): void {
  const hw = w * 0.5;
  const hd = d * 0.5;

  ctx.fillStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(x - hw, y);
  ctx.lineTo(x, y + hd);
  ctx.lineTo(x, y + hd - h);
  ctx.lineTo(x - hw, y - h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightColor;
  ctx.beginPath();
  ctx.moveTo(x + hw, y);
  ctx.lineTo(x, y + hd);
  ctx.lineTo(x, y + hd - h);
  ctx.lineTo(x + hw, y - h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(x, y - hd - h);
  ctx.lineTo(x + hw, y - h);
  ctx.lineTo(x, y + hd - h);
  ctx.lineTo(x - hw, y - h);
  ctx.closePath();
  ctx.fill();
}

function drawPitchedRoof(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  d: number,
  baseH: number,
  ridgeH: number,
  lightColor: string,
  darkColor: string,
  snowCap: boolean,
): void {
  const hw = w * 0.58;
  const hd = d * 0.58;
  const eavesY = y - baseH;
  const apexY = eavesY - ridgeH;

  ctx.fillStyle = lightColor;
  ctx.beginPath();
  ctx.moveTo(x - hw, eavesY);
  ctx.lineTo(x, eavesY + hd);
  ctx.lineTo(x, apexY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = darkColor;
  ctx.beginPath();
  ctx.moveTo(x + hw, eavesY);
  ctx.lineTo(x, eavesY + hd);
  ctx.lineTo(x, apexY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = lightColor;
  ctx.beginPath();
  ctx.moveTo(x - hw, eavesY);
  ctx.lineTo(x, eavesY - hd);
  ctx.lineTo(x, apexY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = darkColor;
  ctx.beginPath();
  ctx.moveTo(x + hw, eavesY);
  ctx.lineTo(x, eavesY - hd);
  ctx.lineTo(x, apexY);
  ctx.closePath();
  ctx.fill();

  if (snowCap) {
    ctx.fillStyle = 'rgba(244, 250, 255, 0.88)';
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.55, eavesY - ridgeH * 0.42);
    ctx.lineTo(x, eavesY + hd * 0.45 - ridgeH * 0.45);
    ctx.lineTo(x + hw * 0.55, eavesY - ridgeH * 0.42);
    ctx.lineTo(x, apexY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawWindow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lit: boolean): void {
  ctx.fillStyle = lit ? '#ffda7c' : '#58748a';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = lit ? '#fff4cc' : '#3a4b5a';
  ctx.lineWidth = Math.max(0.6, w * 0.14);
  ctx.strokeRect(x, y, w, h);
}

export function drawBuilding(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  b: Building,
  sx: number,
  sy: number,
  scale: number,
  atmo: SampledAtmosphere,
  snowCap: boolean,
  isSelected: boolean,
): void {
  drawStructure(ctx, world, b, sx, sy, scale, atmo, snowCap, isSelected);
  if (b.progress < 1) return;
  drawCivicDetails(ctx, world, b, sx, sy, scale);
  if (!world.crisis.defenses.length) return;
  let offset = 0;
  for (const d of world.crisis.defenses) if (d.siteId === b.id) {
    drawDefense(ctx, d.kind, sx + (14 - offset * 13) * scale, sy + 6 * scale, scale);
    offset++;
  }
}

function drawStructure(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  b: Building,
  sx: number,
  sy: number,
  scale: number,
  atmo: SampledAtmosphere,
  snowCap: boolean,
  isSelected: boolean,
): void {
  if (b.kind === 'memorial' && b.honoree && b.progress >= 1) {
    ctx.save();
    ctx.translate(sx,sy);
    ctx.scale(scale,scale);
    oval(ctx,'#35231948',0,2,14,5);
    if (isSelected) oval(ctx,'#ffdf8c',0,1,15,6);
    fill(ctx,'#937750','M-11 1V-4L0 -8 11 -4V1L0 5Z');
    fill(ctx,'#dfbd81','M-11 -4L0 0V5L-11 1Z');
    fill(ctx,'#7c5d39','M-7 -3V-11H7V-3L0 0Z');
    oval(ctx,'#ffe7a8',0,-11,8,3.4);
    fill(ctx,'#49716b','M-7 -12Q-7 -18 -2 -18V-23H2V-18Q7 -18 7 -12Q0 -9 -7 -12');
    oval(ctx,'#5a8575',0,-22,4.9,5.5);
    fill(ctx,'#294948','M-5 -21Q-7 -29 1 -28Q7 -28 5 -20L2 -24Q-1 -21 -5 -21');
    line(ctx,'#edcd86',1.2,-4,-25,-2,-27,2,-27);
    line(ctx,'#a2c39c',1,-6,-13,-5,-16,-2,-17,0,-14);
    for (const d of [-1,1]) for(let j=0;j<4;j++) oval(ctx,j%2?'#ec9458':'#ffdb80',d*(6+2*j),j%2,1.6);
    ctx.restore();
    return;
  }
  if (drawVillageBuilding(ctx, world, b, sx, sy, scale, atmo, isSelected, snowCap)) return;
  const s = scale;
  const lit = atmo.nightFactor > 0.25 || world.weather === 'rain' || world.weather === 'blizzard';

  // Soft directional cast shadow
  ctx.save();
  ctx.fillStyle = `rgba(18, 28, 36, ${(0.24 * (1 - atmo.nightFactor * 0.45)).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(sx + atmo.shadowDx * 10 * s, sy + 3 * s + atmo.shadowDy * 6 * s, 18 * s, 9.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (isSelected) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 226, 138, 0.94)';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2 * s, 24 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Construction / upgrade scaffolding
  if (b.progress < 1) {
    const buildH = (6 + 20 * b.progress) * s;
    drawIsoBox(ctx, sx, sy, 26 * s, 13 * s, buildH, '#dfbe8f', '#c29b68', '#9c784c');
    ctx.strokeStyle = '#7a5534';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(sx - 14 * s, sy + 2 * s);
    ctx.lineTo(sx - 14 * s, sy - buildH - 5 * s);
    ctx.moveTo(sx + 14 * s, sy + 2 * s);
    ctx.lineTo(sx + 14 * s, sy - buildH - 5 * s);
    ctx.moveTo(sx - 14 * s, sy - buildH * 0.6);
    ctx.lineTo(sx + 14 * s, sy - buildH * 0.6);
    ctx.stroke();
    const barW = 24 * s;
    ctx.fillStyle = 'rgba(18, 20, 26, 0.65)';
    ctx.fillRect(sx - barW * 0.5, sy - buildH - 13 * s, barW, 3.5 * s);
    ctx.fillStyle = '#a5e075';
    ctx.fillRect(sx - barW * 0.5, sy - buildH - 13 * s, barW * b.progress, 3.5 * s);
    return;
  }

  switch (b.kind) {
    case 'campfire': {
      ctx.fillStyle = '#7c8187';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(sx + Math.cos(a) * 8 * s, sy + Math.sin(a) * 4 * s, 2.6 * s, 1.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#623d26';
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 5 * s, sy - 1 * s);
      ctx.lineTo(sx + 5 * s, sy + 1 * s);
      ctx.moveTo(sx + 5 * s, sy - 1 * s);
      ctx.lineTo(sx - 5 * s, sy + 1 * s);
      ctx.stroke();
      const flick = Math.sin(world.elapsed * 12 + b.smokePhase) * 1.8 * s;
      ctx.fillStyle = '#f26a2e';
      ctx.beginPath();
      ctx.moveTo(sx - 5 * s, sy);
      ctx.quadraticCurveTo(sx - 2 * s, sy - 11 * s + flick, sx, sy - 14 * s + flick);
      ctx.quadraticCurveTo(sx + 3 * s, sy - 10 * s - flick * 0.5, sx + 5 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe278';
      ctx.beginPath();
      ctx.moveTo(sx - 2.6 * s, sy - 0.5 * s);
      ctx.quadraticCurveTo(sx, sy - 9 * s - flick * 0.4, sx + 2.6 * s, sy - 0.5 * s);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'house': {
      const style = resolveStyle(world, b);
      if (style === 'oriental' && b.level >= 2) {
        // Oriental Jiangnan White-Wall & Sweeping Dark-Tile Pavilion House!
        const stories = b.level >= 4 ? 2 : 1;
        const h1 = (12 + Math.min(b.level, 3) * 2) * s;
        drawIsoBox(ctx, sx, sy + 1 * s, 30 * s, 15 * s, 2.5 * s, '#c8c3b8', '#aba69c', '#8e8a81');
        drawIsoBox(ctx, sx, sy - 1 * s, 28 * s, 14 * s, h1, '#fbf8f1', '#f2ede2', '#ded7c8');
        if (stories === 2) {
          drawOrientalCurvedRoof(ctx, sx, sy - 1 * s, 32 * s, 16 * s, h1 - 1 * s, 8 * s, snowCap);
          drawIsoBox(ctx, sx, sy - h1 - 4 * s, 22 * s, 11 * s, 11 * s, '#fcf9f2', '#f0eadf', '#d8d0c0');
          drawOrientalCurvedRoof(ctx, sx, sy - h1 - 4 * s, 26 * s, 13 * s, 10.5 * s, 12 * s, snowCap);
        } else {
          drawOrientalCurvedRoof(ctx, sx, sy - 1 * s, 30 * s, 15 * s, h1 - 0.5 * s, 12 * s, snowCap);
        }
        // Circular moon window & crimson hanging lantern!
        ctx.fillStyle = lit ? '#ffda7c' : '#566d7e';
        ctx.beginPath();
        ctx.arc(sx + 5.5 * s, sy - 8 * s, 3.2 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#6c4932';
        ctx.lineWidth = 0.9 * s;
        ctx.stroke();
        // Vermilion wooden door
        ctx.fillStyle = '#9c3b32';
        ctx.fillRect(sx - 6.5 * s, sy - 8.5 * s, 4.2 * s, 7.5 * s);
        // Hanging red lantern under eave
        ctx.fillStyle = '#e0483e';
        ctx.beginPath();
        ctx.ellipse(sx - 12 * s, sy - h1 + 2 * s, 2 * s, 2.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      if (style === 'nordic' && b.level >= 2) {
        // Nordic Deep-Timber Steep-Roof Longhouse with Golden Carving
        const h1 = (13 + Math.min(b.level, 4) * 2) * s;
        drawIsoBox(ctx, sx, sy + 1 * s, 32 * s, 16 * s, 3.5 * s, '#969da6', '#7b828c', '#606770');
        drawIsoBox(ctx, sx, sy - 2 * s, 29 * s, 14.5 * s, h1, '#8c6848', '#6b4c33', '#4f3724');
        drawPitchedRoof(ctx, sx, sy - 2 * s, 33 * s, 16.5 * s, h1 - 1 * s, 17 * s, '#4a5d6e', '#324150', snowCap);
        // Crossed Nordic gable horns at apex
        const apexY = sy - 2 * s - h1 - 16 * s;
        ctx.strokeStyle = '#e0b862';
        ctx.lineWidth = 1.4 * s;
        ctx.beginPath();
        ctx.moveTo(sx - 3 * s, apexY - 2 * s);
        ctx.lineTo(sx + 3 * s, apexY + 3 * s);
        ctx.moveTo(sx + 3 * s, apexY - 2 * s);
        ctx.lineTo(sx - 3 * s, apexY + 3 * s);
        ctx.stroke();
        drawWindow(ctx, sx + 4 * s, sy - 10 * s, 4 * s, 4.5 * s, lit);
        ctx.fillStyle = '#472f1e';
        ctx.fillRect(sx - 6.5 * s, sy - 9 * s, 4.5 * s, 8 * s);
        break;
      }

      if (b.level === 1) {
        drawIsoBox(ctx, sx, sy, 22 * s, 11 * s, 11 * s, '#c9ab80', '#b89468', '#96744e');
        drawPitchedRoof(ctx, sx, sy, 24 * s, 12 * s, 10.5 * s, 12 * s, '#e3c06c', '#c39c4c', snowCap);
        ctx.fillStyle = '#5c3c24';
        ctx.fillRect(sx - 5.5 * s, sy - 5.5 * s, 3.4 * s, 6.5 * s);
        drawWindow(ctx, sx + 2.8 * s, sy - 6 * s, 3.2 * s, 3.2 * s, lit);
      } else if (b.level === 2) {
        drawIsoBox(ctx, sx, sy, 26 * s, 13 * s, 14 * s, '#e6d3b3', '#cfa777', '#aa8256');
        drawIsoBox(ctx, sx + 7 * s, sy - 16 * s, 5 * s, 3 * s, 10 * s, '#9ea4aa', '#848b92', '#697078');
        drawPitchedRoof(ctx, sx, sy, 28 * s, 14 * s, 13.5 * s, 13 * s, '#8c6143', '#6b472f', snowCap);
        ctx.fillStyle = '#593924';
        ctx.fillRect(sx - 6.5 * s, sy - 6 * s, 4 * s, 7.5 * s);
        drawWindow(ctx, sx + 3 * s, sy - 7.5 * s, 4 * s, 4 * s, lit);
        // Tiny sunlit clothesline fluttering beside cozy timber cottages
        if (!lit && b.variant % 2 === 0) {
          const fl = Math.sin(world.elapsed * 3.5 + b.gx) * 0.9 * s;
          ctx.strokeStyle = 'rgba(235, 224, 205, 0.65)';
          ctx.lineWidth = 0.7 * s;
          ctx.beginPath();
          ctx.moveTo(sx + 11 * s, sy - 7 * s);
          ctx.lineTo(sx + 20 * s, sy - 5 * s);
          ctx.stroke();
          ctx.fillStyle = '#e58e7a';
          ctx.fillRect(sx + 13 * s, sy - 6.5 * s + fl, 2.5 * s, 3 * s);
          ctx.fillStyle = '#89bdd6';
          ctx.fillRect(sx + 16.5 * s, sy - 5.8 * s - fl, 2.4 * s, 2.8 * s);
        }
      } else if (b.level === 3) {
        drawIsoBox(ctx, sx, sy + 1 * s, 30 * s, 15 * s, 3 * s, '#b8b4aa', '#9b968d', '#7d7971');
        drawIsoBox(ctx, sx, sy - 2 * s, 28 * s, 14 * s, 16 * s, '#e6c4b0', '#c46f56', '#9e533e');
        drawIsoBox(ctx, sx + 8 * s, sy - 18 * s, 5.5 * s, 3.2 * s, 11 * s, '#b45c46', '#9a4936', '#7a3829');
        drawPitchedRoof(ctx, sx, sy - 2 * s, 31 * s, 15.5 * s, 15.5 * s, 14 * s, '#c95744', '#9c3e30', snowCap);
        ctx.fillStyle = '#5a3a28';
        ctx.fillRect(sx - 7 * s, sy - 8 * s, 4.2 * s, 8 * s);
        drawWindow(ctx, sx + 3 * s, sy - 11 * s, 4.2 * s, 4.4 * s, lit);
        drawWindow(ctx, sx - 10 * s, sy - 12 * s, 3.4 * s, 3.6 * s, lit);
      } else if (b.level === 4) {
        drawIsoBox(ctx, sx, sy + 1.5 * s, 34 * s, 17 * s, 2.5 * s, '#d1cbbd', '#b5ae9e', '#948d7e');
        drawIsoBox(ctx, sx, sy - 1 * s, 30 * s, 15 * s, 13 * s, '#e0cbb8', '#be6d58', '#985240');
        drawIsoBox(ctx, sx, sy - 14 * s, 32 * s, 16 * s, 12 * s, '#f8f1e3', '#efe5d1', '#d6c8b0');
        drawIsoBox(ctx, sx + 9 * s, sy - 26 * s, 5.5 * s, 3 * s, 11 * s, '#a89f96', '#8d857d', '#706861');
        const rLight = b.variant % 2 === 0 ? '#5b718c' : '#bd5342';
        const rDark = b.variant % 2 === 0 ? '#40536b' : '#8f3b2e';
        drawPitchedRoof(ctx, sx, sy - 14 * s, 34 * s, 17 * s, 11.5 * s, 15 * s, rLight, rDark, snowCap);
        ctx.fillStyle = '#533522';
        ctx.fillRect(sx - 6.5 * s, sy - 8 * s, 4.4 * s, 8 * s);
        drawWindow(ctx, sx + 3 * s, sy - 9.5 * s, 4.2 * s, 4.4 * s, lit);
        drawWindow(ctx, sx - 11.5 * s, sy - 20.5 * s, 4 * s, 4.2 * s, lit);
        drawWindow(ctx, sx + 3.2 * s, sy - 20.5 * s, 4.2 * s, 4.2 * s, lit);
      } else if (b.level === 5) {
        // Lv.5 Glass Conservatory Villa (玻璃花房公馆)
        drawIsoBox(ctx, sx, sy + 1.5 * s, 36 * s, 18 * s, 3 * s, '#e2ddd1', '#c4beb2', '#a29c90');
        drawIsoBox(ctx, sx - 2 * s, sy - 1 * s, 28 * s, 14 * s, 15 * s, '#faf4e8', '#ece2ce', '#d1c5ae');
        drawIsoBox(ctx, sx - 2 * s, sy - 16 * s, 28 * s, 14 * s, 10 * s, '#f8f2e6', '#e6dac4', '#cbbda4');
        drawPitchedRoof(ctx, sx - 2 * s, sy - 16 * s, 30 * s, 15 * s, 9.5 * s, 13 * s, '#4d7c73', '#365c56', snowCap);
        // Side luminous glass greenhouse dome!
        const gx = sx + 11 * s;
        const gy = sy - 3 * s;
        ctx.fillStyle = lit ? 'rgba(255, 232, 160, 0.58)' : 'rgba(168, 224, 236, 0.58)';
        ctx.beginPath();
        ctx.arc(gx, gy - 5 * s, 7.5 * s, Math.PI, 0);
        ctx.lineTo(gx + 7.5 * s, gy + 1 * s);
        ctx.lineTo(gx - 7.5 * s, gy + 1 * s);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 250, 255, 0.72)';
        ctx.lineWidth = 1 * s;
        ctx.stroke();
        // Inside greenhouse foliage
        ctx.fillStyle = '#68b25d';
        ctx.beginPath();
        ctx.arc(gx - 2 * s, gy - 3 * s, 3 * s, 0, Math.PI * 2);
        ctx.arc(gx + 2 * s, gy - 2 * s, 2.5 * s, 0, Math.PI * 2);
        ctx.fill();
        drawWindow(ctx, sx - 10 * s, sy - 10 * s, 4.2 * s, 5 * s, lit);
        drawWindow(ctx, sx - 10 * s, sy - 22 * s, 4.2 * s, 4.5 * s, lit);
        drawWindow(ctx, sx + 1 * s, sy - 22 * s, 4.2 * s, 4.5 * s, lit);
      } else {
        // Lv.6 Copper-Dome Steam Loft (铜顶蒸汽阁楼)
        drawIsoBox(ctx, sx, sy + 1.5 * s, 38 * s, 19 * s, 3 * s, '#d1c8b8', '#b5aa98', '#928878');
        drawIsoBox(ctx, sx, sy - 1 * s, 32 * s, 16 * s, 15 * s, '#e8d7c0', '#c48358', '#9c633f');
        drawIsoBox(ctx, sx, sy - 16 * s, 30 * s, 15 * s, 13 * s, '#f7efe0', '#e6d8be', '#cbbca0');
        // Patinated copper & brass dome roof
        const dy = sy - 29 * s;
        const grad = ctx.createRadialGradient(sx - 4 * s, dy - 7 * s, 2 * s, sx, dy, 16 * s);
        grad.addColorStop(0, '#9bd4c2');
        grad.addColorStop(0.6, '#509487');
        grad.addColorStop(1, '#31625d');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, dy + 2 * s, 14 * s, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        // Brass spire & rotating weathervane
        ctx.strokeStyle = '#e8bf68';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.moveTo(sx, dy - 12 * s);
        ctx.lineTo(sx, dy - 20 * s);
        ctx.moveTo(sx - 4 * s, dy - 17 * s);
        ctx.lineTo(sx + 4 * s, dy - 17 * s);
        ctx.stroke();
        // Brass steam pipe along side
        ctx.strokeStyle = '#d49d4a';
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        ctx.moveTo(sx + 13 * s, sy - 4 * s);
        ctx.lineTo(sx + 13 * s, sy - 24 * s);
        ctx.stroke();
        drawWindow(ctx, sx - 10 * s, sy - 10 * s, 4.5 * s, 5 * s, lit);
        drawWindow(ctx, sx + 3 * s, sy - 10 * s, 4.5 * s, 5 * s, lit);
        drawWindow(ctx, sx - 9 * s, sy - 23 * s, 4.5 * s, 4.8 * s, lit);
        drawWindow(ctx, sx + 3 * s, sy - 23 * s, 4.5 * s, 4.8 * s, lit);
      }
      break;
    }

    case 'clinic': {
      // Herbalist & Apothecary Clinic (杏林医馆)
      drawIsoBox(ctx, sx, sy, 28 * s, 14 * s, 14 * s, '#f7f4ec', '#eae5d8', '#d2ccbe');
      drawPitchedRoof(ctx, sx, sy, 31 * s, 15.5 * s, 13.5 * s, 12 * s, '#549682', '#3a7062', snowCap);
      // Green apothecary cross sign
      ctx.fillStyle = '#38a876';
      ctx.fillRect(sx - 1.5 * s, sy - 22 * s, 3 * s, 7 * s);
      ctx.fillRect(sx - 3.5 * s, sy - 20 * s, 7 * s, 3 * s);
      drawWindow(ctx, sx + 4 * s, sy - 8 * s, 4 * s, 4 * s, lit);
      ctx.fillStyle = '#6e4e35';
      ctx.fillRect(sx - 6 * s, sy - 7 * s, 4 * s, 7.5 * s);
      // Herbal drying baskets outside the clinic
      ctx.fillStyle = '#c89b62';
      ctx.beginPath();
      ctx.ellipse(sx + 12 * s, sy + 2 * s, 3.6 * s, 2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5eb878';
      ctx.beginPath();
      ctx.ellipse(sx + 12 * s, sy + 1.6 * s, 2.4 * s, 1.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'watchtower': {
      // Frontier Timber & Stone Watchtower (守夜瞭望塔)
      drawIsoBox(ctx, sx, sy, 18 * s, 9 * s, 14 * s, '#b8b4aa', '#9b968c', '#7d7970');
      drawIsoBox(ctx, sx, sy - 14 * s, 14 * s, 7 * s, 14 * s, '#c79e6c', '#a87f50', '#87633b');
      drawIsoBox(ctx, sx, sy - 28 * s, 20 * s, 10 * s, 4 * s, '#b88b5a', '#966c41', '#78532f');
      // Glowing brazier beacon on top!
      const flick = Math.sin(world.elapsed * 14 + b.smokePhase) * 1.4 * s;
      ctx.fillStyle = '#ff7b3b';
      ctx.beginPath();
      ctx.arc(sx, sy - 35 * s + flick, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe580';
      ctx.beginPath();
      ctx.arc(sx, sy - 35.5 * s, 1.8 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'fence': {
      ctx.strokeStyle = '#7c5636';
      ctx.lineWidth = 2.2 * s;
      for (let i = -2; i <= 2; i++) {
        const px = sx + i * 5 * s;
        const py = sy + i * 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py - 9 * s);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(sx - 11 * s, sy - 10 * s);
      ctx.lineTo(sx + 11 * s, sy + 1 * s);
      ctx.stroke();
      break;
    }

    case 'memorial': {
      // Serene hillside stone memorial with wildflowers
      drawIsoBox(ctx, sx, sy, 12 * s, 6 * s, 2.5 * s, '#d4d1c8', '#b8b4aa', '#99958c');
      ctx.fillStyle = '#dfd9cd';
      ctx.beginPath();
      ctx.roundRect(sx - 3.5 * s, sy - 14 * s, 7 * s, 12 * s, [4 * s, 4 * s, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(sx, sy - 9 * s, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
      // Little white flowers offered at base
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx - 3 * s, sy - 1 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.arc(sx + 2.5 * s, sy - 0.5 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'storehouse': {
      drawIsoBox(ctx, sx, sy, 32 * s, 16 * s, 14 * s, '#d9c5a0', '#b88f5f', '#926d44');
      drawPitchedRoof(ctx, sx, sy, 34 * s, 17 * s, 13.5 * s, 11 * s, '#6d7b5b', '#4f5d41', snowCap);
      ctx.fillStyle = '#5f3f26';
      ctx.fillRect(sx - 7 * s, sy - 6 * s, 7.5 * s, 8 * s);
      break;
    }

    case 'farm': {
      const hw = 22 * s;
      const hd = 11 * s;
      ctx.fillStyle = snowCap ? '#cfdbe6' : '#7e5a3b';
      ctx.beginPath();
      ctx.moveTo(sx, sy - hd);
      ctx.lineTo(sx + hw, sy);
      ctx.lineTo(sx, sy + hd);
      ctx.lineTo(sx - hw, sy);
      ctx.closePath();
      ctx.fill();
      if (!snowCap) {
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const wx = sx + (c - r) * 3.8 * s;
            const wy = sy + (c + r) * 1.9 * s;
            const sway = Math.sin(world.elapsed * 2.4 + c * 0.7 + r * 0.5) * 1.6 * s;
            ctx.strokeStyle = '#e6bd53';
            ctx.lineWidth = 1.4 * s;
            ctx.beginPath();
            ctx.moveTo(wx, wy);
            ctx.lineTo(wx + sway, wy - 6.5 * s);
            ctx.stroke();
          }
        }
      }
      break;
    }

    case 'lumber_camp': {
      drawIsoBox(ctx, sx, sy, 24 * s, 12 * s, 10 * s, '#cfa97a', '#a37b4f', '#825e38');
      drawPitchedRoof(ctx, sx, sy, 27 * s, 13.5 * s, 9.5 * s, 8 * s, '#966842', '#704b2d', snowCap);
      break;
    }

    case 'quarry': {
      drawIsoBox(ctx, sx - 4 * s, sy, 16 * s, 9 * s, 9 * s, '#b8bec4', '#9aa1a8', '#7d848c');
      drawIsoBox(ctx, sx + 7 * s, sy + 2 * s, 11 * s, 6 * s, 6 * s, '#cfd4d9', '#aeb4ba', '#8d949c');
      ctx.strokeStyle = '#7c5838';
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 6 * s, sy - 8 * s);
      ctx.lineTo(sx - 6 * s, sy - 24 * s);
      ctx.lineTo(sx + 8 * s, sy - 20 * s);
      ctx.stroke();
      break;
    }

    case 'windmill': {
      drawIsoBox(ctx, sx, sy, 22 * s, 11 * s, 12 * s, '#c4bfb4', '#a8a296', '#8a857a');
      drawIsoBox(ctx, sx, sy - 12 * s, 18 * s, 9 * s, 16 * s, '#f5eee0', '#e8dec8', '#cdc1aa');
      drawPitchedRoof(ctx, sx, sy - 12 * s, 21 * s, 10.5 * s, 15.5 * s, 11 * s, '#c35b46', '#944131', snowCap);
      const hubX = sx - 8 * s;
      const hubY = sy - 25 * s;
      const rot = world.elapsed * (world.weather === 'breeze' ? 2.1 : 1.05);
      ctx.save();
      ctx.translate(hubX, hubY);
      ctx.rotate(rot);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.strokeStyle = '#6d4c32';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -19 * s);
        ctx.stroke();
        ctx.fillStyle = 'rgba(252, 244, 224, 0.92)';
        ctx.fillRect(1 * s, -18 * s, 5.5 * s, 12.5 * s);
      }
      ctx.restore();
      break;
    }

    case 'market': {
      drawIsoBox(ctx, sx, sy, 26 * s, 13 * s, 7 * s, '#d8b786', '#b8925e', '#967245');
      ctx.strokeStyle = '#6d4b2f';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 11 * s, sy - 5 * s);
      ctx.lineTo(sx - 11 * s, sy - 18 * s);
      ctx.moveTo(sx + 11 * s, sy - 5 * s);
      ctx.lineTo(sx + 11 * s, sy - 18 * s);
      ctx.stroke();
      drawPitchedRoof(ctx, sx, sy, 29 * s, 14.5 * s, 16 * s, 6 * s, '#d96350', '#f6ecda', false);
      // Warm fairy-light string along market eaves at dusk/night!
      if (lit) {
        const bulbs = [-9, -4.5, 0, 4.5, 9];
        bulbs.forEach((ox, idx) => {
          ctx.fillStyle = idx % 2 === 0 ? '#ffe07d' : '#ff9170';
          ctx.beginPath();
          ctx.arc(sx + ox * s, sy - 14.5 * s + Math.abs(ox) * 0.25 * s, 1.4 * s, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      break;
    }

    case 'fountain': {
      drawIsoBox(ctx, sx, sy, 26 * s, 13 * s, 4 * s, '#e8e4da', '#cfc9bc', '#b0aa9c');
      ctx.fillStyle = '#6ec4da';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 4 * s, 10 * s, 5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      drawIsoBox(ctx, sx, sy - 4 * s, 6 * s, 3 * s, 10 * s, '#f2eee4', '#d8d2c5', '#bab4a6');
      const jet = Math.sin(world.elapsed * 6) * 1.4 * s;
      ctx.strokeStyle = 'rgba(225, 248, 255, 0.85)';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 14 * s);
      ctx.quadraticCurveTo(sx - 6 * s, sy - 21 * s + jet, sx - 7 * s, sy - 5 * s);
      ctx.moveTo(sx, sy - 14 * s);
      ctx.quadraticCurveTo(sx + 6 * s, sy - 21 * s - jet, sx + 7 * s, sy - 5 * s);
      ctx.stroke();
      break;
    }

    case 'clocktower': {
      drawIsoBox(ctx, sx, sy, 24 * s, 12 * s, 16 * s, '#d4cdc0', '#bfb6a6', '#9e9585');
      drawIsoBox(ctx, sx, sy - 16 * s, 19 * s, 9.5 * s, 24 * s, '#ebe4d6', '#d8cfbe', '#b8ae9c');
      drawPitchedRoof(ctx, sx, sy - 16 * s, 22 * s, 11 * s, 23.5 * s, 18 * s, '#4c6582', '#354860', snowCap);
      const dialX = sx - 4.5 * s;
      const dialY = sy - 30 * s;
      ctx.fillStyle = lit ? '#fff0ba' : '#faf5e6';
      ctx.beginPath();
      ctx.arc(dialX, dialY, 4.6 * s, 0, Math.PI * 2);
      ctx.fill();
      const hourA = ((world.timeOfDay % 12) / 12) * Math.PI * 2 - Math.PI / 2;
      const minA = (world.timeOfDay % 1) * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = '#2d2620';
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.moveTo(dialX, dialY);
      ctx.lineTo(dialX + Math.cos(hourA) * 2.4 * s, dialY + Math.sin(hourA) * 2.4 * s);
      ctx.moveTo(dialX, dialY);
      ctx.lineTo(dialX + Math.cos(minA) * 3.5 * s, dialY + Math.sin(minA) * 3.5 * s);
      ctx.stroke();
      break;
    }

    case 'library': {
      // Grand Classical Academy Library (大图书馆)
      drawIsoBox(ctx, sx, sy + 1 * s, 36 * s, 18 * s, 3 * s, '#e8e2d5', '#ccc5b6', '#aea696');
      drawIsoBox(ctx, sx, sy - 2 * s, 32 * s, 16 * s, 18 * s, '#f4ede0', '#e3d9c6', '#c9bda7');
      // Dome skylight
      ctx.fillStyle = '#556e8f';
      ctx.beginPath();
      ctx.arc(sx, sy - 20 * s, 12 * s, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      // Golden finial
      ctx.fillStyle = '#e8c166';
      ctx.beginPath();
      ctx.arc(sx, sy - 33 * s, 2 * s, 0, Math.PI * 2);
      ctx.fill();
      // Tall arched glowing windows
      drawWindow(ctx, sx - 11 * s, sy - 14 * s, 4 * s, 8 * s, lit);
      drawWindow(ctx, sx - 3 * s, sy - 14 * s, 4 * s, 8 * s, lit);
      drawWindow(ctx, sx + 5 * s, sy - 14 * s, 4 * s, 8 * s, lit);
      break;
    }

    case 'steam_works': {
      // Brass-Gear Steam Foundry (蒸汽齿轮工坊)
      drawIsoBox(ctx, sx, sy, 32 * s, 16 * s, 16 * s, '#c4a694', '#a85a46', '#824232');
      // Twin brass smokestacks
      drawIsoBox(ctx, sx + 8 * s, sy - 16 * s, 5 * s, 3 * s, 16 * s, '#d8a657', '#b5833a', '#8c6227');
      drawIsoBox(ctx, sx + 1 * s, sy - 18 * s, 5 * s, 3 * s, 13 * s, '#d8a657', '#b5833a', '#8c6227');
      // Spinning brass gear on side wall!
      const gx = sx - 8 * s;
      const gy = sy - 9 * s;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(world.elapsed * 1.4);
      ctx.strokeStyle = '#e8be68';
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5 * s, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 7.5 * s, Math.sin(a) * 7.5 * s);
        ctx.stroke();
      }
      ctx.restore();
      drawWindow(ctx, sx + 4 * s, sy - 9 * s, 4.5 * s, 4.5 * s, true);
      break;
    }

    case 'balloon_port': {
      // Mooring tower + tethered colorful hot air balloon!
      drawIsoBox(ctx, sx, sy, 26 * s, 13 * s, 6 * s, '#cfc7b8', '#b0a796', '#8f8678');
      drawIsoBox(ctx, sx - 6 * s, sy - 6 * s, 8 * s, 4 * s, 20 * s, '#d9bc8c', '#b89460', '#947244');
      // Tethered swaying hot air balloon
      const bob = Math.sin(world.elapsed * 2.2) * 3 * s;
      const bx = sx + 8 * s;
      const by = sy - 34 * s + bob;
      ctx.strokeStyle = 'rgba(210, 190, 155, 0.7)';
      ctx.lineWidth = 0.9 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 2 * s, sy - 24 * s);
      ctx.lineTo(bx, by + 11 * s);
      ctx.stroke();
      // Basket
      ctx.fillStyle = '#8b5e3c';
      ctx.fillRect(bx - 2.5 * s, by + 10 * s, 5 * s, 3.5 * s);
      // Striped balloon envelope
      ctx.fillStyle = '#e0694f';
      ctx.beginPath();
      ctx.arc(bx, by, 9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8e2b2';
      ctx.beginPath();
      ctx.ellipse(bx, by, 4 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'observatory': {
      drawIsoBox(ctx, sx, sy, 30 * s, 15 * s, 14 * s, '#e2ddd2', '#c8c1b4', '#a7a093');
      const domeY = sy - 17 * s;
      const grad = ctx.createRadialGradient(sx - 4 * s, domeY - 6 * s, 2 * s, sx, domeY, 15 * s);
      grad.addColorStop(0, '#8ec6b8');
      grad.addColorStop(0.65, '#4b8a82');
      grad.addColorStop(1, '#2f5d5b');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, domeY, 13 * s, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e8c16d';
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.moveTo(sx + 2 * s, domeY - 6 * s);
      ctx.lineTo(sx + 14 * s, domeY - 17 * s + Math.sin(world.elapsed * 0.5) * 3 * s);
      ctx.stroke();
      break;
    }

    case 'sky_wonder': {
      // 4-Stage Floating Celestial Orrery Wonder (传世星轨奇观)
      drawIsoBox(ctx, sx, sy, 34 * s, 17 * s, 8 * s, '#ece8dc', '#cfc9bc', '#afa99b');
      if (b.level >= 2) {
        drawIsoBox(ctx, sx, sy - 8 * s, 24 * s, 12 * s, 14 * s, '#f6f2e8', '#dfd8c8', '#bfb8a8');
      }
      if (b.level >= 3) {
        // Rotating golden celestial rings!
        const ry = sy - 34 * s + Math.sin(world.elapsed * 1.8) * 3 * s;
        ctx.save();
        ctx.translate(sx, ry);
        ctx.strokeStyle = '#f2c96b';
        ctx.lineWidth = 2.2 * s;
        ctx.beginPath();
        ctx.ellipse(0, 0, 15 * s, 6.5 * s, world.elapsed * 0.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, 12 * s, 5 * s, -world.elapsed * 0.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (b.level >= 4) {
        // Eternal radiant crystal core!
        const cy = sy - 34 * s + Math.sin(world.elapsed * 1.8) * 3 * s;
        ctx.fillStyle = '#aef4ff';
        ctx.beginPath();
        ctx.moveTo(sx, cy - 10 * s);
        ctx.lineTo(sx + 6 * s, cy);
        ctx.lineTo(sx, cy + 10 * s);
        ctx.lineTo(sx - 6 * s, cy);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'dock': {
      drawIsoBox(ctx, sx, sy + 2 * s, 26 * s, 12 * s, 4 * s, '#b88b5a', '#966c41', '#78532f');
      ctx.strokeStyle = '#624224';
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(sx + 8 * s, sy + 2 * s);
      ctx.lineTo(sx + 8 * s, sy - 12 * s);
      ctx.stroke();
      ctx.fillStyle = '#ffd573';
      ctx.beginPath();
      ctx.arc(sx + 8 * s, sy - 13 * s, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'lantern': {
      const style = resolveStyle(world, b);
      ctx.strokeStyle = style === 'oriental' ? '#7a352d' : '#3c424d';
      ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 1 * s);
      ctx.lineTo(sx, sy - 17 * s);
      ctx.lineTo(sx + 4.5 * s, sy - 17 * s);
      ctx.stroke();
      ctx.fillStyle = style === 'oriental' ? (lit ? '#ff6f59' : '#c94c42') : lit ? '#ffe082' : '#d8d4c5';
      ctx.beginPath();
      ctx.ellipse(sx + 4.5 * s, sy - 14.5 * s, style === 'oriental' ? 2.4 * s : 2.6 * s, style === 'oriental' ? 3.2 * s : 2.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
}
