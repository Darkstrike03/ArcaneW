import { compileSpell } from '@arcane/core';
import { SpellbookSchema } from '@arcane/schema';
import type { SavedSpell, Spellbook } from '@arcane/schema';
import { content, fireballSource } from '../content';
import { stagesFromIr, stagesToSource, toSavedStages } from './pipeline';

export const SPELLBOOK_STORAGE_KEY = 'arcane-world.spellbook.v1';
export const FIREBALL_ENTRY_ID = 'reference-fireball';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function browserStorage(): KeyValueStorage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const probe = 'arcane-world.storage-probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return null;
  }
}

export function createFireballEntry(now: number): SavedSpell {
  const compiled = compileSpell(fireballSource, { content });
  if (compiled.ok && compiled.spell) {
    const stages = stagesFromIr(compiled.spell);
    return {
      id: FIREBALL_ENTRY_ID,
      name: compiled.spell.name,
      mode: 'graph',
      source: stagesToSource(compiled.spell.name, stages),
      stages: toSavedStages(stages),
      createdAt: now,
      updatedAt: now,
    };
  }
  return {
    id: FIREBALL_ENTRY_ID,
    name: 'Fireball',
    mode: 'text',
    source: fireballSource,
    stages: [],
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeSpellbook(book: Spellbook): Spellbook {
  const hasActive =
    book.activeId !== null && book.entries.some((entry) => entry.id === book.activeId);
  return { ...book, activeId: hasActive ? book.activeId : (book.entries[0]?.id ?? null) };
}

export function loadSpellbook(
  storage: KeyValueStorage | null,
  now: () => number,
): { spellbook: Spellbook; persisted: boolean } {
  if (storage) {
    try {
      const raw = storage.getItem(SPELLBOOK_STORAGE_KEY);
      if (raw !== null) {
        const parsed = SpellbookSchema.safeParse(JSON.parse(raw));
        if (parsed.success) return { spellbook: normalizeSpellbook(parsed.data), persisted: true };
      }
    } catch {
      // fall through to the seeded spellbook
    }
  }
  const seed = createFireballEntry(now());
  return { spellbook: { version: 1, entries: [seed], activeId: seed.id }, persisted: false };
}

export function persistSpellbook(storage: KeyValueStorage | null, spellbook: Spellbook): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SPELLBOOK_STORAGE_KEY, JSON.stringify(spellbook));
    return true;
  } catch {
    return false;
  }
}
