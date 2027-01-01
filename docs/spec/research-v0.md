# Arcane World — Research Editor v0 Specification

- **Status:** Implemented in M3 (2027-01-01)
- **Scope:** Research authoring workspace: rune pipeline graph, generated source, editable source mode, rune inspector, spellbook (local storage), editor state rules, and the test-chamber integration contract.
- **Related:** [`Arcane_World_Concept_v1.md`](../../Arcane_World_Concept_v1.md) (design), [`language-v0.md`](./language-v0.md) (grammar, runes, compile, cost, runtime), [`simulation-v0.md`](./simulation-v0.md) (simulation, test chamber)
- **Reference implementation:** `apps/web/src/editor/*`, `apps/web/src/Research.tsx`, `apps/web/src/content.ts`, `packages/schema/src/spellbook.ts`
- **Reference content:** `content/runes.json` (now carries `kind` per rune)

The editor never invents language semantics: every document is compiled with
`compileSpell` from `@arcane/core`, and numbers come from `content/` and the
rune registry. The editor only builds and transpiles documents.

------------------------------------------------------------------------

## 1. Document model

A Research document has one of two modes (`EditorMode`):

- `graph` — an ordered list of stages built from the rune palette. Each
  stage is `{ id, rune, params }` (`EditorStage`). Stage `id`s are
  session-local counters (`stage-1`, `stage-2`, …) and are never saved.
- `text` — raw `.arcane` source held in a textarea (words, macros, and
  comments allowed).

Shared document fields in the editor store:

- `mode: EditorMode`, `stages: EditorStage[]` (graph only),
  `text: string` (always mirrors the canonical source in graph mode; raw
  source in text mode), `selectedStageId: string | null`.
- `name`, `entries` (saved spells), `activeId`, `dirty`.
- `documentEpoch` — incremented on select/new/save-copy/delete-active; the
  chamber clears its last cast outcome whenever it changes.

## 2. Rune metadata and palette

`content/runes.json` supplies `kind` for every rune; `@arcane/schema`
validates it against `RUNE_KINDS = [source, flow, body, modifier, release]`.
`apps/web/src/editor/catalog.ts` joins content metadata with the core
`RUNE_REGISTRY` (parameter specs) into `runeCatalog`.

- Palette order: kinds `Source → Flow → Body → Modifier → Release`; runes
  inside a kind follow `RUNE_NAMES`.
- **Insertion rule:** clicking a palette rune inserts a default-parameter
  stage after the last existing stage whose kind rank is `<=` the new
  rune's rank (`KIND_RANK`: source 0, flow 1, body 2, modifier 3,
  release 4). Example: adding a source goes before everything; adding a
  release goes at the end.
- Newly inserted stages become the selected stage.
- Default parameters (`initialParams`): registry defaults when present;
  otherwise first element/direction/form (`Air`, `AIM`, `projectile`);
  numeric parameters without defaults stay unset (required ones show a
  local "Missing required parameter" issue).

## 3. Graph ↔ source transpilation

`stagesToSource(name, stages)` in `apps/web/src/editor/pipeline.ts`:

- Empty pipeline → empty string.
- Otherwise `spell <spellIdentifier(name)> =` followed by one stage per
  line: the first prefixed with two spaces, later stages with `  |> `.
- `spellIdentifier`: trim, replace runs of non-`[A-Za-z0-9_]` with `_`,
  strip leading/trailing `_`; empty → `Spell`; leading digit → prefix `_`.
- Parameter formatting: numbers via `Number(value.toFixed(6))` (no trailing
  zeros); durations as seconds (`3000ms` → `3s`) or `Nms` when not a whole
  second; multiple args joined by `, `.

`pipelineFromSource(source)` is the reverse direction, used when switching
Text → Graph:

1. `parseProgram(source)`; any parse diagnostics block the switch.
2. Take the **first** spell definition (missing → `NO_SPELL` diagnostic).
3. Build a case-insensitive word table (first definition wins) and expand
   the body with `expandPipeline` into flat stages; expansion diagnostics
   block the switch.
4. Extra spell definitions and word definitions are dropped; the graph
   keeps only the expanded pipeline. The document name becomes the parsed
   spell name.

Typing in graph mode keeps `stages` and `text` in sync; typing in text
mode changes only `text`. Switching Text → Graph replaces the stage list
with the expanded pipeline.

## 4. Compilation and status

`compileDocument(doc, content)`:

- Graph mode with zero stages → `{ ok: false, diagnostics: [] }` (tied to
  the compile status "empty pipeline" state rather than a diagnostic).
- Otherwise `compileSpell(doc.text, { content })`.

`CompileStatus` shows the compile state in both modes: a green-ready line
with `complexity → cast MT cost` for valid spells, diagnostics with
code/message/line/column when invalid, and "add a rune" guidance for empty
pipelines. Diagnostic source line numbers refer to the generated/graph
source in graph mode.

## 5. Rune inspector

Selecting a rune node opens `RuneInspector` for that stage:

- Header: glyph, display name, kind label, per-stage complexity (computed
  with `computeComplexity` on a one-stage IR slice), and the rune's `mtCost`.
- Parameter fields per registry spec:
  - **number** — text input with decimal input mode; empty clears the
    parameter; non-numeric text is flagged invalid locally and not stored.
  - **duration** — edited in **seconds**, stored as integer milliseconds
    (`Math.round(s * 1000)`); negative values are flagged invalid locally.
  - **element / direction / form** — select over `ELEMENT_IDS`,
    `DIRECTIONS`, or `SPELL_FORMS`; an unset required enum shows a
    disabled "Choose…" placeholder.
  - Required parameters are marked `*`; duration fields are labelled `(s)`.
- Issues shown in the inspector: local `stageIssues` (missing required
  parameter, wrong value kind, min/max bounds, duration min/max) plus
  compile diagnostics whose `stageIndex` matches the selected stage.
- Actions: `Move up`, `Move down` (disabled at ends), `Remove`. Moving or
  removing keeps selection consistent (removing clears it).

## 6. Pipeline graph view

`RunePipeline` renders stages as a top-to-bottom chain with
`@xyflow/react` v13:

- One custom node type `rune` (`RuneNode`): kind-colored glyph, display
  name, and either the parameter summary (`name=value · …`, required-unset
  shown as `?`, "no parameters" when empty) or the first issue message;
  issue nodes get a `has-issue` class and a `!` flag; the selected node is
  highlighted.
- Handles: target on top unless first, source on bottom unless last;
  connections are disabled. Edges are default curved arrows between
  consecutive stages.
- Interaction: click a node to select it; click the pane to deselect; drag a
  node freely (positions kept per stage id for the session and reset when
  the stage order changes); pan by drag; zoom buttons via `Controls`
  (`minZoom 0.5`, `maxZoom 1.2`; scroll and double-click zoom disabled).
- **Fit view:** `padding: '8%'`, `includeHiddenNodes: true`,
  `duration: 0`; nodes declare `initialWidth = 176` and
  `initialHeight = 46` so fit works before nodes are measured; the view
  re-fits on the next animation frame whenever the stage order key changes
  (insert/remove/reorder/switch), not on parameter edits or drags.
- Empty pipeline shows "Add runes from the palette to build a pipeline."
- Node positions are visual only. The semantic order is always the
  `stages` array order.

Under the canvas, a collapsible **Generated .arcane source** panel shows
`text` (or `(empty pipeline)`) with a **Copy source** button (temporarily
labelled `Copied`).

## 7. Spellbook

Saved spells (`SavedSpell` in `@arcane/schema`) persist in `localStorage`
under key `arcane-world.spellbook.v1`:

- Shape: `{ version: 1, entries: SavedSpell[], activeId: string | null }`.
  Each entry holds `id`, `name`, `mode`, `source`, `stages` (`{ rune, params }[]`,
  no stage ids), `createdAt`, `updatedAt` (epoch milliseconds). On load,
  `activeId` falls back to the first entry when it is missing or stale.
- On load, stored JSON is validated with `SpellbookSchema`; invalid or
  missing data falls back to the seed book, and the seed is immediately
  persisted. The seed is `reference-fireball`: the
  `content/spells/fireball.arcane` Fireball compiled into a graph entry
  (canonical name/source/stages), or a text entry with the raw source if it
  fails to compile.
- Storage failures (unavailable/blocked/full) are ignored; the in-memory
  book still works.

`SpellbookBar` and store actions:

- **List:** name, mode tag, and a `!` flag when a saved entry would not
  compile (`compileSpell` fails, or graph mode with zero stages). The
  active entry is marked `aria-current`.
- **New:** starts an empty graph draft (name `'NewSpell'`, no `activeId`,
  `dirty = false`), bumps `documentEpoch`. If the current draft is dirty,
  a confirm prompt discards it first.
- **Select:** loads the entry (graph entries rebuild a fresh stage list
  from saved stages; text entries load their source), resets dirty and
  selection, bumps `documentEpoch`, persists the new `activeId`. Selecting
  the already-active entry is a no-op; dirty drafts require confirmation.
- **Name field:** edits the draft name and regenerates graph `text`;
  cannot be empty to save. Marks dirty.
- **Save:** requires a non-empty trimmed name. With no active entry,
  creates a new entry (id from `crypto.randomUUID()`, with a time-based
  fallback, `createdAt`/`updatedAt` from the clock) and makes it active;
  with an active entry, overwrites its `name`, `mode`, `source`, `stages`,
  `updatedAt` in place (preserving `id` and `createdAt`). Clears dirty,
  writes storage, does not bump `documentEpoch`.
- **Save copy:** always appends a new entry named `"<name> Copy"` (or
  `"NewSpell Copy"` for an empty name) with a new id, regenerates graph
  source for the copy name, makes it active, clears dirty, bumps
  `documentEpoch`.
- **Delete:** confirms (`Delete "<name>" from the spellbook?`). Deleting
  the active entry activates the first remaining entry, or starts a
  blank draft; both bump `documentEpoch`. Deleting a non-active entry
  only updates the list.
- **Status text:** `Unsaved changes` (dirty), `Saved` (clean, active), or
  `New draft` (clean, no active entry).

Dirty tracking: any edit to stages, text, or name (outside a mode switch)
marks the draft dirty; save/save-copy/select/new/delete reset it. Stage
actions (`addRune`, `setParam`, `moveStage`, `removeStage`) are no-ops
outside graph mode and when nothing changes.

## 8. Mode switching and errors

- Switching Graph → Text is always allowed, shows the generated `text`,
  and clears `stages`/selection (re-derivable from the text). It does not
  mark the draft dirty.
- Switching Text → Graph on empty/whitespace text opens an empty graph
  pipeline.
- Otherwise Text → Graph runs `pipelineFromSource`; on failure the editor
  stays in Text mode and shows the diagnostics in a `mode-notice` alert
  under the tab bar with a "Can't switch to Graph — fix the source first"
  heading.
- On success the pipeline is replaced by the parsed first spell, `text`
  is regenerated canonically, `name` becomes the parsed spell name, and
  dirty is set if the canonical text or name differs from the draft.
  Words are expanded and extra definitions are dropped silently.

## 9. Test chamber integration

`Research.tsx` compiles the document and renders the editor and
`TestChamber` side by side:

- `compiled = compileDocument(document, content)`; the chamber receives
  `{ compiled, documentEpoch }`.
- **Cast gating:** the Cast button is disabled unless MP/MT are valid and
  `compiled.ok` with a compiled spell. Guidance text explains whether the
  inputs are invalid or the spell does not compile yet.
- **Cast:** runs `runCast` against the live sim through `SimWorld`, queues
  effects at `castStart + durationSeconds`, and starts the gather overlay
  as in `simulation-v0.md` §10. Runtime results and the execution trace
  (collapsible `<details class="trace">`) render in the chamber panel.
- **Document changes:** when `documentEpoch` changes (select, new,
  save copy, delete active), the chamber resets its outcome to idle but
  keeps the running world and queued effects.
- **Reset / biome change** clear the outcome in addition to the world.
- The chamber HUD, domain ring, ambient bars, pause/reset, and Fireball
  playback behavior are unchanged from `simulation-v0.md` §10.

## 10. Determinism, tests, and layout

- Editor logic is pure and tested in `apps/web/tests` (node Vitest
  environment): `catalog.test.ts` (kind order/labels/ranks, palette
  grouping), `pipeline.test.ts` (parameter defaults, insertion order,
  remove/move, param editing, formatting, `stagesToSource`,
  `pipelineFromSource`, `compileDocument`, `stageIssues`,
  `stageComplexity`), `spellbook.test.ts` (seed, schema validation,
  storage round-trip/normalization, save/overwrite/copy/delete/select
  transitions), and `store.test.ts` (document/mode/dirty/epoch rules).
- Stage ids use a module-local counter, saved-spell ids use
  `crypto.randomUUID()` (time-based fallback), and entry timestamps use
  the clock; none of these enter the language, IR, or simulation, which
  stay deterministic. `createEditorStore` accepts injected
  storage/clock/id/confirm/content dependencies for tests.
- Layout: `.research-view` is a two-column grid — editor panel on the
  left (spellbook, mode tabs, compile status, palette, graph, inspector,
  source preview), chamber on the right (canvas, controls/results, HUD).
  Styles live in `apps/web/src/styles.css`.

------------------------------------------------------------------------

## 11. Change log

- **M3 (2027-01-01) — Research editor:** rune palette + React Flow rune
  pipeline, rune inspector, generated source preview, editable text mode
  with word expansion to graph, local-storage spellbook with seed
  Fireball, `kind` in `content/runes.json`, `SavedSpell` schema,
  `TestChamber` integration via `{ compiled, documentEpoch }`, rune graph
  fit-view handling (8% padding, initial node dimensions, refit on stage
  order change), and web unit tests for editor logic.
