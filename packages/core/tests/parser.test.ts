import { describe, expect, it } from 'vitest';
import { lex, parseProgram } from '../src';
import { FIREBALL_SOURCE } from './helpers';

describe('lexer', () => {
  it('tokenizes numbers, durations, punctuation, and comments', () => {
    const { tokens, diagnostics } = lex('spell T = HEAT(+200) // heat it\n|> RELEASE(projectile, life=500ms)');
    expect(diagnostics).toEqual([]);
    const durations = tokens.filter((t) => t.type === 'duration');
    expect(durations).toHaveLength(1);
    expect(durations[0]?.value).toBe(500);
    const numbers = tokens.filter((t) => t.type === 'number');
    expect(numbers.map((t) => t.value)).toEqual([200]);
    expect(tokens.filter((t) => t.type === 'punct').map((t) => t.text)).toContain('|>');
    expect(tokens[tokens.length - 1]?.type).toBe('eof');
  });

  it('parses 3s as 3000 ms', () => {
    const { tokens } = lex('3s 500ms 1.5s');
    expect(tokens.filter((t) => t.type === 'duration').map((t) => t.value)).toEqual([3000, 500, 1500]);
  });

  it('reports invalid characters and malformed numeric literals', () => {
    expect(lex('spell T = DRAW(r=4) @').diagnostics[0]?.code).toBe('PARSE_ERROR');
    expect(lex('3x').diagnostics[0]?.code).toBe('PARSE_ERROR');
    expect(lex('12e').diagnostics).not.toEqual([]);
  });
});

describe('parser', () => {
  it('parses the fireball source into a word and a spell', () => {
    const { program, diagnostics } = parseProgram(FIREBALL_SOURCE);
    expect(diagnostics).toEqual([]);
    expect(program.words).toHaveLength(1);
    expect(program.words[0]?.name).toBe('LAUNCH');
    expect(program.words[0]?.params).toEqual(['mass', 'speed']);
    const launch = program.words[0]?.body.stages ?? [];
    expect(launch.map((s) => s.name)).toEqual(['CONDENSE', 'HEAT', 'PROPEL', 'RELEASE']);
    const heat = launch[1];
    expect(heat?.args[0]?.value).toMatchObject({ kind: 'number', value: 200 });
    const fireball = program.spells[0];
    expect(fireball?.name).toBe('Fireball');
    expect(fireball?.body.stages.map((s) => s.name)).toEqual(['DRAW', 'FILTER', 'TOPUP', 'LAUNCH']);
    const launchCall = fireball?.body.stages[3];
    expect(launchCall?.args.map((a) => a.name)).toEqual(['mass', 'speed']);
  });

  it('parses named and positional args, signed numbers, and dotted numbers', () => {
    const source = `
      spell T = SELF(Water) |> CONDENSE(mass=+2, density=.5) |> HEAT(-50) |> RELEASE(projectile, life=500ms)
    `;
    const { program, diagnostics } = parseProgram(source);
    expect(diagnostics).toEqual([]);
    const stages = program.spells[0]?.body.stages ?? [];
    const condense = stages[1];
    expect(condense?.args[0]).toMatchObject({ name: 'mass', value: { kind: 'number', value: 2 } });
    expect(condense?.args[1]).toMatchObject({ name: 'density', value: { kind: 'number', value: 0.5 } });
    expect(stages[2]?.args[0]?.value).toMatchObject({ kind: 'number', value: -50 });
    expect(stages[3]?.args[1]?.value).toMatchObject({ kind: 'duration', ms: 500 });
  });

  it('allows empty argument lists and multiple statements on one line', () => {
    const { program, diagnostics } = parseProgram('word W() = DRAW() spell S = W()');
    expect(diagnostics).toEqual([]);
    expect(program.words[0]?.params).toEqual([]);
    expect(program.spells[0]?.body.stages[0]?.args).toEqual([]);
  });

  it('reports syntax errors with location', () => {
    const missingParen = parseProgram('spell S = DRAW(r=4');
    expect(missingParen.diagnostics[0]?.code).toBe('PARSE_ERROR');
    expect(missingParen.diagnostics[0]?.line).toBe(1);

    const unknownTop = parseProgram('rune X = DRAW()');
    expect(unknownTop.diagnostics[0]?.code).toBe('PARSE_ERROR');

    const duplicateParam = parseProgram('word W(a, A) = DRAW()');
    expect(duplicateParam.diagnostics[0]?.code).toBe('PARSE_ERROR');
    expect(duplicateParam.diagnostics[0]?.message).toMatch(/Duplicate parameter/);

    const trailingComma = parseProgram('spell S = DRAW(4,)');
    expect(trailingComma.diagnostics[0]?.code).toBe('PARSE_ERROR');

    const emptyPipeline = parseProgram('spell S =');
    expect(emptyPipeline.diagnostics[0]?.code).toBe('PARSE_ERROR');
  });
});
