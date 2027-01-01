import type { Diagnostic, ParamValue, RuneName } from '@arcane/schema';
import type { PipelineNode, WordDefNode } from '../parser/ast';
import { findParamSpec, findRuneDefinition } from '../runes';
import { bindArguments, convertRaw, defaultParamValue, errorDiagnostic, toRawArgs } from './bind';
import type { RawValue } from './bind';

export interface ExpandedStage {
  rune: RuneName;
  params: Record<string, ParamValue>;
  line: number;
  column: number;
}

export interface ExpandContext {
  spell: string;
  wordsByLower: ReadonlyMap<string, WordDefNode>;
  env: ReadonlyMap<string, RawValue>;
  depth: number;
  stack: readonly string[];
}

const MAX_EXPANSION_DEPTH = 64;

export interface ExpandResult {
  stages: ExpandedStage[];
  diagnostics: Diagnostic[];
}

export function expandPipeline(pipeline: PipelineNode, ctx: ExpandContext): ExpandResult {
  const stages: ExpandedStage[] = [];
  const diagnostics: Diagnostic[] = [];

  for (const stageNode of pipeline.stages) {
    const rawArgs = toRawArgs(stageNode.args, ctx.env);
    const runeDef = findRuneDefinition(stageNode.name);

    if (runeDef) {
      const paramNames = runeDef.params.map((spec) => spec.name);
      const bound = bindArguments(rawArgs, {
        spell: ctx.spell,
        label: runeDef.name,
        paramNames,
        required: (name) => findParamSpec(runeDef, name)?.required === true,
      });
      if (bound.diagnostics.length > 0) {
        diagnostics.push(...bound.diagnostics);
        continue;
      }

      const params: Record<string, ParamValue> = {};
      let stageFailed = false;
      for (const spec of runeDef.params) {
        const raw = bound.bound.get(spec.name);
        if (raw !== undefined) {
          const converted = convertRaw(spec, raw, { spell: ctx.spell, rune: runeDef.name });
          if (converted.diagnostic) {
            diagnostics.push(converted.diagnostic);
            stageFailed = true;
          } else if (converted.value) {
            params[spec.name] = converted.value;
          }
        } else {
          params[spec.name] = defaultParamValue(spec);
        }
      }
      if (!stageFailed) {
        stages.push({ rune: runeDef.name, params, line: stageNode.line, column: stageNode.column });
      }
      continue;
    }

    const wordLower = stageNode.name.toLowerCase();
    const word = ctx.wordsByLower.get(wordLower);
    if (!word) {
      diagnostics.push(
        errorDiagnostic('UNKNOWN_RUNE', `Unknown rune or word "${stageNode.name}"`, {
          spell: ctx.spell,
          line: stageNode.line,
          column: stageNode.column,
        }),
      );
      continue;
    }
    if (ctx.stack.includes(wordLower) || ctx.depth >= MAX_EXPANSION_DEPTH) {
      diagnostics.push(
        errorDiagnostic('MACRO_CYCLE', `Expansion cycle detected while expanding word "${word.name}"`, {
          spell: ctx.spell,
          line: stageNode.line,
          column: stageNode.column,
        }),
      );
      continue;
    }

    const bound = bindArguments(rawArgs, {
      spell: ctx.spell,
      label: `word ${word.name}`,
      paramNames: word.params,
      required: () => true,
    });
    if (bound.diagnostics.length > 0) {
      diagnostics.push(...bound.diagnostics);
      continue;
    }

    const nested = expandPipeline(word.body, {
      spell: ctx.spell,
      wordsByLower: ctx.wordsByLower,
      env: bound.bound,
      depth: ctx.depth + 1,
      stack: [...ctx.stack, wordLower],
    });
    stages.push(...nested.stages);
    diagnostics.push(...nested.diagnostics);
  }

  return { stages, diagnostics };
}
