import { GRID_H, GRID_W, tileAt } from '../world/mapGen';
import type { WallpaperFraming, WorldState } from '../world/types';

export const TILE_W = 54;
export const TILE_H = 27;
export const ELEV_STEP = 14;
const VERTICAL_MARGIN = 220; // tree tops, roofs and the underside of floating islands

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
  // Center on the projected shoreline. Grid dimensions include empty sea,
  // especially when districts extend in just one direction.
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const t of world.tiles) {
    if (!t.unlocked || t.terrain === 'sky_void') continue;
    const { ix, iy } = gridToIsoLocal(t.gx, t.gy, t.elevation, world.gridW, world.gridH);
    left = Math.min(left, ix);
    right = Math.max(right, ix);
    top = Math.min(top, iy);
    bottom = Math.max(bottom, iy);
  }
  if (left > right) return { panX: 0, panY: 0, zoom: 1 };
  return {
    panX: -(left + right) / 2, panY: -(top + bottom) / 2,
    zoom: Math.min(1.65, viewW * .94 / (right - left + 160), viewH * .91 / (bottom - top + VERTICAL_MARGIN)),
  };
}

export function computeWallpaperCamera(
  viewW: number,
  viewH: number,
  world: Pick<WorldState, 'tiles' | 'gridW' | 'gridH' | 'buildings' | 'wallpaperFraming' | 'customWallpaperCamera'>,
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
  const fit = computeFitCameraForUnlocked(viewW, viewH, world);
  if (framing === 'fit') return fit;

  // Use the original 42 × 42 grid as a fixed reference on this display.
  // The saved 'overview' key now means fixed scale. Only 'fit' tracks land size.
  const zoom = Math.max(.45, Math.min(1.65,
    viewW / (GRID_W * TILE_W), viewH / (GRID_H * TILE_H + VERTICAL_MARGIN)));
  if (framing !== 'immersive') return { ...fit, zoom };

  // In close-up, nudge the center toward the settlement's buildings.
  let panX = fit.panX;
  let panY = fit.panY;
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
    panX = fit.panX * 0.76 + avgX * 0.24;
    panY = fit.panY * 0.68 + avgY * 0.32;
  }
  return {
    panX: Math.max(-1580, Math.min(1580, panX)),
    panY: Math.max(-1100, Math.min(1100, panY)),
    zoom: Math.max(0.85, Math.min(2.15, zoom * 1.24)),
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
