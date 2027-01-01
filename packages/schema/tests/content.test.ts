import { describe, expect, it } from 'vitest';
import elements from '../../../content/elements.json';
import biomes from '../../../content/biomes.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { ContentError, normalizedMix, parseContent } from '../src';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function rawContent() {
  return {
    elements: clone(elements),
    biomes: clone(biomes),
    runes: clone(runes),
    world: clone(world),
  };
}

describe('parseContent', () => {
  it('parses the shipped content files', () => {
    const content = parseContent(rawContent());
    expect(Object.keys(content.elements).sort()).toEqual(['Air', 'Earth', 'Fire', 'Water']);
    expect(Object.keys(content.biomes).sort()).toEqual(['chaos', 'hell', 'ice', 'temperate']);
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

  it('parses world constants, element laws, and biome chaos defaults', () => {
    const content = parseContent(rawContent());
    expect(content.world.gravityCellsPerS2).toBe(9.8);
    expect(content.world.magicule).toEqual({
      minUnitPerElement: 0.1,
      bindRatePerSecond: 0.5,
      freeDrawWeight: 0.5,
      attractionDriftPerSecond: 0.35,
    });
    expect(content.world.body.pixelsPerMassUnit).toBe(12);
    expect(content.world.ambient.relaxPerSecond).toBe(0.25);
    expect(content.world.thermal.diffusionPerTick).toBe(0.12);
    expect(content.elements.Air.weight).toBe(0.25);
    expect(content.elements.Water.weight).toBe(1.0);
    expect(content.elements.Fire.weight).toBe(0.75);
    expect(content.elements.Earth.weight).toBe(2.0);
    expect(content.elements.Air.attractedTo).toBe('Fire');
    expect(content.elements.Water.attractedTo).toBe('Air');
    expect(content.elements.Earth.attractedTo).toBe('Water');
    expect(content.elements.Fire.attractedTo).toBe('Earth');
    expect(content.elements.Air.diffusionPerTick).toBe(0.06);
    expect(content.elements.Fire.tail).toEqual({
      followFactor: 0,
      backFactor: 0.35,
      verticalAccelCellsPerS2: -16,
      ttlMs: 1000,
    });
    expect(content.biomes['chaos']?.chaotic).toBe(true);
    expect(content.biomes['chaos']?.density).toBe(10);
    const chaosMix = normalizedMix(content.biomes['chaos'] ?? content.biomes['temperate']!);
    for (const id of ['Air', 'Water', 'Fire', 'Earth'] as const) {
      expect(chaosMix[id]).toBeGreaterThan(0);
    }
    for (const biomeId of ['hell', 'temperate', 'ice']) {
      expect(content.biomes[biomeId]?.chaotic).toBe(false);
    }
  });

  it('derives the documented ambient weights from element weights', () => {
    const content = parseContent(rawContent());
    const ambientWeight = (biomeId: string): number => {
      const biome = content.biomes[biomeId];
      if (!biome) throw new Error(`missing biome ${biomeId}`);
      const mix = normalizedMix(biome);
      return Object.entries(mix).reduce(
        (sum, [id, share]) => sum + share * content.elements[id as 'Air' | 'Water' | 'Fire' | 'Earth'].weight,
        0,
      );
    };
    expect(ambientWeight('hell')).toBeCloseTo(0.8225, 10);
    expect(ambientWeight('temperate')).toBeCloseTo(0.975, 10);
    expect(ambientWeight('ice')).toBeCloseTo(1.125, 10);
    expect(ambientWeight('chaos')).toBeCloseTo(1.0, 10);
  });

  it('rejects a biome missing an element', () => {
    const raw = rawContent();
    const biome = raw.biomes.biomes[0] as (typeof raw.biomes.biomes)[number];
    biome.mix.Fire = 0;
    expect(() => parseContent(raw)).toThrowError(/must contain every element \(missing Fire\)/);
  });

  it('rejects a non-chaotic biome below the magicule binding floor', () => {
    const raw = rawContent();
    const biome = raw.biomes.biomes[0] as (typeof raw.biomes.biomes)[number];
    biome.density = 0.4;
    expect(() => parseContent(raw)).toThrowError(/below the magicule binding floor/);
  });

  it('accepts a chaotic biome below the floor when all four elements are present', () => {
    type RawBiome = (typeof biomes.biomes)[number];
    const chaoticBiome = {
      id: 'wild',
      name: 'Wild',
      density: 0.3,
      mix: { Air: 1, Water: 1, Fire: 1, Earth: 1 },
      chaotic: true,
    } as unknown as RawBiome;
    const raw = rawContent();
    raw.biomes.biomes.push(chaoticBiome);
    const content = parseContent(raw);
    expect(content.biomes['wild']?.chaotic).toBe(true);
    expect(content.biomes['wild']?.density).toBe(0.3);

    const nonChaotic = rawContent();
    nonChaotic.biomes.biomes.push({ ...chaoticBiome, chaotic: false } as unknown as RawBiome);
    expect(() => parseContent(nonChaotic)).toThrowError(/below the magicule binding floor/);
  });

  it('rejects a missing or invalid world spec', () => {
    const missing = rawContent() as Record<string, unknown>;
    delete missing.world;
    expect(() => parseContent(missing)).toThrowError(/Invalid content/);

    const badVersion = rawContent();
    (badVersion.world as { version: number }).version = 2;
    expect(() => parseContent(badVersion)).toThrowError(/Invalid content/);

    const negativeGravity = rawContent();
    negativeGravity.world.gravityCellsPerS2 = -1;
    expect(() => parseContent(negativeGravity)).toThrowError(/Invalid content/);
  });
});
