import { useMemo } from 'react';
import { compileSpell } from '@arcane/core';
import type { SavedSpell } from '@arcane/schema';
import { content } from '../content';
import { useEditorStore } from './store';

function entryIsValid(entry: SavedSpell): boolean {
  if (entry.mode === 'graph' && entry.stages.length === 0) return false;
  return compileSpell(entry.source, { content }).ok;
}

export function SpellbookBar() {
  const entries = useEditorStore((state) => state.entries);
  const activeId = useEditorStore((state) => state.activeId);
  const name = useEditorStore((state) => state.name);
  const dirty = useEditorStore((state) => state.dirty);
  const selectSpell = useEditorStore((state) => state.selectSpell);
  const newSpell = useEditorStore((state) => state.newSpell);
  const saveSpell = useEditorStore((state) => state.saveSpell);
  const saveCopy = useEditorStore((state) => state.saveCopy);
  const deleteSpell = useEditorStore((state) => state.deleteSpell);
  const setName = useEditorStore((state) => state.setName);

  const validity = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const entry of entries) map[entry.id] = entryIsValid(entry);
    return map;
  }, [entries]);

  const canSave = name.trim() !== '';
  const status = dirty ? 'Unsaved changes' : activeId !== null ? 'Saved' : 'New draft';

  return (
    <div className="spellbook">
      <div className="spellbook-head">
        <span className="field-label">Spellbook</span>
        <button type="button" className="btn small" onClick={() => newSpell()}>
          New
        </button>
      </div>
      <ul className="spellbook-list" aria-label="Saved spells">
        {entries.length === 0 && <li className="spellbook-empty muted">No saved spells yet.</li>}
        {entries.map((entry) => {
          const valid = validity[entry.id] ?? true;
          const active = entry.id === activeId;
          return (
            <li key={entry.id}>
              <button
                type="button"
                className={active ? 'spellbook-item active' : 'spellbook-item'}
                aria-current={active ? 'true' : undefined}
                data-spell-id={entry.id}
                onClick={() => selectSpell(entry.id)}
              >
                <span className="spellbook-name">{entry.name}</span>
                <span className="spellbook-tags">
                  {!valid && (
                    <span className="spell-flag" title="Draft with compile errors">
                      !
                    </span>
                  )}
                  <span className="spell-mode">{entry.mode}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <label className="field">
        <span className="field-label">Spell name</span>
        <input
          type="text"
          value={name}
          spellCheck={false}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="button-row spellbook-actions">
        <button
          type="button"
          className="btn primary small"
          onClick={() => saveSpell()}
          disabled={!canSave}
        >
          Save
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => saveCopy()}
          disabled={!canSave}
        >
          Save copy
        </button>
        <button
          type="button"
          className="btn small danger"
          onClick={() => activeId !== null && deleteSpell(activeId)}
          disabled={activeId === null}
        >
          Delete
        </button>
        <span className={dirty ? 'save-status dirty' : 'save-status muted'}>{status}</span>
      </div>
    </div>
  );
}
