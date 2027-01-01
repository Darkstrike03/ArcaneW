import { ELEMENT_IDS, TICK_SECONDS, normalizedMix } from '@arcane/schema';
import type { BiomeSpec, Content, ElementId, ElementSpec, SpellEffect, Vec2, WorldSpec } from '@arcane/schema';
import { DEFAULT_SIM_HEIGHT, DEFAULT_SIM_WIDTH } from './constants';
import type { PhysicsParams } from './constants';
import { createPipeline, runPipeline } from './pipeline';
import type { PhaseEntry, PhaseSlot } from './pipeline';
import { SimCore, clamp, zeroRates } from './state';
import type { AmbientView, SimBody, TailParcel } from './types';

export interface SimulationOptions {
  width?: number;
  height?: number;
  biome: BiomeSpec;
  elements: Record<ElementId, ElementSpec>;
  world: WorldSpec;
  caster?: Vec2;
  mt?: number;
  dt?: number;
  physics?: Partial<Omit<PhysicsParams, 'elementDiffusionPerTick'>> & {
    elementDiffusionPerTick?: Partial<Record<ElementId, number>>;
  };
}

function normalizeMt(mt: number): number {
  if (!Number.isFinite(mt) || mt < 0) {
    throw new RangeError('Simulation mt must be a finite number >= 0');
  }
  return mt;
}

function resolvePhysics(options: SimulationOptions): PhysicsParams {
  const { world, elements, physics } = options;
  const elementDiffusionPerTick = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) {
    elementDiffusionPerTick[id] = physics?.elementDiffusionPerTick?.[id] ?? elements[id].diffusionPerTick;
  }
  return {
    ambientRelaxPerSecond: physics?.ambientRelaxPerSecond ?? world.ambient.relaxPerSecond,
    thermalDiffusionPerTick: clamp(physics?.thermalDiffusionPerTick ?? world.thermal.diffusionPerTick, 0, 0.24),
    temperatureRelaxPerSecond: physics?.temperatureRelaxPerSecond ?? world.ambient.temperatureRelaxPerSecond,
    elementDiffusionPerTick,
    trailShedPerSecond: physics?.trailShedPerSecond ?? world.body.shedPerSecond,
    bodyHeatContactPerSecond: physics?.bodyHeatContactPerSecond ?? world.body.heatContactPerSecond,
    pixelsPerMassUnit: physics?.pixelsPerMassUnit ?? world.body.pixelsPerMassUnit,
  };
}

export class Simulation {
  private readonly core: SimCore;
  private readonly phaseEntries: readonly PhaseEntry[];

  constructor(options: SimulationOptions) {
    const width = options.width ?? DEFAULT_SIM_WIDTH;
    const height = options.height ?? DEFAULT_SIM_HEIGHT;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) {
      throw new RangeError('Simulation width and height must be integers >= 2');
    }
    const dt = options.dt ?? TICK_SECONDS;
    if (!(dt > 0)) throw new RangeError('Simulation dt must be > 0');

    const mix = normalizedMix(options.biome);
    const density = options.biome.density;
    const ambientTarget = zeroRates();
    let ambientTemperatureK = 0;
    let ambientWeight = 0;
    for (const id of ELEMENT_IDS) {
      ambientTarget[id] = density * mix[id];
      ambientTemperatureK += mix[id] * options.elements[id].baseTemperatureK;
      ambientWeight += mix[id] * options.elements[id].weight;
    }
    const caster = options.caster ?? {
      x: Math.floor(width * 0.2),
      y: Math.floor(height / 2),
    };
    const mt = normalizeMt(options.mt ?? 0);

    this.core = new SimCore({
      width,
      height,
      dt,
      biome: options.biome,
      elements: options.elements,
      world: options.world,
      physics: resolvePhysics(options),
      caster,
      mt,
      ambient: { density, temperatureK: ambientTemperatureK, mix },
      ambientTarget,
      ambientWeight,
    });
    this.phaseEntries = createPipeline();
  }

  get width(): number {
    return this.core.width;
  }

  get height(): number {
    return this.core.height;
  }

  get dt(): number {
    return this.core.dt;
  }

  get biome(): BiomeSpec {
    return this.core.biome;
  }

  get world(): WorldSpec {
    return this.core.world;
  }

  get caster(): Vec2 {
    return this.core.caster;
  }

  get mt(): number {
    return this.core.mt;
  }

  /** Live domain radius in cells: `DOMAIN_CELLS_PER_MT * mt`. */
  get domainRadius(): number {
    return this.core.domainRadius;
  }

  get physics(): PhysicsParams {
    return this.core.physics;
  }

  get ambient(): AmbientView {
    return this.core.ambient;
  }

  get ambientTarget(): Record<ElementId, number> {
    return this.core.ambientTarget;
  }

  /** Ambient effective weight `sum_e mix[e] * weight[e]` (E-1). */
  get ambientWeight(): number {
    return this.core.ambientWeight;
  }

  /** Canonical total mana per element per cell: `total[e] = free[e] + bound[e]`. */
  get amounts(): Record<ElementId, Float32Array> {
    return this.core.amounts;
  }

  /** Canonical free particle pools per element per cell. */
  get freeAmounts(): Record<ElementId, Float32Array> {
    return this.core.freePools;
  }

  /** Derived read-only view of the bound magicule pools (`total - free`). */
  get boundAmounts(): Record<ElementId, Float32Array> {
    return this.core.boundAmounts();
  }

  get temperature(): Float32Array {
    return this.core.temperature;
  }

  get bodies(): readonly SimBody[] {
    return this.core.bodies;
  }

  get tailParcels(): readonly TailParcel[] {
    return this.core.tailParcels;
  }

  get tails(): readonly TailParcel[] {
    return this.core.tailParcels;
  }

  get tailFlickerCells(): number {
    return this.core.world.tail.flickerCells;
  }

  get tick(): number {
    return this.core.tick;
  }

  get timeSeconds(): number {
    return this.core.timeSeconds;
  }

  get activePhaseSlots(): readonly PhaseSlot[] {
    return this.phaseEntries.map((entry) => entry.slot);
  }

  setMt(mt: number): void {
    this.core.mt = normalizeMt(mt);
  }

  reset(): void {
    this.core.reset();
  }

  spawnEffect(effect: SpellEffect): SimBody {
    return this.core.spawnBody(effect);
  }

  step(): void {
    runPipeline(this.phaseEntries, this.core);
  }
}

export function createSimulation(
  content: Content,
  biomeId: string,
  options: Partial<SimulationOptions> = {},
): Simulation {
  const biome = content.biomes[biomeId];
  if (!biome) throw new Error(`Unknown biome "${biomeId}"`);
  return new Simulation({
    ...options,
    biome,
    elements: content.elements,
    world: content.world,
  });
}
