import { parseContent } from '@arcane/schema';
import biomes from '../../../../content/biomes.json';
import elements from '../../../../content/elements.json';
import runes from '../../../../content/runes.json';
import fireballSource from '../../../../content/spells/fireball.arcane?raw';

export const content = parseContent({ elements, biomes, runes });
export const BIOME_IDS = Object.keys(content.biomes);
export { fireballSource };
