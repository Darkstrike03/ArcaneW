import { describe, expect, it } from 'vitest';
import type { ParamValue } from '@arcane/schema';
import { content, fireballSource } from '../src/content';
import { compileDocument } from '../src/editor/pipeline';
import { FIREBALL_ENTRY_ID, SPELLBOOK_STORAGE_KEY } from '../src/editor/spellbook';
import type { KeyValueStorage } from '../src/editor/spellbook';
import { createEditorStore } from '../src/editor/store';
import type { EditorDeps } from '../src/editor/store';

const num = (value: number): ParamValue => ({ kind: 'number', value });

interface MemoryStorage extends KeyValueStorage {
  data: Map<string, string>;
}

function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function setup(overrides: Partial<EditorDeps> = {}) {
  const storage = overrides.storage === undefined ? memoryStorage() : overrides.storage;
  let counter = 0;
  const confirmCalls: string[] = [];
  let confirmAnswer = true;
  const store = createEditorStore({
    now: () => 100,
    makeId: () => {
      counter += 1;
      return `spell-${counter}`;
    },
    confirm: (message) => {
      confirmCalls.push(message);
      return confirmAnswer;
    },
    ...overrides,
    storage,
  });
  return {
    store,
    storage,
    confirmCalls,
    setConfirmAnswer: (value: boolean) => {
      confirmAnswer = value;
    },
  };
}

function compileCurrent(store: ReturnType<typeof setup>['store']) {
  const state = store.getState();
  return compileDocument({ mode: state.mode, stages: state.stages, text: state.text }, content);
}

function persisted(store: ReturnType<typeof setup>['store'], storage: MemoryStorage) {
  const raw = storage.data.get(SPELLBOOK_STORAGE_KEY);
  if (raw === undefined) return null;
  return JSON.parse(raw) as { version: number; activeId: string | null; entries: { id: string; name: string }[] };
}

describe('editor store: spellbook lifecycle', () => {
  it('boots from the seeded Fireball and persists the seed', () => {
    const { store, storage } = setup();
    const state = store.getState();
    expect(state.entries).toHaveLength(1);
    expect(state.activeId).toBe(FIREBALL_ENTRY_ID);
    expect(state.name).toBe('Fireball');
    expect(state.mode).toBe('graph');
    expect(state.stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'FILTER',
      'TOPUP',
      'CONDENSE',
      'HEAT',
      'PROPEL',
      'RELEASE',
    ]);
    expect(state.text.startsWith('spell Fireball =\n')).toBe(true);
    expect(state.dirty).toBe(false);
    expect(state.selectedStageId).toBeNull();

    const saved = persisted(store, storage);
    expect(saved?.entries.map((entry) => entry.name)).toEqual(['Fireball']);
    expect(saved?.activeId).toBe(FIREBALL_ENTRY_ID);
  });

  it('builds, validates, saves and reloads a new spell from the graph', () => {
    const { store, storage } = setup();
    store.getState().newSpell();
    expect(store.getState().activeId).toBeNull();
    expect(store.getState().name).toBe('NewSpell');
    expect(store.getState().stages).toEqual([]);
    expect(store.getState().dirty).toBe(false);
    expect(store.getState().documentEpoch).toBe(1);

    store.getState().setName('Spark');
    store.getState().addRune('RELEASE');
    store.getState().addRune('DRAW');
    store.getState().addRune('CONDENSE');
    store.getState().addRune('HEAT');
    const state = store.getState();
    expect(state.stages.map((stage) => stage.rune)).toEqual(['DRAW', 'CONDENSE', 'HEAT', 'RELEASE']);
    expect(state.text).toBe(
      ['spell Spark =', '  DRAW(r=4)', '  |> CONDENSE(density=3, mass=10)', '  |> HEAT()', '  |> RELEASE(form=projectile, life=3s)', ''].join(
        '\n',
      ),
    );
    expect(state.dirty).toBe(true);

    const heat = state.stages[2];
    expect(heat).toBeDefined();
    expect(state.selectedStageId).toBe(heat?.id);

    const invalid = compileCurrent(store);
    expect(invalid.ok).toBe(false);
    expect(invalid.diagnostics.map((diagnostic) => diagnostic.code)).toContain('MISSING_PARAM');

    store.getState().setParam(heat!.id, 'delta', num(200));
    const compiled = compileCurrent(store);
    expect(compiled.ok).toBe(true);
    expect(compiled.spell?.complexity).toBe(17);
    expect(compiled.spell?.castMtCost).toBe(9);

    const epochBeforeSave = store.getState().documentEpoch;
    store.getState().saveSpell();
    const savedState = store.getState();
    expect(savedState.activeId).toBe('spell-1');
    expect(savedState.dirty).toBe(false);
    expect(savedState.documentEpoch).toBe(epochBeforeSave);
    expect(savedState.entries.map((entry) => entry.name)).toEqual(['Fireball', 'Spark']);
    const savedEntry = savedState.entries[1];
    expect(savedEntry?.mode).toBe('graph');
    expect(savedEntry?.stages).toHaveLength(4);
    expect(savedEntry?.source).toBe(savedState.text);

    const saved = persisted(store, storage);
    expect(saved?.activeId).toBe('spell-1');
    expect(saved?.entries).toHaveLength(2);

    const reloaded = createEditorStore({ storage, now: () => 200, confirm: () => true });
    expect(reloaded.getState().activeId).toBe('spell-1');
    expect(reloaded.getState().name).toBe('Spark');
    expect(reloaded.getState().stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'CONDENSE',
      'HEAT',
      'RELEASE',
    ]);
    expect(reloaded.getState().dirty).toBe(false);
  });

  it('keeps invalid drafts saveable and loadable', () => {
    const { store, storage } = setup();
    store.getState().newSpell();
    store.getState().addRune('DRAW');
    store.getState().addRune('CONDENSE');
    store.getState().addRune('HEAT');
    store.getState().addRune('RELEASE');
    expect(compileCurrent(store).ok).toBe(false);
    store.getState().saveSpell();
    expect(store.getState().entries).toHaveLength(2);
    expect(store.getState().dirty).toBe(false);

    const reloaded = createEditorStore({ storage, now: () => 200 });
    expect(reloaded.getState().name).toBe('NewSpell');
    expect(reloaded.getState().stages).toHaveLength(4);
    const compiled = compileDocument(
      {
        mode: reloaded.getState().mode,
        stages: reloaded.getState().stages,
        text: reloaded.getState().text,
      },
      content,
    );
    expect(compiled.ok).toBe(false);
    expect(compiled.diagnostics.map((diagnostic) => diagnostic.code)).toContain('MISSING_PARAM');
  });

  it('saves a copy under a new id and source name', () => {
    const { store, storage } = setup();
    const epoch = store.getState().documentEpoch;
    store.getState().saveCopy();
    const state = store.getState();
    expect(state.entries.map((entry) => entry.name)).toEqual(['Fireball', 'Fireball Copy']);
    expect(state.name).toBe('Fireball Copy');
    expect(state.activeId).toBe('spell-1');
    expect(state.dirty).toBe(false);
    expect(state.documentEpoch).toBe(epoch + 1);
    expect(state.text.startsWith('spell Fireball_Copy =\n')).toBe(true);
    expect(state.entries[1]?.source).toBe(state.text);
    expect(persisted(store, storage)?.activeId).toBe('spell-1');
    expect(compileCurrent(store).spell?.complexity).toBe(26);
  });

  it('ignores blank names when saving', () => {
    const { store } = setup();
    store.getState().addRune('HEAT');
    store.getState().setName('   ');
    store.getState().saveSpell();
    expect(store.getState().entries).toHaveLength(1);
    expect(store.getState().dirty).toBe(true);
  });

  it('prompts before discarding unsaved changes on select and new', () => {
    const { store, confirmCalls, setConfirmAnswer } = setup();
    const fireballId = store.getState().activeId as string;
    store.getState().saveCopy();
    const copyId = store.getState().activeId as string;
    store.getState().addRune('HEAT');
    expect(store.getState().dirty).toBe(true);

    setConfirmAnswer(false);
    store.getState().selectSpell(fireballId);
    expect(store.getState().activeId).toBe(copyId);
    expect(store.getState().dirty).toBe(true);
    store.getState().newSpell();
    expect(store.getState().activeId).toBe(copyId);
    expect(confirmCalls).toHaveLength(2);

    setConfirmAnswer(true);
    store.getState().selectSpell(fireballId);
    expect(store.getState().activeId).toBe(fireballId);
    expect(store.getState().dirty).toBe(false);
    expect(confirmCalls).toHaveLength(3);
    expect(confirmCalls[0]).toMatch(/unsaved/i);
  });

  it('deletes entries and falls back to another spell or a blank draft', () => {
    const { store, confirmCalls, setConfirmAnswer, storage } = setup();
    store.getState().saveCopy();
    const copyId = store.getState().activeId as string;
    const fireballId = FIREBALL_ENTRY_ID;

    setConfirmAnswer(false);
    store.getState().deleteSpell(fireballId);
    expect(store.getState().entries).toHaveLength(2);
    expect(confirmCalls[0]).toMatch(/Delete "Fireball"/);

    setConfirmAnswer(true);
    store.getState().deleteSpell(fireballId);
    expect(store.getState().entries.map((entry) => entry.id)).toEqual([copyId]);
    expect(store.getState().activeId).toBe(copyId);
    expect(persisted(store, storage)?.activeId).toBe(copyId);

    store.getState().deleteSpell('missing');
    expect(store.getState().entries).toHaveLength(1);

    const epoch = store.getState().documentEpoch;
    store.getState().deleteSpell(copyId);
    expect(store.getState().entries).toEqual([]);
    expect(store.getState().activeId).toBeNull();
    expect(store.getState().name).toBe('NewSpell');
    expect(store.getState().stages).toEqual([]);
    expect(store.getState().dirty).toBe(false);
    expect(store.getState().documentEpoch).toBe(epoch + 1);
    expect(persisted(store, storage)).toEqual({ version: 1, entries: [], activeId: null });
  });

  it('deletes inactive entries without touching the open document', () => {
    const { store } = setup();
    store.getState().saveCopy();
    const copyId = store.getState().activeId as string;
    store.getState().saveCopy();
    const secondCopyId = store.getState().activeId as string;
    store.getState().selectSpell(copyId);
    const epoch = store.getState().documentEpoch;

    store.getState().deleteSpell(FIREBALL_ENTRY_ID);
    expect(store.getState().activeId).toBe(copyId);
    expect(store.getState().documentEpoch).toBe(epoch);
    expect(store.getState().entries.map((entry) => entry.id)).toEqual([copyId, secondCopyId]);
  });
});

describe('editor store: graph editing', () => {
  it('keeps text and graph in sync and ignores non-graph edits in text mode', () => {
    const { store } = setup();
    store.getState().addRune('FILTER');
    const state = store.getState();
    expect(state.stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'FILTER',
      'TOPUP',
      'FILTER',
      'CONDENSE',
      'HEAT',
      'PROPEL',
      'RELEASE',
    ]);
    expect(state.text.split('\n')[4]).toBe('  |> FILTER(element=Air)');
    expect(state.dirty).toBe(true);

    const added = state.stages[3]!;
    store.getState().setParam(added.id, 'element', { kind: 'element', value: 'Water' });
    expect(store.getState().text).toContain('  |> FILTER(element=Water)');

    store.getState().moveStage(added.id, -1);
    expect(store.getState().stages[2]?.id).toBe(added.id);
    store.getState().moveStage(added.id, -1);
    expect(store.getState().stages[1]?.id).toBe(added.id);

    store.getState().removeStage(added.id);
    expect(store.getState().stages).toHaveLength(7);
    expect(store.getState().selectedStageId).toBeNull();

    store.getState().selectStage(state.stages[0]!.id);
    expect(store.getState().selectedStageId).toBe(state.stages[0]!.id);
    store.getState().selectStage(null);
    expect(store.getState().selectedStageId).toBeNull();
  });
});

describe('editor store: text mode', () => {
  it('switches to text, accepts a macro source and derives an equivalent graph', () => {
    const { store } = setup();
    expect(store.getState().setMode('text')).toEqual({ ok: true, diagnostics: [] });
    expect(store.getState().mode).toBe('text');
    expect(store.getState().stages).toEqual([]);
    expect(store.getState().dirty).toBe(false);
    expect(store.getState().text.startsWith('spell Fireball =\n')).toBe(true);

    store.getState().setText(fireballSource);
    expect(store.getState().dirty).toBe(true);
    const compiled = compileCurrent(store);
    expect(compiled.ok).toBe(true);
    expect(compiled.spell?.name).toBe('Fireball');

    const result = store.getState().setMode('graph');
    expect(result).toEqual({ ok: true, diagnostics: [] });
    const state = store.getState();
    expect(state.mode).toBe('graph');
    expect(state.name).toBe('Fireball');
    expect(state.stages.map((stage) => stage.rune)).toEqual([
      'DRAW',
      'FILTER',
      'TOPUP',
      'CONDENSE',
      'HEAT',
      'PROPEL',
      'RELEASE',
    ]);
    expect(state.text).not.toContain('word ');
    expect(state.text.startsWith('spell Fireball =\n')).toBe(true);
    expect(state.dirty).toBe(true);
    expect(compileCurrent(store).spell?.complexity).toBe(26);
    expect(compileCurrent(store).spell?.castMtCost).toBe(13);
  });

  it('stays in text mode when the source cannot be derived', () => {
    const { store } = setup();
    store.getState().setMode('text');
    store.getState().setText('spell Broken = DRAW(');
    const result = store.getState().setMode('graph');
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('PARSE_ERROR');
    expect(store.getState().mode).toBe('text');
    expect(store.getState().text).toBe('spell Broken = DRAW(');
    expect(compileCurrent(store).ok).toBe(false);
  });

  it('rejects structural expansion failures when returning to the graph', () => {
    const { store } = setup();
    store.getState().setMode('text');
    store.getState().setText('spell Bad = DRAW(r=4) |> NOPE()');
    const result = store.getState().setMode('graph');
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('UNKNOWN_RUNE');
    expect(store.getState().mode).toBe('text');
  });

  it('treats empty text as an empty graph and ignores graph-only actions', () => {
    const { store } = setup();
    store.getState().newSpell();
    store.getState().setMode('text');
    expect(store.getState().text).toBe('');
    expect(compileCurrent(store).diagnostics.map((diagnostic) => diagnostic.code)).toContain('NO_SPELL');
    expect(store.getState().setMode('graph')).toEqual({ ok: true, diagnostics: [] });
    expect(store.getState().mode).toBe('graph');
    expect(store.getState().stages).toEqual([]);
    expect(store.getState().text).toBe('');

    store.getState().setMode('text');
    store.getState().addRune('HEAT');
    store.getState().removeStage('none');
    store.getState().moveStage('none', 1);
    store.getState().setParam('none', 'delta', num(1));
    expect(store.getState().stages).toEqual([]);
    expect(store.getState().text).toBe('');
  });

  it('saves and reloads a text-mode spell with its word definitions intact', () => {
    const { store, storage } = setup();
    store.getState().newSpell();
    store.getState().setMode('text');
    store.getState().setName('Macro Fireball');
    store.getState().setText(fireballSource);
    store.getState().saveSpell();
    const saved = store.getState().entries[1];
    expect(saved?.mode).toBe('text');
    expect(saved?.name).toBe('Macro Fireball');
    expect(saved?.source).toBe(fireballSource);
    expect(saved?.stages).toEqual([]);

    const reloaded = createEditorStore({ storage, now: () => 200 });
    expect(reloaded.getState().mode).toBe('text');
    expect(reloaded.getState().name).toBe('Macro Fireball');
    expect(reloaded.getState().text).toBe(fireballSource);
    expect(reloaded.getState().dirty).toBe(false);
    expect(
      compileDocument(
        {
          mode: reloaded.getState().mode,
          stages: reloaded.getState().stages,
          text: reloaded.getState().text,
        },
        content,
      ).ok,
    ).toBe(true);
  });

  it('round-trips graph to text and back without losing the graph', () => {
    const { store } = setup();
    const source = store.getState().text;
    store.getState().setMode('text');
    expect(store.getState().stages).toEqual([]);
    expect(store.getState().setMode('graph')).toEqual({ ok: true, diagnostics: [] });
    expect(store.getState().stages).toHaveLength(7);
    expect(store.getState().text).toBe(source);
    expect(store.getState().dirty).toBe(false);
  });
});
