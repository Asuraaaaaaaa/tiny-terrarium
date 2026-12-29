import type { Villager } from '../world/types';
import { CYCLE, fill, line, oval, selection, shade, shadow, stamp, stroke, tone, type Brush } from './actorPaint';
import { handProp, parasol, propFor, type Prop } from './actorProps';
import { coat, portrait, type Wedding } from './actorWardrobe';

const umbrellas = ['#ba4f3f','#dea244','#458792','#b6626f','#55855d'];

// A two-link limb with the end fixed to a target. Knees point forwards,
// elbows backwards. The small out-of-plane offset keeps the legs distinct.
function bend(ax: number, ay: number, bx: number, by: number, length: number, side: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const d2 = dx * dx + dy * dy;
  const k = side * Math.sqrt(Math.max(0, length * length / Math.max(d2, .1) - .25));
  return { x: (ax + bx) * .5 + dy * k, y: (ay + by) * .5 - dx * k };
}

function leg(c: Brush, hip: number, phase: number, near: boolean, speed: number, trouser: string, skating: boolean) {
  const side = near ? 1 : -1;
  const lift = Math.max(0, Math.sin(phase));
  const hipX = -.73 * side;
  // Linear stance, then a lifted return arc with a rolling toe.
  const stride = phase > Math.PI ? 3 - 2 * phase / Math.PI : -Math.cos(phase);
  const ankleX = -side * (speed ? .63 : 1.37) + stride * speed;
  const ankleY = -1.15 - (near ? 0 : .64) - (skating ? 0 : lift * speed * .52);
  const knee = bend(hipX, hip, ankleX, ankleY, 5.18, .74);
  const boot = near ? '#5e3929' : '#32262a';
  const color = near ? trouser : tone(trouser,-.57);
  line(c,color,2.55,hipX,hip,knee.x,knee.y);
  line(c,color,1.95,knee.x,knee.y,ankleX,ankleY);
  if (near) {
    line(c,tone(trouser,.28),.42,hipX-1,hip,knee.x-.89,knee.y);
    line(c,'#2d242885',.44,knee.x-.91,knee.y-.89,knee.x+.6,knee.y-.58);
  }
  const topX = knee.x * .8 + ankleX * .2;
  const topY = knee.y * .8 + ankleY * .2;
  line(c,boot,1.89,topX,topY,ankleX,ankleY);
  line(c,near ? '#aa764c' : '#604433',.68,topX-.92,topY,topX+.95,topY+.12);
  line(c,'#dfad6d7d',.31,topX-.61,topY+.5,ankleX-.57,ankleY);
  c.save();
  c.translate(ankleX, ankleY);
  c.rotate(speed ? -Math.sin(phase * 2) * .17 + lift * .23 : 0);
  fill(c, boot, 'M-.89 -.39H.58Q.69 .28 1.61 .21Q2.21 .21 2.17 .95H-.96Z');
  line(c,'#211a19',.42,-.8,.96,1.97,.96);
  if (skating) line(c,'#cef3fc',.42,-1,.99,2.62,.89,3,.39);
  c.restore();
}

function sleeve(c: Brush, x: number, y: number, handX: number, handY: number, fabric: string, skin: string, near: boolean) {
  const elbow = bend(x,y,handX,handY,4.44,-.9);
  line(c,near ? fabric : tone(fabric,-.45),2.21,x,y,elbow.x,elbow.y);
  line(c,near ? skin : tone(skin,-.25),1.29,elbow.x,elbow.y,handX,handY);
  line(c,tone(fabric,-.21),2.23,elbow.x,elbow.y,elbow.x*.82+handX*.18,elbow.y*.82+handY*.18);
  if (near) {
    line(c, tone(fabric,.52),.58,x-.81,y-.45,elbow.x-.8,elbow.y);
    line(c, '#fff2d7a1',.39,elbow.x-.86,elbow.y+.41,elbow.x+.86,elbow.y-.18);
    line(c, '#563620',1.61,elbow.x*.22+handX*.78,elbow.y*.22+handY*.78,elbow.x*.18+handX*.82,elbow.y*.18+handY*.82);
  }
  oval(c,skin,handX,handY,.81,.91);
}

function wrist(kind: Prop, wave: number, shoulder: number, sy: number, swing: number, v: Villager, working: boolean) {
  switch (kind) {
    case 'stargazing': return [shoulder+4,sy-2.31];
    case 'painting': return [4,sy+3.88];
    case 'music': return [shoulder+2.9,sy+5.81];
    case 'gardening':
    case 'bucket': return [shoulder+4.51,sy+5.22];
    case 'lilies':
    case 'roses':
    case 'flask':
    case 'book':
    case 'torch':
    case 'letter':
    case 'fishing': return [shoulder+4.79,sy+3.78+.47*wave];
    case 'baking':
    case 'cargo': return [shoulder+4.16,sy+6.19];
    case 'cane': return [4.7+swing*.31,-10.57];
    case 'axe':
    case 'hammer':
    case 'hoe':
    case 'pick':
    case 'wrench': return working ? [shoulder+4.37+wave,sy+2.72+3.78*wave] : [shoulder+3.72-swing*.45,sy+5.67];
    case 'none':
      if (v.task === 'celebrate') return [shoulder+4.69,sy-4.67+1.4*wave];
      if (v.task === 'pet_care') return [shoulder+5.2+wave*0.9,sy+8.2+Math.abs(wave)*0.5];
      if (v.task === 'socialize' || v.task === 'warm' || v.task === 'attend_ceremony') return [shoulder+4.31,sy+3.8+wave];
      if (v.task === 'rest_sick') return [shoulder+1.58,sy+2.54];
      // Occasional cozy stretch during quiet idle moments!
      if (v.task === 'idle' && !working && (v.name.charCodeAt(0) % 4 === 0)) {
        return [shoulder + 3.4, sy - 2.6 + wave * 1.1];
      }
      return [shoulder+.11-swing,sy+8.54-Math.abs(swing)*.43];
  }
}

function figure(c: Brush, v: Villager, wedding: Wedding, rain: boolean, tool: Prop, t: number, walking: boolean, running: boolean, seed: number) {
  const { stage, task, appearance } = v;
  const wave = Math.sin(t);
  const stride = running ? 4.9 : walking ? 3.73 : 0;
  const mourning = task === 'mourn' || task === 'rest_sick';
  const petting = !walking && task === 'pet_care';
  const working = !walking && (task === 'respond' || task === 'build' || task === 'gather' || task === 'farm' || task === 'pet_care');
  const bow = petting ? .66 + wave * .12 : working ? .48 + wave*.28 : mourning ? .31 : stage === 'elder' ? .23 : running ? .25 : walking ? .11 : .03;
  const bendY = petting ? 3.2 : working ? 1.32 + wave : 0;
  const hip = -11.43 + (walking ? .51*Math.cos(t*2) : 0) + bendY;
  const sx = Math.sin(bow) * 7.52;
  const sy = hip - Math.cos(bow) * 7.35 - (walking ? 0 : wave*.19);
  const swing = walking ? -stride * Math.cos(t) : .28 * wave;
  const bride = wedding === 'bride';
  const groom = wedding === 'groom';
  const fabric = bride ? '#fff4e6' : groom ? '#2b3547' : v.tunicColor;
  const sleeves = wedding === 'none' && ['apron','vest','overalls'].includes(appearance.outfitStyle) ? '#f3dfbd' : fabric;
  const trouser = groom ? '#252738' : appearance.outfitStyle === 'overalls' ? '#3e5363' : '#634b37';
  shadow(c,6.1);
  if (task === 'celebrate' && !walking) c.translate(0,-Math.max(0,wave)*2.01);
  leg(c,hip,(t+Math.PI)%CYCLE,false,stride,trouser,task === 'skate');
  leg(c,hip,t,true,stride,trouser,task === 'skate');

  const [hx,hy] = wrist(tool,wave,sx,sy,swing,v,working);
  const holding = tool === 'cargo' || tool === 'baking' || tool === 'book' || tool === 'lilies' || tool === 'roses';
  const farX = rain ? 4.48 : holding ? hx+1.26 : task === 'celebrate' ? sx-3.77 : sx+1.32+swing;
  const farY = rain ? -12 : holding ? hy-.54 : task === 'celebrate' ? sy-3.65+wave : sy+8.31-.48*Math.abs(swing);
  sleeve(c,sx+1.28,sy,farX,farY,sleeves,v.skinColor,false);
  if (rain) {
    c.save();
    c.translate(farX,farY);
    parasol(c,umbrellas[seed % umbrellas.length]);
    c.restore();
  }
  c.save();
  c.translate(sx,sy);
  c.rotate(bow);
  c.scale(.93+(seed%6)*.035,1);
  coat(c,v,wedding,fabric,wave,bow);
  c.restore();

  c.save();
  c.translate(sx+Math.sin(bow)*2.62,sy-3.27+Math.abs(bow)*.7);
  c.rotate(mourning ? .52 : tool === 'stargazing' ? -.34 : working || tool === 'book' ? .26 : .02*wave);
  if (stage === 'child') c.scale(1.14,1.13);
  portrait(c,v,wedding,wave,mourning);
  c.restore();

  const angle = working ? 1.18+1.47*wave : .29+.12*wave;
  c.save();
  c.translate(hx,hy);
  handProp(c,tool,v,hy,wave,angle);
  c.restore();
  sleeve(c,sx-1.56,sy+.19,hx,hy+(tool === 'music' ? .8*wave : 0),sleeves,v.skinColor,true);

  const mark = rain ? -37 : -29;
  if (v.illness !== 'none') {
    c.strokeStyle = v.illness === 'injured' ? '#ef7150' : '#7edcc6';
    c.lineWidth = .97;
    c.beginPath();
    c.ellipse(0, mark, 3.75, 1.37, 0, 0, CYCLE);
    c.stroke();
  } else if (v.skillXp >= 100) {
    c.translate(0,mark);
    fill(c,shade(c,-1,-1,1,1,'#fffbc0','#eba339'),'M0 -2.24L.64 -.56L2 0L.64 .52L0 2.25L-.68 .52L-2 0L-.72 -.54Z');
    stroke(c,'#81562e',.19,'M-2 0L-.68 .52L0 2.25L.64 .52L2 0');
  }
}

export function drawVillager(
  ctx: Brush, v: Villager, sx: number, sy: number, scale: number, isSelected: boolean,
  isRaining = false, weddingRole: Wedding = 'none',
) {
  const a = v.appearance;
  const walking = v.path.length > 0;
  const running = walking && (v.task === 'flee' || v.task === 'chase_beast' || v.task === 'extinguish');
  const rain = isRaining && v.task !== 'rest_sick';
  const tool = propFor(v,weddingRole,walking);
  const seed = v.name.charCodeAt(0) + v.name.charCodeAt(v.name.length-1);
  const s = scale * (v.stage === 'child' ? .71 : v.stage === 'elder' ? .96 : .98 + (seed%5)*.009);
  const key = ['v',seed,v.stage,v.role,v.task,walking,tool,v.carrying?.type,v.illness,v.skillXp>=100,
    v.tunicColor,v.skinColor,v.hairColor,a.hairStyle,a.outfitStyle,a.accessory,a.accentColor,a.blush,rain,weddingRole].join('|');
  if (isSelected) selection(ctx,sx,sy,scale,8.7);
  const tempo = running ? 2.1 : walking ? (v.stage === 'elder' ? 1.19 : 1.67) : v.task === 'idle' ? .68 : 1.7;
  const top = rain ? 42 : 35;
  const width = tool === 'fishing' || tool === 'hoe' || tool === 'pick' || tool === 'axe' || tool === 'hammer' ? 36 : 29;
  stamp(ctx,sx,sy,s,v.facing,key,[12,top,width,top+4],v.task === 'idle' && !walking ? 6 : 12,v.animPhase*tempo,
    (c,t) => figure(c,v,weddingRole,rain,tool,t,walking,running,seed),isSelected);
}
