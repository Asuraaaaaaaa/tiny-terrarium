import type { RealmState } from './realm';

export interface Route {
  a: string;
  b: string;
  trust: number;
  embargo: number;
  crossings: number;
  last: string;
}

export function bond(realm: Pick<RealmState, 'routes'>, a: string, b: string): Route {
  return realm.routes?.find(r => (r.a === a && r.b === b) || (r.a === b && r.b === a)) ??
    { a, b, trust: 45, embargo: 0, crossings: 0, last: '' };
}

export function relationshipName(r: Route) {
  return r.embargo ? '争端' : r.trust >= 75 ? '同盟' : r.trust >= 55 ? '友好' : r.trust >= 35 ? '往来' : '疏远';
}

export function updateBond(realm: RealmState, route: Route, delta: number, text: string) {
  const rows = realm.routes ??= [];
  if (!rows.includes(route)) rows.push(route);
  route.trust = Math.max(0, Math.min(100, route.trust + delta));
  route.crossings++;
  route.last = text.slice(0, 180);
}

export function restoreRoutes(saved: Route[] | undefined, ids: Set<string>): Route[] {
  const routes: Route[] = [];
  if (!Array.isArray(saved)) return routes;
  for (const r of saved.slice(0, 36)) {
    if (!r || !ids.has(r.a) || !ids.has(r.b) || r.a === r.b ||
        routes.some(t => t.a === r.a && t.b === r.b || t.a === r.b && t.b === r.a)) continue;
    if (!Number.isInteger(r.trust) || r.trust < 0 || r.trust > 100 ||
        !Number.isInteger(r.embargo) || r.embargo < 0 || r.embargo > 3 ||
        !Number.isSafeInteger(r.crossings) || r.crossings < 0 || typeof r.last !== 'string') continue;
    routes.push({ a: r.a, b: r.b, trust: r.trust, embargo: r.embargo, crossings: r.crossings, last: r.last.slice(0,180) });
  }
  return routes;
}
