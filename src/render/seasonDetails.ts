import { cropStage, scarStage } from '../world/seasons';
import type { Building, WorldState } from '../world/types';
import { line, oval, type Brush } from './actorPaint';

export function plot(c: Brush, w: WorldState, b: Building, width: number, bottom: number) {
  const phase = cropStage(w, b);
  if (phase === 'fallow') return;
  c.save();
  c.translate(0, bottom - width * 0.27);
  c.scale(width / 51, width / 51);
  c.beginPath();
  c.moveTo(-20, 0);
  c.lineTo(0, -9);
  c.lineTo(20, 0);
  c.lineTo(0, 9);
  c.closePath();
  c.fillStyle = phase === 'cut' ? '#a67442' : '#865436';
  c.fill();
  for (let row = -2; row <= 2; row++) {
    line(c, '#c89562', 1.6, row * 4 - 9, row * 1.8 + 4, row * 4 + 9, row * 1.8 - 4);
    for (let i = -2; i <= 2; i++) {
      const x = (i + row) * 4,
        y = (row - i) * 1.8;
      if (phase === 'seed') oval(c, '#ffe19e', x, y, 0.8, 0.55);
      else if (phase === 'cut') {
        line(c, '#efc477', 0.88, x, y, x - 0.6, y - 1.7);
        if (row === 0 && i % 2 === 0) {
          oval(c, '#f4b639', x, y - 2.8, 3.2, 1.85, -0.5);
          line(c, '#976040', 0.8, x - 0.9, y - 4, x + 0.9, y - 1.2);
        }
      } else {
        const ripe = phase === 'ripe',
          h = ripe ? 5.2 : 2;
        line(c, ripe ? '#f7c14b' : '#86ac49', 1.2, x, y, x + 0.4, y - h);
        oval(c, ripe ? '#ffe57d' : '#bede66', x - 0.45, y - h, ripe ? 1.2 : 0.8, 1.75, -0.6);
        oval(c, ripe ? '#e69a24' : '#5d9a42', x + 1, y - h + 0.7, 0.85, 1.5, 0.8);
      }
    }
  }
  c.restore();
}

export function damage(c: Brush, w: WorldState, b: Building, width: number, bottom: number) {
  const stage = scarStage(w, b);
  if (!stage) return;
  c.save();
  c.translate(0, bottom - 2);
  c.globalAlpha *= stage === 'repairs' ? 1 : 1 - (w.dayCount - b.scar!.day) * 0.27;
  for (let i = -3; i <= 3; i++) {
    const x = i * width * 0.105;
    oval(c, stage === 'ash' ? '#372d2ba8' : '#51403980', x, Math.cos(i * 3), 4, 1.9);
    oval(c, stage === 'ash' ? '#28201e' : '#bba493', x + 1, Math.cos(i * 3) - 1.6, 2.5, 1.5, i);
  }
  if (stage === 'repairs') {
    for (const x of [-9, 9]) line(c, '#64391d', 2, x, 0, x, -18);
    for (const y of [-5, -15]) line(c, '#e3ae62', 2, -11, y, 11, y);
    line(c, '#bd7945', 1.6, -9, -5, 9, -15);
  } else if (stage === 'ash') {
    for (const x of [-8, 2, 10]) line(c, '#39241e97', 2.3, x, 0, x - 2, -6, x, -10);
  } else line(c, '#49352c', 1.1, 6, 0, 1, -6, 4, -9, 0, -13);
  c.restore();
}

export function cargo(c: Brush, x: number, y: number, s: number, timer: number) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  const t = 18 - timer;
  for (let i = 0; i < 3; i++) {
    const progress = Math.max(0, Math.min(1, ((t % 9) - i * 2) / 2.4));
    const u = t < 9 ? progress : 1 - progress;
    const dx = -9 + u * 26 + i * 4,
      dy = -6 + u * 8 - 11 * Math.sin(Math.PI * u) - i * 2;
    c.fillStyle = '#78432a';
    c.fillRect(dx - 3.4, dy - 5, 7, 5.7);
    c.fillStyle = '#e1aa60';
    c.fillRect(dx - 3, dy - 5, 6, 3.8);
    line(c, '#ffe0a1', 1, dx - 2.5, dy - 4.6, dx + 2.5, dy - 1.3);
  }
  c.restore();
}
