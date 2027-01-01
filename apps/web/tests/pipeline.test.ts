import { describe, expect, it } from 'vitest';
import { compileSpell } from '@arcane/core';
import type { Direction, ElementId, ParamValue, RuneName, SavedSpellStage, SpellForm } from '@arcane/schema';
import { content, fireballSource } from '../src/content';
import {
  compileDocument,
  formatDuration,
  formatNumber,
  formatParamValue,
  formatStage,
  initialParams,
  insertStage,
  moveStage,
  pipelineFromSource,
  removeStage,
  setStageParam,
  spellIdentifier,
  stageComplexity,
  stageIssues,
  stageSummary,
  stagesFromIr,
  stagesToSource,
  toSavedStages,
} from '../src/editor/pipeline';
import type { EditorStage } from '../src/editor/pipeline';

const num = (value: number): ParamValue => ({ kind: 'number', value });
const dur = (ms: number): ParamValue => ({ kind: 'duration', ms });
const element = (value: ElementId): ParamValue => ({ kind: 'element', value });
const direction = (value: Direction): ParamValue => ({ kind: 'direction', value });
const form = (value: SpellForm): ParamValue => ({ kind: 'form', value });

function makeStages(stages: SavedSpellStage[]): EditorStage[] {
  return stages.map((stage, index) => ({ id: `test-${index}`, rune: stage.rune, params: stage.params }));
}

function fireballStages(): EditorStage[] {
  return makeStages([
    { rune: 'DRAW', params: { r: num(4) } },
    { rune: 'FILTER', params: { element: element('Fire') } },
    { rune: 'TOPUP', params: { element: element('Fire'), min: num(8) } },
    { rune: 'CONDENSE', params: { density: num(3), mass: num(10) } },
    { rune: 'HEAT', params: { delta: num(200) } },
    { rune: 'PROPEL', params: { direction: direction('AIM'), speed: num(12) } },
    { rune: 'RELEASE', params: { form: form('projectile'), life: dur(3000) } },
  ]);
}

const FIREBALL_SOURCE_LINES = [
  'spell Fireball =',
  '  DRAW(r=4)',
  '  |> FILTER(element=Fire)',
  '  |> TOPUP(element=Fire, min=8)',
  '  |> CONDENSE(density=3, mass=10)',
  '  |> HEAT(delta=200)',
  '  |> PROPEL(direction=AIM, speed=12)',
  '  |> RELEASE(form=projectile, life=3s)',
  '',
];

describe('stage parameters', () => {
  it('prefills defaults and required enum choices only', () => {
    const draw = initialParams('DRAW');
    expect(draw.r?.kind).toBe('number');
    expect(draw.r?.kind === 'number' ? draw.r.value : 0).toBeGreaterThanOrEqual(1);

    expect(initialParams('SELF')).toEqual({ element: element('Air') });
    expect(initialParams('FILTER')).toEqual({ element: element('Air') });
    expect(initialParams('ATTUNE')).toEqual({ element: element('Air') });
    expect(initialParams('TOPUP')).toEqual({ element: element('Air') });
    expect(initialParams('CONDENSE')).toEqual({ density: num(3), mass: num(10) });
    expect(initialParams('HEAT')).toEqual({});
    expect(initialParams('PROPEL')).toEqual({ direction: direction('AIM') });
    expect(initialParams('RELEASE')).toEqual({ form: form('projectile'), life: dur(3000) });
  });

  it('flags missing and out-of-range parameters', () => {
    expect(stageIssues({ rune: 'HEAT', params: {} })).toEqual([
      { param: 'delta', message: 'Missing required parameter "delta"' },
    ]);
    expect(stageIssues({ rune: 'PROPEL', params: { direction: direction('AIM'), speed: num(0) } })).toEqual([
      { param: 'speed', message: 'Must be >= 0.1' },
    ]);
    expect(stageIssues({ rune: 'HEAT', params: { delta: num(10001) } })).toEqual([
      { param: 'delta', message: 'Must be <= 10000' },
    ]);
    expect(stageIssues({ rune: 'DRAW', params: { r: num(9) } })).toEqual([
      { param: 'r', message: 'Must be <= 8' },
    ]);
    expect(stageIssues({ rune: 'RELEASE', params: { form: form('projectile'), life: dur(0) } })).toEqual([
      { param: 'life', message: 'Must be >= 1 ms' },
    ]);
    expect(stageIssues({ rune: 'DRAW', params: { r: element('Fire') } })).toEqual([
      { param: 'r', message: 'Expected number value' },
    ]);
    expect(stageIssues({ rune: 'RELEASE', params: { form: form('projectile'), life: dur(500) } })).toEqual([]);
  });

  it('rejects malformed stages through the compiler', () => {
    const broken = makeStages([{ rune: 'DRAW', params: {} }, { rune: 'HEAT', params: {} }]);
    const compiled = compileDocument({ mode: 'graph', stages: broken, text: stagesToSource('Broken', broken) }, content);
    expect(compiled.ok).toBe(false);
    expect(compiled.diagnostics.map((diagnostic) => diagnostic.code)).toContain('MISSING_PARAM');
  });
});

describe('pipeline manipulation', () => {
  it('inserts runes in pipeline order no matter the click order', () => {
    let stages: EditorStage[] = [];
    const clicks: RuneName[] = ['RELEASE', 'HEAT', 'DRAW', 'CONDENSE', 'FILTER', 'HEAT', 'PROPEL'];
    for (const rune of clicks) {
      const result = insertStage(stages, rune);
      expect(result.stage.rune).toBe(rune);
      expect(result.stages).toContain(result.stage);
      stages = result.stages;
    }
    expect(stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'FILTER',
      'CONDENSE',
      'HEAT',
      'HEAT',
      'PROPEL',
      'RELEASE',
    ]);
  });

  it('removes and reorders stages without touching the input', () => {
    const stages = fireballStages();
    const removed = removeStage(stages, 'test-0');
    expect(removed.map((stage) => stage.rune)).toEqual(['FILTER', 'TOPUP', 'CONDENSE', 'HEAT', 'PROPEL', 'RELEASE']);
    expect(removeStage(stages, 'missing')).toBe(stages);

    const movedDown = moveStage(stages, 'test-4', 1);
    expect(movedDown.map((stage) => stage.rune).slice(4, 6)).toEqual(['PROPEL', 'HEAT']);
    expect(moveStage(stages, 'test-0', -1)).toBe(stages);
    expect(moveStage(stages, 'test-6', 1)).toBe(stages);
    expect(moveStage(stages, 'missing', 1)).toBe(stages);
  });

  it('updates parameters immutably and ignores no-op edits', () => {
    const stages = fireballStages();
    const updated = setStageParam(stages, 'test-4', 'delta', num(300));
    expect(updated[4]?.params.delta).toEqual(num(300));
    expect(stages[4]?.params.delta).toEqual(num(200));
    expect(setStageParam(stages, 'test-4', 'delta', num(200))).toBe(stages);
    expect(setStageParam(stages, 'missing', 'delta', num(1))).toBe(stages);

    const cleared = setStageParam(updated, 'test-4', 'delta', undefined);
    expect(cleared[4]?.params.delta).toBeUndefined();
    expect(Object.keys(cleared[4]?.params ?? {})).toEqual([]);
    expect(setStageParam(cleared, 'test-4', 'delta', undefined)).toBe(cleared);
  });
});

describe('source generation', () => {
  it('formats numbers, durations and values for source code', () => {
    expect(formatNumber(4)).toBe('4');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(-0.0000001)).toBe('0');
    expect(formatDuration(3000)).toBe('3s');
    expect(formatDuration(2000)).toBe('2s');
    expect(formatDuration(1500)).toBe('1500ms');
    expect(formatDuration(50)).toBe('50ms');
    expect(formatParamValue(element('Fire'))).toBe('Fire');
    expect(formatParamValue(direction('AIM'))).toBe('AIM');
    expect(formatParamValue(form('projectile'))).toBe('projectile');
  });

  it('sanitizes spell identifiers', () => {
    expect(spellIdentifier('Fireball')).toBe('Fireball');
    expect(spellIdentifier(' Fire Ball! ')).toBe('Fire_Ball');
    expect(spellIdentifier('123')).toBe('_123');
    expect(spellIdentifier('!!!')).toBe('Spell');
    expect(spellIdentifier('   ')).toBe('Spell');
  });

  it('generates canonical source for the reference fireball', () => {
    const stages = fireballStages();
    const source = stagesToSource('Fireball', stages);
    expect(source).toBe(FIREBALL_SOURCE_LINES.join('\n'));
    expect(stagesToSource('Fireball', [])).toBe('');
    expect(formatStage(stages[4] as EditorStage)).toBe('HEAT(delta=200)');
    expect(stageSummary(stages[2] as EditorStage)).toBe('element=Fire · min=8');
    expect(stageSummary({ rune: 'HEAT', params: {} })).toBe('delta=?');
  });

  it('round-trips generated source through the compiler and back to a graph', () => {
    const stages = fireballStages();
    const source = stagesToSource('Fireball', stages);

    const compiled = compileSpell(source, { content });
    expect(compiled.ok).toBe(true);
    expect(compiled.spell?.complexity).toBe(26);
    expect(compiled.spell?.castMtCost).toBe(13);

    const derived = pipelineFromSource(source);
    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(derived.name).toBe('Fireball');
    expect(toSavedStages(derived.stages)).toEqual(toSavedStages(stages));
  });

  it('keeps canonical graph source identical when derived from the reference spell', () => {
    const compiled = compileSpell(fireballSource, { content });
    expect(compiled.ok).toBe(true);
    if (!compiled.ok || !compiled.spell) return;
    const stages = stagesFromIr(compiled.spell);
    const generated = stagesToSource(compiled.spell.name, stages);
    expect(generated).toBe(FIREBALL_SOURCE_LINES.join('\n'));
    const derived = pipelineFromSource(generated);
    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(toSavedStages(derived.stages)).toEqual(toSavedStages(stages));
  });

  it('splits complexity per stage so the reference sums to 26', () => {
    const stages = fireballStages();
    const byRune = Object.fromEntries(
      stages.map((stage) => [stage.rune, stageComplexity(stage, content)]),
    );
    expect(byRune).toEqual({
      DRAW: 4,
      FILTER: 3,
      TOPUP: 4,
      CONDENSE: 8,
      HEAT: 2,
      PROPEL: 2,
      RELEASE: 3,
    });
    const total = stages.reduce((sum, stage) => sum + stageComplexity(stage, content), 0);
    expect(total).toBe(26);
  });
});

describe('deriving a graph from text', () => {
  it('expands words and fills default parameters', () => {
    const source = [
      'word BOLT(temp) = FILTER(element=Fire) |> CONDENSE() |> HEAT(delta=temp)',
      '',
      'spell Firebolt =',
      '  DRAW(r=4)',
      '  |> BOLT(temp=100)',
      '  |> RELEASE(form=projectile, life=2s)',
      '',
    ].join('\n');
    const derived = pipelineFromSource(source);
    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(derived.name).toBe('Firebolt');
    expect(derived.stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'FILTER',
      'CONDENSE',
      'HEAT',
      'RELEASE',
    ]);
    expect(derived.stages[2]?.params).toEqual({ density: num(3), mass: num(10) });
    expect(derived.stages[3]?.params).toEqual({ delta: num(100) });
    expect(derived.stages[4]?.params).toEqual({ form: form('projectile'), life: dur(2000) });

    const regenerated = stagesToSource(derived.name, derived.stages);
    const compiled = compileSpell(regenerated, { content });
    expect(compiled.ok).toBe(true);
    expect(compiled.spell?.complexity).toBe(20);
  });

  it('allows structurally invalid pipelines so the graph can show diagnostics', () => {
    const source = [
      'spell Backwards =',
      '  DRAW(r=4)',
      '  |> CONDENSE()',
      '  |> RELEASE(form=projectile)',
      '  |> HEAT(delta=5)',
      '',
    ].join('\n');
    const derived = pipelineFromSource(source);
    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    const compiled = compileDocument(
      { mode: 'graph', stages: derived.stages, text: stagesToSource(derived.name, derived.stages) },
      content,
    );
    expect(compiled.ok).toBe(false);
    expect(compiled.diagnostics.map((diagnostic) => diagnostic.code)).toContain('STAGE_AFTER_RELEASE');
    expect(compiled.diagnostics.find((d) => d.code === 'STAGE_AFTER_RELEASE')?.stageIndex).toBe(3);
  });

  it('reports parse, empty-source and expansion failures', () => {
    const parseFailure = pipelineFromSource('spell Broken = DRAW(r=4) |> HEAT(');
    expect(parseFailure.ok).toBe(false);
    if (!parseFailure.ok) {
      expect(parseFailure.diagnostics[0]?.code).toBe('PARSE_ERROR');
    }

    const noSpell = pipelineFromSource('word ONLY() = HEAT(delta=1)');
    expect(noSpell.ok).toBe(false);
    if (!noSpell.ok) {
      expect(noSpell.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(['NO_SPELL']);
    }

    const unknown = pipelineFromSource('spell S = DRAW(r=4) |> TELEPORT()');
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(['UNKNOWN_RUNE']);
    }
  });

  it('treats an empty graph pipeline as non-compilable without diagnostics', () => {
    const compiled = compileDocument({ mode: 'graph', stages: [], text: '' }, content);
    expect(compiled).toEqual({ ok: false, diagnostics: [] });
    const emptyText = compileDocument({ mode: 'text', stages: [], text: '' }, content);
    expect(emptyText.ok).toBe(false);
    expect(emptyText.diagnostics.length).toBeGreaterThan(0);
  });
});
