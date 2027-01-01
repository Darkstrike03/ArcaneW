import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, parseContent } from '@arcane/schema';
import type { Content, ElementId } from '@arcane/schema';
import { createSimulation } from '@arcane/sim';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import {
  createGatherPlan,
  drawGatherLayer,
  drawTowerLayer,
  paletteFromContent,
  renderSimToRGBA,
  tailFlickerOffset,
  thermalColorForTemperature,
} from '../src';
import type { RenderPalette, RenderState } from '../src';

const content: Content = parseContent({ elements, biomes, runes, world });

const testPalette: RenderPalette = {
  elements: {
    Air: [0, 0, 255],
    Water: [0, 255, 0],
    Fire: [255, 0, 0],
    Earth: [255, 255, 0],
  },
  background: [10, 20, 30],
  hot: [255, 200, 100],
  cold: [100, 200, 255],
};

const testMix: Record<ElementId, number> = { Air: 0.3, Water: 0.25, Fire: 0.2, Earth: 0.25 };

function makeState(width: number, height: number): RenderState {
  const size = width * height;
  const amounts = {} as Record<ElementId, Float32Array>;
  for (const id of ELEMENT_IDS) amounts[id] = new Float32Array(size);
  return {
    width,
    height,
    amounts,
    temperature: new Float32Array(size).fill(300),
    bodies: [],
    ambient: { density: 10, temperatureK: 300, mix: testMix },
  };
}

function fillAmbient(state: RenderState, density = 10): void {
  for (const id of ELEMENT_IDS) state.amounts[id].fill(density * testMix[id]);
}

function pixel(buffer: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const offset = (y * width + x) * 4;
  return [buffer[offset] ?? 0, buffer[offset + 1] ?? 0, buffer[offset + 2] ?? 0, buffer[offset + 3] ?? 0];
}

function countNonBackground(buffer: Uint8ClampedArray, background: number[]): number {
  let count = 0;
  for (let i = 0; i < buffer.length; i += 4) {
    if (buffer[i] !== background[0] || buffer[i + 1] !== background[1] || buffer[i + 2] !== background[2]) {
      count += 1;
    }
  }
  return count;
}

describe('paletteFromContent', () => {
  it('builds element colors from the shipped content', () => {
    const palette = paletteFromContent(content);
    expect(palette.elements.Air).toEqual([144, 238, 144]);
    expect(palette.elements.Water).toEqual([0, 49, 83]);
    expect(palette.elements.Fire).toEqual([255, 45, 32]);
    expect(palette.elements.Earth).toEqual([139, 90, 43]);
    expect(palette.background).toEqual([0, 0, 0]);
    expect(palette.hot).toHaveLength(3);
    expect(palette.cold).toHaveLength(3);
    const again = paletteFromContent(content);
    expect(again.hot).not.toBe(palette.hot);
    expect(again.hot).toEqual(palette.hot);
  });

  it('accepts short hex colors and falls back to white for invalid colors', () => {
    const palette = paletteFromContent({
      elements: {
        ...content.elements,
        Fire: { ...content.elements.Fire, color: '#f0a' },
        Air: { ...content.elements.Air, color: 'not-a-color' },
      },
    });
    expect(palette.elements.Fire).toEqual([255, 0, 170]);
    expect(palette.elements.Air).toEqual([255, 255, 255]);
  });
});

describe('thermalColorForTemperature', () => {
  it('returns null below the ember threshold', () => {
    expect(thermalColorForTemperature(300)).toBeNull();
    expect(thermalColorForTemperature(479.9)).toBeNull();
  });

  it('hits the fire ramp stops and clamps at the blue-white end', () => {
    expect(thermalColorForTemperature(480)).toEqual([36, 6, 5]);
    expect(thermalColorForTemperature(560)).toEqual([150, 26, 18]);
    expect(thermalColorForTemperature(680)).toEqual([255, 45, 32]);
    expect(thermalColorForTemperature(760)).toEqual([255, 167, 0]);
    expect(thermalColorForTemperature(830)).toEqual([255, 233, 74]);
    expect(thermalColorForTemperature(880)).toEqual([255, 255, 255]);
    expect(thermalColorForTemperature(1600)).toEqual([190, 226, 255]);
    expect(thermalColorForTemperature(5000)).toEqual([190, 226, 255]);
  });

  it('interpolates between stops', () => {
    expect(thermalColorForTemperature(720)).toEqual([255, 106, 16]);
    expect(thermalColorForTemperature(855)).toEqual([255, 244, 164.5]);
  });
});

describe('renderSimToRGBA', () => {
  it('paints empty cells with the opaque background', () => {
    const state = makeState(4, 2);
    const buffer = renderSimToRGBA(state, testPalette);
    expect(buffer).toBeInstanceOf(Uint8ClampedArray);
    expect(buffer).toHaveLength(4 * 2 * 4);
    for (let i = 0; i < buffer.length; i += 4) {
      expect(Array.from(buffer.slice(i, i + 4))).toEqual([10, 20, 30, 255]);
    }
  });

  it('reuses a provided output buffer', () => {
    const state = makeState(3, 3);
    const out = new Uint8ClampedArray(3 * 3 * 4);
    const result = renderSimToRGBA(state, testPalette, out);
    expect(result).toBe(out);
    expect(Array.from(out.slice(0, 4))).toEqual([10, 20, 30, 255]);
  });

  it('hides stable ambient magicules and reveals concentrated mana', () => {
    const stable = makeState(3, 1);
    fillAmbient(stable);
    const buffer = renderSimToRGBA(stable, testPalette);
    for (let x = 0; x < 3; x += 1) {
      expect(pixel(buffer, 3, x, 0)).toEqual([10, 20, 30, 255]);
    }

    const dense = makeState(1, 1);
    for (const id of ELEMENT_IDS) dense.amounts[id].fill(20 * testMix[id]);
    expect(Array.from(renderSimToRGBA(dense, testPalette))).toEqual([115, 128, 77, 255]);
  });

  it('reveals cells whose composition is off the stable magicule ratio', () => {
    const air = makeState(1, 1);
    air.amounts.Air.fill(10);
    expect(Array.from(renderSimToRGBA(air, testPalette))).toEqual([0, 0, 208, 255]);

    const broken = makeState(1, 1);
    broken.amounts.Air.fill(5);
    broken.amounts.Earth.fill(5);
    const buffer = renderSimToRGBA(broken, testPalette);
    expect(pixel(buffer, 1, 0, 0)[0]).toBeGreaterThan(90);
    expect(pixel(buffer, 1, 0, 0)[1]).toBeGreaterThan(90);
    expect(pixel(buffer, 1, 0, 0)[2]).toBeGreaterThan(90);
  });

  it('dithers partially excited cells deterministically', () => {
    const state = makeState(24, 12);
    fillAmbient(state);
    for (let i = 0; i < state.amounts.Fire.length; i += 1) {
      const value = state.amounts.Fire[i] ?? 0;
      state.amounts.Fire[i] = value + 4;
    }
    const buffer = renderSimToRGBA(state, testPalette);
    const first = countNonBackground(buffer, testPalette.background);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(24 * 12);
    const again = renderSimToRGBA(state, testPalette);
    expect(Array.from(again)).toEqual(Array.from(buffer));
  });

  it('tints hot cells toward hot and cold cells toward cold', () => {
    const state = makeState(3, 1);
    state.amounts.Fire.fill(10);
    state.temperature[0] = 300;
    state.temperature[1] = 800;
    state.temperature[2] = 0;
    const buffer = renderSimToRGBA(state, testPalette);
    const neutral = pixel(buffer, 3, 0, 0);
    const hot = pixel(buffer, 3, 1, 0);
    const cold = pixel(buffer, 3, 2, 0);
    expect(neutral).toEqual([208, 0, 0, 255]);
    expect(hot[1] ?? 0).toBeGreaterThan(100);
    expect(hot[2] ?? 0).toBeGreaterThan(40);
    expect(cold[2] ?? 0).toBeGreaterThan(100);
    expect(cold[2] ?? 0).toBeGreaterThan(cold[0] ?? 0);
  });

  it('reveals ambient cells that are thermally excited', () => {
    const state = makeState(4, 1);
    fillAmbient(state);
    state.temperature[0] = 300;
    state.temperature[1] = 400;
    state.temperature[2] = 200;
    state.temperature[3] = 305;
    const buffer = renderSimToRGBA(state, testPalette);
    expect(pixel(buffer, 4, 0, 0).slice(0, 3)).toEqual(testPalette.background);
    expect(pixel(buffer, 4, 3, 0).slice(0, 3)).toEqual(testPalette.background);
    const hot = pixel(buffer, 4, 1, 0);
    const cold = pixel(buffer, 4, 2, 0);
    expect(hot.slice(0, 3)).not.toEqual(testPalette.background);
    expect(cold.slice(0, 3)).not.toEqual(testPalette.background);
    expect(hot[0] ?? 0).toBeGreaterThan(hot[2] ?? 0);
    expect(cold[2] ?? 0).toBeGreaterThan(80);
  });

  it('draws composition-colored bodies below the thermal ramp', () => {
    const state = makeState(8, 8);
    state.bodies = [
      {
        position: { x: 2, y: 2 },
        radius: 1.5,
        mass: 5,
        temperatureK: 300,
        composition: { Air: 0, Water: 0, Fire: 5, Earth: 0 },
      },
    ];
    const buffer = renderSimToRGBA(state, testPalette);
    const center = pixel(buffer, 8, 2, 2);
    expect(center[0] ?? 0).toBeGreaterThan(200);
    expect(center[1] ?? 0).toBeLessThan(50);
    expect(center[2] ?? 0).toBeLessThan(50);
    expect(pixel(buffer, 8, 2, 0)).toEqual([10, 20, 30, 255]);
    expect(pixel(buffer, 8, 7, 7)).toEqual([10, 20, 30, 255]);
  });

  it('draws a thermal body with a white core and a red rim', () => {
    const state = makeState(11, 11);
    state.ambient.temperatureK = 374.4;
    state.temperature.fill(374.4);
    state.bodies = [
      {
        position: { x: 5, y: 5 },
        radius: 3,
        mass: 10,
        temperatureK: 900,
        composition: { Air: 0, Water: 0, Fire: 10, Earth: 0 },
      },
    ];
    const buffer = renderSimToRGBA(state, testPalette);
    const core = pixel(buffer, 11, 5, 5);
    expect(core[0] ?? 0).toBeGreaterThan(220);
    expect(core[1] ?? 0).toBeGreaterThan(220);
    expect(core[2] ?? 0).toBeGreaterThan(220);
    const yellow = pixel(buffer, 11, 7, 5);
    expect(yellow[0] ?? 0).toBeGreaterThan(200);
    expect(yellow[1] ?? 0).toBeGreaterThan(180);
    expect(yellow[2] ?? 0).toBeLessThan(yellow[1] ?? 0);
    const rim = pixel(buffer, 11, 8, 5);
    expect(rim[0] ?? 0).toBeGreaterThan(rim[1] ?? 0);
    expect(rim[1] ?? 0).toBeGreaterThan(rim[2] ?? 0);
    const glow = pixel(buffer, 11, 9, 5);
    expect(glow[0] ?? 0).toBeGreaterThan(testPalette.background[0] ?? 0);
    expect(glow[3]).toBe(255);
  });

  it('skips bodies with no remaining mass', () => {
    const state = makeState(6, 6);
    state.bodies = [
      {
        position: { x: 5, y: 5 },
        radius: 2,
        mass: 0,
        temperatureK: 900,
        composition: { Air: 1, Water: 0, Fire: 0, Earth: 0 },
      },
    ];
    const buffer = renderSimToRGBA(state, testPalette);
    expect(pixel(buffer, 6, 5, 5)).toEqual([10, 20, 30, 255]);
  });

  it('draws tail parcels with deterministic flicker and temperature tint without mutating state', () => {
    const makeTailState = (temperatureK: number) => {
      const state = makeState(16, 8);
      state.tails = [
        { id: 4, element: 'Fire', position: { x: 8.5, y: 4.2 }, mass: 0.5, temperatureK },
      ];
      state.tailFlickerCells = 0.6;
      return state;
    };
    const positive = Array.from({ length: 100 }, (_, tick) => tick).find(
      (tick) => tailFlickerOffset(4, tick, 0.6) > 0.05,
    );
    const negative = Array.from({ length: 100 }, (_, tick) => tick).find(
      (tick) => tailFlickerOffset(4, tick, 0.6) < -0.05,
    );
    expect(positive).toBeDefined();
    expect(negative).toBeDefined();

    const neutral = makeTailState(300);
    neutral.tick = positive;
    const amountsBefore = ELEMENT_IDS.map((id) => Array.from(neutral.amounts[id]));
    const temperatureBefore = Array.from(neutral.temperature);
    const buffer = renderSimToRGBA(neutral, testPalette);
    const litX = Math.round(8.5 + tailFlickerOffset(4, positive ?? 0, 0.6));
    const otherX = Math.round(8.5 + tailFlickerOffset(4, negative ?? 0, 0.6));
    expect(litX).not.toBe(otherX);
    const lit = pixel(buffer, 16, litX, 4);
    expect(lit[0]).toBeGreaterThan(200);
    expect(lit[1]).toBeLessThan(20);
    expect(lit[2]).toBeLessThan(20);
    expect(pixel(buffer, 16, otherX, 4)).toEqual([10, 20, 30, 255]);
    expect(pixel(buffer, 16, litX, 3)).toEqual([10, 20, 30, 255]);

    ELEMENT_IDS.forEach((id, k) => {
      expect(Array.from(neutral.amounts[id])).toEqual(amountsBefore[k]);
    });
    expect(Array.from(neutral.temperature)).toEqual(temperatureBefore);
    expect(neutral.tick).toBe(positive);
    expect(neutral.tails).toHaveLength(1);

    neutral.tick = negative;
    const other = renderSimToRGBA(neutral, testPalette);
    expect(pixel(other, 16, otherX, 4)[0]).toBeGreaterThan(200);
    expect(pixel(other, 16, litX, 4)).toEqual([10, 20, 30, 255]);
    expect(Array.from(other)).not.toEqual(Array.from(buffer));

    const repeated = renderSimToRGBA({ ...neutral, tick: positive }, testPalette);
    expect(Array.from(repeated)).toEqual(Array.from(buffer));

    const hotState = makeTailState(900);
    hotState.tick = positive;
    const hot = pixel(renderSimToRGBA(hotState, testPalette), 16, litX, 4);
    expect(hot[1]).toBeGreaterThan(lit[1] ?? 0);
    expect(hot[2]).toBeGreaterThan(lit[2] ?? 0);

    const zeroFlicker = renderSimToRGBA(
      { ...neutral, tick: positive, tailFlickerCells: 0 },
      testPalette,
    );
    expect(pixel(zeroFlicker, 16, 9, 4)).not.toEqual([10, 20, 30, 255]);
  });

  it('skips tail flicker that lands outside the grid', () => {
    const state = makeState(4, 4);
    const tick = Array.from({ length: 100 }, (_, t) => t).find(
      (t) => tailFlickerOffset(1, t, 1) < -0.6,
    );
    state.tails = [
      { id: 1, element: 'Fire', position: { x: 0, y: 1 }, mass: 1, temperatureK: 300 },
    ];
    state.tick = tick ?? 0;
    state.tailFlickerCells = 1;
    const buffer = renderSimToRGBA(state, testPalette);
    expect(countNonBackground(buffer, testPalette.background)).toBe(0);
  });

  it('rejects malformed states and output buffers', () => {
    const state = makeState(2, 2);
    expect(() => renderSimToRGBA(state, testPalette, new Uint8ClampedArray(4))).toThrow(RangeError);
    const broken = makeState(2, 2);
    broken.temperature = new Float32Array(1);
    expect(() => renderSimToRGBA(broken, testPalette)).toThrow(RangeError);
    const badSize = makeState(2, 2);
    badSize.width = 0;
    expect(() => renderSimToRGBA(badSize, testPalette)).toThrow(RangeError);
  });
});

describe('drawTowerLayer', () => {
  it('stamps a crystal-topped tower at the caster with a soft crystal glow', () => {
    const state = makeState(16, 24);
    const buffer = renderSimToRGBA(state, testPalette);
    drawTowerLayer(buffer, 16, 24, { x: 4, y: 4 });
    expect(pixel(buffer, 16, 4, 4)).toEqual([240, 252, 255, 255]);
    expect(pixel(buffer, 16, 4, 9)).toEqual([104, 112, 140, 255]);
    expect(pixel(buffer, 16, 4, 11)).toEqual([40, 46, 64, 255]);
    expect(pixel(buffer, 16, 4, 15)).toEqual([62, 70, 94, 255]);
    expect(pixel(buffer, 16, 2, 15)).toEqual([104, 112, 140, 255]);
    expect(pixel(buffer, 16, 6, 15)).toEqual([40, 46, 64, 255]);
    expect(pixel(buffer, 16, 1, 20)).toEqual([104, 112, 140, 255]);
    expect(pixel(buffer, 16, 0, 23)).toEqual([40, 46, 64, 255]);
    expect(pixel(buffer, 16, 15, 23)).toEqual([10, 20, 30, 255]);
    const glow = pixel(buffer, 16, 0, 4);
    expect(glow.slice(0, 3)).not.toEqual(testPalette.background);
    expect(glow[2] ?? 0).toBeGreaterThan(glow[0] ?? 0);
    expect(glow[3]).toBe(255);
  });

  it('validates its buffer and dimensions', () => {
    const buffer = new Uint8ClampedArray(4 * 4 * 4);
    expect(() => drawTowerLayer(buffer, 3, 4, { x: 1, y: 1 })).toThrow(RangeError);
    expect(() => drawTowerLayer(buffer, 0, 4, { x: 1, y: 1 })).toThrow(RangeError);
  });
});

describe('gather plan and layer', () => {
  function ambientState(width = 40, height = 20): RenderState {
    const state = makeState(width, height);
    fillAmbient(state);
    return state;
  }

  it('builds deterministic particles sampled inside the domain disk', () => {
    const state = ambientState();
    const palette = paletteFromContent(content);
    const options = { caster: { x: 8, y: 10 }, radiusCells: 8, durationSeconds: 1.3, seed: 7 };
    const plan = createGatherPlan(state, palette, options);
    expect(plan.target).toEqual({ x: 8, y: 10 });
    expect(plan.durationSeconds).toBe(1.3);
    expect(plan.particles).toHaveLength(24);
    for (const particle of plan.particles) {
      expect(particle.from.x).toBeGreaterThanOrEqual(0);
      expect(particle.from.x).toBeLessThan(40);
      expect(particle.from.y).toBeGreaterThanOrEqual(0);
      expect(particle.from.y).toBeLessThan(20);
      expect(Math.hypot(particle.from.x - 8, particle.from.y - 10)).toBeLessThanOrEqual(9.5);
      expect(particle.startFraction).toBeGreaterThanOrEqual(0);
      expect(particle.startFraction).toBeLessThanOrEqual(0.35);
      expect(particle.travelFraction).toBeGreaterThan(0);
      expect(particle.startFraction + particle.travelFraction).toBeLessThanOrEqual(1 + 1e-9);
      for (let c = 0; c < 3; c += 1) {
        expect(particle.color[c]).toBeGreaterThanOrEqual(0);
        expect(particle.color[c]).toBeLessThanOrEqual(255);
      }
    }
    const again = createGatherPlan(state, palette, options);
    expect(again).toEqual(plan);
    const otherSeed = createGatherPlan(state, palette, { ...options, seed: 8 });
    expect(otherSeed).not.toEqual(plan);
  });

  it('tints particles from the magicule blend at the sampled cell', () => {
    const state = ambientState(8, 8);
    state.amounts.Fire.fill(10);
    state.amounts.Air.fill(0);
    state.amounts.Water.fill(0);
    state.amounts.Earth.fill(0);
    const palette = paletteFromContent(content);
    const plan = createGatherPlan(state, palette, {
      caster: { x: 4, y: 4 },
      radiusCells: 2,
      durationSeconds: 1,
      count: 1,
      seed: 3,
    });
    const particle = plan.particles[0];
    if (!particle) throw new Error('expected a particle');
    expect(particle.color[0]).toBeCloseTo(255, 5);
    expect(particle.color[1]).toBeCloseTo(45 + (255 - 45) * 0.25, 5);
    expect(particle.color[2]).toBeCloseTo(32 + (255 - 32) * 0.25, 5);
  });

  it('validates options and state', () => {
    const state = ambientState(8, 8);
    const palette = paletteFromContent(content);
    const base = { caster: { x: 4, y: 4 }, radiusCells: 4, durationSeconds: 1 };
    expect(() => createGatherPlan(state, palette, { ...base, radiusCells: 0 })).toThrow(RangeError);
    expect(() => createGatherPlan(state, palette, { ...base, durationSeconds: 0 })).toThrow(RangeError);
    expect(() => createGatherPlan(state, palette, { ...base, count: 0 })).toThrow(RangeError);
    const broken = makeState(2, 2);
    broken.amounts.Fire = new Float32Array(1);
    expect(() => createGatherPlan(broken, palette, base)).toThrow(RangeError);
  });

  it('draws converging pixel sparkles that vanish at the end of the channel', () => {
    const state = ambientState(40, 20);
    const palette = paletteFromContent(content);
    const plan = createGatherPlan(state, palette, {
      caster: { x: 8, y: 10 },
      radiusCells: 10,
      durationSeconds: 1,
      count: 1,
      seed: 3,
    });
    const particle = plan.particles[0];
    if (!particle) throw new Error('expected a particle');
    const width = 40;
    const makeBuffer = (): Uint8ClampedArray => {
      const buffer = new Uint8ClampedArray(width * 20 * 4);
      for (let i = 0; i < buffer.length; i += 4) {
        buffer[i] = 10;
        buffer[i + 1] = 20;
        buffer[i + 2] = 30;
        buffer[i + 3] = 255;
      }
      return buffer;
    };
    const untouched = makeBuffer();
    drawGatherLayer(untouched, width, 20, plan, 0);
    drawGatherLayer(untouched, width, 20, plan, 1);
    expect(Array.from(untouched)).toEqual(Array.from(makeBuffer()));

    const elapsed = particle.startFraction + particle.travelFraction * 0.5;
    const buffer = makeBuffer();
    drawGatherLayer(buffer, width, 20, plan, elapsed);
    const eased = 0.25;
    const x = Math.round(particle.from.x + (plan.target.x - particle.from.x) * eased);
    const y = Math.round(particle.from.y + (plan.target.y - particle.from.y) * eased);
    expect(pixel(buffer, width, x, y)).toEqual([
      Math.round(particle.color[0]),
      Math.round(particle.color[1]),
      Math.round(particle.color[2]),
      255,
    ]);
  });

  it('validates the buffer and plan', () => {
    const buffer = new Uint8ClampedArray(4 * 4 * 4);
    const plan = { target: { x: 1, y: 1 }, durationSeconds: 1, particles: [] };
    expect(() => drawGatherLayer(buffer, 3, 4, plan, 0.5)).toThrow(RangeError);
    expect(() => drawGatherLayer(buffer, 4, 4, { ...plan, durationSeconds: 0 }, 0)).toThrow(RangeError);
  });
});

describe('tailFlickerOffset', () => {
  it('is deterministic, bounded by the flicker width, and varies across parcels and ticks', () => {
    const offsets = new Set<number>();
    for (let id = 1; id <= 8; id += 1) {
      for (let tick = 0; tick < 12; tick += 1) {
        const offset = tailFlickerOffset(id, tick, 0.6);
        expect(Math.abs(offset)).toBeLessThanOrEqual(0.6);
        expect(tailFlickerOffset(id, tick, 0.6)).toBe(offset);
        offsets.add(Math.round(offset * 1e6));
      }
    }
    expect(offsets.size).toBeGreaterThan(10);
    expect(tailFlickerOffset(3, 7, 0)).toBe(0);
    expect(Math.abs(tailFlickerOffset(3, 7, 2))).toBeLessThanOrEqual(2);
    expect(tailFlickerOffset(3, 7, 2)).not.toBe(tailFlickerOffset(3, 7, 1));
  });
});

describe('Simulation rendering integration', () => {
  it('renders a live Simulation with a black chamber and a visible spawned body', () => {
    const sim = createSimulation(content, 'temperate', { width: 40, height: 20 });
    const palette = paletteFromContent(content);
    const before = renderSimToRGBA(sim, palette);
    expect(pixel(before, 40, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(pixel(before, 40, 39, 19)).toEqual([0, 0, 0, 255]);
    sim.spawnEffect({
      kind: 'projectile',
      form: 'projectile',
      origin: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      speed: 0,
      lifetimeMs: 3000,
      mass: 8,
      density: 3,
      temperatureK: 900,
      composition: { Air: 0, Water: 0, Fire: 8, Earth: 0 },
    });
    const body = sim.bodies[0];
    if (!body) throw new Error('expected a spawned body');
    const after = renderSimToRGBA(sim, palette);
    const wx = Math.round(body.position.x);
    const wy = Math.round(body.position.y);
    expect(pixel(after, 40, wx, wy)[0]).toBeGreaterThan(150);
    expect(pixel(after, 40, wx, wy)).not.toEqual(pixel(before, 40, wx, wy));
    expect(pixel(after, 40, 39, 0)).toEqual(pixel(before, 40, 39, 0));
  });

  it('renders live tail parcels deterministically without mutating the simulation', () => {
    const sim = createSimulation(content, 'temperate', { width: 40, height: 20 });
    const palette = paletteFromContent(content);
    sim.spawnEffect({
      kind: 'projectile',
      form: 'projectile',
      origin: { x: 0, y: 0 },
      velocity: { x: 12, y: 0 },
      speed: 12,
      lifetimeMs: 3000,
      mass: 4,
      density: 3,
      temperatureK: 900,
      composition: { Air: 0, Water: 0, Fire: 4, Earth: 0 },
    });
    sim.step();
    expect(sim.tailParcels.length).toBeGreaterThan(0);
    const tick = sim.tick;
    const fireBefore = Array.from(sim.amounts.Fire);
    const temperatureBefore = Array.from(sim.temperature);
    const parcelsBefore = sim.tailParcels.map((parcel) => ({
      id: parcel.id,
      position: { ...parcel.position },
      velocity: { ...parcel.velocity },
      ageMs: parcel.ageMs,
      mass: parcel.mass,
    }));
    const first = renderSimToRGBA(sim, palette);
    const second = renderSimToRGBA(sim, palette);
    expect(Array.from(second)).toEqual(Array.from(first));
    expect(sim.tick).toBe(tick);
    expect(Array.from(sim.amounts.Fire)).toEqual(fireBefore);
    expect(Array.from(sim.temperature)).toEqual(temperatureBefore);
    expect(
      sim.tailParcels.map((parcel) => ({
        id: parcel.id,
        position: { ...parcel.position },
        velocity: { ...parcel.velocity },
        ageMs: parcel.ageMs,
        mass: parcel.mass,
      })),
    ).toEqual(parcelsBefore);
    expect(sim.tailFlickerCells).toBe(content.world.tail.flickerCells);
  });
});
