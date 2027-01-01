import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, normalizedMix, parseContent } from '@arcane/schema';
import type { Content, ElementId } from '@arcane/schema';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { SimWorld, createSimulation } from '../src';
import type { PhysicsParams } from '../src';
import type { Simulation } from '../src';

const content: Content = parseContent({ elements, biomes, runes, world });

const FROZEN_PHYSICS: PhysicsParams = {
  ambientRelaxPerSecond: 0,
  thermalDiffusionPerTick: 0,
  temperatureRelaxPerSecond: 0,
  elementDiffusionPerTick: { Air: 0, Water: 0, Fire: 0, Earth: 0 },
  trailShedPerSecond: 0,
  bodyHeatContactPerSecond: 0,
  pixelsPerMassUnit: 12,
};

function contentWithMagicule(
  overrides: Partial<Content['world']['magicule']>,
  freezeStratification = false,
): Content {
  const rawWorld = JSON.parse(JSON.stringify(world)) as {
    magicule: Record<string, number>;
    gravityCellsPerS2: number;
    [key: string]: unknown;
  };
  rawWorld.magicule = { ...rawWorld.magicule, ...overrides };
  if (freezeStratification) rawWorld.gravityCellsPerS2 = 0;
  return parseContent({
    elements: JSON.parse(JSON.stringify(elements)),
    biomes: JSON.parse(JSON.stringify(biomes)),
    runes: JSON.parse(JSON.stringify(runes)),
    world: rawWorld,
  });
}

function setFreeOnly(sim: Simulation, idx: number, values: Record<ElementId, number>): void {
  for (const id of ELEMENT_IDS) {
    sim.amounts[id][idx] = values[id];
    sim.freeAmounts[id][idx] = values[id];
  }
}

function sumElement(sim: Simulation, id: ElementId): number {
  let sum = 0;
  for (const value of sim.amounts[id]) sum += value;
  return sum;
}

function expectPoolInvariants(sim: Simulation): void {
  const minUnit = sim.world.magicule.minUnitPerElement;
  const bound = sim.boundAmounts;
  for (let i = 0; i < sim.width * sim.height; i += 1) {
    const values = ELEMENT_IDS.map((id) => bound[id][i] ?? 0);
    if (values.some((value) => value > 0)) {
      for (const value of values) expect(value).toBeGreaterThanOrEqual(minUnit);
    }
  }
}

describe('Magicule binding and stability (M-1, M-2)', () => {
  it('binds free pools proportionally once all four elements meet the floor', () => {
    const bindingOnly = contentWithMagicule(
      { attractionDriftPerSecond: 0, bindRatePerSecond: 0.5 },
      true,
    );
    const sim = createSimulation(bindingOnly, 'temperate', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const idx = 4 * sim.width + 5;
    const initial: Record<ElementId, number> = { Air: 8, Water: 4, Fire: 4, Earth: 5 };
    setFreeOnly(sim, idx, initial);

    sim.step();
    const bound = sim.boundAmounts;
    const k = 0.05;
    for (const id of ELEMENT_IDS) {
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(initial[id], 5);
      expect(sim.freeAmounts[id][idx] ?? 0).toBeCloseTo(initial[id] * (1 - k), 5);
      expect(bound[id][idx] ?? 0).toBeCloseTo(initial[id] * k, 5);
    }
    expect((bound.Air[idx] ?? 0) / (bound.Fire[idx] ?? 1)).toBeCloseTo(initial.Air / initial.Fire, 4);

    for (let t = 0; t < 85; t += 1) sim.step();
    const stopBound = sim.boundAmounts;
    for (const id of ELEMENT_IDS) {
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(initial[id], 4);
    }
    expect(sim.freeAmounts.Fire[idx] ?? 0).toBeLessThan(bindingOnly.world.magicule.minUnitPerElement);
    expect(sim.freeAmounts.Air[idx] ?? 0).toBeGreaterThanOrEqual(bindingOnly.world.magicule.minUnitPerElement);
    expectPoolInvariants(sim);
    expect((stopBound.Air[idx] ?? 0) / (stopBound.Fire[idx] ?? 1)).toBeCloseTo(initial.Air / initial.Fire, 3);
    expect((stopBound.Earth[idx] ?? 0) / (stopBound.Fire[idx] ?? 1)).toBeCloseTo(initial.Earth / initial.Fire, 3);

    const snapshot = ELEMENT_IDS.map((id) => Array.from(sim.freeAmounts[id]));
    sim.step();
    ELEMENT_IDS.forEach((id, k2) => {
      expect(Array.from(sim.freeAmounts[id])).toEqual(snapshot[k2]);
    });
  });

  it('never binds a cell missing an element at or above the floor', () => {
    const bindingOnly = contentWithMagicule({ attractionDriftPerSecond: 0 }, true);
    const sim = createSimulation(bindingOnly, 'temperate', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const idx = 4 * sim.width + 5;
    const initial: Record<ElementId, number> = { Air: 5, Water: 5, Fire: 5, Earth: 0.09 };
    setFreeOnly(sim, idx, initial);
    for (let t = 0; t < 3; t += 1) sim.step();
    const bound = sim.boundAmounts;
    for (const id of ELEMENT_IDS) {
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(initial[id], 5);
      expect(sim.freeAmounts[id][idx] ?? 0).toBeCloseTo(initial[id], 5);
      expect(bound[id][idx] ?? 0).toBe(0);
    }
  });

  it('unbinds bound pools that would sit below the floor after binding', () => {
    const bindingOnly = contentWithMagicule({ attractionDriftPerSecond: 0 }, true);
    const sim = createSimulation(bindingOnly, 'temperate', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const idx = 4 * sim.width + 5;
    const initial: Record<ElementId, number> = { Air: 0.1, Water: 0.1, Fire: 0.1, Earth: 0.1 };
    setFreeOnly(sim, idx, initial);
    for (let t = 0; t < 2; t += 1) {
      sim.step();
      const bound = sim.boundAmounts;
      for (const id of ELEMENT_IDS) {
        expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(0.1, 6);
        expect(sim.freeAmounts[id][idx] ?? 0).toBeCloseTo(0.1, 6);
        expect(bound[id][idx] ?? 0).toBe(0);
      }
      expectPoolInvariants(sim);
    }
  });

  it('skips binding in a chaotic biome while keeping carried-in bound magicules', () => {
    const sim = createSimulation(content, 'chaos', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const boundIdx = 4 * sim.width + 5;
    for (const id of ELEMENT_IDS) {
      expect(sim.freeAmounts[id][0] ?? 0).toBeCloseTo(sim.ambientTarget[id], 5);
      expect(sim.boundAmounts[id][0] ?? 0).toBe(0);
      sim.amounts[id][boundIdx] = (sim.amounts[id][boundIdx] ?? 0) + 1;
    }
    for (let t = 0; t < 5; t += 1) {
      sim.step();
      expectPoolInvariants(sim);
    }
    const bound = sim.boundAmounts;
    for (const id of ELEMENT_IDS) {
      expect(bound[id][boundIdx] ?? 0).toBeCloseTo(1, 4);
    }
    for (let i = 0; i < sim.width * sim.height; i += 1) {
      if (i === boundIdx) continue;
      for (const id of ELEMENT_IDS) expect(bound[id][i] ?? 0).toBe(0);
    }
  });

  it('keeps chaotic mana free-only through ambient relaxation, diffusion, and bodies', () => {
    const sim = createSimulation(content, 'chaos', { width: 32, height: 16 });
    const hot = 5 * sim.width + 10;
    sim.temperature[hot] = 900;
    sim.amounts.Fire[hot] = (sim.amounts.Fire[hot] ?? 0) + 27.5;
    sim.freeAmounts.Fire[hot] = (sim.freeAmounts.Fire[hot] ?? 0) + 27.5;
    expectPoolInvariants(sim);
    for (let t = 0; t < 12; t += 1) {
      sim.step();
      for (const id of ELEMENT_IDS) {
        for (let i = 0; i < sim.amounts[id].length; i += 1) {
          expect(sim.freeAmounts[id][i] ?? 0).toBeCloseTo(sim.amounts[id][i] ?? 0, 6);
        }
      }
      expectPoolInvariants(sim);
    }
  });
});

describe('Attraction cycle (M-3)', () => {
  const pairs: ReadonlyArray<readonly [ElementId, ElementId]> = [
    ['Air', 'Fire'],
    ['Water', 'Air'],
    ['Fire', 'Earth'],
    ['Earth', 'Water'],
  ];

  it('drifts each free element toward its attractor gradient and conserves totals', () => {
    for (const [element, attractor] of pairs) {
      const sim = createSimulation(content, 'chaos', { width: 12, height: 8, physics: FROZEN_PHYSICS });
      const center = 4 * sim.width + 5;
      const right = center + 1;
      const left = center - 1;
      const up = center - sim.width;
      const down = center + sim.width;
      for (let y = 0; y < sim.height; y += 1) {
        const idx = y * sim.width + 6;
        sim.amounts[attractor][idx] = (sim.amounts[attractor][idx] ?? 0) + 10;
        sim.freeAmounts[attractor][idx] = (sim.freeAmounts[attractor][idx] ?? 0) + 10;
      }
      const beforeCenterFree = sim.freeAmounts[element][center] ?? 0;
      const beforeCenterTotal = sim.amounts[element][center] ?? 0;
      const beforeRightFree = sim.freeAmounts[element][right] ?? 0;
      const beforeLeft = sim.freeAmounts[element][left] ?? 0;
      const beforeUp = sim.freeAmounts[element][up] ?? 0;
      const beforeDown = sim.freeAmounts[element][down] ?? 0;
      const beforeSum = sumElement(sim, element);
      const moved = sim.world.magicule.attractionDriftPerSecond * sim.dt * beforeCenterFree;

      sim.step();
      expect(sim.freeAmounts[element][center] ?? 0).toBeCloseTo(beforeCenterFree - moved, 5);
      expect(sim.amounts[element][center] ?? 0).toBeCloseTo(beforeCenterTotal - moved, 5);
      expect(sim.freeAmounts[element][right] ?? 0).toBeCloseTo(beforeRightFree + 2 * moved, 5);
      expect(sim.freeAmounts[element][left] ?? 0).toBeCloseTo(beforeLeft, 6);
      expect(sim.freeAmounts[element][up] ?? 0).toBeCloseTo(beforeUp - moved, 5);
      expect(sim.freeAmounts[element][down] ?? 0).toBeCloseTo(beforeDown - moved, 5);
      expect(sumElement(sim, element)).toBeCloseTo(beforeSum, 3);
      const bound = sim.boundAmounts;
      for (const id of ELEMENT_IDS) {
        for (const value of bound[id]) expect(value).toBe(0);
      }
    }
  });

  it('never attraction-drifts bound magicules', () => {
    const noBind = contentWithMagicule({ bindRatePerSecond: 0 }, true);
    const sim = createSimulation(noBind, 'temperate', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const center = 4 * sim.width + 5;
    const right = center + 1;
    sim.amounts.Fire[right] = (sim.amounts.Fire[right] ?? 0) + 10;
    sim.amounts.Air[center] = (sim.amounts.Air[center] ?? 0) + 1;
    sim.freeAmounts.Air[center] = 1;
    const minUnit = noBind.world.magicule.minUnitPerElement;
    const beforeBound = sim.boundAmounts;
    const centerBoundAir = beforeBound.Air[center] ?? 0;
    const rightBoundAir = beforeBound.Air[right] ?? 0;
    for (const id of ELEMENT_IDS) {
      expect(sim.boundAmounts[id][center] ?? 0).toBeGreaterThanOrEqual(minUnit);
    }
    const moved = noBind.world.magicule.attractionDriftPerSecond * sim.dt;

    sim.step();
    expect(sim.freeAmounts.Air[center] ?? 0).toBeCloseTo(1 - moved, 5);
    expect(sim.amounts.Air[center] ?? 0).toBeCloseTo(centerBoundAir + 1 - moved, 4);
    expect(sim.freeAmounts.Air[right] ?? 0).toBeCloseTo(moved, 5);
    const afterBound = sim.boundAmounts;
    expect(afterBound.Air[center] ?? 0).toBeCloseTo(centerBoundAir, 4);
    expect(afterBound.Air[right] ?? 0).toBeCloseTo(rightBoundAir, 4);
    expectPoolInvariants(sim);
  });

  it('clamps attraction at grid edges without wrapping', () => {
    const sim = createSimulation(content, 'chaos', { width: 6, height: 4, physics: FROZEN_PHYSICS });
    const edge = 2 * 6 + 0;
    const inside = edge + 1;
    sim.amounts.Fire[inside] = (sim.amounts.Fire[inside] ?? 0) + 10;
    sim.freeAmounts.Fire[inside] = (sim.freeAmounts.Fire[inside] ?? 0) + 10;
    const beforeEdge = sim.freeAmounts.Air[edge] ?? 0;
    const beforeSum = sumElement(sim, 'Air');
    const beforeWrap = sim.freeAmounts.Air[2 * 6 + 5] ?? 0;
    sim.step();
    expect(sim.freeAmounts.Air[edge] ?? 0).toBeLessThan(beforeEdge);
    expect(sim.freeAmounts.Air[inside] ?? 0).toBeGreaterThan(sim.ambientTarget.Air ?? 0);
    expect(sim.freeAmounts.Air[2 * 6 + 5] ?? 0).toBeCloseTo(beforeWrap, 6);
    expect(sumElement(sim, 'Air')).toBeCloseTo(beforeSum, 4);
  });

  it('recombines a broken pool once the missing element drifts back in', () => {
    const quiet = contentWithMagicule({}, true);
    const sim = createSimulation(quiet, 'temperate', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const target = 4 * sim.width + 4;
    const source = target + 1;
    const base: Record<ElementId, number> = { Air: 3, Water: 3, Fire: 0.05, Earth: 3 };
    for (let i = 0; i < sim.width * sim.height; i += 1) setFreeOnly(sim, i, base);
    for (const id of ELEMENT_IDS) {
      sim.amounts[id][target] = base[id];
      sim.freeAmounts[id][target] = base[id];
      sim.amounts[id][source] = base[id];
      sim.freeAmounts[id][source] = base[id];
    }
    sim.amounts.Earth[target] = 13;
    sim.freeAmounts.Earth[target] = 13;
    sim.amounts.Fire[source] = 20;
    sim.freeAmounts.Fire[source] = 20;
    const fireBefore = sumElement(sim, 'Fire');

    const minUnit = sim.world.magicule.minUnitPerElement;
    let boundFire = 0;
    for (let t = 0; t < 8; t += 1) {
      sim.step();
      expectPoolInvariants(sim);
      const bound = sim.boundAmounts;
      if (ELEMENT_IDS.every((id) => (bound[id][target] ?? 0) >= minUnit)) {
        boundFire = bound.Fire[target] ?? 0;
        break;
      }
    }
    const bound = sim.boundAmounts;
    expect(boundFire).toBeGreaterThanOrEqual(minUnit);
    for (const id of ELEMENT_IDS) {
      expect(bound[id][target] ?? 0).toBeGreaterThanOrEqual(minUnit);
    }
    expect(sim.freeAmounts.Fire[target] ?? 0).toBeGreaterThan(0.05);
    expect(sim.freeAmounts.Fire[source] ?? 0).toBeLessThan(20);
    expect(sumElement(sim, 'Fire')).toBeCloseTo(fireBefore, 2);
  });
});

describe('Bound-weighted sampling (M-6)', () => {
  it('weights bound at 1.0 and free at freeDrawWeight as a pure read', () => {
    const sim = createSimulation(content, 'temperate', { width: 12, height: 8, physics: FROZEN_PHYSICS });
    const world = new SimWorld(sim, { castPoint: { x: 0, y: 0 } });
    const beforeAmounts = ELEMENT_IDS.map((id) => Array.from(sim.amounts[id]));
    const beforeFree = ELEMENT_IDS.map((id) => Array.from(sim.freeAmounts[id]));
    const beforeTemp = Array.from(sim.temperature);

    const boundSample = world.sampleAmbient(1);
    expect(boundSample.density).toBeCloseTo(10, 5);
    for (const id of ELEMENT_IDS) {
      expect(boundSample.mix[id]).toBeCloseTo(sim.ambient.mix[id], 6);
    }
    ELEMENT_IDS.forEach((id, k) => {
      expect(Array.from(sim.amounts[id])).toEqual(beforeAmounts[k]);
      expect(Array.from(sim.freeAmounts[id])).toEqual(beforeFree[k]);
    });
    expect(Array.from(sim.temperature)).toEqual(beforeTemp);
    expect(sim.tick).toBe(0);
    expect(sim.bodies).toHaveLength(0);

    const circle = [0, 1, sim.width];
    for (const idx of circle) {
      for (const id of ELEMENT_IDS) {
        sim.freeAmounts[id][idx] = sim.amounts[id][idx] ?? 0;
      }
    }
    const freeSample = world.sampleAmbient(1);
    expect(freeSample.density).toBeCloseTo(5, 5);
    for (const id of ELEMENT_IDS) {
      expect(freeSample.mix[id]).toBeCloseTo(sim.ambient.mix[id], 6);
    }

    for (const idx of circle) {
      for (const id of ELEMENT_IDS) {
        sim.freeAmounts[id][idx] = id === 'Fire' ? 0 : (sim.amounts[id][idx] ?? 0);
      }
    }
    const mixed = world.sampleAmbient(1);
    expect(mixed.density).toBeCloseTo(6, 5);
    expect(mixed.mix.Fire).toBeCloseTo(2 / 6, 6);
    expect(mixed.mix.Air).toBeCloseTo(1.5 / 6, 6);
    expect(mixed.mix.Water).toBeCloseTo(1.25 / 6, 6);
    expect(mixed.mix.Earth).toBeCloseTo(1.25 / 6, 6);
  });

  it('samples the shipped chaotic biome at free-weighted density', () => {
    const chaos = content.biomes['chaos'];
    if (!chaos) throw new Error('missing chaos biome');
    expect(chaos.chaotic).toBe(true);
    const sim = createSimulation(content, 'chaos', { width: 12, height: 8 });
    const sample = new SimWorld(sim).sampleAmbient(4);
    expect(sample.density).toBeCloseTo(5, 5);
    for (const id of ELEMENT_IDS) {
      expect(sample.mix[id]).toBeCloseTo(0.25, 6);
    }
  });

  it('falls back to biome targets when the sample circle has no effective mana', () => {
    const sim = createSimulation(content, 'temperate', { width: 12, height: 8 });
    const { x: cx, y: cy } = sim.caster;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        if (dx * dx + dy * dy > 4) continue;
        const idx = (cy + dy) * sim.width + (cx + dx);
        for (const id of ELEMENT_IDS) {
          sim.amounts[id][idx] = 0;
          sim.freeAmounts[id][idx] = 0;
        }
      }
    }
    const sample = new SimWorld(sim).sampleAmbient(2);
    expect(sample.density).toBeCloseTo(sim.biome.density, 6);
    const fallbackMix = normalizedMix(sim.biome);
    for (const id of ELEMENT_IDS) {
      expect(sample.mix[id]).toBeCloseTo(fallbackMix[id], 6);
    }
  });
});
