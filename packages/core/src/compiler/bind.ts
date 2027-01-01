import type { Diagnostic, ParamValue } from '@arcane/schema';
import type { ArgNode } from '../parser/ast';
import type { ParamSpec } from '../runes/types';

export type RawValue =
  | { kind: 'number'; value: number; line: number; column: number }
  | { kind: 'duration'; ms: number; line: number; column: number }
  | { kind: 'ident'; text: string; line: number; column: number };

export interface RawArg {
  name?: string;
  raw: RawValue;
  line: number;
  column: number;
}

export function errorDiagnostic(
  code: Diagnostic['code'],
  message: string,
  extra: Partial<Diagnostic> = {},
): Diagnostic {
  return { code, message, severity: 'error', ...extra };
}

export function argNodeToRaw(value: ArgNode['value']): RawValue {
  if (value.kind === 'number') {
    return { kind: 'number', value: value.value, line: value.line, column: value.column };
  }
  if (value.kind === 'duration') {
    return { kind: 'duration', ms: value.ms, line: value.line, column: value.column };
  }
  return { kind: 'ident', text: value.text, line: value.line, column: value.column };
}

export function substituteRaw(raw: RawValue, env: ReadonlyMap<string, RawValue>): RawValue {
  if (raw.kind !== 'ident') return raw;
  return env.get(raw.text.toLowerCase()) ?? raw;
}

export function toRawArgs(args: ArgNode[], env: ReadonlyMap<string, RawValue>): RawArg[] {
  return args.map((arg) => {
    const raw = substituteRaw(argNodeToRaw(arg.value), env);
    const result: RawArg = { raw, line: raw.line, column: raw.column };
    if (arg.name !== undefined) result.name = arg.name;
    return result;
  });
}

export interface BindResult {
  bound: Map<string, RawValue>;
  diagnostics: Diagnostic[];
}

export interface BindContext {
  spell: string;
  label: string;
  paramNames: string[];
  required: (name: string) => boolean;
}

export function bindArguments(args: RawArg[], ctx: BindContext): BindResult {
  const bound = new Map<string, RawValue>();
  const diagnostics: Diagnostic[] = [];
  let positionalIndex = 0;
  let sawNamed = false;

  for (const arg of args) {
    if (arg.name === undefined) {
      if (sawNamed) {
        diagnostics.push(
          errorDiagnostic('POSITIONAL_AFTER_NAMED', `${ctx.label}: positional arguments must come before named arguments`, {
            spell: ctx.spell,
            line: arg.line,
            column: arg.column,
          }),
        );
        continue;
      }
      if (positionalIndex >= ctx.paramNames.length) {
        diagnostics.push(
          errorDiagnostic('TOO_MANY_ARGS', `${ctx.label}: too many positional arguments`, {
            spell: ctx.spell,
            line: arg.line,
            column: arg.column,
          }),
        );
        continue;
      }
      const paramName = ctx.paramNames[positionalIndex] as string;
      positionalIndex += 1;
      bound.set(paramName, arg.raw);
      continue;
    }

    sawNamed = true;
    const paramName = arg.name.toLowerCase();
    if (!ctx.paramNames.includes(paramName)) {
      diagnostics.push(
        errorDiagnostic('UNKNOWN_PARAM', `${ctx.label}: unknown parameter "${arg.name}"`, {
          spell: ctx.spell,
          line: arg.line,
          column: arg.column,
          param: arg.name,
        }),
      );
      continue;
    }
    if (bound.has(paramName)) {
      diagnostics.push(
        errorDiagnostic('DUPLICATE_PARAM', `${ctx.label}: parameter "${arg.name}" is given more than once`, {
          spell: ctx.spell,
          line: arg.line,
          column: arg.column,
          param: paramName,
        }),
      );
      continue;
    }
    bound.set(paramName, arg.raw);
  }

  for (const paramName of ctx.paramNames) {
    if (!bound.has(paramName) && ctx.required(paramName)) {
      diagnostics.push(
        errorDiagnostic('MISSING_PARAM', `${ctx.label}: missing required parameter "${paramName}"`, {
          spell: ctx.spell,
          param: paramName,
        }),
      );
    }
  }

  return { bound, diagnostics };
}

const ELEMENTS_BY_LOWER: Record<string, 'Air' | 'Water' | 'Fire' | 'Earth'> = {
  air: 'Air',
  water: 'Water',
  fire: 'Fire',
  earth: 'Earth',
};

const DIRECTIONS_BY_UPPER: Record<string, 'AIM' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> = {
  AIM: 'AIM',
  UP: 'UP',
  DOWN: 'DOWN',
  LEFT: 'LEFT',
  RIGHT: 'RIGHT',
};

const FORMS_BY_LOWER: Record<string, 'projectile'> = {
  projectile: 'projectile',
};

export interface ConvertContext {
  spell: string;
  rune: string;
}

export interface ConvertResult {
  value?: ParamValue;
  diagnostic?: Diagnostic;
}

export function convertRaw(spec: ParamSpec, raw: RawValue, ctx: ConvertContext): ConvertResult {
  const location = {
    spell: ctx.spell,
    param: spec.name,
    line: raw.line,
    column: raw.column,
  };
  const invalid = (message: string): ConvertResult => ({
    diagnostic: errorDiagnostic('INVALID_PARAM_VALUE', `${ctx.rune}.${spec.name}: ${message}`, location),
  });

  if (spec.type === 'number') {
    if (raw.kind !== 'number') return invalid('expected a number');
    if (!Number.isFinite(raw.value)) return invalid('number must be finite');
    if (spec.min !== undefined && raw.value < spec.min) return invalid(`must be >= ${spec.min} (got ${raw.value})`);
    if (spec.max !== undefined && raw.value > spec.max) return invalid(`must be <= ${spec.max} (got ${raw.value})`);
    return { value: { kind: 'number', value: raw.value } };
  }
  if (spec.type === 'duration') {
    if (raw.kind !== 'duration') return invalid('expected a duration literal like 3s or 500ms');
    if (!Number.isFinite(raw.ms)) return invalid('duration must be finite');
    if (spec.minMs !== undefined && raw.ms < spec.minMs) return invalid(`must be >= ${spec.minMs}ms (got ${raw.ms}ms)`);
    if (spec.maxMs !== undefined && raw.ms > spec.maxMs) return invalid(`must be <= ${spec.maxMs}ms (got ${raw.ms}ms)`);
    return { value: { kind: 'duration', ms: raw.ms } };
  }
  if (spec.type === 'element') {
    if (raw.kind !== 'ident') return invalid('expected an element name (Air, Water, Fire, Earth)');
    const element = ELEMENTS_BY_LOWER[raw.text.toLowerCase()];
    if (!element) return invalid(`unknown element "${raw.text}" (expected Air, Water, Fire, or Earth)`);
    return { value: { kind: 'element', value: element } };
  }
  if (spec.type === 'direction') {
    if (raw.kind !== 'ident') return invalid('expected a direction (AIM, UP, DOWN, LEFT, RIGHT)');
    const direction = DIRECTIONS_BY_UPPER[raw.text.toUpperCase()];
    if (!direction) return invalid(`unknown direction "${raw.text}" (expected AIM, UP, DOWN, LEFT, or RIGHT)`);
    return { value: { kind: 'direction', value: direction } };
  }
  if (raw.kind !== 'ident') return invalid('expected a spell form (projectile)');
  const form = FORMS_BY_LOWER[raw.text.toLowerCase()];
  if (!form) return invalid(`unknown form "${raw.text}" (expected projectile)`);
  return { value: { kind: 'form', value: form } };
}

export function defaultParamValue(spec: ParamSpec): ParamValue {
  if (spec.default === undefined) {
    throw new Error(`Parameter "${spec.name}" is required and has no default`);
  }
  if (spec.type === 'number') return { kind: 'number', value: Number(spec.default) };
  if (spec.type === 'duration') return { kind: 'duration', ms: Number(spec.default) };
  if (spec.type === 'element') {
    const element = ELEMENTS_BY_LOWER[String(spec.default).toLowerCase()];
    if (!element) throw new Error(`Invalid default element "${String(spec.default)}"`);
    return { kind: 'element', value: element };
  }
  if (spec.type === 'direction') {
    const direction = DIRECTIONS_BY_UPPER[String(spec.default).toUpperCase()];
    if (!direction) throw new Error(`Invalid default direction "${String(spec.default)}"`);
    return { kind: 'direction', value: direction };
  }
  const form = FORMS_BY_LOWER[String(spec.default).toLowerCase()];
  if (!form) throw new Error(`Invalid default form "${String(spec.default)}"`);
  return { kind: 'form', value: form };
}
