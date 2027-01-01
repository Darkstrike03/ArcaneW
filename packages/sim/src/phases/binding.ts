import { ELEMENT_IDS } from '@arcane/schema';
import type { SimCore } from '../state';

export function runBinding(core: SimCore): void {
  const { minUnitPerElement, bindRatePerSecond } = core.world.magicule;
  const fraction = Math.min(1, bindRatePerSecond * core.dt);
  if (!core.biome.chaotic && fraction > 0) {
    const size = core.cellCount;
    for (let i = 0; i < size; i += 1) {
      let bindable = true;
      for (const id of ELEMENT_IDS) {
        if ((core.freePools[id][i] ?? 0) < minUnitPerElement) {
          bindable = false;
          break;
        }
      }
      if (!bindable) continue;
      for (const id of ELEMENT_IDS) {
        const free = core.freePools[id];
        const current = free[i] ?? 0;
        free[i] = current - current * fraction;
      }
    }
  }
  core.stabilize();
}
