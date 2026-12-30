import type { Villager } from '../world/types';
import { cloth, fill, line, oval, shade, stroke, tone, type Brush } from './actorPaint';
import type { Attire } from './eraAttire';
import { periodCoat } from './periodCoat';

const brass = '#f2bd62';
const leather = '#613c2a';
const linen = '#fff1d6';

function flowers(c: Brush, x: number, y: number, color: string) {
  line(c, '#436344', 0.7, x - 1.7, y + 0.5, x, y, x + 1.55, y + 0.23);
  for (let i = -1; i <= 1; i++) {
    const h = y + Math.abs(i) * 0.32;
    oval(c, i ? color : linen, x + i * 1.24, h, 0.73);
    oval(c, '#db9847', x + i * 1.24, h, 0.24);
  }
}

// Origin at the ear. The crown sits just above the forehead so the same
// profiles work with a hat, a hood or a bare head.
export function portrait(c: Brush, v: Villager, look: Attire, sway: number, down: boolean) {
  const { accessory, hairStyle, accentColor, era, wedding: role } = look;
  const hair = v.stage === 'elder' ? '#d8d3cb' : v.hairColor;
  const skin = v.illness !== 'none' ? '#dbc5af' : v.skinColor;
  const locks = cloth(c, hair, 2.1);
  const rim = tone(hair, 0.35);
  const fringe = tone(hair, -0.42);
  if (role === 'none' && era === 1) {
    fill(c, locks, 'M1 -2.16Q-2.5 -3.95 -3.52 -1.86L-2.45 -2L-3.46 .51L-2.54 .15L-2.33 1.81L-1 .13Z');
  }
  if (hairStyle === 'long_wavy' || hairStyle === 'ponytail') {
    c.save();
    c.translate(-1.4, -0.75);
    c.rotate(0.12 * sway);
    if (role === 'none' && era === 1) {
    fill(c, locks, 'M1 -2.16Q-2.5 -3.95 -3.52 -1.86L-2.45 -2L-3.46 .51L-2.54 .15L-2.33 1.81L-1 .13Z');
  }
  if (hairStyle === 'long_wavy') {
      fill(c, locks, 'M1 -1Q-1 -2 -1.2 1C-1 3 -2.6 3 -2 4Q-2 6 -4 7Q-1 7 0 5L-.2 6Q2 4 .9 2Z');
      stroke(c, rim, 0.27, 'M-.6 0C0 2 -2 3 -1.3 4Q-1 5 -2.9 6.4');
    } else {
      fill(c, locks, 'M0 0Q-1 -1 -1.7 0C-3 2 -1 3 -3 5Q-.2 4 -1 2Q-1.3 1 0 1Z');
      oval(c, accentColor, -0.4, 0.3, 0.45, 0.85);
    }
    c.restore();
  }
  if (hairStyle === 'bob') fill(c, locks, 'M-2.1 0Q-2 1 -2.7 2.1Q-1.4 2.8 .4 2L0 -.8Z');
  if (hairStyle === 'bun' || hairStyle === 'twin_buns') {
    oval(c, locks, -1.9, -1.64, 1.37, 1.22);
    stroke(c, rim, 0.29, 'M-3 -1.8Q-2.5 -3 -1.7 -2.4');
    if (hairStyle === 'twin_buns') oval(c, hair, 1.12, -2, 1.04);
  }

  fill(c, shade(c, -1, -1, 1.7, 1.7, tone(skin,-0.54), skin, tone(skin,0.35), tone(skin,-0.32)),
    'M-1.5 -.2Q-1.2 -2.5 .9 -2Q2.1 -1.7 1.94 -.35L2.5 .46L2.08 .53Q2.08 2 1.4 2Q-.1 2 -.82 .9Z');
  fill(c, locks, 'M-1.2 1.7C-3.1 .7 -2.6 -2.7 -.6 -2.75Q1.36 -3.2 2.17 -1.5Q1.55 -1.8 .8 -1.34L1.2 -1.06Q.13 -1.23 -.28 .04L-.9 0Z');
  stroke(c, rim, 0.32, 'M-2.05 -.7Q-1.9 -2.75 .56 -2.42M-1.68 -.6Q-1.34 -1.98 0 -2.1');
  if (hairStyle === 'curly') {
    for (let i = 0; i < 6; i++) {
      const a = i * 0.52;
      oval(c, locks, -2 * Math.cos(a), -0.58 - 1.77 * Math.sin(a), 0.88);
    }
  }
  oval(c, tone(skin, -0.12), -0.74, 0.28, 0.42, 0.57, -0.34);
  if (v.appearance.blush && v.illness === 'none') oval(c, '#d2674b75', 0.65, 0.68, 0.58, 0.33);
  line(c, fringe, 0.24, 0.68, -0.58, 1.55, -0.55);
  if (down) line(c, '#41282a', 0.23, 0.93, 0, 1.55, 0.15);
  else oval(c, '#2a1d1b', 1.43, -0.05, 0.23, 0.31);
  line(c, '#974f40', 0.2, 1.22, down ? 1.11 : 0.88, 1.96, 1.03);
  if (accessory === 'beard') {
    fill(c, locks, 'M-.65 .59Q.3 1.3 1.3 .8L2 1.35L1.56 3L1.22 2.6L.8 3Q-.8 2 -.65 .59');
    line(c, rim, 0.25, 0, 1.2, 0.6, 2.35);
  } else if (accessory === 'glasses') {
    line(c, '#623e26', 0.25, -0.6, -0.14, 0.82, -0.04);
    stroke(c, '#7c522d', 0.27, 'M2 0a.65 .68 0 1 1 -1.3 0a.65 .68 0 1 1 1.3 0');
    line(c, '#fff6e3', 0.21, 1.03, -0.26, 1.25, -0.45);
  }
  if (role === 'bride') {
    fill(c, '#fff8efaf', 'M-1 -2.64Q-4 -2 -3 2L-5.7 8Q-3.8 9 -2 8L-1.7 0Z');
    flowers(c, -0.25, -2.5, '#e98b86');
  } else if (role === 'none') {
    if (era === 1) {
      line(c, leather, .82, -2.37, -.98, 1.67, -1.45);
      line(c, v.tunicColor, .62, -2.1,-.98,-3.63,1.04,-4.12,1.42+sway*.5);
      oval(c, linen, -1.65, -1.05, .45);
      if (v.role === 'healer' || accessory === 'flower_crown') flowers(c, -.27, -2.32, '#f19a73');
      return;
    }
    if (era === 2 && v.role === 'farmer' && v.stage !== 'child') {
      fill(c, shade(c,-5,-3,4,.36,'#b97830','#ffe498','#b57228'), 'M-5.35 -.37L-.5 -4.32Q.48 -4.56 5.03 -1.33Q.28 .72 -5.35 -.37');
      stroke(c,'#895220',.4,'M-5.22 -.36Q-.3 .65 4.9 -1.32');
      line(c,'#fff1bf',.34,-2.96,-.71,-.39,-3.72,-1.11,-.66);
      return;
    }
    if (era === 2) {
      fill(c, cloth(c,v.tunicColor), 'M-3.38 .55Q-2.86 -4.53 .55 -3.06Q1.64 -2.5 1.95 -1.4L-2.05 -.81Z');
      line(c, linen, .36, -2.61,-.53,-1.06,-1.42,1.47,-1.75);
      oval(c, v.tunicColor, -2.57, -.44, .86, .59);
      if (accessory === 'flower_crown') flowers(c, 0, -2.55, '#f89b77');
      return;
    }
    if (accessory === 'flower_crown') flowers(c, -0.08, -2.2, '#f89b77');
    else if (accessory === 'beret') {
      oval(c, cloth(c, accentColor), -0.65, -2, 2.83, 1.11, -0.26);
      line(c, '#422e2b', 0.46, -1.85, -1.1, 1.86, -1.62);
    } else if (v.stage !== 'child') headwear(c, v);
    // Pin each ornament behind the ear to keep the face and work hat legible.
    if (era === 4 && look.shortCut && v.stage !== 'child') {
      fill(c, cloth(c,accentColor),'M-1.51 -.7Q-3.25 .4 -4.98 4.2L-3.67 3.27L-3.59 4.61L-1.21 .07Z');
      line(c,brass,.48,-3.87,-2.97,-1.33,-.42);
      oval(c,brass,-1.83,-.87,.74);
    } else if (era === 4) {
      stroke(c, accentColor, .67, 'M-1.9 -1Q-4 2 -3 4.6');
      line(c, brass, .36, -1.55,-.68,-3.47,-3.35);
      for (let i=0; i<5; i++) oval(c, '#f38e77', -2.25+.7*Math.sin(i*1.26), -1.7+.7*Math.cos(i*1.26), .59);
      oval(c, linen, -2.25,-1.7,.45);
    } else if (era === 5) {
      fill(c, '#c8f2ee', 'M-2.17 -.67Q-4.95 -2.55 -4.36 -4.98L-3 -3.76L-3.48 -3.68Q-1.55 -3.43 -2.17 -.67');
      line(c, '#377d84', .34, -2.21,-.55,-3.84,-4.02);
      oval(c, brass, -2.24,-.85,.58);
    } else if (era === 6) {
      line(c, leather, .95, -2.26,-1.28,.58,-1.74);
      oval(c, '#693e29', -1.82,-1.09,1.37,1.48);
      oval(c, brass, -1.82,-1.09,1.14,1.22);
      oval(c, '#32636d', -1.82,-1.09,.81,.91);
      oval(c, '#c5f9ff', -1.57,-1.43,.39);
    } else if (era === 7) {
      fill(c, shade(c,-5,-5,-1,0,'#fffdd5','#94f3ff','#457bbd'),
        'M-2 .16L-5.58 -2.25L-3.51 -1.93L-4.82 -4.6L-2.77 -2.96L-2.56 -5.34L-1.13 -1.79Z');
      line(c, '#ffe195', .45, -3.73,-3.23,-1.79,-.65,1.79,-1.46);
      fill(c, '#faffff', 'M-1.7 -2.22L-.89 -.96L-1.56 .19L-2.39 -1Z');
    }
  }
}

function headwear(c: Brush, v: Villager) {
  switch (v.role) {
    case 'farmer':
      oval(c, '#774226', -0.26, -1.22, 4.92, 1.17, -0.085);
      oval(c, shade(c, -5, -2, 4, -1, '#fff1ae','#c98c40','#e6b35d'), -0.28, -1.55, 4.93, 1, -0.085);
      fill(c, cloth(c, '#dda34e'), 'M-2.66 -1.5L-2.26 -3.1Q-.35 -4.13 1.65 -3.46L2.13 -1.8Q.4 -.8 -2.66 -1.5');
      stroke(c, '#8a3d26', 0.56, 'M-2.51 -2Q-.3 -1.45 2 -2.17');
      stroke(c, '#ffe199', 0.29, 'M-2.06 -3.05Q-.6 -2.68 1.47 -3.24');
      break;
    case 'miner':
    case 'guard': {
      const guard = v.role === 'guard';
      const color = guard ? '#7f939f' : '#a6763a';
      if (guard) fill(c, '#a63727', 'M0 -2Q-.8 -5.8 -4.5 -3.8L-3.6 -3.8L-5 -2.69Q-1.7 -4.3 -.8 -2Z');
      fill(c, cloth(c, color), 'M-2.6 -.7Q-2.64 -3.7 -.4 -3.7Q2.25 -3.7 2.33 -1.37L3 -1.12L-1 -.8L-1.55 .5L-2.5 .2Z');
      stroke(c, '#e7c399', 0.25, 'M-2.28 -1Q-1.2 -1.78 2.2 -1.4M-.4 -3.5Q.5 -3.3 .66 -1.46');
      if (!guard) {
        oval(c, '#654022', 1.64, -2.05, 1);
        oval(c, '#ffe68c', 1.92, -2.11, 0.69);
      }
      break;
    }
    case 'engineer':
      line(c, leather, 0.77, -2.1, -1.1, 2, -1.63);
      for (const x of [0.1,1.98]) {
        oval(c, brass, x, -1.78, 1.02);
        oval(c, '#36576a', x, -1.78, 0.74);
        oval(c, '#d8ffff', x - 0.18, -2, 0.32);
      }
      break;
    case 'scholar':
      fill(c, cloth(c, '#334365'), 'M-2.5 -.8L-2.9 -3.7L1.84 -3.26L2.1 -1.3Z');
      line(c, brass, 0.32, -2.35, -1.1, 2, -1.45);
      line(c, '#506891', 0.56, -2.63, -2.06, -3.4, 1.31);
      break;
    case 'healer':
    case 'builder': {
      const cap = v.role === 'healer' ? linen : '#466878';
      fill(c, cloth(c,cap), 'M2 -1.49Q.2 -4.66 -2.36 -2.66L-3.52 .86L-2.44 .3L-2.2 1.4L-1.1 -.83Z');
      line(c, v.role === 'healer' ? '#278169' : brass, 0.55, -2.3, -0.4, 1.58, -1.58);
      break;
    }
    case 'lumberjack':
      fill(c, cloth(c,'#9b3828'), 'M-2.46 -.88Q-2.7 -4.31 -.44 -3.83Q1.82 -3.9 2 -1.4Z');
      line(c, '#c05a33', 0.82, -2.38, -1.03, 1.95, -1.61);
      break;
  }
}

// Torso coordinates run down from the shoulders towards the belt.
export function coat(c: Brush, v: Villager, look: Attire, sway: number, lean: number) {
  const { outfitStyle, accessory, accentColor, tunic: color, wedding } = look;
  if (wedding === 'none' && look.era !== 3) {
    periodCoat(c, v, look, sway, lean);
    return;
  }
  const bride = wedding === 'bride';
  const plain = wedding === 'none';
  const robe = plain && outfitStyle === 'hanfu';
  const apron = plain && outfitStyle === 'apron';
  const bib = plain && outfitStyle === 'overalls';
  const vest = plain && outfitStyle === 'vest';
  const wool = cloth(c, color);
  if (plain && (outfitStyle === 'cloak' || v.role === 'pioneer')) {
    const cape = outfitStyle === 'cloak' ? accentColor : color;
    c.save();
    c.rotate(0.1 * sway);
    fill(c, shade(c,-8,6,-1,9,tone(cape,.6),cape,tone(cape,-.45),cape,tone(cape,-.6)),
      'M1 .18C-4 -2 -3 5 -8.85 10Q-7 9.38 -6.3 10.6L-3.6 12Q-2 10 0 11L1 5Z');
    stroke(c, tone(cape,.53), .32, 'M-1 0Q-5 6 -7 9.53L-6 10L-4.23 10.71');
    c.restore();
  }
  if (plain && accessory === 'backpack') {
    fill(c, shade(c,-5,1,-2,4,'#a36b39','#81502b','#36212a'), 'M-1 7Q-6.4 8 -5.4 5L-5 1Q-4.4 -.1 -1 .4Z');
    line(c, '#dda562', .57, -5.1,2.25,-3,2.75);
    oval(c, '#74504a', -4.12,.7,1.1,.98);
    oval(c, '#d3ab7b', -4.09,.63,.58);
  }

  if (robe || bride || apron) {
    const hem = bride ? 17.6 : robe ? 15.8 : 13;
    c.save();
    c.translate(0,6);
    c.rotate(-lean * .9);
    c.scale(1,(hem - 6) / 10);
    c.translate(0,-6);
    fill(c, shade(c,-5,11,5,11,tone(color,.45),color,tone(color,-.35),color,tone(color,-.25),tone(color,.35)),
      'M-2 5L2 5Q2.1 9 4.8 15Q1 17 -5.26 15.64Q-3.5 10 -2 5');
    stroke(c, bride ? '#fffbf3' : accentColor, .52, 'M-4.89 15.01Q.75 16.37 4.48 14.57');
    c.restore();
  }

  fill(c, wool, 'M-1.4 -.8Q-3.4 -.25 -2.5 2.83L-2 5.48L-3 8.78Q-.5 9.7 3.16 8.8L2.35 5.75Q4.4 1.6 1.4 -.6L0 .4Z');
  fill(c, '#321d332d', 'M-2 2Q-1.5 5 2 4L-.8 5.6L2 5L2 7L-2 7Z');
  fill(c, tone(v.skinColor,-.25), 'M-.91 -2.36L.56 -2.36L1.34 -.15L.27 .85L-1.2 -.49Z');
  if (wedding === 'groom') {
    fill(c, linen, 'M-1 -.5L1.6 -.65L1.47 4Z');
    fill(c, '#904029', 'M-.52 -.04L1.89 .7L2 -.29L-.43 .91Z');
    line(c, '#778293',.42,-1.18,-.14,-.91,1.63,1.49,4.48);
  } else if (robe) {
    line(c, accentColor,.8,1.93,.1,-1.5,4.8);
    line(c, linen,.58,-1.32,-.44,2.44,4.25);
  } else if (apron || bib) {
    const fabric = bib ? '#355668' : '#a85832';
    line(c, fabric,.71,-1.26,-.43,-.71,3.6,1.92,3.72,1.63,.16);
    fill(c, cloth(c,fabric), 'M-.88 2.34L2 2.39L2.49 6.68L-1.59 6.68Z');
    oval(c, brass, -.38,2.85,.34);
    if (apron) {
      c.save();
      c.translate(0,6);
      c.rotate(-lean*.9);
      c.translate(0,-6);
      fill(c, cloth(c,fabric), 'M-1.27 5.91L2.12 5.72L3.58 12Q1 12.72 -2.45 12.35Z');
      line(c, '#f3c485', .38, -2.26,11.55,3.36,11.25);
      fill(c, cloth(c,leather), 'M-3.77 6.4L-.5 6.56L-.77 9.12L-3.97 8.9Z');
      oval(c,brass,-2,7,.45);
      c.restore();
    }
  } else if (vest) {
    fill(c, cloth(c,accentColor), 'M-1.2 -.52L.62 3L.28 7.34L-2.63 6.42L-2 3.66L-2.7 .28Z');
    line(c,accentColor,.9,1.66,.19,2.01,4.97);
  } else if (!bride) {
    fill(c, linen, 'M-1.51 -.43L.8 .52L1.6 -.47L1.33 2.41Z');
  }

  line(c, bride ? '#d78c84' : robe || apron ? accentColor : leather, 1.05, -2.22,5.76,.2,6.04,2.28,5.87);
  oval(c, brass, 1.1,5.96,.58,.51);
  if (plain && (v.role === 'pioneer' || v.role === 'healer' || v.role === 'engineer')) {
    line(c, leather,.81,1.7,.42,-2.6,6.12);
    fill(c, shade(c,-4,5,-1,9,'#c28a4f','#673a22','#412724'), 'M-4.8 5.28L-.19 5.83L-.65 9.96L-5.1 9.39Z');
    line(c, '#d69155', .28, -4.7,6.82,-2.6,7.8,-.4,7.48);
    oval(c,brass,-2.6,7.67,.49);
  }
  if (plain && (accessory === 'scarf' || v.role === 'pioneer' || v.role === 'healer')) {
    const scarf = accessory === 'scarf' ? accentColor : v.role === 'healer' ? '#187762' : '#cb8331';
    stroke(c,tone(scarf,-.45),1.65,'M-2 -.53Q0 .48 1.73 -.03L2.36 2.07');
    stroke(c,scarf,1.15,'M-2 -.64Q0 .27 1.9 -.34L2.49 2.41');
    oval(c,brass,1.8,.11,.45);
  }
}
