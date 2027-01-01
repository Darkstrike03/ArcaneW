import type { SimCore } from '../state';

export function runDeposits(core: SimCore): void {
  if (core.pendingDeposits.length > 0) {
    const pending = core.pendingDeposits;
    core.pendingDeposits = [];
    for (const deposit of pending) {
      const cells = core.diskCells(deposit.center, deposit.radius);
      core.heatDisk(cells, deposit.temperatureK);
      core.addCompositionToCells(cells, deposit.composition, deposit.mass);
    }
  }
  core.stabilize();
}
