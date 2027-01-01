export { parseProgram } from './parser/parse';
export type { ParseResult } from './parser/parse';
export { lex } from './parser/lexer';
export type { LexResult, Token, TokenType } from './parser/lexer';
export type {
  ArgNode,
  PipelineNode,
  ProgramNode,
  SpellDefNode,
  StageNode,
  ValueNode,
  WordDefNode,
} from './parser/ast';

export { compileSpell } from './compiler/compile';
export type { CompileOptions } from './compiler/compile';
export { validateStructure } from './compiler/structure';
export { computeComplexity, castMtCostFromComplexity } from './compiler/complexity';
export { expandPipeline } from './compiler/expand';
export type { ExpandedStage, ExpandContext, ExpandResult } from './compiler/expand';
export {
  bindArguments,
  convertRaw,
  defaultParamValue,
  errorDiagnostic,
  substituteRaw,
  toRawArgs,
} from './compiler/bind';
export type {
  BindContext,
  BindResult,
  ConvertContext,
  ConvertResult,
  RawArg,
  RawValue,
} from './compiler/bind';

export {
  RUNE_REGISTRY,
  findParamSpec,
  findRuneDefinition,
  zeroFlow,
  zeroRates,
  makeFlow,
  directionVector,
} from './runes';
export type {
  BodyContext,
  BodyState,
  FlowContext,
  FlowResult,
  FlowState,
  ParamSpec,
  ParamType,
  RuneDefinition,
} from './runes';

export { runCast } from './runtime/runtime';
export type { CastOptions } from './runtime/runtime';
export { roundTo } from './util/round';
