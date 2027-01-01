import type { Vec2 } from '@arcane/schema';
import type { RGB } from './palette';

const CRYSTAL_CORE: RGB = [240, 252, 255];
const CRYSTAL_INNER: RGB = [140, 226, 255];
const CRYSTAL_EDGE: RGB = [72, 154, 214];
const STONE_LIGHT: RGB = [104, 112, 140];
const STONE_MID: RGB = [62, 70, 94];
const STONE_DARK: RGB = [40, 46, 64];

const CRYSTAL_HALF_WIDTH = 3;
const CRYSTAL_HALF_HEIGHT = 4;
const GLOW_LIMIT = 1.7;
const GLOW_ALPHA = 0.22;

function clampChannel(value: number): number {
  return Math.round(Math.min(255, Math.max(0, value)));
}

function writePixel(
  target: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  color: RGB,
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const offset = (y * width + x) * 4;
  target[offset] = clampChannel(color[0]);
  target[offset + 1] = clampChannel(color[1]);
  target[offset + 2] = clampChannel(color[2]);
  target[offset + 3] = 255;
}

function blendPixel(
  target: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  color: RGB,
  alpha: number,
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const offset = (y * width + x) * 4;
  const inv = 1 - alpha;
  target[offset] = clampChannel((target[offset] ?? 0) * inv + color[0] * alpha);
  target[offset + 1] = clampChannel((target[offset + 1] ?? 0) * inv + color[1] * alpha);
  target[offset + 2] = clampChannel((target[offset + 2] ?? 0) * inv + color[2] * alpha);
  target[offset + 3] = 255;
}

function crystalDistance(dx: number, dy: number): number {
  return Math.abs(dx) / CRYSTAL_HALF_WIDTH + Math.abs(dy) / CRYSTAL_HALF_HEIGHT;
}

export function drawTowerLayer(
  target: Uint8ClampedArray,
  width: number,
  height: number,
  caster: Vec2,
): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Tower layer width and height must be positive integers');
  }
  if (target.length !== width * height * 4) {
    throw new RangeError(`Tower layer buffer must be ${width * height * 4} bytes`);
  }
  const cx = Math.round(caster.x);
  const cy = Math.round(caster.y);

  for (let dy = -CRYSTAL_HALF_HEIGHT - 2; dy <= CRYSTAL_HALF_HEIGHT + 2; dy += 1) {
    for (let dx = -CRYSTAL_HALF_WIDTH - 2; dx <= CRYSTAL_HALF_WIDTH + 2; dx += 1) {
      const d = crystalDistance(dx, dy);
      if (d > 1 && d <= GLOW_LIMIT) {
        const alpha = ((GLOW_LIMIT - d) / (GLOW_LIMIT - 1)) * GLOW_ALPHA;
        blendPixel(target, width, height, cx + dx, cy + dy, CRYSTAL_EDGE, alpha);
      }
    }
  }

  const baseTop = height - 4;
  const shaftStart = cy + 7;
  for (let y = shaftStart; y < baseTop; y += 1) {
    const seam = (y - cy) % 7 === 0;
    for (let dx = -2; dx <= 2; dx += 1) {
      let color = STONE_MID;
      if (dx === -2) color = STONE_LIGHT;
      else if (dx === 2) color = STONE_DARK;
      else if (seam) color = STONE_DARK;
      writePixel(target, width, height, cx + dx, y, color);
    }
  }

  for (let y = baseTop; y < height; y += 1) {
    let half = 4;
    let color = STONE_MID;
    if (y === baseTop) {
      half = 3;
      color = STONE_LIGHT;
    } else if (y === height - 1) {
      half = 5;
      color = STONE_DARK;
    }
    for (let dx = -half; dx <= half; dx += 1) {
      writePixel(target, width, height, cx + dx, y, color);
    }
  }

  for (let dx = -3; dx <= 3; dx += 1) {
    writePixel(target, width, height, cx + dx, cy + 5, STONE_LIGHT);
    writePixel(target, width, height, cx + dx, cy + 6, STONE_MID);
  }

  for (let dy = -CRYSTAL_HALF_HEIGHT; dy <= CRYSTAL_HALF_HEIGHT; dy += 1) {
    for (let dx = -CRYSTAL_HALF_WIDTH; dx <= CRYSTAL_HALF_WIDTH; dx += 1) {
      const d = crystalDistance(dx, dy);
      if (d > 1) continue;
      let color = CRYSTAL_EDGE;
      if (d <= 0.25) color = CRYSTAL_CORE;
      else if (d <= 0.6) color = CRYSTAL_INNER;
      writePixel(target, width, height, cx + dx, cy + dy, color);
    }
  }
}
