# Arcane World — Concept v1

**Game Concept & Magic-Language Design**

- **Document version:** 1.0 — Concept draft
- **Supersedes:** `Arcane_World_Concept_Design.md` (v0.2)
- **Project type:** 2D side-view pixel simulation / programmable magic language / arena sandbox
- **Tech stack:** Browser-first TypeScript monorepo (decided; see [`TECH_STACK.md`](./TECH_STACK.md) and §11)
- **License:** GPL-3.0-only (see [`LICENSE`](./LICENSE))

------------------------------------------------------------------------

## 1. High Concept

**Arcane World** is a 2D side-view pixel game built around a programmable magic system. Every pixel in the world is mana. Players do not choose spells from a fixed list — they write them.

A spell is software. Its behavior is described by a typed language of **runes**, its structure and routing are defined by **shapes and lines**, and its appearance is defined by **Created Magic** style rules. The three layers are deliberately analogous to the web stack: shapes are HTML (structure), runes are JavaScript (logic), and Created Magic is CSS (presentation).

Players construct and test spells in **Research Mode**, save them to a spellbook, and cast them in **Gameplay Mode**. The long-term vision is an ecosystem where spells are shared, forked, and improved like software on GitHub.

> Magic is not a list of abilities. It is a language, and every spell is a program.

### Design pillars

1. **Magic as a language** — typed operators, control flow, reusable runewords, composition, and shareable source.
2. **Geometry is topology** — shapes are conduits; how mana travels determines behavior. No arbitrary shape-to-effect tables.
3. **Every pixel is mana** — one unified substrate for ambient energy and physical matter; biomes shape the ambient elemental mixture.
4. **Three-layer authoring** — structure (shapes/lines), logic (runes), presentation (Created Magic), analogous to HTML, JavaScript, and CSS.
5. **Compile, resonate, observe, refine** — spells must compile statically and resonate with the environment at runtime; failures are diagnostic, not random.
6. **Spells are software** — every spell is a unique, saveable, shareable artifact.

------------------------------------------------------------------------

## 2. World and Mana Substrate

### 2.1 Side-view pixel world

- 2D side-view pixel grid. Gravity and flow make elemental mana tangible: earth falls and settles, water flows, fire and air rise.
- **Every pixel is mana.** Empty space is space containing ambient mana. Physical terrain is condensed elemental mana.
- Enemies, creatures, and the player are **entities**, not pixel bodies. Pixel effects interact with entities through statuses.
- Gameplay currently targets **arena maps first**; open-world exploration is deferred.

### 2.2 Elements

Initial elements:

- **Air** — wind and motion; gas-like movement.
- **Water** — liquid; extinguishes fire, can be vaporized.
- **Fire** — heat and plasma; ignites flammable matter.
- **Earth** — solid; falls and forms terrain.

Ambient mana is a mixture of all elements in a biome-defined ratio. **Neutral (raw) mana** is what MP consists of; `ATTUNE` converts it into a chosen element.

Later elements: Light, Dark, Life, and materialized/mutated elements such as Metal and Wood.

### 2.3 Biome ambient ratios

Ambient composition varies by biome. Examples (illustrative, to be tuned):

| Biome | Air | Water | Fire | Earth |
|---|---|---|---|---|
| Hell | 9% | 2% | 80% | 9% |
| Temperate | 30% | 25% | 20% | 25% |
| Ice | 20% | 50% | 2% | 28% |

A fire spell in a hell biome resonates easily. The same spell in an ice biome is slow, expensive, or fails unless it falls back to MP attunement. Biomes therefore change spell economics without special-casing spells.

Terrain composition can be customized per biome later (for example, an ice biome's ambient mana and terrain contain less fire).

### 2.4 Elemental reactions

The simulation defines how elements interact (fire ignites flammable matter, water extinguishes fire, and so on). These are physical rules of the substrate, not rune-specific code. The exact reaction table is open (§12).

### 2.5 Energy and matter

Mana is energy and substance in one field. Free ambient mana can be gathered and condensed into dense bodies and effects. MP is neutral personal mana that can be attuned to any element. Conservation bookkeeping (intake, MP conversion, losses, effects) is tracked and shown in diagnostics. Exact units and equations are open (§12).

------------------------------------------------------------------------

## 3. Player Resources

| Resource | Meaning | Behavior |
|---|---|---|
| **HP** | Health | Reduced by damage and backlash; later by enemy attacks |
| **MP** | Personal mana | Fuel. Neutral; converted to any element via `ATTUNE` at equal cost for now |
| **MT** | Mental / spiritual power | Conduit capacity and casting cost; recovers over time |

### 3.1 MT model

MT has two roles:

1. **Construction complexity (Research Mode).** Every spell has an intrinsic complexity derived from its runes and geometry. A player cannot create, compile, or test a spell whose complexity exceeds their MT capacity. Drawing and placing runes allocate MT; erasing or releasing frees it.
2. **Deployment cost (Gameplay Mode).** Casting a prepared spell wraps it in MT. The cast reserves MT for the casting (and, for sustained spells, for the duration); MT then recovers over time. Even with unlimited MP, spells cannot be spammed indefinitely.

Talismans (prepared rune-only spells) may pay MT at inscription and MP at activation; details are open.

### 3.2 MP attunement

MP is neutral. `ATTUNE(element)` converts MP into a chosen element. For v0 every element has the same conversion cost. Later, classes and affinities (for example, a fire mage) and talents can change costs or options.

### 3.3 Biome interaction

A spell prefers ambient elemental mana. When ambient supply is insufficient, `TOPUP` converts MP to cover the deficit. Running out of both MP and ambient supply produces a runtime failure. Over-gathering can temporarily deplete local ambient mana; the exact depletion and regeneration model is open.

------------------------------------------------------------------------

## 4. The Magic Language: Three Layers

| Layer | Role | Web analogue |
|---|---|---|
| **Shapes and Lines** | Structure and topology: the conduit network | HTML |
| **Runes** | Behavior: typed operations, flow, control, runewords | JavaScript |
| **Created Magic** | Presentation: style rules applied to simulated pixels | CSS |

All three compile to the same Intermediate Representation (IR) and are executed by the same runtime.

### 4.1 Shapes and Lines (HTML — Structure)

Shapes are **only conduits**. They have no inherent magical meaning such as "circle = fire" or "triangle = attack." Their effect comes entirely from how mana travels through them.

- The player draws a spell as a sequence of strokes and lines forming a planar graph.
- **Nodes:** endpoints, junctions, rune slots, outlets.
- **Edges:** conduit segments.
- **Faces:** enclosed regions.
- **Crossings:** either insulated crossings (no interaction) or junctions (mixing); exact rule is open.

Proposed flow semantics (to test):

| Topology | Effect |
|---|---|
| Closed loop | Feedback: mana circulates; runes on the loop re-evaluate each lap; may accumulate charge or delay |
| Enclosed face | Containment: mana is held; density, heat, or pressure can build |
| Gap or outlet | Emission: releases contained mana outward |
| Junction | Merge flows (sum) |
| Branch | Split flow into parallel channels |
| Chord (e.g. star) | Shortcut between loop points; changes path lengths and routing |
| Stroke direction | Flow direction and circulation orientation |
| Length | Transit time and resistance |

A ring with `FILTER(Fire)` on the loop extracts fire every lap — the circle is doing repeated work. A gap facing the target turns the same circle into an emitter. Removing the gap leaves a contained orb (a light source or barrier) instead of a projectile. Geometry changes behavior; it is not decoration.

Shapes compile into an IR graph. Runes are bound to nodes or regions, and the runtime executes the result.

### 4.2 Runes (JavaScript — Logic)

Runes are typed operators over mana streams. The text form below is the source syntax; in the editor each rune is represented by a unique glyph. Each glyph is drawn from Chinese, Sanskrit, Egyptian, or Russian symbol traditions, giving every operation a memorable sigil, while its meaning is defined by the typed language.

**v0 rune set** (typed pipeline; proposed):

| Rune | Meaning | In to Out |
|---|---|---|
| `DRAW(r)` | Pull mixed ambient mana from pixels within radius r | — to Mixed |
| `SELF(rate)` | Pull neutral mana from MP | — to Raw |
| `FILTER(element)` | Extract one element; yield proportional to local ambient ratio | Mixed to Element |
| `ATTUNE(element)` | Convert Raw MP into an element (with loss) | Raw to Element |
| `CONDENSE(density, mass)` | Pack a flow into a dense body | Stream to Body |
| `HEAT(+dT)` | Add thermal energy | Body to Body |
| `PROPEL(dir, speed)` | Set velocity; dir = AIM, angle, or OUTLET | Body to Body |
| `RELEASE(form, life)` | Emit into the world: projectile, field, construct | Body to Effect |
| `SPLIT` / `MERGE` | Branch or join flows | Stream(s) to Stream(s) |
| `IF(condition)` | Route flow by ambient ratio, target status, or amount | Stream to Stream |
| `REPEAT(n)` | Repeat a sub-chain (limited; shapes provide true loops) | Stream to Stream |
| `DETECT(what, r)` | Find a target, entity, or material | — to Target |

Parameters and literals: numbers, durations, elements, directions and angles, targets, conditions.

#### Runewords (macros / functions)

Players can name and reuse a rune chain as a new "word." This is the main abstraction mechanism and the path toward a JavaScript-like language.

Example:

```
word TOPUP(elem, min):
  IF FILTER(elem).rate >= min: FILTER(elem)
  ELSE MERGE(FILTER(elem), ATTUNE(SELF(min - rate), elem))
```

`TOPUP` uses ambient `elem` first and fills any deficit by attuning MP.

#### Rune-only spells (talismans)

A linear rune pipeline is a valid spell. It is compact and portable, but has no geometric topology: no true loops, parallel loops, containment, or resonance geometry. `REPEAT` gives only limited repetition. Drawn shapes unlock those behaviors, keeping geometry meaningful.

#### Future language features (not v0)

Variables and bindings, user functions with multiple outputs, event handlers (for example, `on_impact`), richer conditions, and libraries of shared runewords. The surface syntax may remain a typed pipeline or evolve toward a fuller dataflow or script language.

#### Glyphs

Each rune gets a unique glyph. Source traditions: Chinese characters and seal script, Sanskrit forms, Egyptian hieroglyphic shapes, Russian/Cyrillic or Old Slavic letterforms. The glyph is the visual identity; typed semantics and tooltips keep it learnable. Final glyph assignment is an open design task.

#### Compile versus runtime

- **Compile (static):** unknown rune; type mismatch (for example, `FILTER` on a Raw stream); missing required input; unknown element; malformed geometry (dangling fragment, ambiguous crossing); MT construction complexity above capacity.
- **Runtime (resonance):** insufficient ambient element; MP empty; target lost; spell interrupted; MT broke mid-cast (backlash).
- **Unexpected outcomes:** a valid spell executes by the rules but surprises the player — the intended source of discovery.

### 4.3 Created Magic (CSS — Presentation)

Created Magic is the look of a spell. The simulation decides the state of every pixel (element, temperature, phase, density, age). Created Magic rules translate that state into visuals. Nothing is pre-drawn or hand-animated; every effect is rendered live from pixel state, so every construction looks different.

Built-in defaults provide physical color mapping. For fire, a temperature ramp might run from dark red at low temperature, through orange and yellow, to near-white at high temperature and blue-white at extreme temperature. The center of a dense fireball is hotter and therefore brighter and whiter, while the cooling perimeter stays red. Blue flame emerges from heat, composition, or spell design — not from a separate "blue fire" asset.

Per-spell style rules can override defaults in a declarative, CSS-like form with selectors (element, phase, condition) and properties (color ramp, glow, trail, spark rate). Illustrative example:

```
style Fireball {
  fire { color: ramp(200K:#3a0500, 600K:#ff5a00, 1000K:#ffd24a,
                     1500K:#fffbe0, 2400K:#b9e2ff); }
  fire[heat > 1600K] { glow: 5; }   /* blue flame emerges from heat */
  .trail { life: 0.3s; sparkRate: 8/s; }
}
```

Created Magic is presentational. It does not change spell physics; it describes how the spell's pixels manifest visually. The exact selector language and how much players can customize it are open.

### 4.4 The Compilation Pipeline

1. **Authoring** — draw shapes and lines and place runes, or write a rune-only pipeline.
2. **Parser** — strokes become a planar conduit graph; rune chains become IR nodes; runes are bound to graph positions.
3. **IR** — a unified graph of operations, flows, parameters, resources, and constraints, shared by runes, shapes, and talismans.
4. **Validator / Compiler** — type checks, connectivity, geometry validity, MT complexity check, parameter checks.
5. **Runtime** — resonance with ambient mana, flow execution, pixel effects, entity statuses, diagnostics, and execution trace.
6. **Feedback** — compile errors, runtime failures, resource accounting, flow visualization.

### 4.5 Worked Example: Fireball

Narrative: gather Fire mana from the air, convert MP to make up any deficit, compress it into a dense hot body, give it velocity, and release. In flight it is simply fire-typed mana pixels with heat and momentum; contact physics takes over (igniting, burning, extinguishing in water).

**Rune form (talisman):**

```
fireball = DRAW(r=4)
  |> FILTER(Fire)
  |> TOPUP(Fire, min=8)
  |> CONDENSE(density=3, mass=10)
  |> HEAT(+200)
  |> PROPEL(AIM, speed=12)
  |> RELEASE(projectile, life=3s)
```

In a hell biome (80% fire), filtering is fast and `TOPUP` barely touches MP. In an ice biome (2% fire), MP is spent heavily; with MP exhausted the cast fails at runtime with `Insufficient Fire resonance`.

**Shape form (circle magic):**

- Outer ring (radius 4) = intake and loop: `DRAW` intakes on the ring; `FILTER(Fire)` on the loop extracts fire every lap (feedback).
- Triangle or star chords = convergence channels; junction nodes merge flows; number of points = parallel channels.
- Center face = containment: `CONDENSE` and `HEAT`; density and heat build up inside.
- Gap at the aim direction = outlet: `PROPEL(OUTLET, speed=12)` and `RELEASE(projectile)`; direction comes from the gap's orientation.
- Variants: remove the gap and the spell becomes a contained orb (light or barrier) rather than a projectile; add star points for faster fill and more MT; nest a second ring for two-stage condensation. The same rune set with different topology produces a different spell.

**Created Magic:** the `Fireball` style from §4.3. The hot dense core appears white-yellow, cooling edges red, and high heat shifts toward blue-white; trail and sparks are specified by style rules.

------------------------------------------------------------------------

## 5. Two Modes

### 5.1 Research Mode

The "IDE." A separate, paused workspace containing:

- A face-on abstract canvas for drawing shapes and placing rune glyphs (not tied to world perspective).
- A side-view test chamber with dummies, adjustable biome and ambient ratios, material samples, and obstacles.
- Mana-flow visualization, resource meters (HP, MP, MT), execution trace, and compile diagnostics.
- MT construction complexity allocated and gated: drawings and runes consume MT capacity, and players below a spell's complexity cannot compile it. Erasing or releasing frees MT.
- Save, load, duplicate, and (later) export and share spells; manage the spellbook.

### 5.2 Gameplay Mode (Arena first)

- Simple arena map first; open-world exploration is deferred.
- The player is a side-view entity with movement and aiming; spells are cast from the spellbook. **No drawing in combat.**
- Casting wraps the spell in MT: MT is reserved during the cast (and during sustained spells) and recovers over time. MP is consumed as fuel. This prevents infinite fireball spam even with unlimited MP.
- Ambient pixel mana is simulated locally around the action, with biome ratios affecting spell costs and success.
- Enemies are entities with HP and statuses (for example, burning, wet, shocked, slowed). Pixel effects apply statuses on overlap; there are no per-pixel enemy bodies.
- Terrain pixels are mana: spells can ignite, freeze, melt, move, or reshape them according to simulation rules.

### 5.3 Relationship between modes

Research and Gameplay share the same IR, runtime, and pixel simulation. A compiled spell behaves identically in the test chamber and the arena; only MT economics and the presence of live enemies and targets differ.

------------------------------------------------------------------------

## 6. Gameplay Loop, Progression, and the Spell Ecosystem

Core loop:

1. **Learn** a new rune, element, or principle through tutorials, discovery, or scenarios.
2. **Research** a spell in the lab using runes and/or shapes.
3. **Compile** and inspect diagnostics; fix structural and type errors.
4. **Test** against dummies and biomes; refine parameters and topology.
5. **Save** the spell to the spellbook and cast it in the arena with MT and MP costs.
6. **Observe** outcomes and failures, then return to research.
7. **Share** (long-term): publish, copy, fork, and remix spells like software.

Progression dimensions:

- **Knowledge:** new runes, elements, shape operations, runewords.
- **Capacity:** MT (complexity and casting), MP (fuel), HP.
- **Later:** affinities, classes, and talents (for example, a fire specialist), plus new elements (Light, Dark, Life, Metal, Wood).

**Spell ecosystem vision (long-term):** spells are software — unique, versioned, forkable artifacts. A GitHub-like repository of player-created spells (with descriptions, dependency information for runes and elements, ratings) is a long-term goal. The exact sharing and safety model is to be determined.

------------------------------------------------------------------------

## 7. Simulation Model (Proposed)

- Deterministic tick-based simulation. The language core and runtime remain independent of rendering.
- **Pixel state (proposal):** element, phase, density, temperature, age, and motion where needed. The exact field list is open.
- **Ambient field:** biome-based elemental mixture; diffusion and flow; local depletion and regeneration (to be defined).
- **Conduits:** abstract graph streams. Each edge carries a typed stream at some rate; nodes transform; loops iterate; faces accumulate bodies and energy.
- **Effects:** `RELEASE` spawns pixel effects in the world grid: projectile bodies (moving clusters of condensed pixels), fields (sustained region effects), and constructs (static structures).
- **Entities:** separate from the pixel grid, with simple overlap queries for status application.
- **Performance:** local and active-region simulation with chunking. Grid size and architecture are technical-design decisions (§11).

Units are abstract for now. Costs and rates in examples are illustrative.

------------------------------------------------------------------------

## 8. Prototype Plan (Vertical Slice)

**Goal:** prove the language and the pixel-geometry link before building content.

Build order:

1. **Freeze rune spec v0** — types, rune set, cost model, error taxonomy.
2. **Headless interpreter** — text rune DSL plus mock environment (biomes, MP, MT) and tests; no graphics.
3. **Side-view pixel sandbox** — grid, four elements plus neutral, basic flow and heat; hook `RELEASE` into pixels; first live fireball.
4. **Research editor (runes)** — glyph UI, compile diagnostics, test chamber, save/load; same IR as the interpreter.
5. **Shapes layer** — strokes become a planar graph and then IR; geometry experiments (circle versus circle plus star versus gap).
6. **Created Magic layer** — style rules plus emergent heat ramp.
7. **Arena gameplay** — player entity, enemy entities with statuses, spellbook, MT cast and recovery.

**Vertical slice success criteria:**

- Build a fireball from runes only, compile it, and cast it in the test chamber.
- Reproduce a similar fireball with shapes and runes; changing topology changes behavior (for example, a closed loop becomes a contained orb).
- Ambient biome ratios change cost and success as predicted; a low-fire biome requires MP top-up or fails with a clear runtime diagnostic.
- Structural mistakes produce clear compile errors; runtime failures are explained.
- Different constructions for similar effects differ in MP and MT cost and environment dependence.
- Cast in a simple arena against entity enemies, with MT preventing unlimited spam.

------------------------------------------------------------------------

## 9. Development Milestones (Preliminary)

- **M0 — Spec freeze:** rune v0, IR, cost model, error taxonomy, glyph assignment list.
- **M1 — Headless language:** interpreter, tests, mock environment.
- **M2 — Pixel prototype:** side-view simulation plus fireball; performance sanity checks.
- **M3 — Research editor:** rune pipeline UI with diagnostics and test chamber.
- **M4 — Shapes:** planar graph compiler and rune placement; geometry tests.
- **M5 — Created Magic:** style system and default physical palette.
- **M6 — Arena:** player, enemies, spellbook, MT casting.
- **M7 — Content and sharing:** scenarios, progression, export/import, repository prototype.

Effort estimates depend on the tech stack, which is now decided in [`TECH_STACK.md`](./TECH_STACK.md) (see §11).

------------------------------------------------------------------------

## 10. Removed or Deferred from v0.2

- Voxel world, Terasology engine, and the Java/Gradle stack (replaced; 3D deferred).
- Chants and spoken language (replaced by runes; may return as an alternative surface layer).
- Mage Domain as a separate mechanic (MT now carries control and capacity; may be revisited).
- 3D physical spell construction, open-world biomes and ruins, survival, multiplayer, and automation (deferred).
- Talismans are retained as rune-only prepared spells.
- The v0.2 concepts of ambient and personal mana, geometry, visual editor, compile and runtime feedback, sandbox, and progression carry forward in updated form.

------------------------------------------------------------------------

## 11. Technical Direction (Decided)

The full stack, rationale, rejected alternatives, repository layout, dependency rules, hosting, and milestone mapping are documented in [`TECH_STACK.md`](./TECH_STACK.md). Summary:

- **Language and tooling:** TypeScript (strict, ESM), Node.js 24, npm 11 workspaces, Vitest.
- **Monorepo:** `@arcane/schema` (Zod schemas, shared types, `WorldPort`), `@arcane/core` (parser, macros, IR, validator, runtime, costs, traces), `@arcane/sim` (pixel mana simulation, M2), `@arcane/renderer` (Canvas 2D, M2), `@arcane/cli` (headless runner), `apps/web` (Vite + React + `@xyflow/react` + Zustand + SVG spell board).
- **Dependency rules:** `schema` depends on nothing; `core` and `sim` depend only on `schema` and never import DOM, React, or each other; only `apps/web` uses React and DOM; the runtime reaches the world only through `WorldPort`.
- **No engine runtime:** Godot is deferred and not a runtime dependency (Godot 4 C# cannot export to web; a Godot runtime would duplicate the language core and simulation). LDtk is the planned arena-map editor at M6; JSON arenas for v0.
- **Rendering:** Canvas 2D `ImageData` behind a renderer interface first; WebGL/PixiJS can replace it later.
- **Content:** JSON in `content/` validated by Zod (elements, biomes, runes, styles, arenas); spells as readable `.arcane` sources compiled to JSON IR.
- **Build order:** headless text interpreter and tests (M0–M1) before any visual editor or simulation.
- **Hosting:** GitHub Actions CI + GitHub Pages at https://darkstrike03.github.io/ArcaneW/ (Vite `base: '/ArcaneW/'`).
- **Backend:** local-first in v0 (browser storage, import/export); GitHub as backend is staged later (Device Flow OAuth + gists/repos, central spell index repo). No server, database, or auth service in v0.
- **Standalone (later):** PWA first, then WebView2 (C#) or Tauri wrapper around the same static build.
- **License:** GPL-3.0-only for now; relicensing requires all copyright holders once outside contributions exist.

------------------------------------------------------------------------

## 12. Open Questions

### Language

- Final glyphs and names for runes; glyph sources and appropriateness.
- Text syntax versus visual-first; how far to push JavaScript-like features (variables, events, user functions) in the first version.
- Rune set completeness for barriers and fields, chain lightning, healing, and mining (for example, `DETECT`, propagation, events).
- Exact type system and stream/body semantics; compile rules for shape graphs.
- Rune placement rules on conduits and faces; crossing versus junction rules; stroke parsing tolerance.

### Simulation

- Exact pixel state fields, units, equations, conservation, and reaction table.
- Diffusion, gravity, and flow model for each element in side view.
- Ambient depletion and regeneration, and biome transitions.
- MT and MP cost curves; cast MT formula; sustain costs; backlash rules.
- Pixel grid size, active-region simulation, and performance limits.

### Gameplay

- Arena goals and progression loop; how players learn runes (tutorials, discovery, rewards).
- Talisman rules (inscription, activation, powering, portable versus lab spells).
- Enemy and status definitions; combat balance.
- Later: affinities, classes, talents, new elements (Light, Dark, Life, Metal, Wood).

### Ecosystem

- Sharing format, repository features, moderation and safety, versioning; tick-budget and anti-grief limits.

------------------------------------------------------------------------

## 13. Design Philosophy

Arcane World rewards curiosity, understanding, and construction. Magic is a language with consistent rules; geometry is meaningful because of how mana flows; the world is made of mana at the pixel level, so environments and spells share one physics.

Players should be able to form a theory, build it, compile it, test it, watch it fail for understandable reasons, revise it, and achieve something they did not anticipate. The game does not pretend every imaginable effect is possible; freedom comes from a coherent, extensible substrate and a language with a low floor and a high ceiling.

**Arcane World is a game where players do not merely learn magic. They write it.**

------------------------------------------------------------------------

## Appendix A — Current Design Status

### Established decisions

- Working name: Arcane World (Concept v1).
- 2D side-view pixel world; arena first, open world deferred.
- Every pixel is mana; empty space is space containing ambient mana; biomes define ambient elemental ratios.
- Initial elements: Air, Water, Fire, Earth. Ambient mana is an elemental mixture; MP is neutral personal mana.
- Player resources: HP, MP, MT.
- MT is allocated capacity (research construction gate) and gameplay casting cost with recovery over time; no drawing in combat.
- Two modes: Research (create and test) and Gameplay (cast prepared spells); enemies are entities.
- Three layers: Shapes and Lines (structure / HTML), Runes (logic / JavaScript), Created Magic (presentation / CSS).
- Rune language is a typed pipeline for v0; runewords are reusable macros; each rune gets a unique glyph from Chinese, Sanskrit, Egyptian, or Russian symbol traditions.
- Shapes are conduits only; behavior emerges from topology and flow rules.
- Created Magic is a CSS-like presentation layer over simulated pixel state.
- Compile versus runtime error distinction; resonance with ambient mana; biome ratios affect spell execution.
- Spells are software: saveable and shareable artifacts; a GitHub-like ecosystem is a long-term vision.
- Tech stack: browser-first TypeScript monorepo (see [`TECH_STACK.md`](./TECH_STACK.md)); Canvas 2D renderer, Vite + React + `@xyflow/react` editor, GitHub Actions/Pages hosting, local-first with GitHub as a staged backend, GPL-3.0-only license.

### Proposed but not finalized

- Full v0 rune list, parameters, and cost model; `TOPUP` semantics; exact MT and MP numbers.
- Flow semantics for loops, faces, junctions, crossings, and gaps; shape-to-graph parsing rules.
- Pixel state fields, reaction table, diffusion and gravity model, depletion and regeneration.
- Created Magic selector and property language and the default palette.
- Talisman rules; arena structure and progression; sharing and repository implementation.

### Guiding rule

Do not hardcode finished spells or arbitrary shape meanings when behavior can emerge from general, well-defined rules. Derive behavior from flow, resources, and environment, and make it testable.
