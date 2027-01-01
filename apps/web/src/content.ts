import { parseContent } from '@arcane/schema';
import biomes from '../../../content/biomes.json';
import elements from '../../../content/elements.json';
import runes from '../../../content/runes.json';
import world from '../../../content/world.json';
import fireballSource from '../../../content/spells/fireball.arcane?raw';

export const content = parseContent({ elements, biomes, runes, world });
export const BIOME_IDS = Object.keys(content.biomes);
export { fireballSource };
