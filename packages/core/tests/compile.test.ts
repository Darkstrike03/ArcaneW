import { describe, expect, it } from 'vitest';
import { compileSpell } from '../src';
import { content, FIREBALL_SOURCE } from './helpers';

function compile(source: string, options: { spellName?: string; mtCapacity?: number } = {}) {
  return compileSpell(source, { content, ...options });
}

function errorCodes(source: string, options: { spellName?: string; mtCapacity?: number } = {}): string[] {
  const result = compile(source, options);
  expect(result.ok).toBe(false);
  return result.diagnostics.map((d) => d.code);
}

describe('compileSpell — fireball', () => {
  it('compiles the reference spell with the expected IR, complexity, and cast cost', () => {
    const result = compile(FIREBALL_SOURCE);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    const ir = result.spell;
    if (!ir) throw new Error('missing IR');
    expect(ir.version).toBe(1);
    expect(ir.name).toBe('Fireball');
    expect(ir.complexity).toBe(26);
    expect(ir.castMtCost).toBe(13);
    expect(ir.stages.map((s) => s.rune)).toEqual([
      'DRAW',
      'FILTER',
      'TOPUP',
      'CONDENSE',
      'HEAT',
      'PROPEL',
      'RELEASE',
    ]);
    expect(ir.stages.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(ir.stages[0]?.params).toEqual({ r: { kind: 'number', value: 4 } });
    expect(ir.stages[1]?.params).toEqual({ element: { kind: 'element', value: 'Fire' } });
    expect(ir.stages[2]?.params).toEqual({
      element: { kind: 'element', value: 'Fire' },
      min: { kind: 'number', value: 8 },
    });
    expect(ir.stages[3]?.params).toEqual({
      density: { kind: 'number', value: 3 },
      mass: { kind: 'number', value: 10 },
    });
    expect(ir.stages[4]?.params).toEqual({ delta: { kind: 'number', value: 200 } });
    expect(ir.stages[5]?.params).toEqual({
      direction: { kind: 'direction', value: 'AIM' },
      speed: { kind: 'number', value: 12 },
    });
    expect(ir.stages[6]?.params).toEqual({
      form: { kind: 'form', value: 'projectile' },
      life: { kind: 'duration', ms: 3000 },
    });
  });

  it('gates on MT capacity using complexity', () => {
    expect(compile(FIREBALL_SOURCE, { mtCapacity: 26 }).ok).toBe(true);
    const rejected = compile(FIREBALL_SOURCE, { mtCapacity: 20 });
    expect(rejected.ok).toBe(false);
    expect(rejected.diagnostics[0]?.code).toBe('MT_EXCEEDED');
    expect(rejected.diagnostics[0]?.message).toContain('26');
    expect(rejected.diagnostics[0]?.message).toContain('20');
  });

  it('selects spells by name case-insensitively', () => {
    const source = `${FIREBALL_SOURCE}\nspell Other = SELF(Fire) |> CONDENSE() |> RELEASE(projectile)`;
    const first = compile(source);
    expect(first.spell?.name).toBe('Fireball');
    const other = compile(source, { spellName: 'other' });
    expect(other.ok).toBe(true);
    expect(other.spell?.name).toBe('Other');
    expect(errorCodes(source, { spellName: 'Missing' })).toEqual(['UNKNOWN_SPELL']);
  });

  it('reports NO_SPELL when the file defines no spells', () => {
    expect(errorCodes('word W(a) = DRAW(r=a)')).toEqual(['NO_SPELL']);
  });
});

describe('compileSpell — macros, defaults, and case handling', () => {
  it('binds word parameters positionally and by name, including out of order', () => {
    const source = `
      word CORE(a, b) = CONDENSE(mass=a, density=b)
      spell S = DRAW() |> CORE(b=2, a=5) |> RELEASE(projectile)
    `;
    const byName = compile(source);
    expect(byName.ok).toBe(true);
    const params = byName.spell?.stages[1]?.params;
    expect(params).toEqual({
      density: { kind: 'number', value: 2 },
      mass: { kind: 'number', value: 5 },
    });
    const positional = compile('word CORE(a, b) = CONDENSE(mass=a, density=b)\nspell S = DRAW() |> CORE(5, 2) |> RELEASE(projectile)');
    expect(positional.spell?.stages[1]?.params).toEqual(params);
  });

  it('expands nested words and allows forward references', () => {
    const source = `
      word OUTER(s) = INNER(s) |> PROPEL(AIM, speed=s)
      word INNER(m) = CONDENSE(mass=m)
      spell S = DRAW() |> OUTER(7) |> RELEASE(projectile)
    `;
    const result = compile(source);
    expect(result.ok).toBe(true);
    expect(result.spell?.stages.map((s) => s.rune)).toEqual(['DRAW', 'CONDENSE', 'PROPEL', 'RELEASE']);
    expect(result.spell?.stages[1]?.params.mass).toEqual({ kind: 'number', value: 7 });
    expect(result.spell?.stages[2]?.params.speed).toEqual({ kind: 'number', value: 7 });
  });

  it('applies defaults and accepts case-insensitive runes and enum values', () => {
    const source = 'spell S = draw() |> condense() |> heat(+10) |> release(PROJECTILE)';
    const result = compile(source);
    expect(result.ok).toBe(true);
    const stages = result.spell?.stages ?? [];
    expect(stages[0]?.params).toEqual({ r: { kind: 'number', value: 4 } });
    expect(stages[1]?.params).toEqual({
      density: { kind: 'number', value: 3 },
      mass: { kind: 'number', value: 10 },
    });
    expect(stages[3]?.params).toEqual({
      form: { kind: 'form', value: 'projectile' },
      life: { kind: 'duration', ms: 3000 },
    });
    const lowercaseEnums = compile(
      'spell S = SELF(fire) |> CONDENSE() |> PROPEL(left, speed=2) |> RELEASE(projectile, life=2s)',
    );
    expect(lowercaseEnums.ok).toBe(true);
    expect(lowercaseEnums.spell?.stages[0]?.params.element).toEqual({ kind: 'element', value: 'Fire' });
    expect(lowercaseEnums.spell?.stages[2]?.params.direction).toEqual({ kind: 'direction', value: 'LEFT' });
  });

  it('detects recursive word expansion', () => {
    const direct = 'word A() = A()\nspell S = DRAW() |> A() |> CONDENSE() |> RELEASE(projectile)';
    expect(errorCodes(direct)).toContain('MACRO_CYCLE');
    const mutual = `
      word A() = B()
      word B() = A()
      spell S = DRAW() |> A() |> CONDENSE() |> RELEASE(projectile)
    `;
    expect(errorCodes(mutual)).toContain('MACRO_CYCLE');
  });
});

describe('compileSpell — diagnostics', () => {
  it('reports lexical and parse errors', () => {
    expect(errorCodes('spell S = DRAW(r=4) @')).toEqual(['PARSE_ERROR']);
    expect(errorCodes('spell S = DRAW(r=4')).toContain('PARSE_ERROR');
  });

  it('reports unknown runes and argument errors', () => {
    expect(errorCodes('spell S = DRAW() |> TELEPORT() |> CONDENSE() |> RELEASE(projectile)')).toEqual(['UNKNOWN_RUNE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> HEAT() |> RELEASE(projectile)')).toEqual(['MISSING_PARAM']);
    expect(errorCodes('spell S = DRAW(radius=4) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['UNKNOWN_PARAM']);
    expect(errorCodes('spell S = DRAW(4, r=4) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['DUPLICATE_PARAM']);
    expect(errorCodes('spell S = DRAW(4, 5) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['TOO_MANY_ARGS']);
    expect(errorCodes('spell S = DRAW(r=4, 5) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['POSITIONAL_AFTER_NAMED']);
    expect(errorCodes('word W(a) = CONDENSE(mass=a)\nspell S = DRAW() |> W() |> RELEASE(projectile)')).toEqual(['MISSING_PARAM']);
    expect(errorCodes('word W(a) = CONDENSE(mass=a)\nspell S = DRAW() |> W(1, 2) |> RELEASE(projectile)')).toEqual(['TOO_MANY_ARGS']);
    expect(errorCodes('word W(a) = CONDENSE(mass=a)\nspell S = DRAW() |> W(b=1) |> RELEASE(projectile)')).toEqual([
      'UNKNOWN_PARAM',
      'MISSING_PARAM',
    ]);
  });

  it('reports invalid parameter values', () => {
    expect(errorCodes('spell S = DRAW() |> FILTER(Smoke) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW(r=0) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW(r=3s) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> RELEASE(projectile, life=3)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> RELEASE(projectile, life=0s)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> RELEASE(laser)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> PROPEL(LEFTWARD, speed=1) |> RELEASE(projectile)')).toEqual(['INVALID_PARAM_VALUE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> PROPEL(AIM, speed=0) |> RELEASE(projectile)')).toEqual(['INVALID_PARAM_VALUE']);
  });

  it('reports pipeline structure errors', () => {
    expect(errorCodes('spell S = DRAW() |> RELEASE(projectile)')).toEqual(['MISSING_CONDENSE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE()')).toEqual(['MISSING_RELEASE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> RELEASE(projectile) |> HEAT(10)')).toEqual(['STAGE_AFTER_RELEASE']);
    expect(errorCodes('spell S = FILTER(Fire) |> CONDENSE() |> RELEASE(projectile)')).toContain('MISSING_SOURCE');
    expect(errorCodes('spell S = CONDENSE() |> RELEASE(projectile)')).toEqual(['MISSING_SOURCE']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> HEAT(10) |> FILTER(Fire) |> RELEASE(projectile)')).toEqual(['TYPE_MISMATCH']);
    expect(errorCodes('spell S = DRAW() |> HEAT(10) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['TYPE_MISMATCH']);
    expect(errorCodes('spell S = DRAW() |> SELF(Fire) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['TYPE_MISMATCH']);
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> CONDENSE() |> RELEASE(projectile)')).toEqual(['TYPE_MISMATCH']);
  });

  it('reports duplicate definitions and builtin name conflicts', () => {
    expect(errorCodes('spell S = DRAW() |> CONDENSE() |> RELEASE(projectile)\nspell s = SELF(Fire) |> CONDENSE() |> RELEASE(projectile)')).toEqual(['DUPLICATE_DEFINITION']);
    expect(errorCodes('word W(a) = CONDENSE(mass=a)\nword w(b) = CONDENSE(mass=b)\nspell S = DRAW() |> W(1) |> RELEASE(projectile)')).toEqual(['DUPLICATE_DEFINITION']);
    expect(errorCodes('word DRAW(r) = DRAW(r=r)\nspell S = DRAW() |> CONDENSE() |> RELEASE(projectile)')).toEqual(['DUPLICATE_DEFINITION']);
  });
});
