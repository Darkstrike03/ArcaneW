import { ELEMENT_IDS } from '@arcane/schema';
import type { SimCore } from '../state';

export function runAmbient(core: SimCore): void {
  const rate = Math.min(1, core.physics.ambientRelaxPerSecond * core.dt);
  if (rate > 0) {
    for (const id of ELEMENT_IDS) {
      const totals = core.amounts[id];
      const free = core.freePools[id];
      const target = core.ambientTarget[id];
      for (let i = 0; i < totals.length; i += 1) {
        const total = totals[i] ?? 0;
        const delta = target - total;
        if (delta > 0) {
          const add = delta * rate;
          totals[i] = total + add;
          free[i] = (free[i] ?? 0) + add;
        } else if (delta < 0) {
          const currentFree = free[i] ?? 0;
          const bound = Math.max(0, total - currentFree);
          const remove = Math.min(total, -delta * rate);
          const fromBound = Math.min(bound, remove);
          const fromFree = remove - fromBound;
          totals[i] = total - remove;
          if (fromFree > 0) free[i] = Math.max(0, currentFree - fromFree);
        }
      }
    }
  }

  const tempRate = Math.min(1, core.physics.temperatureRelaxPerSecond * core.dt);
  if (tempRate > 0) {
    const temp = core.temperature;
    const targetTemp = core.ambient.temperatureK;
    for (let i = 0; i < temp.length; i += 1) {
      const v = temp[i] ?? 0;
      temp[i] = v + (targetTemp - v) * tempRate;
    }
  }

  core.stabilize();
}
