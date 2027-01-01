import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, parseContent } from '@arcane/schema';
import type { Content, ElementId } from '@arcane/schema';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { createSimulation } from '../src';
import type { PhysicsParams, Simulation } from '../src';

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

function contentWithRates(overrides: Partial<Content['world']['magicule']>): Content {
  const rawWorld = JSON.parse(JSON.stringify(world)) as {
    magicule: Record<string, number>;
    [key: string]: unknown;
  };
  rawWorld.magicule = { ...rawWorld.magicule, ...overrides };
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

function clearCells(sim: Simulation): void {
  for (const id of ELEMENT_IDS) {
    sim.amounts[id].fill(0);
    sim.freeAmounts[id].fill(0);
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

function boundOnly(overrides: Partial<Content['world']['magicule']> = {}): Content {
  return contentWithRates({
    attractionDriftPerSecond: 0,
    bindRatePerSecond: 0,
    ...overrides,
  });
}

describe('Vertical stratification and buoyancy flux (G-2, E-2)', () => {
  it('keeps equilibrium bound ambient pools still', () => {
    const sim = createSimulation(content, 'temperate', { width: 6, height: 6, physics: FROZEN_PHYSICS });
    const before = ELEMENT_IDS.map((id) => Array.from(sim.amounts[id]));
    for (let t = 0; t < 3; t += 1) sim.step();
    ELEMENT_IDS.forEach((id, k) => {
      expect(Array.from(sim.amounts[id])).toEqual(before[k]);
      for (const value of sim.freeAmounts[id]) expect(value).toBe(0);
    });
  });

  it('settles an Earth-rich bound pool downward as a unit and preserves ratios', () => {
    const quiet = boundOnly();
    const sim = createSimulation(quiet, 'temperate', { width: 9, height: 9, physics: FROZEN_PHYSICS });
    const idx = 4 * sim.width + 4;
    const above = idx - sim.width;
    const below = idx + sim.width;
    const pool: Record<ElementId, number> = { Air: 0.5, Water: 0.5, Fire: 0.5, Earth: 10 };
    for (const id of ELEMENT_IDS) {
      sim.amounts[id][idx] = pool[id];
      sim.freeAmounts[id][idx] = 0;
    }
    const mass = 11.5;
    const poolWeight = (0.5 * 0.25 + 0.5 * 1 + 0.5 * 0.75 + 10 * 2) / mass;
    const { gravityCellsPerS2, buoyancy } = quiet.world;
    const speed = (gravityCellsPerS2 / buoyancy.looseDragPerSecond) * (1 - sim.ambientWeight / poolWeight);
    const fraction = speed * sim.dt;
    const beforeAbove = ELEMENT_IDS.map((id) => sim.amounts[id][above] ?? 0);
    const beforeBelow = ELEMENT_IDS.map((id) => sim.amounts[id][below] ?? 0);
    const beforeSums = ELEMENT_IDS.map((id) => sumElement(sim, id));

    sim.step();

    for (const id of ELEMENT_IDS) {
      const k = ELEMENT_IDS.indexOf(id);
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(pool[id] * (1 - fraction), 4);
      expect(sim.freeAmounts[id][idx] ?? 0).toBe(0);
      expect(sim.amounts[id][above] ?? 0).toBeCloseTo(beforeAbove[k] ?? 0, 5);
      expect(sim.amounts[id][below] ?? 0).toBeCloseTo((beforeBelow[k] ?? 0) + pool[id] * fraction, 4);
      expect(sim.boundAmounts[id][idx] ?? 0).toBeCloseTo(pool[id] * (1 - fraction), 4);
    }
    const movedAir = (sim.amounts.Air[below] ?? 0) - (sim.ambientTarget.Air ?? 0);
    const movedEarth = (sim.amounts.Earth[below] ?? 0) - (sim.ambientTarget.Earth ?? 0);
    expect(movedEarth).toBeGreaterThan(0);
    expect(movedAir / movedEarth).toBeCloseTo(pool.Air / pool.Earth, 5);
    ELEMENT_IDS.forEach((id, k) => {
      expect(sumElement(sim, id)).toBeCloseTo(beforeSums[k] ?? 0, 3);
    });
    expectPoolInvariants(sim);
  });

  it('rises an Air-rich bound pool upward at the terminal speed clamp', () => {
    const quiet = boundOnly();
    const sim = createSimulation(quiet, 'temperate', { width: 9, height: 9, physics: FROZEN_PHYSICS });
    const idx = 4 * sim.width + 4;
    const above = idx - sim.width;
    const pool: Record<ElementId, number> = { Air: 10, Water: 0.5, Fire: 0.5, Earth: 0.5 };
    for (const id of ELEMENT_IDS) {
      sim.amounts[id][idx] = pool[id];
      sim.freeAmounts[id][idx] = 0;
    }
    const beforeAbove = ELEMENT_IDS.map((id) => sim.amounts[id][above] ?? 0);
    const maxFraction = quiet.world.buoyancy.maxSettleSpeedCellsPerS * sim.dt;

    sim.step();

    for (const id of ELEMENT_IDS) {
      expect(sim.freeAmounts[id][idx] ?? 0).toBe(0);
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(pool[id] * (1 - maxFraction), 4);
      expect(sim.amounts[id][above] ?? 0).toBeCloseTo(
        (beforeAbove[ELEMENT_IDS.indexOf(id)] ?? 0) + pool[id] * maxFraction,
        4,
      );
      expect(sim.amounts[id][idx + sim.width] ?? 0).toBeCloseTo(sim.ambientTarget[id] ?? 0, 5);
    }
    expectPoolInvariants(sim);
  });

  it('settles free particles by own element weight in a lighter ambient', () => {
    const sim = createSimulation(contentWithRates({ attractionDriftPerSecond: 0 }), 'chaos', {
      width: 5,
      height: 5,
      physics: FROZEN_PHYSICS,
    });
    clearCells(sim);
    const center = 2 * sim.width + 2;
    const up = center - sim.width;
    const down = center + sim.width;
    setFreeOnly(sim, center, { Air: 10, Water: 10, Fire: 10, Earth: 10 });
    const beforeSums = ELEMENT_IDS.map((id) => sumElement(sim, id));
    const { gravityCellsPerS2, buoyancy } = content.world;
    const speedScale = gravityCellsPerS2 / buoyancy.looseDragPerSecond;
    const settle = (weight: number): number => {
      const raw = speedScale * (1 - sim.ambientWeight / weight);
      return Math.max(-buoyancy.maxSettleSpeedCellsPerS, Math.min(buoyancy.maxSettleSpeedCellsPerS, raw));
    };
    const airMove = 10 * Math.min(1, Math.abs(settle(0.25)) * sim.dt);
    const fireMove = 10 * Math.min(1, Math.abs(settle(0.75)) * sim.dt);
    const earthMove = 10 * Math.min(1, Math.abs(settle(2.0)) * sim.dt);

    sim.step();

    expect(sim.amounts.Air[up] ?? 0).toBeCloseTo(airMove, 4);
    expect(sim.amounts.Air[center] ?? 0).toBeCloseTo(10 - airMove, 4);
    expect(sim.amounts.Fire[up] ?? 0).toBeCloseTo(fireMove, 4);
    expect(sim.amounts.Fire[center] ?? 0).toBeCloseTo(10 - fireMove, 4);
    expect(sim.amounts.Water[up] ?? 0).toBe(0);
    expect(sim.amounts.Water[center] ?? 0).toBe(10);
    expect(sim.amounts.Earth[down] ?? 0).toBeCloseTo(earthMove, 4);
    expect(sim.amounts.Earth[center] ?? 0).toBeCloseTo(10 - earthMove, 4);
    for (let i = 0; i < sim.width * sim.height; i += 1) {
      for (const id of ELEMENT_IDS) {
        expect(sim.freeAmounts[id][i] ?? 0).toBeCloseTo(sim.amounts[id][i] ?? 0, 6);
        expect(sim.boundAmounts[id][i] ?? 0).toBe(0);
      }
    }
    ELEMENT_IDS.forEach((id, k) => {
      expect(sumElement(sim, id)).toBeCloseTo(beforeSums[k] ?? 0, 3);
    });
  });

  it('raises hot mana relative to cold mana', () => {
    const rates = contentWithRates({ attractionDriftPerSecond: 0 });
    const hotSim = createSimulation(rates, 'chaos', { width: 5, height: 5, physics: FROZEN_PHYSICS });
    clearCells(hotSim);
    const center = 2 * hotSim.width + 2;
    setFreeOnly(hotSim, center, { Air: 0, Water: 10, Fire: 0, Earth: 0 });
    hotSim.temperature[center] = 1500;
    hotSim.step();
    expect(hotSim.amounts.Water[center - hotSim.width] ?? 0).toBeCloseTo(4, 4);
    expect(hotSim.amounts.Water[center] ?? 0).toBeCloseTo(6, 4);

    const coldSim = createSimulation(rates, 'chaos', { width: 5, height: 5, physics: FROZEN_PHYSICS });
    clearCells(coldSim);
    setFreeOnly(coldSim, center, { Air: 0, Water: 10, Fire: 0, Earth: 0 });
    coldSim.step();
    expect(coldSim.amounts.Water[center] ?? 0).toBe(10);
    expect(coldSim.amounts.Water[center - coldSim.width] ?? 0).toBe(0);

    const boundSim = createSimulation(boundOnly(), 'temperate', {
      width: 5,
      height: 5,
      physics: FROZEN_PHYSICS,
    });
    const boundIdx = 2 * boundSim.width + 2;
    boundSim.temperature[boundIdx] = 1500;
    const beforeAbove = ELEMENT_IDS.map((id) => boundSim.amounts[id][boundIdx - boundSim.width] ?? 0);
    boundSim.step();
    for (const id of ELEMENT_IDS) {
      const ambient = boundSim.ambientTarget[id] ?? 0;
      expect(boundSim.freeAmounts[id][boundIdx] ?? 0).toBe(0);
      expect(boundSim.amounts[id][boundIdx] ?? 0).toBeCloseTo(ambient * 0.6, 4);
      expect(boundSim.amounts[id][boundIdx - boundSim.width] ?? 0).toBeCloseTo(
        (beforeAbove[ELEMENT_IDS.indexOf(id)] ?? 0) + ambient * 0.4,
        4,
      );
    }
    expectPoolInvariants(boundSim);
  });

  it('emerges a vertical gradient from a uniform chaotic ambient', () => {
    const sim = createSimulation(contentWithRates({ attractionDriftPerSecond: 0 }), 'chaos', {
      width: 12,
      height: 24,
    });
    for (let t = 0; t < 40; t += 1) sim.step();
    const avg = (id: ElementId, from: number, to: number): number => {
      let sum = 0;
      let count = 0;
      for (let y = from; y < to; y += 1) {
        for (let x = 0; x < sim.width; x += 1) {
          sum += sim.amounts[id][y * sim.width + x] ?? 0;
          count += 1;
        }
      }
      return sum / count;
    };
    expect(avg('Air', 0, 4)).toBeGreaterThan(5);
    expect(avg('Air', sim.height - 4, sim.height)).toBeLessThan(1);
    expect(avg('Earth', 0, 4)).toBeLessThan(1);
    expect(avg('Earth', sim.height - 4, sim.height)).toBeGreaterThan(4);
    expect(avg('Water', 0, 4)).toBeCloseTo(2.5, 1);
    expect(avg('Water', sim.height - 4, sim.height)).toBeCloseTo(2.5, 1);
    for (let i = 0; i < sim.width * sim.height; i += 1) {
      for (const id of ELEMENT_IDS) {
        expect(sim.freeAmounts[id][i] ?? 0).toBeCloseTo(sim.amounts[id][i] ?? 0, 5);
        expect(sim.boundAmounts[id][i] ?? 0).toBe(0);
      }
    }
  });

  it('clamps vertical flow at grid edges without wrapping', () => {
    const sim = createSimulation(contentWithRates({ attractionDriftPerSecond: 0 }), 'chaos', {
      width: 5,
      height: 4,
      physics: FROZEN_PHYSICS,
    });
    clearCells(sim);
    const top = 0;
    const bottom = 3 * sim.width;
    setFreeOnly(sim, top, { Air: 10, Water: 0, Fire: 0, Earth: 0 });
    setFreeOnly(sim, bottom, { Air: 0, Water: 0, Fire: 0, Earth: 10 });

    sim.step();

    expect(sim.amounts.Air[top] ?? 0).toBeCloseTo(10, 5);
    expect(sim.amounts.Air[bottom] ?? 0).toBe(0);
    expect(sim.amounts.Earth[bottom] ?? 0).toBeCloseTo(10, 5);
    expect(sim.amounts.Earth[top] ?? 0).toBe(0);
  });

  it('unbinds a sub-floor remainder after stratification moves part of a bound pool away', () => {
    const quiet = boundOnly();
    const sim = createSimulation(quiet, 'temperate', { width: 5, height: 5, physics: FROZEN_PHYSICS });
    const idx = 2 * sim.width + 2;
    const above = idx - sim.width;
    const pool: Record<ElementId, number> = { Air: 10, Water: 0.15, Fire: 0.15, Earth: 0.15 };
    for (const id of ELEMENT_IDS) {
      sim.amounts[id][idx] = pool[id];
      sim.freeAmounts[id][idx] = 0;
    }
    const beforeAbove = ELEMENT_IDS.map((id) => sim.amounts[id][above] ?? 0);
    const beforeSums = ELEMENT_IDS.map((id) => sumElement(sim, id));

    sim.step();

    for (const id of ELEMENT_IDS) {
      const remaining = pool[id] * 0.6;
      const moved = pool[id] * 0.4;
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(remaining, 5);
      expect(sim.freeAmounts[id][idx] ?? 0).toBeCloseTo(remaining, 5);
      expect(sim.boundAmounts[id][idx] ?? 0).toBe(0);
      expect(sim.amounts[id][above] ?? 0).toBeCloseTo(
        (beforeAbove[ELEMENT_IDS.indexOf(id)] ?? 0) + moved,
        5,
      );
      expect(sim.freeAmounts[id][above] ?? 0).toBe(0);
      expect(sim.boundAmounts[id][above] ?? 0).toBeCloseTo(
        (beforeAbove[ELEMENT_IDS.indexOf(id)] ?? 0) + moved,
        5,
      );
    }
    ELEMENT_IDS.forEach((id, k) => {
      expect(sumElement(sim, id)).toBeCloseTo(beforeSums[k] ?? 0, 3);
    });
    expectPoolInvariants(sim);
  });
});
