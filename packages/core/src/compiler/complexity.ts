import { COMPLEXITY_DECIMALS, MT_CAST_COST_FACTOR } from '@arcane/schema';
import type { Content, IRStage } from '@arcane/schema';
import { roundTo } from '../util/round';

export function computeComplexity(stages: readonly IRStage[], content: Content): number {
  let total = 0;
  for (const stage of stages) {
    const meta = content.runes[stage.rune];
    total += meta.mtCost;
    for (const [paramName, value] of Object.entries(stage.params)) {
      const weight = meta.paramWeights[paramName] ?? 0;
      if (weight !== 0 && value.kind === 'number') {
        total += weight * value.value;
      }
    }
  }
  return roundTo(total, COMPLEXITY_DECIMALS);
}

export function castMtCostFromComplexity(complexity: number): number {
  return Math.ceil(complexity * MT_CAST_COST_FACTOR - 1e-9);
}
