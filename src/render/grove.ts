import { stamp } from './actorPaint';
import { localEra } from '../world/evolution';
import type { Tile, WorldState } from '../world/types';
import { getSprite, groundShadow, paint, variation } from './illustrations';
import type { SampledAtmosphere } from './palette';

const spring = [0, 2, 0, 1, 4, 5, 2, 0];
const heights = [57, 67, 43, 51, 48, 51, 61, 53, 55, 64, 59, 53];

// Picking must use the same size and off-centre trunk as the painted sprite.
export function groveSprite(w: WorldState, tile: Tile, snow: boolean) {
  const r = tile.resource!;
  const seed = variation(w.seed, tile.gx, tile.gy);
  const tree = r.type === 'tree';
  const stone = r.type === 'rock';
  const conifer = tile.terrain === 'forest_floor' || r.variant === 2;
  const park = tile.protectedPark;
  let index: number;
  if (tree) {
    if (snow || (w.tribeId === 'tribe_lindong' && seed % 3 === 0)) index = 10 + seed % 2;
    else if (w.tribeId === 'tribe_lindong') index = 8 + seed % 2;
    else if (w.tribeId === 'tribe_chitong') index = seed % 4 === 0 ? 8 : 6 + seed % 2;
    else if (w.tribeId === 'tribe_yingxue') {
      const orchard = Math.sin(tile.gx * .49 + tile.gy * .37) + Math.cos(tile.gy * .69);
      index = orchard < -.62 ? 3 : w.season === 'autumn' && orchard > .9 ? 6 :
        w.season === 'summer' && (seed & 1) ? 0 : seed % 3 ? 5 : 4;
    }
    else if (w.tribeId === 'tribe_xingqiong') index = seed % 5 === 0 ? 5 : seed % 3 === 0 ? 4 : 10 + (seed % 2);
    else if (w.season === 'autumn' && !conifer) index = (seed % 5 === 0 ? 0 : 6 + seed % 2);
    else if (park || w.biome === 'sakura' && seed % 3) index = seed % 3 ? 5 : 4;
    else if (conifer && seed % 4) index = 8 + seed % 2;
    else if (tile.zone === 'south_harbor' || seed % 9 === 0) index = 3;
    else index = spring[(seed >> 4) & (w.season === 'summer' ? 3 : 7)];
  } else if (stone) index = r.variant === 0 || w.tribeId === 'tribe_chitong' ? 15 : 14;
  else index = r.type === 'herb' ? 13 : 12;
  const flowers = !tree && !stone && r.type === 'herb' && seed % 2;
  const sprite = flowers ? getSprite('props', w.season === 'autumn' ? 12 : 14) : getSprite('nature', index);
  if (!sprite) return;
  const size = (.78 + ((seed >> 8) & 31) / 77) * Math.max(.28, r.growth);
  const ridge = Math.sin(tile.gx * .91 + tile.gy * .37) + Math.cos(tile.gy * .79);
  const rockHeight = tile.roadLevel ? 6 : (ridge > .86 ? 17 : ridge < -.32 ? 6 : 10) + (seed % 5);
  const height = (heights[index] ?? (stone ? rockHeight : 10)) * size;
  const width = height * sprite.w / sprite.h;
  const dx = ((seed >> 16) & 15) - 7, dy = ((seed >> 20) & 7) - 3;
  return {sprite,seed,tree,size,width,height,dx,bottom:dy+2};
}

export function drawGrove(ctx: CanvasRenderingContext2D, w: WorldState, tile: Tile, x: number, y: number,
  s: number, snow: boolean, light: SampledAtmosphere, canopyOnly = false) {
  const art = groveSprite(w,tile,snow);
  if (!art) return false;
  const {sprite,seed,tree} = art;
  const r = tile.resource!;
  const size = art.size*s, width = art.width*s, height = art.height*s;
  x += art.dx * s;
  y += (art.bottom - 2) * s;
  const shadowW = width * (tree ? .41 : .57);
  const lean = height * light.shadowDx * .43;
  if (!canopyOnly) groundShadow(ctx, x + lean * .52, y + height * light.shadowDy * .12, shadowW * 1.45, shadowW * .62);
  if (tree && (w.weather === 'storm' || w.weather === 'blizzard') && !snow) {
    // Only strong storm winds sway full canopies; calm & light-breeze stands stay baked and crisp.
    const breeze = Math.sin(w.elapsed * 1.55 + tile.gx * .32 + tile.gy * .57) * (w.weather === 'storm' ? .052 : .026);
    ctx.save(); ctx.transform(1, 0, breeze, 1, x, y);
    paint(ctx, sprite, 0, 2 * s, width, height); ctx.restore();
  } else paint(ctx, sprite, x, y + 2 * s, width, height);
  if (!canopyOnly && tree && (seed & 3) === 2 && !snow) {
    const roots = getSprite('nature', 13);
    if (roots) paint(ctx, roots, x - 5 * s, y + 3 * s, 13 * size);
  }
  // Cultivated edges only. Wild woodland, hand-planted gardens and
  // seasonal snow keep their original sprites and picking bounds.
  if (tree && !snow && r.growth >= .8 && !tile.garden && !r.burning &&
      (tile.protectedPark || (tile.terrain === 'grass' && seed % 5 === 0))) {
    const era = localEra(w,1);
    if (era >= 2 && w.season!=='winter') {
      const spring = w.season === 'spring';
      const autumn = w.season === 'autumn';
      const paintFruit = (c: CanvasRenderingContext2D) => {
        const fruit = spring ? '#fff0df' : era === 7 ? '#b8ffff' : autumn ? '#eb6936' : '#ffd681';
        for (let i = 0; i < 5; i++) {
          const u = Math.cos(seed + i * 2.34) * art.width * .24;
          const v = -art.height * (.48 + .21 * Math.sin(i * 4.2 + seed));
          c.fillStyle = era === 7 ? '#4fcae79a' : '#82392782';
          c.beginPath();
          c.arc(u, v, 2.08, 0, Math.PI * 2);
          c.fill();
          if (spring) {
            c.fillStyle = '#ffa9af';
            c.beginPath();
            for (let j = 0; j < 5; j++) {
              const px = u + Math.cos(j * 1.257) * 1.55;
              const py = v + Math.sin(j * 1.257) * 1.55;
              c.moveTo(px + 1.25, py);
              c.arc(px, py, 1.25, 0, Math.PI * 2);
            }
            c.fill();
          } else if (autumn && !canopyOnly) {
            c.fillStyle = i % 2 ? '#df7234' : '#ffb932';
            c.beginPath();
            c.ellipse(u, Math.cos(seed + i) * 3, 2, .85, i, 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = fruit;
          c.beginPath();
          c.arc(u, v - .55, 1.42, 0, Math.PI * 2);
          c.fill();
        }
      };
      // Stable mature crowns reuse the same bounded LRU as the moving cast.
      // Growing trees and close-ups keep exact vector coordinates.
      if (r.growth === 1 && s <= 1.5) {
        const left = Math.ceil(art.width * .24) + 4;
        const top = Math.ceil(art.height * .69) + 4;
        const key = ['fruit', seed, art.width, art.height, w.season, era === 7, autumn && canopyOnly].join('/');
        stamp(ctx, x, y, s, 1, key, [left, top, left * 2, top + 6], 1, 0, paintFruit, true);
      } else {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(s, s);
        paintFruit(ctx);
        ctx.restore();
      }
    }
  }
  if (r.burning > 0) {
    const flame = Math.sin(w.elapsed * 18 + tile.gx);
    ctx.fillStyle = '#ff7520d9';
    ctx.beginPath(); ctx.ellipse(x, y - height * .56, 7*s, (12 + flame*4)*s, -.13, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#ffea72';
    ctx.beginPath(); ctx.ellipse(x, y - height * .5, 4*s, (8 - flame*2)*s, .1, 0, Math.PI*2); ctx.fill();
  }
  return true;
}
