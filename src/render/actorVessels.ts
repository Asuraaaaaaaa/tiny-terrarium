import type { MerchantShip, SkyCraft } from '../world/types';
import { cloth, fill, line, oval, shade, stamp, stroke, tone, type Brush } from './actorPaint';

const brass = '#e6b267';
const rope = '#5e402c';
const plank = '#713920';

function hull(c: Brush, wake: boolean, wave: number) {
  oval(c,'#1c373c6b',0,.88,12.61,2.06);
  if (wake) {
    stroke(c,'#f4fff9ac',.49,'M13.22 -.55Q9.7 2.29 -2 2.26Q-11.64 2.37 -18 3.51M-11 -.26L-16.5 .31');
    line(c,'#e1f7df99',.61,-14+wave,2.6,-18.25+wave,2.86);
  }
  fill(c,shade(c,-12,-2,11,-1,'#683825','#a96736','#412725','#824125'),
    'M-13 -3.83Q-5 -6 5 -5L13.75 -5.22L10.7 -.33Q6 2.46 -8 .92L-11.21 .26Z');
  fill(c,'#371f1e','M-12.1 -3.67Q0 -6 12.97 -4.91Q4 -1.1 -12.1 -3.67');
  stroke(c,brass,.5,'M-11.64 -1.29Q3 1.29 12.33 -2.55');
  stroke(c,'#ffde9d',.49,'M-12.74 -3.49Q0 -.71 13.46 -4.91');
  stroke(c,'#5b261f',.54,'M-10.52 -.49Q3.37 1.73 11.88 -1.91');
  for (const x of [-8,-6,7,9]) oval(c,'#eec882',x,-1.98,.34);
  line(c,'#e8fff2b8',.29,-5,1.81,6+wave,1.51);
}

function junk(c: Brush) {
  fill(c,'#552c26','M-8 -3.09V-9H5.29V-3.14Z');
  for (let x=-7; x<5; x+=3) {
    fill(c,shade(c,x,-9,x,-4,'#c0672b','#ffe57d','#fbab37'),`M${x} -8.6h2.35v4.2h-2.35Z`);
    line(c,plank,.28,x,-7,x+2.2,-7);
  }
  fill(c,shade(c,0,-12,0,-8,'#637483','#2b424d','#2f2221'), 'M-10 -8.91L-8 -10.63Q-3 -12.63 3 -11.41L7.48 -8.91Q2 -7.99 -10 -8.91');
  stroke(c,'#b96838',.62,'M-10 -9Q-2 -7.92 7.53 -9');
  for (let i=-8;i<6;i+=1.51) line(c,'#bdd9d23b',.38,i,-9.11,i*.76,-10.75);
  line(c,plank,.51,8.1,-4.26,8.1,-10.65,10.61,-10.65,10.61,-9.6);
  oval(c,cloth(c,'#c84029',1.63),10.5,-8.16,1.34,1.74);
  oval(c,'#ffbf51',10.32,-8.13,.48,1.3);
  line(c,'#d3482c',.38,10.5,-6.33,10.5,-5);
  line(c,brass,.63,-7.6,-3.86,4.97,-3.86);
}

function rig(c: Brush, wave: number, merchant: boolean) {
  c.save();
  c.translate(-1,-3);
  if (!merchant) c.scale(.74,.71);
  const canvas = shade(c,-6,-16,10,-7,'#cf9960','#fff4d8','#ead2a4','#ab7444','#fff1cf');
  line(c,rope,.85,0,.08,0,-22.5);
  line(c,'#f0c587',.22,-.28,-.23,-.28,-21.86);
  line(c,'#48342b',.29,-10,-.16,0,-20.2,16,-2);
  fill(c,canvas,'M1 -18.63Q7 -8.6 15 -2.81Q9 -3.93 5 -1.75Q6 -10 1 -18.63');
  fill(c,canvas,'M-.67 -19.29Q-6 -15.13 -9.52 -14.39Q-6.44 -9.41 -10 -2.42Q-4.23 -3.71 -.34 -1.62Q1.12 -10 -.67 -19.29');
  fill(c,'#b7492c','M-9.4 -14.28Q-6.4 -14.74 -.44 -19L-.32 -17.82L-8.8 -13.21Z');
  stroke(c,'#a4623259',.31,'M-4.8 -16.3Q-2.3 -9.1 -4.46 -3M-7.17 -15Q-4.6 -8 -6.47 -3M2.58 -15.51L10 -3.36');
  line(c,rope,.54,-10,-2.33,0,-1.61);
  fill(c,'#ad3321',`M0 -22.54Q-3 -23.45 -7 ${-21.32+wave}L-4.86 -20.78L-6 -19.73L0 -20.34Z`);
  oval(c,brass,0,-22.87,.53);
  c.restore();
  if (merchant) {
    for (const x of [-9,-6,4]) {
      line(c,'#ca873e',2.77,x,-4.44,x,-5.38);
      line(c,rope,.4,x,-6.66,x,-3);
    }
    line(c,plank,.7,11,-4.34,17,-6.31);
  }
}

export type VesselStyle = 'valley' | 'canal' | 'alpine' | 'foundry' | 'astral' | 'modern';

function modernCanalCruise(c: Brush) {
  // Modern white-and-sky-blue Grand Canal electric sightseeing boat
  fill(c, shade(c, -12, -4, 12, 1, '#f4f8fc', '#dbe8f2', '#9fb7cb'),
    'M-12 -3.2Q0 -5.4 13 -4.0L10.4 -0.3Q4 1.6 -9 0.5Z');
  line(c, '#2d7db8', 1.1, -11.4, -2.0, 11.4, -2.6);
  // Panoramic glass sightseeing cabin
  fill(c, '#3e779c', 'M-7.8 -3.4V-7.8H6.5L8.2 -3.4Z');
  fill(c, '#d6f2ff', 'M-6.6 -6.8H5.6L6.6 -4.4H-6.6Z');
  // Sleek white canopy roof + warm deck light
  fill(c, '#ffffff', 'M-8.6 -7.8H7.2L6.2 -9.1H-7.8Z');
  oval(c, '#ffe48f', 10.6, -4.4, 1.0, 1.0);
}

function steamWheelBoat(c: Brush, t: number) {
  // Riveted bronze steamboat cabin + rotating paddle wheel + puffing brass funnel
  fill(c, shade(c, -8, -8, 8, -2, '#8b5c3e', '#5a3d31', '#3b2b27'), 'M-7 -3.2V-8.8H5.4V-3.2Z');
  line(c, brass, 0.7, -7.2, -8.8, 5.6, -8.8);
  for (const x of [-5, -1.8, 1.4]) oval(c, '#ffd67a', x, -6.0, 0.95);
  // Brass smokestack + tiny steam puff
  fill(c, '#443632', 'M-1.5 -8.8H1.5V-13.6H-1.5Z');
  line(c, brass, 0.65, -1.8, -12.6, 1.8, -12.6);
  const puff = (t / (Math.PI * 2)) % 1;
  oval(c, 'rgba(246,248,250,0.62)', -1.5 - puff * 6, -15 - puff * 4, 1.8 + puff * 1.4, 1.2 + puff * 0.9);
  // Rotating side paddlewheel
  c.save();
  c.translate(-1, -1.6);
  c.rotate(t * 2);
  oval(c, '#6b4226', 0, 0, 3.2, 3.2);
  stroke(c, brass, 0.6, 'M-3.1 0H3.1M0 -3.1V3.1M-2.2 -2.2L2.2 2.2M-2.2 2.2L2.2 -2.2');
  c.restore();
}

function astralSkiff(c: Brush, t: number) {
  // Ivory & champagne-gold starlit skiff with floating crystal lantern
  fill(c, shade(c, -10, -6, 10, 0, '#eef6fc', '#cadbf0', '#8ba5c4'),
    'M-11 -3.4Q0 -6.4 11.5 -4.4L8.5 -0.4Q2 1.8 -8 0.4Z');
  stroke(c, '#f3d88c', 0.65, 'M-10.5 -3.3Q0 -5.6 11 -4.2');
  // Floating glowing cyan crystal lantern at bow
  const bob = Math.sin(t) * 0.9;
  oval(c, 'rgba(150,236,255,0.45)', 7.5, -8.2 + bob, 3.0, 3.0);
  fill(c, '#d8fbff', `M7.5 ${-10.6 + bob}L9.0 ${-8.2 + bob}L7.5 ${-5.8 + bob}L6.0 ${-8.2 + bob}Z`);
  // Translucent crescent sail
  fill(c, 'rgba(232, 244, 255, 0.78)', 'M-1 -3.8Q-6 -12.5 1.5 -17.5Q3.8 -10.5 -1 -3.8');
  stroke(c, '#f3d88c', 0.5, 'M-1 -3.8L1.5 -17.5');
}

function alpineLongboat(c: Brush) {
  // Nordic timber shield-lined boat with warm brazier at bow
  for (const x of [-6, -2.5, 1, 4.5]) {
    oval(c, x % 2 === 0 ? '#a84434' : '#3d6375', x, -2.8, 1.45, 1.45);
    oval(c, brass, x, -2.8, 0.45);
  }
  line(c, '#5c3c24', 0.9, -1, -3, -1, -13.5);
  fill(c, '#f2e4c4', 'M-6.2 -12.2H4.2L3.5 -5.4H-5.5Z');
  line(c, '#b84232', 1.2, -5.8, -8.8, 3.8, -8.8);
  oval(c, '#ffba52', 9.2, -5.2, 1.3, 1.5);
}

export function watercraft(
  c: Brush,
  t: number,
  style: VesselStyle | boolean,
  merchant: boolean,
  moving: boolean,
) {
  const wave = Math.sin(t);
  const resolved: VesselStyle = typeof style === 'boolean' ? (style ? 'canal' : 'valley') : style;
  c.rotate(wave * 0.03);
  if (resolved === 'astral' && !merchant) {
    oval(c, '#1c373c52', 0, 0.9, 11.5, 1.9);
    astralSkiff(c, t);
    return;
  }
  if (resolved === 'modern' && !merchant) {
    oval(c, '#1c373c50', 0, 0.9, 12.2, 2.0);
    modernCanalCruise(c);
    return;
  }
  hull(c, moving, wave);
  if (resolved === 'canal') junk(c);
  else if (resolved === 'foundry' && !merchant) steamWheelBoat(c, t);
  else if (resolved === 'alpine' && !merchant) alpineLongboat(c);
  else rig(c, wave, merchant);
}

export function drawMerchantShip(ctx: Brush, ship: MerchantShip, sx: number, sy: number, scale: number, elapsed: number) {
  const moving = ship.state !== 'docked';
  const phase = elapsed*2.11;
  stamp(ctx,sx,sy+Math.sin(phase)*.72*scale,scale*1.21,ship.state === 'departing' ? -1 : 1,
    'merchant'+moving,[21,29,41,35],10,phase,(c,t)=>watercraft(c,t,false,true,moving));
}

function balloon(c: Brush, color: string, accent: string) {
  for (const x of [-4,-2,2,4]) line(c,rope,.43,x,7.5,x*.77,13);
  fill(c,cloth(c,color,11),'M-3.1 9C-6 4 -12.8 1 -10 -7C-7.12 -16 7.62 -16 10 -7C12.71 1 6 4 3.1 9Z');
  fill(c,cloth(c,accent,9),'M-1.58 9C-10.86 -3 -9 -10.38 -.23 -13.77Q-5 -8 -.41 9M1 9Q5.6 -9 .51 -13.73Q14 -9.16 1.82 9Z');
  fill(c,shade(c,-6,-12,2,9,'#fff7d685','#f7d28e00','#4825206b'),'M-3.1 9C-6 4 -12.8 1 -10 -7C-7.12 -16 7.62 -16 10 -7C12.71 1 6 4 3.1 9Z');
  stroke(c,'#ffe2a7',.41,'M-10.12 -4Q-6.92 .54 -5.11 -2.37Q0 2.42 5.56 -2.35Q8.5 -.04 10 -4');
  for (const x of [-5.23,5.54]) oval(c,brass,x,-2.27,.61);
  line(c,rope,1.13,-2.78,8.69,2.74,8.69);
  oval(c,'#ffe087',0,10.37,.8,1.41);
  fill(c,cloth(c,'#ae6c33'),'M-3.83 12H3.83L2.94 16H-2.91Z');
  line(c,'#643118',.73,-3.59,12.44,3.61,12.44);
  line(c,brass,.47,-3.41,13.49,3.42,13.49);
  line(c,rope,.34,-2.23,12.44,-1.99,15.9);
  line(c,rope,.34,2.23,12.44,1.99,15.9);
}

function dirigible(c: Brush, color: string, accent: string, t: number) {
  fill(c,cloth(c,color,18),'M-18 -1L-19 -9L-15 -8.68L-10 -4L-14 5L-20 7Z');
  line(c,brass,.44,-18.44,-7.51,-17.99,-3.83);
  for (const x of [-9,-5,4,8]) line(c,rope,.41,x,5,x*.75,11);
  fill(c,shade(c,0,-8,0,8,tone(accent,.46),accent,tone(accent,-.27),tone(accent,-.62)),
    'M-19 -.49Q-12 -8.43 2 -8C23 -8.11 23 8 2 8Q-13 8 -19 -.49');
  fill(c,color,'M-19 -.39Q-4 -2.87 17.56 -.58Q3 2.21 -19 -.39');
  for (let x=-12;x<=12;x+=4) {
    const h = 7.84-.019*x*x;
    stroke(c,'#653c2d96',.39,`M${x} -${h}q${x*.29} ${h} 0 ${h*2}`);
  }
  stroke(c,'#fff5ccb0',.39,'M-15.7 -2.49Q.17 -6.76 15.5 -2.76');
  line(c,'#e7b168',.48,-17,0,17,0);
  oval(c,brass,17.47,-.12,.91,1.54);
  fill(c,shade(c,-7,10,8,12,'#8c4e1e','#bd7232','#603928'),'M-9 10.05L8.35 9.48Q7.68 14.3 1.55 14.34L-6 14Z');
  line(c,'#362820',.73,-8.42,10.04,8.23,9.57);
  for (let i=-5;i<6;i+=2.5) oval(c,'#ffe093',i,11.78,.7,.91);
  line(c,brass,.71,-7.81,12.07,-10.6,12.07);
  c.translate(-10.6,12.07);
  c.rotate(t);
  oval(c,rope,0,0,.58,3.3);
  oval(c,brass,0,0,.66);
}

export function drawSkyCraft(ctx: Brush, craft: SkyCraft, sx: number, sy: number, scale: number, elapsed: number) {
  const airship = craft.kind === 'airship';
  const dir = airship && Math.sin(craft.angle)+.72*Math.cos(craft.angle)>0 ? -1 : 1;
  stamp(ctx,sx,sy+Math.sin(elapsed*1.77+craft.angle)*2*scale,scale*1.11,dir,
    craft.kind+craft.color+craft.accent,airship ? [22,12,44,30] : [13,16,26,35],
    airship ? 8 : 1,elapsed*9,
    (c,t)=>airship ? dirigible(c,craft.color,craft.accent,t) : balloon(c,craft.color,craft.accent));
}

export function drawFestivalBalloon(ctx: Brush, x: number, y: number, scale: number, color: string) {
  stamp(ctx,x,y,scale,1,'festival'+color,[13,16,26,35],1,0,
    c => balloon(c,color,'#f4dfb2'));
}
