import { KIND_LABELS, KIND_ORDER, runesByKind } from './catalog';
import { useEditorStore } from './store';

export function RunePalette() {
  const addRune = useEditorStore((state) => state.addRune);
  const mode = useEditorStore((state) => state.mode);

  return (
    <div className="palette" aria-label="Rune palette">
      {KIND_ORDER.map((kind) => (
        <div className="palette-row" key={kind}>
          <span className={`palette-kind kind-${kind}`}>{KIND_LABELS[kind]}</span>
          <div className="palette-chips">
            {runesByKind[kind].map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`rune-chip kind-${kind}`}
                title={`${entry.description} (MT cost ${entry.mtCost})`}
                aria-label={`Add ${entry.displayName} rune`}
                data-rune={entry.id}
                disabled={mode !== 'graph'}
                onClick={() => addRune(entry.id)}
              >
                <span className="rune-glyph" aria-hidden="true">
                  {entry.glyph}
                </span>
                <span>{entry.displayName}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
