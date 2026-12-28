import type { WorldResources } from './types';

export const capacity: WorldResources = { wood: 260, food: 260, stone: 260, herbs: 160, crystal: 160 };

// Old saves may already exceed today's capacity. A deposit must never destroy stock.
export function deposit(stock: WorldResources, key: keyof WorldResources, amount: number): number {
  const added = Math.max(0, Math.min(amount, capacity[key] - stock[key]));
  stock[key] += added;
  return added;
}
