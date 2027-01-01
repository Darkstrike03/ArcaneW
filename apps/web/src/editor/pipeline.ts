import {
  RUNE_REGISTRY,
  compileSpell,
  computeComplexity,
  defaultParamValue,
  expandPipeline,
  parseProgram,
} from '@arcane/core';
import type { RawValue } from '@arcane/core';
import { DIRECTIONS, ELEMENT_IDS, SPELL_FORMS } from '@arcane/schema';
import type {
  CompileResult,
  Content,
  Diagnostic,
  EditorMode,
  IRStage,
  ParamValue,
  RuneName,
  SavedSpellStage,
  SpellIR,
} from '@arcane/schema';
import { KIND_RANK, runeCatalog } from './catalog';

export interface EditorStage {
  id: string;
  rune: RuneName;
  params: Record<string, ParamValue>;
}

let stageCounter = 0;

export function nextStageId(): string {
  stageCounter += 1;
  return `stage-${stageCounter}`;
}

export function initialParams(rune: RuneName): Record<string, ParamValue> {
  const definition = RUNE_REGISTRY[rune];
  const params: Record<string, ParamValue> = {};
  for (const spec of definition.params) {
    if (spec.default !== undefined) {
      params[spec.name] = defaultParamValue(spec);
      continue;
    }
    if (spec.type === 'element') {
      params[spec.name] = { kind: 'element', value: ELEMENT_IDS[0] };
    } else if (spec.type === 'direction') {
      params[spec.name] = { kind: 'direction', value: DIRECTIONS[0] };
    } else if (spec.type === 'form') {
      params[spec.name] = { kind: 'form', value: SPELL_FORMS[0] };
    }
  }
  return params;
}

export function createStage(rune: RuneName): EditorStage {
  return { id: nextStageId(), rune, params: initialParams(rune) };
}

export function insertionIndexFor(stages: readonly EditorStage[], rune: RuneName): number {
  const rank = KIND_RANK[runeCatalog[rune].kind];
  let index = 0;
  for (let i = 0; i < stages.length; i += 1) {
    const stage = stages[i] as EditorStage;
    if (KIND_RANK[runeCatalog[stage.rune].kind] <= rank) index = i + 1;
  }
  return index;
}

export function insertStage(
  stages: readonly EditorStage[],
  rune: RuneName,
): { stages: EditorStage[]; stage: EditorStage } {
  const stage = createStage(rune);
  const index = insertionIndexFor(stages, rune);
  return {
    stages: [...stages.slice(0, index), stage, ...stages.slice(index)],
    stage,
  };
}

export function removeStage(stages: readonly EditorStage[], id: string): EditorStage[] {
  if (!stages.some((stage) => stage.id === id)) return stages as EditorStage[];
  return stages.filter((stage) => stage.id !== id);
}

export function moveStage(stages: readonly EditorStage[], id: string, delta: -1 | 1): EditorStage[] {
  const index = stages.findIndex((stage) => stage.id === id);
  if (index === -1) return stages as EditorStage[];
  const target = index + delta;
  if (target < 0 || target >= stages.length) return stages as EditorStage[];
  const next = [...stages];
  const current = next[index] as EditorStage;
  next[index] = next[target] as EditorStage;
  next[target] = current;
  return next;
}

function paramEquals(a: ParamValue | undefined, b: ParamValue | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined || a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'number':
      return b.kind === 'number' && a.value === b.value;
    case 'duration':
      return b.kind === 'duration' && a.ms === b.ms;
    case 'element':
      return b.kind === 'element' && a.value === b.value;
    case 'direction':
      return b.kind === 'direction' && a.value === b.value;
    case 'form':
      return b.kind === 'form' && a.value === b.value;
  }
}

export function setStageParam(
  stages: readonly EditorStage[],
  stageId: string,
  paramName: string,
  value: ParamValue | undefined,
): EditorStage[] {
  const index = stages.findIndex((stage) => stage.id === stageId);
  if (index === -1) return stages as EditorStage[];
  const stage = stages[index] as EditorStage;
  const existing = stage.params[paramName];
  if (value === undefined ? existing === undefined : paramEquals(existing, value)) {
    return stages as EditorStage[];
  }
  const params = { ...stage.params };
  if (value === undefined) delete params[paramName];
  else params[paramName] = value;
  const next = [...stages];
  next[index] = { ...stage, params };
  return next;
}

export function formatNumber(value: number): string {
  return String(Number(value.toFixed(6)));
}

export function formatDuration(ms: number): string {
  const rounded = Number(ms.toFixed(3));
  if (rounded !== 0 && rounded % 1000 === 0) return `${rounded / 1000}s`;
  return `${rounded}ms`;
}

export function formatParamValue(param: ParamValue): string {
  switch (param.kind) {
    case 'number':
      return formatNumber(param.value);
    case 'duration':
      return formatDuration(param.ms);
    case 'element':
    case 'direction':
    case 'form':
      return param.value;
  }
}

export function spellIdentifier(name: string): string {
  const compact = name.trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (compact === '') return 'Spell';
  if (/^[0-9]/.test(compact)) return `_${compact}`;
  return compact;
}

export function formatStage(stage: Pick<EditorStage, 'rune' | 'params'>): string {
  const definition = RUNE_REGISTRY[stage.rune];
  const args: string[] = [];
  for (const spec of definition.params) {
    const value = stage.params[spec.name];
    if (value === undefined) continue;
    args.push(`${spec.name}=${formatParamValue(value)}`);
  }
  return `${stage.rune}(${args.join(', ')})`;
}

export function stagesToSource(
  name: string,
  stages: readonly Pick<EditorStage, 'rune' | 'params'>[],
): string {
  if (stages.length === 0) return '';
  const lines = [`spell ${spellIdentifier(name)} =`];
  stages.forEach((stage, index) => {
    const prefix = index === 0 ? '  ' : '  |> ';
    lines.push(`${prefix}${formatStage(stage)}`);
  });
  return `${lines.join('\n')}\n`;
}

export function stageSummary(stage: Pick<EditorStage, 'rune' | 'params'>): string {
  const definition = RUNE_REGISTRY[stage.rune];
  const parts: string[] = [];
  for (const spec of definition.params) {
    const value = stage.params[spec.name];
    if (value === undefined) {
      if (spec.required) parts.push(`${spec.name}=?`);
      continue;
    }
    parts.push(`${spec.name}=${formatParamValue(value)}`);
  }
  return parts.join(' · ');
}

export interface StageIssue {
  param?: string;
  message: string;
}

export function stageIssues(stage: Pick<EditorStage, 'rune' | 'params'>): StageIssue[] {
  const definition = RUNE_REGISTRY[stage.rune];
  const issues: StageIssue[] = [];
  for (const spec of definition.params) {
    const value = stage.params[spec.name];
    if (value === undefined) {
      if (spec.required) {
        issues.push({ param: spec.name, message: `Missing required parameter "${spec.name}"` });
      }
      continue;
    }
    if (value.kind !== spec.type) {
      issues.push({ param: spec.name, message: `Expected ${spec.type} value` });
      continue;
    }
    if (value.kind === 'number') {
      if (spec.min !== undefined && value.value < spec.min) {
        issues.push({ param: spec.name, message: `Must be >= ${spec.min}` });
      }
      if (spec.max !== undefined && value.value > spec.max) {
        issues.push({ param: spec.name, message: `Must be <= ${spec.max}` });
      }
    } else if (value.kind === 'duration') {
      if (spec.minMs !== undefined && value.ms < spec.minMs) {
        issues.push({ param: spec.name, message: `Must be >= ${spec.minMs} ms` });
      }
      if (spec.maxMs !== undefined && value.ms > spec.maxMs) {
        issues.push({ param: spec.name, message: `Must be <= ${spec.maxMs} ms` });
      }
    }
  }
  return issues;
}

export function stageComplexity(
  stage: Pick<EditorStage, 'rune' | 'params'>,
  source: Content,
): number {
  const irStage: IRStage = { index: 0, rune: stage.rune, params: stage.params };
  return computeComplexity([irStage], source);
}

export function compileDocument(
  doc: { mode: EditorMode; stages: readonly EditorStage[]; text: string },
  source: Content,
): CompileResult {
  if (doc.mode === 'graph' && doc.stages.length === 0) {
    return { ok: false, diagnostics: [] };
  }
  return compileSpell(doc.text, { content: source });
}

export type PipelineFromSourceResult =
  | { ok: true; name: string; stages: EditorStage[] }
  | { ok: false; diagnostics: Diagnostic[] };

export function pipelineFromSource(source: string): PipelineFromSourceResult {
  const parsed = parseProgram(source);
  if (parsed.diagnostics.length > 0) {
    return { ok: false, diagnostics: parsed.diagnostics };
  }
  const { words, spells } = parsed.program;
  const spell = spells[0];
  if (!spell) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'NO_SPELL',
          severity: 'error',
          message: 'No spell definition found in source',
        },
      ],
    };
  }
  const wordsByLower = new Map<string, (typeof words)[number]>();
  for (const word of words) {
    const lower = word.name.toLowerCase();
    if (!wordsByLower.has(lower)) wordsByLower.set(lower, word);
  }
  const expanded = expandPipeline(spell.body, {
    spell: spell.name,
    wordsByLower,
    env: new Map<string, RawValue>(),
    depth: 0,
    stack: [],
  });
  if (expanded.diagnostics.length > 0) {
    return { ok: false, diagnostics: expanded.diagnostics };
  }
  return {
    ok: true,
    name: spell.name,
    stages: expanded.stages.map((stage) => ({
      id: nextStageId(),
      rune: stage.rune,
      params: stage.params,
    })),
  };
}

export function stagesFromIr(spell: Pick<SpellIR, 'stages'>): EditorStage[] {
  return spell.stages.map((stage) => ({
    id: nextStageId(),
    rune: stage.rune,
    params: stage.params,
  }));
}

export function toSavedStages(
  stages: readonly Pick<EditorStage, 'rune' | 'params'>[],
): SavedSpellStage[] {
  return stages.map((stage) => ({ rune: stage.rune, params: stage.params }));
}

export function fromSavedStages(stages: readonly SavedSpellStage[]): EditorStage[] {
  return stages.map((stage) => ({
    id: nextStageId(),
    rune: stage.rune,
    params: stage.params,
  }));
}
