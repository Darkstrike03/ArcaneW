import { describe, expect, it } from 'vitest';
import elements from '../../../content/elements.json';
import biomes from '../../../content/biomes.json';
import runes from '../../../content/runes.json';
import { ContentError, normalizedMix, parseContent } from '../src';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function rawContent() {
  return {
    elements: clone(elements),
    biomes: clone(biomes),
    runes: clone(runes),
  };
}

describe('parseContent', () => {
  it('parses the shipped content files', () => {
    const content = parseContent(rawContent());
    expect(Object.keys(content.elements).sort()).toEqual(['Air', 'Earth', 'Fire', 'Water']);
    expect(Object.keys(content.biomes).sort()).toEqual(['hell', 'ice', 'temperate']);
    expect(Object.keys(content.runes)).toHaveLength(9);
    expect(content.biomes['hell']?.density).toBe(10);
    expect(content.elements.Fire.baseTemperatureK).toBe(700);
    expect(content.runes.DRAW.paramWeights).toEqual({ r: 0.5 });
    expect(content.runes.DRAW.kind).toBe('source');
    expect(content.runes.CONDENSE.kind).toBe('body');
    expect(content.runes.RELEASE.kind).toBe('release');
  });

  it('normalizes biome mixes to fractions summing to 1', () => {
    const content = parseContent(rawContent());
    const ice = content.biomes['ice'];
    if (!ice) throw new Error('missing ice biome');
    const mix = normalizedMix(ice);
    expect(mix.Fire).toBeCloseTo(0.02, 10);
    expect(mix.Water).toBeCloseTo(0.5, 10);
    expect(mix.Air + mix.Water + mix.Fire + mix.Earth).toBeCloseTo(1, 10);
  });

  it('rejects duplicate element ids', () => {
    const raw = rawContent();
    raw.elements.elements.push(clone(raw.elements.elements[0] as (typeof raw.elements.elements)[number]));
    expect(() => parseContent(raw)).toThrowError(ContentError);
    expect(() => parseContent(raw)).toThrowError(/Duplicate element id "Air"/);
  });

  it('rejects a biome with an empty mix', () => {
    const raw = rawContent();
    const biome = raw.biomes.biomes[0] as (typeof raw.biomes.biomes)[number];
    biome.mix = { Air: 0, Water: 0, Fire: 0, Earth: 0 };
    expect(() => parseContent(raw)).toThrowError(/empty elemental mix/);
  });

  it('rejects missing rune metadata', () => {
    const raw = rawContent();
    raw.runes.runes = raw.runes.runes.filter((rune: { id: string }) => rune.id !== 'RELEASE');
    expect(() => parseContent(raw)).toThrowError(/Missing rune metadata for "RELEASE"/);
  });

  it('rejects invalid schema shapes', () => {
    const raw = rawContent();
    const biome = raw.biomes.biomes[0] as (typeof raw.biomes.biomes)[number];
    biome.density = -1;
    expect(() => parseContent(raw)).toThrowError(ContentError);
    expect(() => parseContent(raw)).toThrowError(/Invalid content/);
  });

  it('rejects a rune without a valid kind', () => {
    const raw = rawContent();
    const rune = raw.runes.runes[0] as Record<string, unknown>;
    rune.kind = 'summon';
    expect(() => parseContent(raw)).toThrowError(/Invalid content/);
  });
});
