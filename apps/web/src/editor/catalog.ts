import { RUNE_REGISTRY } from '@arcane/core';
import type { ParamSpec } from '@arcane/core';
import { RUNE_KINDS, RUNE_NAMES } from '@arcane/schema';
import type { Content, RuneKind, RuneName } from '@arcane/schema';
import { content } from '../content';

export interface RuneCatalogEntry {
  id: RuneName;
  kind: RuneKind;
  glyph: string;
  displayName: string;
  description: string;
  mtCost: number;
  paramWeights: Record<string, number>;
  params: readonly ParamSpec[];
}

export const KIND_ORDER: readonly RuneKind[] = RUNE_KINDS;

export const KIND_LABELS: Record<RuneKind, string> = {
  source: 'Source',
  flow: 'Flow',
  body: 'Body',
  modifier: 'Modifier',
  release: 'Release',
};

export const KIND_RANK: Record<RuneKind, number> = {
  source: 0,
  flow: 1,
  body: 2,
  modifier: 3,
  release: 4,
};

export function buildRuneCatalog(source: Content): Record<RuneName, RuneCatalogEntry> {
  const catalog = {} as Record<RuneName, RuneCatalogEntry>;
  for (const id of RUNE_NAMES) {
    const meta = source.runes[id];
    const definition = RUNE_REGISTRY[id];
    catalog[id] = {
      id,
      kind: meta.kind,
      glyph: meta.glyph,
      displayName: meta.displayName,
      description: meta.description,
      mtCost: meta.mtCost,
      paramWeights: meta.paramWeights,
      params: definition.params,
    };
  }
  return catalog;
}

export const runeCatalog = buildRuneCatalog(content);

export const runesByKind: Record<RuneKind, readonly RuneCatalogEntry[]> = (() => {
  const groups = {} as Record<RuneKind, RuneCatalogEntry[]>;
  for (const kind of KIND_ORDER) groups[kind] = [];
  for (const id of RUNE_NAMES) {
    const entry = runeCatalog[id];
    groups[entry.kind].push(entry);
  }
  return groups;
})();
