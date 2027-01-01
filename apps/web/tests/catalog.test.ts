import { describe, expect, it } from 'vitest';
import { RUNE_REGISTRY } from '@arcane/core';
import { RUNE_NAMES } from '@arcane/schema';
import { content } from '../src/content';
import { KIND_ORDER, buildRuneCatalog, runeCatalog, runesByKind } from '../src/editor/catalog';

describe('rune catalog', () => {
  it('maps every rune to its core kind', () => {
    expect(Object.keys(runeCatalog).sort()).toEqual([...RUNE_NAMES].sort());
    for (const rune of RUNE_NAMES) {
      expect(content.runes[rune].kind).toBe(RUNE_REGISTRY[rune].kind);
      expect(runeCatalog[rune].kind).toBe(RUNE_REGISTRY[rune].kind);
      expect(runeCatalog[rune].params).toBe(RUNE_REGISTRY[rune].params);
    }
  });

  it('groups every rune into exactly one ordered palette group', () => {
    const grouped = KIND_ORDER.flatMap((kind) => runesByKind[kind].map((entry) => entry.id));
    expect(grouped.sort()).toEqual([...RUNE_NAMES].sort());
    expect(KIND_ORDER).toEqual(['source', 'flow', 'body', 'modifier', 'release']);
    for (const kind of KIND_ORDER) {
      expect(runesByKind[kind].length).toBeGreaterThan(0);
      for (const entry of runesByKind[kind]) expect(entry.kind).toBe(kind);
    }
  });

  it('carries placeholder display metadata from content', () => {
    for (const rune of RUNE_NAMES) {
      const entry = runeCatalog[rune];
      expect(entry.glyph).toBe(content.runes[rune].glyph);
      expect(entry.glyph.length).toBeGreaterThan(0);
      expect(entry.displayName).toBe(content.runes[rune].displayName);
      expect(entry.mtCost).toBe(content.runes[rune].mtCost);
    }
  });

  it('builds an equivalent catalog for any content source', () => {
    expect(buildRuneCatalog(content)).toEqual(runeCatalog);
  });
});
