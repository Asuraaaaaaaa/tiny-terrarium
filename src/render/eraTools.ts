import type { EraId, ResourceKey } from '../world/types';
import { cloth, fill, line, oval, shade, stroke, type Brush } from './actorPaint';

const brass = '#efb452';
const ink = '#373142';
const wood = '#794528';
type Implement = 'axe' | 'hoe' | 'pick' | 'hammer' | 'wrench';

function wheel(c: Brush, x: number, y: number, r: number, turn: number, accent: string) {
  c.save();
  c.translate(x,y);
  c.rotate(turn);
  oval(c,ink,0,0,r);
  oval(c,accent,0,0,r*.78);
  oval(c,ink,0,0,r*.6);
  for (let i=0; i<3; i++) {
    c.rotate(Math.PI/3);
    line(c,accent,.32,-r*.75,0,r*.75,0);
  }
  oval(c,'#fff0c2',0,0,r*.23);
  c.restore();
}

// The hand is the origin. Tilt the head of a steam tool less than a swung axe:
// the moving blade, drill or piston does the work while the grip stays braced.
export function implement(c: Brush, kind: Implement, era: EraId, swing: number, wave: number) {
  if (era < 3) {
    c.rotate(swing);
    const end = kind === 'hammer' || kind === 'wrench' ? -4 : -6.6;
    line(c,wood,1.2,0,2.6,0,end-.7);
    line(c,'#d39551',.32,-.3,2.4,-.3,end);
    c.translate(0,end);
    const stone = shade(c,-2,-1,2,1,'#453947','#ada085','#514748');
    if (kind === 'hoe') fill(c,cloth(c,'#ac713b'),'M-.85 -.8L2.87 -1.12L3.46 1.72L.34 .89Z');
    else if (kind === 'axe') fill(c,stone,'M-.92 -.57L2.96 -2L3.84 .69L2.71 1.82L-.73 .82Z');
    else if (kind === 'pick') fill(c,stone,'M-3.3 1.4L-1 -1.2L1 -.95L4.1 .96L-.33 .41Z');
    else fill(c,stone,'M-2.4 .72L-2 -1.11L1.79 -1.23L2.2 .78L.78 1.28Z');
    line(c,'#edd094',.48,-.76,-.94,.46,.91,-.7,.63,.68,-.72);
    if (era === 2) line(c,'#e4bc63',.84,-.5,1.35,.59,1.35);
    return;
  }
  const trim = era === 7 ? '#87f9ff' : brass;
  const metal = shade(c,-1,-1,2,1,'#293137','#95a1a2','#3a454c','#e4dfcf');
  if (era >= 6) {
    c.rotate(Math.min(1.98,.85 + swing*.48));
    line(c,ink,1.38,0,2,0,-5.1);
    fill(c,cloth(c,era === 7 ? '#555a99' : '#a8542e'),'M-1.83 -1.3V-4.67L-.71 -5.62H1.79L2.14 -2.04Z');
    line(c,trim,.57,-1.41,-1.73,1.98,-2.19);
    wheel(c,.38,-3.55,1.61,wave*2.56,trim);
    if (kind === 'axe') {
      fill(c,metal,'M-.98 -4.95V-9.76Q0 -11.59 1.17 -9.76L1.1 -4.95Z');
      for (let i=0;i<5;i++) line(c,trim,.55,.78,-5.54-i+.38*wave,1.66,-5.28-i+.38*wave);
    } else if (kind === 'pick') {
      fill(c,metal,'M-1.47 -5.2L.02 -10.7L1.45 -5.2Z');
      for (let i=0;i<4;i++) line(c,trim,.42,-1+i*.19,-6-i,.99-i*.18,-6.39-i+.25*wave);
    } else if (kind === 'hoe') {
      line(c,ink,.79,0,-4.79,0,-8);
      wheel(c,0,-8,2.23,wave*2.3,trim);
      line(c,metal,.88,0,-6.36,2.7,-7.41,2.98,-5.3);
    } else if (kind === 'hammer') {
      line(c,metal,1.3,0,-5.11,0,-7.1+wave);
      line(c,trim,1.45,-1.67,-7.1+wave,1.67,-7.1+wave);
    } else stroke(c,metal,1.13,'M-1.61 -7.48Q0 -3.18 1.61 -7.48');
    return;
  }
  c.rotate(kind === 'wrench' ? .46 : swing);
  const len = kind === 'hammer' || kind === 'wrench' ? 4.34 : 7.4;
  line(c,kind === 'wrench' ? metal : wood,.96,0,3,0,-len-.6);
  line(c,'#d39651',.21,-.26,2.87,-.26,-len);
  c.translate(0,-len);
  if (kind === 'hoe') fill(c,metal,'M-1 -.6L2 -1L3 1.56L.5 1Z');
  if (kind === 'pick') fill(c,metal,'M-3.9 1.8Q-.41 -3 4.5 1.31Q0 -.83 -3.9 1.8');
  if (kind === 'axe') fill(c,metal,'M-1 -.6Q1 -.54 2.75 -1.98Q3.57 -.15 2.68 1.86Q1 .63 -1 .73Z');
  if (kind === 'hammer') fill(c,metal,'M-2.73 .67Q-2.21 -1.4 1.26 -.82H2V1H1L1 .59Q-1 -.18 -2.73 .67');
  if (kind === 'wrench') stroke(c,'#93acb6',.99,'M-1 -1.4Q0 2 1 -1.4');
  if (era >= 4) line(c,brass,.74,-.64,.73,.67,.73);
  if (era === 5) oval(c,'#46d6ca',0,0,.68);
}

export function handcart(c: Brush, wristY: number, wave: number, era: EraId, cargo: ResourceKey) {
  const accent = era === 7 ? '#7fedfa' : era >= 6 ? brass : '#c78545';
  const floor = -wristY;
  line(c,wood,.96,0,0,4,floor-4.4);
  c.translate(6.7,floor-4);
  fill(c,cloth(c,era >= 6 ? '#5a6172' : '#ab663b',5),'M-5 -4H5L4 1H-4Z');
  const color = cargo === 'wood' ? '#c9945b' : cargo === 'stone' ? '#a9adbc' : cargo === 'herbs' ? '#87ba51' : '#e7b63c';
  for (let i=-1; i<=1; i++) oval(c,cloth(c,color),i*2.76,-4.23-Math.abs(i)*.23,1.6,1.35);
  line(c,accent,.72,-5,-3.45,5,-3.45);
  wheel(c,1,1.4,2.49,wave,accent);
  if (era >= 6) {
    wheel(c,-3,2.19,1.7,wave,accent);
    line(c,ink,1.23,4,-2,4,-7);
    oval(c,accent,4,-7.34,1,.61);
  }
}
