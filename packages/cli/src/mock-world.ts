import { ELEMENT_IDS, normalizedMix } from '@arcane/schema';
import type { AmbientSample, BiomeSpec, ElementId, SpellEffect, WorldPort } from '@arcane/schema';

export class MockWorld implements WorldPort {
  readonly effects: SpellEffect[] = [];
  private readonly mix: Record<ElementId, number>;

  constructor(private readonly biome: BiomeSpec | undefined) {
    if (biome) {
      this.mix = normalizedMix(biome);
    } else {
      this.mix = { Air: 0, Water: 0, Fire: 0, Earth: 0 };
      for (const id of ELEMENT_IDS) this.mix[id] = 0;
    }
  }

  sampleAmbient(_radius: number): AmbientSample {
    if (!this.biome) throw new Error('MockWorld has no biome');
    return { density: this.biome.density, mix: { ...this.mix } };
  }

  emitEffect(effect: SpellEffect): void {
    this.effects.push(effect);
  }
}
