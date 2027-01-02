# World Core v1 — Plan & Decisions

- **Status:** Approved 2027-01-01; Phases 0–4 complete (M3 closed, canon spec
  written, sim pipeline backbone, gravity/domain/body control, magicule
  pools/cycle/sampling, vertical stratification, physical tails, and freeze
  & verify with invariant suite, CLI scenarios, and HUD); World Core v1.0
  tagged `world-core-v1.0` on 2027-01-02; next is M4 Shapes, then M5 Created
  Magic
- **Goal:** Perfect the core world simulation and lock its rules so every future
  rule is an addition on a stable backbone.
- **Source notes:** [`docs/notes/developers-musing.md`](../notes/developers-musing.md)
- **Canonical spec (Phase 1 output):** [`docs/spec/world-core-v1.md`](../spec/world-core-v1.md)
- **Predecessor milestone:** M3 — Research editor (closed in Phase 0)

## Approved decisions (2027-01-01)

1. **Gravity vs. domain:** Gravity always acts, everywhere. The domain is only
   the region where the caster can actively steer or sustain a released spell;
   outside it, only the initial `PROPEL` plus ordinary physics apply. No free
   hovering for any element.
2. **Attraction cycle is the binding law:** Fire attracts Air, Air attracts
   Water, Water attracts Earth, Earth attracts Fire. A magicule forms only when
   all four elements are present; the ratio does not matter as long as each
   element is present in sufficient concentration. No biome is completely
   empty of an element (e.g., Ice keeps a tiny Fire concentration).
   "Chaotic" mana is free elemental particles only (no stable magicule
   binding).
   - **Binding floor refinement (2027-01-01):** the floor is
     `MAGICULE_MIN_UNIT = 0.1` unit of each element per cell (originally
     proposed as `>= 1`), so Ice's 0.2 Fire/cell (and Hell's 0.9 Air/Earth)
     still form stable magicules; every biome keeps all four elements present.
   - `DRAW` samples both bound magicules and free particles, but favors bound
     magicules because free particles are harder to control.
3. **v1 scope:** Physics backbone first — gravity/buoyancy, magicule
   free/bound pools + cycle, vertical stratification, tails, domain control.
   Fire/thermal chemistry (ignition, spread, Air as oxidizer, Earth ash, smoke,
   cooling) is **v1.1**.
4. **Tails are physical:** shed mass is deposited along the tail, so body
   motion, element, and gravity affect the grid. Fire trails rise against
   gravity and force; water trails follow gravity and force. Flicker is
   deterministic.
5. **Realism ceiling for v1:** a deterministic coarse continuum on the 160×90
   grid at `dt = 0.1 s` (gravity in cells/s², buoyancy, drag, heat transfer,
   reaction thresholds). Microscopic detail can be added later.
6. **Housekeeping:** finish M3 docs, commit and push first. Developer's musings
   stay as raw design notes under `docs/notes/` and are folded into
   `docs/spec/world-core-v1.md`.

## The plan

### Phase 0 — close M3 (done 2027-01-01)

Updated the M3 docs (PROGRESS, README, simulation-v0 §10/§10.1/§11, new
`docs/spec/research-v0.md`), moved the musings to `docs/notes/`, committed
M3 + plan (`f8b994a`), pushed, and confirmed CI + Pages (live bundle
`index-BmJFacM6.js`).

### Phase 1 — Rules canon (done 2027-01-01)

Wrote [`docs/spec/world-core-v1.md`](../spec/world-core-v1.md) as the single
authority, with a **rule ledger** (Rule ID → statement → constants → system →
tests → status), canonical tick order with reserved `reaction` (v1.1) and
`channel` slots, initial constant tables for `content/world.json` and
extended `content/elements.json` / `biomes.json`, invariants I1–I12,
extension model, and compatibility/migration notes. Coverage:

- **Ontology:** free element particles, bound magicules (always a four-element
  ratio vector), bodies, temperature, tower/domain. Only mana is fantasy;
  everything else uses ordinary physics.
- **Laws:** conservation per element; magicule composition + attraction cycle
  binding/recombination; gravity on all mass; element-driven buoyancy/weight
  (Earth-heavy falls, Air-rich rises, heat lifts Fire); domain control (what MT
  lets the caster actually do); body dynamics (momentum, drag, propulsion vs.
  gravity); tails as a derived physical consequence of element + gravity +
  force; thermodynamics/fire chemistry; boundary/deposit rules.
- **Canonical tick order** with fixed phase slots, so every future rule is
  inserted into a phase rather than patched into ad-hoc code.
- **Extension model:** new elements = rows in a data table (density/weight,
  buoyancy, base temperature, attraction affinities) + rune metadata; new laws
  = new phase/system; no editing of existing laws.
- **Testable invariants:** conservation, gravity applies to every body
  (including Air spells), Earth sinks / Air rises, tail orientation, no control
  outside domain, binding cycle behavior, determinism (no RNG/wall clock).
- **Exact constants** live in `content/` or `@arcane/schema`
  (e.g. `content/world.json` + extended `content/elements.json`), never UI.

### Phase 2 — Simulation backbone refactor (`@arcane/sim`) (done 2027-01-01)

Split monolithic `Simulation` into an ordered phase pipeline (systems over a
typed-array world state), data-driven element/world tables, while keeping
`WorldPort`, `SimBody` outputs, renderer `RenderState`, and the
language/editor untouched. Landed as `f8238c8`:

- `content/world.json` + `WorldSpecSchema`; `elements.json` gained `weight`,
  `attractedTo`, `diffusionPerTick`, `tail`; biomes gained `chaotic`
  (default `false`) with all-elements/binding-floor validation in
  `parseContent`.
- `SimCore` stores `total` (`amounts` = `free + bound`) and `free`
  (`freeAmounts`), derives `bound` (`boundAmounts`); `Simulation` is a
  facade with the same public surface plus `world`, `freeAmounts`,
  `boundAmounts`, `tailParcels`, `activePhaseSlots`.
- Canonical `PHASE_SLOTS` with active systems `ambient → diffusion →
  bodyMotion → deposits → commit` (reserved slots declared for Phase 3);
  terminal body deposits are queued in `bodyMotion` and applied in
  `deposits`.
- Phase 2 laws active: W-1/W-2/W-3/C-1/C-2/M-5/E-1 (pools, reset
  all-bound vs free, ambient add-to-free/remove-bound-first, M-2 stability
  unbinding after ambient/diffusion/deposits, deposit-to-free). v0-visible
  behavior and reference numbers preserved; tails/gravity/binding deferred.
- Tests: schema world/element/biome invariants + new `pools.test.ts`;
  13 Vitest files / 154 tests green; typecheck + build green.

### Phase 3 — Implement the locked laws in slices (each with tests)

1. Gravity + momentum + buoyancy on bodies; domain control rule and control
   loss outside `2 * MT`; re-baseline Fireball trajectory/costs. — **done
   (`7f62f0f`)**: G-1/G-3/G-4, D-1–D-3, B-1/B-2/B-3 in `bodyMotion`;
   `Simulation` `mt`/`domainRadius`/`setMt` + live TestChamber MT; Fireball
   cast numbers unchanged, trajectory re-baselined (MT 20: straight line to
   tick 30 at `(68, 45)`; MT 0: bottom-boundary hit tick 30 at
   `(65.3403, 85.9454)`). Legacy disk shedding stays until slice 4.
   Tests: `gravity.test.ts` (gravity on all bodies, drag/Euler, domain
   radius, sustain, loss/re-acquire, clamp, Fireball reference).
2. Explicit free/bound magicule pools + attraction-cycle binding/recombination
   + "chaotic" biome; define what `sampleAmbient`/`DRAW` reads. — **done
   (`da0e817`)**: `attraction` (M-3: conservative simultaneous free-particle
   drift toward `attractedTo` total gradients, edge-clamped, bound never
   drifted) and `binding` (M-1/M-2/M-4: non-chaotic cells with all
   `free[e] >= U` move `0.05` of free to bound, stability scan unbinds
   sub-floor pools, skipped in chaotic biomes) active between diffusion and
   body motion. Shipped `chaos` biome (density 10, equal mix, `chaotic: true`,
   ambient weight 1.0, 394.75 K); reset free-only. `sampleAmbient` (M-6)
   weights bound 1.0 / free `freeDrawWeight` 0.5, pure read, biome fallback.
   Fireball non-chaotic numbers unchanged; Chaos samples at density 5 and
   needs 13.5 MP/s resonance (17.55 MP / 13 MT at MP 50; MP 0 fails).
   Tests: `magicule.test.ts` (12 tests) + pool/transport/schema updates;
   15 files / 174 tests.
3. Vertical equilibrium/stratification of loose mana (Earth-rich down, Air-rich
   up). — **done (`f8e5411`)**: `stratification` phase between attraction and
   binding implements G-2/E-2. Bound pools settle as a unit by composition
   weight; free elements settle by own weight; thermal expansion lightens hot
   mana; speed `(G / looseDrag) * (1 - w_amb / w_eff)` clamped to
   `±maxSettleSpeed`; simultaneous, conservative, edge-clamped, followed by
   M-2 stability. `Simulation.ambientWeight` (E-1) exposed. Equilibrium bound
   ambient stays still; uniform Chaos develops an emergent vertical gradient;
   no cast/trajectory numbers changed. Tests: `stratification.test.ts`
   (8 tests) + pools/magicule isolation; 16 files / 182 tests.
4. Element-driven tails in sim + renderer (fire flickers up/against force,
   water trails down/with force, deterministic). — **done (`909f3b6`)**:
   `bodyMotion` emits pure-element `TailParcel`s at the trailing edge (shares,
   ids, temperature, element `ttlMs`, horizontal `follow - back` velocity,
   exact body mass loss) instead of legacy disk shedding; new `tailMotion`
   phase between `bodyMotion` and `deposits` integrates gravity +
   `tailVerticalAccel[e]` + drag, clamps position/speed, deposits
   `min(1, tailDepositPerSecond * dt)` into free pools with heat contact,
   and deposits all remaining mass on `ageMs >= ttlMs` / mass floor. Renderer
   gains optional `RenderState` `tails`/`tick`/`tailFlickerCells`, `RenderTail`,
   and exported `tailFlickerOffset` (`hash01` based, deterministic, no state
   mutation); `Simulation` exposes `tails` and `tailFlickerCells`. Fire rises
   and streams back, Water falls and follows, Air drifts back and rises,
   Earth drops; cast/trajectory reference numbers unchanged. Tests:
   `tails.test.ts` (5 tests) + updated shed/pool tests + renderer flicker/
   purity tests; 17 files / 191 tests.
5. Fire/thermal physics (ignition threshold, spread, Air as oxidizer, Earth
   ash, smoke/gas, cooling) — **deferred to v1.1**.

### Phase 4 — Freeze & verify (done 2027-01-02)

Landed as `b2b1af8` (code) plus docs/changelog and tag
`world-core-v1.0`:

- **Invariant suite:** `packages/sim/tests/invariants.test.ts` asserts
  I1–I12 end-to-end (conservation, gravity everywhere, stratification and
  thermal/tail orientation, domain control, binding floor, biome resets and
  Chaos free-only, attraction cycle/recombination, bound-weighted pure
  sampling, determinism + no-RNG/clock source scan, tail accounting/clamps,
  canonical phase slots, compatibility + Fireball reference cast).
- **CLI scenarios:** `scenario <spell.arcane>` in
  `packages/cli/src/scenario.ts` runs a cast against the live `@arcane/sim`
  world (100 MT cast budget, effects deferred to cast completion, steps
  until bodies and tails clear or `--max-ticks`), with JSON/human output and
  `@arcane/sim` added to the CLI package. Reference Fireball completes in
  51 ticks (5.1 s) with 0 bodies/0 tails; `--mt 20` body removed at
  `(68, 45)`, `--mt 0` ballistic at `(65.3403, 85.9454)`.
- **HUD:** TestChamber adds live `Tails` and `Ambient weight` rows.
- **Docs:** world-core changelog/status, simulation-v0 HUD, language-v0 CLI
  reference, PROGRESS, README. Tests: 18 files / 210; typecheck/test/build
  green. Resume M4 Shapes, then M5 Created Magic, on top of the frozen core.

## Phase tracker

| Phase | Scope | Status |
|---|---|---|
| Phase 0 | Close M3 docs + commit + push + CI/Pages | Done (`f8b994a`) |
| Phase 1 | Rules canon `docs/spec/world-core-v1.md` | Done (`0478ebb`) |
| Phase 2 | `@arcane/sim` phase-pipeline backbone | Done (`f8238c8`) |
| Phase 3 | Locked laws in slices (v1: gravity/domain, magicule pools + cycle, stratification, tails) | Done — slices 1–4 (`7f62f0f`, `da0e817`, `f8e5411`, `909f3b6`) |
| Phase 4 | Freeze & verify, docs, tag `world-core-v1.0` | Done (`b2b1af8`) |
| v1.1 | Fire/thermal chemistry | Deferred |
