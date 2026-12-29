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
type Shot = Point & { zoom: number };

// A pin on a surviving island keeps its exact composition. A pin on the
// departed island returns to the new overview, preserving the cruise setting.
export function reframeAfterRemoval(view: SeaView, tribes: MapTribe[], id: string): SeaView {
  const island = chart(tribes).find(i => i.id === id);
  if (!island || Math.abs(view.x - island.x) > 920 || Math.abs(view.y - island.y) > 500) return view;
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
  private timer = 0;
  private flight?: { to: Island; from: Shot; elapsed: number };
  cruise = false;

  layout(tribes: MapTribe[], width: number, height: number) {
    if (this.width === width && this.height === height && tribes.length === this.islands.length &&
        tribes.every((t, i) => t.id === this.islands[i].id)) return;
    this.islands = chart(tribes);
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const xs = this.islands.map(i => i.x), ys = this.islands.map(i => i.y);
    const left = Math.min(...xs), top = Math.min(...ys);
    this.extent = { x: (Math.max(...xs) - left) / 2, y: (Math.max(...ys) - top) / 2 };
    this.frame = { x: left + this.extent.x, y: top + this.extent.y, zoom: 1 };
    this.fit = Math.min(this.width * .94 / (2 * this.extent.x + 1840),
      this.height * .86 / (2 * this.extent.y + 1000));
    if (this.target.zoom === 1 && !this.cruise) this.shot = this.target = this.frame;
  }

  get scale() { return this.fit * this.shot.zoom; }
  get moving() { return this.cruise || !!this.flight || this.shot !== this.target; }
  save(): SeaView { return { ...this.target, cruise: this.cruise }; }

  private limit({ x, y, zoom }: Shot): Shot {
    // Leave room to compose around desktop icons even at the widest zoom.
    const span = (half: number, padding: number) =>
      Math.min(half + padding * .8, (half + padding) * (.28 + .87 * (1 - 1 / zoom)));
    const dx = span(this.extent.x, 920), dy = span(this.extent.y, 500);
    return { x: clamp(x, this.frame.x - dx, this.frame.x + dx),
      y: clamp(y, this.frame.y - dy, this.frame.y + dy), zoom: Math.min(8, zoom) };
  }

  restore(view?: SeaView) {
    this.flight = undefined;
    this.timer = 0;
    this.cruise = !!view?.cruise;
    this.shot = this.target = view ? this.limit(view) : this.frame;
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
    if (this.flight || this.cruise) this.target = this.shot;
    this.flight = undefined;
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

  enter(id: string) {
    this.stop();
    const to = this.islands.find(i => i.id === id);
    if (to) this.flight = { to, from: this.shot, elapsed: 0 };
  }

  tour() {
    this.stop();
    this.cruise = true;
    this.timer = 0;
  }

  // Only a completed, explicit landing can change the active settlement.
  advance(dt: number, paused: boolean): string | undefined {
    const flight = this.flight;
    if (flight) {
      flight.elapsed += dt;
      const u = ease(Math.min(1, flight.elapsed / .72));
      const { from, to } = flight;
      const z = Math.min(8, Math.min(this.width / 1730, this.height / 930) / this.fit);
      this.shot = this.target = {
        x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u,
        zoom: from.zoom + (z - from.zoom) * u * u,
      };
      if (u === 1) {
        this.flight = undefined;
        return to.id;
      }
    } else if (this.cruise && this.islands.length) {
      if (paused) return;
      this.timer += dt;
      const visit = this.timer / 28;
      const i = Math.floor(visit) % this.islands.length;
      const a = this.islands[i], b = this.islands[(i + 1) % this.islands.length];
      const u = ease(clamp((visit % 1 - .18) / .82, 0, 1));
      const zoom = 2.58 - Math.sin(u * Math.PI) * 1.12;
      this.target = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, zoom };
      this.approach(1 - Math.exp(-dt * .64));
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
