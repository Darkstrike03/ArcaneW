import { ELEMENT_IDS } from '@arcane/schema';
import type { ElementId, Vec2 } from '@arcane/schema';
import type { RenderPalette, RGB } from './palette';

export interface RenderBody {
  position: Vec2;
  radius: number;
  mass: number;
  temperatureK: number;
  composition: Record<ElementId, number>;
}

export interface RenderAmbient {
  density: number;
  temperatureK: number;
}

export interface RenderState {
  width: number;
  height: number;
  amounts: Record<ElementId, Float32Array>;
  temperature: Float32Array;
  bodies: readonly RenderBody[];
  ambient: RenderAmbient;
}

const HOT_REFERENCE_DELTA_K = 500;
const COLD_REFERENCE_DELTA_K = 300;
const MAX_TINT = 0.8;
const MIN_BRIGHTNESS = 0.45;
const BODY_GAIN = 1.1;
const BODY_ALPHA = 0.92;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampChannel(value: number): number {
  return Math.round(clamp(value, 0, 255));
}

function mixColor(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function blendInto(target: Uint8ClampedArray, offset: number, color: RGB, alpha: number): void {
  const inv = 1 - alpha;
  target[offset] = clampChannel((target[offset] ?? 0) * inv + color[0] * alpha);
  target[offset + 1] = clampChannel((target[offset + 1] ?? 0) * inv + color[1] * alpha);
  target[offset + 2] = clampChannel((target[offset + 2] ?? 0) * inv + color[2] * alpha);
  target[offset + 3] = 255;
}

function tintForTemperature(color: RGB, deltaK: number, palette: RenderPalette): RGB {
  if (deltaK > 0) {
    return mixColor(color, palette.hot, Math.min(1, deltaK / HOT_REFERENCE_DELTA_K) * MAX_TINT);
  }
  if (deltaK < 0) {
    return mixColor(color, palette.cold, Math.min(1, -deltaK / COLD_REFERENCE_DELTA_K) * MAX_TINT);
  }
  return color;
}

function averageColor(
  composition: Record<ElementId, number>,
  palette: RenderPalette,
): { color: RGB; total: number } {
  let total = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const id of ELEMENT_IDS) {
    const amount = composition[id];
    if (amount <= 0) continue;
    total += amount;
    const c = palette.elements[id];
    r += c[0] * amount;
    g += c[1] * amount;
    b += c[2] * amount;
  }
  if (total <= 0) return { color: [0, 0, 0], total: 0 };
  return { color: [r / total, g / total, b / total], total };
}

export function renderSimToRGBA(
  state: RenderState,
  palette: RenderPalette,
  out?: Uint8ClampedArray,
): Uint8ClampedArray {
  const { width, height, amounts, temperature, bodies, ambient } = state;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('RenderState width and height must be positive integers');
  }
  const cellCount = width * height;
  for (const id of ELEMENT_IDS) {
    if (amounts[id].length !== cellCount) {
      throw new RangeError(`RenderState amounts.${id} must have ${cellCount} cells`);
    }
  }
  if (temperature.length !== cellCount) {
    throw new RangeError(`RenderState temperature must have ${cellCount} cells`);
  }
  const byteLength = cellCount * 4;
  if (out !== undefined && out.length !== byteLength) {
    throw new RangeError(`Output buffer must be ${byteLength} bytes`);
  }
  const target = out ?? new Uint8ClampedArray(byteLength);
  const density = Math.max(ambient.density, 1e-6);
  const ambientTemp = ambient.temperatureK;
  const background = palette.background;

  for (let i = 0; i < cellCount; i += 1) {
    const offset = i * 4;
    let total = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const id of ELEMENT_IDS) {
      const amount = amounts[id][i] ?? 0;
      if (amount <= 0) continue;
      total += amount;
      const c = palette.elements[id];
      r += c[0] * amount;
      g += c[1] * amount;
      b += c[2] * amount;
    }
    if (total <= 1e-6) {
      target[offset] = background[0];
      target[offset + 1] = background[1];
      target[offset + 2] = background[2];
      target[offset + 3] = 255;
      continue;
    }
    let color: RGB = [r / total, g / total, b / total];
    color = tintForTemperature(color, (temperature[i] ?? ambientTemp) - ambientTemp, palette);
    const level = clamp(total / density, 0, 1);
    const brightness = MIN_BRIGHTNESS + (1 - MIN_BRIGHTNESS) * level;
    target[offset] = clampChannel(color[0] * brightness);
    target[offset + 1] = clampChannel(color[1] * brightness);
    target[offset + 2] = clampChannel(color[2] * brightness);
    target[offset + 3] = 255;
  }

  for (const body of bodies) {
    if (!(body.radius > 0) || body.mass <= 0) continue;
    const { color: base, total } = averageColor(body.composition, palette);
    const untinted: RGB = total > 0 ? base : [palette.hot[0], palette.hot[1], palette.hot[2]];
    const tinted = tintForTemperature(untinted, body.temperatureK - ambientTemp, palette);
    const color: RGB = [tinted[0] * BODY_GAIN, tinted[1] * BODY_GAIN, tinted[2] * BODY_GAIN];
    const outer = body.radius + 0.5;
    const minX = Math.max(0, Math.floor(body.position.x - outer));
    const maxX = Math.min(width - 1, Math.ceil(body.position.x + outer));
    const minY = Math.max(0, Math.floor(body.position.y - outer));
    const maxY = Math.min(height - 1, Math.ceil(body.position.y + outer));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - body.position.x;
        const dy = y - body.position.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist >= outer) continue;
        const alpha = clamp(outer - dist, 0, 1) * BODY_ALPHA;
        if (alpha <= 0) continue;
        blendInto(target, (y * width + x) * 4, color, alpha);
      }
    }
  }

  return target;
}
