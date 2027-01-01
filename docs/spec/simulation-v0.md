# Arcane World — Pixel Mana Simulation v0 Specification

- **Status:** Frozen for M2 (pixel prototype)
- **Scope:** Grid model, biome ambient, spell effects as bodies, transport/relaxation, ambient sampling through `WorldPort`, renderer contract, test-chamber playback.
- **Related:** [`Arcane_World_Concept_v1.md`](../../Arcane_World_Concept_v1.md) (design), [`language-v0.md`](./language-v0.md) (runtime and `WorldPort`), [`TECH_STACK.md`](../../TECH_STACK.md) (stack)
- **Reference implementation:** `@arcane/sim`, `@arcane/renderer`, `apps/web` (`TestChamber`)
- **Reference content:** `content/elements.json`, `content/biomes.json`

All numbers below are the frozen v0 defaults. They live in
`@arcane/sim` constants (`DEFAULT_PHYSICS`, `DEFAULT_SIM_WIDTH`,
`DEFAULT_SIM_HEIGHT`) and `content/*.json`, never in UI code.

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
  ambient: { density: number; temperatureK: number };
}
```

`paletteFromContent(content)` reads element colors from the content hex
strings (3- or 6-digit; invalid colors fall back to white) and adds
`background [7, 9, 16]`, `hot [255, 196, 110]`, `cold [110, 190, 255]`.

### 8.2 `renderSimToRGBA(state, palette, out?)`

Pure function returning a row-major RGBA `Uint8ClampedArray` of
`width * height * 4` bytes. A supplied `out` is reused; a wrong length,
malformed state, or non-positive integer size throws `RangeError`.
Alpha is always 255.

Base cells, in order:

1. `total = sum(amounts[e])`. If `total <= 1e-6`, the pixel is the
   palette background.
2. Otherwise the base color is the amount-weighted average element color.
3. Temperature tint: `delta = temperature - ambient.temperatureK`.
   - `delta > 0`: mix toward `hot` by `min(1, delta / 500) * 0.8`.
   - `delta < 0`: mix toward `cold` by `min(1, -delta / 300) * 0.8`.
4. Brightness: `0.45 + 0.55 * min(1, total / ambient.density)`, so cells
   at ambient density show their full color and sparse cells dim.

Bodies are drawn after all cells, in list order. Bodies with
`mass <= 0` or `radius <= 0` are skipped. A body's color is its
composition-weighted element color (or `hot` when the composition is
empty), tinted like cells relative to ambient temperature, then scaled
by `1.1`. Every pixel whose center is within `radius + 0.5` is alpha
blended with `clamp(radius + 0.5 - distance, 0, 1) * 0.92`, giving an
opaque core and a one-cell soft edge.

### 8.3 `CanvasRenderer`

`new CanvasRenderer(canvas, { palette, scale })` (default `scale = 6`)
owns an offscreen canvas at simulation resolution. `render(state)` writes
`renderSimToRGBA` into the offscreen `ImageData`, calls `putImageData`,
and scales it with `drawImage` and `imageSmoothingEnabled = false`.
At 160x90 and scale 6 the canvas backing store is 960x540.

------------------------------------------------------------------------

## 9. Determinism and performance

- No randomness and no wall-clock reads: identical initial state and
  inputs produce identical outputs. State is stored in `Float32Array`s;
  tests compare arrays exactly.
- Each tick is single-threaded, O(width * height) per pass over a default
  160x90 grid (14,400 cells).
- `Simulation` options allow smaller test grids and physics overrides
  (useful for frozen-physics mass conservation tests).

------------------------------------------------------------------------

## 10. Test chamber (M2 web prototype)

The Research tab in `apps/web` hosts the test chamber:

- **Content:** `content/elements.json`, `content/biomes.json`,
  `content/runes.json`, and `content/spells/fireball.arcane` (loaded as
  raw text) — the textarea starts with the Fireball source.
- **Controls:** spell source editor, biome select, MP and MT inputs
  (defaults 50 and 100), **Cast**, **Pause/Resume**, **Reset**.
- **Playback:** a `requestAnimationFrame` loop accumulates wall time and
  steps the simulation at a fixed `dt = 0.1 s` (10 ticks per second),
  capped at 10 steps per frame; pausing stops stepping.
- **Cast:** compiles the source with `compileSpell` (showing diagnostics
  on failure). On success it runs `runCast` with a collecting world that
  reads ambient through `SimWorld`, using the current sim time as the
  cast start and the MP/MT inputs as per-cast values (no persistent pool
  in M2). Returned effects are queued for
  `castStart + result.durationSeconds`.
- **Reset / biome change:** resets the simulation, clears queued effects,
  and clears the last result.
- **HUD:** simulation time and tick, live body count, local ambient
  (density and mix) sampled at the caster, and the last cast summary
  (spell, ok, ticks, duration, MP/MT spent, complexity, MT cost, or the
  runtime error). Compile diagnostics show code, message, and
  line/column.
