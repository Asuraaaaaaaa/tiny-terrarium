import type { Voyage } from '../world/voyages';
import type { Island, SeaCamera } from './seaCamera';
import type { Point } from './terrainGeometry';

const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
const courses = new WeakMap<Island[], Map<string, Point[]>>();

// Route between south docks via a visibility graph around the reserved island
// footprints. Solve once per pair and chart, never once per boat per frame.
export function course(islands: Island[], from: string, to: string): Point[] {
  let cache = courses.get(islands);
  if (!cache) courses.set(islands, cache = new Map());
  const key = JSON.stringify([from,to]);
  const known = cache.get(key);
  if (known) return known;
  const count = 12, rx = 828, ry = 436;
  const nodes = islands.flatMap(i => Array.from({ length: count }, (_, k) => {
    const a = k * 2 * Math.PI / count;
    return { x: i.x + rx * Math.sin(a), y: i.y + ry * Math.cos(a) };
  }));
  const start = islands.findIndex(i => i.id === from) * count;
  const end = islands.findIndex(i => i.id === to) * count;
  if (start < 0 || end < 0 || start === end) return [];
  function navigable(a: Point, b: Point) {
    const dx = (b.x-a.x)/rx, dy = (b.y-a.y)/ry;
    return islands.every(i => {
      const x = (i.x-a.x)/rx, y = (i.y-a.y)/ry;
      const t = Math.max(0, Math.min(1, (x*dx+y*dy)/(dx*dx+dy*dy)));
      return Math.hypot(x-t*dx,y-t*dy) >= .96;
    });
  }
  const cost = nodes.map(() => Infinity), prev = nodes.map(() => -1);
  const todo = new Set(nodes.map((_, i) => i));
  cost[start] = 0;
  while (todo.size) {
    let u = -1;
    for (const i of todo) if (u < 0 || cost[i] < cost[u]) u = i;
    if (u === end || !Number.isFinite(cost[u])) break;
    todo.delete(u);
    for (const i of todo) {
      const next = cost[u] + distance(nodes[u], nodes[i]);
      if (next < cost[i] && navigable(nodes[u], nodes[i])) {
        cost[i] = next;
        prev[i] = u;
      }
    }
  }
  const points: Point[] = [];
  for (let i = end; i !== -1; i = prev[i]) points.unshift(nodes[i]);
  cache.set(key, points);
  cache.set(JSON.stringify([to,from]), [...points].reverse());
  return points;
}

export function vesselPosition(islands: Island[], v: Voyage) {
  const path = course(islands, v.from, v.to);
  const length = path.reduce((n, p, i) => i ? n + distance(path[i-1], p) : n, 0);
  const progress = v.waiting ? .97 : v.elapsed / v.duration;
  let at = length * progress;
  for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i], span = distance(a, b);
    if (at <= span || i === path.length-1) {
      const u = at/span, dx = b.x-a.x, dy = b.y-a.y;
      // Opposite lanes keep inbound and outbound manifests individually selectable.
      const lane = Math.sin(progress * Math.PI) * 43 / span;
      return { x: a.x + u*dx - lane*dy, y: a.y + u*dy + lane*dx, dx };
    }
    at -= span;
  }
}

export function pickVessel(camera: SeaCamera, point: Point, ships: Voyage[] = []) {
  let best: Voyage | undefined, radius = Math.max(17, camera.scale * 60);
  for (const ship of ships) {
    const pos = vesselPosition(camera.islands, ship);
    if (!pos) continue;
    const d = distance(camera.project(pos), point);
    if (d < radius) { best = ship; radius = d; }
  }
  return best;
}
