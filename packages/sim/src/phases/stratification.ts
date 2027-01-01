import { ELEMENT_IDS } from '@arcane/schema';
import type { SimCore } from '../state';

export function runStratification(core: SimCore): void {
  const dt = core.dt;
  const width = core.width;
  const height = core.height;
  const ids = ELEMENT_IDS;
  const count = ids.length;
  const amounts: Float32Array[] = [];
  const freePools: Float32Array[] = [];
  const weights: number[] = [];
  const boundDelta: Float32Array[] = [];
  const freeDelta: Float32Array[] = [];
  for (const id of ids) {
    amounts.push(core.amounts[id]);
    freePools.push(core.freePools[id]);
    weights.push(core.elements[id].weight);
    const bd = core.totalScratch[id];
    const fd = core.freeScratch[id];
    bd.fill(0);
    fd.fill(0);
    boundDelta.push(bd);
    freeDelta.push(fd);
  }

  const temperature = core.temperature;
  const ambientT = core.ambient.temperatureK;
  const { thermalExpansionPerK, minEffectiveWeight, looseDragPerSecond, maxSettleSpeedCellsPerS } =
    core.world.buoyancy;
  const speedScale = core.world.gravityCellsPerS2 / looseDragPerSecond;
  const ambientWeight = core.ambientWeight;
  const bounds = new Float64Array(count);
  let movedAny = false;

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    const hasUp = y > 0;
    const hasDown = y < height - 1;
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + x;
      const cellTemp = temperature[idx] ?? ambientT;
      const deltaT = cellTemp > ambientT ? cellTemp - ambientT : 0;
      const heatFactor = 1 - thermalExpansionPerK * deltaT;

      let boundMass = 0;
      let weightedSum = 0;
      for (let k = 0; k < count; k += 1) {
        let bound = (amounts[k]?.[idx] ?? 0) - (freePools[k]?.[idx] ?? 0);
        if (bound < 0) bound = 0;
        bounds[k] = bound;
        if (bound > 0) {
          boundMass += bound;
          weightedSum += bound * (weights[k] ?? 0);
        }
      }
      if (boundMass > 0) {
        let effective = (weightedSum / boundMass) * heatFactor;
        if (effective < minEffectiveWeight) effective = minEffectiveWeight;
        let speed = speedScale * (1 - ambientWeight / effective);
        if (speed > maxSettleSpeedCellsPerS) speed = maxSettleSpeedCellsPerS;
        else if (speed < -maxSettleSpeedCellsPerS) speed = -maxSettleSpeedCellsPerS;
        if (speed !== 0) {
          const target = speed > 0 ? (hasDown ? idx + width : -1) : hasUp ? idx - width : -1;
          if (target >= 0) {
            let fraction = Math.abs(speed) * dt;
            if (fraction > 1) fraction = 1;
            if (fraction > 0) movedAny = true;
            for (let k = 0; k < count; k += 1) {
              const bound = bounds[k] ?? 0;
              if (bound <= 0) continue;
              const moved = bound * fraction;
              const bd = boundDelta[k]!;
              bd[idx] = (bd[idx] ?? 0) - moved;
              bd[target] = (bd[target] ?? 0) + moved;
            }
          }
        }
      }

      for (let k = 0; k < count; k += 1) {
        const free = freePools[k]?.[idx] ?? 0;
        if (free <= 0) continue;
        let effective = (weights[k] ?? 0) * heatFactor;
        if (effective < minEffectiveWeight) effective = minEffectiveWeight;
        let speed = speedScale * (1 - ambientWeight / effective);
        if (speed > maxSettleSpeedCellsPerS) speed = maxSettleSpeedCellsPerS;
        else if (speed < -maxSettleSpeedCellsPerS) speed = -maxSettleSpeedCellsPerS;
        if (speed === 0) continue;
        const target = speed > 0 ? (hasDown ? idx + width : -1) : hasUp ? idx - width : -1;
        if (target < 0) continue;
        let fraction = Math.abs(speed) * dt;
        if (fraction > 1) fraction = 1;
        if (fraction > 0) movedAny = true;
        const moved = free * fraction;
        const fd = freeDelta[k]!;
        fd[idx] = (fd[idx] ?? 0) - moved;
        fd[target] = (fd[target] ?? 0) + moved;
      }
    }
  }

  if (!movedAny) return;

  for (let k = 0; k < count; k += 1) {
    const totals = amounts[k]!;
    const free = freePools[k]!;
    const bd = boundDelta[k]!;
    const fd = freeDelta[k]!;
    for (let i = 0; i < totals.length; i += 1) {
      const boundShift = bd[i] ?? 0;
      const freeShift = fd[i] ?? 0;
      if (boundShift === 0 && freeShift === 0) continue;
      totals[i] = (totals[i] ?? 0) + boundShift + freeShift;
      if (freeShift !== 0) free[i] = (free[i] ?? 0) + freeShift;
    }
  }
  core.stabilize();
}
