import type { ElementId } from '@arcane/schema';
import { clamp } from '../state';
import type { SimCore } from '../state';
import type { TailParcel } from '../types';

function addFreePool(core: SimCore, element: ElementId, cell: number, mass: number): void {
  if (!(mass > 0)) return;
  const totals = core.amounts[element];
  const free = core.freePools[element];
  totals[cell] = (totals[cell] ?? 0) + mass;
  free[cell] = (free[cell] ?? 0) + mass;
}

function contactHeat(core: SimCore, cell: number, temperatureK: number, factor: number): void {
  if (!(factor > 0)) return;
  const current = core.temperature[cell] ?? temperatureK;
  core.temperature[cell] = current + (temperatureK - current) * factor;
}

export function runTailMotion(core: SimCore): void {
  if (core.tailParcels.length === 0) return;
  const dt = core.dt;
  const gravity = core.world.gravityCellsPerS2;
  const drag = core.world.tail.dragPerSecond;
  const maxSpeed = core.world.tail.maxSpeedCellsPerS;
  const depositFraction = Math.min(1, core.world.tail.depositPerSecond * dt);
  const heatFactor = 1 - Math.exp(-core.physics.bodyHeatContactPerSecond * dt);
  const maxX = core.width - 1;
  const maxY = core.height - 1;
  const survivors: TailParcel[] = [];

  for (const parcel of core.tailParcels) {
    parcel.ageMs += dt * 1000;
    const tail = core.elements[parcel.element].tail;
    const ax = -drag * parcel.velocity.x;
    const ay = gravity + tail.verticalAccelCellsPerS2 - drag * parcel.velocity.y;
    parcel.velocity.x += ax * dt;
    parcel.velocity.y += ay * dt;
    parcel.position.x = clamp(parcel.position.x + parcel.velocity.x * dt, 0, maxX);
    parcel.position.y = clamp(parcel.position.y + parcel.velocity.y * dt, 0, maxY);
    const speed = Math.hypot(parcel.velocity.x, parcel.velocity.y);
    if (speed > maxSpeed) {
      const scale = maxSpeed / speed;
      parcel.velocity.x *= scale;
      parcel.velocity.y *= scale;
    }

    const cx = clamp(Math.floor(parcel.position.x), 0, maxX);
    const cy = clamp(Math.floor(parcel.position.y), 0, maxY);
    const cell = cy * core.width + cx;

    if (parcel.ageMs >= parcel.ttlMs) {
      addFreePool(core, parcel.element, cell, parcel.mass);
      contactHeat(core, cell, parcel.temperatureK, heatFactor);
      parcel.mass = 0;
      continue;
    }

    const deposit = depositFraction * parcel.mass;
    addFreePool(core, parcel.element, cell, deposit);
    parcel.mass = Math.max(0, parcel.mass - deposit);
    contactHeat(core, cell, parcel.temperatureK, heatFactor);
    if (parcel.mass <= 1e-6) {
      addFreePool(core, parcel.element, cell, parcel.mass);
      parcel.mass = 0;
      continue;
    }
    survivors.push(parcel);
  }
  core.tailParcels = survivors;
}
