import type { Direction, ElementId, RuneName, SpellForm } from './ids';

export const COMPILE_ERROR_CODES = [
  'PARSE_ERROR',
  'UNKNOWN_RUNE',
  'MACRO_CYCLE',
  'DUPLICATE_DEFINITION',
  'MISSING_PARAM',
  'TOO_MANY_ARGS',
  'UNKNOWN_PARAM',
  'DUPLICATE_PARAM',
  'POSITIONAL_AFTER_NAMED',
  'INVALID_PARAM_VALUE',
  'TYPE_MISMATCH',
  'MISSING_SOURCE',
  'MISSING_CONDENSE',
  'MISSING_RELEASE',
  'STAGE_AFTER_RELEASE',
  'UNKNOWN_SPELL',
  'NO_SPELL',
  'MT_EXCEEDED',
] as const;
export type CompileErrorCode = (typeof COMPILE_ERROR_CODES)[number];

export const RUNTIME_ERROR_CODES = [
  'INSUFFICIENT_RESONANCE',
  'MP_EXHAUSTED',
  'MT_EXHAUSTED',
  'CAST_TIMEOUT',
  'UNKNOWN_BIOME',
] as const;
export type RuntimeErrorCode = (typeof RUNTIME_ERROR_CODES)[number];

export interface SourceLocation {
  line: number;
  column: number;
}

export interface Diagnostic extends Partial<SourceLocation> {
  code: CompileErrorCode;
  message: string;
  severity: 'error' | 'warning';
  stageIndex?: number;
  param?: string;
  spell?: string;
}

export type ParamValue =
  | { kind: 'number'; value: number }
  | { kind: 'duration'; ms: number }
  | { kind: 'element'; value: ElementId }
  | { kind: 'direction'; value: Direction }
  | { kind: 'form'; value: SpellForm };

export interface IRStage {
  index: number;
  rune: RuneName;
  params: Record<string, ParamValue>;
}

export interface SpellIR {
  version: 1;
  name: string;
  stages: IRStage[];
  complexity: number;
  castMtCost: number;
}

export interface CompileResult {
  ok: boolean;
  spell?: SpellIR;
  diagnostics: Diagnostic[];
}
