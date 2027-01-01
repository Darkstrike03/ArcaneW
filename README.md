# Arcane World

A 2D side-view pixel game built around a **programmable magic language**. Every pixel is mana, and players write spells instead of picking them from a list.

- **Design doc:** [`Arcane_World_Concept_v1.md`](./Arcane_World_Concept_v1.md)
- **Tech stack:** [`TECH_STACK.md`](./TECH_STACK.md)
- **Language spec:** [`docs/spec/language-v0.md`](./docs/spec/language-v0.md) (M0)
- **Play (GitHub Pages):** https://darkstrike03.github.io/ArcaneW/

## Status

Early development. The magic language is implemented as a headless library and CLI (M0–M1); simulation, renderer, and web editor follow in M2+.

## Repository layout

| Path | Package | Purpose |
|---|---|---|
| `packages/schema` | `@arcane/schema` | Zod content schemas, shared types, `WorldPort` contract |
| `packages/core` | `@arcane/core` | Language: parser, macros, IR, validator, runtime, costs, traces |
| `packages/cli` | `@arcane/cli` | Headless runner and scenario tests |
| `apps/web` | `@arcane/web` | Vite + React shell (Research and Arena views) |
| `content/` | — | Validated data: elements, biomes, runes, spells, styles, arenas |
| `docs/spec/` | — | Frozen language specification |

`@arcane/sim` (pixel mana simulation) and `@arcane/renderer` (Canvas 2D) arrive in M2.

## Commands

```bash
npm install
npm run typecheck
npm test
npm run arcane -- run content/spells/fireball.arcane --biome ice --mp 50
npm run dev      # web app dev server
npm run build    # production build of apps/web
```

Requires Node.js 24+.

## License

Arcane World is free software licensed under **GPL-3.0-only**. See [`LICENSE`](./LICENSE).
