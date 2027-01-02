# Arcane World — Rune Language v0 Specification

- **Status:** Frozen for M1 (headless implementation)
- **Scope:** Text language (`.arcane`), compilation to `SpellIR`, MT/MP cost model, deterministic runtime, error taxonomy, content files, CLI.
- **Related:** [`Arcane_World_Concept_v1.md`](../../Arcane_World_Concept_v1.md) (design), [`TECH_STACK.md`](../../TECH_STACK.md) (stack)
- **Reference implementation:** `@arcane/schema`, `@arcane/core`, `@arcane/cli`
- **Reference content:** `content/elements.json`, `content/biomes.json`, `content/runes.json`, `content/spells/fireball.arcane`

All numbers in this document are the frozen v0 defaults. They live in
`content/*.json` and `@arcane/schema` constants, never in UI code.

------------------------------------------------------------------------

## 1. Overview

An `.arcane` file defines reusable **words** (pipelines with parameters) and
one or more **spells** (top-level pipelines). A pipeline is a linear chain
of **rune stages**:

```
DRAW(r=4) |> FILTER(Fire) |> TOPUP(Fire, min=8) |> CONDENSE(mass=10) |> HEAT(+200) |> PROPEL(AIM, speed=12) |> RELEASE(projectile, life=3s)
```

Compilation resolves macros and parameters, validates pipeline structure,
and computes the spell's **complexity** and **cast MT cost**. Execution is a
deterministic, tick-based simulation in the headless runtime against a
`WorldPort` (the M1 mock world, later the pixel simulation).

------------------------------------------------------------------------

## 2. Lexical rules

- **Identifiers:** `[A-Za-z_][A-Za-z0-9_]*`.
- **Numbers:** `[+-]?(\d+(\.\d*)?|\.\d+)` — signed decimal literals such as `4`, `-50`, `+200`, `1.5`, `.5`. No expressions or arithmetic.
- **Durations:** a number immediately followed by `ms` or `s` (lowercase): `500ms`, `3s`. Stored in milliseconds.
- **Punctuation:** `(`, `)`, `,`, `=`, `|>`.
- **Comments:** `//` to end of line.
- **Whitespace:** spaces, tabs, and newlines are not significant; a pipeline may span lines.
- **Keywords:** `word` and `spell` are lowercase keywords.
- **Case sensitivity:** keywords, units, and `ms`/`s` are lowercase. Rune names, word names, parameter names, and enum values (elements, directions, forms) are matched **case-insensitively** and normalized to their canonical spelling during compilation. Spell selection (`--spell`) is also case-insensitive. Spell and word names keep their original spelling for display.
- A number immediately followed by identifier letters other than a valid unit is a lex error (`12x`, `3sec`).

------------------------------------------------------------------------

## 3. Grammar

```
program   = { wordDef | spellDef } ;
wordDef   = "word" IDENT "(" [ IDENT { "," IDENT } ] ")" "=" pipeline ;
spellDef  = "spell" IDENT "=" pipeline ;
pipeline  = stage { "|>" stage } ;
stage     = IDENT "(" [ arg { "," arg } ] ")" ;
arg       = [ IDENT "=" ] value ;
value     = NUMBER | DURATION | IDENT ;
```

- A pipeline has at least one stage. Trailing commas are not allowed.
- **Positional arguments** must come before **named arguments**. A parameter may be given once, either positionally or by name.
- Omitted parameters use their defaults if optional; otherwise the compile fails with `MISSING_PARAM`.
- Type names and stage placement are checked at compile time: a stage name is first resolved as a built-in rune, then as a user-defined word.

### 3.1 Words (macros)

- `word NAME(p1, p2, ...) = pipeline` defines a reusable pipeline with parameters.
- Words are **expanded at compile time**. A stage argument that is an identifier matching a parameter of the enclosing word is replaced by the argument supplied at the call site.
- Word names must not collide with built-in rune names (`DUPLICATE_DEFINITION`).
- Words may call other words in any order (forward references are allowed). Recursive or mutually recursive expansion is rejected with `MACRO_CYCLE`. Expansion depth is capped at 64.
- Parameters of a word are all required when the word is called. Named and positional arguments follow the same rules as rune arguments.
- Example (`content/spells/fireball.arcane`):

```
word LAUNCH(mass, speed) =
  CONDENSE(density=3, mass=mass)
  |> HEAT(+200)
  |> PROPEL(AIM, speed=speed)
  |> RELEASE(projectile, life=3s)

spell Fireball =
  DRAW(r=4)
  |> FILTER(Fire)
  |> TOPUP(Fire, min=8)
  |> LAUNCH(mass=10, speed=12)
```

### 3.2 Spells

- `spell NAME = pipeline` defines a spell.
- A file may define multiple spells. When no spell is selected, the **first** spell defined in the file is compiled.
- Duplicate word or spell names (case-insensitive) are `DUPLICATE_DEFINITION`.
- Selecting a spell that does not exist is `UNKNOWN_SPELL`; a file with no spells is `NO_SPELL`.

------------------------------------------------------------------------

## 4. Pipeline structure

Every rune has a **kind**:

| Kind | Runes | Role |
|---|---|---|
| `source` | `DRAW`, `SELF` | Produce the initial mana flow |
| `flow` | `FILTER`, `ATTUNE`, `TOPUP` | Transform the flowing mana |
| `body` | `CONDENSE` | Accumulate flow into a body |
| `modifier` | `HEAT`, `PROPEL` | Change the formed body |
| `release` | `RELEASE` | Emit the body as an effect |

A valid v0 spell pipeline is exactly:

```
source ( flow* ) CONDENSE modifier* RELEASE
```

- The first stage must be a source (`MISSING_SOURCE` otherwise).
- Only one source and one `CONDENSE` are allowed.
- Flow stages must come before `CONDENSE`; modifiers must come after `CONDENSE` and before `RELEASE`.
- Exactly one `RELEASE` is required (`MISSING_RELEASE`) and it must be the last stage; any stage after it is `STAGE_AFTER_RELEASE`.
- Any stage in the wrong section is `TYPE_MISMATCH`.

Control-flow and multi-stream runes from the concept doc (`SPLIT`, `MERGE`,
`IF`, `REPEAT`, `DETECT`) are **not part of v0**; they are planned for a
later language version.

------------------------------------------------------------------------

## 5. Rune reference

Numbers come from `@arcane/schema` constants and `content/runes.json`.
Parameter names are listed in declaration order (positional order).

### DRAW — source

- **Parameters:** `r` number, optional, default `4`, range `1..8`.
- **Ambient draw:** `rate = ambientDensity * (r / 4)^2` total mana per second, distributed across elements by the biome's normalized mix fractions.
- **MP:** none.
- The world is asked for ambient mana via `WorldPort.sampleAmbient(r)` each tick.
- **Complexity weight:** `r: 0.5`. **`mtCost`: 2.**

### SELF — source

- **Parameters:** `element` element, required.
- **Flow:** replaces the stream with pure `element` at **`4` units/s**.
- **MP:** `1` MP per unit → **`4` MP/s**.
- Does not sample the world.
- **`mtCost`: 1.**

### FILTER — flow

- **Parameters:** `element` element, required.
- **Flow:** keeps only `element` from the incoming stream; all other elements are discarded.
- **MP:** none. **`mtCost`: 3.**

### ATTUNE — flow

- **Parameters:** `element` element, required.
- **Flow:** converts the entire incoming stream (all elements, total rate) into `element` at **50% efficiency**: `output = 0.5 * input.total`.
- **MP:** none. **`mtCost`: 2.**

### TOPUP — flow

- **Parameters:** `element` element, required; `min` number, required, range `0..1000`.
- **Flow:** preserves the incoming stream and raises `element`'s rate to `min` if it is lower:
  `deficit = max(0, min - currentRate)`, `output[element] = currentRate + deficit`.
- **MP:** `2` MP per unit of deficit → **`2 * deficit` MP/s** (`TOPUP_MP_PER_UNIT = 2`).
- **Resonance:** the top-up MP flow is subject to the cast-start resonance check (see §6.3).
- **`mtCost`: 4.**

### CONDENSE — body

- **Parameters:** `density` number, optional, default `3`, range `0.1..10`; `mass` number, optional, default `10`, range `0.1..1000`.
- **Body:** accumulates the incoming flow once per tick (`flow * dt`). When accumulated mass reaches or exceeds `mass`, the body forms with:
  - `mass` = accumulated mass at completion (may overshoot the target by less than one tick of flow),
  - `composition[e]` = accumulated mass of each element,
  - `density` = parameter value,
  - `temperatureK` = mass-weighted average of the elements' `baseTemperatureK` (content),
  - position at the cast origin, velocity `(0, 0)`.
- **Complexity weights:** `density: 0.5`, `mass: 0.25`. **`mtCost`: 4.**

### HEAT — modifier

- **Parameters:** `delta` number, required, range `-10000..10000` (kelvin, signed: `HEAT(+200)`, `HEAT(-50)`).
- **Body:** `temperatureK = max(0, temperatureK + delta)`.
- **`mtCost`: 2.**

### PROPEL — modifier

- **Parameters:** `direction` direction, required (`AIM`, `UP`, `DOWN`, `LEFT`, `RIGHT`); `speed` number, required, range `0.1..100`.
- **Body:** sets velocity = unit vector of `direction` × `speed`, replacing any previous velocity. Direction vectors: `RIGHT`/`AIM` = `(1, 0)`, `LEFT` = `(-1, 0)`, `UP` = `(0, 1)`, `DOWN` = `(0, -1)` (+x right, +y up). In the headless v0 world, `AIM` is `(1, 0)` (no targets yet).
- **`mtCost`: 2.**

### RELEASE — release

- **Parameters:** `form` form, required (`projectile` — the only form in v0); `life` duration, optional, default `3000ms` (`3s`), range `1..60000 ms`.
- **Effect:** emits the completed body through `WorldPort.emitEffect` as a `projectile` effect carrying origin, velocity, speed, direction (only if `PROPEL` was applied), lifetime, mass, density, temperature, and composition.
- **`mtCost`: 3.**

### Rune cost and weight summary (content/runes.json)

| Rune | Kind | mtCost | Weighted params |
|---|---|---|---|
| DRAW | source | 2 | `r` × 0.5 |
| SELF | source | 1 | — |
| FILTER | flow | 3 | — |
| ATTUNE | flow | 2 | — |
| TOPUP | flow | 4 | — |
| CONDENSE | body | 4 | `density` × 0.5, `mass` × 0.25 |
| HEAT | modifier | 2 | — |
| PROPEL | modifier | 2 | — |
| RELEASE | release | 3 | — |

Placeholder glyphs and display metadata for each rune are also stored in
`content/runes.json`; final glyphs are a later design task.

------------------------------------------------------------------------

## 6. Execution model

### 6.1 Time

- Fixed logical tick: `dt = 0.1 s` (`TICK_SECONDS`).
- Maximum cast length: `maxTicks = 600` (60 s) (`MAX_TICKS`).
- No wall-clock time and no randomness. Identical inputs produce identical `CastResult`s (including traces).

### 6.2 Flow evaluation

Flow is evaluated from the source through the pre-`CONDENSE` stages every
tick. Intermediate state is a rate per element (units/s) and total rate.
Each stage's MP flow (`mpPerSecond`) is summed across the source and flow
stages. Before the tick loop, flow is evaluated once with the current
ambient sample for the resonance check.

### 6.3 Cast start

In order:

1. Look up the biome (`UNKNOWN_BIOME` if missing).
2. **MT check:** if available MT `< castMtCost`, fail with `MT_EXHAUSTED`. Nothing is spent.
3. **Resonance check:** evaluate tick-0 flow. If starting MP `<` the sum of the top-up MP flows (`resonanceMpPerSecond`), fail with `INSUFFICIENT_RESONANCE`. Nothing is spent.
   - Rationale: the caster's MP pool must be at least as large as the MP-per-second flow a `TOPUP` needs to bridge the ambient deficit on its own.
   - `SELF` MP flow is not part of the resonance check; running out of MP for `SELF` is a runtime `MP_EXHAUSTED`.
4. Commit MT: `mtSpent = castMtCost`. MT is not refunded if the cast later fails at runtime.

### 6.4 Tick loop

For `tick = 1 .. maxTicks`, with `time = tick * dt`:

1. Evaluate flow for this tick (source `DRAW` samples ambient through `WorldPort`).
2. `tickMpCost = totalMpPerSecond * dt`. If remaining MP `< tickMpCost`, fail with `MP_EXHAUSTED`. The tick is not executed and MP is not charged; completed `ticks` remain the previous count, while the error records the attempted tick and time.
3. Charge MP: `mpSpent += tickMpCost`.
4. Accumulate flow into the pending body: `pendingMass += totalRate * dt`, `pendingComposition[e] += rate[e] * dt`.
5. If `pendingMass >= targetMass`:
   - Form the body (§5 CONDENSE).
   - Apply `modifier` stages in pipeline order (`HEAT`, `PROPEL`, …).
   - Apply `RELEASE`: build the effect, call `WorldPort.emitEffect`, add it to `effects`. The cast completes successfully on this tick.
6. If the loop ends without a body forming (and without another error), fail with `CAST_TIMEOUT` at `tick = maxTicks`, `time = maxTicks * dt`.

A cast with zero flow simply times out.

### 6.5 Result and trace

`CastResult` reports: `ok`, `spell`, `biome`, `complexity`, `castMtCost`,
`ticks` (completed ticks), `durationSeconds`, `mpStart`, `mpSpent`,
`mpRemaining`, `mtStart`, `mtSpent`, `mtRemaining`, `effects`, optional
`body` snapshot, optional `error`, and `trace`.

Trace event kinds: `cast-start`, `resonance`, `tick`, `body-formed`,
`modifier`, `release`, `error`, `cast-end`. Numeric output values are
rounded to 6 decimal places for stable JSON.

------------------------------------------------------------------------

## 7. Cost model (MT and MP)

### 7.1 Complexity

For each stage in the expanded pipeline:

```
stageCost = mtCost(rune) + Σ over params p of (weight(rune, p) * numericValue(p))
```

Weights default to `0` and only apply to numeric parameters. `complexity` is
the sum over all stages, rounded to 6 decimals.

### 7.2 Cast MT cost

```
castMtCost = ceil(complexity * 0.5)
```

(`MT_CAST_COST_FACTOR = 0.5`.)

- **Research capacity gate (compile time):** if `--mt-capacity` (default `100` in the CLI; none for library callers unless passed) is set and `complexity > mtCapacity`, compilation fails with `MT_EXCEEDED`.
- **Casting gate (runtime):** available `mt` must be at least `castMtCost`, otherwise `MT_EXHAUSTED`.
- MT recovery over time is an arena (M6) mechanic; a single v0 cast does not recover MT.
- **Domain range (simulation, M2.1):** the caster's available MT also sets the radius of the caster's control zone (domain) in the simulation: `2` grid cells per MT (`DOMAIN_CELLS_PER_MT` in `@arcane/schema`). See [`simulation-v0.md`](./simulation-v0.md) §2.2. This does not change complexity or cast MT cost.

**Fireball:** `DRAW` 4.0 (`2 + 0.5×4`) + `FILTER` 3 + `TOPUP` 4 + `CONDENSE` 8.0 (`4 + 0.5×3 + 0.25×10`) + `HEAT` 2 + `PROPEL` 2 + `RELEASE` 3 = **complexity 26.0** → **cast MT cost 13**.

### 7.3 MP

MP is charged per tick from the summed MP flows of the pipeline
(`SELF` 4 MP/s; `TOPUP` 2 MP/s per unit of deficit). `mpSpent` accumulates
charged ticks. There is no partial-tick charge: a tick that cannot be paid
fails immediately with `MP_EXHAUSTED`.

------------------------------------------------------------------------

## 8. Error taxonomy

Diagnostics carry `code`, `message`, `severity`, and when available `line`,
`column`, `param`, `spell`, `stageIndex`.

### Compile-time diagnostics

| Code | Meaning |
|---|---|
| `PARSE_ERROR` | Lexical or grammatical error |
| `UNKNOWN_RUNE` | Stage name is neither a built-in rune nor a defined word |
| `MACRO_CYCLE` | Word expansion cycle (or depth > 64) |
| `DUPLICATE_DEFINITION` | Duplicate word/spell name, or word named like a built-in rune |
| `MISSING_PARAM` | Required parameter or word argument missing |
| `TOO_MANY_ARGS` | More positional arguments than parameters |
| `UNKNOWN_PARAM` | Named argument does not match any parameter |
| `DUPLICATE_PARAM` | Parameter given more than once |
| `POSITIONAL_AFTER_NAMED` | Positional argument after a named argument |
| `INVALID_PARAM_VALUE` | Wrong value kind, unknown enum value, or out of range |
| `TYPE_MISMATCH` | Stage in the wrong pipeline section; multiple sources/condensers |
| `MISSING_SOURCE` | Pipeline does not begin with `DRAW` or `SELF` |
| `MISSING_CONDENSE` | No `CONDENSE` stage |
| `MISSING_RELEASE` | No `RELEASE` stage |
| `STAGE_AFTER_RELEASE` | Stage appears after `RELEASE` |
| `UNKNOWN_SPELL` | Requested `--spell` not found in source |
| `NO_SPELL` | Source defines no spells |
| `MT_EXCEEDED` | Spell complexity exceeds MT capacity |

### Runtime error codes

| Code | Meaning |
|---|---|
| `INSUFFICIENT_RESONANCE` | Starting MP is below the top-up MP flow required at cast start |
| `MP_EXHAUSTED` | MP could not pay for the next tick's flow |
| `MT_EXHAUSTED` | Available MT is below the spell's cast MT cost |
| `CAST_TIMEOUT` | Body did not form within `maxTicks` |
| `UNKNOWN_BIOME` | Biome id not present in content |

Content loading failures (bad JSON, schema violations, duplicate or missing
definitions) are reported by `parseContent` as `ContentError` and surfaced
by the CLI as `CONTENT_ERROR` in JSON mode.

------------------------------------------------------------------------

## 9. Content files

All content is data validated by Zod schemas in `@arcane/schema`
(`parseContent`). `version` is `1` for each file.

- **`content/elements.json`** — `elements[]`: `id` (`Air`, `Water`, `Fire`, `Earth`), `color`, `baseTemperatureK`, `description`. All four elements must be defined exactly once. `baseTemperatureK`: Air/Water/Earth `293`, Fire `700`.
- **`content/biomes.json`** — `biomes[]`: `id`, `name`, `density`, `mix` (relative amounts for all four elements; normalized to fractions at runtime). v0 biomes: `hell` 9/2/80/9, `temperate` 30/25/20/25, `ice` 20/50/2/28; all have `density: 10`.
- **`content/runes.json`** — `runes[]`: `id`, `glyph` (placeholder), `displayName`, `description`, `mtCost`, `paramWeights`. All nine v0 runes must be present exactly once.
- **`content/spells/*.arcane`** — spell sources.

Adding a rune requires a module in `packages/core/src/runes/` (parameter
spec + evaluator hooks) registered in `RUNE_REGISTRY`, and a metadata entry
in `content/runes.json`. Adding an element or biome is data-only.

------------------------------------------------------------------------

## 10. CLI reference

```
npm run arcane -- run <spell.arcane> [options]
npm run arcane -- compile <spell.arcane> [options]
npm run arcane -- scenario <spell.arcane> [options]
npm run arcane -- help
```

| Option | Applies to | Default | Description |
|---|---|---|---|
| `--spell <name>` | run, compile, scenario | first spell | Spell to compile |
| `--biome <id>` | run, scenario | `temperate` | Biome for the mock world (run) or live simulation (scenario) |
| `--mp <n>` | run, scenario | `50` | Starting MP (≥ 0) |
| `--mt <n>` | run, scenario | `100` for run, `20` for scenario | Available MT for casting (run) or live domain MT for the simulation (scenario; `0` = ballistic; ≥ 0) |
| `--max-ticks <n>` | scenario | `1200` | Tick limit before stopping a scenario (non-negative integer) |
| `--mt-capacity <n>` | run, compile, scenario | `100` for run/scenario; none for compile | Compile-time MT capacity gate |
| `--content <dir>` | run, compile, scenario | `content` (relative to cwd) | Content directory |
| `--json` | run, compile, scenario | off | Print machine-readable JSON |
| `--verbose` | run, scenario | off | Print the execution trace (ignored with `--json`; the JSON result already includes `trace`) |

Exit codes: `0` success, `1` any failure (usage, content, compile, or
runtime).

- `run --json` prints the `CastResult` as JSON.
- Compile failure with `--json` prints `{ "ok": false, "phase": "compile", "diagnostics": [...] }`.
- `compile --json` prints `{ "ok": true, "spell": <SpellIR>, "diagnostics": [] }`.
- `scenario --json` casts against the live `@arcane/sim` world with a
  fixed 100 MT cast budget, defers effects to `result.durationSeconds`, and
  prints `{ "ok", "spell", "biome", "cast": <CastResult>, "scenario": <ScenarioReport | null> }`.
  `ScenarioReport` includes grid size/dt, live `domainMt`/`domainRadius`,
  simulation ticks/time, `timedOut`, remaining body/tail counts, body
  snapshots (id, form, final position/velocity, mass, age, removal flag),
  per-element grid totals, and a `finite` check. Cast failure yields
  `scenario: null` and exit 1; reaching `--max-ticks` with live bodies or
  tails yields `timedOut: true`, `ok: false`, and exit 1.
- Human output prints compile summary, optional trace, and a cast summary
  with remaining/spent MP and MT and each emitted effect; `scenario` also
  prints the live domain, simulation ticks, body outcomes, remaining
  bodies/tails, and grid totals.

------------------------------------------------------------------------

## 11. Reference behavior: Fireball

Source: `content/spells/fireball.arcane` (complexity `26.0`, cast MT cost
`13`). `DRAW(r=4)` draws `10` mixed mana/s in all three biomes.

| Biome | Fire after `FILTER(Fire)` | `TOPUP` deficit | Top-up MP flow | Outcome |
|---|---|---|---|---|
| `hell` (Fire 80%) | 8.0 /s | 0 | 0 MP/s | Succeeds even with `--mp 0`; 13 ticks (1.3 s); 0 MP spent; 10.4 pure Fire at 900 K, velocity (12, 0) |
| `temperate` (Fire 20%) | 2.0 /s | 6.0 /s | 12 MP/s | Resonance requires ≥ 12 MP; 13 ticks; **15.6 MP** spent |
| `ice` (Fire 2%) | 0.2 /s | 7.8 /s | 15.6 MP/s | `--mp 15` fails `INSUFFICIENT_RESONANCE`; `--mp 25` succeeds with **20.28 MP** spent; `--mp 15.6` passes resonance but runs out at tick 11 (`MP_EXHAUSTED` after 10 ticks) |

Other checks: `--mt-capacity 20` fails compilation with `MT_EXCEEDED`;
`--mt 10` fails at runtime with `MT_EXHAUSTED`; `--mp 0` in `temperate` or
`ice` fails with `INSUFFICIENT_RESONANCE`.

Additional verified example — `ATTUNE` instead of `FILTER` in `ice`:
`DRAW(r=4) |> ATTUNE(Fire) |> TOPUP(Fire, min=8) |> CONDENSE(...) |> HEAT(+200) |> PROPEL(AIM, speed=12) |> RELEASE(projectile, life=3s)`
produces 5 Fire/s at 50% efficiency of the full 10/s draw, so `TOPUP`
only supplies 3/s (6 MP/s; 7.8 MP over 13 ticks; complexity 25.0).

------------------------------------------------------------------------

## 12. Versioning and deferred items

- `SpellIR.version` is `1`; content files use `version: 1`.
- Deferred to later language versions: `SPLIT`, `MERGE`, `IF`, `REPEAT`, `DETECT`; non-linear shape/topology pipelines; spell parameters at cast time; arena positions/targets in `AIM`; multiple targets; talisman casting; final rune glyphs; pixel-level simulation semantics (M2).
