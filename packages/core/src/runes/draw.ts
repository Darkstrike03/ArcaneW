import { BASE_DRAW_RADIUS, ELEMENT_IDS } from '@arcane/schema';
import type { ElementId } from '@arcane/schema';
import { makeFlow, numParam } from './helpers';
import type { RuneDefinition } from './types';

export const drawRune: RuneDefinition = {
  name: 'DRAW',
  kind: 'source',
  params: [{ name: 'r', type: 'number', required: false, default: BASE_DRAW_RADIUS, min: 1, max: 8 }],
  computeFlow(params, ctx) {
    const r = numParam(params, 'r');
    const rate = ctx.ambientDensity * (r / BASE_DRAW_RADIUS) ** 2;
    const rates = {} as Record<ElementId, number>;
    for (const id of ELEMENT_IDS) rates[id] = rate * ctx.mix[id];
    return { output: makeFlow(rates), mpPerSecond: 0, resonanceMpPerSecond: 0 };
  },
};
