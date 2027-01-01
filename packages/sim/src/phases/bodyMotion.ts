import { ELEMENT_IDS } from '@arcane/schema';
import { zeroRates } from '../state';
import type { SimCore } from '../state';
import type { SimBody } from '../types';

export function runBodyMotion(core: SimCore): void {
  const dt = core.dt;
  const gravity = core.world.gravityCellsPerS2;
  const drag = core.world.body.dragPerSecond;
  const controlAccel = core.world.domain.controlAccelCellsPerS2;
  const domainRadius = core.domainRadius;
  const survivors: SimBody[] = [];

  for (const body of core.bodies) {
    body.ageMs += dt * 1000;

    const dragAx = -drag * body.velocity.x;
    const dragAy = -drag * body.velocity.y;
    let controlAx = 0;
    let controlAy = 0;
    if (domainRadius > 0 && body.spawnSpeed > 0) {
      const dx = body.position.x - core.caster.x;
      const dy = body.position.y - core.caster.y;
      if (dx * dx + dy * dy <= domainRadius * domainRadius) {
        const sustainAx = -dragAx;
        const sustainAy = -gravity - dragAy;
        const magnitude = Math.hypot(sustainAx, sustainAy);
        if (magnitude > controlAccel && magnitude > 0) {
          const scale = controlAccel / magnitude;
          controlAx = sustainAx * scale;
          controlAy = sustainAy * scale;
        } else {
          controlAx = sustainAx;
          controlAy = sustainAy;
        }
      }
    }
    const ax = dragAx + controlAx;
    const ay = gravity + dragAy + controlAy;
    body.velocity.x += ax * dt;
    body.velocity.y += ay * dt;
    body.position.x += body.velocity.x * dt;
    body.position.y += body.velocity.y * dt;

    const marginX = Math.min(body.radius, (core.width - 1) / 2);
    const marginY = Math.min(body.radius, (core.height - 1) / 2);
    let hitBoundary = false;
    if (body.position.x < marginX) {
      body.position.x = marginX;
      hitBoundary = true;
    } else if (body.position.x > core.width - 1 - marginX) {
      body.position.x = core.width - 1 - marginX;
      hitBoundary = true;
    }
    if (body.position.y < marginY) {
      body.position.y = marginY;
      hitBoundary = true;
    } else if (body.position.y > core.height - 1 - marginY) {
      body.position.y = core.height - 1 - marginY;
      hitBoundary = true;
    }

    const expired = body.ageMs >= body.lifetimeMs;
    if (hitBoundary || expired) {
      core.pendingDeposits.push({
        center: { x: body.position.x, y: body.position.y },
        radius: body.radius,
        composition: { ...body.composition },
        mass: body.mass,
        temperatureK: body.temperatureK,
      });
      body.mass = 0;
      body.composition = zeroRates();
      continue;
    }

    const cells = core.diskCells(body.position, body.radius);
    core.heatDisk(cells, body.temperatureK);

    const shedFraction = Math.min(1, core.physics.trailShedPerSecond * dt);
    const shedMass = body.mass * shedFraction;
    if (shedMass > 0) {
      core.addCompositionToCells(cells, body.composition, shedMass);
      const keep = 1 - shedFraction;
      for (const id of ELEMENT_IDS) body.composition[id] *= keep;
      body.mass -= shedMass;
      if (body.mass <= 1e-6) {
        body.mass = 0;
        body.composition = zeroRates();
        continue;
      }
    }
    body.radius = core.bodyRadius(body.mass, body.density);
    survivors.push(body);
  }
  core.bodies = survivors;
}
