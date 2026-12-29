import type { Garden, Tile } from '../world/types';
import { fill, line, oval, type Brush } from './actorPaint';
import { getSprite, groundShadow, paint, variation } from './illustrations';
import { randomStream } from './terrainGeometry';

export function gardenSprite(kind: Garden, n: number, snow: boolean) {
  const tree = kind === 'cherry' || kind === 'maple' || kind === 'pine' || kind === 'ginkgo' || kind === 'frost';
  if (!tree && kind !== 'bush' && kind !== 'rock' && kind !== 'lamp') return;
  const index = kind === 'cherry' ? 4 + n%2 : kind === 'maple' ? 7 : kind === 'ginkgo' ? 6 :
    kind === 'pine' ? (snow ? 10 : 8) + n%2 : kind === 'frost' ? 11 :
    kind === 'rock' ? 14 + n%2 : kind === 'lamp' ? 9 : 12;
  const sprite = getSprite(kind === 'lamp' ? 'props' : 'nature', index);
  if (!sprite) return;
  const height = (tree ? 57 : kind === 'rock' ? 15 : kind === 'lamp' ? 27 : 17) * (.87 + randomStream(n)() * .25);
  return {sprite,tree,height,width:height * sprite.w / sprite.h,dx:0,bottom:3};
}

// The editor ghost and the terrain composite use the exact same artwork.
export function drawGarden(c: Brush, kind: Garden, tile: Pick<Tile, 'gx'|'gy'>, seed: number,
  x: number, y: number, zoom: number, night: boolean, snow: boolean) {
  const n = variation(seed, tile.gx, tile.gy), rand = randomStream(n);
  c.save();
  c.translate(x,y);
  c.scale(zoom,zoom);
  c.lineCap = 'round';
  const art = gardenSprite(kind,n,snow);
  groundShadow(c, 2, 2, art?.tree ? 19 : 12, art?.tree ? 7 : 4);
  if (art) {
    paint(c,art.sprite,art.dx,art.bottom,art.width,art.height);
    if (kind === 'lamp' && night) {
      const g = c.createRadialGradient(0,-16,0,0,-16,22);
      g.addColorStop(0,'#fff5accf'); g.addColorStop(1,'#ffb55c00');
      oval(c,g,0,-16,22);
    }
  } else if (kind === 'bench') {
    for (const d of [-1,1]) {
      line(c,'#493a39',2,d*8,d*4-11,d*8,d*4,d*8-4,d*4+2,d*8-4,d*4-2);
    }
    for (const [dx,h] of [[0,-10],[0,-7],[0,-4],[-3,-2.5]]) {
      line(c,'#814c2c',3,dx-10,h-5,dx+10,h+5);
      line(c,snow?'#ffffff':'#eebc82',1.5,dx-10,h-6,dx+10,h+4);
    }
  } else if (kind === 'copper') {
    line(c,'#704431',3,0,1,0,-27);
    line(c,'#f4cd78',1,1,0,1,-27);
    fill(c,'#a44b28','M-14 -22L-6 -26L-6 -23H6L14 -28L11 -22L14 -16L6 -21H-6V-18Z');
    oval(c,'#ffd076',0,-27,2.4);
  } else if (kind === 'bamboo') {
    for (let i=0;i<7;i++) {
      const base = rand()*14-7, slant = rand()*13-6, h=24+rand()*21;
      line(c,'#4d7040',1.7,base,0,base+slant,-h);
      for(let j=2;j<7;j++) {
        const xx=base+slant*j/7, yy=-h*j/7, dir=rand()>.5?1:-1;
        line(c,'#bdc768',1,xx-1,yy,xx+1,yy);
        oval(c,j%2?'#83ad55':'#4b885a',xx+dir*4,yy-3,5,1.34,-dir*.68);
      }
    }
  } else if (kind === 'wisteria') {
    for (const d of [-10,10]) line(c,'#684234',2.8,d,1,d,-23);
    line(c,'#a37d58',3,-15,-22,15,-22);
    for(let i=0;i<30;i++) {
      const u=rand()*28-14;
      oval(c,'#658145',u,-24+rand()*3,4,2);
      oval(c,i%2?'#8972bf':'#dfbbff',u,-19,1.6,3+rand()*7);
    }
  } else {
    const sun = kind === 'sunflower', lavender = kind === 'lavender';
    const palette = kind === 'moon' ? ['#8ed7ed','#faf7ff','#bb9aff'] :
      lavender ? ['#9f83dc','#674c9b','#e1c2ff'] : ['#fff3cb','#f486a7','#ffe279'];
    for (let i=0;i<(sun ? 9 : 46);i++) {
      const a = i*2.4, radius = Math.sqrt(rand());
      const dx = Math.cos(a)*18*radius, dy = Math.sin(a)*8*radius;
      const h = (sun ? 9 : 3) + rand()*(lavender ? 11 : 6);
      line(c,i%2?'#527442':'#86a34c',1.3,dx,dy+2,dx+1,dy-h);
      oval(c,'#9ab852',dx-1,dy-h*.45,2.7,.9,.58);
      if (sun) {
        oval(c,'#ffca37',dx+1,dy-h,3.4);
        oval(c,'#764024',dx+1,dy-h,1.7);
      } else oval(c,palette[i%3],dx+1,dy-h,1.25,lavender?3.1:1.35,.14);
    }
  }
  c.restore();
}

export function drawPlanks(c: Brush, x: number, y: number, zoom: number, dir: number) {
  c.save();
  c.translate(x,y);
  c.scale(zoom*dir,zoom);
  for (let i=-12;i<=12;i+=4) {
    line(c,'#653e31',4,i-10,i/2+6,i+10,i/2-4);
    line(c,i%8?'#c18552':'#ba764e',3.4,i-10,i/2+5,i+10,i/2-5);
    line(c,'#edbf85',.85,i-10,i/2+4,i+10,i/2-6);
  }
  c.restore();
}
