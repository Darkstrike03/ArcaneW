# Arcane World — Progress Tracker

Last updated: **2027-01-02** (after World Core v1 Phase 4 — freeze & verify;
World Core v1.0 tagged).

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
| M3 — Research editor | React Flow rune editor, editable source, inspector, spellbook, glyph kinds | Done |
| **World Core v1** | lock world simulation rules: canon spec, phase-pipeline sim, gravity/domain, magicule pools + cycle, stratification, tails | **Done (current) — v1.0 tagged `world-core-v1.0`; Phase 4 `b2b1af8`** |
| **M4 — Shapes** | SVG spell board, planar-graph compiler → same IR | **Next** |
| **M5 — Created Magic** | style schemas, palette evaluation in renderer | Planned (after M4) |
| M6 — Arena | ArenaMap schema, LDtk converter, entities/statuses, MT casting | Planned |
| M6 — Arena | ArenaMap schema, LDtk converter, entities/statuses, MT casting | Planned |
| M7 — Content & sharing | export/import, share codes, PWA | Planned |

## Current state

- Monorepo: `@arcane/schema`, `@arcane/core`, `@arcane/sim`,
  `@arcane/renderer`, `@arcane/cli`, `apps/web`, `content/`, `docs/spec/`,
  `docs/plans/`, `docs/notes/`.
- Tests: 18 Vitest files, 210 tests (schema, core, sim + invariants,
  renderer, cli + scenarios, web editor-logic).
- Checks: `npm run typecheck`, `npm test`, `npm run build`.
- Web app: Vite + React, Research editor + test chamber live at
  https://darkstrike03.github.io/ArcaneW/ (GitHub Pages from `main`).
- Fireball (Temperate) cast numbers are unchanged from M2/M2.1: 15.6 MP /
  13 MT, 13 ticks (1.3 s), releasing a 10.4-mass, 900 K body at velocity
  `(12, 0)`, radius ≈ 3.639 cells. Its **trajectory** is now physics-driven
  (Phase 3.1): with chamber-default `MT = 20` (domain 40) the body sustains
  release velocity and expires on tick 30 at `(68, 45)`; with `MT = 0` it
  is ballistic and hits the bottom boundary on tick 30 at
  `(65.3403, 85.9454)` (velocity `(10.3246, 27.3647)`). Phase 3.2 left
  non-chaotic cast numbers unchanged (all-bound reset samples at density
  10); the new shipped chaotic biome **Chaos** samples at density 5
  (`freeDrawWeight = 0.5`), so Fireball there needs 13.5 MP/s resonance:
  MP 0 fails `INSUFFICIENT_RESONANCE`, MP 50 succeeds in 13 ticks spending
  17.55 MP / 13 MT for the same 10.4-mass body. Phase 3.3 changed no cast
  or trajectory reference numbers (uniform equilibrium ambient pools stay
  still; uniform Chaos develops an emergent vertical gradient without
  affecting the Fireball resonance baseline). Phase 3.4 replaced legacy disk
  shedding with physical tail parcels but left cast and trajectory reference
  numbers unchanged (bodies lose the same per-tick mass; motion and Fireball
  trajectories are unaffected).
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
  below the 0.1 floor after ambient, diffusion, and deposits.
- World Core v1 Phase 3.1 landed (`7f62f0f`): bodies now get full gravity
  (`9.8 cells/s²`) plus linear drag with semi-implicit Euler; domain control
  (`2 * MT` cells around the caster) sustains release velocity for propelled
  bodies inside it, clamps acceleration at `12 cells/s²`, is lost
  immediately outside and re-acquired on re-entry, and never moves a
  `spawnSpeed = 0` body or applies at `MT = 0`. `Simulation` accepts `mt`
  and exposes `mt`/`domainRadius`/`setMt`; TestChamber feeds its live MT
  input into the sim. Shedding still uses the v0 disk deposit as a stand-in
  until tail parcels (slice 3.4).
- World Core v1 Phase 3.2 landed (`da0e817`): `attraction` and `binding`
  phases are active between diffusion and body motion, so the live pipeline
  is `ambient → diffusion → attraction → binding → bodyMotion → deposits →
  commit`. Attraction drifts free particles conservatively (simultaneous,
  edge-clamped) toward higher 4-neighbor totals of their `attractedTo`
  element; bound magicules never drift. Binding moves 5%/tick of every free
  pool to bound in non-chaotic cells where all four are `>= 0.1`, is skipped
  in chaotic biomes, and is followed by the M-2 stability scan (pools that
  would form below the floor unbind). Content adds shipped biome `chaos`
  (Chaos, density 10, equal 25% mix, `chaotic: true`, ambient weight 1.0,
  394.75 K); its reset is free-only. `sampleAmbient` is bound-weighted
  (`bound + 0.5 × free`), remains a pure read, and falls back to biome
  targets when no effective mana is present. No tail parcels yet.
- World Core v1 Phase 3.3 landed (`f8e5411`): `stratification` is active
  between attraction and binding, so the live pipeline is `ambient →
  diffusion → attraction → stratification → binding → bodyMotion → deposits
  → commit`. Bound pools settle vertically as a unit using composition
  weight + thermal expansion (fraction `min(1, |v_y| dt)` of every
  `bound[e]` moves to the vertical neighbor, ratios preserved; totals
  change, free unchanged); free particles settle per element by own weight
  with the same thermal adjustment. Speed is
  `clamp((G / looseDragPerSecond) * (1 - w_amb / w_eff), ±maxSettleSpeed)`;
  fluxes are simultaneous, conservative, edge-clamped without wrapping,
  skipped when nothing moves, and followed by the M-2 stability scan.
  Equilibrium bound ambient (`w_bound = w_amb`) stays still; uniform Chaos
  develops an emergent vertical gradient (Air/Fire up, Earth down, Water
  neutral). `Simulation.ambientWeight` (E-1) exposed. No cast/trajectory
  numbers changed.
- World Core v1 Phase 3.4 landed (`909f3b6`): physical tail parcels and
  renderer flicker are active (T-1–T-3), so the live pipeline is `ambient →
  diffusion → attraction → stratification → binding → bodyMotion →
  tailMotion → deposits → commit`. Surviving bodies emit one pure-element
  `TailParcel` per composition share at the trailing edge (element `ttlMs`,
  body temperature, `follow - back` horizontal stream velocity, zero vertical
  velocity, `nextTailId` ids) and lose the same per-element mass exactly;
  remaining mass `<= 1e-6` removes the body and radius is recomputed after
  shedding. `tailMotion` ages parcels, integrates `a = (0, G +
  tailVerticalAccel[e]) - tailDragPerSecond * velocity` with semi-implicit
  Euler, clamps position inside the grid without wrapping, clamps speed to
  `tailMaxSpeedCellsPerS`, deposits `min(1, tailDepositPerSecond * dt)` into
  free pools with `bodyHeatContactPerSecond` heat contact, and deposits all
  remaining mass with heat contact on `ageMs >= ttlMs` or mass `<= 1e-6`
  (removing the parcel); parcels emitted this tick move/deposit same tick,
  and `deposits` runs M-2 stability after. `Simulation` exposes `tails`
  (alias of `tailParcels`) and `tailFlickerCells`. Renderer `RenderState`
  gains optional `tails`, `tick`, `tailFlickerCells` (`RenderTail`), exports
  `tailFlickerOffset(parcelId, tick, flickerCells)` (`hash01`-based,
  deterministic, bounded by `±flickerCells`), and draws element-colored,
  temperature-tinted tail pixels before bodies without mutating state;
  palette unchanged. Fire tails rise and stream back, Water falls and
  follows, Air drifts back and rises, Earth drops. No cast/trajectory
  reference numbers changed. Legacy disk shedding removed.
- World Core v1 Phase 4 landed (`b2b1af8`, tag `world-core-v1.0`): freeze &
  verify complete. `packages/sim/tests/invariants.test.ts` asserts I1–I12
  across biomes, MT values, and compositions (conservation, gravity,
  stratification/thermal/tail orientation, domain control, binding floor,
  biome resets + Chaos free-only/no binding, attraction cycle/recombination,
  bound-weighted pure sampling, determinism + no-RNG/clock source scan, tail
  accounting/clamps, phase slots, compatibility + Fireball reference cast).
  CLI gains `scenario` (`packages/cli/src/scenario.ts`; `@arcane/sim` added
  to CLI deps): casts with a 100 MT budget, defers effects to cast
  completion, steps until bodies and tails clear (`--max-ticks`, default
  1200), and reports body snapshots, remaining counts, grid totals,
  finiteness, and timeouts in JSON/human form. Reference Fireball scenario
  completes in 51 ticks (5.1 s) with 0 bodies/0 tails: `--mt 20` body
  removed at `(68, 45)` velocity `(12, 0)`, `--mt 0` ballistic at
  `(65.3403, 85.9454)` velocity `(10.3246, 27.3647)`. TestChamber HUD adds
  `Tails` and `Ambient weight` rows. Tests: 18 files / 210; typecheck/test/
  build green.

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

1. **M4 — Shapes** (current): SVG spell board and planar-graph compiler
   producing the same `SpellIR`.
2. **M5 — Created Magic:** style schemas and palette evaluation in the
   renderer (per-spell visual overrides layered on the thermal ramp/tails).
   Pause after M5 to discuss the game's unique UI direction.
3. **M6 — Arena** after that (see `simulation-v0.md` §10.1 and
   `world-core-v1.md` §11 for deferred items; fire/thermal chemistry stays
   v1.1).

## Session log

- **2027-01-02 — World Core v1 Phase 4 (`b2b1af8`, tag `world-core-v1.0`):**
  freeze & verify complete. New `invariants.test.ts` (12 tests I1–I12);
  CLI `scenario` command (`packages/cli/src/scenario.ts`, `@arcane/sim`
  dependency, 7 tests) with deterministic Fireball MT 20 / MT 0 scenarios,
  timeout and cast-failure handling; TestChamber HUD `Tails`/`Ambient
  weight`; `@types/node` in sim tsconfig for source-scan invariant; docs
  updated (world-core spec/plan, simulation-v0 HUD/changelog, language-v0
  CLI reference, README, PROGRESS). 191 → 210 tests (18 files); typecheck/
  test/build green; code commit `b2b1af8` + docs commit; tag created.

- **2027-01-01 — World Core v1 Phase 3.4 (`909f3b6`):** `bodyMotion.ts`
  sheds pure-element `TailParcel`s at the trailing edge instead of disk
  deposits; new `tailMotion.ts` (T-2/T-3) wired between `bodyMotion` and
  `deposits`; `Simulation` gains `tails`/`tailFlickerCells`; renderer
  `style.ts` gains optional `tails`/`tick`/`tailFlickerCells`, `RenderTail`,
  and exported `tailFlickerOffset`, drawing tinted flickering pixels before
  bodies without mutating state; new `tails.test.ts` (5 tests: mixed
  emission shares/ids/TTLs/velocities/deposit/conservation, Fire back+up vs
  Water follow+fall through TTL expiry, drag+buoyancy+speed clamp, edge
  clamp without wrap, free-pool deposit + heat contact + expiry); updated
  simulation shed test and pools conservation/slot tests; renderer tests
  for flicker bounds/determinism, drawing/tint/purity, off-grid skip, and
  live-Simulation render purity. Cast/trajectory reference numbers
  unchanged. 182 → 191 tests; typecheck/test/build green.

- **2027-01-01 — World Core v1 Phase 3.3 (`f8e5411`):** `stratification.ts`
  (G-2, E-2) wired between attraction and binding; `Simulation.ambientWeight`
  (E-1); optimized stabilization scan; new `stratification.test.ts`
  (8 tests: equilibrium stillness, Earth-rich bound settle with ratio,
  Air-rich bound rise clamp, free per-element weights, hot vs cold free and
  heated bound, edge clamp, emergent gradient from uniform Chaos, sub-floor
  remainder unbind); pools/magicule unit tests isolate other laws by
  zero-gravity content; no cast/trajectory reference numbers changed.
  174 → 182 tests; typecheck/test/build green.

- **2027-01-01 — World Core v1 Phase 3.2 (`da0e817`):** `attraction.ts`
  (M-3) + `binding.ts` (M-1/M-2/M-4) wired into the pipeline; M-6
  `sampleAmbient` bound weighting; shipped `chaos` biome in
  `content/biomes.json`; new `magicule.test.ts` (12 tests: binding ratio and
  floor stop, missing-element skip, threshold stabilization, chaotic
  suppression/carried bound/free-only evolution, attraction cycle for all
  four pairs, edge clamp, bound-not-drifted, drift-back recombination, M-6
  bound/free weighting + pure read + fallback + Chaos sampling); Chaos
  Fireball resonance integration test; pool M-2 tests isolated from
  attraction; schema tests for Chaos. 161 → 174 tests; typecheck/test/build
  green.

- **2027-01-01 — World Core v1 Phase 3.1 (`7f62f0f`):** gravity + drag +
  semi-implicit Euler and domain control in `bodyMotion`; `Simulation`
  `mt`/`domainRadius`/`setMt` and TestChamber live MT; existing transport
  tests updated to use a covering domain where straight-line flight is
  intended; new `gravity.test.ts` (gravity on Air/Earth/zero-speed bodies,
  drag/Euler, domain radius + validation, sustain inside domain, loss and
  re-acquire, clamp behavior, Fireball trajectory re-baseline); 154 → 161
  tests; typecheck/test green.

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
