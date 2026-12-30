import type { EraId, Pet, PetCoat, WildBeast } from '../world/types';
import { cloth, fill, line, oval, selection, shade, shadow, stamp, stroke, tone, type Brush } from './actorPaint';

const cream = '#fff1d7';
const dark = '#2e2726';
const fur: Record<PetCoat, [string, string]> = {
  orange_tabby: ['#d98736','#9d4820'], calico: ['#faf2d9','#392c29'],
  tuxedo: ['#303039','#19171c'], cream_cat: ['#f1ddbe','#896357'],
  shiba: ['#cd7836','#964521'], corgi: ['#df8d40','#93441d'],
  golden: ['#e6b25c','#aa6529'], spotted_dog: ['#faf0da','#44352b'],
};

// Forelegs break back at the elbow, hind legs fold forward at the stifle
// and back again at the hock. Diagonal pairs take weight together.
function legs(c: Brush, far: boolean, phase: number, stride: number, height: number, color: string, paw: string) {
  const side = far ? -1 : 1;
  for (const front of [-1,1]) {
    const step = side * front;
    const root = 3.14 * front - .44 * side;
    const x = root + Math.cos(phase) * stride * step;
    const y = -.39 - (far ? .38 : 0) - Math.max(0,step * Math.sin(phase)) * stride * .61;
    const joint = (x + root) * .5 - front * .82;
    const coat = far ? tone(color,-.47) : color;
    line(c,coat,1.73,root,-height,joint,-height*.56);
    line(c,coat,1.04,joint,-height*.56,x-.39*front,-height*.28,x,y);
    if (!far) {
      line(c,tone(color,.21),.3,root-.61,-height-.27,joint-.6,-height*.56);
      line(c,tone(color,-.19),.31,joint+.4,-height*.56,x-.39*front+.33,-height*.28);
    }
    line(c,far ? tone(paw,-.46) : paw,.82,x-.05,y-.24,x+.56,y);
  }
}

function earsAndMuzzle(c: Brush, p: Pet, asleep: boolean) {
  const [body, patch] = fur[p.coat];
  const cat = p.species === 'cat';
  const pointed = cat || p.coat === 'shiba' || p.coat === 'corgi';
  const ear = p.coat === 'corgi' ? 3.5 : cat ? 2.75 : 2.98;
  if (pointed) {
    fill(c, patch,`M-.6 -.91L.96 -${ear}L1.39 -.8Z`);
    fill(c, patch,`M-1.84 -.65L-2.22 -${ear}L.07 -1.52Z`);
    fill(c,'#f2a57c',`M-1.59 -1L-1.96 -${ear-.51}L-.5 -1.46Z`);
  }
  fill(c,cloth(c,body,2), 'M-1.98 -.37Q-1.46 -2.15 .5 -1.74Q2 -1.51 2 .2Q1.77 1.81 -.1 1.78Q-2.07 1.3 -1.98 -.37');
  if (p.coat === 'cream_cat' || p.coat === 'calico' || p.coat === 'spotted_dog') {
    oval(c,patch,.7,-.29,1.14,1,.33);
  }
  if (!pointed) {
    fill(c,cloth(c,patch,1.82),'M-.21 -1.49Q-2.66 -2 -2.31 1.72Q-1.06 2.5 -.67 .87Z');
    line(c,'#e4b16596',.28,-1.65,-.7,-1.89,1.08);
  }
  if (cat) {
    oval(c,cream,1.22,.78,1.08,.67,-.25);
    line(c,'#fff1decc',.14,1.86,.82,.21,.98);
    line(c,'#fff1decc',.14,1.73,.85,.38,1.58);
  } else {
    fill(c,cream,'M-.32 1.37L1 .17L3.15 .05Q3.02 1.86 1.03 1.65L0 2.1Z');
    if (p.state === 'bark_beast' || p.state === 'play') {
      line(c,dark,.46,1.51,1.06,2.74,1.35);
      oval(c,'#dc7969',2.35,1.67,.34,.63);
    }
  }
  oval(c,cat ? '#9d5943' : dark,cat ? 2.06 : 2.94,.22,.44,.33);
  if (asleep) stroke(c,dark,.21,'M.62 .06Q1 .39 1.46 -.05');
  else {
    oval(c,p.coat === 'cream_cat' ? '#6ebec8' : '#d0993b',1.1,-.29,.48);
    oval(c,'#221b16',1.17,-.29,.32);
    oval(c,'#fffbeb',1.07,-.42,.12);
  }
}

function petFigure(c: Brush, p: Pet, t: number, moving: boolean, era: EraId) {
  const [body,patch] = fur[p.coat];
  const cat = p.species === 'cat';
  const corgi = p.coat === 'corgi';
  const golden = p.coat === 'golden';
  const nap = p.state === 'nap';
  const beg = p.state === 'beg' && !moving;
  const bark = p.state === 'bark_beast';
  const play = p.state === 'play';
  const wave = Math.sin(t);
  const paws = p.coat === 'tuxedo' || corgi || p.coat === 'shiba' ? cream : body;
  const height = nap ? 2.19 + .14 * wave : (corgi ? 3.49 : cat ? 4.69 : 5.29) + (moving ? -.28*Math.cos(t*2) : .1*wave);
  shadow(c,6.46);
  if (play) c.translate(0,-Math.max(0,wave)*1.84);
  if (corgi) c.scale(1.16,1);
  if (cat && p.coat !== 'orange_tabby') c.scale(.92,1);
  const stride = moving ? (bark || play ? 2.66 : 1.7) : 0;
  if (!nap && !beg) legs(c,true,t,stride,height,body,paws);
  c.save();
  c.translate(0,-height);
  if (beg) c.rotate(-.62);
  const coat = shade(c,0,-2.8,0,2.53,tone(body,.41),body,body,tone(body,-.45));
  if (!nap) {
    c.save();
    c.translate(-3.9,-.89);
    c.rotate(.22*wave);
    if (corgi) oval(c,cream,-1,-.69,1.18);
    else if (p.coat === 'shiba') {
      stroke(c,body,1.88,'M0 .2Q-3.8 -2.8 -1.3 -4Q1.27 -5 1.5 -2.9');
      line(c,cream,1.55,1.5,-2.9,.72,-2.15);
    } else if (cat) {
      stroke(c,body,p.coat === 'cream_cat' ? 2.15 : 1.27,'M0 0C-3 .24 -2 -8 -4 -6.7');
      line(c,patch,1.26,-3.71,-6.76,-4.21,-6.53);
    } else {
      fill(c,coat,'M.72 1Q-3 1 -5 -3.8Q-4.33 -3.14 -4.38 -4.1Q-2 -.52 1 -.46Z');
      stroke(c,cream,.38,'M-4.29 -3.39Q-3 -1.06 -1.7 -.81');
    }
    c.restore();
  }
  if (cat && p.coat !== 'orange_tabby') c.scale(1,.9);
  fill(c,coat,'M-4.77 -1Q-4 -3.12 -1 -2.5Q2.44 -2.5 3.3 -3.3Q6.12 -2.18 4.1 .93Q3 3 0 1.35Q-1.73 .94 -3 2Q-5.5 1.49 -4.77 -1');
  stroke(c,tone(body,.63),.26,'M-4.41 -1.31Q-3.56 -2.68 -1.43 -2.44L.29 -2.36');
  if (p.coat === 'orange_tabby') {
    for (let i=-3; i<=1; i++) {
      c.save();
      c.translate(i,0);
      fill(c,patch,'M-.35 -2.36L.48 -2.41L-.23 .45Z');
      c.restore();
    }
  }
  if (p.coat === 'calico' || p.coat === 'spotted_dog') {
    oval(c,patch,-2.81,-.42,1.57,1.93,-.16);
    oval(c,p.coat === 'calico' ? '#db7b31' : patch,.75,-1.16,1.51,1.34,.21);
  }
  fill(c,cream,'M2.78 -1.82L4.82 -2.54L4.93 .36L4.52 .1L4.09 1.84L3.9 1.49L3.1 2.53L2.46 1.43L.68 .93Q3 .71 2.78 -1.82');
  stroke(c,'#ffefcb93',.31,'M2.81 -1.91L3.14 -1.28M2.49 -.55L2.96 .18M4.21 .54L3.72 1.28');
  if (p.status === 'adopted') {
    if (era >= 2) fill(c,cat ? '#c05b3f' : '#366c83','M2.14 -2.96L4.89 -1.05L4.49 -.26L3.83 -.67L3.68 .61L2.89 -.91L1.82 -2Z');
    if (era === 1) line(c,'#ad8052',.51,2.11,-2.52,3.8,.9);
    if (era >= 3) {
      line(c,era === 7 ? '#9dfffb' : '#ffdc8c',.62,2.22,-2.86,4.54,.25);
      oval(c,era === 7 ? '#75faff' : '#f6bd4b',4.18,.61,.82);
    }
    if (era >= 5) {
      fill(c,cloth(c,era >= 6 ? '#30586a' : '#ae4435'),'M-2.12 -2.43L1.46 -2L2 1L-.71 1.66Z');
      line(c,era === 7 ? '#b1f8ff' : '#ebc571',.42,-1.97,-2,-.51,1.16,1.72,.65);
      if (era === 6) oval(c,'#ffc85e',0,-.57,.62);
      if (era === 7) fill(c,'#b6fffa','M0 -2L.81 -1L0 .47L-.78 -1Z');
    }
  }
  if (nap) {
    stroke(c,body,1.72,'M-4 -.3Q-6 3 1 2');
    line(c,patch,1.48,-.05,2,1.61,1.91);
  }
  c.save();
  c.translate(nap ? 2.75 : 4.46,nap ? .28 : -2.82 + .18*wave);
  c.rotate(nap ? .35 : bark ? -.45 + wave*.16 : beg ? -.15 : .09*wave);
  if (golden) c.scale(1.09,1.07);
  earsAndMuzzle(c,p,nap);
  c.restore();
  if (beg) {
    line(c,body,1.33,3,0,2,2,3,3.11);
    oval(c,paws,3.3,3.22,.78,.46);
  }
  c.restore();
  if (beg) {
    oval(c,body,-2.05,-2,2.39,1.84);
    line(c,paws,1.16,-2,-.63,.38,-.63);
  } else if (!nap) legs(c,false,t,stride,height,body,paws);
}

export function drawPet(ctx: Brush, pet: Pet, sx: number, sy: number, scale: number, isSelected: boolean, era: EraId) {
  const moving = pet.state === 'bark_beast' || Math.hypot(pet.targetGx-pet.gx,pet.targetGy-pet.gy) > .2;
  const s = scale * (pet.age < 2 ? .72 : 1) * (pet.coat === 'golden' ? 1.14 : pet.species === 'cat' ? .88 : 1);
  if (isSelected) selection(ctx,sx,sy,s,8.89);
  stamp(ctx,sx,sy,s,pet.facing,`pet|${pet.status === "adopted" ? era : 0}|${pet.coat}|${pet.state}|${pet.status}|${moving}`,[15,17,26,21],
    pet.state === 'nap' ? 4 : 10,pet.phase*(moving ? 1.93 : .9),(c,t)=>petFigure(c,pet,t,moving,era),isSelected);
}

function beastFigure(c: Brush, wolf: boolean, flee: boolean, t: number) {
  const hide = wolf ? '#485463' : '#735442';
  const color = shade(c,0,-11,0,-3,tone(hide,.33),hide,tone(hide,-.54));
  const height = (wolf ? 6.8 : 5.92) - .39*Math.cos(t*2);
  const stride = flee ? 3.16 : 2.2;
  shadow(c,8.29);
  c.scale(1.24,1);
  legs(c,true,t,stride,height,hide,dark);
  c.save();
  c.translate(0,-height);
  if (wolf) {
    fill(c,cloth(c,hide),'M-4 -2Q-7.9 -1.45 -10 3.79L-8 3.01L-8.26 3.56Q-6.49 3.66 -4 .3Z');
    fill(c,'#a1a6a2','M-10 3.79L-8 3.01L-8.26 3.56L-7 2.67L-8 1Z');
    fill(c,color,'M-5 -.8Q-4 -3 -1 -2.78L2 -3L1.14 -3.64L4 -4.89L3.52 -5.87L6.31 -4.7L7.71 -2.83L9.7 -2L8.53 -.69L6.03 -.78L4.17 3.01L1 2.14L-2 .83L-4.52 2.57Z');
    fill(c,'#bcc5c4','M3.46 -2.81L7 -1.17L8.46 -1.3L8 -.63L5.59 -.43L4.61 1.95L4.35 .91L3.57 2.5Z');
    fill(c,'#292938','M4.46 -4.35L4 -7.55L6.28 -4.76L5 -3.83Z');
    oval(c,'#f4bc4b',6.72,-3.05,.56,.34,-.2);
    oval(c,dark,9.36,-2,.47);
  } else {
    stroke(c,dark,.67,'M-4 -1Q-7 -2 -6 .66');
    fill(c,color,'M-5.37 -.32Q-5 -3.5 .14 -4.12L-.72 -4.89L1.41 -4.77L1 -5.49L3 -4.61L2.94 -5.01L5.27 -3.88L7.41 -.13L9 .01L8.74 2.15Q6 2.91 4.91 2Q.2 4.32 -4.76 2.66Z');
    fill(c,'#3e2b27','M3.76 -2.62L2.8 -5.41Q5.85 -5 5.08 -3.31Z');
    stroke(c,'#bd8a59',.37,'M-4.17 -2.07Q-.16 -4 2 -3.49M-1.56 -2.11L1.6 -2.9');
    oval(c,'#b6795a',8.62,1.02,.83,1.28);
    oval(c,dark,8.93,.74,.21,.31);
    fill(c,cream,'M5.46 1.28Q6.8 2.06 7.55 -.72Q7.66 2.52 5.68 2.39Z');
    oval(c,'#14141c',5.9,-1.51,.44);
  }
  c.restore();
  legs(c,false,t,stride,height,hide,dark);
}

// Simulated beasts can move towards a target without vx/vy being set.
const bearings = new WeakMap<WildBeast, { x: number; dir: number }>();

export function drawWildBeast(ctx: Brush, beast: WildBeast, sx: number, sy: number, scale: number) {
  const x = beast.gx-beast.gy;
  const bearing = bearings.get(beast) ?? { x, dir: beast.vx < beast.vy ? -1 : 1 };
  if (Math.abs(x-bearing.x) > .004) bearing.dir = Math.sign(x-bearing.x);
  bearing.x = x;
  bearings.set(beast,bearing);
  const flee = beast.state === 'flee';
  stamp(ctx,sx,sy,scale,bearing.dir,`beast|${beast.kind}|${flee}`,[14,17,28,21],10,beast.phase*(flee ? 3 : 1.86),
    (c,t)=>beastFigure(c,beast.kind === 'wolf',flee,t));
}

export function sheep(c: Brush, t: number, still: boolean) {
  const graze = Math.max(0,Math.sin(t));
  const stride = still ? 0 : 1.26;
  shadow(c,6.53);
  legs(c,true,t*2,stride,5.18,'#71614f',dark);
  legs(c,false,t*2,stride,5.18,'#ad9878',dark);
  c.translate(0,-5.73);
  const wool = shade(c,0,-3.8,0,3.84,'#fffcdf','#f0dfba','#aa9276');
  fill(c,wool,'M-5.21 -1.45Q-5.04 -3.59 -2.77 -3.08Q-2 -4.08 -.51 -3.52Q1 -4 2.03 -3.27Q3.43 -3.53 4 -2.07Q6 -.45 4.52 .57Q4.35 2.66 2.15 2.88Q1.21 3.77 -.21 3Q-2 3.5 -2.9 2.57Q-4.92 2.69 -4.79 1.07Q-6 .25 -5.21 -1.45');
  stroke(c,'#fff9ddad',.47,'M-4 -1Q-3 -2.34 -2 -1.35M-.41 -1.29Q.51 -2.11 1.23 -1.15M1.1 .23Q2 -.37 2.66 .32');
  oval(c,cream,-5.21,.31,.91,1.21,.37);
  c.translate(3.44,-1.52+graze*2.67);
  c.rotate(graze*.87);
  fill(c,'#5a4436','M-.8 -1Q1 -2.7 2.69 -.81L4.65 1.71Q4.16 3 3 2.62L1.16 1.79L-.57 1.6Z');
  oval(c,dark,.31,.1,1.31,.62,-.48);
  oval(c,cream,1.11,-1.29,1.34,.89);
  oval(c,'#130f10',2.58,.07,.36);
  oval(c,'#ffedd2',2.47,-.04,.12);
}

/** Graceful forest sika deer with white spots & antlers; raises head when villagers approach. */
export function deer(c: Brush, t: number, alert: boolean, astral = false) {
  const hide = astral ? '#69b6c8' : '#b97b49';
  const hideDark = '#80502f';
  const stride = alert ? 2.4 : 0.85;
  const height = 7.4 - (alert ? Math.cos(t * 2) * 0.42 : 0);
  shadow(c, 7.2);
  legs(c, true, t * (alert ? 2.2 : 1.1), stride, height, hideDark, dark);
  c.save();
  c.translate(0, -height);
  const bodyGrad = shade(c, 0, -3.2, 0, 2.6, tone(hide, 0.35), hide, tone(hide, -0.35));
  // Slender deer torso
  fill(c, bodyGrad, 'M-5.2 -0.6Q-4.5 -3.1 -0.6 -2.6Q2.8 -2.6 4.4 -3.1Q5.5 -1.3 4.2 1.1Q2.0 2.1 -1.2 1.5Q-4.8 1.9 -5.2 -0.6');
  // White sika spots on back
  oval(c, cream, -2.4, -1.2, 0.48, 0.36);
  oval(c, cream, -0.6, -1.5, 0.52, 0.38);
  oval(c, cream, 1.3, -1.2, 0.44, 0.34);
  // White underside & tiny tail
  oval(c, cream, -5.2, -0.9, 0.95, 0.7, -0.4);
  // Long slender neck & head (alert raises head high, calm grazes slightly)
  c.save();
  c.translate(3.6, -2.0);
  c.rotate(alert ? -0.18 : 0.25 + Math.sin(t) * 0.16);
  line(c, hide, 2.2, 0, 0.4, 1.4, -4.4);
  line(c, cream, 0.9, 0.9, -0.2, 1.9, -3.6);
  // Head & ears
  fill(c, bodyGrad, 'M0.6 -4.6Q2.2 -5.8 4.4 -4.5L4.8 -3.6Q3.2 -2.9 1.0 -3.5Z');
  fill(c, hideDark, 'M0.5 -4.9L-0.6 -6.8L1.4 -5.6Z');
  // Delicate antlers
  stroke(c, astral ? '#ffdd82' : '#6b4d35', astral ? .82 : .45, 'M1.2 -5.5L0.6 -8.4M0.9 -7.1L1.9 -8.0M1.8 -5.4L2.5 -8.1');
  oval(c, dark, 4.5, -4.0, 0.38);
  oval(c, '#1c1816', 2.4, -4.5, 0.34);
  c.restore();
  c.restore();
  legs(c, false, t * (alert ? 2.2 : 1.1), stride, height, hide, dark);
}

/** Mother mallard duck gliding with a V-wake and a trailing fluffy duckling. */
export function duckFlock(c: Brush, t: number) {
  const bob = Math.sin(t) * 0.35;
  // Soft V-shaped water ripples behind mother & duckling
  stroke(c, '#f2fff8a6', 0.55, 'M4.2 1.2Q-1.5 2.4 -11.5 3.6M4.2 1.2Q-2.5 0.2 -10.5 -1.1');
  // Mother duck
  c.save();
  c.translate(1.5, bob);
  oval(c, '#2d53573f', 0, 1.3, 4.5, 1.3);
  fill(c, shade(c, -4, -3, 4, 2, '#d8c4a0', '#9f8261', '#69533e'),
    'M-4.3 -0.4Q-2.6 -2.6 1.5 -2.2Q4.2 -1.9 4.4 0.1Q2.2 1.7 -2.4 1.3L-4.8 0.4Z');
  // Mallard emerald head & yellow bill
  oval(c, '#276b53', 3.4, -2.5, 1.55, 1.35);
  oval(c, '#f4f7f2', 3.0, -1.4, 1.1, 0.42);
  fill(c, '#e8b038', 'M4.6 -2.6L6.8 -2.1L4.6 -1.6Z');
  oval(c, '#161618', 3.9, -2.7, 0.28);
  c.restore();
  // Trailing golden duckling
  c.save();
  c.translate(-6.4, 0.9 - bob * 0.7);
  oval(c, '#2d535735', 0, 0.9, 2.2, 0.7);
  oval(c, '#f4cf58', 0, -0.3, 1.9, 1.2);
  oval(c, '#fae07a', 1.4, -1.5, 0.95, 0.85);
  fill(c, '#de8b30', 'M2.1 -1.6L3.2 -1.3L2.1 -1.0Z');
  c.restore();
}

/** Translucent golden/vermilion koi undulating smoothly beneath river surface. */
export function koi(c: Brush, t: number, color: string) {
  const wag = Math.sin(t) * 1.4;
  c.globalAlpha = 0.74;
  fill(c, color, `M4.2 0Q2.0 -1.6 -1.6 -0.8L-4.8 ${-0.2 + wag * 0.4}L-6.8 ${-1.4 + wag}L-5.6 ${wag * 0.5}L-6.6 ${1.5 + wag}L-4.6 ${0.4 + wag * 0.4}Q-1.6 1.0 2.0 1.5Q4.2 0.8 4.2 0Z`);
  oval(c, '#fff6e4', 1.2, -0.2, 1.3, 0.65);
  oval(c, '#e35535', 2.4, 0.1, 0.75, 0.48);
}

/** Farmyard hen pecking around cottages and wheat fields. */
export function chicken(c: Brush, t: number, color: string) {
  const peck = Math.max(0, Math.sin(t));
  const step = Math.sin(t * 2) * 0.65;
  shadow(c, 3.6);
  // Thin orange legs
  line(c, '#d6822b', 0.6, -0.6, -1.8, -0.6 + step, 0);
  line(c, '#d6822b', 0.6, 0.8, -1.8, 0.8 - step, 0);
  c.save();
  c.translate(0, -2.9);
  c.rotate(peck * 0.55);
  // Plump rounded hen body & tail feathers
  fill(c, shade(c, -2, -2, 2, 2, tone(color, 0.25), color, tone(color, -0.35)),
    'M-3.2 -0.4L-4.3 -2.2L-2.4 -1.6Q0 -2.6 2.5 -1.4Q3.4 0.4 1.6 1.6Q-1.5 2.0 -3.2 -0.4Z');
  // Head, scarlet comb & orange beak
  oval(c, color, 2.5, -2.0, 1.25, 1.2);
  oval(c, '#cf3d32', 2.4, -3.2, 0.85, 0.55);
  fill(c, '#e89d2e', 'M3.5 -2.2L4.9 -1.8L3.5 -1.3Z');
  oval(c, '#1c1816', 2.9, -2.2, 0.26);
  c.restore();
}

/** Fluffy red-brown forest squirrel scampering along woodland edges. */
export function squirrel(c: Brush, t: number) {
  const hop = Math.abs(Math.sin(t)) * 1.9;
  const wave = Math.sin(t);
  shadow(c, 3.8);
  c.save();
  c.translate(0, -1.8 - hop);
  // Big fluffy arched tail
  fill(c, shade(c, -5, -6, 0, 0, '#d88242', '#a85626', '#723819'),
    `M-1.5 0.2Q-5.4 -0.4 -5.8 -4.4Q-4.5 -7.2 -1.6 ${-5.4 + wave * 0.6}Q-3.6 -3.8 -1.8 -1.4Z`);
  // Curled torso & cream belly
  oval(c, '#b45f2c', 0.2, -0.6, 2.3, 1.5, -0.2);
  oval(c, '#f6e1c0', 0.9, -0.1, 1.2, 0.85);
  // Perky head & tiny ear
  oval(c, '#c46c34', 2.5, -2.0, 1.25, 1.15);
  fill(c, '#8d431e', 'M1.8 -2.8L2.0 -4.1L2.9 -3.0Z');
  oval(c, '#1b1715', 3.0, -2.2, 0.28);
  oval(c, dark, 3.6, -1.8, 0.24);
  c.restore();
}

/** Graceful white river heron wading calmly near sandy reeds and dipping its bill. */
export function heron(c: Brush, t: number) {
  const dip = Math.max(0, Math.sin(t * 0.65) - 0.55) * 2.1;
  shadow(c, 4.6);
  // Slender dark wading legs
  line(c, '#4f5a60', 0.55, -0.6, -6.5, -0.9, 0.1);
  line(c, '#4f5a60', 0.55, 0.9, -6.5, 1.4, -0.2);
  c.save();
  c.translate(0, -7.2);
  // Snow-white sleek body & soft grey wing edge
  fill(c, shade(c, -4, -2, 4, 2, '#ffffff', '#ebf2f6', '#bdcad4'),
    'M-5.2 -0.6Q-2.2 -2.6 2.2 -1.8Q4.2 -0.6 2.5 1.3Q-1.6 2.1 -5.2 -0.6Z');
  // S-curved slender neck & golden beak
  c.save();
  c.translate(2.4, -1.0);
  c.rotate(dip * 0.7);
  stroke(c, '#f7fafc', 1.3, 'M0 0Q1.4 -2.2 0.2 -4.8Q-0.4 -6.4 1.2 -7.2');
  oval(c, '#ffffff', 1.3, -7.2, 1.15, 0.85);
  line(c, '#9ba8b4', 0.45, 0.6, -7.6, -1.4, -8.3);
  fill(c, '#e8a836', 'M2.2 -7.5L5.8 -6.9L2.2 -6.6Z');
  oval(c, '#1d2226', 1.6, -7.3, 0.26);
  c.restore();
  c.restore();
}

// A lower, heavier neck for the draught ox and a long mane, saddle blanket
// and panniers for the pack horse. Both share the diagonal grazing gait.
export function livestock(c: Brush, t: number, horse: boolean, still: boolean) {
  const hair = horse ? '#844529' : '#b46b3b';
  const height = (horse ? 8.3 : 6.65) + (still ? 0 : Math.sin(t*2)*.26);
  const stride = still ? 0 : horse ? 1.78 : 1.16;
  shadow(c,8.4);
  legs(c,true,t,stride,height,hair,dark);
  c.save();
  c.translate(0,-height);
  stroke(c,dark,horse ? 1.93 : .59,`M-4 -2Q-6.4 -2 -7 ${height-2+Math.sin(t)*.64}`);
  oval(c,shade(c,0,-3.56,0,3.56,tone(hair,.44),hair,tone(hair,-.38)),0,0,5.83,horse ? 3.11 : 3.84);
  if (horse) {
    fill(c,cloth(c,'#276c72'),'M-3.54 -3.12L2.4 -3L1.32 2.21H-3.06Z');
    line(c,'#f6c967',.48,-3,1.58,1,1.58);
    fill(c,cloth(c,'#ac7443'),'M-3.04 -1.76H.22V.82H-3.23Z');
    line(c,'#53372a',.6,-1.47,-1.76,-1.47,.82);
  } else {
    fill(c,cream,'M-4 -2Q-2 -4 -.78 -3Q-1 -.47 .64 .83Q-2.74 3 -3.29 .16Z');
    line(c,'#754725',1.82,3,-2.52,3.52,1.61);
    oval(c,'#ffd36d',3.63,2.27,.82);
  }
  c.translate(3.6,-1);
  c.rotate((horse ? -.52 : -.05) + (still ? .64 + Math.cos(t)*.42 : .12*Math.sin(t)));
  line(c,hair,3.68,0,0,3.17,-3.25);
  if (horse) {
    stroke(c,dark,1.28,'M-1.62 -.81Q-.08 -4.2 3.02 -5.15');
    fill(c,hair,'M2 -4.22L2.66 -6.84L3.81 -4.54Z');
  } else stroke(c,cream,1.16,'M.1 -5Q1 -2 4 -3Q6 -3 6 -5');
  oval(c,cloth(c,hair),4.52,-2.9,2.73,1.9,.26);
  oval(c,horse ? dark : '#e3aa84',6.79,-2.04,1.19,1.06);
  oval(c,dark,4.54,-3.28,.42);
  oval(c,cream,4.43,-3.41,.15);
  c.restore();
  legs(c,false,t,stride,height,hair,dark);
}
