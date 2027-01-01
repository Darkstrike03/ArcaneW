import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, parseContent } from '@arcane/schema';
import type { Content, ElementId } from '@arcane/schema';
import { createSimulation } from '@arcane/sim';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import { paletteFromContent, renderSimToRGBA } from '../src';
import type { RenderPalette, RenderState } from '../src';

const content: Content = parseContent({ elements, biomes, runes });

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
    ambient: { density: 10, temperatureK: 300 },
  };
}

function pixel(buffer: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const offset = (y * width + x) * 4;
  return [buffer[offset] ?? 0, buffer[offset + 1] ?? 0, buffer[offset + 2] ?? 0, buffer[offset + 3] ?? 0];
}

describe('paletteFromContent', () => {
  it('builds element colors from the shipped content', () => {
    const palette = paletteFromContent(content);
    expect(palette.elements.Air).toEqual([207, 232, 255]);
    expect(palette.elements.Water).toEqual([77, 166, 255]);
    expect(palette.elements.Fire).toEqual([255, 107, 61]);
    expect(palette.elements.Earth).toEqual([176, 141, 87]);
    expect(palette.background).toHaveLength(3);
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

  it('colors a cell by its elemental composition at ambient density', () => {
    const fire = makeState(1, 1);
    fire.amounts.Fire.fill(10);
    expect(Array.from(renderSimToRGBA(fire, testPalette))).toEqual([255, 0, 0, 255]);

    const mixed = makeState(1, 1);
    mixed.amounts.Air.fill(5);
    mixed.amounts.Fire.fill(5);
    expect(Array.from(renderSimToRGBA(mixed, testPalette))).toEqual([128, 0, 128, 255]);
  });

  it('dims cells with less mana than the ambient density', () => {
    const state = makeState(2, 1);
    state.amounts.Fire.fill(10, 0, 1);
    state.amounts.Fire.fill(2, 1, 2);
    const buffer = renderSimToRGBA(state, testPalette);
    const full = pixel(buffer, 2, 0, 0);
    const dim = pixel(buffer, 2, 1, 0);
    expect(full.slice(0, 3)).toEqual([255, 0, 0]);
    expect(dim[0] ?? 0).toBeGreaterThan(0);
    expect(dim[0] ?? 0).toBeLessThan(255);
    expect(dim[3]).toBe(255);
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
    expect(neutral).toEqual([255, 0, 0, 255]);
    expect(hot[1] ?? 0).toBeGreaterThan(100);
    expect(hot[2] ?? 0).toBeGreaterThan(40);
    expect(cold[2] ?? 0).toBeGreaterThan(150);
    expect(cold[2] ?? 0).toBeGreaterThan(cold[0] ?? 0);
  });

  it('draws body cores on top of the grid with a soft edge', () => {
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

  it('tints hot bodies and skips bodies with no remaining mass', () => {
    const state = makeState(6, 6);
    state.bodies = [
      {
        position: { x: 2, y: 2 },
        radius: 1.5,
        mass: 5,
        temperatureK: 800,
        composition: { Air: 0, Water: 0, Fire: 5, Earth: 0 },
      },
      {
        position: { x: 5, y: 5 },
        radius: 2,
        mass: 0,
        temperatureK: 300,
        composition: { Air: 1, Water: 0, Fire: 0, Earth: 0 },
      },
    ];
    const buffer = renderSimToRGBA(state, testPalette);
    const hot = pixel(buffer, 6, 2, 2);
    expect(hot[1] ?? 0).toBeGreaterThan(100);
    expect(pixel(buffer, 6, 5, 5)).toEqual([10, 20, 30, 255]);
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

describe('Simulation rendering integration', () => {
  it('renders a live Simulation and shows a spawned body', () => {
    const sim = createSimulation(content, 'temperate', { width: 40, height: 20 });
    const palette = paletteFromContent(content);
    const before = renderSimToRGBA(sim, palette);
    expect(pixel(before, 40, 0, 0)[3]).toBe(255);
    expect(pixel(before, 40, 0, 0).slice(0, 3)).not.toEqual(palette.background);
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
    expect(pixel(after, 40, wx, wy)).not.toEqual(pixel(before, 40, wx, wy));
    expect(pixel(after, 40, 39, 0)).toEqual(pixel(before, 40, 39, 0));
  });
});
