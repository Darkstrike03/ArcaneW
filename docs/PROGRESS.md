# Arcane World — Progress Tracker

Last updated: **2027-01-01** (after the M2.1 visual refinement pass).

This file is the quickest way to see where the project is, what was just
done, and what comes next. Specifications stay in `docs/spec/`; detailed
deferred items are in [`simulation-v0.md`](./spec/simulation-v0.md) §10.1.

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| M0 — Spec freeze | `language-v0.md`, Zod content schemas, content JSON | Done |
| M1 — Headless language | parser, macros, IR, validator, runtime, costs, CLI, tests | Done |
| M2 — Pixel prototype | pixel mana simulation, Canvas 2D renderer, web test chamber | Done |
| **M2.1 — Visual refinement** | magicules, black chamber, domain ring, tower/gather visuals, thermal ramp | **Done (current)** |
| M3 — Research editor | React Flow rune UI, spellbook, glyph metadata | Next (not started) |
| M4 — Shapes | SVG spell board, planar-graph compiler → same IR | Planned |
| M5 — Created Magic | style schemas, palette evaluation in renderer | Planned |
| M6 — Arena | ArenaMap schema, LDtk converter, entities/statuses, MT casting | Planned |
| M7 — Content & sharing | export/import, share codes, PWA | Planned |

## Current state

- Monorepo: `@arcane/schema`, `@arcane/core`, `@arcane/sim`,
  `@arcane/renderer`, `@arcane/cli`, `apps/web`, `content/`, `docs/spec/`.
- Tests: 7 Vitest files, 91 tests (sim, core, cli, renderer).
- Checks: `npm run typecheck`, `npm test`, `npm run build`.
- Web app: Vite + React, Research test chamber live at
  https://darkstrike03.github.io/ArcaneW/ (GitHub Pages from `main`).
- Simulation/gameplay numbers still unchanged from M2: Fireball in
  Temperate needs 15.6 MP / 13 MT, channels 13 ticks (1.3 s), releases a
  10.4-mass, 900 K body at velocity `(12, 0)`.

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

## Next up

1. **M3 — Research editor:** rune pipeline UI, spellbook, glyph data.
2. **Deferred simulation work** (do before or alongside arena work as
   needed; details in `simulation-v0.md` §10.1):
   - magicule bound/free pools + neighbor recombination pull; chaotic
     biome;
   - physical channeling (cast ticks draining the grid while gathering);
   - real-world fire physics (convection/buoyancy, ignition/spread, Air
     consumption, ash, smoke, radiation);
   - domain mechanics: control loss outside `2 * MT` cells + gravity;
   - Created Magic per-spell style overrides (M5).

## Session log

- **2027-01-01 — M2.1 visual refinement pass:** reworked renderer
  visibility/thermal ramp, added `tower.ts` + `gather.ts` + overlay/ring
  in `CanvasRenderer`, new element colors, `DOMAIN_CELLS_PER_MT`,
  TestChamber live preview/domain/gather/MT default, HUD swatches, docs
  (`simulation-v0.md` §2.1–2.2, §8, §10–11; `language-v0.md` §7.2;
  README), new renderer tests.
