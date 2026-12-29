import { bridgeRemoval, brushProblem, type BrushId, dab, plants, type Plan, siteProblem, zones } from '../world/townEditor';
import type { Building, Garden, NatureMiracle, Tile, WorldState } from '../world/types';
import { drawGarden, drawPlanks, gardenSprite } from './garden';
import { groveSprite } from './grove';
import { hitSpriteMask, variation } from './illustrations';
import { drawBuilding } from './buildingRenderer';
import { gridToScreen, TILE_W, type CameraState } from './isoCamera';
import { getSeasonalPalette, sampleAtmosphere } from './palette';
import { bridgeElevation } from './terrainBridge';

export type Target =
  | { kind:'brush'; brush:BrushId }
  | { kind:'site'; building:Plan | Building }
  | { kind:'spell'; spell:NatureMiracle }
  | { kind:'invite'|'pick'|'growth'|'heal'|'removeBridge' };
export interface Gesture {
  down:boolean;
  hover?:Tile;
  stroke:Set<Tile>;
}

const colors = { residential:'#76d2ff', agricultural:'#bce87f', commercial:'#ffc16b' };

function scenerySprite(w: WorldState, t: Tile, snow: boolean) {
  if (t.garden) return gardenSprite(t.garden,variation(w.seed,t.gx,t.gy),snow);
  if (t.resource) return groveSprite(w,t,snow);
}

// A canopy can cover several tiles. Prefer the frontmost painted pixel over
// the ground behind it. Only the single-tile eraser needs this hit test.
export function pickScenery(w: WorldState, cam: CameraState, width:number, height:number, x:number, y:number) {
  const snow = getSeasonalPalette(w.biome,w.season,w.tribeId).snowCovered;
  let hit: Tile | undefined;
  for (const t of w.tiles) {
    if (!t.unlocked || t.buildingId || (!t.garden && !t.resource)) continue;
    if (hit && hit.gx+hit.gy > t.gx+t.gy) continue;
    const base = gridToScreen(t.gx,t.gy,t.elevation,cam,width,height,w.gridW,w.gridH);
    const dx = (x-base.x)/cam.zoom, dy = (y-base.y)/cam.zoom;
    if (Math.abs(dx)>60 || dy < -90 || dy>6) continue;
    const art = scenerySprite(w,t,snow);
    if (!art) continue;
    const u = (.5+(dx-art.dx)/art.width)*art.sprite.w;
    const v = (1+(dy-art.bottom)/art.height)*art.sprite.h;
    if (hitSpriteMask(art.sprite,u,v)) hit=t;
  }
  return hit;
}

// The ground picker hits the riverbed or the far bank under a raised arch.
export function pickBridge(w:WorldState, cam:CameraState, width:number, height:number, x:number, y:number) {
  let best = TILE_W * .62 * cam.zoom;
  let hit: Tile | undefined;
  for (const t of w.tiles) {
    if (!t.bridge || !t.unlocked) continue;
    const z = bridgeElevation(w,t,t.gx,t.gy);
    const p = gridToScreen(t.gx,t.gy,z,cam,width,height,w.gridW,w.gridH);
    const distance = Math.abs(x-p.x) + 2*Math.abs(y-p.y);
    if (distance < best) {
      best = distance;
      hit = t;
    }
  }
  return hit;
}

export function plannedBuilding(kind:Plan, w:WorldState, tile?:Tile): Building {
  return {
    kind, id:'preview', gx:tile?.gx??0, gy:tile?.gy??0, level:1,targetLevel:1,progress:1,variant:0,
    builtDay:w.dayCount,builtBy:[],burning:0,smokePhase:0,tribeId:tile?.zone,
    honoree:kind==='memorial' ? '预览' : undefined,
  };
}

export function previewTools(canvas: HTMLCanvasElement, ratio:number, w: WorldState, cam: CameraState,
  target:Target, radius:number, pen:Gesture) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const width = canvas.clientWidth, height = canvas.clientHeight, s=cam.zoom;
  const pos = (t:Tile) => gridToScreen(t.gx,t.gy,
    target.kind==='removeBridge' ? bridgeElevation(w,t,t.gx,t.gy) : t.elevation,
    cam,width,height,w.gridW,w.gridH);
  c.save();
  c.scale(ratio,ratio);
  const mark = (tile:Tile, color:string) => {
    const {x,y} = pos(tile);
    c.beginPath();
    c.moveTo(x-26*s,y); c.lineTo(x,y-13*s); c.lineTo(x+26*s,y); c.lineTo(x,y+13*s); c.closePath();
    c.fillStyle = color+'4a'; c.fill();
    c.strokeStyle = color; c.lineWidth=1.3; c.stroke();
  };
  const brush = target.kind==='brush' ? target.brush : null;
  if (brush && brush in zones) for (const t of w.tiles) if(t.district && colors[t.district]) mark(t,colors[t.district]);
  const tile=pen.hover;
  if (tile) {
    const {x,y}=pos(tile);
    const night=w.timeOfDay>=19 || w.timeOfDay<6;
    const snow=getSeasonalPalette(w.biome,w.season,w.tribeId).snowCovered;
    let error = '';
    let label = '', labelY = y-52;
    if (target.kind==='removeBridge') {
      const removal = bridgeRemoval(w,tile);
      error = removal.error;
      for (const t of removal.tiles) mark(t,error ? '#ff8267' : '#93f6d0');
    } else if (brush) {
      error=brushProblem(w,tile,brush);
      const tiles=pen.down ? pen.stroke : dab(w,tile,radius);
      if (brush==='erase' && !radius && !error) {
        const art=scenerySprite(w,tile,snow);
        const name=tile.garden ? plants[tile.garden] : tile.resource ?
          {tree:'树木',rock:'山石',herb:'草药',berry:'浆果丛'}[tile.resource.type] : '保护区';
        label='清除'+name;
        if (art) labelY=Math.max(4,y-(art.height-art.bottom)*s-30);
      }
      for (const t of tiles) {
        const problem=brushProblem(w,t,brush);
        mark(t,problem ? '#ff8267' : colors[brush as keyof typeof colors] ?? '#93f6d0');
        if (problem) continue;
        const p=pos(t);
        c.globalAlpha=.78;
        if (brush in plants && (!pen.down || pen.stroke.size < 40 || t===tile)) {
          drawGarden(c,brush as Garden,t,w.seed,p.x,p.y,s,night,snow);
        } else if (brush==='timber' || brush==='footbridge') drawPlanks(c,p.x,p.y,s,1);
        else if (brush==='stone' || brush==='bridge') {
          c.strokeStyle='#e1d9cb'; c.lineWidth=s*10;
          c.beginPath(); c.moveTo(p.x-13*s,p.y-6*s); c.lineTo(p.x+13*s,p.y+6*s); c.stroke();
        }
        c.globalAlpha=1;
      }
    } else if (target.kind==='site') {
      const b=target.building;
      error=siteProblem(w,tile,b);
      mark(tile,error?'#ff8267':'#93f6d0');
      const ghost = typeof b==='string' ? plannedBuilding(b,w,tile) : {...b,gx:tile.gx,gy:tile.gy,tribeId:tile.zone};
      c.globalAlpha=error ? .32 : .8;
      drawBuilding(c,w,ghost,x,y,s,sampleAtmosphere(w.timeOfDay,false),snow,false);
      c.globalAlpha=1;
    } else {
      mark(tile,'#ffdb8c');
      if (target.kind==='growth' || target.kind==='heal' || target.kind==='spell') {
        c.beginPath(); c.ellipse(x,y,148*s,74*s,0,0,Math.PI*2);
        c.strokeStyle='#ffffdbb0'; c.lineWidth=1.5; c.stroke();
      }
    }
    if (error || label) {
      c.font='500 12px -apple-system,sans-serif'; c.textAlign='center';
      const size=c.measureText(error || label).width+23;
      const left=Math.max(size/2+4,Math.min(width-size/2-4,x));
      c.fillStyle=error?'#42211aec':'#233b32ed'; c.beginPath(); c.roundRect(left-size/2,labelY,size,24,12); c.fill();
      c.fillStyle=error?'#ffdbbf':'#b0f8d9'; c.fillText(error || label,left,labelY+16);
    }
  }
  c.restore();
}
