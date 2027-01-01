import type { ElementId } from '@arcane/schema';

export const DEFAULT_SIM_WIDTH = 160;
export const DEFAULT_SIM_HEIGHT = 90;

export interface PhysicsParams {
  /** Per-second relaxation of elemental mana toward the biome's ambient target. */
  ambientRelaxPerSecond: number;
  /** Temperature diffusion coefficient per tick (must stay <= 0.25 for stability). */
  thermalDiffusionPerTick: number;
  /** Per-second relaxation of temperature toward ambient temperature. */
  temperatureRelaxPerSecond: number;
  /** Elemental diffusion coefficient per tick for each element. */
  elementDiffusionPerTick: Record<ElementId, number>;
  /** Fraction of a body's mass shed into the grid per second. */
  trailShedPerSecond: number;
  /** Rate at which cells under a body move toward the body's temperature. */
  bodyHeatContactPerSecond: number;
  /** Pixel area per unit of mass / density for bodies. */
  pixelsPerMassUnit: number;
}

/** Test/fallback defaults mirroring `content/world.json` and `content/elements.json`. */
export const DEFAULT_PHYSICS: PhysicsParams = {
  ambientRelaxPerSecond: 0.25,
  thermalDiffusionPerTick: 0.12,
  temperatureRelaxPerSecond: 0.08,
  elementDiffusionPerTick: { Air: 0.06, Water: 0.03, Fire: 0.05, Earth: 0.015 },
  trailShedPerSecond: 0.12,
  bodyHeatContactPerSecond: 2.0,
  pixelsPerMassUnit: 12,
};
