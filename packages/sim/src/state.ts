import { DOMAIN_CELLS_PER_MT, ELEMENT_IDS } from '@arcane/schema';
import type { BiomeSpec, ElementId, ElementSpec, SpellEffect, Vec2, WorldSpec } from '@arcane/schema';
import type { PhysicsParams } from './constants';
import type { AmbientView, PendingDeposit, SimBody, TailParcel } from './types';

export function zeroRates(): Record<ElementId, number> {
  return { Air: 0, Water: 0, Fire: 0, Earth: 0 };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function makeElementArrays(size: number): Record<ElementId, Float32Array> {
  return {
    Air: new Float32Array(size),
    Water: new Float32Array(size),
    Fire: new Float32Array(size),
    Earth: new Float32Array(size),
  };
}

export interface SimCoreInit {
  width: number;
  height: number;
  dt: number;
  biome: BiomeSpec;
  elements: Record<ElementId, ElementSpec>;
  world: WorldSpec;
  physics: PhysicsParams;
  caster: Vec2;
  mt: number;
  ambient: AmbientView;
  ambientTarget: Record<ElementId, number>;
  ambientWeight: number;
}

export class SimCore {
  readonly width: number;
  readonly height: number;
  readonly dt: number;
  readonly biome: BiomeSpec;
  readonly elements: Record<ElementId, ElementSpec>;
  readonly world: WorldSpec;
  readonly physics: PhysicsParams;
  readonly caster: Vec2;
  mt: number;
  readonly ambient: AmbientView;
  readonly ambientTarget: Record<ElementId, number>;
  readonly ambientWeight: number;
  /** Stored canonical total mana: `total[e] = free[e] + bound[e]`. */
  readonly amounts: Record<ElementId, Float32Array>;
  readonly freePools: Record<ElementId, Float32Array>;
  readonly temperature: Float32Array;
  readonly tempScratch: Float32Array;
  readonly totalScratch: Record<ElementId, Float32Array>;
  readonly freeScratch: Record<ElementId, Float32Array>;
  private readonly totalsByElement: Float32Array[];
  private readonly freesByElement: Float32Array[];

  tick = 0;
  timeSeconds = 0;
  bodies: SimBody[] = [];
  tailParcels: TailParcel[] = [];
  pendingDeposits: PendingDeposit[] = [];
  nextBodyId = 1;
  nextTailId = 1;

  constructor(init: SimCoreInit) {
    this.width = init.width;
    this.height = init.height;
    this.dt = init.dt;
    this.biome = init.biome;
    this.elements = init.elements;
    this.world = init.world;
    this.physics = init.physics;
    this.caster = init.caster;
    this.mt = init.mt;
    this.ambient = init.ambient;
    this.ambientTarget = init.ambientTarget;
    this.ambientWeight = init.ambientWeight;

    const size = this.width * this.height;
    this.amounts = makeElementArrays(size);
    this.freePools = makeElementArrays(size);
    this.totalScratch = makeElementArrays(size);
    this.freeScratch = makeElementArrays(size);
    this.temperature = new Float32Array(size);
    this.tempScratch = new Float32Array(size);
    this.totalsByElement = ELEMENT_IDS.map((id) => this.amounts[id]);
    this.freesByElement = ELEMENT_IDS.map((id) => this.freePools[id]);
    this.reset();
  }

  get cellCount(): number {
    return this.width * this.height;
  }

  get domainRadius(): number {
    return DOMAIN_CELLS_PER_MT * this.mt;
  }

  reset(): void {
    const minUnit = this.world.magicule.minUnitPerElement;
    const bindable =
      !this.biome.chaotic && ELEMENT_IDS.every((id) => this.ambientTarget[id] >= minUnit);
    for (const id of ELEMENT_IDS) {
      const target = this.ambientTarget[id];
      this.amounts[id].fill(target);
      this.freePools[id].fill(bindable ? 0 : target);
    }
    this.temperature.fill(this.ambient.temperatureK);
    this.bodies = [];
    this.tailParcels = [];
    this.pendingDeposits = [];
    this.nextBodyId = 1;
    this.nextTailId = 1;
    this.tick = 0;
    this.timeSeconds = 0;
  }

  boundAmounts(): Record<ElementId, Float32Array> {
    const out = makeElementArrays(this.cellCount);
    for (const id of ELEMENT_IDS) {
      const totals = this.amounts[id];
      const free = this.freePools[id];
      const bound = out[id];
      for (let i = 0; i < totals.length; i += 1) {
        bound[i] = Math.max(0, (totals[i] ?? 0) - (free[i] ?? 0));
      }
    }
    return out;
  }

  bodyRadius(mass: number, density: number): number {
    const area = (Math.max(mass, 0) / Math.max(density, 0.01)) * this.physics.pixelsPerMassUnit;
    return Math.max(0.75, Math.sqrt(area / Math.PI));
  }

  spawnBody(effect: SpellEffect): SimBody {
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
    const velocity = { x: effect.velocity.x, y: velocityY === 0 ? 0 : velocityY };
    const body: SimBody = {
      id: this.nextBodyId,
      form: effect.form,
      position: {
        x: this.caster.x + effect.origin.x,
        y: this.caster.y - effect.origin.y,
      },
      velocity,
      spawnSpeed: Math.hypot(velocity.x, velocity.y),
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
    this.bodies.push(body);
    return body;
  }

  diskCells(center: Vec2, radius: number): number[] {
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

  heatDisk(cells: readonly number[], temperatureK: number): void {
    const heatFactor = 1 - Math.exp(-this.physics.bodyHeatContactPerSecond * this.dt);
    for (const idx of cells) {
      const current = this.temperature[idx] ?? temperatureK;
      this.temperature[idx] = current + (temperatureK - current) * heatFactor;
    }
  }

  addCompositionToCells(
    cells: readonly number[],
    composition: Record<ElementId, number>,
    massToDeposit: number,
  ): void {
    if (massToDeposit <= 0) return;
    let totalComposition = 0;
    for (const id of ELEMENT_IDS) totalComposition += composition[id];
    if (totalComposition <= 0) return;
    const perCell = massToDeposit / cells.length;
    for (const id of ELEMENT_IDS) {
      const add = perCell * (composition[id] / totalComposition);
      if (add === 0) continue;
      const totals = this.amounts[id];
      const free = this.freePools[id];
      for (const idx of cells) {
        totals[idx] = (totals[idx] ?? 0) + add;
        free[idx] = (free[idx] ?? 0) + add;
      }
    }
  }

  stabilize(): void {
    const minUnit = this.world.magicule.minUnitPerElement;
    const size = this.cellCount;
    const ta = this.totalsByElement[0]!;
    const tb = this.totalsByElement[1]!;
    const tc = this.totalsByElement[2]!;
    const td = this.totalsByElement[3]!;
    const fa = this.freesByElement[0]!;
    const fb = this.freesByElement[1]!;
    const fc = this.freesByElement[2]!;
    const fd = this.freesByElement[3]!;
    for (let i = 0; i < size; i += 1) {
      const totalA = ta[i]!;
      const totalB = tb[i]!;
      const totalC = tc[i]!;
      const totalD = td[i]!;
      let freeA = fa[i]!;
      let freeB = fb[i]!;
      let freeC = fc[i]!;
      let freeD = fd[i]!;
      let invalid = false;
      const boundA = totalA - freeA;
      if (boundA < 0) freeA = totalA;
      else if (boundA > 0 && boundA < minUnit) invalid = true;
      const boundB = totalB - freeB;
      if (boundB < 0) freeB = totalB;
      else if (boundB > 0 && boundB < minUnit) invalid = true;
      const boundC = totalC - freeC;
      if (boundC < 0) freeC = totalC;
      else if (boundC > 0 && boundC < minUnit) invalid = true;
      const boundD = totalD - freeD;
      if (boundD < 0) freeD = totalD;
      else if (boundD > 0 && boundD < minUnit) invalid = true;
      if (invalid) {
        fa[i] = totalA;
        fb[i] = totalB;
        fc[i] = totalC;
        fd[i] = totalD;
      } else {
        fa[i] = freeA;
        fb[i] = freeB;
        fc[i] = freeC;
        fd[i] = freeD;
      }
    }
  }
}
