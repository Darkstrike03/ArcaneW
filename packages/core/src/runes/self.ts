import { SELF_MP_PER_UNIT, SELF_RATE } from '@arcane/schema';
import { elementParam, makeFlow, zeroRates } from './helpers';
import type { RuneDefinition } from './types';

export const selfRune: RuneDefinition = {
  name: 'SELF',
  kind: 'source',
  params: [{ name: 'element', type: 'element', required: true }],
  computeFlow(params) {
    const element = elementParam(params, 'element');
    const rates = zeroRates();
    rates[element] = SELF_RATE;
    return {
      output: makeFlow(rates),
      mpPerSecond: SELF_RATE * SELF_MP_PER_UNIT,
      resonanceMpPerSecond: 0,
    };
  },
};
