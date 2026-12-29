// Camera settings are optional additions to a v4 realm. Keep malformed camera
// data isolated from the settlements when loading an older or edited backup.
export interface SeaShot { x: number; y: number; zoom: number }
export type SeaFocus = { id: string; kind: 'island' | 'town' };
export interface SeaView extends SeaShot {
  cruise: boolean;
  focus?: SeaFocus;
  // 0..1 is the crossing to this island, 1..2 the stay. A stopped cruise can
  // keep its position without advancing while the rest of the world runs.
  leg?: { id: string; from: SeaShot; phase: number };
}
export interface SeaBookmark { id: string; name: string; shot: SeaShot }
export const BOOKMARK_LIMIT = 6;
export const STAYS = [8, 25, 60] as const;
export type SeaStay = typeof STAYS[number];
export const DEFAULT_STAY = 25;

function readShot(value?: SeaShot): SeaShot | undefined {
  if (value && [value.x, value.y, value.zoom].every(Number.isFinite) &&
      Math.abs(value.x) <= 5000 && Math.abs(value.y) <= 4000 && value.zoom >= 1 && value.zoom <= 8) {
    return { x: value.x, y: value.y, zoom: value.zoom };
  }
}

export function readSeaView(view: SeaView | undefined, ids: Set<string>): SeaView | undefined {
  const shot = readShot(view);
  if (!shot || !view || typeof view.cruise !== 'boolean') return;
  const result: SeaView = { ...shot, cruise: view.cruise };
  const { leg, focus } = view;
  const from = readShot(leg?.from);
  if (leg && ids.has(leg.id) && from && Number.isFinite(leg.phase) && leg.phase >= 0 && leg.phase < 2) {
    result.leg = { id: leg.id, from, phase: leg.phase };
  } else if (!view.cruise && focus && ids.has(focus.id) && (focus.kind === 'island' || focus.kind === 'town')) {
    result.focus = { id: focus.id, kind: focus.kind };
  }
  return result;
}

export function readBookmarks(saved?: SeaBookmark[]): SeaBookmark[] {
  const result: SeaBookmark[] = [];
  if (!Array.isArray(saved)) return result;
  for (const item of saved.slice(0, BOOKMARK_LIMIT)) {
    const shot = readShot(item?.shot);
    if (shot && typeof item.id === 'string' && item.id && !result.some(b => b.id === item.id) &&
        typeof item.name === 'string' && item.name.trim()) {
      result.push({ id: item.id, name: item.name.trim().slice(0, 20), shot });
    }
  }
  return result;
}
