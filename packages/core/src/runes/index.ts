import type { RuneName } from '@arcane/schema';
import { attuneRune } from './attune';
import { condenseRune } from './condense';
import { drawRune } from './draw';
import { filterRune } from './filter';
import { heatRune } from './heat';
import { propelRune } from './propel';
import { releaseRune } from './release';
import { selfRune } from './self';
import { topupRune } from './topup';
import type { ParamSpec, RuneDefinition } from './types';

export * from './types';
export * from './helpers';

export const RUNE_REGISTRY: Record<RuneName, RuneDefinition> = {
  DRAW: drawRune,
  SELF: selfRune,
  FILTER: filterRune,
  ATTUNE: attuneRune,
  TOPUP: topupRune,
  CONDENSE: condenseRune,
  HEAT: heatRune,
  PROPEL: propelRune,
  RELEASE: releaseRune,
};

export function findRuneDefinition(name: string): RuneDefinition | undefined {
  const upper = name.toUpperCase();
  return (RUNE_REGISTRY as Record<string, RuneDefinition | undefined>)[upper];
}

export function findParamSpec(def: RuneDefinition, name: string): ParamSpec | undefined {
  const lower = name.toLowerCase();
  return def.params.find((spec) => spec.name === lower);
}
