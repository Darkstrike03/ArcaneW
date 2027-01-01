import { directionParam, directionVector, numParam } from './helpers';
import type { RuneDefinition } from './types';

export const propelRune: RuneDefinition = {
  name: 'PROPEL',
  kind: 'modifier',
  params: [
    { name: 'direction', type: 'direction', required: true },
    { name: 'speed', type: 'number', required: true, min: 0.1, max: 100 },
  ],
  applyToBody(params, body) {
    const direction = directionParam(params, 'direction');
    const speed = numParam(params, 'speed');
    const unit = directionVector(direction);
    body.velocity = { x: unit.x * speed, y: unit.y * speed };
    body.direction = direction;
    return { direction, speed, vx: body.velocity.x, vy: body.velocity.y };
  },
};
