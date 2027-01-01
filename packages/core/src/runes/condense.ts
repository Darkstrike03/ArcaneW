import type { RuneDefinition } from './types';

export const condenseRune: RuneDefinition = {
  name: 'CONDENSE',
  kind: 'body',
  params: [
    { name: 'density', type: 'number', required: false, default: 3, min: 0.1, max: 10 },
    { name: 'mass', type: 'number', required: false, default: 10, min: 0.1, max: 1000 },
  ],
};
