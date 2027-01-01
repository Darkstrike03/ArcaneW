import { ELEMENT_IDS, TOPUP_MP_PER_UNIT } from '@arcane/schema';
import { elementParam, makeFlow, numParam, zeroRates } from './helpers';
import type { RuneDefinition } from './types';

export const topupRune: RuneDefinition = {
  name: 'TOPUP',
  kind: 'flow',
  params: [
    { name: 'element', type: 'element', required: true },
    { name: 'min', type: 'number', required: true, min: 0, max: 1000 },
  ],
  computeFlow(params, _ctx, input) {
    const element = elementParam(params, 'element');
    const min = numParam(params, 'min');
    const current = input.rates[element];
    const deficit = Math.max(0, min - current);
    const rates = zeroRates();
    for (const id of ELEMENT_IDS) rates[id] = input.rates[id];
    rates[element] = current + deficit;
    const mpPerSecond = deficit * TOPUP_MP_PER_UNIT;
    return {
      output: makeFlow(rates),
      mpPerSecond,
      resonanceMpPerSecond: mpPerSecond,
    };
  },
};
