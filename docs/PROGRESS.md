# Arcane World — Progress Tracker

Last updated: **2027-01-01** (after World Core v1 Phase 2 — simulation
backbone, `content/world.json`, pools + phase pipeline).

This file is the quickest way to see where the project is, what was just
done, and what comes next. Specifications stay in `docs/spec/`; plans in
`docs/plans/`; raw design notes in `docs/notes/`; detailed deferred
simulation items are in [`simulation-v0.md`](./spec/simulation-v0.md) §10.1
and [`world-core-v1.md`](./plans/world-core-v1.md).

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| M0 — Spec freeze | `language-v0.md`, Zod content schemas, content JSON | Done |
| M1 — Headless language | parser, macros, IR, validator, runtime, costs, CLI, tests | Done |
| M2 — Pixel prototype | pixel mana simulation, Canvas 2D renderer, web test chamber | Done |
| M2.1 — Visual refinement | magicules, black chamber, domain ring, tower/gather visuals, thermal ramp | Done |
| **M3 — Research editor** | React Flow rune editor, editable source, inspector, spellbook, glyph kinds | **Done (current)** |
| **World Core v1** | lock world simulation rules: canon spec, phase-pipeline sim, gravity/domain, magicule pools + cycle, stratification, tails | **In progress — Phases 0–2 done, Phase 3 next** |
| M4 — Shapes | SVG spell board, planar-graph compiler → same IR | Planned (after World Core v1) |
| M5 — Created Magic | style schemas, palette evaluation in renderer | Planned |
| M6 — Arena | ArenaMap schema, LDtk converter, entities/statuses, MT casting | Planned |
| M7 — Content & sharing | export/import, share codes, PWA | Planned |

## Current state

- Monorepo: `@arcane/schema`, `@arcane/core`, `@arcane/sim`,
  `@arcane/renderer`, `@arcane/cli`, `apps/web`, `content/`, `docs/spec/`,
  `docs/plans/`, `docs/notes/`.
- Tests: 13 Vitest files, 154 tests (schema, core, sim, renderer, cli,
  web editor-logic).
- Checks: `npm run typecheck`, `npm test`, `npm run build`.
- Web app: Vite + React, Research editor + test chamber live at
  https://darkstrike03.github.io/ArcaneW/ (GitHub Pages from `main`).
- Simulation/gameplay numbers are unchanged from M2/M2.1: Fireball in
  Temperate needs 15.6 MP / 13 MT, channels 13 ticks (1.3 s), releases a
  10.4-mass, 900 K body at velocity `(12, 0)`. World Core v1 will
  re-baseline these when gravity/domain/magicule physics land.
- World Core v1 canon is written: [`docs/spec/world-core-v1.md`](./spec/world-core-v1.md)
  (rule ledger W/C/M/G/D/B/T/E/X, canonical tick order, constants tables,
  invariants I1–I12). It supersedes `simulation-v0.md` for simulation
  behavior once implemented.
- World Core v1 Phase 2 landed (`f8238c8`): `content/world.json` holds all
  v1 constants; `elements.json` gained `weight`, `attractedTo`,
  `diffusionPerTick`, `tail`; biomes gained `chaotic` (default `false`);
  `parseContent` enforces all-four-elements and binding-floor invariants.
  `@arcane/sim` is now `SimCore` pools + canon-ordered phase pipeline
  (`PHASE_SLOTS`; active `ambient → diffusion → bodyMotion → deposits →
  commit`, reserved slots declared) behind the unchanged `Simulation`
  facade. Pools store `total` (`amounts`) + `free` (`freeAmounts`) and
  derive `bound` (`boundAmounts`); reset is all-bound in shipped biomes;
  terminal deposits queue into the `deposits` phase and land in free pools;
  ambient adds to free / removes bound-first; M-2 stability unbinds cells
  below the 0.1 floor after ambient, diffusion, and deposits. No gravity,
  attraction, stratification, binding, or tail parcels yet, so v0-visible
  behavior and the Fireball reference numbers above are unchanged.

### M3 delivered

- **Research editor (`apps/web/src/editor/`):** rune pipeline graph built
  with `@xyflow/react` v13 and `zustand`; palette grouped by rune kind
  (`source → flow → body → modifier → release`) with automatic pipeline
  insertion order; custom rune nodes showing glyph, name, parameter
  summary, and first issue; drag-to-arrange (visual only), pan, zoom
  controls, fit-view with 8% padding and initial node dimensions, refit on
  stage order change.
- **Rune inspector:** parameter editing per registry spec (numbers,
  durations in seconds → ms, element/direction/form selects), local
  validation, compile diagnostics for the stage, per-stage complexity +
  rune MT cost, move up/down, remove.
- **Generated source:** graph edits stay in sync with canonical `.arcane`
  source (`spell Name =` + `|>` pipeline); collapsible preview with copy.
- **Text mode:** editable source with words/macros/comments; switching
  Text → Graph runs `pipelineFromSource` (parse + expand first spell,
  extra definitions dropped; diagnostics block the switch in a mode
  notice); empty text opens an empty graph.
- **Spellbook:** `SavedSpell`/`Spellbook` Zod schemas; `localStorage` key
  `arcane-world.spellbook.v1`; seeded `reference-fireball` graph entry;
  New / Select / rename / Save / Save copy (`"<name> Copy"`) / Delete with
  unsaved-change and delete confirmations; dirty and `documentEpoch`
  tracking; draft `!` flags for non-compiling entries.
- **Test chamber integration:** editor produces the compiled document for
  the chamber (`{ compiled, documentEpoch }`); cast disabled until it
  compiles; runtime result + collapsible execution trace; outcome resets
  when the active document changes.
- **Content/schema:** `kind` added to every rune in `content/runes.json`
  and to `RuneMetaSchema`; `RUNE_KINDS` in schema ids.
- **Tests:** 40 web editor-logic tests (catalog, pipeline, spellbook
  persistence transitions, zustand store) plus schema tests for rune
  kinds and `Spellbook`. Verified in a real browser with a 90-check smoke
  script and targeted screenshots (all pass, no console errors).

### M2.1 delivered

- **Chamber look:** background `[0, 0, 0]`; stable ambient magicules are
  invisible; visible mana comes from concentration, broken bonds, or
  thermal excitement, with deterministic dithering for partial
  visibility.
- **Element colors:** Air `#90ee90`, Earth `#8b5a2b`, Fire `#ff2d20`,
  Water `#003153` (content data); magicule color = ratio-weighted blend.
- **Domain (control zone):** radius = `DOMAIN_CELLS_PER_MT * MT` = `2`
  cells per MT, centered on the tower crystal; M2.1 draws the dashed ring
  and shows the range in the HUD. Chamber MT default lowered from 100 to
  20 (domain 40 cells) so the ring fits; MT 100 gives 200 cells (covers
  the chamber).
- **Arcane tower:** pixel-art crystal + capital + shaft + base stamped at
  the caster in the renderer.
- **Cast presentation:** live compile preview (complexity → cast MT
  cost) under the editor; on a successful cast, magicule sparkles sampled
  inside the domain gather into the crystal over `result.durationSeconds`
  (visual only), then the body spawns.
- **Fireball look:** thermal ramp from compiled body state — white core,
  bright yellow, chrome yellow, bright red rim, faint glow; radial
  profile `T(u) = edge + (body − edge)(1 − u²)` with
  `edge = max(ambient, body − 220 K)`.
- **HUD:** added Domain row; ambient bars now use color swatches so dark
  colors (Prussian blue) stay readable.

## Decisions made in M2.1

- Range is a **domain/control zone** from the caster's MT (spiritual
  power), not a per-spell property: `1 MT = 2 cells`. Inside the domain
  spells fly under caster control; outside, control is lost and gravity
  applies. Only the ring is implemented now.
- A magicule is the stable Air/Earth/Water/Fire bond in the biome's mix;
  "stable ratio" = `content/biomes.json` `mix` (chaotic biome = no stable
  ratio, later).
- Fireball colors come from a physical **temperature ramp** driven by
  compiled body state (composition, density, temperature), not per-spell
  color data; Created Magic styles may override later (M5).
- Gather particles come from the whole domain circle (visual only);
  cast mechanics still sample ambient with `DRAW r=4`.

## Decisions made in M3

- The rune graph is an authoring view over the language, not a new
  language: graph documents generate canonical `.arcane` source and always
  compile through `compileSpell`. Node positions on the canvas are visual;
  semantic order is the stage list (moved with Move up/down and automatic
  kind-rank insertion).
- Text mode is the superset (words/macros/comments); Text → Graph expands
  the first spell, drops extra definitions, and blocks on parse/expansion
  diagnostics rather than guessing.
- The spellbook is local-first (`localStorage`, versioned schema, seeded
  Fireball) and saves incomplete drafts as well as compiling spells.
- Editor spec lives in [`docs/spec/research-v0.md`](./spec/research-v0.md).

## World Core v1 — approved plan (2027-01-01)

Full plan and phase tracker: [`docs/plans/world-core-v1.md`](./plans/world-core-v1.md).
Raw source notes: [`docs/notes/developers-musing.md`](./notes/developers-musing.md).
Canonical spec (Phase 1 output): [`docs/spec/world-core-v1.md`](./spec/world-core-v1.md).

Approved decisions:

1. Gravity always acts, everywhere; the domain (`2 * MT` cells) only lets
   the caster actively steer/sustain a released spell; outside it only the
   initial `PROPEL` plus ordinary physics apply. No hovering for any
   element; bodies feel full gravity (buoyancy applies to loose mana and
   tails only).
2. The attraction cycle Fire→Air→Water→Earth→Fire is the binding law. A
   magicule binds only when all four elements are present, each at least
   `MAGICULE_MIN_UNIT = 0.1` unit per cell (refined 2027-01-01 from the
   originally proposed 1.0 so Ice's 0.2 Fire/cell and Hell's 0.9 Air/Earth
   still bind); ratio otherwise free. No biome is completely empty of an
   element (Ice keeps tiny Fire). Chaotic mana = free elemental particles
   only; a `chaotic: true` biome suppresses binding. `DRAW` samples both
   bound magicules and free particles but favors bound ones (bound weight
   1.0, free weight 0.5).
3. v1 scope: physics backbone first (gravity/buoyancy, magicule free/bound
   pools + cycle, vertical stratification, tails, domain control);
   fire/thermal chemistry is v1.1.
4. Tails are physical: shed mass becomes pure-element tail parcels that
   deposit along the tail; fire trails rise against gravity and force,
   water trails follow gravity and force; flicker is deterministic.
5. Realism ceiling v1: deterministic coarse continuum on the 160×90 grid
   at `dt = 0.1 s`; microscopic detail later.
6. Housekeeping: close M3 (docs, commit, push) first; musings stay under
   `docs/notes/` and are folded into the canon spec.

## Next up

1. **World Core v1** (current): Phases 0–2 are done. Next:
   - Phase 3: locked laws in slices, each with invariant tests — (1)
     gravity/domain control, (2) magicule pools + cycle + chaotic biome,
     (3) vertical stratification, (4) tails; re-baseline Fireball numbers;
     fire/thermal chemistry stays v1.1;
   - Phase 4: invariant suite, CLI scenarios, HUD/docs, tag World Core
     v1.0.
2. **Then M4/M5/M6** on top of the locked world core (see
   `simulation-v0.md` §10.1 and `world-core-v1.md` §11 for deferred items).

## Session log

- **2027-01-01 — World Core v1 Phase 2 (`f8238c8`):** added
  `content/world.json` + `WorldSpecSchema`, element fields (`weight`,
  `attractedTo`, `diffusionPerTick`, `tail`), biome `chaotic` flag and
  M-4/E-1 content invariants; refactored `@arcane/sim` into `SimCore`
  (total + free pools, derived bound) + canon-ordered phase pipeline
  (`PHASE_SLOTS` with active ambient/diffusion/bodyMotion/deposits/commit)
  + `Simulation` facade; queued terminal deposits into the `deposits` phase;
  added `spawnSpeed` and `tailParcels` state; tests 138 → 154 (new
  `pools.test.ts` + schema world/biome tests); v0 behavior and reference
  numbers unchanged; typecheck/test/build green.

- **2027-01-01 — World Core v1 canon (Phase 1):** wrote
  `docs/spec/world-core-v1.md` (ontology, locked laws G/M/D/B/T/E/C/X, rule
  ledger, canonical tick order with reserved `reaction`/`channel` slots,
  `world.json` + extended elements/biomes tables, invariants I1–I12,
  extension/migration); refined the binding floor to 0.1 unit with user
  approval; updated plan/PROGRESS/README links. No code changes in Phase 1.

- **2027-01-01 — M3 Research editor:** built the editor modules, schema
  `SavedSpell`/`Spellbook`, rune `kind`, chamber integration, 40 web tests
  + schema tests; fixed React Flow fit-view (percentage padding + initial
  node dimensions + refit on stage order change) after screenshot review;
  verified with browser smoke/probe/screenshot scripts and full
  typecheck/test/build; wrote `docs/spec/research-v0.md`.
- **2027-01-01 — World Core v1 plan:** recorded approved decisions and
  phases in `docs/plans/world-core-v1.md`; moved developer musings to
  `docs/notes/developers-musing.md`.
- **2027-01-01 — M2.1 visual refinement pass:** reworked renderer
  visibility/thermal ramp, added `tower.ts` + `gather.ts` + overlay/ring
  in `CanvasRenderer`, new element colors, `DOMAIN_CELLS_PER_MT`,
  TestChamber live preview/domain/gather/MT default, HUD swatches, docs
  (`simulation-v0.md` §2.1–2.2, §8, §10–11; `language-v0.md` §7.2;
  README), new renderer tests.
