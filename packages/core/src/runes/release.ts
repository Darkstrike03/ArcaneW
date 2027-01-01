import { DEFAULT_PROJECTILE_LIFE_MS } from '@arcane/schema';
import type { ProjectileEffect } from '@arcane/schema';
import { durationMsParam, formParam } from './helpers';
import type { RuneDefinition } from './types';

export const releaseRune: RuneDefinition = {
  name: 'RELEASE',
  kind: 'release',
  params: [
    { name: 'form', type: 'form', required: true },
    { name: 'life', type: 'duration', required: false, default: DEFAULT_PROJECTILE_LIFE_MS, minMs: 1, maxMs: 60000 },
  ],
  makeEffect(params, body, _ctx, origin) {
    const form = formParam(params, 'form');
    const lifetimeMs = durationMsParam(params, 'life');
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    const effect: ProjectileEffect = {
      kind: 'projectile',
      form,
      origin: { x: origin.x, y: origin.y },
      velocity: { x: body.velocity.x, y: body.velocity.y },
      speed,
      lifetimeMs,
      mass: body.mass,
      density: body.density,
      temperatureK: body.temperatureK,
      composition: { ...body.composition },
    };
    if (body.direction !== undefined) effect.direction = body.direction;
    return effect;
  },
};
