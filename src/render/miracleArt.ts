// Silhouettes in local coordinates. The scene supplies the scale, path and light.
import { type Brush, CYCLE, fill, line, oval, stroke } from './actorPaint';
import { getGlowSprite, type LightColor } from './lightingLayer';

export function glow(c: Brush, x: number, y: number, r: number, tone: LightColor, alpha: number) {
  const saved = c.globalAlpha;
  c.globalAlpha *= alpha;
  c.drawImage(getGlowSprite(tone), x - r, y - r, r * 2, r * 2);
  c.globalAlpha = saved;
}

export function gleam(c: Brush, x: number, y: number, r: number, color = '#fff6bf') {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - r * 1.36);
  c.quadraticCurveTo(x + .1 * r, y - .12 * r, x + r, y);
  c.quadraticCurveTo(x + .1 * r, y + .12 * r, x, y + r * 1.36);
  c.quadraticCurveTo(x - .1 * r, y + .12 * r, x - r, y);
  c.quadraticCurveTo(x - .1 * r, y - .12 * r, x, y - r * 1.36);
  c.fill();
}

export function lantern(c: Brush, accent: string, t: number) {
  glow(c, 0, 1, 24, 'fire', .8);
  const silk = c.createLinearGradient(0, -9, 0, 9);
  silk.addColorStop(0, accent);
  silk.addColorStop(.38, '#ffb14c');
  silk.addColorStop(.8, '#fff6aa');
  silk.addColorStop(1, '#de693d');
  fill(c, silk, 'M-7 -6 Q0 -11 7 -6 Q8 -1 4 8 L-4 8 Q-8 -1 -7 -6Z');
  stroke(c, '#ffe7a9', .9, 'M-7 -6Q0 -11 7 -6M-3 -7L-2 7M3 -7L2 7');
  line(c, '#9d4835', 1.6, -4, 8, 4, 8);
  line(c, accent, 1.8, -5.8, -5, 5.8, -5);
  line(c, '#ffc764', 1.2, 0, 9, Math.sin(t * 3) * 1.5, 13);
  oval(c, '#fffde1', 0, 3, 1.7, 3);
}

export function wheat(c: Brush) {
  stroke(c, '#ffdf8c', 1.25, 'M0 9 Q-1 3 0 -10');
  for (let i = 0; i < 4; i++) {
    for (const dir of [-1, 1]) {
      const y = 2 - i * 3;
      oval(c, dir === 1 ? '#fff1a3' : '#ffbd4f', dir * 2, y, 1.25, 2.8, dir * .8);
      line(c, '#ffe18c', .55, dir * 3.3, y - 1, dir * 5, y - 5.5);
    }
  }
  oval(c, '#fff8cd', 0, -10, 1.3, 3);
}

// Red-crowned crane with staggered wing beats, long trailing legs and dark tips.
export function crane(c: Brush, t: number) {
  const flap = Math.sin(t * 4);
  line(c, '#3d4547', 1.4, -11, 0, -32, 1, -42, 4);
  line(c, '#625548', 1.2, -12, 0, -33, -1, -40, .5);
  for (const near of [false, true]) {
    if (near) {
      fill(c, '#fff5d4', 'M-26 1Q-15 -5 -4 -5Q6 -4 13 -4L8 2Q0 7 -14 2Z');
      fill(c, '#30384a', 'M-23 0L-28 4L-15 2L-9 -2Z');
      stroke(c, '#2b3742', 3.7, 'M9 0Q16 -2 18 -6 T31 -8');
      stroke(c, '#fff9ea', 1.9, 'M6 -3Q14 -4 18 -8 T31 -10');
      oval(c, '#fcf5d0', 31, -9, 4.6, 2.8);
      oval(c, '#d34e33', 31, -11, 2.65, 1.12);
      oval(c, '#283641', 33, -9, .73);
      fill(c, '#f7ac49', 'M35 -10L49 -8L35 -8Z');
    }
    c.save();
    c.translate(near ? 0 : 4, 0);
    c.rotate(near ? -.27 : .27);
    c.scale(near ? 1 : .87, (near ? .68 : -.64) + .83 * flap);
    fill(c, near ? '#fffee9' : '#ebcd99', 'M8 0 Q8 -14 -5 -26 Q-17 -33 -31 -32 Q-22 -21 -23 -16 L-14 -3 L-5 1Z');
    fill(c, '#303643', 'M-30 -32L-39 -32L-27 -26L-37 -28L-25 -21L-34 -22L-22 -16L-30 -17L-18 -11L-13 -18L-15 -26Z');
    stroke(c, '#ffd489', 1, 'M-24 -27L-11 -20M-21 -22L-9 -16M-19 -17L-7 -12');
    c.restore();
  }
}

// Paired hind and fore legs reach, fold and trail at different points in a bound.
export function stag(c: Brush, stride: number) {
  const ivory = '#fffbe4', aqua = '#adf6dc';
  glow(c, 0, -17, 92, 'cool', .45);
  function legs(phase: number, ink: string) {
    const reach = Math.cos(phase), fold = Math.max(0, Math.sin(phase));
    const hock = -27 - 10 * reach;
    line(c, ink, 6, -20, -2, -12 - 7 * reach, 10, hock, 21 - 6 * fold);
    line(c, ink, 3.3, hock, 21 - 6 * fold, hock - 6 - 9 * reach, 34 - 8 * fold - 8 * reach);
    const knee = 23 + 9 * reach;
    line(c, ink, 5, 17, -4, knee, 13 - 8 * reach);
    line(c, ink, 3, knee, 13 - 8 * reach, knee + 12 * reach - 13 * fold, 29 - 11 * reach - 4 * fold,
      knee + 16 * reach - 15 * fold, 32 - 13 * reach - 4 * fold);
  }
  legs(stride + .94, '#7acebf');
  fill(c, ivory, 'M-23 -6Q-41 -6 -43 -20Q-31 -19 -23 -11Z');
  const coat = c.createLinearGradient(0, -15, 0, 8);
  coat.addColorStop(0, ivory);
  coat.addColorStop(.6, '#e8fff0');
  coat.addColorStop(1, aqua);
  fill(c, coat, 'M-32 -3Q-33 -18 -15 -15Q13 -10 18 -18L29 -36L39 -30Q32 -27 28 -9Q25 9 13 9Q-5 3 -17 8Q-33 11 -32 -3Z');
  legs(stride, '#ecffea');
  fill(c, ivory, 'M26 -34Q33 -43 43 -36L53 -27Q49 -21 43 -25L35 -26L31 -21Z');
  fill(c, aqua, 'M33 -33Q21 -35 18 -46Q29 -46 33 -33M38 -36Q42 -48 49 -48Q47 -37 38 -36Z');
  oval(c, '#2a655e', 41, -32, 1.6, 1.35);
  oval(c, '#416369', 52, -27, 1.65);
  stroke(c, '#daaa50', 2.2, 'M20 -21Q25 -11 31 -14');
  gleam(c, 29, -10, 4);
  for (let i = 0; i < 7; i++) oval(c, '#64bfac', i * 5.5 - 23, i % 2 * 4 - 9, 1.3);
  for (const dir of [1, -1]) {
    c.save();
    c.translate(35 + dir * 3, -37);
    c.scale(dir === 1 ? -.62 : 1, dir === 1 ? .92 : 1);
    stroke(c, '#ffda81', 2.8, 'M0 0 Q-8 -10 -19 -13 Q-31 -16 -39 -31 M-20 -13 Q-27 -24 -23 -34 M-10 -8 Q-15 -16 -11 -23');
    stroke(c, ivory, 1.15, 'M-18 -13Q-38 -13 -47 -21 M-24 -25L-31 -34 M-12 -13Q-5 -18 -5 -25');
    for (const [x,y] of [[-39,-31],[-23,-34],[-11,-23],[-47,-21]]) gleam(c, x, y, 2 + Math.sin(stride + x));
    c.restore();
  }
}

// A humpback in profile. Tail stock, flukes and pectoral fins move separately.
export function starWhale(c: Brush, t: number) {
  const beat = Math.sin(t * 2.35);
  glow(c, -12, -6, 187, 'cool', .36);
  c.save();
  c.translate(17, 4);
  c.rotate(-.6 + beat * .16);
  fill(c, '#a6f8fd', 'M0 0 Q-12 19 -45 32 Q-19 33 10 4Z');
  c.restore();
  const back = c.createLinearGradient(0, -35, 0, 30);
  back.addColorStop(0, '#c5fffb');
  back.addColorStop(.16, '#59c4e4');
  back.addColorStop(.54, '#386dbe');
  back.addColorStop(.8, '#454887');
  back.addColorStop(1, '#c5caff');
  const tail = -21 - 16 * beat;
  c.save();
  c.translate(-106, tail);
  c.rotate(.36 * Math.sin(t * 2.35 - .8));
  fill(c, '#7ecde0', 'M2 2Q-4 -25 -31 -33Q-24 -29 -23 -20Q-19 -9 -6 -4Q-28 -8 -43 12Q-31 4 -22 7Q-7 9 2 2Z');
  stroke(c, '#dbffff', 1.5, 'M0 -2Q-5 -26 -31 -33M-5 -3Q-26 -9 -43 12');
  c.restore();
  c.beginPath();
  c.moveTo(-107, tail - 2.5);
  c.bezierCurveTo(-80, -7 + tail * .4, -57, -7, -48, -20);
  c.lineTo(-55, -24);
  c.quadraticCurveTo(-48, -25, -39, -20);
  c.bezierCurveTo(-11, -36, 39, -37, 63, -27);
  c.quadraticCurveTo(88, -21, 91, -5);
  c.quadraticCurveTo(92, 17, 64, 24);
  c.quadraticCurveTo(26, 38, -19, 17);
  c.bezierCurveTo(-53, 4, -82, 12 + tail * .55, -107, tail + 2.5);
  c.closePath();
  c.fillStyle = back;
  c.fill();
  stroke(c, '#e2ffff', 1.5, 'M-39 -20C-11 -36 39 -37 63 -27Q88 -21 91 -5');
  fill(c, '#b6eaf1', 'M-22 14 Q15 20 43 9 Q67 3 91 -5 Q92 17 64 24Q16 37 -22 14Z');
  for (let i = 0; i < 6; i++) {
    c.beginPath();
    c.moveTo(90 - i * 2, -3 + i * 3);
    c.quadraticCurveTo(53, 14 + i * 2.9, 12 + i * 4.3, 19 + i * 1.32);
    c.strokeStyle = '#5e8dbc';
    c.lineWidth = 1;
    c.stroke();
  }
  stroke(c, '#293e6c', 1.6, 'M45 9Q75 4 91 -5');
  oval(c, '#172748', 45, 5, 3);
  oval(c, '#fff8ba', 46, 4.3, 1.4);
  c.save();
  c.translate(21, 11);
  c.rotate(beat * .28);
  fill(c, '#508fc3', 'M0 -3Q-26 -4 -39 23Q-50 39 -62 43Q-30 48 8 3Z');
  stroke(c, '#d5fffb', 2, 'M-62 43Q-30 48 8 3');
  c.restore();
  stroke(c, '#afeaff98', .85, 'M-73 -3 Q-53 -6 -22 6 Q-8 12 9 5 M-42 1 Q-20 11 -3 11 M-28 -18Q14 -38 45 -26');
  const nodes = [[-44,-6],[-30,-11],[-19,-4],[-4,-18],[16,-12],[28,-22],[44,-14],[57,-21],[69,-12]];
  line(c, '#d5fffbac', .75, ...nodes.flat());
  for (const [x,y] of nodes) gleam(c, x, y, 2.5 + Math.sin(x + t * 3), '#ffface');
  for (let i = 0; i < 28; i++) oval(c, '#faffffc4', (i * 37) % 86 - 24, -21 + (i * 13) % 23, i % 3 * .35 + .3);
}

export function flake(c: Brush, x: number, y: number, size: number, angle: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  c.beginPath();
  for (let j = 0; j < 6; j++) {
    c.moveTo(0, 0); c.lineTo(1, 0);
    c.moveTo(.86, -.21); c.lineTo(.64, 0); c.lineTo(.86, .21);
    c.rotate(CYCLE / 6);
  }
  c.strokeStyle = '#f1fcff';
  c.lineWidth = .12;
  c.stroke();
  c.restore();
}
