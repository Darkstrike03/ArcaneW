import { describe, expect, it } from 'vitest';
import { compileSpell } from '@arcane/core';
import { content } from '../src/content';
import {
  FIREBALL_ENTRY_ID,
  SPELLBOOK_STORAGE_KEY,
  createFireballEntry,
  loadSpellbook,
  persistSpellbook,
} from '../src/editor/spellbook';
import type { KeyValueStorage } from '../src/editor/spellbook';
import type { Spellbook } from '@arcane/schema';

const CANONICAL_SOURCE = [
  'spell Fireball =',
  '  DRAW(r=4)',
  '  |> FILTER(element=Fire)',
  '  |> TOPUP(element=Fire, min=8)',
  '  |> CONDENSE(density=3, mass=10)',
  '  |> HEAT(delta=200)',
  '  |> PROPEL(direction=AIM, speed=12)',
  '  |> RELEASE(form=projectile, life=3s)',
  '',
].join('\n');

interface MemoryStorage extends KeyValueStorage {
  data: Map<string, string>;
}

function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('reference spellbook', () => {
  it('seeds a graph-mode Fireball that matches the reference source', () => {
    const entry = createFireballEntry(42);
    expect(entry.id).toBe(FIREBALL_ENTRY_ID);
    expect(entry.name).toBe('Fireball');
    expect(entry.mode).toBe('graph');
    expect(entry.createdAt).toBe(42);
    expect(entry.updatedAt).toBe(42);
    expect(entry.stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'FILTER',
      'TOPUP',
      'CONDENSE',
      'HEAT',
      'PROPEL',
      'RELEASE',
    ]);
    expect(entry.source).toBe(CANONICAL_SOURCE);

    const compiled = compileSpell(entry.source, { content });
    expect(compiled.ok).toBe(true);
    expect(compiled.spell?.complexity).toBe(26);
    expect(compiled.spell?.castMtCost).toBe(13);
  });
});

describe('spellbook storage', () => {
  it('falls back to the seed when storage is empty, unreadable or corrupt', () => {
    const empty = memoryStorage();
    const first = loadSpellbook(empty, () => 1);
    expect(first.persisted).toBe(false);
    expect(first.spellbook.entries).toHaveLength(1);
    expect(first.spellbook.activeId).toBe(FIREBALL_ENTRY_ID);
    expect(empty.data.size).toBe(0);

    const missing = loadSpellbook(null, () => 1);
    expect(missing.persisted).toBe(false);
    expect(missing.spellbook.entries[0]?.name).toBe('Fireball');

    const notJson = memoryStorage({ [SPELLBOOK_STORAGE_KEY]: '{oops' });
    expect(loadSpellbook(notJson, () => 1).persisted).toBe(false);

    const wrongVersion = memoryStorage({
      [SPELLBOOK_STORAGE_KEY]: JSON.stringify({ version: 2, entries: [], activeId: null }),
    });
    expect(loadSpellbook(wrongVersion, () => 1).persisted).toBe(false);

    const badEntry = memoryStorage({
      [SPELLBOOK_STORAGE_KEY]: JSON.stringify({
        version: 1,
        entries: [{ id: 'x', name: '', mode: 'graph', source: '', stages: [] }],
        activeId: 'x',
      }),
    });
    expect(loadSpellbook(badEntry, () => 1).persisted).toBe(false);
  });

  it('round-trips a spellbook through storage', () => {
    const storage = memoryStorage();
    const payload: Spellbook = {
      version: 1,
      entries: [
        createFireballEntry(10),
        {
          id: 'draft-1',
          name: 'Draft',
          mode: 'text',
          source: 'spell Draft =\n',
          stages: [],
          createdAt: 5,
          updatedAt: 6,
        },
      ],
      activeId: 'draft-1',
    };
    expect(persistSpellbook(storage, payload)).toBe(true);
    const raw = storage.data.get(SPELLBOOK_STORAGE_KEY);
    expect(raw).toBeDefined();

    const loaded = loadSpellbook(storage, () => 99);
    expect(loaded.persisted).toBe(true);
    expect(loaded.spellbook).toEqual(payload);
  });

  it('repairs a dangling active id and keeps empty spellbooks empty', () => {
    const dangling = memoryStorage({
      [SPELLBOOK_STORAGE_KEY]: JSON.stringify({
        version: 1,
        entries: [createFireballEntry(1)],
        activeId: 'ghost',
      }),
    });
    expect(loadSpellbook(dangling, () => 1).spellbook.activeId).toBe(FIREBALL_ENTRY_ID);

    const nullActive = memoryStorage({
      [SPELLBOOK_STORAGE_KEY]: JSON.stringify({
        version: 1,
        entries: [createFireballEntry(1)],
        activeId: null,
      }),
    });
    expect(loadSpellbook(nullActive, () => 1).spellbook.activeId).toBe(FIREBALL_ENTRY_ID);

    const empty = memoryStorage({
      [SPELLBOOK_STORAGE_KEY]: JSON.stringify({ version: 1, entries: [], activeId: null }),
    });
    const loadedEmpty = loadSpellbook(empty, () => 1);
    expect(loadedEmpty.persisted).toBe(true);
    expect(loadedEmpty.spellbook.entries).toEqual([]);
    expect(loadedEmpty.spellbook.activeId).toBeNull();
  });

  it('reports write failures instead of throwing', () => {
    const failing: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
    };
    expect(persistSpellbook(failing, { version: 1, entries: [], activeId: null })).toBe(false);
    expect(persistSpellbook(null, { version: 1, entries: [], activeId: null })).toBe(false);
  });
});
