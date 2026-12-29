import type { ResourceKey, Villager } from '../world/types';
import { cloth, fill, line, oval, shade, stroke, type Brush } from './actorPaint';
import type { Wedding } from './actorWardrobe';

const brass = '#e8ad53';
const handle = '#6c4227';
const steel = '#567080';

export function parasol(c: Brush, color: string) {
  stroke(c, '#49342b', .54, 'M-1 1Q0 2 0 .4L0 -18.1L-1.9 -23');
  c.translate(-1.9, -22.8);
  fill(c, cloth(c, color, 9), 'M-10.3 4.83Q-8 -.2 0 0Q7 -.3 10.4 5.1Q8 4 6 5.2Q3 4 0 5.2Q-2 4 -6 5.2Q-8 4 -10.3 4.83');
  fill(c, '#fff3d547', 'M-9.6 4Q-6 .5 0 .2Q-4 2.5 -6 4.56M0 .2L.1 4.93Q3 4 6 4.91Q4 1 0 .2');
  stroke(c, '#ffedc482', .27, 'M-6 4.9Q-3 1 0 0Q4 1 6 5M0 .1V5');
  oval(c, brass, 0,-.22,.54);
}

function basket(c: Brush, item: ResourceKey) {
  if (item === 'wood') {
    // Prominent timber bundle carried cleanly for clear desktop silhouette
    for (let i = 0; i < 3; i++) {
      const x = i === 1 ? 4.4 : 5.2;
      const y = -i * 1.75;
      line(c, i === 1 ? '#5e3c29' : '#90603b', 2.15, x - 10.6, y - 0.95, x, y);
      oval(c, '#e5bc80', x, y, 1.08);
      oval(c, '#976635', x, y, 0.42);
    }
    line(c, '#edc88a', 0.55, -1, -5.2, -1.6, 0.4);
    return;
  }
  if (item === 'herbs') {
    for (let i = -2; i <= 2; i++) oval(c,i % 2 ? '#3d7341' : '#8eac50',i,-3.44,.77,2.6,i*.42);
  } else if (item === 'stone' || item === 'crystal') {
    fill(c,cloth(c,item === 'stone' ? '#9aa1a5' : '#67d7e9'), 'M-3 -1L-2 -4L-.84 -3.41L.5 -5.26L2 -3.26L3 -3.53L2 -1Z');
    line(c,'#fffcdd',.3,-1.28,-3.56,.41,-5,.1,-2.1);
  } else {
    for (const x of [-1.53,0,1.53]) {
      oval(c,'#d98e39',x,-2.8,1.04,2.38,x*.26);
      line(c,'#fff1b7',.49,x-.54,-3.4,x+.52,-3.84);
    }
  }
  fill(c,cloth(c,'#b77a37'), 'M-3.5 -2.5H3.5L2.38 .4H-2.49Z');
  line(c,brass,.4,-3.4,-2.29,3.4,-2.29);
  line(c,'#8f5732',.4,-2.8,-.87,2.7,-.87);
}

function bouquet(c: Brush, white: boolean) {
  line(c,'#365f36',.63,-.55,1,1.03,-3.24);
  for (let i=-1; i<=1; i++) {
    const x = .89 + 1.32 * i;
    oval(c,'#608142',x,-2.46,.54,1.9,i*.72);
    oval(c,white ? '#fff9de' : i ? '#e67575' : '#fff0be',x,-3.7+Math.abs(i)*.43,.98);
    oval(c,'#e6aa44',x,-3.76+Math.abs(i)*.43,.34);
  }
}

export type Prop = ReturnType<typeof propFor>;

export function propFor(v: Villager, wedding: Wedding, walking: boolean) {
  if (wedding === 'bride') return 'roses';
  if (wedding === 'groom') return 'none';
  if (v.task === 'mourn') return 'lilies';
  if (v.carrying) return 'cargo';
  if (v.task === 'angling' && !walking) return 'fishing';
  if (v.task === 'hobby' && !walking) return v.hobby;
  if (v.task === 'extinguish') return 'bucket';
  if (v.task === 'heal') return 'flask';
  if (v.task === 'trade') return 'letter';
  if (v.task === 'respond' || v.task === 'build') return 'hammer';
  if (v.task === 'farm') return 'hoe';
  if (v.stage === 'elder') return 'cane';
  if (v.stage === 'child' || ['celebrate','socialize','pet_care','flee','attend_ceremony','warm','skate','rest_sick','event_hangout'].includes(v.task)) return 'none';
  switch (v.role) {
    case 'engineer': return 'wrench';
    case 'lumberjack': return 'axe';
    case 'builder': return 'hammer';
    case 'guard': return 'torch';
    case 'miner': return 'pick';
    case 'scholar': return 'book';
    case 'farmer': return 'hoe';
    case 'healer': return 'flask';
    default: return 'none';
  }
}

// Tool origin is the grip. Ground-supported props compensate for wrist height.
export function handProp(c: Brush, kind: Prop, v: Villager, wristY: number, wave: number, swing: number) {
  switch (kind) {
    case 'roses':
    case 'lilies':
      bouquet(c,kind === 'lilies');
      break;
    case 'cargo':
    case 'baking':
      basket(c, kind === 'baking' ? 'food' : v.carrying!.type);
      break;
    case 'cane':
      stroke(c,handle,.86,`M-1.22 .3Q-.72 -1.4 .5 -.42L1 ${-wristY-.36}`);
      oval(c,brass,.12,-.45,.61);
      break;
    case 'flask':
      fill(c,cloth(c,'#339477',1.5),'M-.6 -3H.6V-2Q2.88 .21 .5 .73H-.89Q-2.55 .16 -.6 -2Z');
      line(c,brass,.54,-.54,-2.8,.54,-2.8);
      line(c,'#dbfff4',.4,-.6,-1.5,-1,-.6);
      break;
    case 'letter':
      fill(c,'#fff0c7','M-1 -2H3.7V.66H-1Z');
      line(c,'#c0885d',.34,-.89,-1.76,1.33,-.28,3.55,-1.76);
      oval(c,'#a52f22',1.36,-.52,.45);
      break;
    case 'book':
      fill(c,'#732f24','M-3 -.1L-2 -3L0 -1.5L3 -3.7L2 0L-.5 1Z');
      fill(c,'#f7e3ba','M-2.4 -.44L-1.93 -2.59L0 -1.52L2.47 -3L1.86 -.41L-.22 .39Z');
      break;
    case 'torch':
      // Nightwatch brass lantern hanging from wooden pole (warm clear silhouette!)
      line(c, handle, 1.0, 0, 2.5, 0, -6.5);
      line(c, '#3d2c24', 0.75, 0, -6.4, 2.8, -6.4);
      c.save();
      c.translate(2.8, -4.4);
      c.rotate(wave * 0.14);
      fill(c, '#42322b', 'M-1.5 -2.2H1.5L1.1 -1.3H-1.1Z');
      fill(c, '#ffcb57', 'M-1.1 -1.3H1.1L1.3 1.4H-1.3Z');
      oval(c, '#fff7c4', 0, 0.1, 0.72, 1.05);
      fill(c, '#42322b', 'M-1.4 1.4H1.4L1.0 2.1H-1.0Z');
      c.restore();
      break;
    case 'wrench':
      c.rotate(.46);
      line(c,steel,1,0,2.6,0,-3.43);
      stroke(c,'#93acb6',.99,'M-1 -4.8Q0 -1.5 1 -4.8');
      line(c,'#e2c597',.21,-.22,2,-.22,-3.1);
      break;
    case 'hammer':
    case 'pick':
    case 'axe':
    case 'hoe': {
      c.rotate(swing);
      const len = kind === 'hammer' ? 4.34 : 7.4;
      line(c,handle,.96,0,3,0,-len-.6);
      line(c,'#d39651',.21,-.26,2.87,-.26,-len);
      c.translate(0,-len);
      const iron = shade(c,-1,-1,2,1,'#293137','#95a1a2','#3a454c','#e4dfcf');
      if (kind === 'hoe') fill(c,iron,'M-1 -.6L2 -1L3 1.56L.5 1Z');
      if (kind === 'pick') fill(c,iron,'M-3.9 1.8Q-.41 -3 4.5 1.31Q0 -.83 -3.9 1.8');
      if (kind === 'axe') fill(c,iron,'M-1 -.6Q1 -.54 2.75 -1.98Q3.57 -.15 2.68 1.86Q1 .63 -1 .73Z');
      if (kind === 'hammer') fill(c,iron,'M-2.73 .67Q-2.21 -1.4 1.26 -.82H2V1H1L1 .59Q-1 -.18 -2.73 .67');
      break;
    }
    case 'gardening':
    case 'bucket':
      c.rotate(.38 + .25*wave);
      stroke(c,'#614128',.52,'M-2 2.33Q-.8 -2 2 2.33');
      if (kind === 'gardening') {
        line(c,steel,.87,1,3.65,4.6,1.68);
        line(c,'#d0eeff',.38,4.65,1.9,6.6,4.71);
      }
      fill(c,cloth(c,steel,2),'M-2.36 1H2.36L1.74 5H-1.74Z');
      line(c,'#c3ecff',.51,-2,1.17,2,1.17);
      break;
    case 'fishing':
      stroke(c,handle,.68,'M-1 1Q8 -9 12 -6');
      line(c,'#ffefd9c4',.36,12,-6,13,-wristY+.5);
      oval(c,'#c83c29',13,-wristY+.21,.63,1);
      // Subtle water ring ripple around bobber
      stroke(c, '#dcf6ff99', 0.42, `M${11.2 - wave * 0.4} ${-wristY + 0.6}Q13 ${-wristY + 1.6} ${14.8 + wave * 0.4} ${-wristY + 0.6}`);
      break;
    case 'painting':
      line(c,handle,.6,1,-wristY,4,-5,7,-wristY);
      fill(c,'#fff3ce','M1 -4H7V1.5H1Z');
      fill(c,'#78b5d2','M1.37 -3.59H6.7V.84H1.37Z');
      fill(c,'#627e41','M1.37 .8L3 -2L5 -.65L6.7 -2V1H1.37Z');
      line(c,handle,.4,0,0,2.6,-1.4+wave);
      break;
    case 'music':
      line(c,handle,1.14,0,0,6,-4.12);
      oval(c,cloth(c,'#c36c2c'),0,0,3.04,2.24,-.52);
      oval(c,'#3c2c1e',.57,-.24,.82);
      line(c,'#f8cc7a',.31,-1.13,.6,6.58,-4.46);
      line(c,brass,1.4,5.93,-4.1,6.97,-4.89);
      break;
    case 'stargazing':
      line(c,handle,.8,-1,-wristY,2.35,.2,5.67,-wristY);
      line(c,steel,1.1,-2.65,-.66,6,-4.9);
      line(c,brass,1.95,1.67,-2.7,6.45,-5.19);
      line(c,steel,.72,6,-6.33,7,-4.2);
      break;
  }
}
