import { runCast } from '@arcane/core';
import { ELEMENT_IDS } from '@arcane/schema';
import type { CastResult, Content, ElementId, SpellForm, SpellIR, Vec2, WorldPort } from '@arcane/schema';
import { SimWorld, createSimulation } from '@arcane/sim';
import type { SimBody, Simulation } from '@arcane/sim';

export const DEFAULT_SCENARIO_MP = 50;
export const DEFAULT_SCENARIO_MT = 20;
export const DEFAULT_SCENARIO_MAX_TICKS = 1200;
export const SCENARIO_CAST_MT = 100;

const TIME_EPSILON = 1e-9;

export interface ScenarioOptions {
  content: Content;
  biomeId: string;
  mp: number;
  /** Live domain MT used by the simulated world (`0` = ballistic). */
  mt: number;
  maxTicks: number;
}

export interface ScenarioBodySnapshot {
  id: number;
  form: SpellForm;
  position: Vec2;
  velocity: Vec2;
  mass: number;
  ageMs: number;
  lifetimeMs: number;
  radius: number;
  removed: boolean;
}

export interface ScenarioReport {
  width: number;
  height: number;
  dt: number;
  domainMt: number;
  domainRadius: number;
  ticks: number;
  timeSeconds: number;
  timedOut: boolean;
  bodiesRemaining: number;
  tailsRemaining: number;
  bodies: ScenarioBodySnapshot[];
  gridTotals: Record<ElementId, number>;
  finite: boolean;
}

export interface ScenarioResult {
  ok: boolean;
  spell: string;
  biome: string;
  cast: CastResult;
  scenario: ScenarioReport | null;
}

function snapshotBody(body: SimBody, alive: ReadonlySet<SimBody>): ScenarioBodySnapshot {
  return {
    id: body.id,
    form: body.form,
    position: { x: body.position.x, y: body.position.y },
    velocity: { x: body.velocity.x, y: body.velocity.y },
    mass: body.mass,
    ageMs: body.ageMs,
    lifetimeMs: body.lifetimeMs,
    radius: body.radius,
    removed: !alive.has(body),
  };
}

function gridSummary(sim: Simulation): {
  gridTotals: Record<ElementId, number>;
  finite: boolean;
} {
  let finite = true;
  const gridTotals = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) {
    let total = 0;
    for (const value of sim.amounts[id]) {
      if (!Number.isFinite(value)) finite = false;
      total += value;
    }
    gridTotals[id] = total;
  }
  for (const value of sim.temperature) {
    if (!Number.isFinite(value)) finite = false;
  }
  return { gridTotals, finite };
}

export function runScenario(ir: SpellIR, options: ScenarioOptions): ScenarioResult {
  const { content, biomeId, mp, mt, maxTicks } = options;
  if (content.biomes[biomeId] === undefined) {
    const world: WorldPort = {
      sampleAmbient: () => {
        throw new Error('Unknown biome');
      },
      emitEffect: () => {},
    };
    const cast = runCast(ir, {
      content,
      biomeId,
      mp,
      mt: SCENARIO_CAST_MT,
      world,
    });
    return { ok: false, spell: ir.name, biome: biomeId, cast, scenario: null };
  }

  const sim = createSimulation(content, biomeId, { mt });
  const liveWorld = new SimWorld(sim);
  const collectingWorld: WorldPort = {
    sampleAmbient: (radius) => liveWorld.sampleAmbient(radius),
    emitEffect: () => {},
  };
  const cast = runCast(ir, {
    content,
    biomeId,
    mp,
    mt: SCENARIO_CAST_MT,
    world: collectingWorld,
  });
  if (!cast.ok) {
    return { ok: false, spell: ir.name, biome: biomeId, cast, scenario: null };
  }

  const spawned: SimBody[] = [];
  const dueTimeSeconds = cast.durationSeconds;
  let spawnedAll = cast.effects.length === 0;
  let completed = spawnedAll;
  let ticks = 0;
  while (ticks < maxTicks) {
    if (spawnedAll && sim.bodies.length === 0 && sim.tailParcels.length === 0) {
      completed = true;
      break;
    }
    sim.step();
    ticks += 1;
    if (!spawnedAll && sim.timeSeconds + TIME_EPSILON >= dueTimeSeconds) {
      for (const effect of cast.effects) {
        spawned.push(sim.spawnEffect(effect));
      }
      spawnedAll = true;
    }
    if (spawnedAll && sim.bodies.length === 0 && sim.tailParcels.length === 0) {
      completed = true;
      break;
    }
  }

  const alive = new Set(sim.bodies);
  const { gridTotals, finite } = gridSummary(sim);
  const timedOut = !completed;
  const report: ScenarioReport = {
    width: sim.width,
    height: sim.height,
    dt: sim.dt,
    domainMt: sim.mt,
    domainRadius: sim.domainRadius,
    ticks: sim.tick,
    timeSeconds: Number(sim.timeSeconds.toFixed(4)),
    timedOut,
    bodiesRemaining: sim.bodies.length,
    tailsRemaining: sim.tailParcels.length,
    bodies: spawned.map((body) => snapshotBody(body, alive)),
    gridTotals,
    finite,
  };
  return {
    ok: !timedOut,
    spell: ir.name,
    biome: biomeId,
    cast,
    scenario: report,
  };
}
