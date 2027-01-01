import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, parseContent } from '@arcane/schema';
import type { Content, ElementId, ProjectileEffect } from '@arcane/schema';
import { compileSpell, runCast } from '@arcane/core';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import {
  DEFAULT_SIM_HEIGHT,
  DEFAULT_SIM_WIDTH,
  SimWorld,
  createSimulation,
} from '../src';
import type { PhysicsParams } from '../src';
import type { Simulation } from '../src';

const content: Content = parseContent({ elements, biomes, runes, world });

const FIREBALL_SOURCE = `
word LAUNCH(mass, speed) =
  CONDENSE(density=3, mass=mass)
  |> HEAT(+200)
  |> PROPEL(AIM, speed=speed)
  |> RELEASE(projectile, life=3s)

spell Fireball =
  DRAW(r=4)
  |> FILTER(Fire)
  |> TOPUP(Fire, min=8)
  |> LAUNCH(mass=10, speed=12)
`;

const FROZEN_PHYSICS: PhysicsParams = {
  ambientRelaxPerSecond: 0,
  thermalDiffusionPerTick: 0,
  temperatureRelaxPerSecond: 0,
  elementDiffusionPerTick: { Air: 0, Water: 0, Fire: 0, Earth: 0 },
  trailShedPerSecond: 0,
  bodyHeatContactPerSecond: 0,
  pixelsPerMassUnit: 12,
};

function biomeOf(biomeId: string) {
  const biome = content.biomes[biomeId];
  if (!biome) throw new Error(`Unknown biome ${biomeId}`);
  return biome;
}

function sumAll(amounts: Record<ElementId, Float32Array>): number {
  let total = 0;
  for (const id of ELEMENT_IDS) {
    for (let i = 0; i < amounts[id].length; i += 1) total += amounts[id][i] ?? 0;
  }
  return total;
}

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

describe('Simulation ambient', () => {
  it('initializes cells to the biome ambient mix and mixed base temperature', () => {
    for (const biomeId of ['hell', 'temperate', 'ice']) {
      const biome = biomeOf(biomeId);
      const sim = createSimulation(content, biomeId, { width: 24, height: 12 });
      const expectedTemp = ELEMENT_IDS.reduce(
        (sum, id) => sum + sim.ambient.mix[id] * content.elements[id].baseTemperatureK,
        0,
      );
      expect(sim.width).toBe(24);
      expect(sim.height).toBe(12);
      expect(sim.caster).toEqual({ x: 4, y: 6 });
      expect(sim.tick).toBe(0);
      expect(sim.timeSeconds).toBe(0);
      expect(sim.bodies).toHaveLength(0);
      expect(sim.ambient.density).toBe(biome.density);
      expect(sim.ambient.temperatureK).toBeCloseTo(expectedTemp, 6);
      for (const id of ELEMENT_IDS) {
        const expected = biome.density * sim.ambient.mix[id];
        expect(sim.ambientTarget[id]).toBeCloseTo(expected, 6);
        for (const value of sim.amounts[id]) expect(value).toBeCloseTo(expected, 4);
      }
      for (const value of sim.temperature) expect(value).toBeCloseTo(expectedTemp, 3);
    }
  });

  it('restores the ambient state on reset', () => {
    const sim = createSimulation(content, 'temperate', { width: 24, height: 12 });
    sim.amounts.Fire[5] = 90;
    sim.temperature[5] = 900;
    sim.spawnEffect(makeEffect());
    sim.step();
    expect(sim.bodies).toHaveLength(1);
    sim.reset();
    expect(sim.tick).toBe(0);
    expect(sim.timeSeconds).toBe(0);
    expect(sim.bodies).toHaveLength(0);
    expect(sim.amounts.Fire[5]).toBeCloseTo(sim.ambientTarget.Fire, 5);
    expect(sim.temperature[5]).toBeCloseTo(sim.ambient.temperatureK, 3);
  });

  it('rejects unknown biomes and invalid grid sizes', () => {
    expect(() => createSimulation(content, 'lava')).toThrow(/Unknown biome/);
    expect(() => createSimulation(content, 'hell', { width: 1, height: 10 })).toThrow(RangeError);
    expect(() => createSimulation(content, 'hell', { width: 10, height: 10, dt: 0 })).toThrow(RangeError);
  });
});

describe('Simulation transport', () => {
  it('diffuses heat and elements from a hot spot deterministically', () => {
    const run = (): Simulation => {
      const sim = createSimulation(content, 'temperate', { width: 32, height: 16 });
      const idx = 8 * 32 + 16;
      sim.temperature[idx] = 900;
      sim.amounts.Fire[idx] = 30;
      for (let i = 0; i < 5; i += 1) sim.step();
      return sim;
    };
    const a = run();
    const b = run();
    const center = 8 * 32 + 16;
    const neighbor = 8 * 32 + 17;
    expect(a.temperature[center]).toBeLessThan(900);
    expect(a.temperature[neighbor]).toBeGreaterThan(a.ambient.temperatureK);
    expect(a.amounts.Fire[center]).toBeLessThan(30);
    expect(a.amounts.Fire[neighbor]).toBeGreaterThan(a.ambientTarget.Fire ?? 0);
    expect(Array.from(a.temperature)).toEqual(Array.from(b.temperature));
    for (const id of ELEMENT_IDS) {
      expect(Array.from(a.amounts[id])).toEqual(Array.from(b.amounts[id]));
    }
    expect(a.tick).toBe(5);
    expect(a.timeSeconds).toBeCloseTo(0.5, 9);
  });

  it('sheds physical tail parcels at the trailing edge, shrinks the body, and conserves mass', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 100,
      physics: { ...FROZEN_PHYSICS, trailShedPerSecond: 0.5 },
    });
    const initial = sumAll(sim.amounts);
    const body = sim.spawnEffect(
      makeEffect({ velocity: { x: 10, y: 0 }, speed: 10, lifetimeMs: 5000, mass: 4 }),
    );
    const startingRadius = body.radius;
    expect(startingRadius).toBeCloseTo(Math.sqrt((4 / 3) * 12 / Math.PI), 6);
    expect(body.position).toEqual({ x: 8, y: 10 });
    sim.step();
    expect(body.position.x).toBeCloseTo(9, 10);
    expect(body.position.y).toBe(10);
    expect(body.ageMs).toBeCloseTo(100, 6);
    expect(body.mass).toBeCloseTo(4 * (1 - 0.5 * 0.1), 6);
    expect(body.radius).toBeLessThan(startingRadius);
    expect(sim.tailParcels).toHaveLength(1);
    const parcel = sim.tailParcels[0]!;
    expect(parcel.id).toBe(1);
    expect(parcel.element).toBe('Fire');
    expect(parcel.mass).toBeCloseTo(0.2 * (1 - 0.8 * 0.1), 6);
    expect(parcel.position.x).toBeCloseTo(9 - startingRadius - 0.28, 6);
    expect(parcel.position.y).toBeCloseTo(10 - 0.062, 6);
    expect(parcel.velocity.x).toBeCloseTo(-2.8, 6);
    expect(parcel.velocity.y).toBeCloseTo(-0.62, 6);
    expect(parcel.temperatureK).toBe(900);
    expect(parcel.ageMs).toBeCloseTo(100, 6);
    expect(parcel.ttlMs).toBe(1000);
    expect(sumAll(sim.amounts) + parcel.mass).toBeCloseTo(initial + (4 - body.mass), 3);
    const row = sim.caster.y;
    const depositCell = Math.floor(parcel.position.y) * sim.width + Math.floor(parcel.position.x);
    expect(sim.amounts.Fire[depositCell] ?? 0).toBeCloseTo((sim.ambientTarget.Fire ?? 0) + 0.016, 5);
    expect(sim.freeAmounts.Fire[depositCell] ?? 0).toBeCloseTo(0.016, 5);
    const startCell = row * sim.width + sim.caster.x;
    expect(sim.amounts.Fire[startCell] ?? 0).toBeCloseTo(sim.ambientTarget.Fire ?? 0, 5);
    const farCell = (row + 8) * sim.width + sim.caster.x;
    expect(sim.amounts.Fire[farCell]).toBeCloseTo(sim.ambientTarget.Fire, 5);
    expect(sim.amounts.Air[startCell]).toBeCloseTo(sim.ambientTarget.Air, 5);
  });

  it('conserves mass while the body travels and impacts the boundary', () => {
    const sim = createSimulation(content, 'hell', {
      width: 40,
      height: 20,
      mt: 100,
      physics: FROZEN_PHYSICS,
    });
    const initial = sumAll(sim.amounts);
    expect(initial).toBeCloseTo(10 * 40 * 20, 3);
    sim.spawnEffect(makeEffect({ mass: 2 }));
    let steps = 0;
    while (sim.bodies.length > 0 && steps < 100) {
      sim.step();
      steps += 1;
    }
    expect(sim.bodies).toHaveLength(0);
    expect(steps).toBeLessThan(100);
    expect(Math.abs(sumAll(sim.amounts) - (initial + 2))).toBeLessThan(0.01);
    const row = sim.caster.y;
    let impactFire = 0;
    for (let x = 33; x < sim.width; x += 1) {
      impactFire = Math.max(impactFire, sim.amounts.Fire[row * sim.width + x] ?? 0);
    }
    expect(impactFire).toBeGreaterThan((sim.ambientTarget.Fire ?? 0) + 0.05);
  });

  it('deposits the remaining mass when a body expires', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 24,
      height: 12,
      physics: FROZEN_PHYSICS,
    });
    const initial = sumAll(sim.amounts);
    sim.spawnEffect(
      makeEffect({ velocity: { x: 0, y: 0 }, speed: 0, lifetimeMs: 250, mass: 1.5 }),
    );
    sim.step();
    sim.step();
    expect(sim.bodies).toHaveLength(1);
    expect(sim.bodies[0]?.ageMs).toBeCloseTo(200, 6);
    sim.step();
    expect(sim.bodies).toHaveLength(0);
    expect(Math.abs(sumAll(sim.amounts) - (initial + 1.5))).toBeLessThan(0.005);
    const { x, y } = sim.caster;
    const cellFire = sim.amounts.Fire[y * sim.width + x] ?? 0;
    expect(cellFire).toBeGreaterThan((sim.ambientTarget.Fire ?? 0) + 0.05);
  });

  it('warms cells under a hot body via heat contact', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 24,
      height: 12,
      physics: { ...FROZEN_PHYSICS, bodyHeatContactPerSecond: 2 },
    });
    sim.spawnEffect(
      makeEffect({ velocity: { x: 0, y: 0 }, speed: 0, lifetimeMs: 500, mass: 1.5 }),
    );
    sim.step();
    sim.step();
    const { x, y } = sim.caster;
    const cellTemp = sim.temperature[y * sim.width + x] ?? 0;
    expect(cellTemp).toBeGreaterThan(sim.ambient.temperatureK + 100);
    const farTemp = sim.temperature[0] ?? 0;
    expect(farTemp).toBeCloseTo(sim.ambient.temperatureK, 3);
  });

  it('rejects effects with no elemental composition', () => {
    const sim = createSimulation(content, 'temperate', { width: 24, height: 12 });
    expect(() =>
      sim.spawnEffect(makeEffect({ mass: 0, composition: { Air: 0, Water: 0, Fire: 0, Earth: 0 } })),
    ).toThrow(/no elemental composition/);
  });
});

describe('SimWorld and runtime integration', () => {
  it('samples biome ambient at equilibrium and reflects local changes', () => {
    const sim = createSimulation(content, 'temperate', { width: 40, height: 20 });
    const world = new SimWorld(sim);
    const sample = world.sampleAmbient(4);
    expect(sample.density).toBeCloseTo(10, 5);
    for (const id of ELEMENT_IDS) {
      expect(sample.mix[id]).toBeCloseTo(sim.ambient.mix[id], 6);
    }
    const { x: cx, y: cy } = sim.caster;
    for (let y = cy - 2; y <= cy + 2; y += 1) {
      for (let x = cx - 2; x <= cx + 2; x += 1) {
        sim.amounts.Fire[y * sim.width + x] = 40;
      }
    }
    const enriched = world.sampleAmbient(4);
    expect(enriched.density).toBeGreaterThan(10);
    expect(enriched.mix.Fire).toBeGreaterThan(sim.ambient.mix.Fire);
    const elsewhere = new SimWorld(sim, { castPoint: { x: 35, y: 3 } }).sampleAmbient(2);
    expect(elsewhere.mix.Fire).toBeCloseTo(sim.ambient.mix.Fire, 6);
  });

  it('casts the reference fireball into the simulation grid', () => {
    const compiled = compileSpell(FIREBALL_SOURCE, { content });
    if (!compiled.ok || !compiled.spell) {
      throw new Error(`fireball failed to compile: ${compiled.diagnostics.map((d) => d.code).join(', ')}`);
    }
    const ir = compiled.spell;
    const sim = createSimulation(content, 'hell', { width: 40, height: 20 });
    const result = runCast(ir, { content, biomeId: 'hell', mp: 0, mt: 100, world: new SimWorld(sim) });
    expect(result.ok).toBe(true);
    expect(result.ticks).toBe(13);
    expect(result.mpSpent).toBe(0);
    expect(result.effects).toHaveLength(1);
    expect(sim.bodies).toHaveLength(1);
    const body = sim.bodies[0];
    if (!body) throw new Error('expected a spawned body');
    expect(body.form).toBe('projectile');
    expect(body.position).toEqual({ x: 8, y: 10 });
    expect(body.velocity).toEqual({ x: 12, y: 0 });
    expect(body.mass).toBe(10.4);
    expect(body.temperatureK).toBe(900);
    expect(body.composition.Fire).toBe(10.4);
    expect(body.lifetimeMs).toBe(3000);
    expect(body.ageMs).toBe(0);
    expect(body.radius).toBeCloseTo(Math.sqrt((10.4 / 3) * 12 / Math.PI), 6);
    expect(sim.bodies).toHaveLength(1);
  });

  it('re-baselines Fireball resonance in the chaotic biome (free mana samples at half weight)', () => {
    const compiled = compileSpell(FIREBALL_SOURCE, { content });
    if (!compiled.ok || !compiled.spell) throw new Error('fireball failed to compile');
    const sim = createSimulation(content, 'chaos', { width: 40, height: 20 });
    const world = new SimWorld(sim);
    const sample = world.sampleAmbient(4);
    expect(sample.density).toBeCloseTo(5, 5);
    for (const id of ELEMENT_IDS) {
      expect(sample.mix[id]).toBeCloseTo(0.25, 6);
    }

    const failed = runCast(compiled.spell, { content, biomeId: 'chaos', mp: 0, mt: 100, world });
    expect(failed.ok).toBe(false);
    expect(failed.error?.code).toBe('INSUFFICIENT_RESONANCE');
    expect(failed.ticks).toBe(0);
    expect(sim.bodies).toHaveLength(0);

    const cast = runCast(compiled.spell, { content, biomeId: 'chaos', mp: 50, mt: 100, world });
    expect(cast.ok).toBe(true);
    expect(cast.ticks).toBe(13);
    expect(cast.mpSpent).toBeCloseTo(17.55, 6);
    expect(cast.mtSpent).toBe(13);
    expect(sim.bodies).toHaveLength(1);
    expect(sim.bodies[0]?.mass).toBeCloseTo(10.4, 6);
        expect(sim.bodies[0]?.velocity).toEqual({ x: 12, y: 0 });
  });

  it('depends on local ambient Fire: depleting it blocks resonance at mp 0', () => {
    const compiled = compileSpell(FIREBALL_SOURCE, { content });
    if (!compiled.ok || !compiled.spell) throw new Error('fireball failed to compile');
    const ir = compiled.spell;
    const sim = createSimulation(content, 'hell', { width: 40, height: 20 });
    const { x: cx, y: cy } = sim.caster;
    for (let y = 0; y < sim.height; y += 1) {
      for (let x = 0; x < sim.width; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= 16) sim.amounts.Fire[y * sim.width + x] = 0;
      }
    }
    const world = new SimWorld(sim);
    const sample = world.sampleAmbient(4);
    expect(sample.mix.Fire).toBeLessThan(1e-6);
    expect(sample.density).toBeCloseTo(2, 5);
    const result = runCast(ir, { content, biomeId: 'hell', mp: 0, mt: 100, world });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('INSUFFICIENT_RESONANCE');
    expect(result.ticks).toBe(0);
    expect(result.mpSpent).toBe(0);
    expect(result.effects).toHaveLength(0);
    expect(sim.bodies).toHaveLength(0);
  });
});

describe('Simulation performance', () => {
  it('steps a full-size simulation quickly', () => {
    const sim = createSimulation(content, 'temperate');
    expect(sim.width).toBe(DEFAULT_SIM_WIDTH);
    expect(sim.height).toBe(DEFAULT_SIM_HEIGHT);
    sim.spawnEffect(makeEffect({ velocity: { x: 12, y: 0 }, speed: 12 }));
    const start = Date.now();
    for (let i = 0; i < 60; i += 1) sim.step();
    expect(Date.now() - start).toBeLessThan(2000);
    expect(sim.tick).toBe(60);
  });
});
