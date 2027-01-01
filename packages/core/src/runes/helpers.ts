import { ELEMENT_IDS } from '@arcane/schema';
import type { Direction, ElementId, ParamValue, Vec2 } from '@arcane/schema';
import type { FlowState } from './types';

export function zeroRates(): Record<ElementId, number> {
  const rates = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) rates[id] = 0;
  return rates;
}

export function makeFlow(rates: Record<ElementId, number>): FlowState {
  let total = 0;
  for (const id of ELEMENT_IDS) total += rates[id];
  return { rates, total };
}

export function zeroFlow(): FlowState {
  return { rates: zeroRates(), total: 0 };
}

export function numParam(params: Record<string, ParamValue>, name: string): number {
  const param = params[name];
  if (!param || param.kind !== 'number') {
    throw new Error(`Expected numeric parameter "${name}"`);
  }
  return param.value;
}

export function durationMsParam(params: Record<string, ParamValue>, name: string): number {
  const param = params[name];
  if (!param || param.kind !== 'duration') {
    throw new Error(`Expected duration parameter "${name}"`);
  }
  return param.ms;
}

export function elementParam(params: Record<string, ParamValue>, name: string): ElementId {
  const param = params[name];
  if (!param || param.kind !== 'element') {
    throw new Error(`Expected element parameter "${name}"`);
  }
  return param.value;
}

export function directionParam(params: Record<string, ParamValue>, name: string): Direction {
  const param = params[name];
  if (!param || param.kind !== 'direction') {
    throw new Error(`Expected direction parameter "${name}"`);
  }
  return param.value;
}

export function formParam(params: Record<string, ParamValue>, name: string): 'projectile' {
  const param = params[name];
  if (!param || param.kind !== 'form') {
    throw new Error(`Expected form parameter "${name}"`);
  }
  return param.value;
}

const DIRECTION_VECTORS: Record<Direction, Vec2> = {
  AIM: { x: 1, y: 0 },
  RIGHT: { x: 1, y: 0 },
  LEFT: { x: -1, y: 0 },
  UP: { x: 0, y: 1 },
  DOWN: { x: 0, y: -1 },
};

export function directionVector(direction: Direction): Vec2 {
  const vector = DIRECTION_VECTORS[direction];
  return { x: vector.x, y: vector.y };
}
