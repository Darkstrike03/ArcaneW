import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ContentError, parseContent } from '@arcane/schema';
import type { Content } from '@arcane/schema';

function readJson(contentDir: string, fileName: string): unknown {
  const path = join(contentDir, fileName);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new ContentError(`Cannot read content file "${path}": ${(error as Error).message}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ContentError(`Invalid JSON in "${path}": ${(error as Error).message}`);
  }
}

export function loadContent(contentDir: string): Content {
  return parseContent({
    elements: readJson(contentDir, 'elements.json'),
    biomes: readJson(contentDir, 'biomes.json'),
    runes: readJson(contentDir, 'runes.json'),
    world: readJson(contentDir, 'world.json'),
  });
}
