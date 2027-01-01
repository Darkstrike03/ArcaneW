import { z } from 'zod';
import { ELEMENT_IDS, ElementIdSchema, RUNE_KINDS, RUNE_NAMES } from './ids';
import type { ElementId, RuneName } from './ids';

export const ElementSpecSchema = z.object({
  id: ElementIdSchema,
  color: z.string().min(1),
  baseTemperatureK: z.number().min(0),
  description: z.string().default(''),
});
export type ElementSpec = z.infer<typeof ElementSpecSchema>;

const BiomeMixSchema = z.object({
  Air: z.number().min(0),
  Water: z.number().min(0),
  Fire: z.number().min(0),
  Earth: z.number().min(0),
});

export const BiomeSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  density: z.number().positive(),
  mix: BiomeMixSchema,
});
export type BiomeSpec = z.infer<typeof BiomeSpecSchema>;

export const RuneMetaSchema = z.object({
  id: z.enum(RUNE_NAMES),
  kind: z.enum(RUNE_KINDS),
  glyph: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().default(''),
  mtCost: z.number().min(0),
  paramWeights: z.record(z.string(), z.number()).default({}),
});
export type RuneMeta = z.infer<typeof RuneMetaSchema>;

const RawContentSchema = z.object({
  elements: z.object({ version: z.literal(1), elements: z.array(ElementSpecSchema).min(1) }),
  biomes: z.object({ version: z.literal(1), biomes: z.array(BiomeSpecSchema).min(1) }),
  runes: z.object({ version: z.literal(1), runes: z.array(RuneMetaSchema).min(1) }),
});

export interface Content {
  elements: Record<ElementId, ElementSpec>;
  biomes: Record<string, BiomeSpec>;
  runes: Record<RuneName, RuneMeta>;
}

export class ContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentError';
  }
}

function issuesToLines(error: z.ZodError): string {
  return error.issues
    .map((issue) => `  - ${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`)
    .join('\n');
}

export function parseContent(raw: unknown): Content {
  const result = RawContentSchema.safeParse(raw);
  if (!result.success) {
    throw new ContentError(`Invalid content:\n${issuesToLines(result.error)}`);
  }
  const data = result.data;

  const elements = {} as Record<ElementId, ElementSpec>;
  for (const element of data.elements.elements) {
    if (elements[element.id]) {
      throw new ContentError(`Duplicate element id "${element.id}"`);
    }
    elements[element.id] = element;
  }
  for (const id of ELEMENT_IDS) {
    if (!elements[id]) {
      throw new ContentError(`Missing element definition for "${id}"`);
    }
  }

  const biomes: Record<string, BiomeSpec> = {};
  for (const biome of data.biomes.biomes) {
    if (biomes[biome.id]) {
      throw new ContentError(`Duplicate biome id "${biome.id}"`);
    }
    const total = ELEMENT_IDS.reduce((sum, id) => sum + biome.mix[id], 0);
    if (total <= 0) {
      throw new ContentError(`Biome "${biome.id}" has an empty elemental mix`);
    }
    biomes[biome.id] = biome;
  }

  const runes = {} as Record<RuneName, RuneMeta>;
  for (const rune of data.runes.runes) {
    if (runes[rune.id]) {
      throw new ContentError(`Duplicate rune metadata for "${rune.id}"`);
    }
    runes[rune.id] = rune;
  }
  for (const id of RUNE_NAMES) {
    if (!runes[id]) {
      throw new ContentError(`Missing rune metadata for "${id}"`);
    }
  }

  return { elements, biomes, runes };
}

export function normalizedMix(biome: BiomeSpec): Record<ElementId, number> {
  const total = ELEMENT_IDS.reduce((sum, id) => sum + biome.mix[id], 0);
  const mix = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) {
    mix[id] = biome.mix[id] / total;
  }
  return mix;
}
