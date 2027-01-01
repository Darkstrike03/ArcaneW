# Arcane World

A 2D side-view pixel game built around a **programmable magic language**. Every pixel is mana, and players write spells instead of picking them from a list.

- **Design doc:** [`Arcane_World_Concept_v1.md`](./Arcane_World_Concept_v1.md)
- **Tech stack:** [`TECH_STACK.md`](./TECH_STACK.md)
- **Language spec:** [`docs/spec/language-v0.md`](./docs/spec/language-v0.md) (M0)
- **Simulation spec:** [`docs/spec/simulation-v0.md`](./docs/spec/simulation-v0.md) (M2, M2.1)
- **Progress tracker:** [`docs/PROGRESS.md`](./docs/PROGRESS.md) (milestones, decisions, deferred work)
- **Play (GitHub Pages):** https://darkstrike03.github.io/ArcaneW/

## Status

Early development. Milestones M0–M2 are implemented, plus the **M2.1 visual refinement pass** of the pixel prototype:

- **M0–M1:** rune language v0 — parser, macros, `SpellIR`, validator, deterministic runtime, cost model, CLI (`@arcane/schema`, `@arcane/core`, `@arcane/cli`).
- **M2:** pixel mana simulation (`@arcane/sim`), pure Canvas 2D renderer (`@arcane/renderer`), and the Research test chamber in `apps/web` where the reference Fireball casts into the grid.
- **M2.1 (current):** black chamber with the mana/magicule visibility rule, caster domain ring (`2 cells per MT`), new element colors, arcane tower at the caster, live compile preview, gather-pixel cast animation, and a thermal-ramp Fireball (white core → bright yellow → chrome yellow → bright red rim).

**Next:** M3 — Research editor (rune pipeline UI, spellbook). Deferred simulation ideas (magicule bond recombination, chaotic biome, physical channeling, real-world fire physics, out-of-domain control loss/gravity) are tracked in [`docs/spec/simulation-v0.md`](./docs/spec/simulation-v0.md) §10.1; implemented changes are logged in §11 and in [`docs/PROGRESS.md`](./docs/PROGRESS.md).

## Repository layout

| Path | Package | Purpose |
|---|---|---|
| `packages/schema` | `@arcane/schema` | Zod content schemas, shared types, `WorldPort` contract |
| `packages/core` | `@arcane/core` | Language: parser, macros, IR, validator, runtime, costs, traces |
| `packages/sim` | `@arcane/sim` | Deterministic pixel mana simulation and `SimWorld` adapter |
| `packages/renderer` | `@arcane/renderer` | Pure RGBA styling and Canvas 2D renderer |
| `packages/cli` | `@arcane/cli` | Headless runner and scenario tests |
| `apps/web` | `@arcane/web` | Vite + React app: Research test chamber and Arena placeholder |
| `content/` | — | Validated data: elements, biomes, runes, spells, styles, arenas |
| `docs/spec/` | — | Frozen specifications |

## Commands

```bash
npm install
npm run typecheck
npm test
npm run arcane -- run content/spells/fireball.arcane --biome ice --mp 50
npm run dev      # web app dev server
npm run build    # production build of apps/web
npm run preview  # serve the production build at http://localhost:4173/ArcaneW/
```

Requires Node.js 24+.

## License

Arcane World is free software licensed under **GPL-3.0-only**. See [`LICENSE`](./LICENSE).
