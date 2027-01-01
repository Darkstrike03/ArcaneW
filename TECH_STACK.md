# Arcane World — Tech Stack

- **Status:** Decided (Phase 0)
- **Related docs:** [`Arcane_World_Concept_v1.md`](./Arcane_World_Concept_v1.md) (design), [`docs/spec/language-v0.md`](./docs/spec/language-v0.md) (language spec)
- **Repository:** https://github.com/Darkstrike03/ArcaneW
- **License:** GPL-3.0-only (see [`LICENSE`](./LICENSE))

------------------------------------------------------------------------

## 1. Summary

Arcane World is a browser-first 2D game built around a programmable magic
language. The whole project is a TypeScript monorepo:

- The **magic language** (parser, macro expansion, IR, validator, runtime)
  and the **pixel mana simulation** are pure TypeScript libraries with no
  DOM, React, or engine dependencies.
- The **editor and game** are a single Vite + React app that composes
  those libraries.
- **Rendering** starts with the browser's Canvas 2D API behind a renderer
  interface; a WebGL/PixiJS renderer can replace it later.
- There is **no game engine runtime**. Godot is deferred; LDtk is the
  planned arena-map editor later.
- **Hosting** is GitHub Pages, deployed by GitHub Actions. The project is
  local-first; **GitHub is the planned sharing backend** for spells, not a
  server we operate.
- **No backend server, database, or auth service** is required for v0.

------------------------------------------------------------------------

## 2. At a glance

| Area | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict, ESM) | One language for core, simulation, renderer, UI, tests |
| Runtime / tooling | Node.js 24, npm 11 workspaces | Installed locally: Node 24.22, npm 11.6 |
| Monorepo | npm workspaces | `packages/*`, `apps/*` |
| Language core | Pure TS, no DOM/React/sim imports | Parser, macros, IR, validator, runtime, costs, traces |
| Simulation | Pure TS, deterministic fixed tick, typed arrays | Pixel mana grid, elements, reactions, entities (M2) |
| Renderer | Canvas 2D `ImageData` behind an interface | Pixelated integer scaling; WebGL/PixiJS later if needed |
| Editor UI | Vite + React 19 + `@xyflow/react` + Zustand + SVG spell board | React Flow for the rune/shape graph (M3–M4) |
| Spell board (2D shapes) | SVG | Vector shapes, selectable nodes, rune glyph placement |
| Content | JSON validated with Zod; `.arcane` spell sources | Runes, elements, biomes, styles, arenas, spells |
| CLI | `tsx` runner (`npm run arcane -- ...`) | Headless language tests and scenario runs |
| Tests | Vitest | Deterministic seeds; golden scenarios |
| CI/CD | GitHub Actions → GitHub Pages | `ci.yml`, `pages.yml`; Vite `base: '/ArcaneW/'` |
| Hosting URL | https://darkstrike03.github.io/ArcaneW/ | Public repo, project Pages |
| Sharing / backend | v0: local-first; later GitHub API (Device Flow + gists/repos) | No server; tokens stay in the browser |
| Map authoring | v0: JSON arenas; M6: LDtk + converter | Godot deferred; not a runtime dependency |
| Standalone | PWA first; later WebView2 (C#) or Tauri wrapper | Same static build, no backend |
| Version control | Git + GitHub (`Darkstrike03/ArcaneW`) | Public repository |
| License | GPL-3.0-only | Relicensing review later (see §15) |

------------------------------------------------------------------------

## 3. Why these choices

- **Browser-first, no install:** instant playtesting, easy sharing, works
  on GitHub Pages, and no 3D art pipeline. A native window can wrap the
  same build later.
- **One language everywhere:** the developer already knows JavaScript and
  TypeScript and React. The language core, simulation, CLI, tests, and UI
  share types and tooling.
- **Headless-first:** the magic language must be testable without pixels
  or a UI. The interpreter and tests come before any renderer or editor,
  which matches the concept's build order.
- **TypeScript fits a typed language:** rune ports, parameter kinds,
  validation diagnostics, and content schemas are all expressible and
  testable with strict TypeScript and Zod.
- **No engine runtime:** the magic runtime, pixel simulation, and editor
  are custom. A game engine would duplicate the language core and split
  the stack into two runtimes.
- **Canvas 2D first:** it is built into every browser and needs no
  dependency. For a low-resolution pixel grid, writing an `ImageData`
  buffer and scaling it up is simple and fast enough. The renderer sits
  behind an interface so it can be upgraded later.
- **Local-first:** gameplay never requires a network. GitHub integration
  is additive and can be introduced in stages (§10).
- **GitHub as hosting and sharing:** public repo + Pages + Actions gives a
  free, versioned, transparent pipeline. Spell sharing can grow into a
  GitHub-backed repository model without running our own servers.

------------------------------------------------------------------------

## 4. Alternatives considered

| Alternative | Decision | Reason |
|---|---|---|
| Terasology / Java / voxel (concept v0.2) | Superseded | Replaced by concept v1 (2D side-view pixel mana language) |
| Godot 4 as the game runtime | Rejected | Godot 4 C# cannot export to web (only experimental PRs); GDScript web export works but would force a second implementation of the language core and pixel sim; embedding the React/React Flow editor inside Godot is impractical; the pixel simulation is custom either way |
| Godot as a map editor | Deferred, optional | LDtk is a better fit for 2D tile/entity arenas; if ever needed, a Godot project could export `.tscn` data to our JSON via a GDScript exporter. Godot's editor would stay a tool only; the game never reads `.tscn` |
| LDtk as a map editor | Planned for M6 | Free 2D level editor with JSON project files; tile layers and entity layers map cleanly to `ArenaMap`; converter script bridges exports to our content JSON |
| PixiJS / WebGL from day one | Deferred | Canvas 2D is simpler for the first pixel sandbox; swap in later behind `@arcane/renderer` interface |
| Electron | Deferred | PWA first; WebView2 (C#) or Tauri wrapper later gives a native window with less overhead |
| Own server / Supabase / Firebase | Deferred | v0 needs no backend; GitHub as backend is the long-term plan; avoids auth and billing work now |
| C# for the magic core | Rejected | Web export constraints and duplication; TypeScript covers everything |
| Rust / WASM hot loops | Deferred | Typed-array TypeScript is enough for the target grid; revisit only if profiling demands it |
| pnpm / yarn | Rejected | npm 11 is installed and sufficient; fewer tools to learn |

------------------------------------------------------------------------

## 5. Repository layout

```
ArcaneW/
  package.json                  # npm workspaces, root scripts
  tsconfig.base.json            # shared strict TS config + workspace paths
  vitest.config.ts              # test runner + workspace aliases
  README.md
  LICENSE                       # GPL-3.0-only
  TECH_STACK.md                 # this file
  Arcane_World_Concept_v1.md    # current design doc
  Arcane_World_Concept_Design.md# archived v0.2 design doc
  docs/
    spec/
      language-v0.md            # frozen language spec (M0)
  content/
    elements.json               # element definitions
    biomes.json                 # ambient elemental ratios
    runes.json                  # rune metadata/costs (glyph slots)
    spells/                     # .arcane sources
    styles/                     # Created Magic styles (M5)
    arenas/                     # ArenaMap JSON (M6)
    arenas/source/              # LDtk projects (M6)
  packages/
    schema/     @arcane/schema    # Zod schemas, shared types, WorldPort
    core/       @arcane/core      # language: parser, macros, IR, validator, runtime
    sim/        @arcane/sim       # pixel mana simulation (M2)
    renderer/   @arcane/renderer  # Canvas 2D renderer (M2)
    cli/        @arcane/cli       # headless runner + scenario tests
  apps/
    web/        @arcane/web       # Vite + React editor/game shell
  tools/
    ldtk-to-arena/                # LDtk export → ArenaMap JSON (M6)
  .github/
    workflows/
      ci.yml                      # typecheck + tests + build
      pages.yml                   # deploy apps/web to GitHub Pages
```

------------------------------------------------------------------------

## 6. Dependency rules

The dependency graph is deliberately acyclic:

```
schema  ←  core  ←  cli
  ↑        ↑
  ├──── sim ──── renderer (M2)
  └──── apps/web (imports core, sim, renderer, schema)
```

- `@arcane/schema` has no internal dependencies. It owns shared contracts.
- `@arcane/core` depends only on `schema`. It never imports DOM, React,
  or `sim`.
- `@arcane/sim` depends only on `schema`. It never imports React or
  `core`.
- `@arcane/renderer` depends on `schema` and consumes read-only
  simulation state structurally (`@arcane/sim` is a dev dependency for
  tests); it never imports React.
- Only `apps/web` imports React and touches browser DOM/UI.
- `@arcane/cli` wires `core` and `sim` (or the M1 mock world) for headless
  tests and developer runs.
- Runtime and simulation meet only through the `WorldPort` interface
  defined in `schema`; swapping the M1 mock for the real M2 simulation
  does not change the language core.
- `content/` is data, not code. Everything in it is validated by schemas.

### Modularity rules for features

- **Adding a rune** = add its evaluator/metadata to the core rune registry
  + add its display/cost entry in `content/runes.json` (glyph id, name,
  description, `mtCost`, `paramWeights`). The editor palette, diagnostics,
  and CLI pick it up automatically. No UI changes required.
- **Adding an element** = add it to `content/elements.json` + register its
  simulation behavior in `sim`. Language runes stay element-agnostic.
- **Adding a biome** = data only: `content/biomes.json` mix + density.
- **Adding a style** = data only: `content/styles/*.json` consumed by the
  renderer.
- **Adding a spell** = an `.arcane` file; no code changes.
- **Adding an arena** = JSON (or LDtk export later); no code changes.

------------------------------------------------------------------------

## 7. Package contracts

### `@arcane/schema`

Single source of truth for types and validation:

- Content schemas: `ElementSpec`, `BiomeSpec`, `RuneMeta` (costs, display).
- Language contracts: `SpellIR`, stage/param types, `CompileResult`,
  `Diagnostic`, compile/runtime error codes.
- World contracts: `WorldPort` (`sampleAmbient`, `emitEffect`),
  `SpellEffect`, `CastContext`, `CastResult`, `TraceEvent`.
- Later: `ArenaMap`, `StyleSheet`, save-file formats.

### `@arcane/core`

Pure language implementation:

- Text `.arcane` lexer/parser → AST.
- Macro (`word`) expansion and cycle detection.
- Type-directed validator/compiler → `SpellIR` or diagnostics.
- MT complexity and cast-cost computation from `content/runes.json`.
- Deterministic tick runtime with MP spending, resonance checks, body
  accumulation, effect emission, and execution traces.
- Exposes `compileSpell(source, options)` and `runCast(ir, options)`.

### `@arcane/sim` (M2)

- 2D side-view pixel grid of elemental mana.
- Fixed deterministic tick; typed-array storage; local/active-region
  simulation.
- Ambient biome mix, diffusion/flow, heat, basic reactions, bodies and
  effects as pixels, entity statuses.
- Implements `WorldPort`; no rendering, no language dependency.

### `@arcane/renderer` (M2)

- Canvas 2D world renderer: `ImageData` pixel buffer, integer scaling,
  camera, overlays (mana flow, diagnostics).
- Applies Created Magic styles (M5) from simulated pixel state.
- No React; exposes a plain renderer interface.

### `@arcane/cli`

- `npm run arcane -- run <spell.arcane> --biome <id> --mp <n> ...`
- Loads and validates `content/`, compiles the spell, runs it against the
  mock world (M1) or real sim (M2+), prints diagnostics/trace, supports
  `--json` for tests.
- Also serves as the end-to-end test harness.

### `apps/web` (M3+)

- Vite + React app with two views: **Research** (spell board + test
  chamber) and **Arena** (gameplay).
- React Flow (`@xyflow/react`) for rune/graph editing once the shapes
  layer exists; SVG spell board for geometry; Zustand for app state.
- Composes `core`, `sim`, `renderer`, and `schema`; the only package that
  knows about React or DOM UI.

------------------------------------------------------------------------

## 8. Technical conventions

- **Module system:** ES modules everywhere (`"type": "module"`).
- **TypeScript:** `strict`, `noUncheckedIndexedAccess`, bundler module
  resolution; `tsc --noEmit` as typecheck, no package build step for
  libraries (tsx/Vite/Vitest consume TS sources via workspace packages).
- **Simulation time:** fixed logical tick, deterministic; seeded RNG when
  randomness is introduced. Traces and tests must be reproducible.
- **Spell source format:** `.arcane` text (pipeline + `word` macros);
  compiled/saved IR as JSON (`.spell.json`) versioned by `SpellIR.version`.
- **Units:** abstract mana units for v0; numbers live in `content/` and
  the language spec, not hardcoded in UI. Examples in docs are
  illustrative until frozen by the spec.
- **No secrets in the repo.** Client OAuth tokens (later) live only in
  browser storage; minimal scopes.
- **Minimal dependencies:** add a package only when it replaces
  significant custom code (React Flow, Zod, Vite, Vitest, tsx).

------------------------------------------------------------------------

## 9. Hosting and CI/CD

- **Repository:** public `Darkstrike03/ArcaneW`, branch `main`.
- **CI (`ci.yml`):** on push and pull request — `npm ci`,
  `npm run typecheck`, `npm test`, `npm run build`.
- **Pages (`pages.yml`):** on push to `main` — build `apps/web` and deploy
  with the official GitHub Pages Actions (`actions/upload-pages-artifact`
  + `actions/deploy-pages`). Pages source set to "GitHub Actions".
- **Vite base path:** `/ArcaneW/` for project Pages. App URL:
  https://darkstrike03.github.io/ArcaneW/
- **No server runtime:** Pages serves static files only. Everything is
  client-side and local-first.
- **Offline:** service worker/PWA support is a later step; the app should
  never require the network to play.

------------------------------------------------------------------------

## 10. GitHub as platform and backend (staged)

**Stage 0 — v0 (now):** no backend. Spellbook in browser storage;
import/export via JSON files; content and sample spells live in the repo;
Pages hosts the build.

**Stage 1 — sharing without accounts:** spell share codes (compressed
JSON in URL fragment) and downloadable `.spell.json` files.

**Stage 2 — GitHub identity and storage:** GitHub OAuth **Device Flow**
(works from a static site with a public client id and no server secret)
+ GitHub API to save/load spells as gists or repo files. Fine-grained
scopes; tokens stored locally in the browser; never committed.

**Stage 3 — repository ecosystem:** a central spell index repository
updated through PRs or GitHub Actions, and a searchable catalog served as
static JSON. Moderation, versioning, dependency info.

Constraints to respect: unauthenticated GitHub API rate limits are low;
authenticated limits are much higher; Pages cannot run server code; all
writes go through the GitHub API with user consent.

------------------------------------------------------------------------

## 11. Map authoring (LDtk and Godot)

- **v0:** arenas are plain JSON matching the `ArenaMap` schema; simple
  tests/mock arenas need no editor.
- **M6:** LDtk is the planned arena editor. Keep `.ldtk` source files in
  `content/arenas/source/`; a small Node converter (`tools/ldtk-to-arena`)
  converts LDtk JSON exports into `content/arenas/*.json`. Tile/IntGrid
  layers define materials; entity layers define spawn points and biome
  zones. The game reads only our JSON.
- **Godot:** deferred. It is not a runtime dependency. If ever used as an
  authoring tool, a GDScript exporter (not C#) could write our JSON; the
  Godot project would live under `tools/`. Godot 4 C# cannot export to
  web (only experimental PRs), and web export via GDScript is not needed
  for our stack.

------------------------------------------------------------------------

## 12. Standalone packaging (later)

1. **PWA:** installable, offline-capable web app from the same build.
2. **Native window:** wrap the same static build in either
   - a small **C# WinForms/WPF host using WebView2** (Windows 10/11 ships
     the WebView2 runtime), or
   - **Tauri v2** (uses WebView2 on Windows; cross-platform).
   Both open a native window with the web app inside; no backend change.
   Godot is not required for standalone packaging.

------------------------------------------------------------------------

## 13. Testing and quality gates

- **Vitest** for unit and integration tests (root `vitest.config.ts`).
- **Determinism:** fixed tick, seeded RNG, no wall-clock time in core or
  sim logic.
- **Language tests:** parser, macro expansion, type errors, complexity/MT
  gate, biome-dependent fireball behavior, runtime failures, golden
  traces via `--json`.
- **Content validation:** `content/*.json` validated by Zod at load;
  broken content fails tests and CLI with clear diagnostics.
- **Quality gates in CI:** `npm run typecheck`, `npm test`,
  `npm run build` must pass before merge to `main`.
- **Later (optional):** Playwright smoke tests for the web app.

------------------------------------------------------------------------

## 14. Environment and commands

Local environment: Windows, PowerShell 5.1, Node 24.22, npm 11.6,
Git 2.53, GitHub CLI 2.89 (authenticated as `Darkstrike03`).

```
npm install                                  # install workspace deps
npm run typecheck                            # strict TS check, all packages
npm test                                     # Vitest
npm run arcane -- run content/spells/fireball.arcane --biome ice --mp 50
npm run dev -w apps/web                      # Vite dev server
npm run build                                # build apps/web
npm run dev -w apps/web -- --host            # optional LAN testing
```

The `.arcane` CLI and content schema are described in
[`docs/spec/language-v0.md`](./docs/spec/language-v0.md).

------------------------------------------------------------------------

## 15. Constraints, non-goals, and license

- **Non-goals for v0/M1:** 3D/voxel, game-engine runtime, multiplayer,
  backend server, database, auth, mobile, native packaging, art assets.
- **Core/sim purity:** no DOM APIs or React in `core`/`sim`; the renderer
  is the only browser-graphics package; only `apps/web` uses React.
- **License:** **GPL-3.0-only** for now (see `LICENSE`), so distributed
  derivatives must remain open source under the same terms. A future
  switch to MIT is possible only while the project is effectively owned
  by the current copyright holder(s); once outside contributors join,
  relicensing requires their permission. Revisit deliberately later.

------------------------------------------------------------------------

## 16. Stack by milestone

| Milestone | Stack pieces introduced |
|---|---|
| Phase 0 / Bootstrap | npm workspaces, TS configs, Vitest, Vite React shell, CI + Pages |
| M0 — Spec freeze | `docs/spec/language-v0.md`, Zod content schemas, content JSON |
| M1 — Headless language | `@arcane/schema`, `@arcane/core`, `@arcane/cli`, mock world, tests |
| M2 — Pixel prototype | `@arcane/sim`, `@arcane/renderer` (Canvas 2D), test chamber page |
| M3 — Research editor | React Flow / rune UI, Zustand, glyph metadata, spellbook storage |
| M4 — Shapes | SVG spell board, planar-graph compiler → same IR |
| M5 — Created Magic | Style schemas, palette evaluation in renderer |
| M6 — Arena | `ArenaMap` schema, LDtk converter, entities/statuses, casting |
| M7 — Content & sharing | Export/import, share codes, GitHub Device Flow/API later, PWA |
