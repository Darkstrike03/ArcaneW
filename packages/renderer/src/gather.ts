import { ELEMENT_IDS } from '@arcane/schema';
import type { Vec2 } from '@arcane/schema';
import type { RenderPalette, RGB } from './palette';
import { assertRenderState } from './style';
import type { RenderState } from './style';

export interface GatherParticle {
  from: Vec2;
  startFraction: number;
  travelFraction: number;
  color: RGB;
}

export interface GatherPlan {
  target: Vec2;
  durationSeconds: number;
  particles: readonly GatherParticle[];
}

export interface GatherOptions {
  caster: Vec2;
  radiusCells: number;
  durationSeconds: number;
  seed?: number;
  count?: number;
}

const TAU = Math.PI * 2;
const COLOR_LIFT = 0.25;
const MIN_PARTICLES = 24;
const MAX_PARTICLES = 72;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampChannel(value: number): number {
  return Math.round(clamp(value, 0, 255));
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function liftColor(color: RGB): RGB {
  return [
    color[0] + (255 - color[0]) * COLOR_LIFT,
    color[1] + (255 - color[1]) * COLOR_LIFT,
    color[2] + (255 - color[2]) * COLOR_LIFT,
  ];
}

function cellMagiculeColor(
  state: RenderState,
  palette: RenderPalette,
  index: number,
  ambientShares: Record<string, number>,
): RGB {
  let total = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const id of ELEMENT_IDS) {
    const amount = state.amounts[id][index] ?? 0;
    if (amount <= 0) continue;
    total += amount;
    const c = palette.elements[id];
    r += c[0] * amount;
    g += c[1] * amount;
    b += c[2] * amount;
  }
  if (total > 1e-6) return [r / total, g / total, b / total];
  for (const id of ELEMENT_IDS) {
    const share = ambientShares[id] ?? 0;
    if (share <= 0) continue;
    const c = palette.elements[id];
    r += c[0] * share;
    g += c[1] * share;
    b += c[2] * share;
  }
  return [r, g, b];
}

export function createGatherPlan(
  state: RenderState,
  palette: RenderPalette,
  options: GatherOptions,
): GatherPlan {
  assertRenderState(state);
  const { caster, radiusCells, durationSeconds } = options;
  if (!(radiusCells > 0) || !Number.isFinite(radiusCells)) {
    throw new RangeError('Gather radiusCells must be a finite number > 0');
  }
  if (!(durationSeconds > 0) || !Number.isFinite(durationSeconds)) {
    throw new RangeError('Gather durationSeconds must be a finite number > 0');
  }
  const count =
    options.count ?? clamp(Math.round(radiusCells * 0.9), MIN_PARTICLES, MAX_PARTICLES);
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError('Gather count must be a positive integer');
  }
  const rng = mulberry32(options.seed ?? 1);

  let mixTotal = 0;
  for (const id of ELEMENT_IDS) {
    const value = state.ambient.mix[id];
    if (value > 0) mixTotal += value;
  }
  const ambientShares: Record<string, number> = {};
  for (const id of ELEMENT_IDS) {
    const value = state.ambient.mix[id];
    ambientShares[id] = mixTotal > 0 && value > 0 ? value / mixTotal : 0;
  }

  const particles: GatherParticle[] = [];
  for (let i = 0; i < count; i += 1) {
    const radius = radiusCells * Math.sqrt(rng());
    const angle = rng() * TAU;
    const cellX = clamp(Math.floor(caster.x + radius * Math.cos(angle)), 0, state.width - 1);
    const cellY = clamp(Math.floor(caster.y + radius * Math.sin(angle)), 0, state.height - 1);
    const color = liftColor(
      cellMagiculeColor(state, palette, cellY * state.width + cellX, ambientShares),
    );
    const startFraction = rng() * 0.35;
    const travelFraction = Math.min(0.45 + rng() * 0.35, 1 - startFraction);
    particles.push({ from: { x: cellX, y: cellY }, startFraction, travelFraction, color });
  }

  return {
    target: { x: caster.x, y: caster.y },
    durationSeconds,
    particles,
  };
}

export function drawGatherLayer(
  target: Uint8ClampedArray,
  width: number,
  height: number,
  plan: GatherPlan,
  elapsedSeconds: number,
): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Gather layer width and height must be positive integers');
  }
  if (target.length !== width * height * 4) {
    throw new RangeError(`Gather layer buffer must be ${width * height * 4} bytes`);
  }
  if (!(plan.durationSeconds > 0)) {
    throw new RangeError('Gather plan durationSeconds must be > 0');
  }
  if (elapsedSeconds < 0 || elapsedSeconds > plan.durationSeconds) return;
  const progress = elapsedSeconds / plan.durationSeconds;
  for (const particle of plan.particles) {
    if (!(particle.travelFraction > 0)) continue;
    const local = (progress - particle.startFraction) / particle.travelFraction;
    if (local <= 0 || local >= 1) continue;
    const eased = local * local;
    const px = particle.from.x + (plan.target.x - particle.from.x) * eased;
    const py = particle.from.y + (plan.target.y - particle.from.y) * eased;
    const x = Math.round(px);
    const y = Math.round(py);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const offset = (y * width + x) * 4;
    target[offset] = clampChannel(particle.color[0]);
    target[offset + 1] = clampChannel(particle.color[1]);
    target[offset + 2] = clampChannel(particle.color[2]);
    target[offset + 3] = 255;
  }
}
