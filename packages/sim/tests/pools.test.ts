import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, parseContent } from '@arcane/schema';
import type { Content, ElementId, ProjectileEffect } from '@arcane/schema';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { PHASE_SLOTS, Simulation, createSimulation } from '../src';
import type { PhysicsParams } from '../src';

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

function makeEffect(overrides: Partial<ProjectileEffect> = {}): ProjectileEffect {
  const mass = overrides.mass ?? 2;
  return {
    kind: 'projectile',
    form: 'projectile',
    origin: { x: 0, y: 0 },
    velocity: { x: 12, y: 0 },
    speed: 12,
    lifetimeMs: 3000,
    mass,
    density: 3,
    temperatureK: 900,
    composition: { Air: 0, Water: 0, Fire: mass, Earth: 0 },
    ...overrides,
  };
}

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

function expectPoolInvariants(sim: Simulation): void {
  const minUnit = sim.world.magicule.minUnitPerElement;
  const bound = sim.boundAmounts;
  for (const id of ELEMENT_IDS) {
    for (let i = 0; i < sim.amounts[id].length; i += 1) {
      const total = sim.amounts[id][i] ?? 0;
      const free = sim.freeAmounts[id][i] ?? 0;
      expect(total).toBeGreaterThanOrEqual(0);
      expect(free).toBeGreaterThanOrEqual(0);
      expect(free).toBeLessThanOrEqual(total);
      if ((bound[id][i] ?? 0) < 0) throw new Error(`negative bound for ${id} at ${i}`);
    }
  }
  for (let i = 0; i < sim.width * sim.height; i += 1) {
    const values = ELEMENT_IDS.map((id) => bound[id][i] ?? 0);
    if (values.some((value) => value > 0)) {
      for (const value of values) expect(value).toBeGreaterThanOrEqual(minUnit);
    }
  }
}

describe('Simulation phase pipeline', () => {
  it('exposes the canonical slot order and a canon-ordered active pipeline', () => {
    expect(PHASE_SLOTS).toEqual([
      'ambient',
      'diffusion',
      'attraction',
      'stratification',
      'binding',
      'reaction',
      'channel',
      'bodyMotion',
      'tailMotion',
      'deposits',
      'commit',
    ]);
    const sim = createSimulation(content, 'temperate', { width: 16, height: 8 });
    expect(sim.activePhaseSlots).toEqual([
      'ambient',
      'diffusion',
      'attraction',
      'stratification',
      'binding',
      'bodyMotion',
      'tailMotion',
      'deposits',
      'commit',
    ]);
    const positions = sim.activePhaseSlots.map((slot) => PHASE_SLOTS.indexOf(slot));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});

describe('Simulation mana pools', () => {
  it('initializes every shipped biome as stable bound magicules', () => {
    for (const biomeId of ['hell', 'temperate', 'ice']) {
      const sim = createSimulation(content, biomeId, { width: 24, height: 12 });
      const bound = sim.boundAmounts;
      for (const id of ELEMENT_IDS) {
        for (let i = 0; i < sim.amounts[id].length; i += 1) {
          const total = sim.amounts[id][i] ?? 0;
          expect(total).toBeCloseTo(sim.ambientTarget[id], 4);
          expect(sim.freeAmounts[id][i] ?? 0).toBe(0);
          expect(bound[id][i] ?? 0).toBeCloseTo(total, 6);
          expect(bound[id][i] ?? 0).toBeGreaterThanOrEqual(content.world.magicule.minUnitPerElement);
        }
      }
    }
  });

  it('initializes chaotic and unbindable ambients as free particles only', () => {
    const chaos = createSimulation(content, 'chaos', { width: 16, height: 8 });
    for (const id of ELEMENT_IDS) {
      for (let i = 0; i < chaos.amounts[id].length; i += 1) {
        const total = chaos.amounts[id][i] ?? 0;
        expect(total).toBeCloseTo(chaos.ambientTarget[id], 5);
        expect(chaos.freeAmounts[id][i] ?? 0).toBeCloseTo(total, 6);
        expect(chaos.boundAmounts[id][i] ?? 0).toBe(0);
      }
    }

    const temperate = content.biomes['temperate'];
    if (!temperate) throw new Error('missing temperate biome');
    const thinBiome = { ...temperate, id: 'thin', name: 'Thin', density: 0.2, chaotic: false };
    const thin = new Simulation({
      width: 16,
      height: 8,
      biome: thinBiome,
      elements: content.elements,
      world: content.world,
    });
    for (const id of ELEMENT_IDS) {
      expect(thin.ambientTarget[id]).toBeLessThan(content.world.magicule.minUnitPerElement);
      expect(thin.freeAmounts[id][0] ?? 0).toBeCloseTo(thin.amounts[id][0] ?? 0, 6);
      expect(thin.boundAmounts[id][0] ?? 0).toBe(0);
    }
  });

  it('keeps pool invariants through ambient, diffusion, bodies, and deposits', () => {
    for (const biomeId of ['hell', 'temperate', 'ice']) {
      const sim = createSimulation(content, biomeId, { width: 32, height: 16 });
      const hot = 5 * sim.width + 10;
      sim.temperature[hot] = 900;
      sim.amounts.Fire[hot] = 30;
      sim.spawnEffect(makeEffect({ lifetimeMs: 350, mass: 2 }));
      for (let t = 0; t < 12; t += 1) {
        sim.step();
        expectPoolInvariants(sim);
      }
    }
  });

  it('ambient relaxation adds to free pools and removes bound before free', () => {
    const physics = { ...FROZEN_PHYSICS, ambientRelaxPerSecond: 0.25 };
    const rate = 0.25 * 0.1;
    const quiet = contentWithMagicule({}, true);

    const gain = createSimulation(quiet, 'temperate', { width: 16, height: 8, physics });
    const gainIdx = 4 * gain.width + 8;
    const targetFire = gain.ambientTarget.Fire;
    gain.amounts.Fire[gainIdx] = targetFire / 2;
    const gainBefore = gain.amounts.Fire[gainIdx] ?? 0;
    gain.step();
    expect((gain.amounts.Fire[gainIdx] ?? 0) - gainBefore).toBeCloseTo((targetFire - gainBefore) * rate, 5);
    expect(gain.freeAmounts.Fire[gainIdx] ?? 0).toBeCloseTo((targetFire - gainBefore) * rate, 5);
    expect(gain.boundAmounts.Fire[gainIdx] ?? 0).toBeCloseTo(gainBefore, 5);

    const drain = createSimulation(quiet, 'temperate', { width: 16, height: 8, physics });
    const drainIdx = 4 * drain.width + 8;
    drain.amounts.Fire[drainIdx] = targetFire + 5;
    const drainBefore = drain.amounts.Fire[drainIdx] ?? 0;
    drain.step();
    expect((drain.amounts.Fire[drainIdx] ?? 0) - drainBefore).toBeCloseTo(-5 * rate, 5);
    expect(drain.freeAmounts.Fire[drainIdx] ?? 0).toBe(0);
    expect(drain.boundAmounts.Fire[drainIdx] ?? 0).toBeCloseTo(drainBefore - 5 * rate, 5);

    const spill = createSimulation(quiet, 'temperate', { width: 16, height: 8, physics });
    const spillIdx = 4 * spill.width + 8;
    spill.amounts.Fire[spillIdx] = 10;
    spill.freeAmounts.Fire[spillIdx] = 9.95;
    spill.step();
    expect(spill.amounts.Fire[spillIdx] ?? 0).toBeCloseTo(9.8, 5);
    expect(spill.freeAmounts.Fire[spillIdx] ?? 0).toBeCloseTo(9.8, 5);
    expect(spill.boundAmounts.Fire[spillIdx] ?? 0).toBeCloseTo(0, 6);
  });

  it('terminal deposits add mass to free pools and keep existing bound pools', () => {
    const sim = createSimulation(content, 'temperate', { width: 24, height: 12, physics: FROZEN_PHYSICS });
    sim.spawnEffect(makeEffect({ velocity: { x: 0, y: 0 }, speed: 0, lifetimeMs: 250, mass: 1.5 }));
    sim.step();
    sim.step();
    sim.step();
    expect(sim.bodies).toHaveLength(0);
    const idx = sim.caster.y * sim.width + sim.caster.x;
    const fire = sim.amounts.Fire[idx] ?? 0;
    const freeFire = sim.freeAmounts.Fire[idx] ?? 0;
    expect(freeFire).toBeGreaterThan(0.05);
    expect(fire - freeFire).toBeCloseTo(sim.ambientTarget.Fire, 5);
    expect(sim.boundAmounts.Fire[idx] ?? 0).toBeCloseTo(sim.ambientTarget.Fire, 5);
    expect(sim.freeAmounts.Air[idx] ?? 0).toBe(0);
    expect(sim.boundAmounts.Air[idx] ?? 0).toBeCloseTo(sim.ambientTarget.Air, 5);
    expect(sim.tailParcels).toHaveLength(0);
  });

  it('unbinds cells whose bound pool drops below the floor without changing totals', () => {
    const quiet = contentWithMagicule({ bindRatePerSecond: 0, attractionDriftPerSecond: 0 }, true);
    const sim = createSimulation(quiet, 'temperate', { width: 16, height: 8, physics: FROZEN_PHYSICS });
    const idx = 4 * sim.width + 8;
    sim.amounts.Earth[idx] = 0.05;
    const totalsBefore = ELEMENT_IDS.map((id) => sim.amounts[id][idx] ?? 0);
    sim.step();
    ELEMENT_IDS.forEach((id, k) => {
      expect(sim.amounts[id][idx] ?? 0).toBeCloseTo(totalsBefore[k] ?? 0, 6);
      expect(sim.freeAmounts[id][idx] ?? 0).toBeCloseTo(totalsBefore[k] ?? 0, 6);
      expect(sim.boundAmounts[id][idx] ?? 0).toBe(0);
    });
    const other = 2 * sim.width + 3;
    for (const id of ELEMENT_IDS) {
      expect(sim.freeAmounts[id][other] ?? 0).toBe(0);
      expect(sim.boundAmounts[id][other] ?? 0).toBeCloseTo(sim.ambientTarget[id], 5);
    }
  });

  it('unbinds a bound pool that diffusion pushes below the floor', () => {
    const physics = {
      ...FROZEN_PHYSICS,
      elementDiffusionPerTick: { Air: 0, Water: 0, Fire: 0.05, Earth: 0 },
    };
    const quiet = contentWithMagicule({ bindRatePerSecond: 0, attractionDriftPerSecond: 0 }, true);
    const sim = createSimulation(quiet, 'temperate', { width: 24, height: 12, physics });
    const idx = 6 * sim.width + 12;
    for (const neighbor of [idx - 1, idx + 1, idx - sim.width, idx + sim.width]) {
      sim.amounts.Fire[neighbor] = 0;
    }
    sim.amounts.Fire[idx] = 0.1005;
    sim.step();
    const centerFire = sim.amounts.Fire[idx] ?? 0;
    expect(centerFire).toBeCloseTo(0.1005 * (1 - 4 * 0.05), 5);
    expect(sim.freeAmounts.Fire[idx] ?? 0).toBeCloseTo(centerFire, 6);
    expect(sim.boundAmounts.Fire[idx] ?? 0).toBe(0);
    expect(sim.boundAmounts.Air[idx] ?? 0).toBe(0);
    expect(sim.freeAmounts.Air[idx] ?? 0).toBeCloseTo(sim.ambientTarget.Air, 5);
  });

  it('conserves each element across shed and terminal deposits when relaxation is disabled', () => {
    const sim = createSimulation(content, 'hell', {
      width: 40,
      height: 20,
      physics: { ...FROZEN_PHYSICS, trailShedPerSecond: 0.4 },
    });
    const initial = {} as Record<ElementId, number>;
    for (const id of ELEMENT_IDS) {
      let sum = 0;
      for (const value of sim.amounts[id]) sum += value;
      initial[id] = sum;
    }
    const composition: Record<ElementId, number> = { Air: 1, Water: 0.5, Fire: 2, Earth: 0.5 };
    sim.spawnEffect(
      makeEffect({ velocity: { x: 8, y: 0 }, speed: 8, lifetimeMs: 5000, mass: 4, composition }),
    );
    let steps = 0;
    while ((sim.bodies.length > 0 || sim.tailParcels.length > 0) && steps < 200) {
      sim.step();
      steps += 1;
    }
    expect(sim.bodies).toHaveLength(0);
    expect(sim.tailParcels).toHaveLength(0);
    for (const id of ELEMENT_IDS) {
      let sum = 0;
      for (const value of sim.amounts[id]) sum += value;
      expect(Math.abs(sum - initial[id] - composition[id])).toBeLessThan(0.02);
    }
  });

  it('records spawnSpeed and keeps pool state deterministic', () => {
    const run = (): Simulation => {
      const sim = createSimulation(content, 'ice', { width: 24, height: 12 });
      const body = sim.spawnEffect(
        makeEffect({
          velocity: { x: 9, y: 0 },
          speed: 9,
          mass: 3,
          composition: { Air: 1, Water: 1, Fire: 0.5, Earth: 0.5 },
        }),
      );
      expect(body.spawnSpeed).toBeCloseTo(9, 10);
      const still = sim.spawnEffect(makeEffect({ velocity: { x: 0, y: 0 }, speed: 0, lifetimeMs: 500, mass: 1 }));
      expect(still.spawnSpeed).toBe(0);
      for (let i = 0; i < 6; i += 1) sim.step();
      return sim;
    };
    const a = run();
    const b = run();
    for (const id of ELEMENT_IDS) {
      expect(Array.from(a.amounts[id])).toEqual(Array.from(b.amounts[id]));
      expect(Array.from(a.freeAmounts[id])).toEqual(Array.from(b.freeAmounts[id]));
    }
    expect(Array.from(a.temperature)).toEqual(Array.from(b.temperature));
  });
});
