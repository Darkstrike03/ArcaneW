import type { Direction, ElementId, SpellForm, Vec2 } from '@arcane/schema';

export interface SimBody {
  id: number;
  form: SpellForm;
  /** Position in grid cells (x right, y down). */
  position: Vec2;
  /** Velocity in grid cells per second. */
  velocity: Vec2;
  /** Magnitude of the spawn velocity; propulsion indicator for domain control. */
  spawnSpeed: number;
  mass: number;
  initialMass: number;
  density: number;
  temperatureK: number;
  composition: Record<ElementId, number>;
  lifetimeMs: number;
  ageMs: number;
  radius: number;
  direction?: Direction;
}

export interface TailParcel {
  id: number;
  element: ElementId;
  mass: number;
  /** Position in grid cells (x right, y down). */
  position: Vec2;
  /** Velocity in grid cells per second. */
  velocity: Vec2;
  temperatureK: number;
  ageMs: number;
  ttlMs: number;
}

export interface PendingDeposit {
  center: Vec2;
  radius: number;
  composition: Record<ElementId, number>;
  mass: number;
  temperatureK: number;
}

export interface AmbientView {
  density: number;
  temperatureK: number;
  mix: Record<ElementId, number>;
}
