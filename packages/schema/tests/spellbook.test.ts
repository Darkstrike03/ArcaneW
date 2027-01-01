import { describe, expect, it } from 'vitest';
import { SpellbookSchema } from '../src';
import type { Spellbook } from '../src';

function validSpellbook(): Spellbook {
  return {
    version: 1,
    activeId: 'spell-1',
    entries: [
      {
        id: 'spell-1',
        name: 'Fireball',
        mode: 'graph',
        source: 'spell Fireball =\n  DRAW(r=4)\n  |> FILTER(element=Fire)\n',
        stages: [
          { rune: 'DRAW', params: { r: { kind: 'number', value: 4 } } },
          { rune: 'FILTER', params: { element: { kind: 'element', value: 'Fire' } } },
          { rune: 'CONDENSE', params: {} },
          {
            rune: 'RELEASE',
            params: {
              form: { kind: 'form', value: 'projectile' },
              life: { kind: 'duration', ms: 3000 },
            },
          },
        ],
        createdAt: 1000,
        updatedAt: 2000,
      },
    ],
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('SpellbookSchema', () => {
  it('parses a spellbook with saved spells and all parameter kinds', () => {
    const raw = validSpellbook();
    const spell = raw.entries[0];
    if (!spell) throw new Error('missing spell');
    spell.stages.push(
      { rune: 'PROPEL', params: { direction: { kind: 'direction', value: 'AIM' } } },
      { rune: 'HEAT', params: { delta: { kind: 'number', value: -50 } } },
    );
    const parsed = SpellbookSchema.parse(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.activeId).toBe('spell-1');
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]?.stages).toHaveLength(6);
    expect(parsed.entries[0]?.stages[5]).toEqual({
      rune: 'HEAT',
      params: { delta: { kind: 'number', value: -50 } },
    });
  });

  it('defaults activeId to null when omitted', () => {
    const raw = clone(validSpellbook()) as Record<string, unknown>;
    delete raw.activeId;
    const parsed = SpellbookSchema.parse(raw);
    expect(parsed.activeId).toBeNull();
  });

  it('rejects an unsupported spellbook version', () => {
    const raw = clone(validSpellbook()) as Record<string, unknown>;
    raw.version = 2;
    expect(SpellbookSchema.safeParse(raw).success).toBe(false);
  });

  it('rejects a spell with an empty name or unknown mode', () => {
    const emptyName = clone(validSpellbook());
    emptyName.entries[0]!.name = '';
    expect(SpellbookSchema.safeParse(emptyName).success).toBe(false);

    const badMode = clone(validSpellbook()) as unknown as {
      entries: { mode: string }[];
    };
    badMode.entries[0]!.mode = 'shapes';
    expect(SpellbookSchema.safeParse(badMode).success).toBe(false);
  });

  it('rejects an unknown rune and malformed parameter values', () => {
    const badRune = clone(validSpellbook()) as unknown as {
      entries: { stages: { rune: string; params: Record<string, unknown> }[] }[];
    };
    badRune.entries[0]!.stages[0]!.rune = 'SUMMON';
    expect(SpellbookSchema.safeParse(badRune).success).toBe(false);

    const badElement = clone(validSpellbook());
    badElement.entries[0]!.stages[1]!.params.element = {
      kind: 'element',
      value: 'Light',
    } as unknown as (typeof badElement.entries)[number]['stages'][number]['params'][string];
    expect(SpellbookSchema.safeParse(badElement).success).toBe(false);

    const badParamKind = clone(validSpellbook());
    badParamKind.entries[0]!.stages[0]!.params.r = {
      kind: 'text',
      value: 'four',
    } as unknown as (typeof badParamKind.entries)[number]['stages'][number]['params'][string];
    expect(SpellbookSchema.safeParse(badParamKind).success).toBe(false);
  });

  it('rejects a spell missing required metadata', () => {
    const raw = clone(validSpellbook()) as unknown as {
      entries: Record<string, unknown>[];
    };
    delete raw.entries[0]!.source;
    expect(SpellbookSchema.safeParse(raw).success).toBe(false);
  });
});
