import { useState } from 'react';
import type { ParamSpec } from '@arcane/core';
import { DIRECTIONS, ELEMENT_IDS, SPELL_FORMS } from '@arcane/schema';
import type { CompileResult, Direction, ElementId, ParamValue, SpellForm } from '@arcane/schema';
import { content } from '../content';
import { KIND_LABELS, runeCatalog } from './catalog';
import { formatNumber, stageComplexity, stageIssues } from './pipeline';
import type { EditorStage } from './pipeline';
import { useEditorStore } from './store';

export interface RuneInspectorProps {
  stage: EditorStage | null;
  index: number;
  total: number;
  compiled: CompileResult;
}

function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function NumberParamField({
  stageId,
  spec,
  value,
}: {
  stageId: string;
  spec: ParamSpec;
  value: ParamValue | undefined;
}) {
  const setParam = useEditorStore((state) => state.setParam);
  const [draft, setDraft] = useState(value?.kind === 'number' ? formatNumber(value.value) : '');
  const invalid = draft.trim() !== '' && parseDecimal(draft) === null;
  const placeholder =
    spec.required ? 'required' : spec.default !== undefined ? String(spec.default) : 'optional';

  return (
    <input
      type="text"
      inputMode="decimal"
      className={invalid ? 'param-input invalid' : 'param-input'}
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      data-param={spec.name}
      aria-invalid={invalid}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const parsed = parseDecimal(text);
        if (text.trim() === '') setParam(stageId, spec.name, undefined);
        else if (parsed !== null) setParam(stageId, spec.name, { kind: 'number', value: parsed });
      }}
    />
  );
}

function DurationParamField({
  stageId,
  spec,
  value,
}: {
  stageId: string;
  spec: ParamSpec;
  value: ParamValue | undefined;
}) {
  const setParam = useEditorStore((state) => state.setParam);
  const [draft, setDraft] = useState(
    value?.kind === 'duration' ? formatNumber(value.ms / 1000) : '',
  );
  const parsed = parseDecimal(draft);
  const invalid = draft.trim() !== '' && (parsed === null || parsed < 0);
  const placeholder =
    typeof spec.default === 'number' ? formatNumber(spec.default / 1000) : 'seconds';

  return (
    <input
      type="text"
      inputMode="decimal"
      className={invalid ? 'param-input invalid' : 'param-input'}
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      data-param={spec.name}
      aria-invalid={invalid}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const next = parseDecimal(text);
        if (text.trim() === '') setParam(stageId, spec.name, undefined);
        else if (next !== null && next >= 0) {
          setParam(stageId, spec.name, { kind: 'duration', ms: Math.round(next * 1000) });
        }
      }}
    />
  );
}

type EnumKind = 'element' | 'direction' | 'form';

const ENUM_OPTIONS: Record<EnumKind, readonly string[]> = {
  element: ELEMENT_IDS,
  direction: DIRECTIONS,
  form: SPELL_FORMS,
};

function enumCurrent(kind: EnumKind, value: ParamValue | undefined): string {
  if (value === undefined) return '';
  if (kind === 'element' && value.kind === 'element') return value.value;
  if (kind === 'direction' && value.kind === 'direction') return value.value;
  if (kind === 'form' && value.kind === 'form') return value.value;
  return '';
}

function enumParam(kind: EnumKind, raw: string): ParamValue {
  if (kind === 'element') return { kind: 'element', value: raw as ElementId };
  if (kind === 'direction') return { kind: 'direction', value: raw as Direction };
  return { kind: 'form', value: raw as SpellForm };
}

function EnumParamField({
  stageId,
  spec,
  kind,
  value,
}: {
  stageId: string;
  spec: ParamSpec;
  kind: EnumKind;
  value: ParamValue | undefined;
}) {
  const setParam = useEditorStore((state) => state.setParam);
  const current = enumCurrent(kind, value);
  return (
    <select
      className="param-input"
      value={current}
      data-param={spec.name}
      onChange={(event) => setParam(stageId, spec.name, enumParam(kind, event.target.value))}
    >
      {current === '' && (
        <option value="" disabled>
          Choose…
        </option>
      )}
      {ENUM_OPTIONS[kind].map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

function ParamField({
  stageId,
  spec,
  value,
}: {
  stageId: string;
  spec: ParamSpec;
  value: ParamValue | undefined;
}) {
  if (spec.type === 'number') {
    return <NumberParamField stageId={stageId} spec={spec} value={value} />;
  }
  if (spec.type === 'duration') {
    return <DurationParamField stageId={stageId} spec={spec} value={value} />;
  }
  return <EnumParamField stageId={stageId} spec={spec} kind={spec.type} value={value} />;
}

export function RuneInspector({ stage, index, total, compiled }: RuneInspectorProps) {
  const moveStage = useEditorStore((state) => state.moveStage);
  const removeStage = useEditorStore((state) => state.removeStage);

  if (!stage) {
    return (
      <div className="inspector inspector-empty">
        <p className="muted">
          Select a rune to edit its parameters, or click a palette rune to add one. Rune kinds slot
          into pipeline order automatically: source → flow → body → modifier → release.
        </p>
      </div>
    );
  }

  const entry = runeCatalog[stage.rune];
  const issues = stageIssues(stage);
  const generalIssues = issues.filter((issue) => issue.param === undefined);
  const stageDiagnostics = compiled.diagnostics.filter(
    (diagnostic) => diagnostic.stageIndex === index,
  );

  return (
    <div className="inspector" data-rune={stage.rune}>
      <div className="inspector-head">
        <span className={`inspector-glyph kind-${entry.kind}`} aria-hidden="true">
          {entry.glyph}
        </span>
        <div className="inspector-title">
          <strong>{entry.displayName}</strong>
          <span className="muted">
            {KIND_LABELS[entry.kind]} · complexity +{stageComplexity(stage, content)} · MT cost{' '}
            {entry.mtCost}
          </span>
        </div>
      </div>
      <p className="muted">{entry.description}</p>
      {entry.params.length === 0 && (
        <p className="muted">This rune has no parameters.</p>
      )}
      {entry.params.length > 0 && (
        <div className="param-grid">
          {entry.params.map((spec) => {
            const paramIssues = issues.filter((issue) => issue.param === spec.name);
            return (
              <label className="field" key={spec.name}>
                <span className="field-label">
                  {spec.name}
                  {spec.required ? ' *' : ''}
                  {spec.type === 'duration' ? ' (s)' : ''}
                </span>
                <ParamField
                  key={`${stage.id}:${spec.name}`}
                  stageId={stage.id}
                  spec={spec}
                  value={stage.params[spec.name]}
                />
                {paramIssues.map((issue, issueIndex) => (
                  <span className="field-error" key={issueIndex}>
                    {issue.message}
                  </span>
                ))}
              </label>
            );
          })}
        </div>
      )}
      {generalIssues.map((issue, issueIndex) => (
        <p className="field-error" key={issueIndex}>
          {issue.message}
        </p>
      ))}
      {stageDiagnostics.length > 0 && (
        <div className="diagnostics">
          {stageDiagnostics.map((diagnostic, diagnosticIndex) => (
            <p key={`${diagnostic.code}-${diagnosticIndex}`}>
              <code>{diagnostic.code}</code> {diagnostic.message}
            </p>
          ))}
        </div>
      )}
      <div className="button-row">
        <button
          type="button"
          className="btn small"
          onClick={() => moveStage(stage.id, -1)}
          disabled={index <= 0}
        >
          Move up
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => moveStage(stage.id, 1)}
          disabled={index >= total - 1}
        >
          Move down
        </button>
        <button type="button" className="btn small danger" onClick={() => removeStage(stage.id)}>
          Remove
        </button>
      </div>
    </div>
  );
}
