import type {
  BiomeSpec,
  Direction,
  ElementId,
  ParamValue,
  RuneKind,
  RuneName,
  SpellEffect,
  Vec2,
} from '@arcane/schema';

export type ParamType = 'number' | 'duration' | 'element' | 'direction' | 'form';

export interface ParamSpec {
  name: string;
  type: ParamType;
  required?: boolean;
  default?: number | string;
  min?: number;
  max?: number;
  minMs?: number;
  maxMs?: number;
}

export interface FlowState {
  rates: Record<ElementId, number>;
  total: number;
}

export interface FlowContext {
  biome: BiomeSpec;
  mix: Record<ElementId, number>;
  ambientDensity: number;
}

export interface FlowResult {
  output: FlowState;
  mpPerSecond: number;
  resonanceMpPerSecond: number;
}

export interface BodyState {
  mass: number;
  density: number;
  temperatureK: number;
  composition: Record<ElementId, number>;
  position: Vec2;
  velocity: Vec2;
  direction?: Direction;
}

export interface BodyContext {
  contentBiome: BiomeSpec;
  origin: Vec2;
}

export interface RuneDefinition {
  name: RuneName;
  kind: RuneKind;
  params: ParamSpec[];
  computeFlow?(params: Record<string, ParamValue>, ctx: FlowContext, input: FlowState): FlowResult;
  applyToBody?(params: Record<string, ParamValue>, body: BodyState, ctx: BodyContext): Record<string, number | string> | void;
  makeEffect?(params: Record<string, ParamValue>, body: BodyState, ctx: BodyContext, origin: Vec2): SpellEffect;
}
