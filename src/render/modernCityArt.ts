import type { Building, Tile, WorldState } from '../world/types';
import { groundShadow, variation } from './illustrations';
import { type CameraState, gridToScreen } from './isoCamera';
import { isHouseLit } from './lightingLayer';
import type { SampledAtmosphere } from './palette';

type Brush = CanvasRenderingContext2D;

function isoBox(
  ctx: Brush,
  cx: number,
  by: number,
  w: number,
  d: number,
  h: number,
  topCol: string | CanvasGradient,
  leftCol: string | CanvasGradient,
  rightCol: string | CanvasGradient,
) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  // Left face
  ctx.fillStyle = leftCol;
  ctx.beginPath();
  ctx.moveTo(cx - hw, by - hd);
  ctx.lineTo(cx, by);
  ctx.lineTo(cx, by - h);
  ctx.lineTo(cx - hw, by - hd - h);
  ctx.closePath();
  ctx.fill();
  // Right face
  ctx.fillStyle = rightCol;
  ctx.beginPath();
  ctx.moveTo(cx + hw, by - hd);
  ctx.lineTo(cx, by);
  ctx.lineTo(cx, by - h);
  ctx.lineTo(cx + hw, by - hd - h);
  ctx.closePath();
  ctx.fill();
  // Top face
  ctx.fillStyle = topCol;
  ctx.beginPath();
  ctx.moveTo(cx, by - h - d);
  ctx.lineTo(cx + hw, by - h - hd);
  ctx.lineTo(cx, by - h);
  ctx.lineTo(cx - hw, by - h - hd);
  ctx.closePath();
  ctx.fill();
}

function drawUniversalResort(ctx: Brush, time: number, night: number, snow: boolean) {
  // Iconic Universal Beijing Resort: fountain plaza + rotating blue/gold globe + classic arch + castle spires!
  // Distant fairy-tale castle silhouette behind the globe
  ctx.fillStyle = '#c8d2de';
  ctx.fillRect(-16, -42, 7, 26);
  ctx.fillRect(-6, -48, 8, 32);
  ctx.fillRect(6, -38, 6, 22);
  // Blue storybook spire roofs
  ctx.fillStyle = snow ? '#eef6fc' : '#3a6898';
  for (const [sx, sy, sw, sh] of [[-12.5, -42, 5.5, 11], [-2, -48, 6.2, 13], [9, -38, 4.8, 9]]) {
    ctx.beginPath();
    ctx.moveTo(sx - sw, sy);
    ctx.lineTo(sx, sy - sh);
    ctx.lineTo(sx + sw, sy);
    ctx.closePath();
    ctx.fill();
  }
  // Classic cream curved entrance arch
  ctx.strokeStyle = '#f2e8d4';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, -14, 19, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();

  // Circular turquoise fountain pool
  ctx.fillStyle = '#d7dfe6';
  ctx.beginPath();
  ctx.ellipse(0, -1, 20, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#48a4be';
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 17, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Fountain water mist jets
  for (let i = 0; i < 6; i++) {
    const t = (time * 1.6 + i * 0.31) % 1;
    const ang = (i / 6) * Math.PI * 2 + time * 0.4;
    ctx.fillStyle = 'rgba(225, 250, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(Math.cos(ang) * 11, -3 - Math.sin(t * Math.PI) * 6, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pedestal & slowly rotating iconic blue/gold Globe!
  ctx.fillStyle = '#9aa6b5';
  ctx.fillRect(-3, -11, 6, 9);
  const gy = -22;
  const gr = 11.5;
  const globeGrad = ctx.createRadialGradient(-3.5, gy - 4, 1.5, 0, gy, gr);
  globeGrad.addColorStop(0, '#62c4f5');
  globeGrad.addColorStop(0.55, '#1f6fb8');
  globeGrad.addColorStop(1, '#103466');
  ctx.fillStyle = globeGrad;
  ctx.beginPath();
  ctx.arc(0, gy, gr, 0, Math.PI * 2);
  ctx.fill();

  // Rotating gold-green continents clipped inside the globe
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, gy, gr - 0.5, 0, Math.PI * 2);
  ctx.clip();
  const spin = ((time * 8) % 28) - 14;
  ctx.fillStyle = '#e5be62';
  for (const offset of [spin - 28, spin, spin + 28]) {
    ctx.beginPath();
    ctx.ellipse(offset - 3, gy - 3, 5.2, 3.0, -0.25, 0, Math.PI * 2);
    ctx.ellipse(offset + 5, gy + 2.5, 4.4, 2.7, 0.2, 0, Math.PI * 2);
    ctx.ellipse(offset - 8, gy + 4, 3.2, 2.2, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Iconic golden tilted orbiting ribbon band around the globe
  ctx.save();
  ctx.translate(0, gy);
  ctx.rotate(-0.22);
  ctx.strokeStyle = night > 0.25 ? '#ffe794' : '#f2c14e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15.8, 4.4, 0, -0.15, Math.PI + 0.15);
  ctx.stroke();
  ctx.strokeStyle = '#fff8dc';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15.8, 4.4, 0, 0.1, Math.PI - 0.1);
  ctx.stroke();
  ctx.restore();
}

function drawWanliOutlets(ctx: Brush, night: number, snow: boolean) {
  // 湾里 · 王府井奥莱: modern sculptural wave-glass atrium mall + warm coral-gold facade + terrace parasols!
  // Warm limestone commercial plaza base
  ctx.fillStyle = snow ? '#dbe6ef' : '#ded6c8';
  ctx.beginPath();
  ctx.ellipse(0, 1, 25, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main modern retail podium (coral-terracotta + champagne gold + wide glass storefront)
  isoBox(ctx, -6, -1, 26, 14, 15, snow ? '#f0f6fb' : '#f4ece2', '#d98a5f', '#b86842');
  isoBox(ctx, 10, 1, 20, 11, 19, snow ? '#eef6fc' : '#e6eef5', '#c8dcea', '#86a7c2');

  // Sculptural flowing white wave glass dome over atrium (Wanli WellTown signature!)
  ctx.fillStyle = snow ? '#ffffff' : '#f7f9fc';
  ctx.beginPath();
  ctx.moveTo(-18, -16);
  ctx.quadraticCurveTo(-5, -28, 8, -21);
  ctx.quadraticCurveTo(18, -25, 22, -16);
  ctx.quadraticCurveTo(6, -11, -18, -16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e6b868';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Illuminated retail shopfronts
  const shopGlow = night > 0.2 ? '#ffe18f' : '#e8f5ff';
  ctx.fillStyle = shopGlow;
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(-15 + i * 5.2, -9.5, 3.6, 5.2);
  }
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(3 + i * 5.0, -13, 3.4, 8.2);
  }

  // Glowing boutique fascia strip
  ctx.fillStyle = night > 0.2 ? '#ffae52' : '#d65e3e';
  ctx.fillRect(-14, -13.5, 19, 2.2);

  // Outdoor terrace cafe umbrellas
  for (const [ux, uy, col] of [[-12, 3, '#e0644a'], [-4, 5, '#f2b84b'], [14, 4, '#4c99b8']] as const) {
    ctx.strokeStyle = '#5e4b3c';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(ux, uy);
    ctx.lineTo(ux, uy - 5);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(ux, uy - 5.2, 3.4, 1.7, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTaiyiyuanEast(ctx: Brush, night: number, snow: boolean) {
  // 太医院东区: clean modern hospital complex with sky-blue glass ribbons, red cross emblem & glass canopy!
  isoBox(ctx, 0, 2, 34, 17, 22, snow ? '#f3f8fc' : '#e8edf2', '#f2f5f8', '#ccd6e0');
  // Upper inpatient wing
  isoBox(ctx, -4, -18, 20, 11, 10, snow ? '#ffffff' : '#dce5ee', '#eef3f8', '#b8c7d6');

  // Horizontal sky-blue clinical glass bands
  const winCol = night > 0.22 ? '#fff0ba' : '#6ea8c9';
  ctx.fillStyle = winCol;
  for (const wy of [-6, -12, -18]) {
    ctx.fillRect(-14, wy, 12, 2.5);
    ctx.fillRect(2, wy, 12, 2.5);
  }
  ctx.fillRect(-12, -25, 10, 2.6);

  // Iconic bright red medical cross emblem on upper facade!
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(8, -24, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dc3c38';
  ctx.fillRect(6.9, -26.8, 2.2, 5.6);
  ctx.fillRect(5.2, -25.1, 5.6, 2.2);

  // Modern curved glass emergency drop-off canopy
  ctx.fillStyle = '#5ba7c7cc';
  ctx.beginPath();
  ctx.moveTo(-6, -2);
  ctx.lineTo(6, 4);
  ctx.lineTo(13, 0.5);
  ctx.lineTo(1, -5.5);
  ctx.closePath();
  ctx.fill();
  // Tiny parked white ambulance
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(9, 2, 6.5, 3.4);
  ctx.fillStyle = '#e03e36';
  ctx.fillRect(10.5, 3.2, 3.5, 0.9);
}

function drawRandengPagoda(ctx: Brush, night: number, snow: boolean) {
  // 燃灯佛舍利塔: iconic 13-tier octagonal ancient brick pagoda standing beside North Grand Canal!
  // Stone terrace base
  isoBox(ctx, 0, 2, 20, 10, 4, snow ? '#eaf3fa' : '#c9bfb0', '#9f9486', '#7a7064');
  // Red lower sanctuary wall & arched doorway
  isoBox(ctx, 0, -2, 13, 7, 8, '#7a4d3f', '#a84234', '#7e2f26');
  ctx.fillStyle = '#2d1c18';
  ctx.beginPath();
  ctx.arc(0, -2, 2.2, Math.PI, 0);
  ctx.fill();

  // Dense multi-tiered octagonal eaves rising skyward!
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const ty = -10 - i * 5.2;
    const tw = 11.5 - i * 0.95;
    // Narrow cream-brick shaft
    ctx.fillStyle = '#dfd4c1';
    ctx.fillRect(-tw * 0.48, ty - 2.6, tw * 0.96, 3.2);
    // Upturned grey-tile roof eave
    ctx.fillStyle = snow ? '#e8f1f8' : i % 2 === 0 ? '#55616d' : '#46515c';
    ctx.beginPath();
    ctx.moveTo(-tw, ty);
    ctx.quadraticCurveTo(0, ty - 3.6, tw, ty);
    ctx.quadraticCurveTo(0, ty + 1.6, -tw, ty);
    ctx.closePath();
    ctx.fill();
    // Warm golden contour illumination at night
    if (night > 0.22) {
      ctx.strokeStyle = 'rgba(255, 214, 118, 0.85)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-tw * 0.85, ty);
      ctx.lineTo(tw * 0.85, ty);
      ctx.stroke();
    }
  }
  // Bronze spire finial
  ctx.strokeStyle = '#d6a44b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.lineTo(0, -54);
  ctx.stroke();
  ctx.fillStyle = '#ffdf82';
  ctx.beginPath();
  ctx.arc(0, -54.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawBeijingLibrary(ctx: Brush, night: number, snow: boolean) {
  // 北京城市图书馆（森林书苑）: sweeping ginkgo-leaf canopy roof + huge warm glass curtain wall!
  isoBox(ctx, 0, 2, 36, 18, 17, '#e2e9ef', night > 0.2 ? '#ffe59c' : '#8ec4db', night > 0.2 ? '#e6ba64' : '#5f94b0');
  // Internal terraced book-hill silhouettes visible through the glass
  ctx.fillStyle = night > 0.2 ? 'rgba(176, 114, 58, 0.55)' : 'rgba(226, 186, 128, 0.65)';
  ctx.fillRect(-14, -7, 12, 6);
  ctx.fillRect(-10, -12, 10, 5);
  ctx.fillRect(2, -9, 12, 7);
  // Iconic sculptural golden-wood ginkgo-leaf undulating roof!
  ctx.fillStyle = snow ? '#eef6fc' : '#d6a452';
  ctx.beginPath();
  ctx.moveTo(-22, -16);
  ctx.quadraticCurveTo(-10, -25, 0, -19);
  ctx.quadraticCurveTo(11, -26, 22, -16);
  ctx.quadraticCurveTo(8, -11, 0, -14);
  ctx.quadraticCurveTo(-9, -11, -22, -16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff2cc';
  ctx.lineWidth = 1.0;
  ctx.stroke();
}

function drawCanalMuseum(ctx: Brush, night: number, snow: boolean) {
  // 大运河博物馆（运河之舟）: graceful white billowing sail roof!
  isoBox(ctx, 0, 2, 32, 16, 12, '#e2ebf2', night > 0.2 ? '#ffdf92' : '#84b7ce', '#56859e');
  ctx.fillStyle = snow ? '#ffffff' : '#f4f7fb';
  ctx.beginPath();
  ctx.moveTo(-20, -11);
  ctx.quadraticCurveTo(-6, -29, 18, -22);
  ctx.quadraticCurveTo(10, -12, -20, -11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#9bb6cc';
  ctx.lineWidth = 1.0;
  ctx.stroke();
}

function drawArtCenter(ctx: Brush, night: number, snow: boolean) {
  // 北京艺术中心（文化粮仓）: folded metallic granary roof + warm concert hall glass!
  isoBox(ctx, 0, 2, 34, 17, 15, '#c4ccd4', night > 0.2 ? '#ffdb8a' : '#8fa9bc', '#688296');
  // Twin pitched folded granary roofs
  const roofA = snow ? '#f2f7fc' : '#b8946e';
  const roofB = snow ? '#d9e7f2' : '#8e6c4d';
  for (const ox of [-8, 8]) {
    ctx.fillStyle = roofA;
    ctx.beginPath();
    ctx.moveTo(ox - 10, -13);
    ctx.lineTo(ox, -25);
    ctx.lineTo(ox + 10, -13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = roofB;
    ctx.beginPath();
    ctx.moveTo(ox, -25);
    ctx.lineTo(ox + 10, -13);
    ctx.lineTo(ox + 2, -13);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTongzhouHome(ctx: Brush, w: WorldState, b: Building, seed: number, night: number, snow: boolean) {
  const lit = isHouseLit(w, b, night);
  if (b.level <= 2) {
    // 老通州南大街灰砖小院
    isoBox(ctx, 0, 2, 24, 13, 10, snow ? '#f1f7fc' : '#69727b', '#a8adb2', '#868d94');
    // Traditional grey pitched roof & red courtyard gate
    ctx.fillStyle = snow ? '#eef6fc' : '#505962';
    ctx.beginPath();
    ctx.moveTo(-14, -8); ctx.lineTo(0, -16); ctx.lineTo(14, -8); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b53a2e';
    ctx.fillRect(-2.2, -4.5, 4.4, 5.5);
    if (lit) {
      ctx.fillStyle = '#ffe596';
      ctx.fillRect(-8, -5, 3, 2.5);
      ctx.fillRect(5, -5, 3, 2.5);
    }
    return;
  }

  if (b.level <= 4) {
    // 通州现代小区板楼 (warm cream/brick facade + balconies)
    const h = b.level === 3 ? 22 : 29;
    const warm = (seed & 1) === 0;
    isoBox(
      ctx,
      0,
      2,
      26,
      14,
      h,
      snow ? '#eef6fc' : '#d2d8de',
      warm ? '#ebe0d2' : '#e2e8ee',
      warm ? '#c9b7a2' : '#b8c4d0',
    );
    // Neat apartment window grid
    const rows = b.level === 3 ? 3 : 4;
    for (let r = 0; r < rows; r++) {
      const wy = -6 - r * 5.4;
      for (let c = 0; c < 3; c++) {
        const wLit = lit && ((seed + r * 3 + c) % 3 !== 0);
        ctx.fillStyle = wLit ? '#ffe694' : '#5f7d94';
        ctx.fillRect(-10.5 + c * 3.4, wy, 2.2, 3.0);
        ctx.fillRect(2.2 + c * 3.4, wy, 2.2, 3.0);
      }
    }
    return;
  }

  // Lv5–6: 运河商务区现代玻璃幕墙写字楼 (CBD sky-blue glass skyscraper + night skyline grid!)
  const h = b.level === 5 ? 38 : 48 + (seed % 3) * 5;
  const glassLeft = ctx.createLinearGradient(-12, -h, 0, 0);
  glassLeft.addColorStop(0, '#8cc8e8');
  glassLeft.addColorStop(0.55, '#4b86b0');
  glassLeft.addColorStop(1, '#315d82');
  const glassRight = ctx.createLinearGradient(0, -h, 12, 0);
  glassRight.addColorStop(0, '#5d98c2');
  glassRight.addColorStop(1, '#224566');
  isoBox(ctx, 0, 2, 24, 13, h, snow ? '#eef6fc' : '#b9d4e8', glassLeft, glassRight);

  // Subtle architectural crown / diagonal chamfer
  ctx.fillStyle = '#dcebf7';
  ctx.fillRect(-6, -h - 4, 12, 4);
  if (night > 0.25) {
    ctx.fillStyle = '#ff6d5a';
    ctx.beginPath();
    ctx.arc(0, -h - 5.2, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Skyscraper window strips (glowing warmly at night!)
  const floors = Math.floor((h - 8) / 5);
  for (let f = 0; f < floors; f++) {
    const wy = -6 - f * 5;
    for (let c = 0; c < 3; c++) {
      const cellLit = night > 0.2 && ((seed + f * 5 + c * 3) % 4 !== 0);
      ctx.fillStyle = cellLit ? (f % 2 === 0 ? '#ffe79c' : '#d6f2ff') : 'rgba(210, 238, 255, 0.24)';
      ctx.fillRect(-9.6 + c * 3.1, wy, 2.2, 2.2);
      ctx.fillRect(1.8 + c * 3.1, wy, 2.2, 2.2);
    }
  }
}

/**
 * Renders realistic miniature landmarks & architecture for real-world city districts
 * (currently Beijing Tongzhou Sub-Center; extensible to more districts/cities).
 */
export function drawModernCityBuilding(
  ctx: Brush,
  w: WorldState,
  b: Building,
  x: number,
  y: number,
  scale: number,
  light: SampledAtmosphere,
  selected: boolean,
  snowCovered: boolean,
): boolean {
  if (w.tribeId !== 'tribe_tongzhou') return false;
  if (b.progress < 1) return false; // Let standard scaffolding handle construction cleanly

  const seed = variation(w.seed, b.gx, b.gy);
  const time = w.elapsed + (seed % 71) * 0.1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const shadowR = b.kind === 'sky_wonder' || b.kind === 'market' || b.kind === 'library' ? 24 : 18;
  groundShadow(ctx, light.shadowDx * 7, 2 + light.shadowDy * 3.5, shadowR * 1.45, shadowR * 0.72);
  if (selected) {
    ctx.strokeStyle = '#ffe7a1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 2, shadowR + 4, shadowR * 0.48, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  switch (b.kind) {
    case 'sky_wonder':
      drawUniversalResort(ctx, time, light.nightFactor, snowCovered);
      break;
    case 'market':
      drawWanliOutlets(ctx, light.nightFactor, snowCovered);
      break;
    case 'clinic':
      drawTaiyiyuanEast(ctx, light.nightFactor, snowCovered);
      break;
    case 'clocktower':
    case 'watchtower':
      drawRandengPagoda(ctx, light.nightFactor, snowCovered);
      break;
    case 'library':
      drawBeijingLibrary(ctx, light.nightFactor, snowCovered);
      break;
    case 'observatory':
      drawCanalMuseum(ctx, light.nightFactor, snowCovered);
      break;
    case 'steam_works':
      drawArtCenter(ctx, light.nightFactor, snowCovered);
      break;
    case 'house':
      drawTongzhouHome(ctx, w, b, seed, light.nightFactor, snowCovered);
      break;
    default:
      ctx.restore();
      return false;
  }

  ctx.restore();
  return true;
}

/**
 * Draws lightweight miniature city cars & Beijing buses cruising smoothly along asphalt roads
 * in Tongzhou without altering simulation state or adding texture memory!
 */
export function drawModernStreetTraffic(
  ctx: Brush,
  world: WorldState,
  roadTiles: Tile[],
  cam: CameraState,
  viewW: number,
  viewH: number,
  nightFactor: number,
): void {
  if (world.tribeId !== 'tribe_tongzhou' || roadTiles.length < 4) return;
  const s = cam.zoom;
  const carCount = Math.min(8, Math.max(3, Math.floor(roadTiles.length / 12)));
  const colors = ['#f4f6f8', '#3c78b8', '#d94d42', '#49a87a', '#3a424d', '#e8b648'];

  ctx.save();
  for (let i = 0; i < carCount; i++) {
    const isBus = i % 4 === 0;
    const speed = isBus ? 0.42 : 0.68 + (i % 3) * 0.14;
    const progress = (world.elapsed * speed + i * 7.3) % roadTiles.length;
    const idxA = Math.floor(progress);
    const idxB = (idxA + 1) % roadTiles.length;
    const a = roadTiles[idxA];
    const b = roadTiles[idxB];
    // Only glide smoothly between adjacent road tiles
    const dist = Math.hypot(b.gx - a.gx, b.gy - a.gy);
    const frac = dist <= 1.6 ? progress - idxA : 0;
    const gx = a.gx + (b.gx - a.gx) * frac;
    const gy = a.gy + (b.gy - a.gy) * frac;
    const pos = gridToScreen(gx, gy, a.elevation, cam, viewW, viewH, world.gridW, world.gridH);
    if (pos.x < -30 || pos.x > viewW + 30 || pos.y < -30 || pos.y > viewH + 30) continue;

    ctx.save();
    ctx.translate(pos.x, pos.y - 1.5 * s);
    // Soft car shadow
    ctx.fillStyle = 'rgba(18, 24, 30, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 1.2 * s, (isBus ? 6.5 : 4.2) * s, 2.0 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isBus) {
      // Classic blue-and-white Beijing city bus
      ctx.fillStyle = '#f2f6fa';
      ctx.fillRect(-5.8 * s, -4.4 * s, 11.6 * s, 4.4 * s);
      ctx.fillStyle = '#2d76b8';
      ctx.fillRect(-5.8 * s, -1.8 * s, 11.6 * s, 1.8 * s);
      ctx.fillStyle = nightFactor > 0.25 ? '#ffe79e' : '#6aa2c4';
      ctx.fillRect(-4.6 * s, -3.7 * s, 9.2 * s, 1.5 * s);
    } else {
      // Compact modern sedan / EV
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-3.6 * s, -2.6 * s, 7.2 * s, 2.4 * s);
      ctx.fillStyle = '#dce8f2';
      ctx.fillRect(-2.1 * s, -4.1 * s, 4.2 * s, 1.7 * s);
    }
    // Night headlights & red taillights!
    if (nightFactor > 0.22) {
      const span = isBus ? 5.8 : 3.6;
      ctx.fillStyle = '#fff5bd';
      ctx.beginPath();
      ctx.arc(span * s, -1.2 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff4b3e';
      ctx.beginPath();
      ctx.arc(-span * s, -1.2 * s, 1.0 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}
