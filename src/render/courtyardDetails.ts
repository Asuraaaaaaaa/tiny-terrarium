import type { Sheet } from './illustrations';
import { getSprite, paint } from './illustrations';

export type CourtyardDetailKind =
  | 'swing'
  | 'laundry'
  | 'sun_cat'
  | 'fish_rack'
  | 'scarecrow'
  | 'well'
  | 'awning_stall'
  | 'workbench'
  | 'woodpile'
  | 'trellis'
  | 'veggie_patch'
  | 'stone_oven'
  | 'bench'
  | 'signpost'
  | 'stone_lantern'
  | 'brass_valve';

const LIFESTYLE_INDEX: Record<CourtyardDetailKind, number> = {
  swing: 0,
  laundry: 1,
  sun_cat: 2,
  fish_rack: 3,
  scarecrow: 4,
  well: 5,
  awning_stall: 6,
  workbench: 7,
  woodpile: 8,
  trellis: 9,
  veggie_patch: 10,
  stone_oven: 11,
  bench: 12,
  signpost: 13,
  stone_lantern: 14,
  brass_valve: 15,
};

const PROPS_FALLBACK: Partial<Record<CourtyardDetailKind, { sheet: Sheet; idx: number; w: number }>> = {
  laundry: { sheet: 'props', idx: 5, w: 18 },
  woodpile: { sheet: 'props', idx: 11, w: 14 },
  veggie_patch: { sheet: 'props', idx: 2, w: 15 },
};

function ell(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws a charming miniature courtyard life-detail prop anchored at (x, y).
 * Automatically uses `lifestyle.webp` when present, otherwise renders a
 * watercolor-shaded animated miniature prop that matches the storybook palette.
 */
export function drawCourtyardDetail(
  ctx: CanvasRenderingContext2D,
  kind: CourtyardDetailKind,
  x: number,
  y: number,
  time: number,
  snowCovered: boolean,
  nightFactor: number,
): void {
  const sprite = getSprite('lifestyle', LIFESTYLE_INDEX[kind]);
  if (sprite) {
    paint(ctx, sprite, x, y, kind === 'awning_stall' ? 20 : kind === 'swing' || kind === 'laundry' ? 18 : 15);
    return;
  }

  const fb = PROPS_FALLBACK[kind];
  if (fb) {
    const s = getSprite(fb.sheet, fb.idx);
    if (s) {
      paint(ctx, s, x, y, fb.w);
      return;
    }
  }

  ctx.save();
  ctx.translate(x, y);
  // Soft ground contact shadow
  ell(ctx, 0.8, 0.8, 6.2, 2.5, '#1e241d42');

  if (kind === 'swing') {
    // Wooden A-frame garden swing with gentle breeze sway
    const sway = Math.sin(time * 1.9) * 1.4;
    ctx.strokeStyle = '#6c492e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, 0); ctx.lineTo(-4.2, -10.5); ctx.lineTo(-2.5, 0);
    ctx.moveTo(6, 0); ctx.lineTo(4.2, -10.5); ctx.lineTo(2.5, 0);
    ctx.moveTo(-4.6, -10.3); ctx.lineTo(4.6, -10.3);
    ctx.stroke();
    // Ropes & wooden seat
    ctx.strokeStyle = '#c8aa79';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-1.8, -10.2); ctx.lineTo(-1.8 + sway, -3.2);
    ctx.moveTo(1.8, -10.2); ctx.lineTo(1.8 + sway, -3.2);
    ctx.stroke();
    ctx.fillStyle = '#a86b3e';
    ctx.fillRect(-2.6 + sway, -3.5, 5.2, 1.4);
    // Tiny floral accent on top beam
    if (!snowCovered) {
      ell(ctx, -4, -10.5, 1.3, 1.1, '#f49bb4');
      ell(ctx, 3.8, -10.3, 1.2, 1, '#ffe082');
    }
  } else if (kind === 'sun_cat') {
    // Wooden flower box with a curled-up orange tabby cat napping & flicking tail
    ctx.fillStyle = '#7e5233';
    ctx.fillRect(-5, -3.6, 10, 3.8);
    ctx.fillStyle = '#a87449';
    ctx.fillRect(-5.4, -4.3, 10.8, 1.2);
    // Curled orange cat on top
    const breath = Math.sin(time * 2.2) * 0.18;
    ell(ctx, -0.4, -5.2 - breath, 3.1, 1.75 + breath * 0.5, '#df8a3c');
    ell(ctx, 1.9, -6.1 - breath, 1.65, 1.4, '#e79b4e');
    // Tiny pointed cat ears
    ctx.fillStyle = '#ba6725';
    ctx.beginPath();
    ctx.moveTo(1.0, -7.1); ctx.lineTo(1.4, -8.5); ctx.lineTo(2.0, -7.2);
    ctx.moveTo(2.2, -7.1); ctx.lineTo(2.9, -8.4); ctx.lineTo(3.2, -6.9);
    ctx.fill();
    // Gently wagging tail tip
    ctx.strokeStyle = '#c46c27';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-3.1, -5.0);
    ctx.quadraticCurveTo(-5.0, -5.8 + Math.sin(time * 2.6) * 0.9, -4.3, -3.8);
    ctx.stroke();
  } else if (kind === 'fish_rack') {
    // Fisherman's wooden drying rack with draped net & wicker basket
    ctx.strokeStyle = '#6d4c33';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-5.5, 0); ctx.lineTo(-5.5, -10.5);
    ctx.moveTo(5.5, 0); ctx.lineTo(5.5, -10.5);
    ctx.moveTo(-6.2, -9.8); ctx.lineTo(6.2, -9.8);
    ctx.stroke();
    // Draped fishnet swaying gently
    const sway = Math.sin(time * 1.6) * 0.7;
    ctx.fillStyle = 'rgba(218, 224, 212, 0.72)';
    ctx.beginPath();
    ctx.moveTo(-4.8, -9.6);
    ctx.lineTo(4.8, -9.6);
    ctx.quadraticCurveTo(3.8 + sway, -3.2, 0 + sway, -2.5);
    ctx.quadraticCurveTo(-3.8 + sway, -3.2, -4.8, -9.6);
    ctx.fill();
    ctx.strokeStyle = '#7e8e8588';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(-2.5, -9.4); ctx.lineTo(-1.8 + sway, -3.4);
    ctx.moveTo(0.2, -9.4); ctx.lineTo(0.4 + sway, -2.8);
    ctx.moveTo(2.6, -9.4); ctx.lineTo(2.2 + sway, -3.6);
    ctx.stroke();
    // Wicker basket at base
    ell(ctx, 4.6, -1.5, 2.3, 1.5, '#c79b5c');
    ell(ctx, 4.6, -2.2, 1.7, 0.8, '#8faab8');
  } else if (kind === 'scarecrow') {
    // Charming straw farm scarecrow with straw hat & fluttery sleeves
    const nod = Math.sin(time * 1.7) * 0.08;
    ctx.rotate(nod);
    ctx.strokeStyle = '#6a492c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, -12.5);
    ctx.moveTo(-5.2, -8.5); ctx.lineTo(5.2, -8.5);
    ctx.stroke();
    // Patched tunic
    ctx.fillStyle = '#b45c3e';
    ctx.beginPath();
    ctx.moveTo(-2.4, -9.2); ctx.lineTo(2.4, -9.2);
    ctx.lineTo(3.2, -4.0); ctx.lineTo(-3.2, -4.0);
    ctx.closePath();
    ctx.fill();
    // Straw tufts at hands
    ctx.strokeStyle = '#e5c166';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-5.2, -8.5); ctx.lineTo(-6.4, -7.3);
    ctx.moveTo(5.2, -8.5); ctx.lineTo(6.4, -7.3);
    ctx.stroke();
    // Burlap head & wide golden straw hat
    ell(ctx, 0, -11.4, 2.0, 2.1, '#e8cfa0');
    ell(ctx, 0, -12.8, 4.2, 1.2, '#e2b955');
    ell(ctx, 0, -13.9, 2.0, 1.2, '#d4a342');
  } else if (kind === 'well') {
    // Stone village well with timber canopy roof
    ell(ctx, 0, -1.6, 5.2, 2.7, '#7c8184');
    ctx.fillStyle = '#9aa0a3';
    ctx.fillRect(-5.0, -5.0, 10.0, 3.6);
    ell(ctx, 0, -5.0, 5.2, 2.3, '#bcc2c4');
    ell(ctx, 0, -5.0, 3.6, 1.4, '#3e6f82');
    // Roof posts & pitched wooden roof
    ctx.strokeStyle = '#5e3f27';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4.2, -5.0); ctx.lineTo(-4.2, -11.2);
    ctx.moveTo(4.2, -5.0); ctx.lineTo(4.2, -11.2);
    ctx.stroke();
    ctx.fillStyle = '#9c5236';
    ctx.beginPath();
    ctx.moveTo(-6.2, -10.5); ctx.lineTo(0, -14.8); ctx.lineTo(6.2, -10.5);
    ctx.closePath();
    ctx.fill();
    if (snowCovered) {
      ctx.fillStyle = 'rgba(246, 251, 255, 0.92)';
      ctx.beginPath();
      ctx.moveTo(-4.8, -11.4); ctx.lineTo(0, -15.0); ctx.lineTo(4.8, -11.4);
      ctx.quadraticCurveTo(0, -12.4, -4.8, -11.4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'awning_stall') {
    // Market striped canvas awning stall with fruit/bread baskets
    ctx.fillStyle = '#734b2e';
    ctx.fillRect(-7.2, -4.6, 14.4, 4.6);
    ctx.fillStyle = '#9e6f46';
    ctx.fillRect(-7.6, -5.3, 15.2, 1.3);
    // Goods on counter
    ell(ctx, -4.0, -5.8, 2.1, 1.3, '#d95744');
    ell(ctx, 0.2, -5.8, 2.2, 1.3, '#f0be5b');
    ell(ctx, 4.2, -5.8, 2.0, 1.3, '#7cb85c');
    // Poles & terracotta-cream striped canopy
    ctx.strokeStyle = '#5c3c24';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-6.8, -4.8); ctx.lineTo(-6.8, -11.6);
    ctx.moveTo(6.8, -4.8); ctx.lineTo(6.8, -11.6);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#c9513c' : '#fbf1dc';
      ctx.fillRect(-7.8 + i * 2.6, -13.2, 2.6, 3.2);
    }
  } else if (kind === 'workbench') {
    // Carpenter's workbench with planks & saw
    ctx.strokeStyle = '#603f26';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-5.5, 0); ctx.lineTo(-5.5, -5.2);
    ctx.moveTo(5.5, 0); ctx.lineTo(5.5, -5.2);
    ctx.stroke();
    ctx.fillStyle = '#c28c55';
    ctx.fillRect(-6.8, -6.2, 13.6, 2.0);
    ctx.fillStyle = '#e5bd85';
    ctx.fillRect(-5.2, -7.2, 7.6, 1.2);
    // Tiny steel hand saw
    ctx.fillStyle = '#b9c6d0';
    ctx.fillRect(2.6, -7.8, 3.0, 1.2);
  } else if (kind === 'trellis') {
    // Blooming garden vine trellis (deep evergreen foliage with delicate frost dusting in winter)
    ctx.strokeStyle = '#735338';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-4.8, 0); ctx.lineTo(-4.8, -10.5);
    ctx.moveTo(4.8, 0); ctx.lineTo(4.8, -10.5);
    ctx.moveTo(-4.8, -10.5); ctx.quadraticCurveTo(0, -13.8, 4.8, -10.5);
    ctx.stroke();
    const leafDark = snowCovered ? '#3d5e48' : '#4a8040';
    const leafMid = snowCovered ? '#50755b' : '#58934b';
    ell(ctx, -4.4, -7.5, 2.2, 2.8, leafDark);
    ell(ctx, 4.4, -7.2, 2.1, 2.6, leafDark);
    ell(ctx, 0, -11.4, 3.4, 2.0, leafMid);
    if (snowCovered) {
      // Delicate snow crest along the arch top instead of white foliage blobs
      ctx.strokeStyle = 'rgba(246, 251, 255, 0.88)';
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-3.2, -11.9);
      ctx.quadraticCurveTo(0, -13.8, 3.2, -11.9);
      ctx.stroke();
      ell(ctx, -4.4, -9.6, 1.3, 0.65, 'rgba(242, 249, 255, 0.84)');
      ell(ctx, 4.4, -9.2, 1.2, 0.6, 'rgba(242, 249, 255, 0.84)');
    } else {
      ell(ctx, -3.5, -8.5, 1.1, 1.1, '#ff9cb8');
      ell(ctx, 1.2, -11.6, 1.2, 1.1, '#ffd978');
      ell(ctx, 3.8, -6.8, 1.1, 1.1, '#d8a6ff');
    }
  } else if (kind === 'stone_oven') {
    // Rustic brick outdoor baking oven with warm ember glow
    ctx.fillStyle = '#7d6e64';
    ctx.fillRect(-4.8, -4.2, 9.6, 4.2);
    ctx.fillStyle = '#b86848';
    ctx.beginPath();
    ctx.arc(0, -4.2, 4.6, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    if (snowCovered) {
      ctx.fillStyle = 'rgba(246, 251, 255, 0.88)';
      ctx.beginPath();
      ctx.arc(0, -4.5, 4.2, Math.PI * 1.14, Math.PI * 1.86);
      ctx.quadraticCurveTo(0, -6.8, -3.8, -6.2);
      ctx.closePath();
      ctx.fill();
    }
    // Glowing oven mouth
    const ember = 0.72 + Math.sin(time * 6) * 0.2;
    ctx.fillStyle = `rgba(255, 148, 56, ${ember.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -4.0, 2.1, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    // Little brick chimney
    ctx.fillStyle = '#8b5740';
    ctx.fillRect(-1.2, -10.8, 2.4, 2.8);
  } else if (kind === 'bench') {
    // Cozy wooden park bench + tiny warm post lantern at night
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(-5.2, -2.5, 1.1, 2.5);
    ctx.fillRect(4.1, -2.5, 1.1, 2.5);
    ctx.fillStyle = '#a87143';
    ctx.fillRect(-6.0, -3.6, 12.0, 1.5);
    ctx.fillStyle = '#8f5d35';
    ctx.fillRect(-5.8, -6.2, 11.6, 1.8);
    if (nightFactor > 0.25) {
      ell(ctx, 6.8, -5.5, 1.6, 1.6, '#ffe28c');
    }
  } else if (kind === 'signpost') {
    // Wooden village directional signpost with wildflowers
    ctx.strokeStyle = '#66462b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, -11.5);
    ctx.stroke();
    ctx.fillStyle = '#cfa067';
    ctx.beginPath();
    ctx.moveTo(-1, -10.6); ctx.lineTo(5.0, -10.6); ctx.lineTo(6.4, -9.4); ctx.lineTo(5.0, -8.2); ctx.lineTo(-1, -8.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b98850';
    ctx.beginPath();
    ctx.moveTo(1, -7.6); ctx.lineTo(-4.6, -7.6); ctx.lineTo(-5.8, -6.5); ctx.lineTo(-4.6, -5.4); ctx.lineTo(1, -5.4);
    ctx.closePath();
    ctx.fill();
    if (!snowCovered) {
      ell(ctx, -1.8, -0.8, 1.2, 0.9, '#ffe27a');
      ell(ctx, 2.0, -0.6, 1.1, 0.9, '#ff9fb8');
    }
  } else if (kind === 'stone_lantern') {
    // Jiangnan / Astral carved stone garden lantern with warm or moonlight glow
    ctx.fillStyle = '#7e8790';
    ctx.fillRect(-2.4, -2.0, 4.8, 2.0);
    ctx.fillRect(-1.3, -7.2, 2.6, 5.4);
    ctx.fillStyle = '#9aa4ad';
    ctx.fillRect(-3.0, -7.8, 6.0, 1.1);
    ctx.fillStyle = nightFactor > 0.2 ? '#ffe599' : '#c8d2da';
    ctx.fillRect(-1.9, -10.5, 3.8, 2.7);
    ctx.fillStyle = '#65707a';
    ctx.beginPath();
    ctx.moveTo(-4.4, -10.4);
    ctx.lineTo(0, -13.4);
    ctx.lineTo(4.4, -10.4);
    ctx.closePath();
    ctx.fill();
    if (snowCovered) {
      ctx.fillStyle = 'rgba(246, 251, 255, 0.90)';
      ctx.beginPath();
      ctx.moveTo(-3.4, -11.2);
      ctx.lineTo(0, -13.6);
      ctx.lineTo(3.4, -11.2);
      ctx.quadraticCurveTo(0, -11.9, -3.4, -11.2);
      ctx.closePath();
      ctx.fill();
    }
    if (nightFactor > 0.2) {
      ell(ctx, 0, -9.2, 4.2, 3.6, 'rgba(255, 214, 118, 0.34)');
    }
  } else if (kind === 'brass_valve') {
    // Copper-steam foundry miniature brass boiler pipe & pressure wheel
    ctx.fillStyle = '#5a4337';
    ctx.fillRect(-3.2, -7.6, 2.4, 7.6);
    ctx.fillStyle = '#b97b42';
    ctx.fillRect(-3.7, -8.2, 3.4, 1.4);
    ctx.fillRect(-1.0, -5.2, 4.4, 1.6);
    ctx.strokeStyle = '#e5b262';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(3.6, -4.4, 2.1, 0, Math.PI * 2);
    ctx.stroke();
    // Little warm steam puff
    const p = (time * 0.8) % 1;
    ell(ctx, -2.0 + p * 2.4, -9.5 - p * 4.5, 1.4 + p * 1.4, 0.9 + p * 0.9, `rgba(246, 248, 252, ${(0.5 * (1 - p)).toFixed(2)})`);
  }

  ctx.restore();
}
