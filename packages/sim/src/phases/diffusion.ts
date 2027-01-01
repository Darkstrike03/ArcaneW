import { ELEMENT_IDS } from '@arcane/schema';
import type { SimCore } from '../state';

function diffuseField(
  src: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  k: number,
): void {
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const upRow = (y > 0 ? y - 1 : y) * width;
    const downRow = (y < height - 1 ? y + 1 : y) * width;
    for (let x = 0; x < width; x += 1) {
      const i = row + x;
      const left = row + (x > 0 ? x - 1 : x);
      const right = row + (x < width - 1 ? x + 1 : x);
      const v = src[i] ?? 0;
      const neighbors = (src[left] ?? v) + (src[right] ?? v) + (src[upRow + x] ?? v) + (src[downRow + x] ?? v);
      dst[i] = v + k * (neighbors - 4 * v);
    }
  }
  src.set(dst);
}

export function runDiffusion(core: SimCore): void {
  const thermal = core.physics.thermalDiffusionPerTick;
  if (thermal > 0) {
    diffuseField(core.temperature, core.tempScratch, core.width, core.height, thermal);
  }
  for (const id of ELEMENT_IDS) {
    const k = core.physics.elementDiffusionPerTick[id];
    if (k <= 0) continue;
    diffuseField(core.amounts[id], core.totalScratch[id], core.width, core.height, k);
    diffuseField(core.freePools[id], core.freeScratch[id], core.width, core.height, k);
  }
  core.stabilize();
}
