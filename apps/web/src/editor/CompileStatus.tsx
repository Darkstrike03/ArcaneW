import type { CompileResult, EditorMode } from '@arcane/schema';

function formatLocation(line?: number, column?: number): string {
  if (line === undefined) return '';
  if (column === undefined) return ` (line ${line})`;
  return ` (line ${line}, col ${column})`;
}

export function CompileStatus({ compiled, mode }: { compiled: CompileResult; mode: EditorMode }) {
  if (compiled.ok && compiled.spell) {
    return (
      <p className="compile-preview">
        {compiled.spell.name} · complexity {compiled.spell.complexity} → cast MT cost{' '}
        {compiled.spell.castMtCost}
      </p>
    );
  }
  if (compiled.diagnostics.length === 0) {
    return <p className="compile-preview error">Empty pipeline — add runes from the palette.</p>;
  }
  return (
    <div className="diagnostics compile-diagnostics" role="status">
      {compiled.diagnostics.map((diagnostic, index) => (
        <p key={`${diagnostic.code}-${index}`}>
          <code>{diagnostic.code}</code> {diagnostic.message}
          {mode === 'text' ? formatLocation(diagnostic.line, diagnostic.column) : ''}
        </p>
      ))}
    </div>
  );
}
