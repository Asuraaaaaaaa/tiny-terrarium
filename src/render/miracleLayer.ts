import { tileAt } from '../world/mapGen';
import type { MiracleScene, WorldState } from '../world/types';
import { CYCLE, type Brush, line, oval } from './actorPaint';
import { type CameraState, gridToScreen } from './isoCamera';
import { getGlowSprite } from './lightingLayer';
import { crane, flake, gleam, glow, lantern, stag, starWhale, wheat } from './miracleArt';

const { sin, cos, PI } = Math;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const fade = (u: number) => clamp(u * 6) * clamp((1 - u) * 5);
// Stable scatter: frame rate and rendering never consume simulation randomness.
function noise(n: number) {
  const x = sin(n * 127.1 + 1.8) * 43758.5453;
  return x - Math.floor(x);
}

interface Point { x: number; y: number }
interface Scene {
  c: Brush; w: WorldState; m: MiracleScene; width: number; height: number; scale: number;
  origin: Point; town: Point[]; sites: Point[]; sparse: boolean; night: number;
}

function wash(s: Scene, top: string, middle: string, amount: number) {
  const { c, width, height } = s;
  const g = c.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, top);
  g.addColorStop(.47, middle);
  g.addColorStop(1, 'rgba(12,22,45,0)');
  c.save();
  c.globalAlpha *= amount;
  c.fillStyle = g;
  c.fillRect(0, 0, width, height);
  c.restore();
}

function ripple(c: Brush, x: number, y: number, r: number, ink: string, alpha: number) {
  c.save();
  c.globalAlpha *= alpha;
  c.beginPath();
  c.ellipse(x, y, r, r * .43, 0, 0, CYCLE);
  c.strokeStyle = ink;
  c.lineWidth = 1.5;
  c.stroke();
  c.restore();
}

const petals: Record<string, string[]> = {
  tribe_qinglan: ['#ffb455', '#afffd1', '#ff9066'],
  tribe_yingxue: ['#ff85aa', '#fff1cd', '#ffb3dc'],
  tribe_chitong: ['#ff9459', '#ffe790', '#ff6451'],
  tribe_lindong: ['#80fff0', '#a1caff', '#e5c4ff'],
  tribe_xingqiong: ['#cba8ff', '#82edff', '#ffd498'],
};

function flower(s: Scene, x: number, y: number, age: number, radius: number, ink: string, index: number) {
  if (age < 0 || age > 2.6) return;
  const { c, sparse, w } = s;
  const phase = age / 2.6, count = sparse ? 30 : 66;
  const lobes = w.tribeId === 'tribe_lindong' ? 6 : w.tribeId === 'tribe_chitong' ? 9 : 5;
  const gravity = radius * .52;
  glow(c, x, y, radius * 1.24, index === 1 ? 'cool' : 'fire', .46 * (1 - phase));
  c.save();
  c.globalAlpha *= clamp((1 - phase) * 1.6);
  c.translate(x, y);
  for (let i = 0; i < count; i++) {
    const a = CYCLE * i / count + index;
    const lobe = .5 + .5 * cos(a * lobes);
    const len = radius * (i % 3 === 0 ? .38 + .13 * lobe : .65 + .32 * lobe) * (.86 + .2 * noise(i));
    const reach = len * (1 - Math.exp(-age * 3.35));
    const tail = len * (1 - Math.exp(-Math.max(0, age - .32) * 3.35));
    const dx = cos(a), dy = sin(a);
    const px = dx * reach, py = dy * reach + gravity * phase ** 2;
    const color = i % 3 === 0 ? '#fff4ac' : ink;
    c.beginPath();
    c.moveTo(dx * tail, dy * tail + gravity * Math.max(0, phase - .13) ** 2);
    c.quadraticCurveTo(px, py - gravity * phase * .13, px, py);
    c.strokeStyle = color;
    c.lineWidth = 1.1 + noise(i + 93);
    c.stroke();
    const r = 1.8 + .7 * sin(age * 12 + i);
    if (i % 4 === 0) gleam(c, px, py, r * 2.7, color);
    else oval(c, i % 3 === 0 ? '#fffbdc' : color, px, py, r);
    if (!sparse && i % 2 === 0) glow(c, px, py, 10, 'warm', .67);
  }
  c.restore();
}

function fireworks(s: Scene) {
  const { c, width, height, town, w, scale: k, sparse, m: { age: t } } = s;
  const colors = petals[w.tribeId] ?? petals.tribe_qinglan;
  wash(s, '#191c48', '#472d59', .65 - s.night * .31);
  const count = sparse ? 9 : 20;
  for (let i = 0; i < count; i++) {
    const life = (t - noise(i) * 3) / (4.1 + noise(i + 45) * 2);
    if (life <= 0 || life >= 1) continue;
    const p = town[i % town.length];
    c.save();
    c.globalAlpha *= fade(life);
    c.translate(p.x + (sin(i * 94) * 90 + sin(t * 1.5 + i) * 17) * k * life, p.y - height * life * .45);
    const size = k * (.67 + .77 * noise(i + 2));
    c.scale(size, size); c.rotate(sin(t + i) * .12);
    lantern(c, colors[i % 3], t);
    c.restore();
  }
  for (let i = 0; i < 5; i++) {
    const age = t - [1.4, 2.32, 3.32, 4.55, 4.85][i];
    const p = town[(i * 3) % town.length];
    const x = width * [.32, .68, .51, .21, .78][i];
    const y = height * [.26, .29, .205, .31, .235][i];
    if (age >= -1 && age < 0) {
      const u = 1 - age ** 2;
      const tx = mix(p.x, x, u), ty = mix(p.y, y, u);
      line(c, '#ffe4a4be', 2, tx, ty, mix(p.x, tx, .89), mix(p.y, ty, .89));
      glow(c, tx, ty, 22, 'fire', .92);
      gleam(c, tx, ty, 5);
    }
    flower(s, x, y, age, k * (i === 2 ? 134 : 107), colors[i % 3], i);
  }
}

// A ribbon uses the same trajectory as its subject. Sample earlier positions
// instead of retaining a trail of world particles at every frame.
function ribbon(s: Scene, path: (u: number) => Point, progress: number, color: string, span: number) {
  const { c, scale: k, sparse } = s;
  const count = sparse ? 24 : 54;
  for (let j = 0; j < 3; j++) {
    c.beginPath();
    for (let i = 0; i <= count; i++) {
      const f = i / count;
      const p = path(progress - f * span);
      const dy = (j - 1) * 22 * k * sin(f * PI) * cos(f * CYCLE + progress * 11);
      c.lineTo(p.x, p.y + dy);
    }
    const end = path(progress), start = path(progress - span);
    const g = c.createLinearGradient(start.x, start.y, end.x, end.y);
    g.addColorStop(0, color + '00');
    g.addColorStop(1, color + (j === 1 ? '6f' : 'e5'));
    c.strokeStyle = g;
    c.lineWidth = k * (j === 1 ? 8 : 1.4);
    c.stroke();
  }
  for (let i = 0; i < count; i++) {
    const f = noise(i), p = path(progress - f * span);
    const y = p.y + (noise(i + 743) - .5) * k * (30 + f * 88);
    const r = k * (.6 + 1.8 * noise(i + 8)) * (1 - .68 * f);
    if (i % 6 === 0) gleam(c, p.x, y, r * 2.65);
    else oval(c, color, p.x, y, r);
  }
}

function sanctuary(s: Scene) {
  const { c, width, height, origin, scale: k, m: { age: t } } = s;
  wash(s, '#143756', '#328174', .24);
  const u = t / 8;
  const path = (v: number) => ({
    x: mix(-width * .08, width * 1.08, v),
    y: height * (.42 + .06 * sin(v * CYCLE)) - k * (45 - 43 * cos(v * CYCLE * 4)),
  });
  for (let i = 0; i < s.town.length; i++) {
    const p = s.town[i];
    const phase = (u - p.x / width * .75 + .03) * 3;
    if (phase < 0 || phase > 1) continue;
    glow(c, p.x, p.y, k * 49, 'cool', .36 * fade(phase));
    ripple(c, p.x, p.y, k * (6 + phase * 35), '#b7ffe3', fade(phase));
    for (let j = 0; j < 5; j++) {
      const angle = CYCLE * j / 5 + phase;
      const x = p.x + cos(angle) * 22 * k;
      const y = p.y + k * (sin(angle) * 9 - phase * (48 + 21 * (j % 3)));
      oval(c, j % 2 ? '#bcffd8' : '#fff4b1', x, y, 2 * k * fade(phase), 5 * k * fade(phase), angle);
    }
  }
  const deer = path(u);
  ribbon(s, path, u, '#baffc5', .31);
  glow(c, origin.x, origin.y - 12, 78 * k, 'cool', .32);
  const stride = u * CYCLE * 4;
  c.save();
  c.translate(deer.x, deer.y);
  c.rotate(-.15 * sin(stride));
  c.scale(k * 1.56, k * 1.56);
  stag(c, stride - PI);
  c.restore();
  // The carer's light follows the residents, including patients walking home.
  const pulse = fade(u);
  for (const [i, p] of s.town.entries()) {
    gleam(c, p.x, p.y - k * (35 + 7 * sin(t * 2 + i)), pulse * k * 4, '#d7fff5');
  }
}

function harvest(s: Scene) {
  const { c, origin, scale: k, width, height, sparse, m: { age: t } } = s;
  wash(s, '#ffd495', '#ffbc53', .18);
  for (let j = 0; j < 3; j++) {
    const fromLeft = j !== 1;
    const path = (p: number) => ({
      x: mix(width * (fromLeft ? -.08 : 1.08), origin.x, p) + 57 * k * sin(p * CYCLE + j) * sin(p * PI),
      y: mix(height * (.52 + .05 * j), origin.y - 24 * k, p) - height * (.27 + j * .04) * sin(PI * p),
    });
    const u = (t - j * .73) / 5.32;
    if (u <= 0 || u >= 1.22) continue;
    if (u < 1) {
      ribbon(s, path, u, '#ffdc72', .44);
      for (let i = 0; i < (sparse ? 4 : 9); i++) {
        const f = i * .05, p = path(u - f);
        c.save();
        c.globalAlpha *= fade(u);
        c.translate(p.x, p.y + (18 + sin(i * 3 + t * 2) * 21) * k);
        c.rotate(.4 + sin(t + i) * .75);
        c.scale(k, k);
        wheat(c);
        c.restore();
      }
      const p = path(u);
      const scale = k * (1.46 - j * .13);
      c.save();
      c.globalAlpha *= fade(u);
      c.translate(p.x, p.y);
      c.scale(fromLeft ? scale : -scale, scale);
      c.rotate(-.2 * cos(u * PI));
      crane(c, t + j * 2);
      c.restore();
    }
    const arrival = (u - .86) / .36;
    if (arrival > 0) ripple(c, origin.x, origin.y, k * (25 + arrival * 78), '#ffeb8a', fade(arrival));
  }
  glow(c, origin.x, origin.y - 25 * k, k * (88 + 16 * sin(t * 4)), 'warm', .68);
  for (let i = 0; i < 13; i++) {
    const f = (t * .48 + noise(i)) % 1;
    gleam(c, origin.x + k * sin(i * 25) * 48, origin.y - f * k * 100, k * fade(f) * 5);
  }
}

function starlight(s: Scene) {
  const { c, width, height, scale: k, origin, sparse, m: { age: t } } = s;
  wash(s, '#142453', '#374581', .72 - .38 * s.night);
  const path = (v: number) => ({
    x: width * (v * 1.38 - .19),
    y: height * (.29 + .072 * cos(v * CYCLE)) + 13 * k * sin(v * 16),
  });
  const u = t / 8;
  for (let i = 0; i < (sparse ? 26 : 69); i++) {
    const x = noise(i) * width, y = noise(i + 87) * height * .43;
    const r = (.62 + .38 * cos(t * 2 + i)) * (i % 4 === 0 ? 4 : 2.4) * k;
    gleam(c, x, y, r, i % 3 ? '#d1fbff' : '#fff8ca');
  }
  for (let i = 0; i < 7; i++) {
    const progress = (t - .34 - i * .72) / 1.18;
    if (progress <= 0 || progress > 1) continue;
    const x = (.28 + noise(i + 72) * .87 - progress * .33) * width;
    const y = height * (.12 + progress * .26 + .1 * sin(i));
    const grad = c.createLinearGradient(x, y, x + 160 * k, y - 80 * k);
    grad.addColorStop(0, '#fff8c6'); grad.addColorStop(1, '#b8ecff00');
    c.save();
    c.globalAlpha *= fade(progress);
    line(c, grad, k * 2.2, x, y, x + 160 * k, y - 80 * k);
    gleam(c, x, y, k * 5.8);
    c.restore();
  }
  const whale = path(u);
  ribbon(s, path, u, '#8eeaff', .38);
  c.save();
  c.translate(whale.x, whale.y);
  c.rotate(.19 * cos(t * 1.4));
  c.scale(k * 1.42, k * 1.42);
  starWhale(c, t);
  c.restore();

  // Release two stars from the whale's wake and arc them down to the town.
  for (let i = 0; i < 2; i++) {
    const start = 3.1 + i * 1.12, f = (t - start) / 1.8;
    if (f <= 0) continue;
    const source = path(start / 8);
    const drop = (v: number) => ({
      x: mix(source.x, origin.x, v) + (i ? 1 : -1) * k * 52 * sin(v * PI),
      y: mix(source.y + 8 * k, origin.y - 18 * k, v * v),
    });
    if (f < 1) {
      const p = drop(f);
      ribbon(s, drop, f, '#ffe6a6', Math.min(f, .3));
      glow(c, p.x, p.y, k * 33, 'warm', .9);
      gleam(c, p.x, p.y, k * 12);
    } else if (f < 1.82) {
      const a = fade((f - 1) / .82);
      glow(c, origin.x, origin.y - 22, 99 * k, 'cool', a);
      ripple(c, origin.x, origin.y, 92 * k * (f - 1), '#befdff', a);
      for (let j = 0; j < 8; j++) {
        const angle = CYCLE * j / 8;
        gleam(c, origin.x + cos(angle) * (f - 1) * 94 * k, origin.y - 18 * k + sin(angle) * (f - 1) * 64 * k, k * a * 6);
      }
    }
  }
}

function weather(s: Scene) {
  const { c, m, night, width, height, town, scale: k, sparse } = s;
  const t = m.age, clear = m.sky === 'clear', snow = m.sky === 'snow';
  const sunlight = night < .45;
  if (clear) {
    const x = width * .63, y = height * .16;
    const glowColor = sunlight ? 'warm' : 'cool';
    glow(c, x, y, height * .49, glowColor, .68);
    const rays = c.createLinearGradient(x, y, x, height * .7);
    rays.addColorStop(0, sunlight ? '#fff8bd82' : '#c9efff6c');
    rays.addColorStop(1, '#f4ffff00');
    c.fillStyle = rays;
    for (let i = 0; i < 7; i++) {
      const a = -.28 + (i - 3) * .19 + .04 * sin(t + i);
      const dx = height * Math.sin(a);
      c.beginPath();
      c.moveTo(x, y - k * 24);
      c.lineTo(x + dx - 10, height * .86);
      c.lineTo(x + dx + (i % 2 ? 30 : 80) * k, height * .86);
      c.closePath(); c.fill();
    }
    glow(c, x, y, k * 70, glowColor, 1);
    oval(c, sunlight ? '#fff9cb' : '#e8faff', x, y, 16 * k);
    for (let i = 0; i < 29; i++) {
      const f = (t / 5 + noise(i)) % 1;
      gleam(c, width * noise(i + 80), height * (.25 + f * .42), k * 4 * fade(f));
    }
  } else {
    wash(s, '#23385c', '#72b2c8', .5);
    const count = sparse ? 35 : snow ? 74 : 145;
    for (let i = 0; i < count; i++) {
      const v = (noise(i) + t * (snow ? .13 : .58) * (.7 + noise(i + 3) * .61)) % 1;
      const x = noise(i + 237) * (width + 140) - v * 125 + sin(t * 1.6 + i) * (snow ? 24 : 0);
      const y = (.06 + v * .85) * height;
      c.save();
      c.globalAlpha *= fade(v);
      if (snow) {
        if (i % 3 === 0) flake(c, x, y, k * (5 + noise(i + 58) * 6), i + t * .53);
        else oval(c, '#f1feff', x, y, k * 2);
      } else {
        line(c, '#d5f5ffe0', 1.3 * k, x + 3, y - 18, x, y);
        if (i % 4 === 0) oval(c, '#dcfaff', x, y, 1.5 * k, 2.8 * k, .15);
      }
      c.restore();
    }
    for (let i = 0; i < town.length; i++) {
      const f = (noise(i) + t * .87) % 1, p = town[i];
      if (!snow) ripple(c, p.x, p.y + k * 21, k * f * 38, '#c5f3ff', fade(f) * .82);
      gleam(c, p.x, p.y - 37 * k, 5 * k * fade(f), '#e7fdff');
    }
  }
  // Long ink-scroll cloud banks open outwards when the weather clears.
  const mist = getGlowSprite(clear && sunlight ? 'mist_warm' : 'mist_cool');
  for (let i = 0; i < 5; i++) {
    const side = i < 3 ? -1 : 1;
    const openness = clear ? clamp(t / 3.5) : 1 - clamp(t / 1.6);
    const x = width * (.08 + i * .213 + side * openness * .48) + 20 * sin(t + i * 3);
    const y = height * (.14 + .039 * sin(i * 2)) + 6 * cos(t + i);
    c.save();
    c.translate(x, y);
    const scale = k * (.92 + .4 * noise(i + 28));
    c.scale(scale, scale);
    // Layer irregular, overlapping wisps. A hard edge here reads as a row of icons.
    const alpha = c.globalAlpha;
    for (let j = 0; j < (sparse ? 6 : 11); j++) {
      const n = 13 * i + j;
      const rx = 66 + noise(n + 15) * 99, ry = 24 + noise(n + 36) * 46;
      const dx = noise(n) * 260 - 130;
      const dy = -22 * cos(dx / 84) + sin(t + j) * 4;
      c.globalAlpha = alpha * (.18 + .35 * noise(n + 123));
      c.drawImage(mist, dx - rx, dy - ry, rx * 2, ry * 2);
    }
    c.globalAlpha = alpha * .63;
    c.scale(i % 2 ? -1 : 1, 1);
    const ink = c.createLinearGradient(-129, 0, 121, 0);
    ink.addColorStop(0, '#fffaf000');
    ink.addColorStop(.48, clear ? '#ffedaa' : '#ddf7ff');
    ink.addColorStop(1, '#fffaf000');
    c.strokeStyle = ink;
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(-129, 7); c.bezierCurveTo(-100, 1, -14, 30, 19, 3);
    c.bezierCurveTo(44, -23, -11, -33, -2, -6);
    c.bezierCurveTo(0, 1, 15, -3, 9, -10);
    c.moveTo(15, 12); c.quadraticCurveTo(42, -5, 130, 10); c.stroke();
    c.restore();
  }
}

function seasonSpell(s: Scene) {
  const {c, width, height, town, origin, scale:k, sparse, m} = s;
  const t=m.age;
  if (m.kind === 'aurora') {
    wash(s, '#080e38','#163963',.66);
    // Restore the warmth of the village beneath the temporary night sky.
    for (let i=0; i<town.length; i++) {
      const p=town[i], light=.82+.10*sin(t*2+i);
      const x=p.x+sin(i*7)*6*k, y=p.y-7*k;
      glow(c,x,y,(22+8*noise(i))*k,'fire',light*.58);
      glow(c,x,y,9*k,'warm',light);
      oval(c,'#fff2b8',x,y,1.25*k,2*k);
    }
    for (let i=0;i<(sparse?34:100);i++) {
      gleam(c,noise(i)*width,noise(i+178)*height*.43,k*(1.8+sin(i+t*2)),'#fffadd');
    }
    c.save();
    c.globalCompositeOperation='screen';
    // Flowing curtains, drawn as nested translucent bands with a bright hem.
    for (let j=0;j<3;j++) {
      const hue=['#4dffc7','#82ccff','#ffa0f4'][j];
      const layers=sparse?8:20;
      for (let i=0;i<layers;i++) {
        const u=i/layers;
        c.beginPath();
        for (let x=-.05;x<=1.09;x+=(sparse ? .025 : .0125)) {
          const y=.14+j*.064+.077*sin(x*7+t*.64+j*.8)+.035*sin(16*x-t*.68+j)-u*u*(.21+.08*sin(6*x+t));
          c.lineTo(width*(x+.055*u-.032),height*y);
        }
        c.strokeStyle=hue;
        c.lineWidth=i===0 ? 2*k : height*(.007+u*.056)*(sparse?2.4:1);
        c.globalAlpha=fade(t/10)*(i===0 ? .35 : .17-.16*u);
        c.stroke();
      }
    }
    c.restore();
    return;
  }
  if (m.kind === 'lanterns') {
    wash(s,'#20133f','#632b53',.63);
    for(let i=0;i<(sparse?14:40);i++) {
      const p=town[i%town.length], life=(t-noise(20+i)*4.3)/6;
      if (life<=0 || life>=1) continue;
      c.save();
      c.globalAlpha*=fade(life);
      c.translate(p.x+k*(sin(t+i)*14+life*77*sin(i)),p.y-life*height*(.32+.37*noise(i+8)));
      const size=k*(.45+.8*noise(i));
      c.scale(size,size); c.rotate(.1*sin(i+t));
      lantern(c,i%2?'#ff7e62':'#ffdd76',t);
      c.restore();
    }
    for (const [i,p] of s.sites.entries()) {
      const x=p.x+5*sin(t+i), y=p.y+2*cos(2*t+i);
      glow(c,x,y,19*k,'fire',.9);
      oval(c,'#f0aa49',x,y,6*k,2*k);
      oval(c,'#fff2ae',x,y-3*k,2*k,4*k);
      line(c,'#ffe1a59b',1.5,x,y+3,x+sin(t),y+8);
    }
    return;
  }
  if (m.kind === 'fireflies') {
    wash(s,'#131638','#123d44',.67);
    for (let i=0;i<(sparse?30:93);i++) {
      const p=s.sites[i%s.sites.length] ?? origin;
      const x=p.x+k*(sin(t*.83+i)*43+(noise(i)-.5)*96);
      const y=p.y-k*(24+cos(t*.74+i*3)*30+noise(i+37)*66);
      const light=.55+.45*sin(i+t*3.6);
      glow(c,x,y,k*(9+light*12),'warm',light);
      oval(c,'#f2ff9a',x,y,k*(.6+1.7*light));
    }
    return;
  }
  const herd=m.kind==='gather';
  wash(s,herd?'#ffd58d':'#69b795','#ffebb4',.21);
  const radius=k*(herd?120:210);
  for(let i=0;i<3;i++) {
    const u=(t*.36+i/3)%1;
    ripple(c,origin.x,origin.y, radius*(herd?1-u:u),'#ffefac',.8*fade(u));
  }
  if (herd) {
    // A pair of spirit deer bound towards the gathering wildlife.
    for(const d of [-1,1]){
      const u=clamp((t-(d+1)*.45)/8);
      const stride=u*CYCLE*5;
      c.save();
      c.globalAlpha*=fade(u);
      c.translate(origin.x-d*k*(42+294*(1-clamp(u*1.65))),origin.y-k*(15+Math.abs(sin(stride))*23*(1-clamp(u*1.8))));
      c.scale(d*k*.72,k*.72);
      stag(c, stride);
      c.restore();
    }
  }
  const buds = s.sites.length ? s.sites : [origin];
  for(let i=0;i<(sparse?27:74);i++) {
    const p=buds[i%buds.length], a=i*2.4;
    const u=(t*.25+noise(i))%1;
    const x=p.x+k*27*cos(a+t*.6), y=p.y-k*(u*85+sin(a)*10);
    const r=k*fade(u);
    if (herd) gleam(c,x,y,5*r);
    else {
      for(let j=0;j<5;j++) oval(c,i%2?'#ffa4b5':'#ffffd0',x+3*r*cos(j*CYCLE/5),y+3*r*sin(j*CYCLE/5),2.3*r);
      oval(c,'#ffc244',x,y,1.9*r);
    }
  }
}

export function drawMiracle(c: Brush, w: WorldState, cam: CameraState, width: number, height: number,
  night: number, sparse: boolean) {
  const m = w.miracle;
  if (!m) return;
  const project = ({ gx, gy }: { gx: number; gy: number }) =>
    gridToScreen(gx, gy, tileAt(w, gx, gy)?.elevation ?? 1, cam, width, height, w.gridW, w.gridH);
  const town: Point[] = [];
  const onScreen = (p: Point) => p.x > width * .09 && p.x < width * .91 && p.y > height * .31 && p.y < height * .88;
  const sites = m.kind === 'heal' ? w.villagers : w.buildings;
  for (const site of sites) {
    const p = project(site);
    if (onScreen(p)) town.push(p);
    if (town.length >= (sparse ? 6 : 15)) break;
  }
  const target = project(m);
  if (!town.length) town.push({ x: width * .5, y: height * .55 });
  const visible = (p: Point) => p.x>0 && p.x<width && p.y>0 && p.y<height;
  const origin = (m.kind === 'spring' || m.kind === 'fireflies' || m.kind === 'gather' ? visible(target) : onScreen(target))
    ? target : town[0];
  const points = m.spots?.map(project).filter(visible) ?? [];
  const stride = Math.max(1, Math.ceil(points.length/(sparse?8:26)));
  const anchors = points.filter((_,i) => i%stride === 0);
  const scale = Math.max(.5, Math.min(1.6, height / 790, width / 1190));
  const scene = { c, w, m, origin, town, width, height, scale, sparse, night, sites: anchors };
  c.save();
  c.lineJoin = c.lineCap = 'round';
  c.globalAlpha = Math.min(1, m.age / .55, (m.duration - m.age) / 1.05);
  switch (m.kind) {
    case 'fireworks': fireworks(scene); break;
    case 'heal': sanctuary(scene); break;
    case 'bless': harvest(scene); break;
    case 'meteor': starlight(scene); break;
    case 'rain': weather(scene); break;
    default: seasonSpell(scene);
  }
  c.restore();
}
