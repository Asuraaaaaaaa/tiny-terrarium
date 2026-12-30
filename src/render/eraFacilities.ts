import type { Building, EraId, WorldState } from '../world/types';
import { buildingEra } from '../world/evolution';
import { cloth, fill, line, oval, shade, stroke, type Brush } from './actorPaint';
import { getSprite, paint } from './illustrations';

const iron = '#403e41', timber = '#77452a', brass = '#efb958', jade = '#a2f4ec';
const props = (c: Brush, i: number, x: number, y: number, width: number) => {
  const sprite = getSprite('props',i);
  if (sprite) paint(c,sprite,x,y,width);
};

function gear(c: Brush, x: number, y: number, radius: number, sky: boolean) {
  const trim = sky ? jade : brass;
  c.save();
  c.translate(x,y);
  c.scale(.82,1);
  oval(c,iron,0,0,radius);
  for (let i=0;i<6;i++) {
    c.rotate(Math.PI/3);
    line(c,trim,1.18,0,0,0,radius+.5);
  }
  oval(c,trim,0,0,radius*.72);
  oval(c,iron,0,0,radius*.55);
  oval(c,sky ? '#f4ffff' : '#fadb9a',0,0,radius*.23);
  c.restore();
}

function crystal(c: Brush, x: number, y: number, size: number) {
  c.save();
  c.translate(x,y);
  c.scale(size,size);
  const light = c.createRadialGradient(0,0,0,0,0,7);
  light.addColorStop(0,'#b4ffffd9');
  light.addColorStop(1,'#5bdbff00');
  oval(c,light,0,0,7);
  fill(c,shade(c,-2,0,2,0,'#277995','#ecffff','#7ae4ed','#397ea8'),'M0 -5L2.28 -1L0 3L-2.28 -1Z');
  stroke(c,'#fff5bf',.46,'M0 -5L2.28 -1L0 3L-2.28 -1Z');
  c.restore();
}

function field(c: Brush, era: EraId, snow: boolean) {
  if (era === 1) {
    if (!snow) props(c,13,-14,-1,13);
    return;
  }
  if (era === 2) {
    props(c,6,-12,1,26);
    return;
  }
  if (!snow) {
    line(c,'#835f38',3,-23,-8,-5,1,22,-10);
    line(c,'#8bd2da',1.78,-23,-8,-5,1,22,-10);
    if (era >= 4) props(c,14,-16,-2,14);
  }
  if (era === 5 || era === 7) {
    // A lean-to glasshouse. Leave half of the original crop visible.
    c.save();
    c.translate(3,-6);
    const glass = shade(c,0,-18,4,0,'#d6fff5df','#8ecbceb5','#4f999587');
    fill(c,glass,'M-12 -2V-12L-4 -19L14 -26L19 -18V-10L-1 1Z');
    stroke(c,'#4f665a',1.25,'M-12 -2V-12L-4 -19L14 -26L19 -18V-10L-1 1Z');
    stroke(c,'#fff1bd',.84,'M-12 -12L-1 -9L19 -18M-1 1V-9L-4 -19M5 -2V-12L2 -21M12 -6V-15L9 -24');
    stroke(c,'#e4ffff',1.36,'M-4 -18L13 -25M-9 -12L-5 -16');
    if (snow) stroke(c,'#effaff',2.6,'M-12 -13L-4 -19L14 -26');
    c.restore();
  }
  if (era >= 6) {
    line(c,iron,2,-16,-6,-16,-15,1,-22);
    line(c,era === 7 ? jade : brass,1,-16,-6,-16,-15,1,-22);
    gear(c,-16,-8,5,era === 7);
    if (!snow) stroke(c,'#a4f4ff',.85,'M0 -21Q10 -23 12 -13M0 -21Q6 -18 6 -11');
  }
  if (era === 7) {
    crystal(c,16,-34,1.15);
    fill(c,cloth(c,'#605779'),'M-25 -27L-8 -27L-16 -18Z');
    oval(c,'#77b494',-16,-27,8.9,3.1);
    if (!snow) props(c,14,-16,-27,16);
    else oval(c,'#eefaff',-16,-27,8,2.6);
    crystal(c,-17,-20,.6);
  }
}

function hoist(c: Brush, sky: boolean) {
  line(c,iron,2.7,0,0,0,-23,-13,-28);
  line(c,'#ce883b',1.2,-.45,0,-.45,-23,-13,-28);
  line(c,timber,1.95,0,-13,-11,-27);
  line(c,iron,.71,-12.5,-27,-12.5,-15);
  gear(c,0,-16,3.2,sky);
  if (sky) crystal(c,-12.5,-12,1.2);
  else props(c,10,-12,-9,10);
}

// A roofed loading bay on land, an open signal mast on the water.
function tradePost(c: Brush, era: EraId, dock: boolean, snow: boolean) {
  const dye = era === 4 ? '#b3452e' : '#277374';
  const peak = dock ? -33 : -21;
  line(c,timber,1.75,0,0,0,peak);
  line(c,'#efb871',.53,-.4,0,-.4,peak);
  if (dock) {
    line(c,timber,1.25,-8,-26,4,-29);
    fill(c,cloth(c,dye,6),'M-1 -32Q3 -35 10 -31L6 -30L9 -27L-1 -28Z');
    stroke(c,'#fff1ac',.65,'M0 -31L5 -30');
    stroke(c,'#aa7849',.54,'M-8 -26L-1 -17L4 -29');
  } else {
    line(c,timber,1.48,-13,2,-13,-15,0,-20);
    fill(c,cloth(c,snow ? '#f9fbfb' : dye,12),'M-15 -15L-3 -22L5 -18L-8 -11Z');
    stroke(c,'#fce4a3',.88,'M-15 -15L-8 -11L5 -18M-12 -16L-5 -13M-6 -20L1 -16');
  }
  const x = dock ? -8 : -12, y = dock ? -22 : -10;
  line(c,iron,.68,x,y-5,x,y+3);
  oval(c,cloth(c,era === 4 ? '#ed702e' : '#f2be48',2),x,y,2.55,3.09);
  line(c,'#fff7aa',.84,x-.8,y-1.65,x-.8,y+1.54);
  if (!dock) props(c,10,-8,1,15);
}

function awning(c: Brush, era: EraId) {
  const edge = era === 7 ? jade : '#f6dea0';
  const dye = era === 7 ? '#3b7188' : era === 6 ? '#394d50' : era === 5 ? '#277374' : '#b7492e';
  line(c,timber,1.5,-16,-1,-16,-14,10,-9,10,4);
  fill(c,cloth(c,dye,14),'M-18 -16L3 -24L17 -19L9 -10Z');
  line(c,edge,1.2,-18,-16,9,-10,17,-19);
  for (let j=0; j<6; j++) {
    const x=-16+4.42*j, y=-15+j;
    oval(c,j%2 ? dye : edge,x,y,2.58,1.92);
  }
  if (era === 7) crystal(c,-14,-9,.69);
}

// Ground-anchored extensions share the sprite's scale, depth and cached layer.
// No new cells or navigation obstacles are introduced.
export function drawFacility(c: Brush, w: WorldState, b: Building, width: number, height: number, snow: boolean) {
  const era = buildingEra(w,b);
  const sky = era === 7, late = era >= 6;
  const side = width*.36;
  const accent = sky ? jade : late ? brass : '#eed6a6';
  switch (b.kind) {
    case 'farm':
      field(c,era,snow);
      break;
    case 'storehouse':
      if (era < 3) props(c,11,side,0,23);
      else if (era === 3) props(c,10,-side,0,20);
      else if (!late) { c.translate(side,-2); tradePost(c,era,false,snow); }
      else { c.translate(side,-2); hoist(c,sky); }
      break;
    case 'dock':
      if (era >= 3) props(c,10,-side,0,17);
      if (late) { c.translate(side,-3); hoist(c,sky); }
      else if (era >= 4) { c.translate(side-3,-6); tradePost(c,era,true,snow); }
      break;
    case 'clinic':
      if (era < 3) props(c,14,-side,1,17);
      if (era >= 5) {
        // The dispensary opens a glazed consulting room beside the main hall.
        c.translate(-side,-1);
        fill(c,shade(c,-8,-11,2,-1,'#89654a','#dfb884','#ac764b'),'M-8 -15H8V-3L1 1L-8 -1Z');
        fill(c,shade(c,0,-11,0,0,'#1b3a38','#388579','#225e50'),'M-7 -13L1 -11V0L-7 -2Z');
        fill(c,shade(c,1,-9,7,-4,'#305252','#a6e3cc','#395359'),'M2 -11L7 -13V-4L2 -1Z');
        stroke(c,timber,.66,'M4 -11V-2M2 -6L7 -8M-8 -1L1 1L8 -3');
        fill(c,cloth(c,snow ? '#e6f4ff' : '#387869',9),'M-10 -12L-5 -19L4 -23L10 -13L1 -10Z');
        stroke(c,'#234f4a',1.08,'M-10 -12L-5 -19L4 -23L10 -13L1 -10Z');
        stroke(c,'#fff3bd',.88,'M-10 -12L1 -10L10 -13M1 -10L-5 -19M-5 -19L4 -23');
        if (!snow) props(c,14,-8,1,9);
        line(c,'#fff8df',2,-6,-7,0,-7);
        line(c,'#fff8df',2,-3,-10,-3,-4);
        if (late) gear(c,4,-5.5,2.86,sky);
        if (sky) crystal(c,-1,-25,.97);
      }
      break;
    case 'market':
      if (era >= 4) { c.translate(0,-1); awning(c,era); }
      if (late) gear(c,11,-6,3,sky);
      break;
    case 'watchtower':
      if (era >= 3) {
        line(c,iron,1.41,0,-height*.84,0,-height-6);
        fill(c,cloth(c,'#bc4833'),'M0 '+(-height-6)+'l9 2.25l-9 3Z');
        if (era >= 4) {
          line(c,timber,1.2,-10,-height*.67,9,-height*.67);
          for (const x of [-9,9]) {
            line(c,iron,.69,x,-height*.67,x,-height*.67+6);
            oval(c,cloth(c,sky ? jade : '#f58932',2),x,-height*.67+4,1.75,2.4);
          }
        }
        if (late) {
          c.translate(0,-height*.66);
          line(c,iron,3,0,0,10,-5);
          line(c,accent,1.35,0,-.54,10,-5.48);
          gear(c,0,0,3.3,sky);
          if (sky) crystal(c,10,-6,.93);
        }
      }
      break;
    case 'lantern':
      if (sky) crystal(c,0,-height*.69,1.13);
      else if (late) gear(c,0,-height*.68,3.38,false);
      else if (era < 3) {
        fill(c,'#ed792d',`M0 ${-height*.58}q-5 -4 1 -12q1 5 3 6q1 4 -4 6`);
        oval(c,'#ffed96',.53,-height*.72,1.4,3);
      }
      break;
    case 'fence':
      if (late) {
        for (let i=0;i<5;i++) {
          const x=i*7-15, y=-7+i*1.55;
          line(c,iron,1.48,x,y,x,y-11);
          oval(c,accent,x,y-11,1.3,1.58);
        }
        line(c,iron,1.1,-15,-15,13,-8.8);
      }
      break;
  }
}
