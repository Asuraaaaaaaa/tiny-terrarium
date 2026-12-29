import { formatClock, nextId } from './mapGen';
import type { ChronicleEntry, Villager, WorldState } from './types';

export function addChronicle(
  world: WorldState,
  text: string,
  tone: ChronicleEntry['tone'] = 'life',
): void {
  world.chronicle.unshift({
    id: nextId('chr'),
    day: world.dayCount,
    season: world.season,
    clock: formatClock(world.timeOfDay),
    text,
    tone,
  });
  if (world.chronicle.length > 160) {
    world.chronicle.length = 160;
  }
}

export function appendDiary(v: Villager, line: string): void {
  v.diary.unshift(line);
  if (v.diary.length > 6) v.diary.length = 6;
}
