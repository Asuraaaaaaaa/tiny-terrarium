import { DEFAULT_STAY, type SeaFocus, type SeaShot as Shot, type SeaStay } from '../world/seaViews';
import { DISCOVERY_SITES, type RealmTribeSummary, type SeaView } from '../world/realm';
import type { Point } from './terrainGeometry';

export interface Island extends Point { id: string }

// Centres in the same projected units as gridToIsoLocal. A fully developed
// settlement occupies ~1740 × 820 including its floating cliffs. Reserve the
// channels even when a young island hasn't unlocked all its zones yet.
const sites = [
  ['tribe_qinglan', 0, 0], ['tribe_yingxue', 1890, -285],
  ['tribe_lindong', -340, -1090], ['tribe_chitong', -1950, -75],
  ['tribe_xingqiong', 355, 1090],
  ['', -2300, -1170], ['', 2310, 830], ['', -1580, 1030], ['', 1590, -1390],
] as const;

type MapTribe = Pick<RealmTribeSummary, 'id'> & Partial<Pick<RealmTribeSummary, 'mapX' | 'mapY'>>;

export function chart(tribes: MapTribe[]): Island[] {
  const assigned = new Map<string, number>();
  const free = new Set(sites.map((_, i) => i));
  for (const { id, mapX, mapY } of tribes) {
    const home = sites.findIndex(([key]) => key === id);
    const discovery = DISCOVERY_SITES.findIndex(([x, y]) => mapX === x && mapY === y);
    const index = home >= 0 ? home : discovery < 0 ? -1 : sites.length - DISCOVERY_SITES.length + discovery;
    if (free.delete(index)) assigned.set(id, index);
  }
  // Imported villages can predate the atlas. Reserve known sites first.
  const remaining = [...free];
  return tribes.map(({ id }) => {
    const [, x, y] = sites[assigned.get(id) ?? remaining.shift()!];
    return { id, x, y };
  });
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const ease = (u: number) => u * u * (3 - 2 * u);
const copyShot = ({ x, y, zoom }: Shot): Shot => ({ x, y, zoom });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function aimedAt(shot: Shot, island: Island) {
  return Math.abs(shot.x - island.x) <= 920 && Math.abs(shot.y - island.y) <= 500;
}

// A pin on a surviving island keeps its exact composition. A pin on the
// departed island returns to the new overview, preserving the cruise setting.
export function reframeAfterRemoval(view: SeaView, tribes: MapTribe[], id: string): SeaView {
  const island = chart(tribes).find(i => i.id === id);
  if (!island || (!aimedAt(view, island) && view.leg?.id !== id && view.focus?.id !== id)) return view;
  const overview = new SeaCamera();
  overview.layout(tribes.filter(t => t.id !== id), 1, 1);
  return { ...overview.save(), cruise: view.cruise };
}

export class SeaCamera {
  islands: Island[] = [];
  private frame = { x: 0, y: 0, zoom: 1 };
  private target: Shot = this.frame;
  private shot: Shot = this.frame;
  private extent = { x: 0, y: 0 };
  private width = 1;
  private height = 1;
  private fit = 1;
  private flight?: { landing?: string; from: Shot; to: Shot; elapsed: number; duration: number };
  private leg?: SeaView['leg'];
  private focused?: SeaFocus;
  cruise = false;
  following?: string;

  track(id: string, point: Point) {
    if (this.following !== id) this.stop();
    this.following = id;
    if (this.target.x !== point.x || this.target.y !== point.y) {
      this.target = this.limit({ x: point.x, y: point.y, zoom: 3.25 });
    }
  }

  layout(tribes: MapTribe[], width: number, height: number) {
    if (this.width === width && this.height === height && tribes.length === this.islands.length &&
        tribes.every((t, i) => t.id === this.islands[i].id)) return;
    const overview = this.target === this.frame;
    this.islands = chart(tribes);
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const xs = this.islands.map(i => i.x), ys = this.islands.map(i => i.y);
    const left = Math.min(...xs), top = Math.min(...ys);
    this.extent = { x: (Math.max(...xs) - left) / 2, y: (Math.max(...ys) - top) / 2 };
    this.frame = { x: left + this.extent.x, y: top + this.extent.y, zoom: 1 };
    this.fit = Math.min(this.width * .94 / (2 * this.extent.x + 1840),
      this.height * .86 / (2 * this.extent.y + 1000));
    if (overview && !this.leg && !this.flight) this.shot = this.target = this.frame;
    if (this.focused) {
      this.target = this.preset(this.focused);
      if (this.flight) this.flight.to = this.target;
      else this.shot = this.target;
    }
  }

  get scale() { return this.fit * this.shot.zoom; }
  get moving() { return (this.cruise && (this.leg?.phase ?? 0) < 1) || !!this.flight || this.shot !== this.target; }
  get destination() { return this.leg?.id ?? this.focused?.id; }
  get canResume() { return !this.cruise && !!this.leg; }
  get focusKind() { return this.focused?.kind; }
  get mode() { return this.cruise ? 'tour' : this.canResume ? 'paused' : this.focusKind ?? 'free'; }

  save(): SeaView {
    const view: SeaView = { ...this.snapshot(), cruise: this.cruise };
    if (this.leg) view.leg = { ...this.leg, from: copyShot(this.leg.from) };
    if (this.focused) view.focus = { ...this.focused };
    return view;
  }

  snapshot() { return copyShot(this.target); }

  nearest(point: Point = this.target) {
    return this.islands.reduce<Island | undefined>((best, i) =>
      !best || distance(i, point) < distance(best, point) ? i : best, undefined);
  }

  private limit({ x, y, zoom }: Shot): Shot {
    // Leave room to compose around desktop icons even at the widest zoom.
    const span = (half: number, padding: number) =>
      Math.min(half + padding * .8, (half + padding) * (.28 + .87 * (1 - 1 / zoom)));
    const dx = span(this.extent.x, 920), dy = span(this.extent.y, 500);
    return { x: clamp(x, this.frame.x - dx, this.frame.x + dx),
      y: clamp(y, this.frame.y - dy, this.frame.y + dy), zoom: Math.min(8, zoom) };
  }

  restore(view?: SeaView) {
    this.following = undefined;
    this.flight = undefined;
    this.focused = view?.focus;
    this.leg = view?.leg && { ...view.leg, from: copyShot(view.leg.from) };
    this.cruise = !!view?.cruise;
    this.shot = this.target = this.focused ? this.preset(this.focused) : view ? this.limit(view) : this.frame;
    if (this.cruise && !this.leg) this.tour();
  }

  project(p: Point): Point {
    return { x: this.width / 2 + (p.x - this.shot.x) * this.scale,
      y: this.height / 2 + (p.y - this.shot.y) * this.scale };
  }

  unproject(p: Point): Point {
    return { x: this.shot.x + (p.x - this.width / 2) / this.scale,
      y: this.shot.y + (p.y - this.height / 2) / this.scale };
  }

  stop() {
    this.following = undefined;
    if (this.flight || this.cruise) this.target = this.shot;
    this.flight = undefined;
    this.leg = undefined;
    this.focused = undefined;
    this.cruise = false;
  }

  overview() { this.stop(); this.target = this.frame; }

  pan(dx: number, dy: number) {
    this.stop();
    const { x, y, zoom } = this.target;
    this.target = this.limit({ x: x - dx / this.scale, y: y - dy / this.scale, zoom });
  }

  zoomBy(factor: number, px = this.width / 2, py = this.height / 2) {
    this.stop();
    const old = this.target;
    const zoom = clamp(old.zoom * factor, 1, 8);
    if (zoom === 1 && factor < 1) {
      this.overview();
      return;
    }
    const shift = (1 / old.zoom - 1 / zoom) / this.fit;
    this.target = this.limit({ zoom, x: old.x + (px - this.width / 2) * shift,
      y: old.y + (py - this.height / 2) * shift });
  }

  private preset({ id, kind }: SeaFocus): Shot {
    const island = this.islands.find(i => i.id === id);
    if (!island) return this.frame;
    const fitIsland = Math.min(this.width / 1860, this.height / 1060) / this.fit;
    return { x: island.x, y: island.y - (kind === 'town' ? 85 : 0),
      zoom: clamp(fitIsland * (kind === 'town' ? 2.1 : 1), 1, 8) };
  }

  focus(id: string, kind: SeaFocus['kind'], land = false) {
    if (!this.islands.some(i => i.id === id)) return;
    this.stop();
    this.focused = { id, kind };
    this.target = this.preset(this.focused);
    this.flight = { from: this.shot, to: this.target, elapsed: 0,
      duration: land ? .72 : 1.15, landing: land ? id : undefined };
  }

  enter(id: string) { this.focus(id, 'island', true); }

  recall(shot: Shot) {
    this.stop();
    this.target = this.limit(shot);
    this.flight = { from: this.shot, to: this.target, elapsed: 0, duration: 1.15 };
  }

  tour(start?: string) {
    if (!this.islands.length) return;
    if (!this.leg || (start && this.leg.id !== start)) {
      this.stop();
      const id = this.islands.find(i => i.id === start)?.id ?? this.nearest()!.id;
      const to = this.preset({ id, kind: 'island' });
      const arrived = distance(this.shot, to) < .1 && Math.abs(this.shot.zoom - to.zoom) < .001;
      this.target = this.shot;
      this.leg = { id, phase: arrived ? 1 : 0, from: copyShot(this.shot) };
    }
    this.cruise = true;
  }

  pauseTour() { this.cruise = false; }

  private passage(from: Shot, to: Shot, progress: number): Shot {
    const u = ease(progress);
    const span = distance(from, to);
    const middle = Math.min(from.zoom, to.zoom, Math.max(1, 2.35 - span / 4100));
    // Pull out before crossing a long channel. At midpoint both shores are
    // visible even when the journey began at street level.
    const arc = ease(clamp((span - 400) / 1200, 0, 1)) * Math.sin(Math.PI * u) ** 2;
    const direct = from.zoom + (to.zoom - from.zoom) * u;
    return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u,
      zoom: direct + (middle - direct) * arc };
  }

  // Only an explicit landing may change the active settlement. Preview,
  // bookmark recall and timed crossings share the same continuous sea.
  advance(dt: number, paused: boolean, stay: SeaStay = DEFAULT_STAY): string | undefined {
    const flight = this.flight;
    if (flight) {
      flight.elapsed += dt;
      if (flight.elapsed >= flight.duration) {
        this.flight = undefined;
        this.shot = this.target;
        return flight.landing;
      }
      this.shot = this.passage(flight.from, flight.to, flight.elapsed / flight.duration);
    } else if (this.cruise && this.leg && this.islands.length) {
      if (paused) return;
      const leg = this.leg;
      const index = this.islands.findIndex(i => i.id === leg.id);
      if (index < 0) { this.stop(); this.tour(); return; }
      const to = this.preset({ id: leg.id, kind: 'island' });
      if (leg.phase < 1) {
        const duration = clamp(distance(leg.from, to) / 290, 4, 17);
        leg.phase = Math.min(1, leg.phase + dt / duration);
        this.shot = this.target = this.passage(leg.from, to, leg.phase);
      } else {
        leg.phase += dt / stay;
        if (leg.phase >= 2) {
          const next = this.islands[(index + 1) % this.islands.length];
          this.leg = { id: next.id, from: copyShot(this.shot), phase: 0 };
        }
      }
    } else if (this.shot !== this.target) {
      this.approach(1 - Math.exp(-dt * 15));
    }
  }

  private approach(k: number) {
    const a = this.shot, b = this.target;
    // Interpolate in screen space so the pointer anchor stays still mid-zoom.
    const zoom = a.zoom + (b.zoom - a.zoom) * k;
    const t = k * b.zoom / zoom;
    this.shot = Math.abs(a.zoom - b.zoom) < .0003 && Math.hypot(a.x - b.x, a.y - b.y) < .2
      ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, zoom };
  }
}
