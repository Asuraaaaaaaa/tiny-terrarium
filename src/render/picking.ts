import { tileAt } from '../world/mapGen';
import type { WorldState } from '../world/types';
import { getSprite, hitSpriteMask } from './illustrations';
import { gridToScreen, type CameraState } from './isoCamera';
import { bridgeElevation } from './terrainBridge';
import { buildingDesign, houseFacesLeft, roofLift } from './villageArt';

// Only run on a tap. Use the same depth, bridge height and sprite footprint
// as the painter. Ground tools deliberately keep their tile-based targeting.
export function pickSubject(world: WorldState, cam: CameraState, width: number, height: number, x: number, y: number) {
  let best = -Infinity;
  let hit: { gx: number; gy: number; id: string } | undefined;
  const local = (gx: number, gy: number) => {
    const t = tileAt(world, gx, gy);
    const z = t?.bridge ? bridgeElevation(world, t, gx, gy) : t?.elevation ?? 1;
    const pos = gridToScreen(gx, gy, z, cam, width, height, world.gridW, world.gridH);
    return { dx: (x - pos.x) / cam.zoom, dy: (y - pos.y) / cam.zoom };
  };
  for (const subject of [...world.pets, ...world.villagers]) {
    const pet = 'species' in subject;
    const depth = subject.gx + subject.gy + (pet ? .44 : .45);
    if (depth <= best) continue;
    const { dx, dy: groundY } = local(subject.gx, subject.gy);
    const dy = groundY + (pet ? roofLift(world,subject) : 0);
    const h = pet ? 13 : subject.stage === 'child' ? 19 : 27;
    if (dy < -h || dy > 3 || Math.abs(dx) > (pet ? 10 : 7)) continue;
    best = depth;
    hit = subject;
  }
  for (const b of world.buildings) {
    const depth = b.gx + b.gy + .35;
    if (b.progress < 1 || depth <= best) continue;
    const { dx, dy } = local(b.gx, b.gy);
    const [sheet, index, w] = buildingDesign(world, b);
    const sprite = getSprite(sheet, index);
    if (!sprite || Math.abs(dx) > w/2) continue;
    const u = Math.floor((.5 + (houseFacesLeft(world, b) ? -dx : dx) / w) * sprite.w);
    const v = Math.floor(sprite.h + (dy - Math.min(9, w * .15)) * sprite.w / w);
    if (u >= sprite.w || v < 0 || v >= sprite.h) continue;
    if (!hitSpriteMask(sprite, u, v)) continue;
    best = depth;
    hit = b;
  }
  return hit;
}
