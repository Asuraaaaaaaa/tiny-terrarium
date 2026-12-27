import { randomStream } from './terrainGeometry';

function createRipplesCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 416;
  const g = c.getContext('2d')!;
  const rand = randomStream(347);
  for (let i = 0; i < 7300; i++) {
    const x = rand() * c.width;
    const y = rand() * c.height;
    const tilt = 0.14 * Math.sin(y / 40 + x / 115);
    g.fillStyle = i % 4 ? '#dcffe710' : '#10374e22';
    g.beginPath();
    g.ellipse(x, y, 1 + rand() ** 3 * 12, rand() * 0.85 + 0.2, tilt, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

let backdrop: HTMLCanvasElement | undefined;
let key = '';

export function trimSeaCache(): void {
  if (backdrop) {
    backdrop.width = 0;
    backdrop.height = 0;
    backdrop = undefined;
    key = '';
  }
}

export function paintSea(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  deep: string,
  shallow: string,
  night: boolean,
) {
  const next = [width, height, deep, shallow, night].join('/');
  if (!backdrop || key !== next) {
    backdrop ??= document.createElement('canvas');
    const ratio = Math.min(0.85, Math.sqrt(900_000 / Math.max(1, width * height)));
    backdrop.width = Math.max(64, Math.ceil(width * ratio));
    backdrop.height = Math.max(64, Math.ceil(height * ratio));
    const layer = backdrop.getContext('2d')!;
    layer.scale(backdrop.width / width, backdrop.height / height);
    bakeSea(layer, width, height, deep, shallow, night);
    key = next;
  }
  ctx.drawImage(backdrop, 0, 0, width, height);
}

function bakeSea(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  deep: string,
  shallow: string,
  night: boolean,
) {
  const ocean = ctx.createLinearGradient(width * 0.17, 0, width * 0.87, height);
  ocean.addColorStop(0, shallow);
  ocean.addColorStop(0.44, deep);
  ocean.addColorStop(1, '#164a60');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, width, height);

  // Build ripples transiently and immediately release its GPU backing store after baking.
  const rip = createRipplesCanvas();
  const pat = ctx.createPattern(rip, 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, width, height);
  }
  rip.width = 0;
  rip.height = 0;

  // Bake soft tabletop warm center glow + subtle aerial perspective border once!
  const rad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    20,
    width * 0.5,
    height * 0.48,
    Math.max(width, height) * 0.65,
  );
  rad.addColorStop(0, night ? '#5c82c624' : '#fff8e03d');
  rad.addColorStop(0.62, 'rgba(255, 255, 255, 0)');
  rad.addColorStop(1, night ? 'rgba(10, 18, 36, 0.24)' : 'rgba(224, 238, 244, 0.16)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, width, height);
}
