import { describe, expect, it } from 'vitest';
import { parseContent } from '@arcane/schema';
import type { Content, ProjectileEffect } from '@arcane/schema';
import { compileSpell, runCast } from '@arcane/core';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { SimWorld, createSimulation } from '../src';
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

const G = content.world.gravityCellsPerS2;
const DRAG = content.world.body.dragPerSecond;
const CONTROL_ACCEL = content.world.domain.controlAccelCellsPerS2;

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

describe('Gravity and body integration', () => {
  it('applies full gravity to every body, inside and outside the domain', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 100,
      physics: FROZEN_PHYSICS,
    });
    expect(sim.domainRadius).toBe(200);
    const air = sim.spawnEffect(
      makeEffect({
        velocity: { x: 0, y: 0 },
        speed: 0,
        mass: 2,
        composition: { Air: 2, Water: 0, Fire: 0, Earth: 0 },
      }),
    );
    const earth = sim.spawnEffect(
      makeEffect({
        velocity: { x: 0, y: 0 },
        speed: 0,
        mass: 2,
        composition: { Air: 0, Water: 0, Fire: 0, Earth: 2 },
      }),
    );
    const startY = air.position.y;
    sim.step();
    expect(air.spawnSpeed).toBe(0);
    expect(air.velocity.y).toBeCloseTo(G * sim.dt, 10);
    expect(earth.velocity.y).toBeCloseTo(G * sim.dt, 10);
    expect(air.position.y).toBeCloseTo(startY + G * sim.dt * sim.dt, 10);
    expect(earth.position.y).toBeCloseTo(air.position.y, 12);
    expect(earth.position.x).toBeCloseTo(air.position.x, 12);
    expect(air.position.y).toBeGreaterThan(startY);
    expect(earth.mass).toBe(air.mass);
  });

  it('integrates gravity and linear body drag with semi-implicit Euler', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      physics: FROZEN_PHYSICS,
    });
    expect(sim.mt).toBe(0);
    expect(sim.domainRadius).toBe(0);
    const body = sim.spawnEffect(makeEffect({ velocity: { x: 10, y: 0 }, speed: 10, mass: 2 }));
    const dt = sim.dt;
    let vx = 10;
    let vy = 0;
    let x = sim.caster.x;
    let y = sim.caster.y;
    for (let i = 0; i < 5; i += 1) {
      sim.step();
      vx += -DRAG * vx * dt;
      vy += (G - DRAG * vy) * dt;
      x += vx * dt;
      y += vy * dt;
      expect(body.velocity.x).toBeCloseTo(vx, 10);
      expect(body.velocity.y).toBeCloseTo(vy, 10);
      expect(body.position.x).toBeCloseTo(x, 10);
      expect(body.position.y).toBeCloseTo(y, 10);
    }
  });
});

describe('Domain control', () => {
  it('derives the domain radius live from MT', () => {
    const sim = createSimulation(content, 'temperate', { width: 40, height: 20, mt: 2 });
    expect(sim.mt).toBe(2);
    expect(sim.domainRadius).toBe(4);
    sim.setMt(20);
    expect(sim.mt).toBe(20);
    expect(sim.domainRadius).toBe(40);
    sim.setMt(0);
    expect(sim.domainRadius).toBe(0);
    expect(() => sim.setMt(-1)).toThrow(RangeError);
    expect(() => sim.setMt(Number.NaN)).toThrow(RangeError);
    expect(() => createSimulation(content, 'temperate', { mt: -2 })).toThrow(RangeError);
  });

  it('sustains a propelled body release velocity inside the domain', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 20,
      physics: FROZEN_PHYSICS,
    });
    const body = sim.spawnEffect(makeEffect({ velocity: { x: 12, y: 0 }, speed: 12, mass: 2 }));
    const startX = body.position.x;
    const startY = body.position.y;
    for (let i = 0; i < 5; i += 1) sim.step();
    expect(body.velocity.x).toBeCloseTo(12, 10);
    expect(body.velocity.y).toBeCloseTo(0, 10);
    expect(body.position.x).toBeCloseTo(startX + 12 * 0.5, 10);
    expect(body.position.y).toBeCloseTo(startY, 10);
  });

  it('loses control outside the domain, re-acquires on re-entry, and never controls at MT 0', () => {
    const dt = 0.1;

    const outside = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 2,
      physics: FROZEN_PHYSICS,
    });
    const outsideBody = outside.spawnEffect(
      makeEffect({ origin: { x: 6, y: 0 }, velocity: { x: 12, y: 0 }, speed: 12, mass: 2 }),
    );
    expect(outside.domainRadius).toBe(4);
    outside.step();
    expect(outsideBody.velocity.x).toBeCloseTo(12 + -DRAG * 12 * dt, 10);
    expect(outsideBody.velocity.y).toBeCloseTo(G * dt, 10);
    expect(outsideBody.position.y).toBeGreaterThan(outside.caster.y);

    const crossing = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 2,
      physics: FROZEN_PHYSICS,
    });
    const body = crossing.spawnEffect(makeEffect({ velocity: { x: 12, y: 0 }, speed: 12, mass: 2 }));
    for (let i = 0; i < 4; i += 1) crossing.step();
    expect(body.position.x).toBeCloseTo(crossing.caster.x + 4 * 12 * dt, 10);
    expect(body.velocity.y).toBeCloseTo(0, 10);
    crossing.step();
    expect(body.velocity.y).toBeCloseTo(G * dt, 10);
    expect(body.velocity.x).toBeCloseTo(12 + -DRAG * 12 * dt, 10);
    body.position.x = crossing.caster.x + 2;
    body.position.y = crossing.caster.y;
    const vx = body.velocity.x;
    const vy = body.velocity.y;
    crossing.step();
    expect(body.velocity.x).toBeCloseTo(vx, 10);
    expect(body.velocity.y).toBeCloseTo(vy, 10);

    const none = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      physics: FROZEN_PHYSICS,
    });
    const freeBody = none.spawnEffect(makeEffect({ velocity: { x: 12, y: 0 }, speed: 12, mass: 2 }));
    none.step();
    expect(freeBody.velocity.y).toBeCloseTo(G * dt, 10);
  });

  it('clamps control acceleration, yielding a natural controlled fall for fast bodies', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 60,
      height: 30,
      mt: 100,
      physics: FROZEN_PHYSICS,
    });
    const body = sim.spawnEffect(makeEffect({ velocity: { x: 150, y: 0 }, speed: 150, mass: 2 }));
    const dt = sim.dt;
    const dragAx = -DRAG * 150;
    const sustainAx = -dragAx;
    const sustainAy = -G;
    const magnitude = Math.hypot(sustainAx, sustainAy);
    expect(magnitude).toBeGreaterThan(CONTROL_ACCEL);
    const controlAx = (sustainAx / magnitude) * CONTROL_ACCEL;
    const controlAy = (sustainAy / magnitude) * CONTROL_ACCEL;
    const ax = dragAx + controlAx;
    const ay = G + controlAy;
    sim.step();
    expect(body.velocity.x).toBeCloseTo(150 + ax * dt, 8);
    expect(body.velocity.y).toBeCloseTo(ay * dt, 8);
    expect(body.velocity.y).toBeGreaterThan(0);
    expect(body.position.y).toBeGreaterThan(sim.caster.y);
  });
});

describe('Fireball trajectory reference', () => {
  it('re-baselines the Fireball cast and trajectory with gravity and domain control', () => {
    const compiled = compileSpell(FIREBALL_SOURCE, { content });
    if (!compiled.ok || !compiled.spell) throw new Error('fireball failed to compile');

    const controlled = createSimulation(content, 'temperate', { mt: 20 });
    const controlledCast = runCast(compiled.spell, {
      content,
      biomeId: 'temperate',
      mp: 50,
      mt: 100,
      world: new SimWorld(controlled),
    });
    expect(controlledCast.ok).toBe(true);
    expect(controlledCast.mpSpent).toBeCloseTo(15.6, 6);
    expect(controlledCast.mtSpent).toBe(13);
    expect(controlledCast.ticks).toBe(13);
    expect(controlled.bodies).toHaveLength(1);
    const controlledBody = controlled.bodies[0];
    if (!controlledBody) throw new Error('missing fireball body');
    let controlledTicks = 0;
    while (controlled.bodies.length > 0 && controlledTicks < 100) {
      controlled.step();
      controlledTicks += 1;
    }
    expect(controlledTicks).toBe(30);
    expect(controlledBody.position.x).toBeCloseTo(68, 3);
    expect(controlledBody.position.y).toBeCloseTo(45, 3);
    expect(controlledBody.velocity.x).toBeCloseTo(12, 6);
    expect(controlledBody.velocity.y).toBeCloseTo(0, 6);
    const controlledCell = Math.round(controlledBody.position.y) * controlled.width + Math.round(controlledBody.position.x);
    expect(controlled.amounts.Fire[controlledCell] ?? 0).toBeGreaterThan(controlled.ambientTarget.Fire + 0.01);

    const ballistic = createSimulation(content, 'temperate', { mt: 0 });
    const ballisticCast = runCast(compiled.spell, {
      content,
      biomeId: 'temperate',
      mp: 50,
      mt: 100,
      world: new SimWorld(ballistic),
    });
    expect(ballisticCast.ok).toBe(true);
    const ballisticBody = ballistic.bodies[0];
    if (!ballisticBody) throw new Error('missing fireball body');
    let ballisticTicks = 0;
    while (ballistic.bodies.length > 0 && ballisticTicks < 100) {
      ballistic.step();
      ballisticTicks += 1;
    }
    expect(ballisticTicks).toBe(30);
    expect(ballisticBody.position.x).toBeCloseTo(65.3403, 3);
    expect(ballisticBody.position.y).toBeCloseTo(85.9454, 3);
    expect(ballisticBody.velocity.x).toBeCloseTo(10.3246, 3);
    expect(ballisticBody.velocity.y).toBeCloseTo(27.3647, 3);
    const ballisticCell = Math.round(ballisticBody.position.y) * ballistic.width + Math.round(ballisticBody.position.x);
    expect(ballistic.amounts.Fire[ballisticCell] ?? 0).toBeGreaterThan(ballistic.ambientTarget.Fire + 0.01);
  });
});
