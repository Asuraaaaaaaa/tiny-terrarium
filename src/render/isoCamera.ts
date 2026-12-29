import { getUnlockedBounds, tileAt } from '../world/mapGen';
import { MAX_POPULATION, populationCap } from '../world/tribeSize';
import type { WallpaperFraming, WorldState } from '../world/types';

export const TILE_W = 54;
export const TILE_H = 27;
export const ELEV_STEP = 14;

export interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
  targetPanX: number;
  targetPanY: number;
  targetZoom: number;
}

export function createCamera(): CameraState {
  return {
    panX: 0,
    panY: 0,
    zoom: 1,
    targetPanX: 0,
    targetPanY: 0,
    targetZoom: 1,
  };
}

export function computeFitCameraForUnlocked(
  viewW: number,
  viewH: number,
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH'>,
): { panX: number; panY: number; zoom: number } {
  if (world.gridW > 42) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const t of world.tiles) {
      if (!t.unlocked || t.terrain === 'sky_void') continue;
      const { ix, iy } = gridToIsoLocal(t.gx, t.gy, t.elevation, world.gridW, world.gridH);
      left = Math.min(left, ix);
      right = Math.max(right, ix);
      top = Math.min(top, iy);
      bottom = Math.max(bottom, iy);
    }
    if (left <= right) return {
      panX: -(left + right) / 2, panY: -(top + bottom) / 2,
      zoom: Math.min(1.65, viewW * .94 / (right - left + 160), viewH * .91 / (bottom - top + 220)),
    };
  }
  const b = getUnlockedBounds(world);
  const cx = (world.gridW - 1) * 0.5;
  const cy = (world.gridH - 1) * 0.5;

  const midGx = (b.minGx + b.maxGx) * 0.5;
  const midGy = (b.minGy + b.maxGy) * 0.5;
  const spanX = Math.max(12, b.maxGx - b.minGx + 3);
  const spanY = Math.max(12, b.maxGy - b.minGy + 3);

  const isoCenterX = ((midGx - cx) - (midGy - cy)) * (TILE_W * 0.5);
  const isoCenterY = ((midGx - cx) + (midGy - cy)) * (TILE_H * 0.5);

  const diamondW = (spanX + spanY) * (TILE_W * 0.5);
  const diamondH = (spanX + spanY) * (TILE_H * 0.5) + 110;

  const fitX = (viewW * 0.94) / diamondW;
  const fitY = (viewH * 0.92) / diamondH;
  const zoom = Math.min(1.65, Math.min(fitX, fitY) * 1.06);

  return {
    panX: -isoCenterX,
    panY: -isoCenterY + 18,
    zoom,
  };
}

export function computeWallpaperCamera(
  viewW: number,
  viewH: number,
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH' | 'buildings' | 'wallpaperFraming' | 'customWallpaperCamera' | 'populationCap'>,
  framing: WallpaperFraming = world.wallpaperFraming ?? 'overview',
): { panX: number; panY: number; zoom: number } {
  if (framing === 'custom' && world.customWallpaperCamera) {
    const c = world.customWallpaperCamera;
    if (Number.isFinite(c.panX) && Number.isFinite(c.panY) && Number.isFinite(c.zoom)) {
      return {
        panX: Math.max(-1580, Math.min(1580, c.panX)),
        panY: Math.max(-1100, Math.min(1100, c.panY)),
        zoom: Math.max(0.45, Math.min(2.8, c.zoom)),
      };
    }
  }
  const overview = computeFitCameraForUnlocked(viewW, viewH, world);
  if (framing === 'overview') {
    // Leave more desktop around smaller villages. This is reversible even
    // when a player has already developed the entire map.
    const scale = 1 - (MAX_POPULATION - populationCap(world)) / 200;
    return { ...overview, zoom: overview.zoom * scale };
  }

  // Immersive full-bleed framing: zoom in ~30% so the village fills the desktop warmly
  // while nudging gently toward the settlement's active building centroid.
  let panX = overview.panX;
  let panY = overview.panY;
  if (world.buildings && world.buildings.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const b of world.buildings) {
      const elev = tileAt(world, b.gx, b.gy)?.elevation ?? 1;
      const iso = gridToIsoLocal(b.gx, b.gy, elev, world.gridW, world.gridH);
      sx += -iso.ix;
      sy += -iso.iy + 16;
    }
    const avgX = sx / world.buildings.length;
    const avgY = sy / world.buildings.length;
    // Blend gently toward settlement heart while keeping the eastern floating sky-isle in frame
    panX = overview.panX * 0.76 + avgX * 0.24;
    panY = overview.panY * 0.68 + avgY * 0.32;
  }
  return {
    panX: Math.max(-1580, Math.min(1580, panX)),
    panY: Math.max(-1100, Math.min(1100, panY)),
    zoom: Math.max(0.85, Math.min(2.15, overview.zoom * 1.24)),
  };
}

export function updateCamera(cam: CameraState, dt: number): void {
  const k = Math.min(1, dt * 6.5);
  cam.panX += (cam.targetPanX - cam.panX) * k;
  cam.panY += (cam.targetPanY - cam.panY) * k;
  cam.zoom += (cam.targetZoom - cam.zoom) * k;
}

export function gridToIsoLocal(
  gx: number,
  gy: number,
  elevation: number,
  gridW: number,
  gridH: number,
): { ix: number; iy: number } {
  const cx = (gridW - 1) * 0.5;
  const cy = (gridH - 1) * 0.5;
  const dx = gx - cx;
  const dy = gy - cy;
  return {
    ix: (dx - dy) * (TILE_W * 0.5),
    iy: (dx + dy) * (TILE_H * 0.5) - elevation * ELEV_STEP,
  };
}

export function gridToScreen(
  gx: number,
  gy: number,
  elevation: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  gridW: number,
  gridH: number,
): { x: number; y: number } {
  const { ix, iy } = gridToIsoLocal(gx, gy, elevation, gridW, gridH);
  return {
    x: viewW * 0.5 + (ix + cam.panX) * cam.zoom,
    y: viewH * 0.52 + (iy + cam.panY) * cam.zoom,
  };
}

export function screenToGrid(
  sx: number,
  sy: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  world: WorldState,
): { gx: number; gy: number } | null {
  const cx = (world.gridW - 1) * 0.5;
  const cy = (world.gridH - 1) * 0.5;

  for (let testElev = 4; testElev >= 0; testElev--) {
    const isoX = (sx - viewW * 0.5) / cam.zoom - cam.panX;
    const isoY = (sy - viewH * 0.52) / cam.zoom - cam.panY + testElev * ELEV_STEP;

    const a = isoX / (TILE_W * 0.5);
    const b = isoY / (TILE_H * 0.5);
    const gx = Math.round((a + b) * 0.5 + cx);
    const gy = Math.round((b - a) * 0.5 + cy);

    const t = tileAt(world, gx, gy);
    if (t && t.unlocked && t.elevation === testElev) {
      return { gx, gy };
    }
  }

  const isoX = (sx - viewW * 0.5) / cam.zoom - cam.panX;
  const isoY = (sy - viewH * 0.52) / cam.zoom - cam.panY + ELEV_STEP;
  const a = isoX / (TILE_W * 0.5);
  const b = isoY / (TILE_H * 0.5);
  const gx = Math.round((a + b) * 0.5 + cx);
  const gy = Math.round((b - a) * 0.5 + cy);
  if (gx >= 0 && gy >= 0 && gx < world.gridW && gy < world.gridH) {
    return { gx, gy };
  }
  return null;
}
