import type { Direction, ElementId, SpellForm, Vec2 } from '@arcane/schema';

export interface SimBody {
  id: number;
  form: SpellForm;
  /** Position in grid cells (x right, y down). */
  position: Vec2;
  /** Velocity in grid cells per second. */
  velocity: Vec2;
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

export interface AmbientView {
  density: number;
  temperatureK: number;
  mix: Record<ElementId, number>;
}
