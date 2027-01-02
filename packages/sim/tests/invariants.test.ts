import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ELEMENT_IDS, normalizedMix, parseContent } from '@arcane/schema';
import type { Content, ElementId, ProjectileEffect, WorldPort } from '@arcane/schema';
import { compileSpell, runCast } from '@arcane/core';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { PHASE_SLOTS, SimWorld, createSimulation } from '../src';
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

interface ContentPatch {
  magicule?: Partial<Content['world']['magicule']>;
  gravityCellsPerS2?: number;
  ambientRelaxPerSecond?: number;
  temperatureRelaxPerSecond?: number;
}

function contentWith(patch: ContentPatch = {}): Content {
  const rawWorld = JSON.parse(JSON.stringify(world)) as {
    magicule: Record<string, number>;
    gravityCellsPerS2: number;
    ambient: { relaxPerSecond: number; temperatureRelaxPerSecond: number };
    [key: string]: unknown;
  };
  if (patch.magicule) rawWorld.magicule = { ...rawWorld.magicule, ...patch.magicule };
  if (patch.gravityCellsPerS2 !== undefined) rawWorld.gravityCellsPerS2 = patch.gravityCellsPerS2;
  if (patch.ambientRelaxPerSecond !== undefined) {
    rawWorld.ambient.relaxPerSecond = patch.ambientRelaxPerSecond;
  }
  if (patch.temperatureRelaxPerSecond !== undefined) {
    rawWorld.ambient.temperatureRelaxPerSecond = patch.temperatureRelaxPerSecond;
  }
  return parseContent({
    elements: JSON.parse(JSON.stringify(elements)),
    biomes: JSON.parse(JSON.stringify(biomes)),
    runes: JSON.parse(JSON.stringify(runes)),
    world: rawWorld,
  });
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

function sumGrid(sim: Simulation, id: ElementId): number {
  let total = 0;
  for (const value of sim.amounts[id]) total += value;
  return total;
}

function totalElement(sim: Simulation, id: ElementId): number {
  let total = sumGrid(sim, id);
  for (const body of sim.bodies) total += body.composition[id];
  for (const parcel of sim.tailParcels) {
    if (parcel.element === id) total += parcel.mass;
  }
  return total;
}

function zeroGrid(sim: Simulation): void {
  for (const id of ELEMENT_IDS) {
    sim.amounts[id].fill(0);
    sim.freeAmounts[id].fill(0);
  }
}

function addFree(sim: Simulation, idx: number, id: ElementId, amount: number): void {
  sim.amounts[id][idx] = (sim.amounts[id][idx] ?? 0) + amount;
  sim.freeAmounts[id][idx] = (sim.freeAmounts[id][idx] ?? 0) + amount;
}

function addBound(sim: Simulation, idx: number, values: Record<ElementId, number>): void {
  for (const id of ELEMENT_IDS) {
    sim.amounts[id][idx] = (sim.amounts[id][idx] ?? 0) + values[id];
  }
}

function setFreeOnly(sim: Simulation, idx: number, values: Record<ElementId, number>): void {
  for (const id of ELEMENT_IDS) {
    sim.amounts[id][idx] = values[id];
    sim.freeAmounts[id][idx] = values[id];
  }
}

function expectBoundFloor(sim: Simulation): void {
  const minUnit = sim.world.magicule.minUnitPerElement;
  const bound = sim.boundAmounts;
  for (let i = 0; i < sim.width * sim.height; i += 1) {
    const values = ELEMENT_IDS.map((id) => bound[id][i] ?? 0);
    if (values.some((value) => value > 1e-9)) {
      for (const value of values) expect(value).toBeGreaterThanOrEqual(minUnit - 1e-5);
    }
  }
}

const BIOME_IDS = Object.keys(content.biomes);

describe('World Core v1 invariants (I1–I12)', () => {
  it('I1 — conserves every element across biomes, MT values, transport, shedding, tails, and deposits', () => {
    const transport = contentWith({ ambientRelaxPerSecond: 0, temperatureRelaxPerSecond: 0 });
    const composition: Record<ElementId, number> = { Air: 1, Water: 0.5, Fire: 2, Earth: 0.5 };
    for (const biomeId of BIOME_IDS) {
      for (const mt of [0, 2, 20]) {
        const sim = createSimulation(transport, biomeId, {
          width: 24,
          height: 12,
          mt,
          physics: {
            ambientRelaxPerSecond: 0,
            temperatureRelaxPerSecond: 0,
            trailShedPerSecond: 0.4,
            bodyHeatContactPerSecond: 2,
          },
        });
        const initial = {} as Record<ElementId, number>;
        for (const id of ELEMENT_IDS) initial[id] = sumGrid(sim, id);
        sim.spawnEffect(
          makeEffect({
            mass: 4,
            composition,
            velocity: { x: 8, y: 0 },
            speed: 8,
            lifetimeMs: 1200,
          }),
        );
        let steps = 0;
        while ((sim.bodies.length > 0 || sim.tailParcels.length > 0) && steps < 120) {
          sim.step();
          steps += 1;
          for (const id of ELEMENT_IDS) {
            expect(Math.abs(totalElement(sim, id) - initial[id] - composition[id])).toBeLessThan(
              5e-3,
            );
          }
        }
        expect(steps).toBeLessThan(120);
        expect(sim.bodies).toHaveLength(0);
        expect(sim.tailParcels).toHaveLength(0);
      }
    }
  });

  it('I2 — gravity accelerates every uncontrolled body and free Earth sinks / free Air rises', () => {
    const sim = createSimulation(content, 'temperate', {
      width: 40,
      height: 20,
      mt: 100,
      physics: FROZEN_PHYSICS,
    });
    const compositions: Record<ElementId, number>[] = [
      { Air: 2, Water: 0, Fire: 0, Earth: 0 },
      { Air: 0, Water: 2, Fire: 0, Earth: 0 },
      { Air: 0, Water: 0, Fire: 2, Earth: 0 },
      { Air: 0, Water: 0, Fire: 0, Earth: 2 },
      { Air: 0.5, Water: 0.5, Fire: 0.5, Earth: 0.5 },
    ];
    const bodies = compositions.map((composition) =>
      sim.spawnEffect(
        makeEffect({
          mass: 2,
          composition,
          velocity: { x: 0, y: 0 },
          speed: 0,
          lifetimeMs: 3000,
        }),
      ),
    );
    const startY = bodies.map((body) => body.position.y);
    sim.step();
    bodies.forEach((body, index) => {
      expect(body.velocity.y).toBeCloseTo(content.world.gravityCellsPerS2 * sim.dt, 9);
      expect(body.position.y).toBeGreaterThan(startY[index] ?? 0);
      expect(body.position.y).toBeCloseTo(
        (startY[index] ?? 0) + body.velocity.y * sim.dt,
        9,
      );
    });

    const strat = createSimulation(
      contentWith({ magicule: { attractionDriftPerSecond: 0, bindRatePerSecond: 0 } }),
      'temperate',
      { width: 16, height: 8, mt: 0, physics: FROZEN_PHYSICS },
    );
    const earthCell = 4 * strat.width + 4;
    const airCell = 4 * strat.width + 11;
    addFree(strat, earthCell, 'Earth', 0.8);
    addFree(strat, airCell, 'Air', 0.8);
    const earthBelow = (4 + 1) * strat.width + 4;
    const airAbove = (4 - 1) * strat.width + 11;
    const earthBelowBefore = strat.freeAmounts.Earth[earthBelow] ?? 0;
    const airAboveBefore = strat.freeAmounts.Air[airAbove] ?? 0;
    strat.step();
    expect(strat.freeAmounts.Earth[earthBelow] ?? 0).toBeGreaterThan(earthBelowBefore);
    expect(strat.freeAmounts.Air[airAbove] ?? 0).toBeGreaterThan(airAboveBefore);
    expect(strat.freeAmounts.Earth[earthCell] ?? 0).toBeLessThan(0.8);
    expect(strat.freeAmounts.Air[airCell] ?? 0).toBeLessThan(0.8);
  });

  it('I3 — Earth-rich bound sinks and Air-rich bound rises in every bindable biome; hot free rises faster; Fire/Water tails end upward/downward', () => {
    const noAttraction = contentWith({
      magicule: { attractionDriftPerSecond: 0, bindRatePerSecond: 0 },
    });
    for (const biomeId of BIOME_IDS) {
      const biome = content.biomes[biomeId]!;
      const freeSim = createSimulation(noAttraction, biomeId, {
        width: 16,
        height: 10,
        mt: 0,
        physics: FROZEN_PHYSICS,
      });
      const freeEarth = 4 * freeSim.width + 4;
      const freeAir = 4 * freeSim.width + 11;
      const belowBefore = freeSim.freeAmounts.Earth[5 * freeSim.width + 4] ?? 0;
      const aboveBefore = freeSim.freeAmounts.Air[3 * freeSim.width + 11] ?? 0;
      addFree(freeSim, freeEarth, 'Earth', 0.8);
      addFree(freeSim, freeAir, 'Air', 0.8);
      freeSim.step();
      expect(freeSim.freeAmounts.Earth[5 * freeSim.width + 4] ?? 0).toBeGreaterThan(belowBefore);
      expect(freeSim.freeAmounts.Air[3 * freeSim.width + 11] ?? 0).toBeGreaterThan(aboveBefore);

      if (!biome.chaotic) {
        const heavy = createSimulation(noAttraction, biomeId, {
          width: 16,
          height: 10,
          mt: 0,
          physics: FROZEN_PHYSICS,
        });
        const heavyCell = 4 * heavy.width + 6;
        const heavyBelow = 5 * heavy.width + 6;
        const heavyBelowBefore = heavy.boundAmounts.Earth[heavyBelow] ?? 0;
        const heavyBefore = heavy.boundAmounts.Earth[heavyCell] ?? 0;
        addBound(heavy, heavyCell, { Air: 0.25, Water: 0.25, Fire: 0.25, Earth: 1.5 });
        heavy.step();
        expect(heavy.boundAmounts.Earth[heavyBelow] ?? 0).toBeGreaterThan(heavyBelowBefore);
        expect(heavy.boundAmounts.Earth[heavyCell] ?? 0).toBeLessThan(heavyBefore + 1.5);

        const light = createSimulation(noAttraction, biomeId, {
          width: 16,
          height: 10,
          mt: 0,
          physics: FROZEN_PHYSICS,
        });
        const lightCell = 4 * light.width + 6;
        const lightAbove = 3 * light.width + 6;
        const lightAboveBefore = light.boundAmounts.Air[lightAbove] ?? 0;
        const lightBefore = light.boundAmounts.Air[lightCell] ?? 0;
        addBound(light, lightCell, { Air: 1.5, Water: 0.25, Fire: 0.25, Earth: 0.25 });
        light.step();
        expect(light.boundAmounts.Air[lightAbove] ?? 0).toBeGreaterThan(lightAboveBefore);
        expect(light.boundAmounts.Air[lightCell] ?? 0).toBeLessThan(lightBefore + 1.5);
      }

      const thermal = createSimulation(noAttraction, biomeId, {
        width: 24,
        height: 10,
        mt: 0,
        physics: FROZEN_PHYSICS,
      });
      const coldCell = 4 * thermal.width + 6;
      const hotCell = 4 * thermal.width + 16;
      addFree(thermal, coldCell, 'Fire', 0.5);
      addFree(thermal, hotCell, 'Fire', 0.5);
      thermal.temperature[hotCell] = thermal.ambient.temperatureK + 300;
      thermal.step();
      const coldRise = thermal.freeAmounts.Fire[3 * thermal.width + 6] ?? 0;
      const hotRise = thermal.freeAmounts.Fire[3 * thermal.width + 16] ?? 0;
      expect(hotRise).toBeGreaterThan(coldRise);
      expect(coldRise).toBeGreaterThan(0);

      const tails = createSimulation(content, biomeId, {
        width: 24,
        height: 14,
        mt: 0,
        physics: FROZEN_PHYSICS,
      });
      const releaseY = 6;
      const parcels = [
        { id: 1, element: 'Fire' as const, ttlMs: 1000, position: { x: 6, y: releaseY } },
        { id: 2, element: 'Water' as const, ttlMs: 1500, position: { x: 16, y: releaseY } },
      ].map((parcel) => ({
        ...parcel,
        mass: 0.2,
        velocity: { x: 0, y: 0 },
        temperatureK: 300,
        ageMs: 0,
      }));
      (tails.tailParcels as typeof parcels).push(...parcels);
      let lastFireY = releaseY;
      let lastWaterY = releaseY;
      let steps = 0;
      while (tails.tailParcels.length > 0 && steps < 30) {
        tails.step();
        steps += 1;
        const fire = tails.tailParcels.find((parcel) => parcel.element === 'Fire');
        const water = tails.tailParcels.find((parcel) => parcel.element === 'Water');
        if (fire) lastFireY = fire.position.y;
        if (water) lastWaterY = water.position.y;
      }
      expect(tails.tailParcels).toHaveLength(0);
      expect(lastFireY).toBeLessThan(releaseY);
      expect(lastWaterY).toBeGreaterThan(releaseY);
    }
  });

  it('I4 — domain control sustains inside, ends after crossing, never lifts zero-speed bodies, never applies at MT 0 or to tails', () => {
    for (const biomeId of BIOME_IDS) {
      const sim = createSimulation(content, biomeId, {
        width: 40,
        height: 20,
        mt: 5,
        physics: FROZEN_PHYSICS,
      });
      const radius = sim.domainRadius;
      expect(radius).toBe(10);
      const controlled = sim.spawnEffect(
        makeEffect({
          origin: { x: 2, y: 0 },
          velocity: { x: 12, y: 0 },
          speed: 12,
          lifetimeMs: 3000,
        }),
      );
      sim.step();
      expect(controlled.velocity.x).toBeCloseTo(12, 5);
      expect(controlled.velocity.y).toBeCloseTo(0, 5);
      expect(controlled.position.x - sim.caster.x).toBeGreaterThan(2);
      expect(controlled.position.x - sim.caster.x).toBeLessThan(radius);

      const cross = createSimulation(content, biomeId, {
        width: 40,
        height: 20,
        mt: 5,
        physics: FROZEN_PHYSICS,
      });
      const crosser = cross.spawnEffect(
        makeEffect({
          origin: { x: 8.5, y: 0 },
          velocity: { x: 12, y: 0 },
          speed: 12,
          lifetimeMs: 3000,
        }),
      );
      cross.step();
      cross.step();
      expect(crosser.velocity.x).toBeCloseTo(12, 5);
      expect(crosser.position.x - cross.caster.x).toBeGreaterThan(radius);
      const vxBefore = crosser.velocity.x;
      const vyBefore = crosser.velocity.y;
      cross.step();
      const drag = content.world.body.dragPerSecond;
      const dt = cross.dt;
      expect(crosser.velocity.x).toBeCloseTo(vxBefore - drag * vxBefore * dt, 5);
      expect(crosser.velocity.y).toBeCloseTo(
        vyBefore + (content.world.gravityCellsPerS2 - drag * vyBefore) * dt,
        5,
      );

      const zero = createSimulation(content, biomeId, {
        width: 40,
        height: 20,
        mt: 5,
        physics: FROZEN_PHYSICS,
      });
      const faller = zero.spawnEffect(
        makeEffect({ velocity: { x: 0, y: 0 }, speed: 0, lifetimeMs: 3000 }),
      );
      zero.step();
      expect(faller.velocity.y).toBeCloseTo(content.world.gravityCellsPerS2 * zero.dt, 9);

      const noDomain = createSimulation(content, biomeId, {
        width: 40,
        height: 20,
        mt: 0,
        physics: FROZEN_PHYSICS,
      });
      const ballistic = noDomain.spawnEffect(makeEffect({ lifetimeMs: 3000 }));
      noDomain.step();
      expect(ballistic.velocity.y).toBeCloseTo(content.world.gravityCellsPerS2 * noDomain.dt, 9);
      expect(ballistic.velocity.x).toBeLessThan(12);

      const tailSim = createSimulation(content, biomeId, {
        width: 40,
        height: 20,
        mt: 5,
        physics: FROZEN_PHYSICS,
      });
      const parcels: TailParcel[] = [
        {
          id: 1,
          element: 'Fire',
          mass: 0.2,
          position: { ...tailSim.caster },
          velocity: { x: 0, y: 0 },
          temperatureK: 300,
          ageMs: 0,
          ttlMs: 1000,
        },
      ];
      (tailSim.tailParcels as TailParcel[]).push(...parcels);
      tailSim.step();
      const parcel = tailSim.tailParcels[0]!;
      const tailSpec = content.elements.Fire.tail;
      expect(parcel.velocity.x).toBeCloseTo(0, 9);
      expect(parcel.velocity.y).toBeCloseTo(
        (content.world.gravityCellsPerS2 + tailSpec.verticalAccelCellsPerS2) * tailSim.dt,
        6,
      );
    }
  });

  it('I5 — bound pools stay above the binding floor after every tick, and missing elements never bind', () => {
    for (const biomeId of BIOME_IDS) {
      const sim = createSimulation(content, biomeId, {
        width: 24,
        height: 12,
        mt: 0,
        physics: FROZEN_PHYSICS,
      });
      sim.spawnEffect(
        makeEffect({
          mass: 4,
          composition: { Air: 1, Water: 1, Fire: 1, Earth: 1 },
          velocity: { x: 8, y: 0 },
          speed: 8,
          lifetimeMs: 2000,
        }),
      );
      for (let t = 0; t < 60; t += 1) {
        sim.step();
        expectBoundFloor(sim);
      }

      const quiet = createSimulation(
        contentWith({
          magicule: { bindRatePerSecond: 0.5, attractionDriftPerSecond: 0 },
          gravityCellsPerS2: 0,
        }),
        'temperate',
        { width: 12, height: 8, physics: FROZEN_PHYSICS },
      );
      const missing = 4 * quiet.width + 5;
      setFreeOnly(quiet, missing, { Air: 4, Water: 4, Fire: 4, Earth: 0 });
      quiet.step();
      for (const id of ELEMENT_IDS) {
        expect(quiet.boundAmounts[id][missing] ?? 0).toBe(0);
      }
      const idx = 6 * quiet.width + 5;
      const initial: Record<ElementId, number> = { Air: 8, Water: 4, Fire: 4, Earth: 5 };
      setFreeOnly(quiet, idx, initial);
      quiet.step();
      expectBoundFloor(quiet);
      for (const id of ELEMENT_IDS) {
        expect(quiet.amounts[id][idx] ?? 0).toBeCloseTo(initial[id], 5);
        const bound = quiet.boundAmounts[id][idx] ?? 0;
        expect(bound).toBeCloseTo(initial[id] * 0.05, 5);
      }
      expect((quiet.boundAmounts.Air[idx] ?? 0) / (quiet.boundAmounts.Fire[idx] ?? 1)).toBeCloseTo(
        initial.Air / initial.Fire,
        4,
      );
    }
  });

  it('I6 — every biome has all four elements > 0; bindable biomes reset all-bound; chaos resets free-only and never binds', () => {
    for (const biomeId of BIOME_IDS) {
      const biome = content.biomes[biomeId]!;
      const mix = normalizedMix(biome);
      for (const id of ELEMENT_IDS) expect(mix[id]).toBeGreaterThan(0);

      const sim = createSimulation(content, biomeId, { width: 16, height: 8, mt: 0 });
      const bound = sim.boundAmounts;
      const target = sim.ambientTarget;
      if (biome.chaotic) {
        for (const id of ELEMENT_IDS) {
          expect(bound[id].every((value) => value === 0)).toBe(true);
          for (let i = 0; i < sim.width * sim.height; i += 1) {
            expect(sim.freeAmounts[id][i] ?? 0).toBeCloseTo(target[id], 5);
          }
        }
        const idx = 4 * sim.width + 8;
        setFreeOnly(sim, idx, { Air: 4, Water: 4, Fire: 4, Earth: 4 });
        sim.spawnEffect(
          makeEffect({
            mass: 2,
            composition: { Air: 0.5, Water: 0.5, Fire: 0.5, Earth: 0.5 },
            velocity: { x: 6, y: 0 },
            speed: 6,
            lifetimeMs: 1500,
          }),
        );
        for (let t = 0; t < 40; t += 1) {
          sim.step();
          for (const id of ELEMENT_IDS) {
            expect(bound[id].every((value) => value <= 1e-6)).toBe(true);
          }
        }
      } else {
        for (const id of ELEMENT_IDS) {
          expect(sim.freeAmounts[id].every((value) => value === 0)).toBe(true);
          for (let i = 0; i < sim.width * sim.height; i += 1) {
            expect(bound[id][i] ?? 0).toBeCloseTo(target[id] ?? 0, 5);
            expect(bound[id][i] ?? 0).toBeGreaterThanOrEqual(sim.world.magicule.minUnitPerElement);
          }
        }
      }
    }
  });

  it('I7 — free particles drift along the attraction cycle, bound magicules do not, and recombination binds once the missing element arrives', () => {
    const cycle = contentWith({
      magicule: { bindRatePerSecond: 0, attractionDriftPerSecond: 0.35 },
      gravityCellsPerS2: 0,
    });
    const pairs: Record<ElementId, ElementId> = {
      Air: 'Fire',
      Water: 'Air',
      Earth: 'Water',
      Fire: 'Earth',
    };
    for (const id of ELEMENT_IDS) {
      const sim = createSimulation(cycle, 'temperate', {
        width: 16,
        height: 10,
        physics: FROZEN_PHYSICS,
      });
      zeroGrid(sim);
      const center = 5 * sim.width + 7;
      const target = 5 * sim.width + 8;
      addFree(sim, center, id, 1);
      addFree(sim, target, pairs[id], 1);
      sim.step();
      expect(sim.freeAmounts[id][center] ?? 0).toBeLessThan(1);
      expect(sim.freeAmounts[id][target] ?? 0).toBeGreaterThan(0);
    }

    const boundSim = createSimulation(cycle, 'temperate', {
      width: 16,
      height: 10,
      physics: FROZEN_PHYSICS,
    });
    zeroGrid(boundSim);
    const boundCell = 5 * boundSim.width + 7;
    const gradientCell = 5 * boundSim.width + 8;
    addBound(boundSim, boundCell, { Air: 0.5, Water: 0.5, Fire: 0.5, Earth: 0.5 });
    addFree(boundSim, gradientCell, 'Fire', 2);
    boundSim.step();
    for (const id of ELEMENT_IDS) {
      expect(boundSim.boundAmounts[id][boundCell] ?? 0).toBeCloseTo(0.5, 5);
      expect(boundSim.boundAmounts[id][gradientCell] ?? 0).toBeCloseTo(0, 5);
    }

    const recombine = contentWith({
      magicule: { attractionDriftPerSecond: 0, bindRatePerSecond: 0.5 },
      gravityCellsPerS2: 0,
    });
    const bindSim = createSimulation(recombine, 'temperate', {
      width: 12,
      height: 8,
      physics: FROZEN_PHYSICS,
    });
    const idx = 4 * bindSim.width + 5;
    setFreeOnly(bindSim, idx, { Air: 8, Water: 4, Fire: 4, Earth: 0 });
    bindSim.step();
    for (const id of ELEMENT_IDS) expect(bindSim.boundAmounts[id][idx] ?? 0).toBe(0);
    addFree(bindSim, idx, 'Earth', 4);
    bindSim.step();
    for (const id of ELEMENT_IDS) {
      expect(bindSim.boundAmounts[id][idx] ?? 0).toBeGreaterThanOrEqual(0.1);
    }
  });

  it('I8 — sampling is bound-weighted, pure, and falls back to biome targets on empty circles', () => {
    for (const biomeId of BIOME_IDS) {
      const biome = content.biomes[biomeId]!;
      const mix = normalizedMix(biome);
      const sim = createSimulation(content, biomeId, { width: 16, height: 10 });
      const beforeAmounts = ELEMENT_IDS.map((id) => Array.from(sim.amounts[id]));
      const beforeFree = ELEMENT_IDS.map((id) => Array.from(sim.freeAmounts[id]));
      const beforeTemperature = Array.from(sim.temperature);
      const world = new SimWorld(sim);
      const worldPort: WorldPort = world;
      const fresh = worldPort.sampleAmbient(2);
      expect(fresh.density).toBeCloseTo(biome.chaotic ? biome.density * 0.5 : biome.density, 5);
      for (const id of ELEMENT_IDS) expect(fresh.mix[id]).toBeCloseTo(mix[id], 6);
      ELEMENT_IDS.forEach((id, k) => {
        expect(Array.from(sim.amounts[id])).toEqual(beforeAmounts[k]);
        expect(Array.from(sim.freeAmounts[id])).toEqual(beforeFree[k]);
      });
      expect(Array.from(sim.temperature)).toEqual(beforeTemperature);

      const weighted = createSimulation(content, biomeId, { width: 16, height: 10 });
      zeroGrid(weighted);
      const center = weighted.caster.y * weighted.width + weighted.caster.x;
      weighted.amounts.Air[center] = 1;
      weighted.amounts.Water[center] = 2;
      weighted.freeAmounts.Water[center] = 2;
      const sample = new SimWorld(weighted).sampleAmbient(1);
      expect(sample.density).toBeCloseTo(2 / 5, 6);
      expect(sample.mix.Air).toBeCloseTo(0.5, 6);
      expect(sample.mix.Water).toBeCloseTo(0.5, 6);

      const empty = createSimulation(content, biomeId, { width: 16, height: 10 });
      zeroGrid(empty);
      const fallback = new SimWorld(empty).sampleAmbient(2);
      expect(fallback.density).toBeCloseTo(biome.density, 6);
      for (const id of ELEMENT_IDS) expect(fallback.mix[id]).toBeCloseTo(mix[id], 6);
    }
  });

  it('I9 — identical inputs match array-exactly and @arcane/sim source has no RNG or wall-clock access', () => {
    function run(biomeId: string, mt: number) {
      const sim = createSimulation(contentWith({ ambientRelaxPerSecond: 0, temperatureRelaxPerSecond: 0 }), biomeId, {
        width: 40,
        height: 20,
        mt,
      });
      sim.spawnEffect(
        makeEffect({
          mass: 4,
          composition: { Air: 1, Water: 0.5, Fire: 2, Earth: 0.5 },
          velocity: { x: 10, y: -2 },
          speed: Math.hypot(10, -2),
          lifetimeMs: 1500,
        }),
      );
      for (let t = 0; t < 80; t += 1) {
        if (t === 10) {
          sim.spawnEffect(
            makeEffect({
              mass: 2,
              composition: { Air: 0.5, Water: 0.5, Fire: 0.5, Earth: 0.5 },
              velocity: { x: -8, y: 1 },
              speed: Math.hypot(-8, 1),
              lifetimeMs: 900,
            }),
          );
        }
        sim.step();
      }
      return {
        tick: sim.tick,
        timeSeconds: sim.timeSeconds,
        temperature: Array.from(sim.temperature),
        amounts: ELEMENT_IDS.map((id) => Array.from(sim.amounts[id])),
        free: ELEMENT_IDS.map((id) => Array.from(sim.freeAmounts[id])),
        bodies: sim.bodies.map((body) => ({
          position: { ...body.position },
          velocity: { ...body.velocity },
          mass: body.mass,
          ageMs: body.ageMs,
          composition: { ...body.composition },
        })),
        tails: sim.tailParcels.map((parcel) => ({
          id: parcel.id,
          element: parcel.element,
          mass: parcel.mass,
          position: { ...parcel.position },
          velocity: { ...parcel.velocity },
          ageMs: parcel.ageMs,
        })),
      };
    }
    for (const [biomeId, mt] of [
      ['temperate', 20],
      ['chaos', 0],
      ['ice', 3],
      ['hell', 10],
    ] as const) {
      expect(run(biomeId, mt)).toEqual(run(biomeId, mt));
    }

    const simRoot = fileURLToPath(new URL('../src', import.meta.url));
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    walk(simRoot);
    expect(files.length).toBeGreaterThan(0);
    const forbidden = [/Math\.random/, /\bDate\b/, /performance\.now/, /setTimeout/, /setInterval/];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} matches ${pattern}`).toBe(false);
      }
    }
  });

  it('I10 — shed mass equals parcel plus deposited mass; Fire streams back/up, Water forward/down; TTL and speed clamps hold', () => {
    for (const biomeId of BIOME_IDS) {
      for (const element of ELEMENT_IDS) {
        for (const vx of [10, -10]) {
          const sim = createSimulation(content, biomeId, {
            width: 40,
            height: 20,
            mt: 100,
            physics: { ...FROZEN_PHYSICS, trailShedPerSecond: 0.5 },
          });
          const composition = { Air: 0, Water: 0, Fire: 0, Earth: 0, [element]: 2 } as Record<
            ElementId,
            number
          >;
          const body = sim.spawnEffect(
            makeEffect({
              mass: 2,
              composition,
              velocity: { x: vx, y: 0 },
              speed: Math.abs(vx),
              lifetimeMs: 150,
            }),
          );
          const before = sumGrid(sim, element);
          const massBefore = body.mass;
          sim.step();
          expect(body.mass).toBeCloseTo(massBefore * (1 - 0.5 * 0.1), 6);
          expect(sim.tailParcels).toHaveLength(1);
          const parcel = sim.tailParcels[0]!;
          const ttlMs = content.elements[element].tail.ttlMs;
          expect(parcel.element).toBe(element);
          expect(parcel.ttlMs).toBe(ttlMs);
          const shed = massBefore - body.mass;
          const s = parcel;
          const deposited = (sumGrid(sim, element) - before) + s.mass;
          expect(deposited).toBeCloseTo(shed, 5);
          expect(Math.hypot(parcel.velocity.x, parcel.velocity.y)).toBeLessThanOrEqual(4 + 1e-6);
          if (element === 'Fire') {
            expect(parcel.velocity.x).not.toBe(0);
            expect(Math.sign(parcel.velocity.x)).toBe(-Math.sign(vx));
            expect(parcel.velocity.y).toBeLessThan(0);
          } else if (element === 'Water') {
            expect(Math.sign(parcel.velocity.x)).toBe(Math.sign(vx));
            expect(parcel.velocity.y).toBeGreaterThan(0);
          }
          let steps = 1;
          while (sim.tailParcels.length > 0 && steps < 40) {
            sim.step();
            steps += 1;
            for (const live of sim.tailParcels) {
              expect(Math.hypot(live.velocity.x, live.velocity.y)).toBeLessThanOrEqual(4 + 1e-6);
            }
          }
          expect(steps).toBe(ttlMs / 100);
          expect(sumGrid(sim, element) - before).toBeGreaterThanOrEqual(shed - 1e-4);
        }
      }
    }
  });

  it('I11 — phase slots match the canonical tick order and active phases are an ordered subset', () => {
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
    const sim = createSimulation(content, 'temperate');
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
    let previous = -1;
    for (const slot of sim.activePhaseSlots) {
      const index = PHASE_SLOTS.indexOf(slot);
      expect(index).toBeGreaterThan(previous);
      previous = index;
    }
  });

  it('I12 — compatibility: WorldPort, SimBody, amounts=free+bound, and reference Fireball cast results hold', () => {
    const sim = createSimulation(content, 'temperate', { width: 40, height: 20, mt: 20 });
    const worldPort: WorldPort = new SimWorld(sim);
    const sample = worldPort.sampleAmbient(4);
    expect(Object.keys(sample).sort()).toEqual(['density', 'mix']);
    const body = sim.spawnEffect(makeEffect({ mass: 2 }));
    expect(Object.keys(body).sort()).toEqual([
      'ageMs',
      'composition',
      'density',
      'form',
      'id',
      'initialMass',
      'lifetimeMs',
      'mass',
      'position',
      'radius',
      'spawnSpeed',
      'temperatureK',
      'velocity',
    ]);
    expect(body.form).toBe('projectile');
    for (let t = 0; t < 15; t += 1) {
      sim.step();
      for (const id of ELEMENT_IDS) {
        const bound = sim.boundAmounts[id];
        for (let i = 0; i < sim.width * sim.height; i += 1) {
          const total = sim.amounts[id][i] ?? 0;
          const free = sim.freeAmounts[id][i] ?? 0;
          expect(total).toBeCloseTo(free + (bound[i] ?? 0), 4);
        }
      }
    }

    const compiled = compileSpell(FIREBALL_SOURCE, { content });
    expect(compiled.ok).toBe(true);
    if (!compiled.ok || !compiled.spell) throw new Error('Fireball failed to compile');
    const castSim = createSimulation(content, 'temperate', { width: 40, height: 20 });
    const result = runCast(compiled.spell, {
      content,
      biomeId: 'temperate',
      mp: 50,
      mt: 100,
      world: new SimWorld(castSim),
    });
    expect(result.ok).toBe(true);
    expect(result.spell).toBe('Fireball');
    expect(result.complexity).toBe(26);
    expect(result.castMtCost).toBe(13);
    expect(result.ticks).toBe(13);
    expect(result.durationSeconds).toBeCloseTo(1.3, 9);
    expect(result.mpSpent).toBeCloseTo(15.6, 6);
    expect(result.mtSpent).toBe(13);
    expect(result.effects).toHaveLength(1);
    expect(result.error).toBeUndefined();
    const effect = result.effects[0]!;
    expect(effect.mass).toBeCloseTo(10.4, 6);
    expect(effect.temperatureK).toBe(900);
    expect(effect.velocity).toEqual({ x: 12, y: 0 });
    expect(Object.keys(result).sort()).toEqual([
      'biome',
      'body',
      'castMtCost',
      'complexity',
      'durationSeconds',
      'effects',
      'mpRemaining',
      'mpSpent',
      'mpStart',
      'mtRemaining',
      'mtSpent',
      'mtStart',
      'ok',
      'spell',
      'ticks',
      'trace',
    ]);
    expect(castSim.bodies).toHaveLength(1);
    expect(castSim.bodies[0]?.mass).toBeCloseTo(10.4, 6);
    expect(castSim.bodies[0]?.radius).toBeCloseTo(Math.sqrt((10.4 / 3) * 12 / Math.PI), 6);
  });
});
