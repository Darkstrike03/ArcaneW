import { z } from 'zod';
import { ELEMENT_IDS, ElementIdSchema, RUNE_KINDS, RUNE_NAMES } from './ids';
import type { ElementId, RuneName } from './ids';

export const ElementTailSpecSchema = z.object({
  followFactor: z.number().min(0),
  backFactor: z.number().min(0),
  verticalAccelCellsPerS2: z.number(),
  ttlMs: z.number().positive(),
});
export type ElementTailSpec = z.infer<typeof ElementTailSpecSchema>;

export const ElementSpecSchema = z.object({
  id: ElementIdSchema,
  color: z.string().min(1),
  baseTemperatureK: z.number().min(0),
  description: z.string().default(''),
  weight: z.number().positive(),
  attractedTo: ElementIdSchema,
  diffusionPerTick: z.number().min(0).max(0.25),
  tail: ElementTailSpecSchema,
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
  chaotic: z.boolean().default(false),
});
export type BiomeSpec = z.infer<typeof BiomeSpecSchema>;

export const WorldSpecSchema = z.object({
  version: z.literal(1),
  gravityCellsPerS2: z.number().min(0),
  magicule: z.object({
    minUnitPerElement: z.number().positive(),
    bindRatePerSecond: z.number().min(0),
    freeDrawWeight: z.number().min(0).max(1),
    attractionDriftPerSecond: z.number().min(0),
  }),
  buoyancy: z.object({
    thermalExpansionPerK: z.number().min(0),
    minEffectiveWeight: z.number().positive(),
    looseDragPerSecond: z.number().positive(),
    maxSettleSpeedCellsPerS: z.number().positive(),
  }),
  body: z.object({
    dragPerSecond: z.number().min(0),
    shedPerSecond: z.number().min(0),
    heatContactPerSecond: z.number().min(0),
    pixelsPerMassUnit: z.number().positive(),
  }),
  domain: z.object({
    controlAccelCellsPerS2: z.number().min(0),
  }),
  tail: z.object({
    dragPerSecond: z.number().min(0),
    depositPerSecond: z.number().min(0),
    maxSpeedCellsPerS: z.number().positive(),
    flickerCells: z.number().min(0),
  }),
  ambient: z.object({
    relaxPerSecond: z.number().min(0),
    temperatureRelaxPerSecond: z.number().min(0),
  }),
  thermal: z.object({
    diffusionPerTick: z.number().min(0).max(0.25),
  }),
});
export type WorldSpec = z.infer<typeof WorldSpecSchema>;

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
  world: WorldSpecSchema,
});

export interface Content {
  elements: Record<ElementId, ElementSpec>;
  biomes: Record<string, BiomeSpec>;
  runes: Record<RuneName, RuneMeta>;
  world: WorldSpec;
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
    for (const id of ELEMENT_IDS) {
      if (biome.mix[id] <= 0) {
        throw new ContentError(`Biome "${biome.id}" must contain every element (missing ${id})`);
      }
    }
    const minUnit = data.world.magicule.minUnitPerElement;
    if (!biome.chaotic) {
      for (const id of ELEMENT_IDS) {
        const ambient = biome.density * (biome.mix[id] / total);
        if (ambient < minUnit) {
          throw new ContentError(
            `Biome "${biome.id}" ambient ${id} concentration ${ambient} is below the magicule binding floor ${minUnit}`,
          );
        }
      }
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

  return { elements, biomes, runes, world: data.world };
}

export function normalizedMix(biome: BiomeSpec): Record<ElementId, number> {
  const total = ELEMENT_IDS.reduce((sum, id) => sum + biome.mix[id], 0);
  const mix = {} as Record<ElementId, number>;
  for (const id of ELEMENT_IDS) {
    mix[id] = biome.mix[id] / total;
  }
  return mix;
}
