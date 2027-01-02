# Arcane World — World Core v1 Specification

- **Status:** Canon v1.0 — World Core v1.0 complete and frozen 2027-01-02 (rules locked 2027-01-01; Phase 2 backbone, Phase 3.1 gravity/domain/body control, Phase 3.2 magicule pools/cycle/sampling, Phase 3.3 vertical stratification, Phase 3.4 physical tails, and Phase 4 freeze & verify with invariant suite, CLI scenarios, and HUD implemented; tag `world-core-v1.0`; see [`docs/plans/world-core-v1.md`](../plans/world-core-v1.md))
- **Scope:** The world simulation after M3: ontology (free particles, bound magicules, bodies, tails, domain), locked physical laws, canonical tick order, content tables and constants, conservation/determinism invariants, extension model, and the compatibility contract with the language, editor, and renderer.
- **Authority:** Where this spec and [`simulation-v0.md`](./simulation-v0.md) differ, **this spec wins** for simulation behavior. `simulation-v0.md` remains the historical M2/M2.1 record and still governs renderer pixel styling (§8 there) until amended.
- **Related:** [`simulation-v0.md`](./simulation-v0.md) (M2/M2.1 prototype), [`language-v0.md`](./language-v0.md) (runtime, `WorldPort`, cost model), [`research-v0.md`](./research-v0.md) (editor), [`docs/plans/world-core-v1.md`](../plans/world-core-v1.md) (approved decisions and phases), [`docs/notes/developers-musing.md`](../notes/developers-musing.md) (raw design notes)
- **Reference implementation:** `@arcane/sim`, `@arcane/renderer`, `apps/web` (`TestChamber`) — updated in Phases 2–4.

All fantasy in Arcane World is mana. Everything else — gravity, momentum,
buoyancy, heat, conservation, determinism — behaves as ordinary physics on
the 160×90 grid. Mana itself is a real simulated substance with two states
(free particles and bound magicules), a binding cycle, and physical trail
behavior.

------------------------------------------------------------------------

## 1. Locked principles (from the approved decisions)

1. **Gravity always acts**, on every body, magicule, free particle, and tail
   parcel, everywhere. The domain is not a gravity exception.
2. **The domain is active control only.** Inside `2 * MT` cells of the caster
   the caster may actively steer or sustain a released spell body (bounded
   acceleration). Outside it, only the initial `PROPEL` and ordinary physics
   apply. No element hovers for free; a body released without propulsion
   falls.
3. **The attraction cycle is the binding law.** Fire attracts Air, Air
   attracts Water, Water attracts Earth, Earth attracts Fire. A magicule is a
   bound unit containing all four elements; it forms only when all four are
   present at `>= MAGICULE_MIN_UNIT` (0.1 unit) each, in any ratio. No biome
   is empty of any element (Ice keeps tiny Fire, 0.2 unit/cell). Chaotic mana
   is free particles only; a chaotic biome suppresses binding.
4. **`DRAW` favors bound magicules.** Sampling weights bound magicules at
   1.0 and free particles at `freeDrawWeight = 0.5` because free particles
   are harder to control.
5. **Tails are physical.** A body continuously sheds mass as pure-element
   tail parcels that move, deposit into the grid along the tail, and carry
   heat. Fire trails oppose gravity and force (rise, stream back); Water
   trails follow gravity and force (fall, stream forward). Flicker is
   deterministic.
6. **Coarse deterministic continuum for v1.** Gravity in cells/s², buoyancy,
   drag, heat transfer, and reaction thresholds on the 160×90 grid at
   `dt = 0.1 s`. No RNG, no wall clock. Fire/thermal chemistry is **v1.1**.
7. **Constants live in data.** Numbers live in `content/world.json`,
   `content/elements.json`, `content/biomes.json`, and `@arcane/schema`
   constants — never in UI or sim logic.

------------------------------------------------------------------------

## 2. Ontology and units

- **Grid:** `width x height` cells, default **160 x 90**; `x` grows right,
  `y` grows **down**, origin at cell `(0, 0)`; cell `c = y * width + x`.
- **Tick:** `TICK_SECONDS = 0.1 s`; `timeSeconds = tick * dt`.
- **Gravity vector:** `g = (0, +GRAVITY_CELLS_PER_S2)` (down is positive).
- **Mana amount:** a nonnegative scalar in mana units. Ambient density is 10
  units/cell in shipped biomes; Fireball releases 10.4 units of mass.
- **Element:** `Air`, `Water`, `Fire`, `Earth` (`ELEMENT_IDS`, fixed in
  `@arcane/schema` for v1; new elements are data rows, §9).
- **Free particles:** unbound mana of one element, per cell per element:
  `free[e]`.
- **Bound magicules:** stable four-element mana, per cell per element:
  `bound[e]`. A magicule always contains all four elements; its composition
  ratio is free. Each cell holds at most one bound pool (a mixture of
  magicules with the cell's bound ratio).
- **Total mana per element per cell:** `total[e] = free[e] + bound[e]`.
  `RenderState.amounts[e]` and all legacy amount readers see `total[e]`.
- **Magicule unit:** `MAGICULE_MIN_UNIT = U = 0.1` mana units of each
  element. A bound pool is stable only while every `bound[e] >= U`; a magicule
  forms only when every `free[e] >= U`.
- **Body:** a released spell effect (compacted, condensed mana) with position,
  velocity, mass, density, temperature, composition, lifetime, radius.
- **Tail parcel:** a pure-element clump of shed body mass in flight
  (`element`, `mass`, `position`, `velocity`, `temperatureK`, `ageMs`,
  `ttlMs`).
- **Ambient:** biome-defined target total mixture, temperature, and ambient
  weight (§4.6).
- **Caster / domain:** the caster point (default `(floor(width * 0.2),
  floor(height / 2))` = `(32, 45)`); the domain is the open disk of radius
  `DOMAIN_CELLS_PER_MT * MT = 2 * MT` cells centered on the caster point.
- **Relative weight:** element property `weight[e]` (Air 0.25, Fire 0.75,
  Water 1.0, Earth 2.0). Composition weight
  `w = sum_e share_e * weight[e]` where `share_e = amount_e / sum amount`.
  Effective weight with heat:
  `w_eff = max(minEffectiveWeight, w * (1 - thermalExpansionPerK * max(0, T - ambientT)))`.

------------------------------------------------------------------------

## 3. World state

Per simulation:

- `width`, `height`, `tick`, `timeSeconds`, `biome`, `ambient` (targets),
  `bodies: SimBody[]`, `tailParcels: TailParcel[]`, caster point, `domainRadius`.
- Per cell: `free[e]` (4 `Float32Array`s), `bound[e]` (4 `Float32Array`s),
  `temperature` (1 `Float32Array`).
- Derived read-only views: `total[e] = free[e] + bound[e]`.

**Storage note:** `free[e]`, `bound[e]`, and `total[e]` are three views of the
same state; an implementation may store any two and derive the third.
`@arcane/sim` stores `total` (`amounts`, so legacy readers stay exact) and
`free` (`freeAmounts`), deriving `bound` (`boundAmounts`).

**Pool invariants (must hold after every phase):**

- `free[e] >= 0`, `bound[e] >= 0` everywhere.
- `B = sum_e bound[e] > 0` implies `bound[e] >= U` for all four elements;
  `B = 0` implies all `bound[e] = 0`.
- `total[e]` changes inside the world only through ambient relaxation
  (external source/sink). Every other rule conserves per-element totals
  globally across grid pools + bodies + tail parcels.

**Body state** (`SimBody`, unchanged shape from `simulation-v0.md` §4):
`id`, `form`, `position`, `velocity`, `mass`, `initialMass`, `density`,
`temperatureK`, `composition`, `lifetimeMs`, `ageMs`, `radius`, optional
`direction`, plus `spawnSpeed = |velocity at spawn|` (the propulsion
indicator used by domain control).

**Reset (E-1):** clear bodies and tail parcels; each cell gets
`total[e] = ambientTarget[e]` and `temperature = ambientTemperatureK`.
If the biome is non-chaotic and `ambientTarget[e] >= U` for all e, initialize
the whole target into `bound[e]` (`free[e] = 0`, bound pool at the biome
ratio); otherwise initialize into `free[e]` (`bound[e] = 0`). `tick = 0`,
`timeSeconds = 0`, body ids reset to 1.

------------------------------------------------------------------------

## 4. Locked laws

Rule IDs are permanent and referenced by tests and the ledger (§7).

### 4.1 Gravity and buoyancy

**G-1 — Gravity always acts.** Every body, bound magicule, free particle, and
tail parcel is subject to downward gravitational acceleration
`G = gravityCellsPerS2` (initial 9.8 cells/s²) at every tick, everywhere,
inside and outside any domain.

**G-2 — Buoyancy and stratification of loose mana.** Loose mana is immersed
in ambient mana of weight `w_amb` (the biome's ambient weight). For any loose
quantity of effective weight `w_eff`, the net vertical acceleration from
gravity and buoyancy is

```
a_y = G * (1 - w_amb / w_eff)        (down positive; negative = rises)
```

with `w_eff` from §2 (thermal expansion makes hot mana lighter). Heavy mana
(`w_eff > w_amb`) sinks; light mana (`w_eff < w_amb`) rises: Earth-rich
magicules sink, Air-rich magicules rise, hot mana rises. In the grid, G-2 is
a **vertical drift flux** with terminal speed

```
v_y = clamp((G / looseDragPerSecond) * (1 - w_amb / w_eff), -maxSettleSpeed, +maxSettleSpeed)
```

- **Bound pool:** `v_y` is computed from the cell's bound composition and
  cell temperature; each tick the fraction `min(1, |v_y| * dt)` of the whole
  bound pool (`bound[e]` for every e) moves to the vertical neighbor in the
  direction of `v_y` (down if positive, up if negative). The bound pool moves
  as a unit, preserving its ratio.
- **Free particles:** each element `e` uses its own `weight[e]` and the cell
  temperature; fraction `min(1, |v_e| * dt)` of `free[e]` moves vertically in
  the direction of `v_e`.
- Grid edges clamp: mana at a boundary is not pushed out of the grid.
- The pass is simultaneous (outflows computed from the old state, written to
  a scratch buffer) and conservative.

**G-3 — Bodies obey full gravity; no buoyant lift.** Condensed bodies receive
the full gravitational acceleration G. Buoyancy never lifts a body in v1: an
Air body and an Earth body fall identically under physics. Only propulsion
(`PROPEL` initial velocity) and active domain control (D-2) can oppose
gravity. A body released with zero speed cannot hover or float, even inside
the domain.

**G-4 — Drag and integration.** Bodies experience linear drag
`a_drag = -bodyDragPerSecond * velocity`. Integration order per tick:
`velocity += a * dt`, then `position += velocity * dt` (semi-implicit Euler).

### 4.2 Mana pools, magicules, and the cycle

**M-1 — Binding.** In every cell of a non-chaotic biome, if `free[e] >= U`
for all four elements:

```
k = min(1, magiculeBindPerSecond * dt)
move_e = k * free[e]
free[e] -= move_e;  bound[e] += move_e        (for every e)
```

The batch preserves the local free ratio; the resulting bound composition
ratio is the cell's free ratio (any ratio is allowed). Binding stops when any
free pool falls below U. Binding conserves every element.

**M-2 — Stability and bond breaking.** Bound magicules are stable only while
every `bound[e] >= U`. Whenever a phase reduces the bound pool (ambient
removal, differential diffusion, future extraction) and any `bound[e] < U`,
the entire bound pool of that cell unbinds:

```
free[e] += bound[e];  bound[e] = 0    (for every e)
```

The stability check runs at the end of every phase that can lower `bound[e]`
(§6: ambient, diffusion, stratification, binding, deposits, and any future
extraction phase). Additions to the grid always go to `free[e]` (broken-bond
state); they re-bind in the next binding phase once all four are present.

Where a sink must remove mana of one element from a cell, it removes from the
**bound pool first, then the free pool** (the control-favored mana is spent
first); extraction from bound can trigger M-2. (In v1 the only grid removal is
ambient relaxation; physical channeling/`DRAW` depletion is deferred, §11.)

**M-3 — Attraction cycle and recombination pull.** Each element has data
field `attractedTo`:

| Attractor relation | `attractedTo[e]` |
|---|---|
| Fire attracts Air | `Air -> Fire` |
| Air attracts Water | `Water -> Air` |
| Water attracts Earth | `Earth -> Water` |
| Earth attracts Fire | `Fire -> Earth` |

In the attraction phase, each free particle element `e` drifts toward its
attractor: for cell `c`, let `A(n) = total[attractedTo[e]]` at each of the 4
neighbors `n` inside the grid, and `w_n = max(0, A(n) - A(c))`. If
`sum w_n > 0`, a fraction `m = min(1, attractionDriftPerSecond * dt)` of
`free[e][c]` is distributed to the neighbors in proportion to `w_n`
(conservative, simultaneous, boundaries clamp). Bound magicules are never
attraction-drifted. Binding (M-1) is the closure of the same cycle: a
magicule exists only when all four elements of the cycle are present; a
broken pool whose missing element drifts back in re-binds on the next binding
phase.

**M-4 — Chaotic mana and chaotic biomes.**

- **Chaotic mana** is any mana in free form only: cells where an element is
  below U cannot hold magicules (M-2); such cells hold free particles only.
- A biome may declare `chaotic: true`. In a chaotic biome the binding phase
  (M-1) does nothing: ambient mana exists as free particles only. Bound
  magicules carried in from elsewhere remain bound until M-2 breaks them, but
  no new binding occurs and ambient relaxation gains go to `free[e]`.
- **Content invariant:** every biome has `mix[e] > 0` for all four elements
  (no biome is empty of an element). Every non-chaotic biome additionally
  satisfies `density * mix[e] >= U` for all e (so its ambient magicules are
  bindable). Shipped biomes: Ice Fire = 0.2 unit/cell qualifies; all four
  shipped/chaotic biome mixes keep all four elements present.

**M-5 — Ambient relaxation into pools.** Per cell and element,
`delta = ambientTarget[e] - total[e]`, `r = min(1, ambientRelaxPerSecond * dt)`:

- If `delta > 0`: add `r * delta` to `free[e]` (binding later turns it into
  magicules).
- If `delta < 0`: remove `|r * delta|` from the cell — bound pool first (M-2
  stability check applies), then `free[e]`.

Temperature relaxes toward `ambientTemperatureK` at
`temperatureRelaxPerSecond` (existing v0 rule). Ambient relaxation is the
only non-conservative process.

**M-6 — Sampling and `DRAW` weighting.** `WorldPort.sampleAmbient(radius)`
keeps its signature and return shape (`AmbientSample { density, mix }`).
Sampling is a pure read. In the sample circle (`r = max(1, round(radius))`,
centered on the cast point, cells with `dx² + dy² <= r²`):

```
effective_e = bound[e] + freeDrawWeight * free[e]      (freeDrawWeight = 0.5)
density = sum over cells and elements of effective / cellCount
mix[e]  = sum over cells of effective_e / sum over cells and elements of effective
```

If there are no cells or the effective total `<= 1e-9`, fall back to the
biome's ambient density and normalized `mix`. Because free particles count
half, `DRAW` favors bound magicules and free (chaotic) mana is harder to
control.

### 4.3 Domain and active control

**D-1 — Domain radius.** `domainRadius = DOMAIN_CELLS_PER_MT * MT` cells
(`DOMAIN_CELLS_PER_MT = 2`, from `@arcane/schema`), centered on the caster
point; `MT = 0` gives no domain. The radius is derived live from the caster's
current MT input/pool, not from a spell's `castMtCost`.

**D-2 — Active control.** A released body is controlled by its caster while
its center lies inside the domain (`distance(position, caster) <=
domainRadius`), `domainRadius > 0`, and the body has propulsion
(`spawnSpeed > 0`). Inside that region the caster may apply an active
acceleration:

```
a_ctrl = clampVector( sustain + steer, controlAccelCellsPerS2 )
sustain = -(0, G) - a_drag                 (cancels gravity and body drag)
steer   = external steering acceleration   (zero in v1: default intent holds the release velocity)
```

While `a_ctrl` is not clamped, the default controlled body moves at constant
release velocity (straight line). With steering input it accelerates up to
`controlAccelCellsPerS2` (initial 12 cells/s²). Control is lost immediately
when the body center leaves the domain; it is re-acquired if the body center
re-enters while still alive. A body with `spawnSpeed == 0` gets `a_ctrl = 0`
(no hovering). Tail parcels and loose mana are never controlled.

**D-3 — Gravity is not removed by control.** D-2 adds a separate acceleration
on top of G-3/G-4; gravity always remains in `a`. Clamping the control
acceleration yields the natural controlled fall (no hidden gravity switch).

### 4.4 Bodies

**B-1 — Spawn and lifecycle.** `spawnEffect`/`emitEffect` is unchanged from
`simulation-v0.md` §4: `mass = sum composition`, position `caster + (origin.x,
-origin.y)`, velocity `(v.x, -v.y)` (runtime y-up → grid y-down), radius
`max(0.75, sqrt((mass / max(density, 0.01)) * pixelsPerMassUnit / pi))`,
`ageMs = 0`, `spawnSpeed = |velocity|`. Each tick (`bodyMotion`, §6):

1. `ageMs += dt * 1000`.
2. Compute `a = (0, G) + a_drag + a_ctrl` (G-3, G-4, D-2) and integrate
   velocity, then position (G-4).
3. Clamp position inside the grid with margin `min(radius, (dimension - 1) /
   2)` per axis; if clamped, the body **hits the boundary**.
4. If it hit the boundary or `ageMs >= lifetimeMs`: queue a terminal deposit
   (B-2) and remove the body (no shedding this tick).
5. Otherwise: apply heat contact to the body disk — each disk cell moves
   toward `body.temperatureK` by `1 - exp(-bodyHeatContactPerSecond * dt)` —
   then shed tail mass (T-1). If remaining mass `<= 1e-6`, remove the body.
6. Recompute `radius` from remaining mass (same formula as spawn).
7. Bodies never collide or merge with each other; `step()` processes them in
   list order (body-body interactions are an extension, §9).

**B-2 — Terminal deposit.** A body removed by boundary hit or lifetime
expiry deposits its remaining mass and heat in its disk (the cells within
`radius` of its clamped position; if none, the nearest clamped cell). Each
disk cell receives `(mass / cellCount) * (composition[e] / sum composition)`
of each element into `free[e]`, and its temperature moves toward
`body.temperatureK` by `1 - exp(-bodyHeatContactPerSecond * dt)`. Deposits
are applied in the `deposits` phase; M-2 stability then runs.

**B-3 — Mass accounting.** Body mass lives only on bodies; shed mass lives on
tail parcels; terminal deposits move mass to grid free pools. Total
per-element mass is conserved through the body lifecycle.

### 4.5 Tails

**T-1 — Shedding.** In `bodyMotion`, a surviving body sheds

```
shed = mass * min(1, trailShedPerSecond * dt)
```

(initial `trailShedPerSecond = 0.12 /s`). For each element `e` with
`composition[e] > 0`, emit a **pure-element tail parcel**: `mass = shed *
composition[e] / sum(composition)`, `element = e`, `temperatureK =
body.temperatureK`, `position = position - velocity/|velocity| * radius`
(trailing edge; at the body center when `|velocity| < 1e-9`), `ageMs = 0`,
`ttlMs = elements[e].tail.ttlMs`. Initial horizontal velocity is
`velocity * (followFactor_e - backFactor_e)`; initial vertical velocity is 0.
The body loses the same per-element amounts; conservation is exact.

**T-2 — Tail motion (element behavior).** In `tailMotion`, every parcel
(including those emitted this tick) integrates:

```
a = (0, G + tailVerticalAccel[e]) - tailDragPerSecond * velocity
velocity += a * dt
position += velocity * dt        (clamped inside the grid)
|velocity| <= tailMaxSpeedCellsPerS
```

Gravity `G` is always included; `tailVerticalAccel[e]` is the element's
data-driven plume buoyancy (positive = down, negative = up). Initial values:

| Element | `followFactor` | `backFactor` | `tailVerticalAccel` (cells/s²) | Net `G + tailVerticalAccel` | `ttlMs` |
|---|---|---|---|---|---|
| Air | 0 | 0.15 | −12 | −2.2 (rises) | 700 |
| Water | 0.30 | 0 | +3 | +12.8 (falls) | 1500 |
| Fire | 0 | 0.35 | −16 | −6.2 (rises, streams back) | 1000 |
| Earth | 0.10 | 0 | +4 | +13.8 (falls) | 800 |

So Fire trails rise against gravity and stream opposite the body's force,
Water trails fall and stream with the body's force, Air trails drift back
and rise, Earth trails drop.

**T-3 — Tail deposit, heat, expiry, and flicker.** Each tick after moving,
a parcel deposits the fraction `d = min(1, tailDepositPerSecond * dt)` of
its current mass into the cell containing its position:
`free[element] += d * mass` (free particles; re-binding happens via M-1), and
moves that cell's temperature toward the parcel's `temperatureK` by
`1 - exp(-bodyHeatContactPerSecond * dt)`. When `ageMs >= ttlMs` or the
remaining mass `<= 1e-6`, deposit all remaining mass and heat contact in the
current cell and remove the parcel. Tail paths are deterministic and
RNG-free. Visual flicker is renderer-only: a deterministic lateral offset
derived from `hash01(parcelId, tick)` within `±tailFlickerCells`, never
mutating simulation state.

### 4.6 Biome ambient and equilibrium

**E-1 — Ambient definition.** For normalized `mix` and biome `density`:
`ambientTarget[e] = density * mix[e]`;
`ambientTemperatureK = sum_e mix[e] * baseTemperatureK[e]`;
`ambientWeight = sum_e mix[e] * weight[e]`. Initial/reset state per §3.
Shipped derived values: Hell weight 0.8225 (temp 618.6 K), Temperate 0.975
(374.4 K), Ice 1.125 (301.14 K), Chaos 1.0 (394.75 K).

**E-2 — Emergent equilibrium.** Vertical stratification is emergent: gravity
+ buoyancy flux (G-2), relaxation toward the uniform biome target (M-5), and
diffusion settle into a vertical gradient (Earth-rich lower, Air-rich
upper). No hard-coded layers, bands, or biome-specific vertical profiles.
A chaotic biome keeps all four elements in its mix (M-4 invariant) while
binding stays suppressed.

**E-3 — Chaotic biome content.** Adding a chaotic biome is a content change:
`chaotic: true`, `density`, four-element `mix` with all shares `> 0`. The
first chaotic biome entry is added in Phase 3 slice 2.

### 4.7 Determinism, conservation, and extensions

**C-1 — Elemental conservation.** With ambient relaxation disabled, for every
element the sum `grid total + body mass + tail parcel mass` is invariant
across ticks, up to Float32 rounding. Binding, unbinding, attraction,
diffusion, stratification, control, shedding, tail deposit, and terminal
deposit are conservative.

**C-2 — Determinism.** No RNG, no wall clock in `@arcane/sim`. Identical
initial state + inputs produce identical outputs (array-exact tests).
Visual-only hashes (`hash01`) are deterministic and never mutate state.

**X-1 — Extension model.**

- **New element:** add a row to `content/elements.json` (`id`, `color`,
  `baseTemperatureK`, `description`, `weight`, `attractedTo`,
  `diffusionPerTick`, `tail`) and its rune metadata where applicable. Core
  laws read the tables; they do not hard-code element names.
- **New law:** add a new phase/system at a defined tick slot (§6) with a new
  rule ID in the ledger and invariant tests. Never patch an existing law's
  phase ad hoc. Reserved gaps exist for `reaction` (v1.1 chemistry) and
  `channel` (future physical channeling/extraction).
- **New biome:** add a `content/biomes.json` row satisfying the biome
  invariants (M-4 / E-1); optionally `chaotic: true`.
- **Constants:** only in `content/world.json`, `content/elements.json`,
  `content/biomes.json`, and `@arcane/schema` constants (`TICK_SECONDS`,
  `DOMAIN_CELLS_PER_MT`, runtime constants). Changing a calibrated constant
  updates its value in the table of §6 and the rule ledger; the law itself
  does not change.

------------------------------------------------------------------------

## 5. Constants

### 5.1 `content/world.json` (new; validated by `WorldSpecSchema`)

| Group / key | Initial v1 value | Unit |
|---|---|---|
| `gravityCellsPerS2` | 9.8 | cells/s² |
| `magicule.minUnitPerElement` (U) | 0.1 | mana units/cell |
| `magicule.bindRatePerSecond` | 0.5 | 1/s |
| `magicule.freeDrawWeight` | 0.5 | ratio |
| `magicule.attractionDriftPerSecond` | 0.35 | 1/s |
| `buoyancy.thermalExpansionPerK` | 0.0005 | 1/K |
| `buoyancy.minEffectiveWeight` | 0.05 | ratio |
| `buoyancy.looseDragPerSecond` | 2.0 | 1/s |
| `buoyancy.maxSettleSpeedCellsPerS` | 4.0 | cells/s |
| `body.dragPerSecond` | 0.05 | 1/s |
| `domain.controlAccelCellsPerS2` | 12.0 | cells/s² |
| `tail.dragPerSecond` | 2.0 | 1/s |
| `tail.depositPerSecond` | 0.8 | 1/s |
| `tail.maxSpeedCellsPerS` | 4.0 | cells/s |
| `tail.flickerCells` | 0.6 | cells (renderer) |
| `ambient.relaxPerSecond` (migrated) | 0.25 | 1/s |
| `ambient.temperatureRelaxPerSecond` (migrated) | 0.08 | 1/s |
| `thermal.diffusionPerTick` (migrated) | 0.12 | per tick |
| `body.shedPerSecond` (migrated `trailShedPerSecond`) | 0.12 | 1/s |
| `body.heatContactPerSecond` (migrated) | 2.0 | 1/s |
| `body.pixelsPerMassUnit` (migrated) | 12 | cells² per (mass/density) |

`TICK_SECONDS = 0.1` and `DOMAIN_CELLS_PER_MT = 2` remain in
`@arcane/schema` constants. Grid default 160×90 remains in `@arcane/sim`.
`DEFAULT_PHYSICS` in `@arcane/sim` is reduced to test/fallback defaults of
these same values.

### 5.2 `content/elements.json` additions (per element)

| Element | `weight` | `attractedTo` | `diffusionPerTick` | tail `follow` | tail `back` | `tailVerticalAccel` | `ttlMs` |
|---|---|---|---|---|---|---|---|
| Air | 0.25 | Fire | 0.06 | 0 | 0.15 | −12 | 700 |
| Water | 1.0 | Air | 0.03 | 0.30 | 0 | +3 | 1500 |
| Fire | 0.75 | Earth | 0.05 | 0 | 0.35 | −16 | 1000 |
| Earth | 2.0 | Water | 0.015 | 0.10 | 0 | +4 | 800 |

(`diffusionPerTick` migrates out of `DEFAULT_PHYSICS.elementDiffusionPerTick`.)
Existing fields (`id`, `color`, `baseTemperatureK`, `description`) stay.

### 5.3 `content/biomes.json` addition

- Optional `chaotic: boolean` (default `false`). All biome mixes must keep
  `mix[e] > 0` for every element; non-chaotic biomes must satisfy
  `density * mix[e] >= U` for every element. Existing shipped biomes already
  satisfy both (Ice Fire = 0.2). First shipped chaotic biome (E-3):
  `chaos` — name Chaos, `density: 10`, `chaotic: true`, mix
  `{ Air: 25, Water: 25, Fire: 25, Earth: 25 }` (weight 1.0, ambient
  temperature 394.75 K).

**Calibration rule:** the initial values above are the v1.0 starting point
for Phase 3 implementation. Tuning during Phase 3 is allowed, but each change
must update the table here and record the reason in §12; laws and rule IDs
never change during calibration.

------------------------------------------------------------------------

## 6. Canonical tick order

Every `step()` runs the phase pipeline in this exact order. Each phase reads
and writes the shared typed-array world state and has stable slot keys.
Future laws may only add a new phase at a slot or extend data tables.

| # | Slot key | System | Rules | Summary |
|---|---|---|---|---|
| 1 | `ambient` | Ambient relaxation | M-5, E-1 | Total per element → ambient target (add to free; remove bound then free); temperature relax |
| 2 | `diffusion` | Heat + element diffusion | (v0 §5.1) | 4-neighbor diffusion on temperature and on each `free[e]` and `bound[e]` with element `diffusionPerTick`; stability check |
| 3 | `attraction` | Attraction-cycle drift | M-3 | Free particles drift toward `attractedTo[e]` gradients (conservative) |
| 4 | `stratification` | Gravity/buoyancy vertical flux | G-2, M-2 | Bound pool drifts as a unit, free elements per element weight, thermally adjusted; stability check |
| 5 | `binding` | Magicule binding / recombination | M-1, M-2, M-4 | Cells with all `free[e] >= U` bind proportionally (skipped in chaotic biomes); stability check |
| 5.5 | `reaction` | **Reserved (v1.1)** | — | Fire/thermal chemistry: ignition, spread, Air oxidizer, ash, smoke, cooling |
| 5.6 | `channel` | **Reserved (future)** | — | Physical channeling / extraction draining pools (`DRAW` depletion) |
| 6 | `bodyMotion` | Bodies | G-1, G-3, G-4, D-2, B-1, T-1 | Control + gravity + drag; integrate; boundary/lifetime → pending terminal deposit; heat contact; shedding → tail parcels |
| 7 | `tailMotion` | Tail parcels | G-2, T-2, T-3 | Gravity + tail buoyancy + drag; integrate; deposit mass/heat; expire |
| 8 | `deposits` | Terminal body deposits | B-2, M-2 | Disk heat + remaining body mass into free pools; stability check |
| 9 | `commit` | Advance clock | — | `tick += 1`, `timeSeconds += dt` |

Phase notes:

- **Diffusion pools:** `free[e]` and `bound[e]` each diffuse with the
  element's `diffusionPerTick` (v0 formula, clamped boundary, scratch buffer).
  Because coefficients differ per element, differential diffusion can drop a
  bound pool below U; the stability check (M-2) then unbinds that cell.
- **Stability check:** run at the end of the phases marked above (any phase
  that can lower a bound pool), scanning cells in row-major order and
  unbinding violating cells deterministically.
- **Ordering of bodies and tails:** bodies integrate in `bodyMotion` first;
  parcels emitted there are integrated and deposited in the same tick's
  `tailMotion`. Terminal body deposits are applied in `deposits` after tails.
- **Events:** `spawnEffect`/`emitEffect` and reset happen between ticks (never
  inside a phase). `sampleAmbient` is a pure read usable at any time.

------------------------------------------------------------------------

## 7. Rule ledger

| Rule | Statement (short) | Constants | Phase | Invariant tests | Status |
|---|---|---|---|---|---|
| W-1 | Cell mana = `free[e] + bound[e]` + temperature; `amounts` exposes total | — | 2 | state shape, renderer compat | Locked; Phase 2 |
| W-2 | Bound pool invariant: all four `bound[e] >= U` while `B > 0` | `U` | 2, 3.2 | I5 | Locked; Phase 2–3.2 |
| W-3 | Units, grid 160×90, dt 0.1 s, y-down, constants from content | `TICK_SECONDS` | 2 | constants/data tests | Locked; Phase 2 |
| C-1 | Per-element conservation excluding ambient relaxation | — | 2 | I1 | Locked; Phase 2 |
| C-2 | Determinism: no RNG/clock, array-exact repeatability | — | 2 | I9 | Locked; Phase 2 |
| M-1 | Binding when all free ≥ U, proportional batch, ratio preserved, skipped in chaotic biomes | `bindRatePerSecond`, `U` | 3.2 | I5, I6 | Locked; Phase 3.2 |
| M-2 | Stability: any `bound[e] < U` unbinds whole cell to free; sinks drain bound first | `U` | 3.2 | I5 | Locked; Phase 3.2 |
| M-3 | Attraction cycle drift of free particles toward `attractedTo`; bound not drifted | `attractionDriftPerSecond`, `attractedTo` | 3.2 | I7 | Locked; Phase 3.2 |
| M-4 | Chaotic mana = free only; chaotic biome suppresses binding; no biome empty of an element | `chaotic`, biome mix invariant | 3.2 | I6 | Locked; Phase 3.2 |
| M-5 | Ambient relaxation adds to free, removes bound first then free; temp relax | `ambient.relaxPerSecond` | 2 | I1 (with relaxation off) | Locked; Phase 2 |
| M-6 | Sampling weights bound 1.0, free `freeDrawWeight`; pure read; fallback | `freeDrawWeight` | 3.2 | I8 | Locked; Phase 3.2 |
| G-1 | Gravity acceleration G on everything, always, everywhere | `gravityCellsPerS2` | 3.1 | I2 | Locked; Phase 3.1 |
| G-2 | Buoyancy/stratification of loose mana by weight + heat; vertical flux | `thermalExpansionPerK`, `minEffectiveWeight`, `looseDragPerSecond`, `maxSettleSpeed` | 3.3 | I3 | Locked; Phase 3.3 |
| G-3 | Bodies get full gravity, no buoyant lift, no hovering | `gravityCellsPerS2` | 3.1 | I2, I4 | Locked; Phase 3.1 |
| G-4 | Body drag + semi-implicit Euler integration | `body.dragPerSecond` | 3.1 | trajectory tests | Locked; Phase 3.1 |
| D-1 | Domain radius = 2 × MT cells around caster; MT 0 → none | `DOMAIN_CELLS_PER_MT` | 3.1 | I4 | Locked; Phase 3.1 |
| D-2 | Control inside domain with propulsion: sustain (+steer) clamped; immediate loss outside; zero-speed no lift | `controlAccelCellsPerS2` | 3.1 | I4 | Locked; Phase 3.1 |
| D-3 | Control is an added force; gravity remains in `a` | — | 3.1 | I4 | Locked; Phase 3.1 |
| B-1 | Body spawn/lifecycle: control+gravity+drag, boundary/lifetime, heat contact, shedding, removal | `shedPerSecond`, `heatContactPerSecond`, `pixelsPerMassUnit` | 3.1 | I1, I2 | Locked; Phase 3.1 |
| B-2 | Terminal disk deposit: mass → free pools, heat contact | `heatContactPerSecond` | 3.1 | I1 | Locked; Phase 3.1 |
| B-3 | Mass accounting across bodies/tails/grid | — | 3.1/3.4 | I1 | Locked; Phase 3 |
| T-1 | Shedding into pure-element tail parcels at trailing edge | `shedPerSecond` | 3.4 | I1, I10 | Locked; Phase 3.4 |
| T-2 | Tail motion: `G + tailVerticalAccel[e]`, drag, speed clamp, element profiles | `tailVerticalAccel`, `followFactor`, `backFactor`, `ttlMs`, `tail.dragPerSecond`, `tail.maxSpeed` | 3.4 | I3, I10 | Locked; Phase 3.4 |
| T-3 | Tail deposit to free pools + heat; expiry deposit; deterministic visual flicker | `tail.depositPerSecond`, `tail.flickerCells`, `hash01` | 3.4 | I1, I9, I10 | Locked; Phase 3.4 |
| E-1 | Ambient targets/weight/temperature; reset initializes pools (bound if bindable, else free) | biome data, element weights | 2 | I6 | Locked; Phase 2 |
| E-2 | Vertical equilibrium emergent from relaxation + diffusion + buoyancy | — | 3.3 | I3 | Locked; Phase 3.3 |
| E-3 | Chaotic biome is content (`chaotic: true`, all four mix shares > 0) | biome data | 3.2 | I6 | Locked; Phase 3.2 |
| X-1 | Extension model: data-driven elements/biomes; new laws as new phases | — | 2–4 | data validation tests | Locked; ongoing |

------------------------------------------------------------------------

## 8. Testable invariants

Every phase lands with tests for the invariants it affects (node Vitest, sim
and CLI scenario suites). Each invariant is asserted over many ticks at
multiple biomes, MT values, and spell compositions. The Phase 4 freeze
enforces I1–I12 in `packages/sim/tests/invariants.test.ts` and exercises the
end-to-end live simulation through the CLI `scenario` command in
`packages/cli/tests/cli.test.ts`.

- **I1 — Conservation.** With ambient relaxation disabled,
  `sum(grid total[e]) + sum(body mass_e) + sum(parcel mass_e)` is constant for
  every element across binding, attraction, diffusion, stratification,
  control, shedding, tail deposit, and terminal deposit (within Float32
  tolerance; exact when no transport runs).
- **I2 — Gravity on everything.** Uncontrolled bodies of every composition
  (including pure Air and pure Earth) accelerate downward by `G` (plus drag);
  none hover or rise; free Earth sinks and free Air rises under G-2.
- **I3 — Buoyancy direction.** In all shipped biomes: Earth-rich magicules
  settle downward, Air-rich magicules rise; hot mana rises relative to cold;
  Fire tail parcels end above their release height (net upward), Water tail
  parcels end below (net downward); stratification emerges without hard-coded
  layers.
- **I4 — Domain control.** A propelled body inside `2 * MT` keeps its release
  velocity (net `a ≈ 0`); the tick after its center crosses the boundary its
  net acceleration is `(0, G)` + drag; a body with `spawnSpeed = 0` falls even
  inside the domain; `MT = 0` never controls; tail parcels are never
  controlled.
- **I5 — Magicule stability and binding.** After every phase and tick, no cell
  has a bound pool with any `bound[e] < U` (or `B = 0`); binding preserves
  ratios and element totals; a cell missing an element never forms bound
  magicules.
- **I6 — Biome bindability and chaos.** In every shipped non-chaotic biome,
  reset produces an all-bound ambient state with every `bound[e] >= U`; in the
  chaotic biome reset produces free particles only and binding never creates
  bound mana; every biome mix has all four elements `> 0`.
- **I7 — Attraction cycle.** Free Air drifts toward a Fire gradient, Water
  toward Air, Earth toward Water, Fire toward Earth; bound magicules show no
  attraction drift; recombination occurs when the missing element arrives.
- **I8 — Sampling.** `sampleAmbient` returns bound-weighted density/mix
  (bound counts 2× free), is a pure read (state unchanged), and falls back to
  biome targets when the circle is empty.
- **I9 — Determinism.** Two runs from identical state + inputs match
  array-exactly; no `Math.random`, `Date`, or wall-clock access in
  `@arcane/sim`; visual flicker uses `hash01(parcelId, tick)` only.
- **I10 — Tail physics.** Shed mass equals parcel mass (conservation);
  Fire parcels move opposite body velocity and upward; Water parcels move
  with body velocity and downward; parcels deposit along their path and at
  expiry; TTL and speed clamps hold.
- **I11 — Tick order.** Phase pipeline order and slot keys match §6; each
  phase is testable in isolation; a stability check runs after every
  bound-lowering phase.
- **I12 — Compatibility.** `WorldPort` signature, `SimBody` shape,
  `RenderState` required fields, `compileSpell`/`runCast` results, and
  language/editor behavior are unchanged; `RenderState.amounts` equals
  `free + bound`; existing non-physics tests stay green.

------------------------------------------------------------------------

## 9. Extension model (detail)

- **Elements are rows, not code.** All laws read `content/elements.json`
  (`weight`, `attractedTo`, `diffusionPerTick`, `tail.followFactor`,
  `tail.backFactor`, `tailVerticalAccel`, `ttlMs`, `baseTemperatureK`).
  Adding an element is adding a row + rune metadata; tests iterate the
  content table rather than hard-coding four names where practical.
- **Laws are phases.** A new law becomes a new system with a new rule ID in
  the ledger and a fixed slot in §6. Reserved slots: `reaction` (v1.1 fire
  chemistry: ignition threshold, spread, Air as oxidizer, Earth ash, smoke/gas,
  cooling) and `channel` (physical channeling: cast ticks draining grid pools;
  extraction drains bound first and triggers M-2).
- **Biomes are rows.** New biomes honor the M-4/E-1 invariants. `chaotic`
  suppresses binding only.
- **Renderer/compat evolution:** `RenderState` can gain optional fields
  (e.g., `tails`, pool views) additively; required fields stay. Tail flicker
  and other visual-only effects remain in `@arcane/renderer` and never touch
  sim state.
- **Language/editor:** untouched in World Core v1. `DRAW` behavior changes
  only through M-6 inside `sampleAmbient`, not through the `WorldPort`
  contract or the rune surface.

------------------------------------------------------------------------

## 10. Compatibility and migration

- **Unchanged contracts:** `WorldPort.sampleAmbient(radius)` and
  `emitEffect(effect)`; `AmbientSample`; `ProjectileEffect`/`SpellEffect`;
  `SimBody` fields; `CastResult`/trace shape; language compiler/runtime and
  cost model; editor and spellbook.
- **`RenderState`:** required fields stay
  (`width`, `height`, `amounts`, `temperature`, `bodies`, `ambient`).
  `amounts[e]` = `total[e]` (free + bound). Optional additions land in Phase
  3.4 (`tails`) and are ignored by old renderer paths.
- **Phase 2 (backbone):** introduce pool state + phase pipeline + content
  tables (`world.json`, extended `elements.json`) while keeping v0-visible
  behavior and existing tests green (v0 systems mapped into the canon slots:
  ambient/diffusion as today; no attraction/stratification/binding/tails yet;
  bodies as today). `content/elements.json` gains required fields and
  `content/world.json` is added; `DEFAULT_PHYSICS` becomes fallback defaults.
- **Phase 3 (slices):**
  1. **Gravity, domain, body control** (G-1, G-3, G-4, D-1–D-3, B-1–B-3):
     bodies fall; control inside `2 * MT` sustains release velocity; Fireball
     trajectory and cast reference numbers are re-baselined and documented.
  2. **Pools + cycle** (W-2, M-1–M-4, M-6, E-1, E-3): free/bound split,
     binding/stability/attraction, bound-weighted sampling, chaotic biome
     content entry; re-baseline resonance numbers.
  3. **Stratification** (G-2, E-2): loose-mana buoyancy flux and emergent
     vertical gradient.
  4. **Tails** (T-1–T-3): physical tail parcels in sim + renderer drawing
     (deterministic flicker).
  5. **v1.1 (deferred):** fire/thermal chemistry in the reserved `reaction`
     slot.
- **Phase 4 (freeze & verify):** I1–I12 asserted in
  `packages/sim/tests/invariants.test.ts` across biomes, MT values, and
  compositions; CLI `scenario` runs a compiled spell through the live
  `@arcane/sim` world (100 MT cast budget; `--mt` is live domain MT,
  default 20, `--mt` 0 is ballistic; steps until bodies and tail parcels
  clear or `--max-ticks`, default 1200) and reports bodies, tail count,
  grid totals, and finiteness in JSON/human form. TestChamber HUD adds live
  `Tails` and `Ambient weight` rows. Reference scenario: Fireball in
  Temperate completes in 51 ticks (5.1 s: 13 cast + 30 body flight + tail
  cleanup), body removed at `(68, 45)` velocity `(12, 0)` with `--mt 20`
  and at `(65.3403, 85.9454)` velocity `(10.3246, 27.3647)` with
  `--mt 0`, leaving 0 bodies and 0 tails.
- **Reference numbers:** Fireball (Temperate) cast numbers remain 15.6 MP /
  13 MT, 13 ticks, 10.4-mass 900 K body at velocity (12, 0), radius ≈ 3.639
  cells: shipped non-chaotic biomes reset all-bound, so M-6 samples them at
  full density (slice 2 did not re-baseline Temperate/Hell/Ice; Hell stays
  0 MP). Chaotic-biome re-baseline (slice 2): `sampleAmbient(r=4)` in Chaos
  returns density 5 (10 × `freeDrawWeight` 0.5) and equal 0.25 mix; Fireball
  there draws 1.25 Fire/s, TOPUP needs 13.5 MP/s resonance (MP 0 fails
  `INSUFFICIENT_RESONANCE`), and MP 50 succeeds in 13 ticks spending
  17.55 MP / 13 MT for the same 10.4-mass body. Slice 1 re-baselined the
  Temperate trajectory on the 160×90 grid: with chamber-default `MT = 20`
  (domain radius 40) the body stays controlled for its full 3 s lifetime,
  expires on tick 30 at `(68, 45)` with velocity `(12, 0)`; with `MT = 0`
  it is ballistic and leaves via the bottom boundary on tick 30 at
  `(65.3403, 85.9454)` with velocity `(10.3246, 27.3647)`. Phase 3.3
  (stratification) leaves uniform equilibrium ambient pools stationary, so
  no cast or trajectory reference numbers changed (Temperate, Hell, Ice, and
  Chaos Fireball numbers stand). Phase 3.4 (tails) likewise leaves cast and
  trajectory reference numbers unchanged: bodies shed the same per-tick mass
  into physical tail parcels instead of disk deposits, so body motion and
  Fireball trajectories are unchanged. Recorded in §12 and
  `simulation-v0.md` §11.

------------------------------------------------------------------------

## 11. Deferred beyond v1.0

- **v1.1 — Fire/thermal chemistry** (`reaction` slot): ignition thresholds,
  fire spread, Air as oxidizer, Earth ash residue, smoke/gas products,
  radiative/evaporative cooling. v1 keeps the existing temperature diffusion,
  relaxation, heat contact, and thermal rendering.
- **Physical channeling** (`channel` slot): cast ticks draining grid pools
  while gathering; `DRAW` depletion, bound-first extraction, bond breaking
  from extraction.
- **Continuous control drain:** v1 control costs no extra MT/MP per second;
  a drain model is a future phase/extension.
- **Body-body interactions:** collisions, merging, and body-bound magicule
  exchange.
- **Microscopic detail:** sub-unit particle tracking, stochastic/fine-grained
  continuum beyond the 160×90 coarse model.
- **Created Magic styles (M5):** per-spell visual overrides layered on top of
  the thermal ramp and tail rendering.
- **New elements:** supported by X-1 but not added in v1.

------------------------------------------------------------------------

## 12. Change log

- **2027-01-02 — Phase 4 freeze & verify (`b2b1af8`):** World Core v1.0
  complete and tagged `world-core-v1.0`. New
  `packages/sim/tests/invariants.test.ts` asserts I1–I12 across biomes, MT
  values, and compositions: conservation through transport/shedding/tail/
  deposit cycles; gravity on every body plus free Earth sinking/free Air
  rising; bound/free stratification, thermal lift, and Fire/Water tail
  orientation; domain control inside/outside, zero-speed, MT 0, and tails;
  bound binding floor and missing-element suppression; biome resets
  (all-bound vs Chaos free-only, no binding); attraction-cycle drift, bound
  immobility, and recombination; bound-weighted pure sampling + fallback;
  array-exact repeatability plus no RNG/wall-clock source scan; tail mass
  accounting, stream signs, TTL/speed clamps; canonical phase slots; and
  compatibility contracts (`WorldPort`, `SimBody` keys, `amounts = free +
  bound`, reference Fireball cast). New CLI `scenario` command
  (`packages/cli/src/scenario.ts`, adding `@arcane/sim` to the CLI) casts
  with a 100 MT budget, defers effects to cast completion, steps until
  bodies and tails clear (`--max-ticks`, default 1200), and prints JSON or
  human summaries (body snapshots incl. removal, remaining counts, grid
  totals, finiteness, timeout). TestChamber HUD adds `Tails` and `Ambient
  weight` rows; `simulation-v0.md` §10/§11 and `language-v0.md` §10 updated.
  Tests: 17 files / 191 → 18 files / 210; typecheck/test/build green.
- **2027-01-01 — Phase 3.4 implementation (`909f3b6`):** physical tail
  parcels and renderer flicker active (T-1–T-3). `bodyMotion` no longer
  deposits shed mass into the body disk; a surviving body instead emits one
  pure-element `TailParcel` per composition share at the trailing edge
  (`position - velocity/|velocity| * radius`, center when speed `< 1e-9`)
  with `mass = shed * composition[e] / sum(composition)`, `ttlMs =
  elements[e].tail.ttlMs`, `temperatureK = body.temperatureK`, `ageMs = 0`,
  horizontal velocity `body.velocity.x * (followFactor - backFactor)` and
  zero vertical velocity; body composition loses the same per-element
  amounts exactly (remaining mass `<= 1e-6` removes the body; radius is
  recomputed after shedding). New `tailMotion` phase between `bodyMotion`
  and `deposits`: pipeline slots are `ambient` → `diffusion` → `attraction`
  → `stratification` → `binding` → `bodyMotion` → `tailMotion` → `deposits`
  → `commit`. Every parcel (including those emitted this tick) ages, then
  integrates `a = (0, G + tailVerticalAccel[e]) - tailDragPerSecond *
  velocity` with semi-implicit Euler, clamps position inside the grid, and
  clamps speed to `tailMaxSpeedCellsPerS`. After moving it deposits
  `min(1, tailDepositPerSecond * dt)` of its mass into `free[element]` at
  its cell and moves cell temperature toward `temperatureK` by
  `1 - exp(-bodyHeatContactPerSecond * dt)`; when `ageMs >= ttlMs` or mass
  `<= 1e-6` it deposits all remaining mass with heat contact and is
  removed. Tail deposits add only free pools; `deposits` runs M-2 stability
  afterward. `Simulation` exposes `tails` (alias of `tailParcels`) and
  `tailFlickerCells`. Renderer: `RenderState` gains optional `tails`,
  `tick`, `tailFlickerCells` (`RenderTail`: id/element/position/mass/
  temperatureK); exported `tailFlickerOffset(parcelId, tick, flickerCells)`
  uses `hash01` for a deterministic lateral offset within
  `±tailFlickerCells`; parcels draw as element-colored, temperature-tinted
  pixels before bodies, never mutating state; palette unchanged. Fire
  parcels rise and stream back, Water falls and follows, Air drifts back and
  rises, Earth drops; cast/trajectory reference numbers unchanged. Tests:
  17 files / 191 tests; new `tails.test.ts` (5 tests: mixed emission shares/
  ids/TTL/positions/velocities/deposit/conservation, Fire vs Water
  trajectories to element TTL expiry, drag + vertical acceleration + speed
  clamp, edge clamp without wrap, free-pool deposit + heat contact + expiry
  conservation); renderer tests cover flicker bounds/determinism, drawing/
  tint/purity, off-grid skip, and live-Simulation rendering purity; shedding
  tests updated for parcels.
- **2027-01-01 — Phase 3.3 implementation (`f8e5411`):** vertical
  stratification and buoyancy flux active (G-2, E-2) in a new
  `stratification` phase between attraction and binding; pipeline slots are
  `ambient` → `diffusion` → `attraction` → `stratification` → `binding` →
  `bodyMotion` → `deposits` → `commit`. `Simulation.ambientWeight` exposes
  `sum_e mix[e] * weight[e]` (E-1). For each cell, settling speed is
  `clamp((G / looseDragPerSecond) * (1 - w_amb / w_eff), ±maxSettleSpeed)`
  with `w_eff = max(minEffectiveWeight, w * (1 - thermalExpansionPerK *
  max(0, T - ambientT)))`. Bound pools use their composition weight and move
  as a unit (fraction `min(1, |v_y| * dt)` of every `bound[e]` moves to the
  vertical neighbor, ratios preserved; totals change, free unchanged). Free
  particles use their own element weight, each element moving independently
  by the same fraction (totals and free change together). Fluxes are
  simultaneous (old-state reads, scratch deltas), conservative,
  edge-clamped without wrapping, no-op when nothing moves, and followed by
  the M-2 stability scan (remainders pushed below U unbind to free).
  Equilibrium all-bound ambient has `w_bound = w_amb` and stays still;
  uniform chaos develops an emergent vertical gradient under relaxation +
  diffusion + buoyancy (Air/Fire up, Earth down, Water neutral in Chaos).
  No cast/trajectory reference numbers changed. Stabilization scan was
  unrolled for performance. Tests: 16 files / 182 tests; new
  `stratification.test.ts` (8 tests: equilibrium stillness, Earth-rich bound
  downward ratio, Air-rich bound upward at clamp, free per-element weights,
  hot vs cold free + heated bound pool, edge clamp, emergent gradient from
  uniform chaos, sub-floor remainder unbind). Pools/magicule unit tests
  freeze stratification via zero gravity where they isolate other laws.
- **2027-01-01 — Phase 3.2 implementation (`da0e817`):** magicule pools and
  attraction cycle active; pipeline slots are now `ambient` → `diffusion` →
  `attraction` → `binding` → `bodyMotion` → `deposits` → `commit`.
  `attraction` (M-3): free particles drift fraction
  `min(1, attractionDriftPerSecond * dt)` toward 4-neighbor gradients of
  their `attractedTo[e]` total, proportionally to positive gradients,
  simultaneous across elements, conservative, edge-clamped; bound magicules
  are never drifted. `binding` (M-1, M-2, M-4): in non-chaotic cells where
  every `free[e] >= U`, fraction `min(1, bindRatePerSecond * dt)` of each
  free pool moves to bound (free drops, total unchanged, bound ratio
  preserved); skipped entirely in chaotic biomes; followed by the M-2
  stability scan (a batch whose bound pool would sit below U unbinds back to
  free, so cells starting at the minimal floor remain a stable free
  fixed point). Shipped chaotic biome `chaos` (Chaos, density 10, equal
  25/25/25/25 mix, ambient weight 1.0, ambient temperature 394.75 K); reset
  there is free-only. `sampleAmbient` (M-6) now reads
  `bound + freeDrawWeight * free` (bound counts 2× free), stays a pure read,
  and falls back to biome targets when the circle has no effective mana.
  Fireball cast numbers in shipped non-chaotic biomes are unchanged
  (all-bound reset). Chaos re-baseline: sampled density 5, mix 0.25 each;
  `DRAW r=4` yields 1.25 Fire/s; `TOPUP(Fire, min=8)` resonance is
  13.5 MP/s, so MP 0 fails `INSUFFICIENT_RESONANCE` and MP 50 casts in 13
  ticks spending 17.55 MP / 13 MT. Tests: 15 files / 174 tests (new
  `magicule.test.ts` covers binding ratios/stop floor/threshold
  stabilization, chaotic binding suppression and free-only evolution,
  attraction cycle + edge clamp + bound-not-drifted + recombination,
  M-6 weighted sampling, pure-read, fallback, and Chaos sampling; M-2 pool
  tests isolated from attraction where needed; Fireball Chaos resonance
  integration).
- **2027-01-01 — Phase 3.1 implementation (`7f62f0f`):** gravity, body
  drag, semi-implicit Euler, and domain control landed in `bodyMotion`
  (G-1, G-3, G-4, D-1–D-3, B-1, B-2, B-3). `Simulation` takes `mt` and
  exposes live `mt`, `domainRadius`, and `setMt`; TestChamber passes its MT
  input through to the simulation. Propelled bodies inside the domain
  sustain their release velocity (cancelling gravity and drag), fast bodies
  are clamped to `controlAccelCellsPerS2`, zero-speed bodies fall even
  inside the domain, control is lost immediately on leaving and re-acquired
  on re-entry, and `MT = 0` never controls. Fireball cast numbers are
  unchanged; trajectory is re-baselined: MT 20 ⇒ straight line, expires
  tick 30 at `(68, 45)` velocity `(12, 0)`; MT 0 ⇒ ballistic bottom-boundary
  exit tick 30 at `(65.3403, 85.9454)` velocity `(10.3246, 27.3647)`
  (matching §10). Shedding still deposits directly into the body disk as a
  v0 stand-in until tail parcels land in slice 3.4. Tests: 14 files / 161
  tests.
- **2027-01-01 — Phase 2 implementation (`f8238c8`):** content tables
  landed (`content/world.json`; `elements.json` weight/`attractedTo`/
  `diffusionPerTick`/`tail`; biome `chaotic` flag and M-4/E-1 invariants in
  `parseContent`). `@arcane/sim` split into `SimCore` (typed-array pools),
  an ordered phase pipeline (`PHASE_SLOTS`; active slots `ambient`,
  `diffusion`, `bodyMotion`, `deposits`, `commit`; reserved slots declared),
  and a `Simulation` facade. `@arcane/sim` stores `total` + `free` and
  derives `bound` (storage note, §3). Active Phase 2 laws: W-1, W-2, W-3,
  C-1, C-2, M-5, E-1 — reset initializes all-bound in shipped biomes (free
  in chaotic/unbindable ambients), deposits go to free pools, ambient adds
  to free/removes bound-first, and M-2 stability unbinds cells after
  ambient/diffusion/deposits. No gravity, attraction, stratification,
  binding, or tail parcels yet, so v0-visible trajectories and reference
  numbers are unchanged. Tests: 13 files / 154 tests.
- **2027-01-01 — World Core v1 canon (Phase 1):** locked ontology (free
  particles, bound magicules, bodies, tail parcels), laws G-1–G-4, M-1–M-6,
  D-1–D-3, B-1–B-3, T-1–T-3, E-1–E-3, C-1–C-2, X-1; canonical tick order with
  reserved `reaction`/`channel` slots; `world.json` and extended
  `elements.json`/`biomes.json` tables; invariants I1–I12; extension and
  migration rules. Clarified decision 2: binding floor is
  `MAGICULE_MIN_UNIT = 0.1` unit per element per cell (not 1.0) so Ice's
  0.2 Fire/cell and Hell's 0.9 Air/Earth keep stable magicules; every biome
  mix keeps all four elements present. Implementation status: Phase 2–4
  pending.
