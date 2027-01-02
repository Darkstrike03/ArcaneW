# Arcane World

A 2D side-view pixel game built around a **programmable magic language**. Every pixel is mana, and players write spells instead of picking them from a list.

- **Design doc:** [`Arcane_World_Concept_v1.md`](./Arcane_World_Concept_v1.md)
- **Tech stack:** [`TECH_STACK.md`](./TECH_STACK.md)
- **Language spec:** [`docs/spec/language-v0.md`](./docs/spec/language-v0.md) (M0)
- **Simulation spec:** [`docs/spec/simulation-v0.md`](./docs/spec/simulation-v0.md) (M2, M2.1)
- **Research editor spec:** [`docs/spec/research-v0.md`](./docs/spec/research-v0.md) (M3)
- **World Core v1 spec:** [`docs/spec/world-core-v1.md`](./docs/spec/world-core-v1.md) (canon: locked world laws, tick order, constants, invariants)
- **World Core v1 plan:** [`docs/plans/world-core-v1.md`](./docs/plans/world-core-v1.md) (approved plan, decisions, phase tracker)
- **Developer notes:** [`docs/notes/developers-musing.md`](./docs/notes/developers-musing.md) (raw design musings folded into World Core v1)
- **Progress tracker:** [`docs/PROGRESS.md`](./docs/PROGRESS.md) (milestones, decisions, deferred work)
- **Play (GitHub Pages):** https://darkstrike03.github.io/ArcaneW/

## Status

Milestones M0–M3 and **World Core v1** are implemented:

- **M0–M1:** rune language v0 — parser, macros, `SpellIR`, validator, deterministic runtime, cost model, CLI (`@arcane/schema`, `@arcane/core`, `@arcane/cli`).
- **M2–M2.1:** pixel mana simulation (`@arcane/sim`), pure Canvas 2D renderer (`@arcane/renderer`), and the Research test chamber with magicule visibility, caster domain ring, arcane tower, gather animation, and thermal-ramp Fireball.
- **M3:** Research editor — React Flow rune pipeline, kind-grouped rune palette with automatic pipeline ordering, rune inspector with parameter editing and per-stage diagnostics, generated `.arcane` preview, editable source mode that expands back into the graph, and a local-storage spellbook seeded with the reference Fireball. The test chamber casts whatever the editor compiles and shows the runtime result and execution trace.
- **World Core v1.0 (frozen, tag `world-core-v1.0`):** locked simulation laws implemented in `@arcane/sim` — gravity/domain control, free/bound magicule pools with attraction-cycle binding, vertical stratification, physical element-driven tails, phase pipeline, invariant suite I1–I12, headless CLI `scenario` runs, and live chamber HUD. See [`docs/spec/world-core-v1.md`](./docs/spec/world-core-v1.md) and [`docs/plans/world-core-v1.md`](./docs/plans/world-core-v1.md). Fire/thermal chemistry is deferred to v1.1.

**Next:** M4 Shapes (SVG spell board, planar-graph compiler → same IR), then M5 Created Magic (style schemas, palette evaluation in renderer). M6 Arena follows. See [`docs/spec/simulation-v0.md`](./docs/spec/simulation-v0.md) §10.1 and [`docs/PROGRESS.md`](./docs/PROGRESS.md).

## Repository layout

| Path | Package | Purpose |
|---|---|---|
| `packages/schema` | `@arcane/schema` | Zod content schemas, shared types, `WorldPort` contract, spellbook schemas |
| `packages/core` | `@arcane/core` | Language: parser, macros, IR, validator, runtime, costs, traces |
| `packages/sim` | `@arcane/sim` | Deterministic pixel mana simulation and `SimWorld` adapter |
| `packages/renderer` | `@arcane/renderer` | Pure RGBA styling and Canvas 2D renderer |
| `packages/cli` | `@arcane/cli` | Headless runner and scenario tests |
| `apps/web` | `@arcane/web` | Vite + React app: Research editor + test chamber and Arena placeholder |
| `content/` | — | Validated data: elements, biomes, runes, spells, styles, arenas |
| `docs/spec/` | — | Frozen specifications |
| `docs/plans/` | — | Approved plans and phase trackers |
| `docs/notes/` | — | Raw design notes (not normative) |

## Commands

```bash
npm install
npm run typecheck
npm test
npm run arcane -- run content/spells/fireball.arcane --biome ice --mp 50
npm run arcane -- scenario content/spells/fireball.arcane --json
npm run dev      # web app dev server
npm run build    # production build of apps/web
npm run preview  # serve the production build at http://localhost:4173/ArcaneW/
```

Requires Node.js 24+.

## License

Arcane World is free software licensed under **GPL-3.0-only**. See [`LICENSE`](./LICENSE).
