import { activity } from '../world/outings';
import { tileAt } from '../world/mapGen';
import { marketOpen } from '../world/rituals';
import type { BuildingKind, WorldState } from '../world/types';
import { gridToIsoLocal, type CameraState } from './isoCamera';

const sights = new Set<BuildingKind>(['windmill', 'market', 'fountain', 'dock', 'clocktower', 'sky_wonder',
  'library', 'observatory', 'steam_works', 'campfire', 'balloon_port', 'town_hall', 'theatre', 'joinery', 'granary', 'bazaar']);
const localLandmarks: Record<string, BuildingKind[]> = {
  tribe_qinglan: ['windmill', 'farm'],
  tribe_yingxue: ['dock', 'market'],
  tribe_lindong: ['campfire', 'clocktower'],
  tribe_chitong: ['steam_works', 'balloon_port'],
  tribe_xingqiong: ['sky_wonder', 'observatory'],
};
type Subject = { id: string; gx: number; gy: number };
interface Shot extends Subject { score: number; zoom: number; lift: number }

// Only inspect candidates at a cut. Pin each composition to its location rather
// than chasing a walking subject at the cost of a constantly moving wallpaper.
export function chooseShot(w: WorldState, recent: Subject[] = []) {
  const shots: Shot[] = [];
  function add(subject: Subject, priority: number, zoom: number, lift = 23) {
    const { id, gx, gy } = subject;
    if (!tileAt(w, gx, gy)?.unlocked) return;
    const index = recent.findIndex(s => s.id === id);
    const repeat = index < 0 ? 0 : (6-index)*30;
    const sameStreet = priority>=120 && index<0 ? 0 : recent.slice(0,3).reduce((cost,last,i)=>
      Math.max(cost,Math.max(0,1-Math.hypot(gx-last.gx,gy-last.gy)/8)*(60-i*16)),0);
    shots.push({ id, gx, gy, score: priority - repeat - sameStreet, zoom, lift });
  }
  if (w.transition?.day===0) {
    const focus = w.buildings.find(b=>b.kind==='sky_wonder' && w.era===7) ??
      w.buildings.filter(b=>b.progress>=1).sort((a,b)=>b.builtDay-a.builtDay)[0];
    if (focus) add({id:'era-'+w.era,gx:focus.gx,gy:focus.gy},128,1.62,35);
  }
  const incident = w.crisis.active;
  if (incident) add({ id: 'incident-' + incident.day, gx: incident.gx, gy: incident.gy }, 135, 1.72);
  for (const cer of w.ceremonies) if (cer.timer >= 7) add(cer, cer.kind === 'wedding' || cer.kind==='birth' ? 145 : 97, 1.82);
  if (w.activeEvent && w.activeEvent.timer >= 7) add(w.activeEvent, 86, 1.65);
  for (const v of w.villagers) {
    const resting = (v.task === 'angling' || v.task === 'warm') && !v.path.length && v.taskTimer >= 6;
    if (activity(v) && !v.path.length && v.taskTimer>5) add(v,81,1.9,14);
    else if (resting || v.favorite) add(v, (resting ? 84 : 44) + (v.favorite ? 22 : 0), resting ? 1.97 : 1.68, 14);
  }
  for (const cat of w.pets) if (cat.roofId && cat.state === 'nap' && cat.stateTimer >= 7) add(cat, 80, 1.98, 46);
  const night = w.timeOfDay >= 18.5 || w.timeOfDay < 6;
  const local = localLandmarks[w.tribeId] ?? [];
  for (const b of w.buildings) {
    if (b.progress < 1 || (!sights.has(b.kind) && !local.includes(b.kind))) continue;
    let score = local.includes(b.kind) ? 40 : 20;
    if (b.kind === 'market') score += marketOpen(w) ? 12 : -15;
    if (b.kind === 'theatre' && night) score += 28;
    if (b.kind === 'town_hall' || b.kind === 'joinery' || b.kind === 'granary') score += 20;
    if (b.kind === 'dock' && w.merchantShip) score += 35;
    if (night && (b.kind === 'observatory' || b.kind === 'clocktower')) score += 18;
    if (b.kind === 'campfire') score += night || w.season === 'winter' ? 15 : -18;
    add(b, score, 1.48, b.kind === 'sky_wonder' ? 44 : 23);
  }
  if (!shots.length) for (const b of w.buildings) add(b, 1, 1.48);
  return shots.sort((a, b) => b.score - a.score)[0];
}

export class ScenicTour {
  private world?: WorldState;
  private cinema = false;
  private era = 0;
  private width = 0;
  private height = 0;
  private elapsed = Infinity;
  private recent: Shot[] = [];
  private start = { x: 0, y: 0, zoom: 1 };
  private end = this.start;

  reset() {
    this.world = undefined;
    this.recent.length = 0;
  }

  advance(w: WorldState, cam: CameraState, seconds: number, cinema: boolean, width=1440, height=900, firstStepMax=Infinity): boolean {
    const duration = cinema ? 4.8 : 4;
    const interval = cinema ? 15 : 27;
    const milestone = this.era!==w.era || w.ceremonies.some(c=>
      (c.kind==='wedding' || c.kind==='birth') && c.timer>=7 && !this.recent.some(s=>s.id===c.id));
    const resized = this.width!==width || this.height!==height;
    if (this.world !== w || this.cinema !== cinema || this.elapsed>=interval || resized ||
        (milestone && this.elapsed>=duration+1)) {
      if (this.world !== w) this.reset();
      this.width=width;
      this.height=height;
      this.era=w.era;
      const target = chooseShot(w, this.recent);
      if (!target) return false;
      this.recent.unshift(target);
      if (this.recent.length > 6) this.recent.pop();
      const tile = tileAt(w, target.gx, target.gy);
      const p = gridToIsoLocal(target.gx, target.gy, tile?.elevation ?? 1, w.gridW, w.gridH);
      this.world = w;
      this.cinema = cinema;
      // The previous frame may have spent a full second in quiet mode.
      // Only charge one moving-frame interval to the new composition.
      seconds = Math.min(seconds, firstStepMax);
      this.elapsed = 0;
      this.start = { x: cam.panX, y: cam.panY, zoom: cam.zoom };
      this.end = { x: -p.ix, y: target.lift - p.iy, zoom: (target.zoom + (cinema ? .24 : 0))*Math.min(1.2,Math.max(.65,Math.min(width/1100,height/700))) };
    }
    this.elapsed += seconds;
    const u = Math.min(1, this.elapsed / duration);
    if (this.elapsed > duration + seconds) return false;
    const k = u*u*u*(10+u*(6*u-15));
    const mix = (a: number, b: number) => u === 1 ? b : a + (b - a) * k;
    cam.panX = cam.targetPanX = mix(this.start.x, this.end.x);
    cam.panY = cam.targetPanY = mix(this.start.y, this.end.y);
    cam.zoom = cam.targetZoom = u===1 ? this.end.zoom : this.start.zoom*Math.pow(this.end.zoom/this.start.zoom,k);
    return u < 1;
  }
}
