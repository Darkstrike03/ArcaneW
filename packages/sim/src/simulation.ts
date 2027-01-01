import { ELEMENT_IDS, TICK_SECONDS, normalizedMix } from '@arcane/schema';
import type { BiomeSpec, Content, ElementId, ElementSpec, SpellEffect, Vec2 } from '@arcane/schema';
import { DEFAULT_PHYSICS, DEFAULT_SIM_HEIGHT, DEFAULT_SIM_WIDTH } from './constants';
import type { PhysicsParams } from './constants';
import type { AmbientView, SimBody } from './types';

export interface SimulationOptions {
  width?: number;
  height?: number;
  biome: BiomeSpec;
  elements: Record<ElementId, ElementSpec>;
  caster?: Vec2;
  dt?: number;
  physics?: Partial<Omit<PhysicsParams, 'elementDiffusionPerTick'>> & {
    elementDiffusionPerTick?: Partial<Record<ElementId, number>>;
  };
}

function zeroRates(): Record<ElementId, number> {
  return { Air: 0, Water: 0, Fire: 0, Earth: 0 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class Simulation {
  readonly width: number;
  readonly height: number;
  readonly dt: number;
  readonly biome: BiomeSpec;
  readonly caster: Vec2;
  readonly physics: PhysicsParams;
  readonly ambient: AmbientView;
  readonly ambientTarget: Record<ElementId, number>;
  readonly amounts: Record<ElementId, Float32Array>;
  readonly temperature: Float32Array;

  tick = 0;
  timeSeconds = 0;

  private simBodies: SimBody[] = [];
  private nextBodyId = 1;
  private readonly tempScratch: Float32Array;
  private readonly elementScratch: Record<ElementId, Float32Array>;
  private readonly elements: Record<ElementId, ElementSpec>;

  constructor(options: SimulationOptions) {
    this.width = options.width ?? DEFAULT_SIM_WIDTH;
    this.height = options.height ?? DEFAULT_SIM_HEIGHT;
    if (!Number.isInteger(this.width) || !Number.isInteger(this.height) || this.width < 2 || this.height < 2) {
      throw new RangeError('Simulation width and height must be integers >= 2');
    }
    this.dt = options.dt ?? TICK_SECONDS;
    if (!(this.dt > 0)) throw new RangeError('Simulation dt must be > 0');
    this.biome = options.biome;
    this.elements = options.elements;

    const defaultElementDiffusion = DEFAULT_PHYSICS.elementDiffusionPerTick;
    this.physics = {
      ...DEFAULT_PHYSICS,
      ...options.physics,
      elementDiffusionPerTick: {
        Air: options.physics?.elementDiffusionPerTick?.Air ?? defaultElementDiffusion.Air,
        Water: options.physics?.elementDiffusionPerTick?.Water ?? defaultElementDiffusion.Water,
        Fire: options.physics?.elementDiffusionPerTick?.Fire ?? defaultElementDiffusion.Fire,
        Earth: options.physics?.elementDiffusionPerTick?.Earth ?? defaultElementDiffusion.Earth,
      },
    };
    this.physics.thermalDiffusionPerTick = clamp(this.physics.thermalDiffusionPerTick, 0, 0.24);

    const mix = normalizedMix(options.biome);
    const density = options.biome.density;
    const ambientTarget = zeroRates();
    let ambientTemperatureK = 0;
    for (const id of ELEMENT_IDS) {
      ambientTarget[id] = density * mix[id];
      ambientTemperatureK += mix[id] * options.elements[id].baseTemperatureK;
    }
    this.ambientTarget = ambientTarget;
    this.ambient = { density, temperatureK: ambientTemperatureK, mix };
    this.caster = options.caster ?? {
      x: Math.floor(this.width * 0.2),
      y: Math.floor(this.height / 2),
    };

    const size = this.width * this.height;
    this.amounts = {
      Air: new Float32Array(size),
      Water: new Float32Array(size),
      Fire: new Float32Array(size),
      Earth: new Float32Array(size),
    };
    this.elementScratch = {
      Air: new Float32Array(size),
      Water: new Float32Array(size),
      Fire: new Float32Array(size),
      Earth: new Float32Array(size),
    };
    this.temperature = new Float32Array(size);
    this.tempScratch = new Float32Array(size);
    this.reset();
  }

  get bodies(): readonly SimBody[] {
    return this.simBodies;
  }

  reset(): void {
    for (const id of ELEMENT_IDS) {
      this.amounts[id].fill(this.ambientTarget[id]);
    }
    this.temperature.fill(this.ambient.temperatureK);
    this.simBodies = [];
    this.nextBodyId = 1;
    this.tick = 0;
    this.timeSeconds = 0;
  }

  spawnEffect(effect: SpellEffect): SimBody {
    const composition = zeroRates();
    let mass = 0;
    for (const id of ELEMENT_IDS) {
      const amount = Math.max(0, effect.composition[id]);
      composition[id] = amount;
      mass += amount;
    }
    if (mass <= 0) {
      throw new Error('Cannot spawn a spell effect with no elemental composition');
    }
    const velocityY = -effect.velocity.y;
    const body: SimBody = {
      id: this.nextBodyId,
      form: effect.form,
      position: {
        x: this.caster.x + effect.origin.x,
        y: this.caster.y - effect.origin.y,
      },
      velocity: { x: effect.velocity.x, y: velocityY === 0 ? 0 : velocityY },
      mass,
      initialMass: mass,
      density: effect.density,
      temperatureK: effect.temperatureK,
      composition,
      lifetimeMs: effect.lifetimeMs,
      ageMs: 0,
      radius: this.bodyRadius(mass, effect.density),
    };
    if (effect.direction !== undefined) body.direction = effect.direction;
    this.nextBodyId += 1;
    this.simBodies.push(body);
    return body;
  }

  step(): void {
    this.diffuseTemperature();
    this.diffuseElements();
    this.relaxTemperature();
    this.relaxElements();
    this.updateBodies();
    this.tick += 1;
    this.timeSeconds += this.dt;
  }

  private bodyRadius(mass: number, density: number): number {
    const area = (Math.max(mass, 0) / Math.max(density, 0.01)) * this.physics.pixelsPerMassUnit;
    return Math.max(0.75, Math.sqrt(area / Math.PI));
  }

  private diffuseTemperature(): void {
    const k = this.physics.thermalDiffusionPerTick;
    if (k <= 0) return;
    const { width, height, temperature: src, tempScratch: dst } = this;
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      const upRow = (y > 0 ? y - 1 : y) * width;
      const downRow = (y < height - 1 ? y + 1 : y) * width;
      for (let x = 0; x < width; x += 1) {
        const i = row + x;
        const left = row + (x > 0 ? x - 1 : x);
        const right = row + (x < width - 1 ? x + 1 : x);
        const v = src[i] ?? 0;
        const neighbors = (src[left] ?? v) + (src[right] ?? v) + (src[upRow + x] ?? v) + (src[downRow + x] ?? v);
        dst[i] = v + k * (neighbors - 4 * v);
      }
    }
    this.temperature.set(dst);
  }

  private diffuseElements(): void {
    const { width, height } = this;
    for (const id of ELEMENT_IDS) {
      const k = this.physics.elementDiffusionPerTick[id];
      if (k <= 0) continue;
      const src = this.amounts[id];
      const dst = this.elementScratch[id];
      for (let y = 0; y < height; y += 1) {
        const row = y * width;
        const upRow = (y > 0 ? y - 1 : y) * width;
        const downRow = (y < height - 1 ? y + 1 : y) * width;
        for (let x = 0; x < width; x += 1) {
          const i = row + x;
          const left = row + (x > 0 ? x - 1 : x);
          const right = row + (x < width - 1 ? x + 1 : x);
          const v = src[i] ?? 0;
          const neighbors = (src[left] ?? v) + (src[right] ?? v) + (src[upRow + x] ?? v) + (src[downRow + x] ?? v);
          dst[i] = v + k * (neighbors - 4 * v);
        }
      }
      src.set(dst);
    }
  }

  private relaxTemperature(): void {
    const rate = Math.min(1, this.physics.temperatureRelaxPerSecond * this.dt);
    if (rate <= 0) return;
    const target = this.ambient.temperatureK;
    const temp = this.temperature;
    for (let i = 0; i < temp.length; i += 1) {
      const v = temp[i] ?? 0;
      temp[i] = v + (target - v) * rate;
    }
  }

  private relaxElements(): void {
    const rate = Math.min(1, this.physics.ambientRelaxPerSecond * this.dt);
    if (rate <= 0) return;
    for (const id of ELEMENT_IDS) {
      const arr = this.amounts[id];
      const target = this.ambientTarget[id];
      for (let i = 0; i < arr.length; i += 1) {
        const v = arr[i] ?? 0;
        arr[i] = v + (target - v) * rate;
      }
    }
  }

  private diskCells(center: Vec2, radius: number): number[] {
    const minX = Math.max(0, Math.floor(center.x - radius));
    const maxX = Math.min(this.width - 1, Math.ceil(center.x + radius));
    const minY = Math.max(0, Math.floor(center.y - radius));
    const maxY = Math.min(this.height - 1, Math.ceil(center.y + radius));
    const r2 = radius * radius;
    const cells: number[] = [];
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - center.x;
        const dy = y - center.y;
        if (dx * dx + dy * dy <= r2) cells.push(y * this.width + x);
      }
    }
    if (cells.length === 0) {
      const cx = clamp(Math.round(center.x), 0, this.width - 1);
      const cy = clamp(Math.round(center.y), 0, this.height - 1);
      cells.push(cy * this.width + cx);
    }
    return cells;
  }

  private depositDisk(
    center: Vec2,
    radius: number,
    composition: Record<ElementId, number>,
    massToDeposit: number,
    temperatureK: number,
  ): void {
    const cells = this.diskCells(center, radius);
    const heatFactor = 1 - Math.exp(-this.physics.bodyHeatContactPerSecond * this.dt);
    for (const idx of cells) {
      const current = this.temperature[idx] ?? temperatureK;
      this.temperature[idx] = current + (temperatureK - current) * heatFactor;
    }
    if (massToDeposit <= 0) return;
    let totalComposition = 0;
    for (const id of ELEMENT_IDS) totalComposition += composition[id];
    if (totalComposition <= 0) return;
    const perCell = massToDeposit / cells.length;
    for (const id of ELEMENT_IDS) {
      const add = perCell * (composition[id] / totalComposition);
      if (add === 0) continue;
      const arr = this.amounts[id];
      for (const idx of cells) arr[idx] = (arr[idx] ?? 0) + add;
    }
  }

  private updateBodies(): void {
    const dt = this.dt;
    const survivors: SimBody[] = [];
    for (const body of this.simBodies) {
      body.ageMs += dt * 1000;
      body.position.x += body.velocity.x * dt;
      body.position.y += body.velocity.y * dt;

      const marginX = Math.min(body.radius, (this.width - 1) / 2);
      const marginY = Math.min(body.radius, (this.height - 1) / 2);
      let hitBoundary = false;
      if (body.position.x < marginX) {
        body.position.x = marginX;
        hitBoundary = true;
      } else if (body.position.x > this.width - 1 - marginX) {
        body.position.x = this.width - 1 - marginX;
        hitBoundary = true;
      }
      if (body.position.y < marginY) {
        body.position.y = marginY;
        hitBoundary = true;
      } else if (body.position.y > this.height - 1 - marginY) {
        body.position.y = this.height - 1 - marginY;
        hitBoundary = true;
      }

      const expired = body.ageMs >= body.lifetimeMs;
      if (hitBoundary || expired) {
        this.depositDisk(body.position, body.radius, body.composition, body.mass, body.temperatureK);
        body.mass = 0;
        body.composition = zeroRates();
        continue;
      }

      const shedFraction = Math.min(1, this.physics.trailShedPerSecond * dt);
      const shedMass = body.mass * shedFraction;
      this.depositDisk(body.position, body.radius, body.composition, shedMass, body.temperatureK);
      if (shedMass > 0) {
        const keep = 1 - shedFraction;
        for (const id of ELEMENT_IDS) body.composition[id] *= keep;
        body.mass -= shedMass;
        if (body.mass <= 1e-6) {
          body.mass = 0;
          body.composition = zeroRates();
          continue;
        }
      }
      body.radius = this.bodyRadius(body.mass, body.density);
      survivors.push(body);
    }
    this.simBodies = survivors;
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
  });
}
