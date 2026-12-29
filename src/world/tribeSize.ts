import type { WorldState } from './types';

// The population of a fully supplied settlement determines how much land
// to open. An already settled district is never cut from the map.
export const tribeSizes = [
  { name: '小村', limit: 30, grid: 42 },
  { name: '小镇', limit: 44, grid: 52 },
  { name: '城镇', limit: 58, grid: 62 },
  { name: '大城', limit: 72, grid: 72 },
] as const;
export const MIN_POPULATION = 5;
export const MAX_POPULATION = tribeSizes[tribeSizes.length - 1].limit;

export function validPopulationCap(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    value >= MIN_POPULATION && value <= MAX_POPULATION;
}

export function populationCap(w: Pick<WorldState, 'populationCap'>) {
  return validPopulationCap(w.populationCap) ? w.populationCap : MAX_POPULATION;
}

export function sizeLevel(w: Pick<WorldState, 'populationCap'>) {
  const cap = populationCap(w);
  return tribeSizes.findIndex(s => cap <= s.limit);
}
