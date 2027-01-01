import { create } from 'zustand';
import type {
  Content,
  Diagnostic,
  EditorMode,
  ParamValue,
  RuneName,
  SavedSpell,
  Spellbook,
} from '@arcane/schema';
import { content as defaultContent } from '../content';
import {
  compileDocument,
  fromSavedStages,
  insertStage,
  moveStage as moveStageInPipeline,
  pipelineFromSource,
  removeStage as removeStageFromPipeline,
  setStageParam,
  stagesToSource,
  toSavedStages,
} from './pipeline';
import type { EditorStage } from './pipeline';
import { browserStorage, loadSpellbook, persistSpellbook } from './spellbook';
import type { KeyValueStorage } from './spellbook';

export interface EditorDeps {
  storage?: KeyValueStorage | null;
  now?: () => number;
  makeId?: () => string;
  confirm?: (message: string) => boolean;
  content?: Content;
}

export interface ModeSwitchResult {
  ok: boolean;
  diagnostics: Diagnostic[];
}

export interface EditorState {
  entries: SavedSpell[];
  activeId: string | null;
  name: string;
  mode: EditorMode;
  stages: EditorStage[];
  text: string;
  selectedStageId: string | null;
  dirty: boolean;
  documentEpoch: number;
  selectSpell(id: string): void;
  newSpell(): void;
  saveSpell(): void;
  saveCopy(): void;
  deleteSpell(id: string): void;
  setName(name: string): void;
  setMode(mode: EditorMode): ModeSwitchResult;
  setText(text: string): void;
  addRune(rune: RuneName): void;
  removeStage(id: string): void;
  moveStage(id: string, delta: -1 | 1): void;
  setParam(stageId: string, paramName: string, value: ParamValue | undefined): void;
  selectStage(id: string | null): void;
}

interface DocState {
  name: string;
  mode: EditorMode;
  stages: EditorStage[];
  text: string;
  selectedStageId: string | null;
}

const NEW_SPELL_NAME = 'NewSpell';

function docFromEntry(entry: SavedSpell): DocState {
  if (entry.mode === 'graph') {
    const stages = fromSavedStages(entry.stages);
    return {
      name: entry.name,
      mode: 'graph',
      stages,
      text: stagesToSource(entry.name, stages),
      selectedStageId: null,
    };
  }
  return {
    name: entry.name,
    mode: 'text',
    stages: [],
    text: entry.source,
    selectedStageId: null,
  };
}

function blankDoc(): DocState {
  return {
    name: NEW_SPELL_NAME,
    mode: 'graph',
    stages: [],
    text: '',
    selectedStageId: null,
  };
}

function defaultMakeId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `spell-${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`;
}

function defaultConfirm(message: string): boolean {
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') return true;
  return window.confirm(message);
}

export function createEditorStore(deps: EditorDeps = {}) {
  const now = deps.now ?? (() => Date.now());
  const makeId = deps.makeId ?? defaultMakeId;
  const confirmAction = deps.confirm ?? defaultConfirm;
  const sourceContent = deps.content ?? defaultContent;
  const storage = deps.storage === undefined ? browserStorage() : deps.storage;
  const loaded = loadSpellbook(storage, now);
  const book = loaded.spellbook;
  if (!loaded.persisted) persistSpellbook(storage, book);
  const firstEntry =
    book.activeId !== null
      ? (book.entries.find((entry) => entry.id === book.activeId) ?? book.entries[0])
      : book.entries[0];
  const initialDoc = firstEntry ? docFromEntry(firstEntry) : blankDoc();

  const persist = (entries: SavedSpell[], activeId: string | null): void => {
    const next: Spellbook = { version: 1, entries, activeId };
    persistSpellbook(storage, next);
  };

  return create<EditorState>()((set, get) => ({
    entries: book.entries,
    activeId: firstEntry ? firstEntry.id : null,
    ...initialDoc,
    dirty: false,
    documentEpoch: 0,

    selectSpell(id) {
      const state = get();
      if (id === state.activeId) return;
      const entry = state.entries.find((candidate) => candidate.id === id);
      if (!entry) return;
      if (state.dirty && !confirmAction('Discard unsaved changes in the current spell?')) return;
      persist(state.entries, id);
      set({
        activeId: id,
        ...docFromEntry(entry),
        dirty: false,
        documentEpoch: state.documentEpoch + 1,
      });
    },

    newSpell() {
      const state = get();
      if (state.dirty && !confirmAction('Discard unsaved changes in the current spell?')) return;
      set({
        activeId: null,
        ...blankDoc(),
        dirty: false,
        documentEpoch: state.documentEpoch + 1,
      });
    },

    saveSpell() {
      const state = get();
      const name = state.name.trim();
      if (name === '') return;
      const timestamp = now();
      const source = state.mode === 'graph' ? stagesToSource(name, state.stages) : state.text;
      const stages = state.mode === 'graph' ? toSavedStages(state.stages) : [];
      const existingIndex =
        state.activeId !== null
          ? state.entries.findIndex((entry) => entry.id === state.activeId)
          : -1;
      if (existingIndex >= 0) {
        const existing = state.entries[existingIndex] as SavedSpell;
        const updated: SavedSpell = {
          ...existing,
          name,
          mode: state.mode,
          source,
          stages,
          updatedAt: timestamp,
        };
        const entries = state.entries.map((entry, index) =>
          index === existingIndex ? updated : entry,
        );
        persist(entries, updated.id);
        set({ entries, activeId: updated.id, name, text: source, dirty: false });
        return;
      }
      const entry: SavedSpell = {
        id: makeId(),
        name,
        mode: state.mode,
        source,
        stages,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const entries = [...state.entries, entry];
      persist(entries, entry.id);
      set({ entries, activeId: entry.id, name, text: source, dirty: false });
    },

    saveCopy() {
      const state = get();
      const baseName = state.name.trim() === '' ? NEW_SPELL_NAME : state.name.trim();
      const copyName = `${baseName} Copy`;
      const timestamp = now();
      const source = state.mode === 'graph' ? stagesToSource(copyName, state.stages) : state.text;
      const stages = state.mode === 'graph' ? toSavedStages(state.stages) : [];
      const entry: SavedSpell = {
        id: makeId(),
        name: copyName,
        mode: state.mode,
        source,
        stages,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const entries = [...state.entries, entry];
      persist(entries, entry.id);
      set({
        entries,
        activeId: entry.id,
        name: copyName,
        text: source,
        dirty: false,
        documentEpoch: state.documentEpoch + 1,
      });
    },

    deleteSpell(id) {
      const state = get();
      const entry = state.entries.find((candidate) => candidate.id === id);
      if (!entry) return;
      if (!confirmAction(`Delete "${entry.name}" from the spellbook?`)) return;
      const entries = state.entries.filter((candidate) => candidate.id !== id);
      if (state.activeId !== id) {
        persist(entries, state.activeId);
        set({ entries });
        return;
      }
      const nextEntry = entries[0];
      if (nextEntry) {
        persist(entries, nextEntry.id);
        set({
          entries,
          activeId: nextEntry.id,
          ...docFromEntry(nextEntry),
          dirty: false,
          documentEpoch: state.documentEpoch + 1,
        });
      } else {
        persist(entries, null);
        set({
          entries,
          activeId: null,
          ...blankDoc(),
          dirty: false,
          documentEpoch: state.documentEpoch + 1,
        });
      }
    },

    setName(name) {
      const state = get();
      const text = state.mode === 'graph' ? stagesToSource(name, state.stages) : state.text;
      set({ name, text, dirty: true });
    },

    setMode(mode) {
      const state = get();
      if (mode === state.mode) return { ok: true, diagnostics: [] };
      if (mode === 'text') {
        set({
          mode: 'text',
          text: stagesToSource(state.name, state.stages),
          stages: [],
          selectedStageId: null,
        });
        return { ok: true, diagnostics: [] };
      }
      if (state.text.trim() === '') {
        set({
          mode: 'graph',
          stages: [],
          text: '',
          selectedStageId: null,
          dirty: state.dirty || state.text !== '',
        });
        return { ok: true, diagnostics: [] };
      }
      const derived = pipelineFromSource(state.text);
      if (!derived.ok) return { ok: false, diagnostics: derived.diagnostics };
      const text = stagesToSource(derived.name, derived.stages);
      const changed = text !== state.text || derived.name !== state.name;
      set({
        mode: 'graph',
        name: derived.name,
        stages: derived.stages,
        text,
        selectedStageId: null,
        dirty: state.dirty || changed,
      });
      return { ok: true, diagnostics: [] };
    },

    setText(text) {
      if (get().mode !== 'text') return;
      set({ text, dirty: true });
    },

    addRune(rune) {
      const state = get();
      if (state.mode !== 'graph') return;
      const { stages, stage } = insertStage(state.stages, rune);
      set({
        stages,
        text: stagesToSource(state.name, stages),
        selectedStageId: stage.id,
        dirty: true,
      });
    },

    removeStage(id) {
      const state = get();
      if (state.mode !== 'graph') return;
      const stages = removeStageFromPipeline(state.stages, id);
      if (stages === state.stages) return;
      set({
        stages,
        text: stagesToSource(state.name, stages),
        selectedStageId: state.selectedStageId === id ? null : state.selectedStageId,
        dirty: true,
      });
    },

    moveStage(id, delta) {
      const state = get();
      if (state.mode !== 'graph') return;
      const stages = moveStageInPipeline(state.stages, id, delta);
      if (stages === state.stages) return;
      set({ stages, text: stagesToSource(state.name, stages), dirty: true });
    },

    setParam(stageId, paramName, value) {
      const state = get();
      if (state.mode !== 'graph') return;
      const stages = setStageParam(state.stages, stageId, paramName, value);
      if (stages === state.stages) return;
      set({ stages, text: stagesToSource(state.name, stages), dirty: true });
    },

    selectStage(id) {
      if (get().selectedStageId === id) return;
      set({ selectedStageId: id });
    },
  }));
}

export { compileDocument };

export const useEditorStore = createEditorStore();
