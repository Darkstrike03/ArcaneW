import type { Direction, ElementId, SpellForm } from './ids';
import type { RuntimeErrorCode } from './language';

export interface Vec2 {
  x: number;
  y: number;
}

export interface AmbientSample {
  density: number;
  mix: Record<ElementId, number>;
}

export interface ProjectileEffect {
  kind: 'projectile';
  form: SpellForm;
  origin: Vec2;
  velocity: Vec2;
  speed: number;
  direction?: Direction;
  lifetimeMs: number;
  mass: number;
  density: number;
  temperatureK: number;
  composition: Record<ElementId, number>;
}

export type SpellEffect = ProjectileEffect;

export interface WorldPort {
  sampleAmbient(radius: number): AmbientSample;
  emitEffect(effect: SpellEffect): void;
}

export interface BodySnapshot {
  mass: number;
  density: number;
  temperatureK: number;
  composition: Record<ElementId, number>;
  position: Vec2;
  velocity: Vec2;
  direction?: Direction;
}

export type TraceKind =
  | 'cast-start'
  | 'resonance'
  | 'tick'
  | 'body-formed'
  | 'modifier'
  | 'release'
  | 'error'
  | 'cast-end';

export interface TraceEvent {
  tick: number;
  timeSeconds: number;
  kind: TraceKind;
  message: string;
  data?: Record<string, number | string>;
}

export interface RuntimeError {
  code: RuntimeErrorCode;
  message: string;
  tick: number;
  timeSeconds: number;
  stageIndex?: number;
}

export interface CastResult {
  ok: boolean;
  spell: string;
  biome: string;
  complexity: number;
  castMtCost: number;
  ticks: number;
  durationSeconds: number;
  mpStart: number;
  mpSpent: number;
  mpRemaining: number;
  mtStart: number;
  mtSpent: number;
  mtRemaining: number;
  effects: SpellEffect[];
  body?: BodySnapshot;
  error?: RuntimeError;
  trace: TraceEvent[];
}
