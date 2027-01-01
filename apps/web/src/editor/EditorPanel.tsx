import { useEffect, useState } from 'react';
import type { CompileResult, Diagnostic, EditorMode } from '@arcane/schema';
import { CompileStatus } from './CompileStatus';
import { RuneInspector } from './RuneInspector';
import { RunePalette } from './RunePalette';
import { RunePipeline } from './RunePipeline';
import { SpellbookBar } from './SpellbookBar';
import { useEditorStore } from './store';

function formatDiagnosticLocation(diagnostic: Diagnostic): string {
  if (diagnostic.line === undefined) return '';
  if (diagnostic.column === undefined) return ` (line ${diagnostic.line})`;
  return ` (line ${diagnostic.line}, col ${diagnostic.column})`;
}

function GraphEditor({ compiled }: { compiled: CompileResult }) {
  const stages = useEditorStore((state) => state.stages);
  const selectedStageId = useEditorStore((state) => state.selectedStageId);
  const text = useEditorStore((state) => state.text);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const selectedIndex = stages.findIndex((stage) => stage.id === selectedStageId);
  const selectedStage = selectedIndex >= 0 ? (stages[selectedIndex] ?? null) : null;

  const handleCopy = () => {
    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (!clipboard) return;
    clipboard
      .writeText(text)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  return (
    <>
      <CompileStatus compiled={compiled} mode="graph" />
      <RunePalette />
      <RunePipeline compiled={compiled} />
      <RuneInspector
        stage={selectedStage}
        index={selectedIndex}
        total={stages.length}
        compiled={compiled}
      />
      <details className="source-preview">
        <summary>Generated .arcane source</summary>
        <pre className="source-code">{text === '' ? '(empty pipeline)' : text}</pre>
        <button
          type="button"
          className="btn small"
          onClick={handleCopy}
          disabled={text === ''}
        >
          {copied ? 'Copied' : 'Copy source'}
        </button>
      </details>
    </>
  );
}

function TextEditor({ compiled }: { compiled: CompileResult }) {
  const text = useEditorStore((state) => state.text);
  const setText = useEditorStore((state) => state.setText);
  return (
    <>
      <label className="field">
        <span className="field-label">Spell source</span>
        <textarea
          className="spell-editor"
          value={text}
          spellCheck={false}
          aria-label="Spell source"
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <CompileStatus compiled={compiled} mode="text" />
      <p className="muted">
        Source mode supports word definitions, macros and comments. Switching to Graph expands
        words into a flat pipeline and drops extra definitions.
      </p>
    </>
  );
}

export function EditorPanel({ compiled }: { compiled: CompileResult }) {
  const mode = useEditorStore((state) => state.mode);
  const [notice, setNotice] = useState<Diagnostic[] | null>(null);

  const handleSetMode = (next: EditorMode) => {
    const result = useEditorStore.getState().setMode(next);
    setNotice(result.ok ? null : result.diagnostics);
  };

  return (
    <aside className="editor-panel">
      <div className="panel-head">
        <h1>Research</h1>
        <p className="muted">
          Compose a spell as a rune pipeline or as editable source, then cast it in the chamber on
          the right. The dashed ring is your domain: 2 cells per MT.
        </p>
      </div>
      <SpellbookBar />
      <div className="mode-tabs" role="tablist" aria-label="Authoring mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'graph'}
          className={mode === 'graph' ? 'mode-tab active' : 'mode-tab'}
          onClick={() => handleSetMode('graph')}
        >
          Graph
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'text'}
          className={mode === 'text' ? 'mode-tab active' : 'mode-tab'}
          onClick={() => handleSetMode('text')}
        >
          Text
        </button>
      </div>
      {notice && (
        <div className="diagnostics mode-notice" role="alert">
          <p className="cast-status error">Can&apos;t switch to Graph — fix the source first</p>
          {notice.map((diagnostic, index) => (
            <p key={`${diagnostic.code}-${index}`}>
              <code>{diagnostic.code}</code> {diagnostic.message}
              {formatDiagnosticLocation(diagnostic)}
            </p>
          ))}
        </div>
      )}
      {mode === 'graph' ? <GraphEditor compiled={compiled} /> : <TextEditor compiled={compiled} />}
    </aside>
  );
}
