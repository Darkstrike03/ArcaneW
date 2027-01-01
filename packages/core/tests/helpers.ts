import { normalizedMix, parseContent } from '@arcane/schema';
import type { AmbientSample, BiomeSpec, CastResult, Content, ElementId, SpellEffect, WorldPort } from '@arcane/schema';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import { compileSpell, runCast } from '../src';
import type { CastOptions } from '../src';

export const content: Content = parseContent({ elements, biomes, runes, world });

export class TestWorld implements WorldPort {
  readonly effects: SpellEffect[] = [];
  private readonly sample: AmbientSample;

  constructor(sample: AmbientSample) {
    this.sample = sample;
  }

  static forBiome(biome: BiomeSpec): TestWorld {
    return new TestWorld({ density: biome.density, mix: normalizedMix(biome) });
  }

  sampleAmbient(_radius: number): AmbientSample {
    return { density: this.sample.density, mix: { ...this.sample.mix } };
  }

  emitEffect(effect: SpellEffect): void {
    this.effects.push(effect);
  }
}

export function worldForBiome(biomeId: string): TestWorld {
  const biome = content.biomes[biomeId];
  if (!biome) throw new Error(`Unknown biome ${biomeId}`);
  return TestWorld.forBiome(biome);
}

export function zeroRates(): Record<ElementId, number> {
  return { Air: 0, Water: 0, Fire: 0, Earth: 0 };
}

export interface RunOptions {
  biomeId?: string;
  mp?: number;
  mt?: number;
  world?: TestWorld;
  maxTicks?: number;
}

export function compileAndRun(source: string, options: RunOptions = {}): { world: TestWorld; result: CastResult } {
  const compiled = compileSpell(source, { content });
  if (!compiled.ok || !compiled.spell) {
    throw new Error(`Compile failed: ${compiled.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')}`);
  }
  const biomeId = options.biomeId ?? 'hell';
  const world = options.world ?? worldForBiome(biomeId);
  const castOptions: CastOptions = {
    content,
    biomeId,
    mp: options.mp ?? 50,
    mt: options.mt ?? 100,
    world,
  };
  if (options.maxTicks !== undefined) castOptions.maxTicks = options.maxTicks;
  return { world, result: runCast(compiled.spell, castOptions) };
}

export const FIREBALL_SOURCE = `
word LAUNCH(mass, speed) =
  CONDENSE(density=3, mass=mass)
  |> HEAT(+200)
  |> PROPEL(AIM, speed=speed)
  |> RELEASE(projectile, life=3s)

spell Fireball =
  DRAW(r=4)
  |> FILTER(Fire)
  |> TOPUP(Fire, min=8)
  |> LAUNCH(mass=10, speed=12)
`;

export const ATTUNED_FIREBALL_SOURCE = `
spell AttunedFireball =
  DRAW(r=4)
  |> ATTUNE(Fire)
  |> TOPUP(Fire, min=8)
  |> CONDENSE(density=3, mass=10)
  |> HEAT(+200)
  |> PROPEL(AIM, speed=12)
  |> RELEASE(projectile, life=3s)
`;
