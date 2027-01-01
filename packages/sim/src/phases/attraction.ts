import { ELEMENT_IDS } from '@arcane/schema';
import type { SimCore } from '../state';

export function runAttraction(core: SimCore): void {
  const drift = Math.min(1, core.world.magicule.attractionDriftPerSecond * core.dt);
  if (!(drift > 0)) return;
  const { width, height } = core;

  for (const id of ELEMENT_IDS) {
    const attractor = core.elements[id].attractedTo;
    const attractorTotals = core.amounts[attractor];
    const free = core.freePools[id];
    const delta = core.totalScratch[id];
    delta.fill(0);

    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        const idx = row + x;
        const freeHere = free[idx] ?? 0;
        if (freeHere <= 0) continue;
        const here = attractorTotals[idx] ?? 0;
        const wLeft = x > 0 ? Math.max(0, (attractorTotals[idx - 1] ?? 0) - here) : 0;
        const wRight = x < width - 1 ? Math.max(0, (attractorTotals[idx + 1] ?? 0) - here) : 0;
        const wUp = y > 0 ? Math.max(0, (attractorTotals[idx - width] ?? 0) - here) : 0;
        const wDown = y < height - 1 ? Math.max(0, (attractorTotals[idx + width] ?? 0) - here) : 0;
        const weightSum = wLeft + wRight + wUp + wDown;
        if (weightSum <= 0) continue;

        const moved = drift * freeHere;
        delta[idx] = (delta[idx] ?? 0) - moved;
        const unit = moved / weightSum;
        if (wLeft > 0) delta[idx - 1] = (delta[idx - 1] ?? 0) + unit * wLeft;
        if (wRight > 0) delta[idx + 1] = (delta[idx + 1] ?? 0) + unit * wRight;
        if (wUp > 0) delta[idx - width] = (delta[idx - width] ?? 0) + unit * wUp;
        if (wDown > 0) delta[idx + width] = (delta[idx + width] ?? 0) + unit * wDown;
      }
    }
  }

  for (const id of ELEMENT_IDS) {
    const totals = core.amounts[id];
    const free = core.freePools[id];
    const delta = core.totalScratch[id];
    for (let i = 0; i < totals.length; i += 1) {
      const shift = delta[i] ?? 0;
      if (shift === 0) continue;
      totals[i] = (totals[i] ?? 0) + shift;
      free[i] = (free[i] ?? 0) + shift;
    }
  }
}
