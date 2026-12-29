import { resolveNeighborhood } from '../world/mapGen';
import { NEIGHBORHOOD_META, type Building, type WorldState } from '../world/types';
import { fill, line, oval, stroke, type Brush } from './actorPaint';

// Painted into the same depth layer as the host, so a new landmark never
// occupies another tile or blocks an existing path.
export function drawCivicDetails(c: Brush, w: WorldState, b: Building, x: number, y: number, scale: number) {
  const s = w.society;
  const worn = (b.wear ?? 0) >= 60;
  const active = s.project?.site === b.id;
  const work = s.finished.find(f => f.site === b.id)?.id;
  const market = b.kind === 'house' && s.quarter && resolveNeighborhood(w, b.gx, b.gy) === s.quarter;
  if (!active && !worn && !work && !market) return;
  c.save();
  c.translate(x - 14 * scale, y + 5 * scale);
  c.scale(scale, scale);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  oval(c, '#271e244d', 0, 1, 10, 3);
  if (work === 'beacon') {
    fill(c, '#d9b78a', 'M-6 0L-3 -18H3L6 0Q0 4 -6 0Z');
    fill(c, '#f7e1ab', 'M-6 0L-3 -18H0V1Z');
    fill(c, '#a7553d', 'M-5 -5L-4 -10 4 -7 5 -2Z');
    fill(c, '#774a32', 'M-5 -17H5V-15H-5Z');
    fill(c, '#ffe58a', 'M-3 -23H3V-17H-3Z');
    fill(c, '#416379', 'M-5 -22L0 -27 5 -22Z');
    const glow = c.createRadialGradient(0,-20,0,0,-20,11);
    glow.addColorStop(0, '#fffabae6');
    glow.addColorStop(1, '#ffe56700');
    oval(c, glow, 0,-20,11);
  } else if (work === 'canals') {
    stroke(c, '#816044', 6, 'M-9 -5Q-7 1 0 0T11 2');
    stroke(c, '#e5c696', 4.8, 'M-9 -5Q-7 1 0 0T11 2');
    stroke(c, '#66bfcc', 3, 'M-9 -5Q-7 1 0 0T11 2');
    line(c, '#c9fcfa', .8, -5,-1, -2,0, 1,0);
    line(c, '#855237', 1.7, -7,0, -7,-9, -1,-7, -1,2);
  } else if (work === 'guild') {
    oval(c, '#64432e', 0,-6,7);
    oval(c, '#d7a860', 0,-6,6);
    oval(c, '#593f38', 0,-6,4.5);
    for (let i=0; i<8; i++) line(c, '#eac488', 1.35, 0,-6, 7.8*Math.sin(i*Math.PI/4), -6+7.8*Math.cos(i*Math.PI/4));
    oval(c, '#ffd68a', 0,-6,2);
  } else if (market && s.quarter && !worn) {
    line(c,'#75472e',1.25,-6,0,-6,-15,6,-12);
    line(c,'#e8c899',.6,-7,-15,6,-12);
    for (const dx of [-3, 4]) {
      const dy = -10 + dx * .22;
      line(c, '#724437', .85, dx,dy-4,dx,dy+5);
      oval(c,NEIGHBORHOOD_META[s.quarter].color,dx,dy,2.7,3.6);
      oval(c,'#ffe4a2',dx-.5,dy,1.2,2.6);
    }
  }
  if (worn || active) {
    if (work) c.translate(9,3);
    for (const dx of [-6,5]) line(c, '#70452e', 1.7, dx,1,dx,-11);
    line(c, '#c7894f', 1.7, -6,0,5,-9,-6,-8,5,1);
    line(c, '#f1c082', 2.1, -8,-11,7,-9);
    fill(c, active ? '#4fa8a3' : '#bf5b3e', 'M-3 -11L3 -10V-5L0 -3 -3 -6Z');
    line(c, '#fff2cb', 1.1, 0,-9,0,-7);
  }
  c.restore();
}
