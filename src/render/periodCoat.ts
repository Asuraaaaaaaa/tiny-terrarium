import type { Villager } from '../world/types';
import { cloth, fill, line, oval, shade, stroke, tone, type Brush } from './actorPaint';
import type { Attire } from './eraAttire';

const gold = '#ffdb88';
const linen = '#fff1d6';
const hide = '#673920';

// Free cloth hangs from the waist, even when the shoulders lean into a swing.
function tails(c: Brush, look: Attire, sway: number, lean: number) {
  const { era, tunic, outfitStyle, accentColor } = look;
  const long = outfitStyle === 'hanfu' || outfitStyle === 'cloak';
  c.save();
  c.translate(0, 6);
  c.rotate(-lean * .89 + sway * .04);
  if (look.shortCut && era >= 4) c.scale(.91, .67);
  if (era === 6) {
    fill(c, cloth(c,tunic), 'M-2 -1L2 0L2.7 4L.6 3L-2.96 9L-5.2 8.36Z');
    stroke(c, '#d39248', .48, 'M-4.82 7.8L-3 8.44L.5 2.8');
  } else {
    const length = era === 2 ? 4.4 : era === 4 ? 7.2 : 9.2;
    c.scale(1, (length + (long ? 1.6 : 0)) / 10);
    fill(c, shade(c,-5,5,5,5,tone(tunic,.38),tunic,tone(tunic,-.47),tunic,tone(tunic,.42)),
      'M-2 -1L2 -.7Q2.6 5 4.4 9.2Q.4 11.48 -4.75 9.32Q-3.05 6 -2 -1');
    const trim = era === 2 ? accentColor : era === 5 ? linen : gold;
    stroke(c, trim, .69, 'M-4.34 8.6Q0 10.48 4.15 8.63');
    if (era === 4 || era === 7) {
      stroke(c, trim, .29, 'M-3.91 7.36Q0 9 3.74 7.54');
      for (const x of [-2.4,0,2.4]) oval(c, trim, x,7-Math.abs(x)*.21,.33,.61,.5);
    }
    if (era === 5 || era === 7) {
      fill(c, cloth(c,era === 5 ? accentColor : '#9ae8ec'), 'M.16 -.31L2.14 0L3.07 8.82L.95 10.07L-.06 8.88Z');
      line(c, trim,.36,.22,0,.15,8.66,1,9.63);
    }
  }
  c.restore();
}

function starMantle(c: Brush, look: Attire, sway: number, lean: number) {
  c.save();
  c.rotate(-lean * .85 + sway * .085);
  if (look.shortCut) c.scale(.88, .76);
  const edge = look.outfitStyle === 'cloak' ? -10.2 : -8.6;
  const silk = shade(c,-2,0,-6,15,look.accentColor,look.tunic,'#2a2964',look.accentColor,'#9ce9e8');
  fill(c, silk, `M1 0Q-3 -2 -3.8 4Q-5.1 10 ${edge} 13.6L-5.28 13.21L-6.02 15.66Q-2 14 1 10L2 3Z`);
  stroke(c, gold, .41, `M-3.3 3.51Q-4.83 10 ${edge+.7} 13.24L-4.88 12.86L-5.55 15`);
  line(c, '#afedfb', .2, -3.04,4.1,-3.51,7.91,-2.73,9.58,-5.63,11.83);
  for (const [x,y] of [[-3,4],[-3.51,7.91],[-2.73,9.58],[-5.63,11.83]]) {
    oval(c, '#fff9db',x,y,.37);
  }
  c.restore();
}

export function periodCoat(c: Brush, v: Villager, look: Attire, sway: number, lean: number) {
  const { era, tunic, accentColor, outfitStyle, accessory } = look;
  const wrap = outfitStyle === 'hanfu' || outfitStyle === 'vest';
  if (era === 7) starMantle(c,look,sway,lean);
  else if (era === 4 || (era === 5 && (outfitStyle === 'cloak' || v.role === 'pioneer'))) {
    c.save();
    c.rotate(-lean * .78 + .08*sway);
    if (look.shortCut) c.scale(1,.72);
    fill(c, cloth(c,accentColor), 'M-1.3 -.6Q-3.6 .15 -4 6L-6.25 11.7L-3 10L-1.9 12L.22 4Z');
    stroke(c, gold,.32,'M-2 0Q-3.42 .38 -3.62 6L-5.6 10.91');
    c.restore();
  }
  if (era !== 1) tails(c,look,sway,lean);
  fill(c, cloth(c,tunic), 'M-1.45 -.8Q-3.45 -.2 -2.45 3L-2.18 5.64L-3.16 8.9Q-.5 9.6 3.23 8.83L2.3 5.66Q4.28 1.4 1.42 -.58L0 .3Z');
  fill(c, tone(v.skinColor,-.25), 'M-.91 -2.36L.56 -2.36L1.34 -.15L.27 .85L-1.2 -.49Z');
  switch (era) {
    case 1: {
      const fur = shade(c,-4,-1,1,4,'#f5dfaf','#bc8553',tunic,'#61371e');
      fill(c, fur, 'M-3.8 .7L-2.61 -1.04L-1.09 -.83L.42 .48L2.22 .31L2.87 2L1.44 1.8L1 3L.39 1.92L-1.1 2.9L-1.47 1.97L-3.61 3.18L-3.06 1.76L-4.1 2Z');
      fill(c, cloth(c,tunic), 'M-2.11 5L2.26 5L3.77 10.36L2.05 9.66L1.46 11.44L.25 10.08L-.9 11.06L-1.46 10.04L-3.67 10.89Z');
      for (let i = 0; i < 3; i++) line(c,'#fbe6b6',.31,-2.3+i,.11,-2.7+i,.94);
      line(c,hide,.76,-1.77,1.27,2.17,5.54);
      line(c,linen,.53,-2.37,5.47,.49,6.04,2.45,5.5);
      line(c,v.tunicColor,.78,-2.29,6.4,.33,6.78,2.47,6.06);
      fill(c, linen, 'M.73 1.65L1.97 1.28L1.62 3.63Z');
      break;
    }
    case 2: {
      const bib = outfitStyle === 'apron' || outfitStyle === 'overalls' || v.role === 'farmer';
      if (bib) {
        line(c,linen,.68,-1.52,-.33,-.2,3.43,2,3.3,1.61,.09);
        fill(c, cloth(c,'#f4e3bc'), 'M-.53 2.41L2.11 2.42L2.97 10.36L-.97 10.51Z');
      } else {
        line(c,linen,.72,-1.39,-.29,.88,1.39,1.71,-.33);
        line(c,hide,.34,.88,1.39,1.31,3.24);
      }
      line(c,v.tunicColor,1.3,-2.39,5.71,.46,6,2.51,5.51);
      line(c,hide,.37,-2.46,6.34,.38,6.49,2.54,6.11);
      fill(c,cloth(c,v.tunicColor),'M-2.21 5.48L-.69 6.24L-2.72 9.88L-3.42 8.85Z');
      break;
    }
    case 4:
      line(c,linen,1.34,1.88,-.24,-1.62,4.2);
      line(c,accentColor,wrap ? 1.96 : 1.31,-1.68,-.46,2.49,4.43);
      line(c,gold,.36,-1.68,.14,2.34,4.82);
      line(c,accentColor,1.88,-2.37,5.54,2.44,5.79);
      line(c,gold,.46,-2.26,6.34,2.36,6.59);
      line(c,gold,.38,2.09,5.66,2.97,9.24);
      oval(c, '#f15b40',2.97,9.69,.62,1.19,-.24);
      oval(c, gold,2.06,5.64,.73);
      break;
    case 5:
      fill(c,cloth(c,linen),'M-1.72 -.95L.73 .18L1.95 -.62L3.71 2.16L1.52 2.72L1.12 5.26L-.58 2.87L-4.07 2.4Z');
      stroke(c, '#459099',.48,'M-3.69 1.97L-.26 2.37L.98 4.14L1.42 2.18L3.29 1.73');
      oval(c, gold,1.05,1.59,.54);
      line(c, hide,.79,1.94,.41,-2.67,5.91);
      fill(c,cloth(c,'#86432f'),'M-4.52 5.1L-1.26 5.95L-2.34 10L-5.43 9.15Z');
      line(c,linen,.54,-5.01,8.74,-2.42,9.41);
      line(c,gold,.34,-3.87,5.79,-4.49,8.06);
      break;
    case 6:
      fill(c,cloth(c,hide),'M-2.25 -.9L1.78 4.98L1 7.91L-2.54 4.53L-1.69 1.9L-3.13 1.36Z');
      fill(c,linen,'M-.91 -.47L1.41 -.46L1.79 4.98Z');
      line(c,hide,1.22,-2.4,5.78,2.37,5.61);
      for (let i=0; i<3; i++) {
        oval(c,gold,2.39-i*.15,2.26+i*1.16,.34);
        oval(c,gold,.34+i*.19,2.24+i*1.16,.31);
      }
      stroke(c,gold,.33,'M2.14 5.9Q.18 11 -3.07 6.71');
      oval(c,hide,-3.02,7.32,1.51);
      oval(c,gold,-3.02,7.32,1.23);
      oval(c,'#f3edca',-3.02,7.32,.83);
      line(c,hide,.22,-3.02,6.72,-3.02,7.32,-2.57,7.51);
      break;
    case 7:
      fill(c, cloth(c,accentColor), 'M-3.72 -1.31Q0 1 2.27 -1.04L3.55 1.64L.4 4.11L-4.46 2.1Z');
      line(c,gold,.56,-4.28,1.68,.46,3.54,3.38,1.28);
      line(c,gold,.62,-2.26,5.48,.35,6.16,2.32,5.26);
      fill(c, shade(c,0,1,2,4,'#fff','#9ffaff','#2586bd'), 'M1.07 .7L2.51 2.74L1.32 4.9L.07 2.7Z');
      break;
  }
  if (look.shortCut && v.stage !== 'child' && era >= 4) {
    fill(c,cloth(c,hide),'M-3.47 5.61L-.78 5.93L-1.01 8.27L-3.77 7.95Z');
    line(c,gold,.43,-3.34,6.13,-1.09,6.44);
    oval(c,gold,-2.15,6.84,.31);
  }
  if (accessory === 'scarf' || v.role === 'healer' || v.role === 'pioneer') {
    stroke(c, v.role === 'healer' ? '#248673' : accentColor,1.02,'M-2.32 -.44Q.01 .64 1.99 -.29L2.78 1.76');
  }
  if (accessory === 'backpack' && era < 7) {
    fill(c,cloth(c,hide),'M-2.47 .6L-4.66 .31L-5.27 5.17L-2.4 5.48Z');
    line(c,linen,.44,-4.74,1.79,-2.58,2.14);
  }
}
