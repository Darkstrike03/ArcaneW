import type { CompileResult, Content, Diagnostic, IRStage, SpellIR } from '@arcane/schema';
import type { WordDefNode } from '../parser/ast';
import { parseProgram } from '../parser/parse';
import { findRuneDefinition } from '../runes';
import { errorDiagnostic } from './bind';
import { castMtCostFromComplexity, computeComplexity } from './complexity';
import { expandPipeline } from './expand';
import { validateStructure } from './structure';

export interface CompileOptions {
  content: Content;
  spellName?: string;
  mtCapacity?: number;
}

function fail(diagnostics: Diagnostic[]): CompileResult {
  return { ok: false, diagnostics };
}

export function compileSpell(source: string, options: CompileOptions): CompileResult {
  const parsed = parseProgram(source);
  if (parsed.diagnostics.length > 0) {
    return fail(parsed.diagnostics);
  }
  const { words, spells } = parsed.program;

  const diagnostics: Diagnostic[] = [];

  const wordsByLower = new Map<string, WordDefNode>();
  for (const word of words) {
    const lower = word.name.toLowerCase();
    if (findRuneDefinition(word.name)) {
      diagnostics.push(
        errorDiagnostic('DUPLICATE_DEFINITION', `Word "${word.name}" conflicts with a built-in rune`, {
          line: word.line,
          column: word.column,
        }),
      );
      continue;
    }
    if (wordsByLower.has(lower)) {
      diagnostics.push(
        errorDiagnostic('DUPLICATE_DEFINITION', `Duplicate word "${word.name}"`, {
          line: word.line,
          column: word.column,
        }),
      );
      continue;
    }
    wordsByLower.set(lower, word);
  }

  const spellByLower = new Map<string, (typeof spells)[number]>();
  for (const spell of spells) {
    const lower = spell.name.toLowerCase();
    if (spellByLower.has(lower)) {
      diagnostics.push(
        errorDiagnostic('DUPLICATE_DEFINITION', `Duplicate spell "${spell.name}"`, {
          line: spell.line,
          column: spell.column,
        }),
      );
      continue;
    }
    spellByLower.set(lower, spell);
  }
  if (diagnostics.length > 0) return fail(diagnostics);

  if (spells.length === 0) {
    return fail([errorDiagnostic('NO_SPELL', 'No spell definition found in source')]);
  }

  let spell = spells[0] as (typeof spells)[number];
  if (options.spellName !== undefined) {
    const selected = spellByLower.get(options.spellName.toLowerCase());
    if (!selected) {
      const available = spells.map((s) => s.name).join(', ');
      return fail([
        errorDiagnostic('UNKNOWN_SPELL', `Spell "${options.spellName}" not found (available: ${available})`),
      ]);
    }
    spell = selected;
  }

  const expanded = expandPipeline(spell.body, {
    spell: spell.name,
    wordsByLower,
    env: new Map(),
    depth: 0,
    stack: [],
  });
  if (expanded.diagnostics.length > 0) return fail(expanded.diagnostics);

  const structureDiagnostics = validateStructure(expanded.stages, spell.name);
  if (structureDiagnostics.length > 0) return fail(structureDiagnostics);

  const stages: IRStage[] = expanded.stages.map((stage, index) => ({
    index,
    rune: stage.rune,
    params: stage.params,
  }));
  const complexity = computeComplexity(stages, options.content);
  const castMtCost = castMtCostFromComplexity(complexity);

  if (options.mtCapacity !== undefined && complexity > options.mtCapacity + 1e-9) {
    return fail([
      errorDiagnostic(
        'MT_EXCEEDED',
        `Spell complexity ${complexity} exceeds MT capacity ${options.mtCapacity}`,
        { spell: spell.name },
      ),
    ]);
  }

  const ir: SpellIR = {
    version: 1,
    name: spell.name,
    stages,
    complexity,
    castMtCost,
  };
  return { ok: true, spell: ir, diagnostics: [] };
}
