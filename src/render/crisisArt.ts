import { fill, line, oval, shade, type Brush } from './actorPaint';
import type { Defense, Incident } from '../world/hazards';

// Small additions to surviving buildings. These are baked with the building,
// share its depth and follow it if the player later relocates it.
export function drawDefense(ctx: Brush, d: Defense, x: number, y: number, scale: number) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.lineJoin = 'round';
  oval(ctx, '#271d2045', 1, 1, 9, 3.3);
  if (d === 'levee' || d === 'reserve') {
    for (let i = 0; i < 5; i++) {
      const dx = i < 3 ? i * 6 - 6 : (i - 3.5) * 6;
      const dy = dx * .28 - (i < 3 ? 1 : 4.2);
      oval(ctx, d === 'levee' ? '#786659' : '#a16838', dx,dy,4,2.5,.25);
      oval(ctx, d === 'levee' ? '#d9c4a1' : '#f8c875', dx-.3,dy-1,3.4,1.5,.2);
    }
  } else if (d === 'fire') {
    fill(ctx, '#905b3d','M-7 -6H7V0Q0 5 -7 0Z');
    oval(ctx,'#efc98e',0,-6,7.6,3.4);
    oval(ctx,'#57b9ca',0,-6,6.1,2.2);
    line(ctx,'#e0f9ed',.9,-4,-6,0,-5.4,2,-5.7);
    line(ctx,'#52382d',.9,-7,-3,-2,-1,3,-1,7,-3);
  } else if (d === 'health' || d === 'shelter') {
    fill(ctx,'#d3a06b','M-8 -1L-3 -10H4L8 0 1 2Z');
    fill(ctx,'#f7e2b2','M-9 -1L-4 -11 5 -9 1 2Z');
    fill(ctx,'#6c4636','M3 1L5 -6 7 0Z');
    if (d === 'health') {
      line(ctx,'#41876c',1.8,-5,-4,-1,-4);
      line(ctx,'#41876c',1.8,-3,-6,-3,-2);
    }
  } else {
    line(ctx,'#694328',1.8,-5,1,-5,-12);
    line(ctx,'#bc8856',1.6,-7,-10,6,-10);
    if (d === 'safety') {
      line(ctx,'#8a5736',1.8,5,1,5,-10,-5,0);
    } else {
      fill(ctx,d === 'patrol' ? '#ae5136' : '#277989','M-4 -10H4V-3L0 0 -4 -3Z');
      fill(ctx,'#ffe29a','M0 -9L1.6 -6 0 -3 -1.6 -6Z');
    }
  }
  ctx.restore();
}

function beacon(ctx: Brush, t: number, repair: boolean) {
  const wave = 1.6 * Math.sin(3*t);
  line(ctx,'#724229',1.75,-16,5,-16,-21);
  line(ctx,'#f0c487',.6,-16.5,3,-16.5,-21);
  oval(ctx,'#ffe7ab',-16,-21,1.65);
  ctx.beginPath();
  ctx.moveTo(-16,-20);
  ctx.quadraticCurveTo(-11,-22,-3,-19+wave);
  ctx.lineTo(-6,-15+wave);
  ctx.lineTo(-3,-11+wave);
  ctx.quadraticCurveTo(-10,-14,-16,-11);
  ctx.closePath();
  ctx.fillStyle = repair ? '#348c73' : '#c8492a';
  ctx.fill();
  ctx.lineWidth = .65;
  ctx.strokeStyle = '#ffdc8e';
  ctx.stroke();
  line(ctx,'#fff1c4',1.4,-11,-18,-11,repair?-13:-15);
  if (repair) line(ctx,'#fff1c4',1.4,-13.6,-15.5,-8.4,-15.5);
  else oval(ctx,'#fff1c4',-11,-13.6,.8);
}

export function drawIncident(ctx: Brush, c: Incident, x: number, y: number, scale: number, t: number, bridge: boolean, economy: boolean) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.lineCap = 'round';
  const repair = c.phase === 'rebuilding';
  const count = economy ? 5 : 12;
  if (c.phase === 'warning') {
    const pulse = (t * .58) % 1;
    ctx.beginPath();
    ctx.ellipse(0, 2, 24 + pulse * 13, 11 + pulse * 7, 0, 0, Math.PI*2);
    ctx.strokeStyle = `rgba(255,210,120,${1-pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (repair) {
    // Timber stays and diagonal braces recede as the repair finishes.
    const h = 8 + c.remaining / c.duration * (bridge ? 4 : 18);
    for (const x of [-11, 10, 21]) {
      line(ctx,'#664331',2.6,x,9,x,-h);
      line(ctx,'#f6cd88',.8,x-.65,7,x-.65,-h);
    }
    for (const y of [5, 4-h]) line(ctx,'#be8746',2,-14,y,11,y+2,23,y-2);
    line(ctx,'#835133',2,-11,6,10,6-h,20,3);
    line(ctx,'#efc480',.95,-11,5,10,5-h,20,2);
    oval(ctx,'#ffe39c',12,4-h,2 + Math.sin(5*t),1.3);
  } else if (c.kind === 'flood' || c.kind === 'typhoon') {
    ctx.save();
    const pool = new Path2D('M-38 3Q-44 -2 -29 -5Q-25 -11 -13 -8Q-2 -15 12 -10Q24 -12 28 -6Q44 -5 35 2Q43 7 23 9Q16 16 5 12Q-3 18 -18 11Q-34 13 -30 7Q-34 8 -38 3Z');
    ctx.scale(bridge ? .87 : 1.04, 1 + .08 * Math.sin(t*2));
    ctx.fillStyle = shade(ctx,0,-10,0,15,'#4c93b024','#20678baf','#319ebcac','#b4ebe889');
    ctx.fill(pool);
    ctx.strokeStyle = '#b8ebea8a';
    ctx.lineWidth = .65;
    ctx.stroke(pool);
    ctx.clip(pool);
    for (let i=0;i<count;i++) {
      const dx = (t*13 + 71*i) % 84 - 42;
      const dy = Math.cos(7*i) * 11;
      ctx.beginPath();
      ctx.moveTo(dx-7,dy);
      ctx.bezierCurveTo(dx-2,dy+1, dx-1,dy-2, dx+6,dy-1);
      ctx.strokeStyle = i%2 ? '#baf5f3bb' : '#88d0daaa';
      ctx.lineWidth = .8 + .4 * Math.sin(i+t);
      ctx.stroke();
      const u = (t + i*.37) % 1;
      ctx.beginPath();
      ctx.ellipse(Math.cos(i*17)*32,dy,4*u,1.7*u,0,0,Math.PI*2);
      ctx.strokeStyle = `rgba(238,255,246,${.7*(1-u)})`;
      ctx.lineWidth = .7;
      ctx.stroke();
    }
    ctx.restore();
  } else if (['granary','explosion','wildfire','meteor'].includes(c.kind)) {
    const flame = shade(ctx,0,-24,0,4,'#e9520c50','#ff7722ed','#ffe681');
    for (let i=0;i<count;i++) {
      const u = (i/count + t*.52) % 1;
      const dx = 16*Math.sin(37*i);
      oval(ctx,'#44393761',dx+u*11,-15-u*36,3+u*5,3+u*4);
      oval(ctx,flame,dx,2-7*u,4-2*u,6+u*7,.3*Math.cos(t*4+i));
      oval(ctx,'#fff49c',dx+u,3-32*u,1-u*.7);
    }
  } else if (['quake','drought','collapse'].includes(c.kind)) {
    line(ctx,'#513025',2.3,-14,5,1,1,5,7,22,3,28,6);
    for (let i=0;i<count;i++) {
      const dx = 24*Math.sin(i*4), dy = 6+4*Math.cos(i*3);
      oval(ctx,'#886147',dx,dy,4,2.6,dx);
      oval(ctx,'#dcb88e',dx-.7,dy-1.5,3,1.4,dx);
    }
  } else if (c.kind === 'locust' || c.kind === 'blizzard') {
    for (let i=0;i<count*2;i++) {
      const dx = ((i*19 + 24*t) % 58) - 28;
      const dy = 6 - i*37 % 32 + 4*Math.cos(i + t*3);
      oval(ctx,c.kind === 'locust'?'#53442f':'#fff',dx,dy,1.9,.85,-.68);
    }
  } else if (c.kind === 'epidemic') {
    drawDefense(ctx,'health',12,6,1.55);
  } else {
    line(ctx,'#623928',2.5,-8,6,-8,-3,12,-1,12,8);
    line(ctx,'#d29349',4,-10,-2,14,0);
    for (let j=-9;j<12;j+=6) line(ctx,'#fff1c4',2,j,0,j+3,-3);
  }
  beacon(ctx, t, repair);
  ctx.restore();
}
