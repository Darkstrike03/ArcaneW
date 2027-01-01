import { ATTUNE_EFFICIENCY } from '@arcane/schema';
import { elementParam, makeFlow, zeroRates } from './helpers';
import type { RuneDefinition } from './types';

export const attuneRune: RuneDefinition = {
  name: 'ATTUNE',
  kind: 'flow',
  params: [{ name: 'element', type: 'element', required: true }],
  computeFlow(params, _ctx, input) {
    const element = elementParam(params, 'element');
    const rates = zeroRates();
    rates[element] = input.total * ATTUNE_EFFICIENCY;
    return { output: makeFlow(rates), mpPerSecond: 0, resonanceMpPerSecond: 0 };
  },
};
