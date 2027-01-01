import { numParam } from './helpers';
import type { RuneDefinition } from './types';

export const heatRune: RuneDefinition = {
  name: 'HEAT',
  kind: 'modifier',
  params: [{ name: 'delta', type: 'number', required: true, min: -10000, max: 10000 }],
  applyToBody(params, body) {
    const delta = numParam(params, 'delta');
    body.temperatureK = Math.max(0, body.temperatureK + delta);
    return { delta, temperatureK: body.temperatureK };
  },
};
