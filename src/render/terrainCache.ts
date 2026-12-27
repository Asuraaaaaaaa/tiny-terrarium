import { tileAt } from '../world/mapGen';
import type { Tile, WorldState } from '../world/types';
import { ELEV_STEP, gridToIsoLocal, TILE_H, TILE_W } from './isoCamera';
import { type BiomeArtPalette, getSeasonalPalette } from './palette';

// Offscreen static terrain cache: redraws ONLY when roads/bridges/seasons/unlocked islands change!
// Cuts wallpaper CPU usage dramatically even on 42x42 multi-island worlds.
export class TerrainCache {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cachedKey = '';
  public originX = 0;
  public originY = 0;
  public width = 0;
  public height = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
  }

  public getCanvas(world: WorldState): HTMLCanvasElement {
    const key = `${world.seed}_${world.biome}_${world.season}_${world.terrainVersion}_${world.unlockedZones.length}`;
    if (key !== this.cachedKey) {
      this.rebuild(world);
      this.cachedKey = key;
    }
    return this.canvas;
  }

  private rebuild(world: WorldState): void {
    const padX = 120;
    const padY = 140;
    const totalIsoW = (world.gridW + world.gridH) * (TILE_W * 0.5);
    const totalIsoH = (world.gridW + world.gridH) * (TILE_H * 0.5) + 180;

    this.width = Math.ceil(totalIsoW + padX * 2);
    this.height = Math.ceil(totalIsoH + padY * 2);
    this.originX = this.width * 0.5;
    this.originY = this.height * 0.5;

    this.canvas.width = this.width;
    this.canvas.height = this.height;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const pal = getSeasonalPalette(world.biome, world.season);
    const hw = TILE_W * 0.5;
    const hh = TILE_H * 0.5;

    for (let sum = 0; sum <= world.gridW + world.gridH - 2; sum++) {
      for (let gx = 0; gx < world.gridW; gx++) {
        const gy = sum - gx;
        if (gy < 0 || gy >= world.gridH) continue;
        const tile = world.tiles[gy * world.gridW + gx];
        if (!tile.unlocked || tile.terrain === 'sky_void') continue;
        const { ix, iy } = gridToIsoLocal(gx, gy, tile.elevation, world.gridW, world.gridH);
        this.drawTile(ctx, world, tile, this.originX + ix, this.originY + iy, hw, hh, pal);
      }
    }
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    tile: Tile,
    x: number,
    y: number,
    hw: number,
    hh: number,
    pal: BiomeArtPalette,
  ): void {
    const south = tileAt(world, tile.gx, tile.gy + 1);
    const east = tileAt(world, tile.gx + 1, tile.gy);

    const southVoid = !south || !south.unlocked || south.terrain === 'sky_void';
    const eastVoid = !east || !east.unlocked || east.terrain === 'sky_void';

    const dropLeft = southVoid
      ? (tile.zone === 'sky_isle' ? 2.4 : tile.elevation + 2.1) * ELEV_STEP
      : south && tile.elevation > south.elevation
        ? (tile.elevation - south.elevation) * ELEV_STEP
        : 0;

    const dropRight = eastVoid
      ? (tile.zone === 'sky_isle' ? 2.4 : tile.elevation + 2.1) * ELEV_STEP
      : east && tile.elevation > east.elevation
        ? (tile.elevation - east.elevation) * ELEV_STEP
        : 0;

    if (dropLeft > 0) {
      ctx.fillStyle = tile.terrain === 'stone' || tile.zone === 'sky_isle' ? pal.cliffLeft : pal.soilLeft;
      ctx.beginPath();
      ctx.moveTo(x - hw, y);
      ctx.lineTo(x, y + hh);
      ctx.lineTo(x, y + hh + dropLeft);
      ctx.lineTo(x - hw, y + dropLeft);
      ctx.closePath();
      ctx.fill();
      if (southVoid) {
        ctx.fillStyle = tile.zone === 'sky_isle' ? '#56758c' : pal.cliffLeft;
        ctx.beginPath();
        ctx.moveTo(x - hw, y + dropLeft * 0.45);
        ctx.lineTo(x, y + hh + dropLeft * 0.45);
        ctx.lineTo(x, y + hh + dropLeft);
        ctx.lineTo(x - hw, y + dropLeft);
        ctx.closePath();
        ctx.fill();
        if (tile.zone === 'sky_isle') {
          // Mystical crystalline underside glow on floating Sky Isle
          ctx.fillStyle = 'rgba(136, 224, 255, 0.22)';
          ctx.beginPath();
          ctx.ellipse(x, y + hh + dropLeft + 6, hw * 0.85, hh * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (dropRight > 0) {
      ctx.fillStyle = tile.terrain === 'stone' || tile.zone === 'sky_isle' ? pal.cliffRight : pal.soilRight;
      ctx.beginPath();
      ctx.moveTo(x + hw, y);
      ctx.lineTo(x, y + hh);
      ctx.lineTo(x, y + hh + dropRight);
      ctx.lineTo(x + hw, y + dropRight);
      ctx.closePath();
      ctx.fill();
      if (eastVoid) {
        ctx.fillStyle = pal.cliffRight;
        ctx.beginPath();
        ctx.moveTo(x + hw, y + dropRight * 0.45);
        ctx.lineTo(x, y + hh + dropRight * 0.45);
        ctx.lineTo(x, y + hh + dropRight);
        ctx.lineTo(x + hw, y + dropRight);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Smooth organic grass & water tinting (no jarring checkerboard)
    const wave = Math.sin(tile.gx * 0.36 + tile.gy * 0.24) + Math.cos(tile.gy * 0.32 - tile.gx * 0.16);
    const fill =
      tile.terrain === 'water'
        ? wave > 0
          ? pal.waterShallow
          : pal.waterDeep
        : tile.terrain === 'sand'
          ? pal.sand
          : tile.terrain === 'stone'
            ? pal.stoneTop
            : tile.terrain === 'forest_floor'
              ? pal.forestFloor
              : wave > 0.55
                ? pal.grassLight
                : wave > -0.45
                  ? pal.grassMid
                  : pal.grassDark;

    if (tile.terrain === 'water') {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(x, y - hh + 2);
      ctx.lineTo(x + hw + 0.6, y + 2);
      ctx.lineTo(x, y + hh + 2.6);
      ctx.lineTo(x - hw - 0.6, y + 2);
      ctx.closePath();
      ctx.fill();

      // Draw wood or stone arch bridge!
      if (tile.bridge) {
        const isStone = tile.bridgeMaterial === 'stone';
        ctx.fillStyle = isStone ? '#cfc9bd' : '#a9794b';
        ctx.beginPath();
        ctx.moveTo(x, y - hh - 2);
        ctx.lineTo(x + hw * 0.96, y - 2);
        ctx.lineTo(x, y + hh - 2);
        ctx.lineTo(x - hw * 0.96, y - 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = isStone ? '#8c8578' : '#6e4928';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x - hw * 0.72, y - hh * 0.25 - 5);
        ctx.lineTo(x + hw * 0.2, y - hh * 0.8 - 5);
        ctx.moveTo(x - hw * 0.2, y + hh * 0.8 - 5);
        ctx.lineTo(x + hw * 0.72, y + hh * 0.25 - 5);
        ctx.stroke();
      }
      return;
    }

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x, y - hh);
    ctx.lineTo(x + hw + 0.7, y);
    ctx.lineTo(x, y + hh + 0.7);
    ctx.lineTo(x - hw - 0.7, y);
    ctx.closePath();
    ctx.fill();

    // Soft ridge highlight
    if (tile.elevation >= 2) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x - hw * 0.9, y);
      ctx.lineTo(x, y - hh * 0.9);
      ctx.lineTo(x + hw * 0.9, y);
      ctx.stroke();
    }

    // Protected Garden Park — lush lavender & sakura petal carpet with low stone trim!
    if (tile.protectedPark) {
      ctx.fillStyle = pal.snowCovered ? 'rgba(225, 240, 255, 0.45)' : 'rgba(255, 188, 214, 0.34)';
      ctx.beginPath();
      ctx.ellipse(x, y, hw * 0.62, hh * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!pal.snowCovered) {
        const dots = [
          [-6, -1, '#ff9ec2'],
          [5, 2, '#c59bff'],
          [1, -3, '#ffe478'],
          [-3, 3, '#ffc2d8'],
        ] as const;
        for (const [dx, dy, col] of dots) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Subtle hand-painted grass tufts, cliff grain & meadow wildflowers so tiles never look flat!
    if (tile.terrain === 'grass' && !tile.buildingId && tile.roadLevel === 0 && !pal.snowCovered) {
      const h = (tile.gx * 73 + tile.gy * 41) % 19;
      // Organic hand-drawn grass blade clusters
      if (h % 3 === 0) {
        ctx.strokeStyle = 'rgba(46, 84, 38, 0.24)';
        ctx.lineWidth = 1.0;
        const bx = x + ((h - 9) * 0.9);
        const by = y + ((h % 5) - 2);
        ctx.beginPath();
        ctx.moveTo(bx, by + 1);
        ctx.lineTo(bx - 2, by - 3.2);
        ctx.moveTo(bx + 1.5, by + 1);
        ctx.lineTo(bx + 2.5, by - 2.8);
        ctx.stroke();
      }
      if (!tile.resource && (h === 0 || h === 7 || h === 13)) {
        ctx.fillStyle =
          h === 0 ? 'rgba(255, 236, 140, 0.85)' : h === 7 ? 'rgba(255, 194, 214, 0.85)' : 'rgba(218, 194, 255, 0.82)';
        ctx.beginPath();
        ctx.arc(x - 5, y + 1, 1.5, 0, Math.PI * 2);
        ctx.arc(x + 4, y - 2, 1.3, 0, Math.PI * 2);
        ctx.arc(x - 1, y + 3.2, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (tile.terrain === 'stone' && !tile.buildingId) {
      // Subtle rocky surface speckles & crack lines
      const h = (tile.gx * 29 + tile.gy * 53) % 11;
      if (h < 4) {
        ctx.strokeStyle = 'rgba(60, 68, 78, 0.22)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(x - 5, y);
        ctx.lineTo(x + 2, y - 2);
        ctx.lineTo(x + 6, y + 1.5);
        ctx.stroke();
      }
    }

    // Connected organic footpaths & cobblestone avenues
    if (tile.roadLevel > 0) {
      const roadColor = tile.roadLevel === 2 ? pal.roadStone : pal.roadDirt;
      const connects = (nx: number, ny: number): boolean => {
        const nt = tileAt(world, nx, ny);
        return Boolean(nt && nt.unlocked && (nt.roadLevel > 0 || nt.bridge || nt.buildingId));
      };
      const roadW = tile.roadLevel === 2 ? 9.5 : 7.4;

      ctx.save();
      ctx.strokeStyle = roadColor;
      ctx.lineWidth = roadW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const neighbors: Array<[number, number, number, number]> = [
        [tile.gx + 1, tile.gy, x + hw * 0.5, y + hh * 0.5],
        [tile.gx - 1, tile.gy, x - hw * 0.5, y - hh * 0.5],
        [tile.gx, tile.gy + 1, x - hw * 0.5, y + hh * 0.5],
        [tile.gx, tile.gy - 1, x + hw * 0.5, y - hh * 0.5],
      ];

      let drew = false;
      ctx.beginPath();
      for (const [nx, ny, ex, ey] of neighbors) {
        if (connects(nx, ny)) {
          ctx.moveTo(x, y);
          ctx.lineTo(ex, ey);
          drew = true;
        }
      }
      ctx.stroke();

      ctx.fillStyle = roadColor;
      ctx.beginPath();
      ctx.ellipse(x, y, drew ? roadW * 0.58 : hw * 0.34, drew ? roadW * 0.34 : hh * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      if (tile.roadLevel === 2) {
        ctx.strokeStyle = 'rgba(92, 86, 78, 0.24)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.arc(x - 3.5, y - 0.8, 2, 0, Math.PI * 2);
        ctx.arc(x + 3.5, y + 1.2, 1.8, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
