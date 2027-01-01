import { ELEMENT_IDS, normalizedMix } from '@arcane/schema';
import type { AmbientSample, ElementId, SpellEffect, Vec2, WorldPort } from '@arcane/schema';
import type { Simulation } from './simulation';

export interface SimWorldOptions {
  /** Point sampled for ambient mana; defaults to the simulation's caster position. */
  castPoint?: Vec2;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class SimWorld implements WorldPort {
  private readonly sim: Simulation;
  private readonly castPoint: Vec2;

  constructor(sim: Simulation, options: SimWorldOptions = {}) {
    this.sim = sim;
    this.castPoint = options.castPoint ?? sim.caster;
  }

  sampleAmbient(radius: number): AmbientSample {
    const sim = this.sim;
    const r = Math.max(1, Math.round(radius));
    const cx = clamp(Math.round(this.castPoint.x), 0, sim.width - 1);
    const cy = clamp(Math.round(this.castPoint.y), 0, sim.height - 1);
    const freeDrawWeight = sim.world.magicule.freeDrawWeight;
    const sums: Record<ElementId, number> = { Air: 0, Water: 0, Fire: 0, Earth: 0 };
    let count = 0;
    const r2 = r * r;
    for (let dy = -r; dy <= r; dy += 1) {
      const y = cy + dy;
      if (y < 0 || y >= sim.height) continue;
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dy * dy > r2) continue;
        const x = cx + dx;
        if (x < 0 || x >= sim.width) continue;
        const idx = y * sim.width + x;
        for (const id of ELEMENT_IDS) {
          const total = sim.amounts[id][idx] ?? 0;
          const free = sim.freeAmounts[id][idx] ?? 0;
          const bound = Math.max(0, total - free);
          sums[id] += bound + freeDrawWeight * free;
        }
        count += 1;
      }
    }
    let total = 0;
    for (const id of ELEMENT_IDS) total += sums[id];
    if (count === 0 || total <= 1e-9) {
      return { density: sim.biome.density, mix: normalizedMix(sim.biome) };
    }
    const mix = { Air: 0, Water: 0, Fire: 0, Earth: 0 } as Record<ElementId, number>;
    for (const id of ELEMENT_IDS) mix[id] = sums[id] / total;
    return { density: total / count, mix };
  }

  emitEffect(effect: SpellEffect): void {
    this.sim.spawnEffect(effect);
  }
}
