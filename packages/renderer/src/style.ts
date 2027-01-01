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
  mix: Record<ElementId, number>;
}

export interface RenderTail {
  id: number;
  element: ElementId;
  position: Vec2;
  mass: number;
  temperatureK: number;
}

export interface RenderState {
  width: number;
  height: number;
  amounts: Record<ElementId, Float32Array>;
  temperature: Float32Array;
  bodies: readonly RenderBody[];
  ambient: RenderAmbient;
  tails?: readonly RenderTail[];
  tick?: number;
  tailFlickerCells?: number;
}

export interface ThermalStop {
  temperatureK: number;
  color: RGB;
}

export const THERMAL_RAMP: readonly ThermalStop[] = [
  { temperatureK: 480, color: [36, 6, 5] },
  { temperatureK: 560, color: [150, 26, 18] },
  { temperatureK: 680, color: [255, 45, 32] },
  { temperatureK: 760, color: [255, 167, 0] },
  { temperatureK: 830, color: [255, 233, 74] },
  { temperatureK: 880, color: [255, 255, 255] },
  { temperatureK: 1600, color: [190, 226, 255] },
];

const HOT_REFERENCE_DELTA_K = 500;
const COLD_REFERENCE_DELTA_K = 300;
const MAX_TINT = 0.8;
const MIN_BRIGHTNESS = 0.45;
const BRIGHTNESS_REFERENCE = 1.5;
const BODY_GAIN = 1.1;
const BODY_ALPHA = 0.92;
const BODY_EDGE_COOLING_K = 220;
const BODY_GLOW_EXTRA_CELLS = 1.5;
const BODY_GLOW_ALPHA = 0.2;
const TAIL_GAIN = 1.1;
const TAIL_ALPHA = 0.85;

const CONCENTRATION_START = 1.3;
const CONCENTRATION_FULL = 1.8;
const DEVIATION_START = 0.15;
const DEVIATION_FULL = 0.45;
const THERMAL_START_K = 10;
const THERMAL_FULL_K = 60;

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

function ramp01(value: number, start: number, full: number): number {
  return clamp((value - start) / (full - start), 0, 1);
}

function hash01(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function tailFlickerOffset(parcelId: number, tick: number, flickerCells: number): number {
  if (flickerCells === 0) return 0;
  return (hash01(parcelId, tick) * 2 - 1) * flickerCells;
}

function ambientShares(mix: Record<ElementId, number>): Record<ElementId, number> {
  let sum = 0;
  for (const id of ELEMENT_IDS) {
    const value = mix[id];
    if (value > 0) sum += value;
  }
  const shares = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) {
    const value = mix[id];
    shares[id] = sum > 0 && value > 0 ? value / sum : 0;
  }
  return shares;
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

function compositionBodyColor(body: RenderBody, palette: RenderPalette, ambientTemp: number): RGB {
  const { color: base, total } = averageColor(body.composition, palette);
  const untinted: RGB = total > 0 ? base : [palette.hot[0], palette.hot[1], palette.hot[2]];
  const tinted = tintForTemperature(untinted, body.temperatureK - ambientTemp, palette);
  return [tinted[0] * BODY_GAIN, tinted[1] * BODY_GAIN, tinted[2] * BODY_GAIN];
}

export function thermalColorForTemperature(temperatureK: number): RGB | null {
  const first = THERMAL_RAMP[0];
  const last = THERMAL_RAMP[THERMAL_RAMP.length - 1];
  if (!first || !last) return null;
  if (!(temperatureK >= first.temperatureK)) return null;
  if (temperatureK >= last.temperatureK) return [last.color[0], last.color[1], last.color[2]];
  for (let i = 1; i < THERMAL_RAMP.length; i += 1) {
    const hi = THERMAL_RAMP[i];
    const lo = THERMAL_RAMP[i - 1];
    if (!hi || !lo) continue;
    if (temperatureK <= hi.temperatureK) {
      const t = (temperatureK - lo.temperatureK) / (hi.temperatureK - lo.temperatureK);
      return mixColor(lo.color, hi.color, t);
    }
  }
  return [last.color[0], last.color[1], last.color[2]];
}

export function assertRenderState(state: RenderState): void {
  const { width, height, amounts, temperature } = state;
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
}

export function renderSimToRGBA(
  state: RenderState,
  palette: RenderPalette,
  out?: Uint8ClampedArray,
): Uint8ClampedArray {
  const { width, height, amounts, temperature, bodies, ambient } = state;
  const tails = state.tails ?? [];
  assertRenderState(state);
  const cellCount = width * height;
  const byteLength = cellCount * 4;
  if (out !== undefined && out.length !== byteLength) {
    throw new RangeError(`Output buffer must be ${byteLength} bytes`);
  }
  const target = out ?? new Uint8ClampedArray(byteLength);
  const density = Math.max(ambient.density, 1e-6);
  const ambientTemp = ambient.temperatureK;
  const background = palette.background;
  const shares = ambientShares(ambient.mix);

  const paintBackground = (offset: number): void => {
    target[offset] = background[0];
    target[offset + 1] = background[1];
    target[offset + 2] = background[2];
    target[offset + 3] = 255;
  };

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
      paintBackground(offset);
      continue;
    }
    let deviation = 0;
    for (const id of ELEMENT_IDS) {
      const share = (amounts[id][i] ?? 0) / total;
      deviation += Math.abs(share - (shares[id] ?? 0));
    }
    deviation *= 0.5;
    const concentration = total / density;
    const deltaT = (temperature[i] ?? ambientTemp) - ambientTemp;
    const visibility = Math.max(
      ramp01(concentration, CONCENTRATION_START, CONCENTRATION_FULL),
      ramp01(deviation, DEVIATION_START, DEVIATION_FULL),
      ramp01(Math.abs(deltaT), THERMAL_START_K, THERMAL_FULL_K),
    );
    if (visibility <= 0) {
      paintBackground(offset);
      continue;
    }
    if (visibility < 1) {
      const x = i % width;
      const y = (i - x) / width;
      if (hash01(x, y) >= visibility) {
        paintBackground(offset);
        continue;
      }
    }
    let color: RGB = [r / total, g / total, b / total];
    color = tintForTemperature(color, deltaT, palette);
    const brightness =
      MIN_BRIGHTNESS + (1 - MIN_BRIGHTNESS) * clamp(total / (density * BRIGHTNESS_REFERENCE), 0, 1);
    target[offset] = clampChannel(color[0] * brightness);
    target[offset + 1] = clampChannel(color[1] * brightness);
    target[offset + 2] = clampChannel(color[2] * brightness);
    target[offset + 3] = 255;
  }

  if (tails.length > 0) {
    const tick = state.tick ?? 0;
    const flickerCells = state.tailFlickerCells ?? 0;
    for (const tail of tails) {
      if (!(tail.mass > 0)) continue;
      const offset = tailFlickerOffset(tail.id, tick, flickerCells);
      const cx = Math.round(tail.position.x + offset);
      const cy = Math.round(tail.position.y);
      if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
      const base = palette.elements[tail.element];
      const tinted = tintForTemperature(base, tail.temperatureK - ambientTemp, palette);
      const color: RGB = [tinted[0] * TAIL_GAIN, tinted[1] * TAIL_GAIN, tinted[2] * TAIL_GAIN];
      blendInto(target, (cy * width + cx) * 4, color, TAIL_ALPHA);
    }
  }

  for (const body of bodies) {
    if (!(body.radius > 0) || body.mass <= 0) continue;
    const outer = body.radius + 0.5;
    const ramped = thermalColorForTemperature(body.temperatureK) !== null;
    const fallbackColor = compositionBodyColor(body, palette, ambientTemp);
    const edgeTemp =
      body.temperatureK > ambientTemp
        ? Math.max(ambientTemp, body.temperatureK - BODY_EDGE_COOLING_K)
        : body.temperatureK;
    const glowColor = ramped ? thermalColorForTemperature(edgeTemp) : null;
    const glowOuter = outer + BODY_GLOW_EXTRA_CELLS;
    const extent = ramped ? glowOuter : outer;
    const minX = Math.max(0, Math.floor(body.position.x - extent));
    const maxX = Math.min(width - 1, Math.ceil(body.position.x + extent));
    const minY = Math.max(0, Math.floor(body.position.y - extent));
    const maxY = Math.min(height - 1, Math.ceil(body.position.y + extent));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - body.position.x;
        const dy = y - body.position.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const offset = (y * width + x) * 4;
        if (dist >= outer) {
          if (ramped && glowColor && dist < glowOuter) {
            const alpha = (1 - (dist - outer) / BODY_GLOW_EXTRA_CELLS) * BODY_GLOW_ALPHA;
            if (alpha > 0) blendInto(target, offset, glowColor, alpha);
          }
          continue;
        }
        const alpha = clamp(outer - dist, 0, 1) * BODY_ALPHA;
        if (alpha <= 0) continue;
        let color = fallbackColor;
        if (ramped) {
          const u = dist / outer;
          const localTemp = edgeTemp + (body.temperatureK - edgeTemp) * (1 - u * u);
          color = thermalColorForTemperature(localTemp) ?? fallbackColor;
        }
        blendInto(target, offset, color, alpha);
      }
    }
  }

  return target;
}
