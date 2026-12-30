import type { EraId, Wildlife } from '../world/types';
import { chicken, deer, duckFlock, heron, koi, livestock, sheep, squirrel } from './actorFauna';
import { CYCLE, fill, line, oval, stamp, tone, type Brush } from './actorPaint';
import { type VesselStyle, watercraft } from './actorVessels';

export { drawPet, drawWildBeast } from './actorFauna';
export { drawMerchantShip, drawSkyCraft } from './actorVessels';
export { drawVillager } from './actorVillager';

function bird(c: Brush, color: string, t: number) {
  const lift = -Math.sin(t)*4.7;
  const tip = lift - Math.cos(t)*1.42;
  // Project the far wing ahead of the near one, with a trailing wrist.
  fill(c,tone(color,-.36),`M-.6 -.28Q3 ${lift*.61-1} 6 ${tip}L3.58 ${tip+1}L-.92 .4Z`);
  fill(c,color,'M-1.42 -.64L-5 -1L-3.76 -.09L-4.97 .8L-1.3 .37Q1.31 1.81 3 -.07L4.9 -.52L3 -1Q2.33 -1.82 1.3 -.9Z');
  fill(c,color,`M1 0Q-.5 ${lift*.85-.91} -5.2 ${tip-.4}L-3.26 ${tip+.96}L-3.7 ${tip+1.02}Q-2.96 ${lift*.42+1.54} -.61 .6Z`);
  line(c,tone(color,.32),.39,-.46,-.35,-2.36,lift*.71-.49,-4.87,tip-.36);
}

function butterfly(c: Brush, color: string, t: number) {
  c.scale(.24+.76*Math.abs(Math.sin(t)),1);
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    fill(c,tone(color,-.51),'M0 0Q1 -3 4 -2.88Q4.7 -.57 2.35 .04Q3.1 2.72 .91 2L0 .5Z');
    fill(c,color,'M.22 -.06Q1 -2 3.61 -2.56Q3.47 -.35 1.73 -.12L.41 .31Z');
    oval(c,color,1.34,.87,.91,.83,.19);
    oval(c,'#fff7da',2.75,-1.3,.33);
    c.restore();
  }
  line(c,'#382826',.47,0,-.86,0,1.33);
}

function glow(c: Brush) {
  const grad = c.createRadialGradient(0,0,0,0,0,7);
  grad.addColorStop(0,'#fffcc7');
  grad.addColorStop(.17,'#efff86c4');
  grad.addColorStop(.52,'#d5ee6042');
  grad.addColorStop(1,'#ddff7100');
  oval(c,grad,0,0,7);
  oval(c,'#ffffd1',0,0,.79);
}

export function drawWildlife(
  ctx: Brush,
  w: Wildlife,
  sx: number,
  sy: number,
  scale: number,
  nightFactor: number,
  boatStyle: VesselStyle | boolean = false,
  era: EraId = 1,
) {
  const dir = w.vx < w.vy ? -1 : 1;
  const resolvedBoat: VesselStyle = typeof boatStyle === 'boolean' ? (boatStyle ? 'canal' : 'valley') : boatStyle;
  switch (w.kind) {
    case 'bird':
      if (nightFactor > .7) return;
      stamp(ctx,sx,sy,scale,dir,'bird'+w.color,[8,8,16,16],12,w.phase*4.5,(c,t)=>bird(c,w.color,t));
      break;
    case 'butterfly':
      if (nightFactor > .5) return;
      stamp(ctx,sx,sy,scale,dir,'butterfly'+w.color,[6,4,12,8],12,w.phase*5.6,(c,t)=>butterfly(c,w.color,t));
      break;
    case 'firefly': {
      if (nightFactor < .22) return;
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha *= (.35+.65*Math.abs(Math.sin(w.phase*1.4)))*nightFactor;
      stamp(ctx,sx,sy,scale,1,'glow',[8,8,16,16],1,0,glow);
      ctx.globalAlpha = alpha;
      break;
    }
    case 'ox':
    case 'horse': {
      const still = Math.abs(w.vx)+Math.abs(w.vy) < .07;
      stamp(ctx,sx,sy,scale,dir,w.kind+still,[11,19,26,23],10,w.phase,(c,t)=>livestock(c,t,w.kind === 'horse',still));
      break;
    }
    case 'sheep': {
      const still = Math.abs(w.vx)+Math.abs(w.vy) < .07;
      stamp(ctx,sx,sy,scale,dir,'sheep'+still,[8,13,19,17],16,w.phase*.88,(c,t)=>sheep(c,t,still));
      break;
    }
    case 'boat':
      stamp(ctx,sx,sy+Math.sin(w.phase*2)*.63*scale,scale*(resolvedBoat === 'canal' || resolvedBoat === 'foundry' ? .94 : .84),dir,
        'boat|'+resolvedBoat,[21,22,38,28],10,w.phase*2%CYCLE,(c,t)=>watercraft(c,t,resolvedBoat,false,true));
      break;
    case 'duck':
      stamp(ctx, sx, sy, scale * 0.92, dir, 'duck_flock', [12, 7, 22, 12], 8, w.phase * 1.4, (c, t) => duckFlock(c, t));
      break;
    case 'deer': {
      const alert = Math.hypot(w.vx, w.vy) > 0.75;
      stamp(ctx, sx, sy, scale * 0.96, dir, 'deer|' + alert + (era === 7), [10, 20, 22, 23], 12, w.phase * (alert ? 2.1 : 0.9), (c, t) => deer(c, t, alert, era === 7));
      break;
    }
    case 'koi':
      stamp(ctx, sx, sy, scale * 0.85, dir, 'koi|' + w.color, [9, 5, 16, 10], 8, w.phase * 1.8, (c, t) => koi(c, t, w.color));
      break;
    case 'chicken':
      stamp(ctx, sx, sy, scale * 0.92, dir, 'chicken|' + w.color, [6, 8, 13, 11], 8, w.phase * 1.7, (c, t) => chicken(c, t, w.color));
      break;
    case 'squirrel':
      stamp(ctx, sx, sy, scale * 0.88, dir, 'squirrel', [8, 11, 14, 13], 8, w.phase * 2.6, (c, t) => squirrel(c, t));
      break;
    case 'heron':
      stamp(ctx, sx, sy, scale * 0.95, dir, 'heron', [8, 17, 17, 20], 8, w.phase * 0.9, (c, t) => heron(c, t));
      break;
  }
}
