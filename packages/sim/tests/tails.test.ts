import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, parseContent } from '@arcane/schema';
import type { Content, ElementId, ProjectileEffect } from '@arcane/schema';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { createSimulation } from '../src';
import type { PhysicsParams, Simulation, TailParcel } from '../src';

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

function sumElement(sim: Simulation, id: ElementId): number {
  let total = 0;
  for (const value of sim.amounts[id]) total += value;
  return total;
}

function sumFree(sim: Simulation, id: ElementId): number {
  let total = 0;
  for (const value of sim.freeAmounts[id]) total += value;
  return total;
}

function totalIncludingParcels(sim: Simulation, id: ElementId): number {
  let total = sumElement(sim, id);
  for (const body of sim.bodies) total += body.composition[id];
  for (const parcel of sim.tailParcels) {
    if (parcel.element === id) total += parcel.mass;
  }
  return total;
}

function pushParcel(sim: Simulation, overrides: Partial<TailParcel>): TailParcel {
  const parcel: TailParcel = {
    id: 1,
    element: 'Fire',
    mass: 0.5,
    position: { x: 12, y: 6 },
    velocity: { x: 0, y: 0 },
    temperatureK: 300,
    ageMs: 0,
    ttlMs: 1000,
    ...overrides,
  };
  (sim.tailParcels as TailParcel[]).push(parcel);
  return parcel;
}

describe('Tail parcels', () => {
  it('emits pure-element parcels at the trailing edge with shares, TTLs, and conserved mass', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 100,
      physics: { ...FROZEN_PHYSICS, trailShedPerSecond: 0.5 },
    });
    const before = {} as Record<ElementId, number>;
    for (const id of ELEMENT_IDS) before[id] = sumElement(sim, id);

    const body = sim.spawnEffect(
      makeEffect({
        mass: 4,
        composition: { Air: 1, Water: 1, Fire: 1, Earth: 1 },
        velocity: { x: 10, y: 0 },
        speed: 10,
        lifetimeMs: 5000,
      }),
    );
    const startingRadius = body.radius;
    sim.step();

    expect(body.mass).toBeCloseTo(3.8, 6);
    expect(body.radius).toBeLessThan(startingRadius);
    for (const id of ELEMENT_IDS) {
      expect(body.composition[id]).toBeCloseTo(0.95, 6);
    }

    expect(sim.tailParcels).toHaveLength(4);
    expect(sim.tailParcels.map((parcel) => parcel.element)).toEqual([...ELEMENT_IDS]);
    expect(sim.tailParcels.map((parcel) => parcel.id)).toEqual([1, 2, 3, 4]);

    const bodyX = body.position.x;
    const releaseX = bodyX - startingRadius;
    const releaseY = 10;
    const expected = {
      Air: { vx: -1.2, vy: -0.22, dx: -0.12, dy: -0.022 },
      Water: { vx: 2.4, vy: 1.28, dx: 0.24, dy: 0.128 },
      Fire: { vx: -2.8, vy: -0.62, dx: -0.28, dy: -0.062 },
      Earth: { vx: 0.8, vy: 1.38, dx: 0.08, dy: 0.138 },
    } as const;

    for (const parcel of sim.tailParcels) {
      const spec = content.elements[parcel.element].tail;
      const target = expected[parcel.element];
      expect(parcel.mass).toBeCloseTo(0.05 * (1 - 0.8 * 0.1), 6);
      expect(parcel.temperatureK).toBe(900);
      expect(parcel.ageMs).toBeCloseTo(100, 6);
      expect(parcel.ttlMs).toBe(spec.ttlMs);
      expect(parcel.velocity.x).toBeCloseTo(target.vx, 5);
      expect(parcel.velocity.y).toBeCloseTo(target.vy, 5);
      expect(parcel.position.x).toBeCloseTo(releaseX + target.dx, 5);
      expect(parcel.position.y).toBeCloseTo(releaseY + target.dy, 5);

      const cell =
        Math.floor(parcel.position.y) * sim.width + Math.floor(parcel.position.x);
      expect(sim.freeAmounts[parcel.element][cell] ?? 0).toBeCloseTo(0.004, 6);
      expect(sim.boundAmounts[parcel.element][cell] ?? 0).toBeCloseTo(
        sim.ambientTarget[parcel.element] ?? 0,
        5,
      );
    }

    for (const id of ELEMENT_IDS) {
      expect(sumElement(sim, id) - before[id]).toBeCloseTo(0.004, 5);
      expect(totalIncludingParcels(sim, id)).toBeCloseTo(before[id] + 1, 3);
    }
  });

  it('streams Fire back and up while Water follows and falls until element TTL expiry', () => {
    function run(id: ElementId) {
      const sim = createSimulation(content, 'temperate', {
        width: 40,
        height: 20,
        mt: 100,
        physics: { ...FROZEN_PHYSICS, trailShedPerSecond: 0.5 },
      });
      const body = sim.spawnEffect(
        makeEffect({
          mass: 2,
          composition: { Air: 0, Water: 0, Fire: 0, Earth: 0, [id]: 2 } as Record<ElementId, number>,
          velocity: { x: 12, y: 0 },
          speed: 12,
          lifetimeMs: 150,
        }),
      );
      const radius = body.radius;
      sim.step();
      expect(sim.tailParcels).toHaveLength(1);
      const parcel = sim.tailParcels[0]!;
      const releaseX = body.position.x - radius;
      const releaseY = body.position.y;
      const bodyMass = body.mass;
      expect(parcel.element).toBe(id);
      const first = { x: parcel.position.x, y: parcel.position.y };
      let last = first;
      let steps = 1;
      while (sim.tailParcels.length > 0 && steps < 40) {
        sim.step();
        steps += 1;
        const live = sim.tailParcels[0];
        if (live && live === parcel) last = { x: live.position.x, y: live.position.y };
      }
      return {
        releaseX,
        releaseY,
        first,
        last,
        steps,
        ttlMs: content.elements[id].tail.ttlMs,
        bodyMass,
      };
    }

    const fire = run('Fire');
    expect(fire.steps).toBe(fire.ttlMs / 100);
    expect(fire.first.x).toBeLessThan(fire.releaseX);
    expect(fire.first.y).toBeLessThan(fire.releaseY);
    expect(fire.last.x).toBeLessThan(fire.releaseX);
    expect(fire.last.y).toBeLessThan(fire.releaseY);

    const water = run('Water');
    expect(water.steps).toBe(water.ttlMs / 100);
    expect(water.first.x).toBeGreaterThan(water.releaseX);
    expect(water.first.y).toBeGreaterThan(water.releaseY);
    expect(water.last.x).toBeGreaterThan(water.releaseX);
    expect(water.last.y).toBeGreaterThan(water.releaseY);

    expect(fire.bodyMass).toBeCloseTo(1.9, 6);
    expect(water.bodyMass).toBeCloseTo(1.9, 6);
  });

  it('applies element vertical acceleration, drag, and the maximum speed clamp', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 24,
      height: 12,
      physics: FROZEN_PHYSICS,
    });
    const fire = pushParcel(sim, {
      id: 5,
      element: 'Fire',
      mass: 0.5,
      position: { x: 12, y: 6 },
      velocity: { x: 10, y: 0 },
      temperatureK: 300,
    });
    const water = pushParcel(sim, {
      id: 6,
      element: 'Water',
      mass: 0.25,
      position: { x: 15, y: 6 },
      velocity: { x: 0, y: 0 },
      temperatureK: 300,
      ttlMs: 1500,
    });
    const before = sumElement(sim, 'Fire');
    const beforeWater = sumElement(sim, 'Water');

    sim.step();
    expect(fire.ageMs).toBeCloseTo(100, 6);
    expect(fire.position.x).toBeCloseTo(12.8, 6);
    expect(fire.position.y).toBeCloseTo(6 - 0.062, 6);
    expect(Math.hypot(fire.velocity.x, fire.velocity.y)).toBeCloseTo(4, 5);
    expect(fire.velocity.x).toBeGreaterThan(0);
    expect(fire.velocity.y).toBeLessThan(0);
    expect(fire.mass).toBeCloseTo(0.46, 6);
    const fireCell = 5 * sim.width + 12;
    expect(sim.freeAmounts.Fire[fireCell] ?? 0).toBeCloseTo(0.04, 6);
    expect(sumElement(sim, 'Fire') - before).toBeCloseTo(0.04, 5);

    expect(water.ageMs).toBeCloseTo(100, 6);
    expect(water.position.x).toBeCloseTo(15, 6);
    expect(water.position.y).toBeCloseTo(6 + 0.128, 6);
    expect(water.velocity.x).toBe(0);
    expect(water.velocity.y).toBeCloseTo(1.28, 6);
    expect(water.mass).toBeCloseTo(0.23, 6);
    const waterCell = 6 * sim.width + 15;
    expect(sim.freeAmounts.Water[waterCell] ?? 0).toBeCloseTo(0.02, 6);
    expect(sumElement(sim, 'Water') - beforeWater).toBeCloseTo(0.02, 5);

    const clampedSpeed = Math.hypot(fire.velocity.x, fire.velocity.y);
    const clampedVx = fire.velocity.x;
    sim.step();
    const nextSpeed = Math.hypot(fire.velocity.x, fire.velocity.y);
    expect(nextSpeed).toBeLessThanOrEqual(4 + 1e-9);
    expect(nextSpeed).toBeLessThan(clampedSpeed);
    expect(fire.velocity.x).toBeLessThan(clampedVx);
    expect(fire.velocity.y).toBeLessThan(0);
  });

  it('clamps parcels at grid edges without wrapping and deposits at the edge cell', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 24,
      height: 12,
      physics: FROZEN_PHYSICS,
    });
    const left = pushParcel(sim, {
      id: 11,
      element: 'Fire',
      mass: 0.1,
      position: { x: 0.05, y: 6 },
      velocity: { x: -5, y: 0 },
    });
    const right = pushParcel(sim, {
      id: 12,
      element: 'Air',
      mass: 0.1,
      position: { x: 23.95, y: 6 },
      velocity: { x: 5, y: 0 },
    });
    const top = pushParcel(sim, {
      id: 13,
      element: 'Air',
      mass: 0.1,
      position: { x: 12, y: 0.05 },
      velocity: { x: 0, y: -5 },
    });
    const bottom = pushParcel(sim, {
      id: 14,
      element: 'Fire',
      mass: 0.1,
      position: { x: 12, y: 11.95 },
      velocity: { x: 0, y: 5 },
    });
    sim.step();
    expect(left.position.x).toBe(0);
    expect(left.position.y).toBeGreaterThan(0);
    expect(right.position.x).toBe(23);
    expect(top.position.y).toBe(0);
    expect(bottom.position.y).toBe(11);
    for (const parcel of [left, right, top, bottom]) {
      expect(parcel.position.x).toBeGreaterThanOrEqual(0);
      expect(parcel.position.x).toBeLessThanOrEqual(23);
      expect(parcel.position.y).toBeGreaterThanOrEqual(0);
      expect(parcel.position.y).toBeLessThanOrEqual(11);
    }
    expect(sim.freeAmounts.Fire[5 * sim.width + 0] ?? 0).toBeCloseTo(0.008, 6);
    expect(sim.freeAmounts.Air[5 * sim.width + 23] ?? 0).toBeCloseTo(0.008, 6);
    expect(sim.freeAmounts.Air[0 * sim.width + 12] ?? 0).toBeCloseTo(0.008, 6);
    expect(sim.freeAmounts.Fire[11 * sim.width + 12] ?? 0).toBeCloseTo(0.008, 6);

    sim.step();
    expect(left.position.x).toBe(0);
    expect(right.position.x).toBe(23);
  });

  it('deposits into free pools with heat contact and deposits everything on expiry', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 24,
      height: 12,
      physics: { ...FROZEN_PHYSICS, bodyHeatContactPerSecond: 2 },
    });
    const ambientTemp = sim.ambient.temperatureK;
    const before = sumElement(sim, 'Fire');
    const parcel = pushParcel(sim, {
      id: 3,
      element: 'Fire',
      mass: 0.5,
      position: { x: 12, y: 6 },
      velocity: { x: 0, y: 0 },
      temperatureK: 900,
      ttlMs: 1000,
    });

    sim.step();
    expect(parcel.position.x).toBeCloseTo(12, 6);
    expect(parcel.position.y).toBeCloseTo(6 - 0.062, 6);
    const cell = 5 * sim.width + 12;
    expect(sim.freeAmounts.Fire[cell] ?? 0).toBeCloseTo(0.04, 6);
    expect((sim.amounts.Fire[cell] ?? 0) - (sim.freeAmounts.Fire[cell] ?? 0)).toBeCloseTo(
      sim.ambientTarget.Fire ?? 0,
      5,
    );
    const factor = 1 - Math.exp(-2 * 0.1);
    expect(sim.temperature[cell] ?? 0).toBeCloseTo(ambientTemp + (900 - ambientTemp) * factor, 3);
    expect(parcel.mass).toBeCloseTo(0.46, 6);
    expect(parcel.ageMs).toBeCloseTo(100, 6);

    let steps = 1;
    while (sim.tailParcels.length > 0 && steps < 40) {
      sim.step();
      steps += 1;
      if (sim.tailParcels.length > 0) expect(sim.tailParcels[0]?.ageMs).toBeLessThan(1000);
    }
    expect(steps).toBe(10);
    expect(sim.tailParcels).toHaveLength(0);
    expect(sumElement(sim, 'Fire') - before).toBeCloseTo(0.5, 4);
    expect(sumFree(sim, 'Fire')).toBeCloseTo(0.5, 4);
  });
});
