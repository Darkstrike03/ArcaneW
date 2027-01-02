# Arcane World — Pixel Mana Simulation v0 Specification

- **Status:** Frozen for M2 (pixel prototype); amended in M2.1 for the visual refinement pass (magicules, domain ring, tower/gather visuals, thermal ramp) and in M3 for the Research editor integration (§10). Historical record: simulation behavior is now implemented from [`world-core-v1.md`](./world-core-v1.md) (Phase 2 backbone, Phase 3 laws)
- **Scope:** Grid model, magicule model, biome ambient, caster domain, spell effects as bodies, transport/relaxation, ambient sampling through `WorldPort`, renderer contract, test-chamber playback.
- **Related:** [`Arcane_World_Concept_v1.md`](../../Arcane_World_Concept_v1.md) (design), [`language-v0.md`](./language-v0.md) (runtime and `WorldPort`), [`research-v0.md`](./research-v0.md) (editor), [`world-core-v1.md`](./world-core-v1.md) (canon for the next simulation version; wins on conflicts), [`TECH_STACK.md`](../../TECH_STACK.md) (stack)
- **Reference implementation:** `@arcane/sim`, `@arcane/renderer`, `apps/web` (`TestChamber`)
- **Reference content:** `content/elements.json`, `content/biomes.json`

All numbers below are the frozen v0 defaults. They live in
`@arcane/sim` constants (`DEFAULT_PHYSICS`, `DEFAULT_SIM_WIDTH`,
`DEFAULT_SIM_HEIGHT`), `@arcane/schema` constants (`DOMAIN_CELLS_PER_MT`),
and `content/*.json`, never in UI code.

------------------------------------------------------------------------

## 1. Overview

The simulation is a deterministic 2D grid of elemental mana. Every cell
holds an amount of Air, Water, Fire, and Earth, plus a temperature. It is
the first real implementation of the language runtime's `WorldPort`:

- `sampleAmbient(radius)` lets `DRAW` read the **local** ambient mana, so
  resonance and top-up needs depend on what the world actually contains.
- `emitEffect(effect)` turns a released spell effect into a **body** that
  moves through the grid, sheds trail mass, heats cells it touches, and
  deposits everything when it expires or hits the boundary.

`@arcane/sim` is pure TypeScript over typed arrays. It has no DOM, React,
or `@arcane/core` imports, no randomness, and no wall-clock time: state
changes only through `step()` and `spawnEffect()`.

------------------------------------------------------------------------

## 2. Grid and state

- Grid size: `width x height` cells, default **160 x 90**.
- Coordinates: `x` grows right, `y` grows down, origin at the top-left
  cell `(0, 0)`.
- Cell state:
  - `amounts[element]` — four `Float32Array`s (Air, Water, Fire, Earth),
    row-major index `y * width + x`.
  - `temperature` — one `Float32Array` in kelvin.
- World state: `tick` (integer, starts at 0), `timeSeconds` (`tick * dt`
  for constant `dt`, default `0.1 s` = `TICK_SECONDS`), and the list of
  live bodies.
- Caster point: `(floor(width * 0.2), floor(height / 2))` by default
  (**32, 45** on the default grid), overridable with `caster`.
- `reset()` fills every cell with the biome's ambient target and ambient
  temperature, clears bodies, and resets `tick`, `timeSeconds`, and body
  ids to 0 / 0 / 1.

### 2.1 Mana and magicules (M2.1)

- **Mana** is the substrate: every pixel of the grid holds elemental mana.
- The **magicule** is the stable bound unit of mana. Each magicule binds
  Air, Earth, Water, and Fire in the biome's stable ratio (the biome's
  `mix`, §3). A magicule is tiny and individually invisible: the world is
  full of them, but stable ambient mana renders as nothing (black
  background).
- **Visibility rule** (renderer, §8.2): mana becomes visible only when it
  is **concentrated** (cell density above the ambient target), **broken**
  (composition leaves the stable ratio, e.g. pure Fire or a Fire-rich
  trail), or **thermally excited** (temperature departs from ambient).
- **Bonds break** when an element is extracted or added (DRAW / FILTER /
  TOPUP and body deposits). In M2.1 this is reflected only through the
  composition deviation; explicit bound/free pools and leftover magicules
  seeking the missing element nearby to re-bond are deferred (§10.1).
- **Element colors** (`content/elements.json`): Air `#90ee90` (light
  green), Earth `#8b5a2b` (brown), Fire `#ff2d20` (bright red), Water
  `#003153` (Prussian blue). A stable magicule's color is the
  ratio-weighted blend of its elements (its "magicule color"), used for
  gathering sparkles and for visible ambient-ratio mana.

### 2.2 Caster domain (control zone)

- The caster (the arcane tower crystal at `caster`, default `(32, 45)`)
  projects a **domain**: a circular spiritual field whose radius in grid
  cells is `DOMAIN_CELLS_PER_MT * MT` with `DOMAIN_CELLS_PER_MT = 2`
  (1 MT = 2 cells of range), where `MT` is the caster's mental / spiritual
  power (the MT input / pool, not the spell's `castMtCost`).
- Inside the domain a released spell is under the caster's control;
  outside the domain control is lost and ordinary physics (gravity, ...)
  takes over. **M2.1 implements the visual ring only** (§8.4, §10): no
  control or gravity simulation runs yet (deferred, §10.1).
- The domain is not consumed by casting in v0; it is derived live from
  MT. At MT 20 the radius is 40 cells (visible ring around the tower on
  the default grid); at MT 100 it is 200 cells, wider than the 160×90
  chamber.

------------------------------------------------------------------------

## 3. Biome ambient

Let `mix = normalizedMix(biome)` (fractions summing to 1). For each
element `e`:

```
ambientTarget[e]     = biome.density * mix[e]
ambientTemperatureK  = sum over e of (mix[e] * baseTemperatureK[e])
```

| Biome | Density | Air | Water | Fire | Earth | Ambient temp |
|---|---|---|---|---|---|---|
| `hell` | 10 | 0.9 | 0.2 | 8.0 | 0.9 | 618.6 K |
| `temperate` | 10 | 3.0 | 2.5 | 2.0 | 2.5 | 374.4 K |
| `ice` | 10 | 2.0 | 5.0 | 0.2 | 2.8 | 301.14 K |

The ambient temperature is mass-weighted by the mix using each element's
`baseTemperatureK` (Air 293, Water 293, Fire 700, Earth 293).

------------------------------------------------------------------------

## 4. Effects become bodies

`spawnEffect(effect)` (also `SimWorld.emitEffect`) turns a
`ProjectileEffect` into a `SimBody`:

- `mass = sum over e of max(0, composition[e])`. An effect with zero
  mass throws.
- `position = caster + (origin.x, -origin.y)` and
  `velocity = (velocity.x, -velocity.y)`: the runtime's y axis points up,
  the grid's y axis points down. Negative zero is normalized to `0`.
- Velocity is in **grid cells per second**.
- `radius = max(0.75, sqrt((mass / max(density, 0.01)) * pixelsPerMassUnit / pi))`
  with `pixelsPerMassUnit = 12`.
- Body fields: `id` (incrementing from 1), `form`, `position`,
  `velocity`, `mass`, `initialMass`, `density`, `temperatureK`,
  `composition`, `lifetimeMs`, `ageMs = 0`, `radius`, optional
  `direction`.
- Bodies are independent of each other in v0 (no body-body collisions or
  merging).

**Fireball at release:** mass 10.4, density 3, temperature 900 K →
radius `sqrt((10.4 / 3) * 12 / pi) ≈ 3.639` cells. It spawns at the
caster with velocity `(12, 0)` and lifetime 3000 ms, and is deposited on
boundary impact or expiry.

------------------------------------------------------------------------

## 5. Tick order

Every `step()` performs, in this exact order:

1. `diffuseTemperature()`
2. `diffuseElements()`
3. `relaxTemperature()`
4. `relaxElements()`
5. `updateBodies()`
6. `tick += 1`, `timeSeconds += dt`

### 5.1 Diffusion (per tick)

For each cell, with 4-neighborhood (up, down, left, right):

```
next[c] = v + k * (sum(neighbors) - 4 * v)
```

Neighbors outside the grid are replaced by the cell's own value (clamped
boundary). The pass reads the previous array and writes a scratch buffer,
then copies it back.

- Temperature uses `thermalDiffusionPerTick`, clamped to `[0, 0.24]`.
- Each element uses `elementDiffusionPerTick[element]`.
- A pass is skipped when its `k <= 0`.

### 5.2 Relaxation (per tick)

```
rate = min(1, ratePerSecond * dt)
x   += (target - x) * rate
```

- Elements relax toward `ambientTarget[e]` at
  `ambientRelaxPerSecond = 0.25 /s` (0.025 per tick at `dt = 0.1`).
- Temperature relaxes toward `ambientTemperatureK` at
  `temperatureRelaxPerSecond = 0.08 /s` (0.008 per tick at `dt = 0.1`).

### 5.3 Default physics (`DEFAULT_PHYSICS`)

| Parameter | Default | Unit |
|---|---|---|
| `ambientRelaxPerSecond` | 0.25 | 1/s |
| `thermalDiffusionPerTick` | 0.12 | per tick |
| `temperatureRelaxPerSecond` | 0.08 | 1/s |
| `elementDiffusionPerTick.Air` | 0.06 | per tick |
| `elementDiffusionPerTick.Water` | 0.03 | per tick |
| `elementDiffusionPerTick.Fire` | 0.05 | per tick |
| `elementDiffusionPerTick.Earth` | 0.015 | per tick |
| `trailShedPerSecond` | 0.12 | 1/s |
| `bodyHeatContactPerSecond` | 2.0 | 1/s |
| `pixelsPerMassUnit` | 12 | cells^2 per (mass/density) |

------------------------------------------------------------------------

## 6. Bodies over time (`updateBodies`)

For each body, in list order:

1. `ageMs += dt * 1000`; `position += velocity * dt`.
2. Clamp the position inside the grid using a margin of
   `min(radius, (dimension - 1) / 2)` per axis. If clamping occurred, the
   body **hits the boundary**.
3. If the body hit the boundary or `ageMs >= lifetimeMs`, deposit its
   remaining mass and heat into its disk and remove it.
4. Otherwise, shed trail mass: `shed = mass * min(1, trailShedPerSecond * dt)`.
   Deposit the disk (heat contact **and** the shed mass), reduce the
   body's mass and composition by the shed fraction, and drop the body if
   its mass falls to `<= 1e-6`.
5. Recompute `radius` from the remaining mass.

### 6.1 Disk deposit

The disk is the set of grid cells whose centers `(x, y)` satisfy
`(x - cx)^2 + (y - cy)^2 <= radius^2`, bounded to the grid. If the disk
contains no cells, the nearest clamped rounded cell is used.

- **Heat contact (always applied):** each disk cell's temperature moves
  toward `body.temperatureK` by
  `1 - exp(-bodyHeatContactPerSecond * dt)`.
- **Mass deposit:** if `massToDeposit > 0`, each disk cell receives
  `(massToDeposit / cellCount) * (composition[e] / sum(composition))` of
  each element.

Mass is conserved across the grid and bodies whenever diffusion and both
relaxations are disabled. With default physics, ambient relaxation
slowly pulls the grid back toward the biome's target and temperature
relaxes toward ambient.

------------------------------------------------------------------------

## 7. WorldPort adapter (`SimWorld`)

### 7.1 `sampleAmbient(radius)`

- `r = max(1, round(radius))` cells; circle of radius `r` centered on
  `castPoint` (default: the simulation's caster), restricted to integer
  cells with `dx^2 + dy^2 <= r^2` inside the grid.
- `density = (sum of all element amounts in the circle) / cellCount`.
- `mix[e] = (sum of element e in the circle) / (sum of all elements)`.
- If no cells or total `<= 1e-9`, fall back to the biome's density and
  normalized mix.
- Sampling is a pure read; it consumes nothing. `DRAW(r)` passes its
  radius to this method.

### 7.2 Emergent resonance

Because `sampleAmbient` reads the live grid, local conditions change what
a cast costs:

- Fresh `hell` grid: circle density 10, Fire fraction 0.8 → `DRAW(r=4)`
  yields 8 Fire/s, so `TOPUP(Fire, min=8)` has zero deficit. Fireball
  resonates with 0 MP.
- If the Fire around the caster is depleted, the same circle samples
  density 2 with Fire fraction 0 → `TOPUP` deficit 8/s → resonance needs
  16 MP/s. Fireball at `mp = 0` then fails with
  `INSUFFICIENT_RESONANCE`.

### 7.3 Test-chamber playback

`runCast` is synchronous and calls `world.emitEffect` at the release
tick. The test chamber passes a **collecting** world whose
`sampleAmbient` delegates to `SimWorld`, then schedules each returned
effect into the simulation at `castStart + result.durationSeconds`.
The grid body therefore appears exactly when the cast would release it
(e.g. 1.3 s for fireball), and the effect is not spawned twice.

------------------------------------------------------------------------

## 8. Renderer contract (`@arcane/renderer`)

### 8.1 Inputs

`RenderState` is a structural interface satisfied by `Simulation`:

```ts
interface RenderState {
  width: number;
  height: number;
  amounts: Record<ElementId, Float32Array>;
  temperature: Float32Array;
  bodies: readonly RenderBody[]; // position, radius, mass, temperatureK, composition
  ambient: { density: number; temperatureK: number; mix: Record<ElementId, number> };
}
```

`ambient.mix` is the biome's stable magicule ratio (`Simulation.ambient.mix`).
It is normalized internally and used for the broken-bond visibility test.

`paletteFromContent(content)` reads element colors from the content hex
strings (3- or 6-digit; invalid colors fall back to white) and adds
`background [0, 0, 0]`, `hot [255, 196, 110]`, `cold [110, 190, 255]`.
The shipped element colors are Air `[144, 238, 144]`, Water `[0, 49, 83]`,
Fire `[255, 45, 32]`, Earth `[139, 90, 43]`.

### 8.2 `renderSimToRGBA(state, palette, out?)`

Pure function returning a row-major RGBA `Uint8ClampedArray` of
`width * height * 4` bytes. A supplied `out` is reused; a wrong length,
malformed state, or non-positive integer size throws `RangeError`.
Alpha is always 255.

Base cells, in order:

1. `total = sum(amounts[e])`. If `total <= 1e-6`, the pixel is the
   palette background.
2. **Visibility (M2.1).** With `share_e = amount_e / total`,
   `deviation = 0.5 * sum(|share_e - mix_e|)`,
   `concentration = total / density`, and
   `delta = temperature - ambient.temperatureK`:

   ```
   concentrationExcitement = clamp((concentration - 1.3) / (1.8 - 1.3), 0, 1)
   brokenExcitement        = clamp((deviation - 0.15) / (0.45 - 0.15), 0, 1)
   thermalExcitement       = clamp((|delta| - 10) / (60 - 10), 0, 1)
   visibility              = max of the three
   ```

   - `visibility <= 0`: paint the background (stable ambient magicules
     are invisible).
   - `0 < visibility < 1`: deterministic spatial dither — paint the cell
     only when `hash01(x, y) < visibility`, using the integer hash
     `h = imul(x, 374761393) + imul(y, 668265263)`,
     `h = imul(h ^ (h >>> 13), 1274126177)`, `h ^= h >>> 16`,
     `hash01 = (h >>> 0) / 2^32`. There is no per-frame randomness.
   - `visibility = 1`: always painted.
3. Base color is the amount-weighted average element color.
4. Temperature tint: `delta > 0` mixes toward `hot` by
   `min(1, delta / 500) * 0.8`; `delta < 0` mixes toward `cold` by
   `min(1, -delta / 300) * 0.8`.
5. Brightness: `0.45 + 0.55 * clamp(total / (1.5 * ambient.density), 0, 1)`.

**Thermal ramp (`thermalColorForTemperature(K)`).** Piecewise-linear
interpolation between stops; returns `null` below 480 K:

| Temperature (K) | Color | Stop |
|---|---|---|
| 480 | `[36, 6, 5]` | ember start |
| 560 | `[150, 26, 18]` | dark red |
| 680 | `[255, 45, 32]` | bright red |
| 760 | `[255, 167, 0]` | chrome yellow |
| 830 | `[255, 233, 74]` | bright yellow |
| 880 | `[255, 255, 255]` | white |
| 1600 | `[190, 226, 255]` | blue-white (reserved for extreme heat) |

Values above 1600 K clamp to blue-white.

**Bodies** are drawn after all cells, in list order; bodies with
`mass <= 0` or `radius <= 0` are skipped. `outer = radius + 0.5`.

- If `thermalColorForTemperature(temperatureK)` is non-null, the body
  uses the thermal ramp with a radial profile:
  - `edgeTemp = temperatureK > ambientTemp ? max(ambientTemp, temperatureK - 220) : temperatureK`
    (`BODY_EDGE_COOLING_K = 220`).
  - With `u = distance / outer`,
    `T(u) = edgeTemp + (temperatureK - edgeTemp) * (1 - u^2)`.
  - Each pixel uses `thermalColorForTemperature(T(u))`, falling back to
    the composition color if `T(u) < 480 K`.
  - A faint glow (peak alpha `0.2`, extending `1.5` cells beyond `outer`,
    colored by the edge temperature) surrounds thermal bodies.
  - For a 900 K Fireball in Temperate (ambient 374.4 K → edge 680 K):
    white core `u <= 0.30`, bright yellow `0.30–0.56`, chrome yellow
    `0.56–0.80`, bright red rim `0.80–1.00`.
- Otherwise (below 480 K) the body uses its composition-weighted element
  color (or `hot` when the composition is empty), tinted as in step 4
  and scaled by `1.1`.
- Pixels with `distance < outer` are alpha blended with
  `clamp(outer - distance, 0, 1) * 0.92` (opaque core, one-cell soft edge).

### 8.3 Tower and gather layers (M2.1)

These are pure pixel layers drawn over the shaded RGBA buffer (both
validate dimensions and buffer length, throwing `RangeError`):

- `drawTowerLayer(buffer, width, height, caster)` stamps the arcane
  tower, purely visual: a crystal diamond (half-width 3, half-height 4
  cells) centered on the caster cell `(round(caster.x), round(caster.y))`
  with a bright cyan/white core and a soft blue glow, a 7-cell stone
  capital below it, a 5-cell shaft (`cx ± 2`) down to the last 4 rows,
  and a stepped base at the bottom edge. Fixed colors: crystal core
  `[240, 252, 255]`, inner `[140, 226, 255]`, edge `[72, 154, 214]`,
  stone light `[104, 112, 140]`, mid `[62, 70, 94]`, dark `[40, 46, 64]`.
- `createGatherPlan(state, palette, { caster, radiusCells, durationSeconds, seed?, count? })`
  returns `{ target, durationSeconds, particles }` (visual only). Default
  count is `clamp(round(radiusCells * 0.9), 24, 72)`. Using a seeded
  `mulberry32` RNG, each particle samples a cell uniformly by area inside
  the disk of `radiusCells` around `caster`, takes that cell's magicule
  color (composition-weighted elements, or the ambient ratio when the
  cell is empty) lifted 25% toward white, and gets
  `startFraction = rng() * 0.35` and
  `travelFraction = min(0.45 + rng() * 0.35, 1 - startFraction)`.
- `drawGatherLayer(buffer, width, height, plan, elapsedSeconds)` draws
  each active particle as a 1-cell dot at
  `from + (target - from) * easeInQuad(u)` where
  `u = (elapsedSeconds / durationSeconds - startFraction) / travelFraction`
  for `0 < u < 1`, so sparkles accelerate into the crystal and disappear
  when the channel completes.

### 8.4 `CanvasRenderer`

`new CanvasRenderer(canvas, { palette, scale })` (default `scale = 6`)
owns an offscreen canvas at simulation resolution. `render(state, overlay?)`
runs, in order:

1. `renderSimToRGBA` into the offscreen `ImageData`.
2. `drawTowerLayer` at `overlay.caster` (when provided).
3. `drawGatherLayer` for each `overlay.gathers` entry
   (`{ plan, startTimeSeconds }`) with
   `elapsed = overlay.timeSeconds - startTimeSeconds` (when
   `overlay.timeSeconds` is provided).
4. `putImageData`, then scale with `drawImage` and
   `imageSmoothingEnabled = false`.
5. If `overlay.domainRadius > 0`, stroke the **domain ring** on the output
   canvas: centered at the caster cell center
   `((caster.x + 0.5) * scaleX, (caster.y + 0.5) * scaleY)` with radius
   `domainRadius * scale`. A dashed 1.5 px circle
   (`rgba(150, 205, 255, 0.42)`, dash `[8, 6]`) plus a faint solid inner
   circle 4 px smaller (`rgba(150, 205, 255, 0.14)`). The ring is clipped
   naturally by the canvas.

Calling `render(state)` without an overlay keeps the pre-M2.1 behavior
(grid and bodies only). At 160x90 and scale 6 the canvas backing store is
960x540.

------------------------------------------------------------------------

## 9. Determinism and performance

- No randomness and no wall-clock reads: identical initial state and
  inputs produce identical outputs. State is stored in `Float32Array`s;
  tests compare arrays exactly.
- Renderer visibility dithering uses a deterministic integer hash of the
  cell coordinates, and gather plans use a seeded `mulberry32` PRNG, so
  rendered frames and tests are reproducible. Tower and gather layers are
  visual only and never mutate simulation state.
- Each tick is single-threaded, O(width * height) per pass over a default
  160x90 grid (14,400 cells).
- `Simulation` options allow smaller test grids and physics overrides
  (useful for frozen-physics mass conservation tests).

------------------------------------------------------------------------

## 10. Test chamber (M2.1 web prototype; M3 editor integration)

The Research tab in `apps/web` hosts the Research editor (left) and the
test chamber (right). The editor itself is specified in
[`research-v0.md`](./research-v0.md); this section covers playback and the
chamber contract:

- **Content:** `content/elements.json`, `content/biomes.json`,
  `content/runes.json`, and `content/spells/fireball.arcane` (seeds the
  reference spellbook entry and graph document; see `research-v0.md` §7).
- **Controls:** spell authoring (graph or text) and spellbook in the
  editor panel; biome select, MP and MT inputs (defaults **50 MP and
  20 MT** since M2.1, giving a 40-cell domain), **Cast**,
  **Pause/Resume**, **Reset** in the chamber.
- **Live compile preview:** the current editor document is compiled on
  every edit via `compileDocument` (`compileSpell` for the generated or
  edited source); the editor's compile status shows the spell name,
  `complexity → cast MT cost`, or diagnostics with line/column.
- **Playback:** a `requestAnimationFrame` loop accumulates wall time and
  steps the simulation at a fixed `dt = 0.1 s` (10 ticks per second),
  capped at 10 steps per frame; pausing stops stepping.
- **Domain ring & tower:** the renderer overlay passes `sim.caster` and
  `domainRadius = 2 * MT` live from the MT input, so the tower and dashed
  domain ring update immediately (the loop re-renders on a dirty flag,
  even while paused). The HUD shows `Domain: N cells` and appends
  `(covers chamber)` when the radius reaches the farthest chamber corner.
- **Cast:** the chamber receives the current compiled document as
  `{ compiled, documentEpoch }`. **Cast** is disabled unless MP/MT are
  valid and the document compiles; hints explain which condition is
  missing. On cast it runs `runCast` with a collecting world that reads
  ambient through `SimWorld`, using the current sim time as the cast start
  and the MP/MT inputs as per-cast values (no persistent pool yet).
  Returned effects are queued for `castStart + result.durationSeconds`.
  For successful casts with `domainRadius > 0`, a gather plan is queued
  over the same duration: magicule pixels from inside the domain converge
  on the crystal during the channel, then the body is released. Gathering
  progress follows `sim.timeSeconds` (pausing freezes it), and finished
  plans are removed.
- **Results panel:** shows the last cast summary (spell, ok/failure code,
  ticks, duration, MP/MT spent, complexity → cast cost, runtime error
  message, released body summary) and a collapsible execution trace
  (`<details class="trace">`).
- **Reset / biome change:** resets the simulation, clears queued effects
  and gather plans, re-renders with the current overlay, and clears the
  last result. Selecting, creating, saving a copy of, or deleting the
  active spellbook entry also clears the last cast outcome (via
  `documentEpoch`) but keeps the running world and queued effects.
- **HUD:** simulation time and tick, live body count, live tail count,
  local density, ambient effective weight (`Simulation.ambientWeight`),
  domain range, local ambient bars (mix sampled at the caster, with
  element color swatches so dark colors stay legible).
- **Chamber look (M2.1):** stable ambient mana is invisible on the black
  background; the tower sits at the caster; released fireballs use the
  thermal ramp (white core → bright yellow → chrome yellow → bright red
  rim); hot/cold trail cells appear as dithered embers that fade back
  into stable magicules.

### 10.1 Deferred from M2.1

Tracked so the next passes know what was intentionally left out. Most of
these are absorbed by the approved **World Core v1** plan
([`docs/plans/world-core-v1.md`](../plans/world-core-v1.md)):

- **Magicule bond physics:** explicit bound/free pools, leftover
  magicules seeking the missing element nearby to re-bond (recombination
  pull), and a chaotic biome with no stable ratio. → World Core v1 Phase 3
  (attraction-cycle binding law, free/bound pools, chaotic = free
  particles).
- **Physical channeling:** cast ticks actually draining grid cells while
  magicule pixels gather (gather is visual-only in M2.1). → World Core
  v1 Phase 3 (pool semantics for `sampleAmbient`/`DRAW`).
- **Real-world fire physics:** convection/buoyancy, ignition and spread,
  Air consumption, ash/Earth residue, smoke, radiation cooling. →
  buoyancy in World Core v1 Phase 3; fire/thermal chemistry in **v1.1**.
- **Domain mechanics:** control loss outside the domain and gravity (or
  other physics) on projectiles beyond `2 * MT` cells. → World Core v1
  Phase 3 slice 1 (gravity always acts; domain only steers/sustains).
- **Created Magic styles (M5):** per-spell color/style overrides for the
  thermal ramp and gathers. → stays in M5, after World Core v1.

------------------------------------------------------------------------

## 11. Change log

- **World Core v1 Phase 4 (2027-01-02, `b2b1af8`, tag `world-core-v1.0`):**
  freeze & verify complete. New `packages/sim/tests/invariants.test.ts`
  asserts I1–I12 across biomes/MT/compositions; CLI gains `scenario`
  (`packages/cli/src/scenario.ts`, `@arcane/sim` dependency), casting
  against the live sim with a 100 MT budget and reporting body snapshots,
  remaining bodies/tails, grid totals, finiteness, and timeout. Reference
  Fireball scenario completes in 51 ticks (5.1 s) with 0 bodies/0 tails
  (`--mt 20`: removed at `(68, 45)`; `--mt 0`: ballistic at
  `(65.3403, 85.9454)`). TestChamber HUD adds `Tails` and `Ambient weight`
  rows. Tests: 18 files / 210.
- **World Core v1 Phase 3.4 (2027-01-01):** physical tail parcels and
  renderer flicker are active (T-1–T-3; see `world-core-v1.md` §4.5).
  Surviving bodies emit pure-element `TailParcel`s at the trailing edge
  (composition-proportional shares, element TTLs, body temperature,
  `follow - back` horizontal stream velocity) instead of depositing shed
  mass directly into the disk; the new `tailMotion` phase between
  `bodyMotion` and `deposits` integrates gravity + `tailVerticalAccel[e]` +
  drag with semi-implicit Euler, clamps position inside the grid and speed to
  `tailMaxSpeedCellsPerS`, deposits `min(1, tailDepositPerSecond * dt)` into
  free pools with heat contact, and deposits all remaining mass on expiry.
  `Simulation` exposes `tails` and `tailFlickerCells`. Renderer accepts
  optional `tails`/`tick`/`tailFlickerCells` on `RenderState`, exports
  `tailFlickerOffset` (`hash01`-based deterministic lateral flicker within
  `±tailFlickerCells`), and draws parcels as element-colored, temperature-
  tinted pixels before bodies without mutating state. Fire tails rise and
  stream back, Water tails fall and follow, Air drifts back and rises, Earth
  drops; cast/trajectory reference numbers are unchanged. Renderer palette
  unchanged.
- **World Core v1 Phase 3.3 (2027-01-01):** vertical stratification and
  buoyancy flux are active (`stratification` between attraction and binding;
  see `world-core-v1.md` G-2/E-2). Bound pools drift vertically as a unit by
  composition weight; free elements drift by own element weight; hot mana
  expands and rises; speed is `(G / looseDrag) * (1 - w_amb / w_eff)`
  clamped to `±maxSettleSpeed`, conservative, simultaneous, edge-clamped,
  with M-2 stability after. Uniform equilibrium ambient stays still, so
  Fireball cast/trajectory reference numbers are unchanged; uniform Chaos
  develops an emergent vertical gradient (Air/Fire up, Earth down, Water
  neutral). `Simulation.ambientWeight` exposes the E-1 ambient weight.
  Renderer unchanged.
- **World Core v1 Phase 3.2 (2027-01-01):** magicule binding and the
  attraction cycle are active (`attraction` → `binding` between diffusion
  and body motion; see `world-core-v1.md` M-1–M-6). Added the shipped
  chaotic biome `chaos` (density 10, equal four-element mix, free-only
  mana). `sampleAmbient` weights bound magicules at 1.0 and free particles
  at 0.5, so Chaos samples at density 5; Fireball resonance there is
  13.5 MP/s (MP 0 fails `INSUFFICIENT_RESONANCE`, MP 50 spends 17.55 MP in
  13 ticks). Non-chaotic cast numbers are unchanged; all-bound reset keeps
  their samples at density 10. Renderer unchanged.
- **World Core v1 Phase 3.1 (2027-01-01):** simulation behavior is now
  implemented from [`world-core-v1.md`](./world-core-v1.md). Bodies receive
  full gravity (9.8 cells/s²) plus linear drag with semi-implicit Euler and
  are controlled inside the `2 * MT` domain (`Simulation.mt`/`setMt`/
  `domainRadius`; TestChamber feeds live MT); propelled bodies sustain
  release velocity inside the domain, zero-speed bodies fall, control is
  lost outside and re-acquired on re-entry. Fireball (Temperate) cast
  numbers are unchanged (15.6 MP / 13 MT, 13 ticks, 10.4-mass 900 K body at
  `(12, 0)`); trajectory is re-baselined on the 160×90 grid: `MT = 20`
  ⇒ straight line, expires tick 30 at `(68, 45)`; `MT = 0` ⇒ ballistic,
  bottom-boundary exit tick 30 at `(65.3403, 85.9454)` with velocity
  `(10.3246, 27.3647)`. Renderer unchanged.
- **M3 (2027-01-01) — Research editor integration:** the test chamber is
  now driven by the compiled Research editor document
  (`{ compiled, documentEpoch }`); cast gating on compile success, runtime
  results + collapsible execution trace in the chamber panel, outcome
  reset on active-document changes, and the editor/spellbook spec moved to
  [`research-v0.md`](./research-v0.md). Simulation physics and renderer
  are unchanged in M3.
- **M2.1 (2027-01-01) — visual refinement pass:**
  - New element colors (Air `#90ee90`, Earth `#8b5a2b`, Fire `#ff2d20`,
    Water `#003153`) and black chamber background `[0, 0, 0]`.
  - Mana/magicule model documented (§2.1); renderer visibility rule
    (concentration / broken bonds / thermal excitement + deterministic
    dither) replacing full-brightness ambient rendering.
  - Caster domain introduced (`DOMAIN_CELLS_PER_MT = 2`, §2.2) as a
    ring-only overlay; chamber MT default changed from 100 to 20 so the
    ring is visible.
  - Thermal ramp + radial body profile (white core → bright yellow →
    chrome yellow → bright red rim, faint glow) replacing the old hot
    tint on bodies.
  - Arcane tower layer at the caster, live compile preview, gather pixel
    animation during the cast channel, HUD domain row, and element color
    swatches.
  - Deferred items listed in §10.1.
- **M2 (initial):** pixel mana simulation, biome ambient, bodies,
  `SimWorld`, Canvas 2D renderer, test chamber with Fireball, spec
  frozen.
