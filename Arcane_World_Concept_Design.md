# Arcane World

## Game Concept & Magic-System Design

**Document version:** 0.2 --- Concept draft\
**Project type:** Voxel sandbox / magical engineering / exploration\
**Working engine:** Terasology\
**Primary development language:** Java (subject to the selected
Terasology revision's requirements)

------------------------------------------------------------------------

## 1. High Concept

**Arcane World** is a voxel-based fantasy sandbox built around a
programmable magic system.

Rather than selecting spells from a fixed ability list, players study
the world's magical principles and construct their own spells from
mathematical operations, geometric structures, conceptual symbols, and
chants. They test those constructions, observe their behaviour, refine
them, and use them in the world.

The central design idea is:

> Magic is not a list of abilities to unlock. It is a system of rules
> that players learn to understand and combine.

A player might create a projectile, a barrier, a chain of electrical
discharges, a light source, a mining tool, or a magical machine. The
game should not need a bespoke spell definition for every possible
result. Instead, it should simulate a library of underlying magical and
physical behaviours that players can combine.

The voxel world provides a tangible place to explore, gather resources,
build laboratories, test constructions, and see the consequences of
magic.

### Design pillars

1.  **Player-created magic:** Players construct spells instead of merely
    choosing predefined abilities.
2.  **Consistent rules:** Magic follows mathematical, resource, and
    environmental constraints.
3.  **Experimentation:** Testing, failure, observation, and refinement
    are core gameplay.
4.  **World interaction:** The environment influences spells, and spells
    can affect the environment.
5.  **Emergent outcomes:** New combinations of known principles can
    produce effects that were not authored as individual spells.

------------------------------------------------------------------------

## 2. The World and Its Role

The world is a procedurally generated voxel environment. It is not just
scenery: it supplies materials, ambient mana, environmental conditions,
hazards, and opportunities for experimentation.

Potential regions include:

-   Forests and wetlands, where water-bearing materials and organic
    resources may be abundant.
-   Deserts, where accessible moisture may be scarce.
-   Mountains, where unusual minerals and difficult terrain create
    exploration challenges.
-   Caves, where mineral deposits and concentrated mana may be found.
-   Ancient ruins, which may contain damaged or unfamiliar magical
    constructions.
-   Anomalous regions, where environmental conditions differ from
    ordinary regions.

These are initial design possibilities, not a finalized biome list.

### Environmental properties

The magic engine may sample environmental properties such as:

-   Ambient mana concentration.
-   Temperature.
-   Humidity and available water-bearing matter.
-   Material composition.
-   Conductivity or resistance.
-   Pressure, density, and other properties when relevant.

The environment should influence whether a spell can execute, how much
it costs, and what happens during execution.

### Energy and matter are different

Mana is energy. It is not automatically a source of physical matter.

For example, a spell that forms a ball of water needs access to
water-bearing matter. It might gather moisture from the surroundings or
use a stored water source. A dry environment may make the spell
difficult or impossible, depending on its construction and collection
range.

The world should enforce a consistent relationship between energy,
matter, and transformations. The exact conservation model remains to be
specified.

------------------------------------------------------------------------

## 3. The Magic System: Core Principles

The magic system is the defining feature of Arcane World. It should be
treated as a computational simulation system rather than a collection of
scripted spell effects.

### 3.1 Mana

Mana is a universal energy that exists in nature. Living beings can
absorb, refine, store, and manipulate it.

Potential properties to define mathematically include:

-   Quantity or energy.
-   Concentration or density.
-   Flow rate.
-   Direction and distribution.
-   Stability.
-   Compatibility with particular operations or concepts.
-   Loss, dissipation, or conversion.

These properties are proposed design dimensions. Their exact units,
equations, and interactions must be established during the technical
design stage.

The game should distinguish at least:

-   **Personal mana:** Mana stored or controlled by the mage.
-   **Ambient mana:** Mana available in the environment.
-   **Material resources:** Physical matter needed for material effects.
-   **Constructed or transformed states:** The result of applying
    operations to resources.

A spell may consume personal mana to establish a structure, gather
ambient mana, or manipulate matter. These are different resource flows
and should be represented separately.

### 3.2 Spell representation

A spell should not be stored as a fixed recipe such as:

`Circle + Triangle + Fire = Fireball`

That would make the system restrictive and would force every outcome to
be manually predefined.

Instead, a spell should be represented as a structured network of
connected operations, parameters, resources, and constraints.

A proposed abstract representation is:

`Spell = (Graph, Parameters, Resources, Constraints)`

Where:

-   **Graph:** The connected operations and their relationships.
-   **Parameters:** Values such as quantities, thresholds, directions,
    and limits.
-   **Resources:** Personal mana, ambient mana, and required physical
    matter.
-   **Constraints:** Conditions that must be satisfied for execution.

The spell's behaviour depends on its construction and the current
environment.

Conceptually:

`NextState = SpellBehaviour(CurrentState, EnvironmentState)`

This is an architectural sketch, not a finalized equation or
implementation.

### 3.3 Different constructions can produce similar effects

Two players may create something that looks like a mana sphere using
different constructions.

One might gather ambient mana and compress it inside a controlled
boundary. Another might condense personal mana directly. Their outputs
may look similar while differing in cost, stability, control, and
environmental dependence.

The game should distinguish between:

-   **Internal construction:** How the spell is built.
-   **Observable behaviour:** What the spell does in the world.
-   **Output properties:** Measurable results such as size, duration,
    speed, density, stability, and energy.

This allows the game to classify similar outcomes without requiring
identical spell implementations.

------------------------------------------------------------------------

## 4. The Components of Spell Construction

The proposed spell system has four major components:

1.  Shapes and geometry.
2.  Symbols and concepts.
3.  Chants and instructions.
4.  Resources, parameters, and constraints.

These components are not interchangeable. Each expresses a different
part of the construction.

### 4.1 Shapes and Geometry

Shapes provide structural relationships for magical constructions. Their
effects should be derived from consistent mathematical or geometric
properties, not assigned arbitrarily.

Potential roles to investigate include:

-   Boundaries and enclosed working regions.
-   Connections and channels.
-   Direction and orientation.
-   Convergence or distribution.
-   Stabilization and separation.
-   Spatial relationships between operations.

Possible geometric primitives include:

  -----------------------------------------------------------------------
  Structure                           Potential mathematical property to
                                      investigate
  ----------------------------------- -----------------------------------
  Circle                              Closed boundary, enclosure, radial
                                      symmetry

  Triangle                            Three-point relationships,
                                      directional orientation,
                                      convergence or distribution

  Square                              Four-sided boundary, orthogonal
                                      organization, compartmentalization

  Line                                Directional connection or
                                      transmission

  Spiral                              Progressive radial or angular
                                      progression

  Branching structure                 Splitting or distributing
                                      connections
  -----------------------------------------------------------------------

These are hypotheses for investigation, not fixed magical definitions. A
triangle should not automatically mean "converge," for example. Its
actual role must emerge from the rules we establish.

#### The circle question

One proposed construction uses a circle drawn with the mage's own mana
as a framework or catalyst. The circle may establish a working region in
which later structures can operate and ambient mana can be gathered or
controlled.

An illustrative experiment:

1.  The mage spends some personal mana to establish a circular
    structure.
2.  The structure creates a defined working region.
3.  A gathering operation draws ambient mana into that region.
4.  Other structures or operations manipulate the gathered mana.
5.  A concept and suitable operations determine the resulting state.

The circle's exact function is unresolved. It may act as a boundary, a
catalyst, a control framework, a gathering aid, or a combination. The
system must explain why it is useful and when it is unnecessary.

#### Shapes are not mandatory ingredients

Not every spell needs a circle or triangle. Different constructions may
use different combinations of geometry, symbols, chants, or other
interfaces. A talisman might encode a construction primarily through
symbols; another spell may use a spatial 3D structure.

The design should allow multiple valid ways to express a magical
construction.

### 4.2 Symbols and Concepts

Symbols represent concepts or fundamental aspects of the world. They do
not directly represent finished abilities.

Possible concepts include:

-   Elemental or material concepts: Fire, Water, Earth, Wind, Lightning,
    Ice.
-   Existential concepts: Life, Death, Creation, Destruction, Decay,
    Restoration.
-   Fundamental concepts: Space, Time, Gravity, Light, Darkness.

This is an initial candidate list, not a final catalogue.

A symbol's meaning should not be reduced to a single hardcoded action:

-   Fire does not automatically mean "ignite."
-   Earth does not automatically mean "create a wall."
-   Life does not automatically mean "heal."
-   Lightning does not automatically mean "attack."

Instead, a concept contributes properties or constraints to the
construction. The operations, geometry, parameters, resources, and
environment determine what happens.

For example, a Fire concept might participate in a thermal
transformation in one spell and alter the properties of an already
formed projectile in another. The concept's precise semantics must be
defined by the underlying rules.

The game should support combinations of concepts, but their
compatibility and interactions must be validated by the magic engine.

### 4.3 Chants and Instruction Language

Chants are a way to express instructions and relationships in a spell.
They should have actual semantics rather than functioning as decorative
incantations.

Potential instruction meanings include:

-   Gather.
-   Move.
-   Divide.
-   Converge.
-   Condense.
-   Bind.
-   Release.
-   Maintain.
-   Redirect.
-   Detect.
-   Terminate.

These are examples for designing the language, not a finalized
vocabulary.

Chants may describe operations, order, conditions, targets, and
parameters. Their grammar must be defined so that the same phrase has a
consistent interpretation.

Mispronunciation or incorrect ordering should ideally produce a
meaningful semantic difference, an invalid construction, or an execution
failure---not arbitrary randomness.

The exact relationship between spoken language, symbols, and geometry
remains open. They may be alternative interfaces for expressing the same
internal construction, or they may provide different kinds of
information.

### 4.4 Resources, Parameters, and Constraints

Every spell must declare or derive what it needs.

Potential requirements include:

-   Personal mana.
-   Ambient mana.
-   Physical matter.
-   A valid working region.
-   Sufficient control or precision.
-   Environmental conditions.
-   A valid target or path.
-   A duration or termination condition.

The engine should distinguish between:

-   **Compilation or construction errors:** The spell is structurally
    invalid or its operations are incompatible.
-   **Runtime failures:** The spell is valid but cannot execute under
    current conditions, such as insufficient mana or unavailable matter.
-   **Unexpected outcomes:** The spell executes correctly according to
    its rules, but the player did not anticipate the result.

This distinction is central to making experimentation understandable.

------------------------------------------------------------------------

## 5. Mage Domain

A mage's domain is a proposed mental or magical working region within
which the mage can control, sustain, or execute a construction.

The inspiration includes fictional systems where a spell loses control
or ceases to be sustained after leaving the caster's effective range.

Potential domain properties to investigate:

-   Range.
-   Control precision.
-   Maximum complexity.
-   Number of simultaneously maintained operations.
-   Ability to sustain remote structures.
-   Sensitivity to interference.

The domain should be more than a simple distance statistic if possible.
It may represent the mage's ability to maintain an active relationship
with a spell.

Its exact mathematical model and how it interacts with autonomous or
released spells remain undecided.

------------------------------------------------------------------------

## 6. Spell Examples

These examples demonstrate how the system might work. They are not fixed
recipes or final spell definitions.

### 6.1 Mana Sphere

A player constructs a working region, gathers mana, and uses operations
to shape and stabilize it.

Possible stages:

1.  Establish a framework.
2.  Gather personal or ambient mana.
3.  Converge or distribute the gathered energy as required.
4.  Condense or shape the mana.
5.  Stabilize the resulting sphere.
6.  Maintain it, release it, or terminate it.

A sphere used as a stationary light source and one released as a
projectile may share some construction components but require different
control and execution logic.

### 6.2 Mana Projectile

A projectile requires more than forming a sphere. The construction must
also define how it is released, directed, moved, and terminated.

Potential components:

-   Formation.
-   Stabilization.
-   Direction.
-   Initial velocity or propulsion.
-   Collision behaviour.
-   Dissipation or impact behaviour.

The engine should simulate its movement and interactions rather than
treating "projectile" as a purely visual label.

### 6.3 Chain Lightning

Chain Lightning is an example of an emergent spell. It should not need
to exist as a predefined ability.

A possible construction could combine:

1.  A transformation that establishes an electrical state.
2.  A potential difference or other driving condition.
3.  A discharge operation.
4.  Target detection or selection.
5.  A rule for transferring or propagating the effect to another target.
6.  Energy-loss and termination conditions.

The simulation determines whether a discharge can travel, what materials
or targets it interacts with, how much energy is lost, and whether
another discharge is possible.

The spell may fail to jump to another target because of distance,
conductivity, insufficient energy, or the player's chosen constraints.
These outcomes should follow the simulation rules.

The name "Chain Lightning" is only a label chosen by the player. The
construction itself determines the behaviour.

------------------------------------------------------------------------

## 7. The Magic Engine and Spell Execution

The magic engine should be independent of the voxel presentation
wherever practical.

### Proposed pipeline

1.  **Authoring interface:** The player draws geometry, places symbols,
    configures operations, or uses chants.
2.  **Translator/parser:** Converts the player's construction into a
    common representation.
3.  **Intermediate Representation (IR):** Stores a mathematical graph of
    operations, resources, parameters, and constraints.
4.  **Validator/compiler:** Checks structural validity, compatibility,
    resource requirements, and execution constraints.
5.  **Magic runtime:** Executes the valid construction against the world
    and its current environment.
6.  **Feedback and diagnostics:** Reports execution results, resource
    consumption, and failures.

All authoring methods should eventually produce the same kind of
internal representation. A drawn spell, spoken spell, or talisman should
not require an entirely separate simulation engine.

### Simulation model

A hybrid approach is a promising starting hypothesis:

-   A graph describes which operations connect to which other
    operations.
-   Equations describe how the connected operations behave.
-   Constraints determine whether the requested behaviour is possible.
-   A runtime evaluates the construction against the current world
    state.

The exact balance between continuous fields and discrete operations must
be tested. A full simulation of every property in every voxel could be
too expensive, so the engine should use local calculations and spatial
limits where possible.

### Spell sandbox

Players should be able to test constructions in a controlled environment
before relying on them in the world.

A sandbox may provide:

-   Dummy targets.
-   Different materials.
-   Adjustable mana density.
-   Obstacles and distances.
-   Different environmental conditions.
-   Visual mana-flow inspection.
-   Execution traces and diagnostics.

The sandbox is not just a convenience. It is a core learning and
debugging mechanic.

------------------------------------------------------------------------

## 8. Voxel World and Player Interface

Arcane World will use a voxel-world presentation inspired by sandbox
games. The voxel environment provides exploration, building, resource
gathering, combat, and a physical place to test spells.

The recommended direction is a Minecraft-like world combined with a
dedicated visual spell editor.

### 8.1 In-world gameplay

Players explore a procedurally generated world, collect resources,
interact with blocks and creatures, and build structures.

Potential activities include:

-   Exploring biomes and ruins.
-   Gathering minerals and other physical resources.
-   Discovering areas with unusual mana conditions.
-   Building laboratories and bases.
-   Testing spells against blocks, objects, and creatures.
-   Creating magical devices and automated systems.

### 8.2 Spell editor

The primary spell-authoring interface should be visual rather than
terminal-only.

The editor may include:

-   A construction canvas for geometric structures.
-   A library of discovered symbols and concepts.
-   An operation library.
-   Connections between operations.
-   Parameter controls.
-   Resource and constraint inspection.
-   A live visualization of mana flow.
-   Validation messages.
-   Save, load, duplicate, and share functions.

A terminal or textual interface may be added as an advanced mode,
allowing experienced players to inspect or edit the underlying
representation.

### 8.3 Physical construction and 3D geometry

The game may support both a dedicated 2D spell canvas and physical 3D
constructions in the world.

A 2D canvas is easier to read and edit. Physical 3D structures could be
used for advanced magic, large-scale rituals, environmental devices, or
spatial constructions.

This distinction should be tested rather than assumed. The game should
not force players to build every spell out of thousands of world blocks.

### 8.4 Talismans and prepared magic

Talismans are a potential way to store or express a spell construction.

A talisman may encode a construction through symbols and structural
relationships, allowing a spell to be prepared in advance or triggered
under defined conditions.

This could enable traps, enchanted objects, defensive devices, and
reusable magical tools.

The exact rules for storing, activating, modifying, and powering
talismans remain to be designed.

------------------------------------------------------------------------

## 9. Gameplay Loop

The proposed core loop is:

1.  **Explore:** Discover environments, resources, phenomena, creatures,
    and ruins.
2.  **Observe:** Study how mana, matter, and environmental conditions
    interact.
3.  **Construct:** Create a spell using concepts, geometry, operations,
    and parameters.
4.  **Simulate:** Test it in a controlled environment.
5.  **Refine:** Debug and improve the construction.
6.  **Apply:** Use it for combat, exploration, building, gathering, or
    automation.
7.  **Discover:** Record new principles and develop more sophisticated
    constructions.

Combat is one application of magic, not the sole purpose of the system.
A player should be able to specialize in exploration, construction,
automation, research, or combat without being forced into a conventional
ability tree.

------------------------------------------------------------------------

## 10. Progression and Discovery

Progression should primarily expand the player's understanding and
practical capability rather than simply unlocking finished spells.

Potential progression dimensions:

-   **Knowledge:** Access to newly understood concepts, operations, and
    principles.
-   **Mana capacity:** Amount of personal mana that can be stored.
-   **Control:** Precision and ability to maintain complex
    constructions.
-   **Domain:** Effective range and ability to sustain or control
    spells.
-   **Infrastructure:** Better laboratories, catalysts, instruments, and
    magical devices.

Players may discover knowledge by:

-   Observing natural magical phenomena.
-   Experimenting with materials.
-   Studying creatures and environments.
-   Investigating ancient constructions.
-   Finding incomplete or damaged spells.
-   Testing combinations of known concepts and operations.
-   Learning from constructions shared by other players.

A player may understand a complex spell but lack the mana, control,
resources, or domain capacity to execute it reliably. Knowledge and
execution capability should remain distinct.

------------------------------------------------------------------------

## 11. Technical Foundation

### Chosen foundation

**Terasology** is the selected starting point for the voxel-world
engine.

The initial approach should be to develop game modules and extend the
engine through its supported architecture before considering direct
engine modifications.

### Proposed technical stack

  -----------------------------------------------------------------------
  Area                                Initial direction
  ----------------------------------- -----------------------------------
  Voxel engine                        Terasology

  Main development language           Java

  Java version                        Start with the version required by
                                      the selected Terasology revision;
                                      Java 17 is available locally but
                                      compatibility must be verified

  Build system                        Gradle

  Spell representation                Custom graph-based Intermediate
                                      Representation

  Initial spell storage               JSON or another readable structured
                                      format

  Magic simulation                    Independent Java library

  Version control                     Git

  Repository hosting                  GitHub
  -----------------------------------------------------------------------

### Proposed project modules

-   `ArcaneCore`: mathematical model, spell graph, IR, validation, and
    runtime.
-   `ArcaneWorld`: biomes, resources, environmental properties, and
    world integration.
-   `ArcanePlayer`: mana capacity, domain, inventory, and progression.
-   `ArcaneEditor`: visual construction, diagnostics, and testing
    interface.
-   `ArcaneResearch`: discoveries and knowledge progression.
-   `ArcaneCreatures`: creatures and their interactions with magic.
-   `ArcaneAutomation`: magical devices and automated systems.
-   `ArcaneMultiplayer`: networking and shared spell constructions.

These are proposed project modules, not existing Terasology modules.

The magic core should remain as independent from the game engine as
practical. This allows its rules to be tested without launching the
voxel world and reduces the cost of changing engines in the future.

------------------------------------------------------------------------

## 12. Minimum Viable Prototype

The first prototype should prove the magic system rather than attempt to
deliver the entire open world.

### Arcane Laboratory prototype

Build a small voxel test environment containing:

-   A player.
-   A simple test arena.
-   A few block and material types.
-   A source of ambient mana.
-   A spell construction interface.
-   A basic magic runtime.
-   A way to inspect spell execution.

### Initial experiments

1.  **Mana gathering:** Test resource acquisition and flow.
2.  **Mana sphere:** Test formation and stabilization.
3.  **Mana projectile:** Test direction, movement, and collision.
4.  **Fire manifestation:** Test concept interaction and physical
    constraints.
5.  **Chain Lightning:** Test target detection, branching, repeated
    execution, and energy loss.

### Prototype success criteria

The prototype is successful when:

-   Players can construct spells without selecting predefined abilities.
-   Constructions are translated into a common internal representation.
-   The engine validates structures and resource requirements.
-   Valid constructions execute against a test environment.
-   Environmental conditions affect outcomes.
-   Players can inspect failures and modify their constructions.
-   Different constructions can produce similar observable effects
    through different mechanisms.

------------------------------------------------------------------------

## 13. Development Milestones

### Phase 1 --- Engine foundation

-   Obtain and run the selected Terasology revision.
-   Understand its module and ECS architecture.
-   Create the Arcane World module.
-   Establish the repository and build workflow.
-   Create a small test world.

**Deliverable:** A working voxel sandbox running the project's module.

### Phase 2 --- Magic simulation core

-   Define mana properties and resource accounting.
-   Define the first operations.
-   Implement the spell graph and IR.
-   Implement validation and basic execution.
-   Write tests independent of the game world.

**Deliverable:** Basic spells can be represented and executed in a
standalone simulation.

### Phase 3 --- Spell construction interface

-   Build the visual editor.
-   Add geometry and concept placement.
-   Add operations and parameters.
-   Display validation results.
-   Save and load constructions.

**Deliverable:** Players can create, inspect, and save spell
constructions.

### Phase 4 --- World integration

-   Integrate mana and material resources.
-   Add environmental influences.
-   Implement block and entity interactions.
-   Add projectile and collision behaviour.

**Deliverable:** Player-created spells work in the voxel world.

### Phase 5 --- Research and progression

-   Add discoverable concepts and operations.
-   Add experimentation and research.
-   Add laboratories and progression.
-   Expand magical interactions.

**Deliverable:** A meaningful single-player experimental gameplay loop.

### Phase 6 --- Full gameplay

-   Expand world generation and biomes.
-   Add creatures and combat.
-   Add crafting and magical automation.
-   Add exploration content and discoveries.
-   Investigate multiplayer and spell sharing.

**Deliverable:** A broader sandbox game built around the magic system.

------------------------------------------------------------------------

## 14. Major Open Design Questions

The following decisions should remain open until they are investigated
and tested.

### Magic fundamentals

-   What are mana's exact mathematical properties and units?
-   How does mana flow, accumulate, transform, and dissipate?
-   What are the conservation rules?
-   What is the exact relationship between concepts and physical
    phenomena?
-   How are geometry semantics derived?
-   What grammar do chants use?
-   How does the mage's domain work mathematically?

### Simulation

-   How much of the world is continuously simulated?
-   Which properties use local calculations?
-   How are large or complex spell graphs bounded?
-   How does the engine handle unstable or contradictory constructions?
-   How can multiplayer execution remain consistent?

### Gameplay

-   How much survival and resource scarcity should the game include?
-   How are new concepts discovered?
-   How much freedom should players have in 2D and 3D spell
    construction?
-   How do talismans and prepared spells work?
-   How should player-created spells be shared and evaluated?

### Presentation

-   How closely should the game resemble Minecraft visually?
-   Should the primary editor be a 2D canvas, an in-world 3D workspace,
    or both?
-   How much information should be exposed to beginners versus advanced
    players?

------------------------------------------------------------------------

## 15. Design Philosophy

Arcane World should reward curiosity, experimentation, and
understanding.

A player should be able to encounter an unfamiliar phenomenon, form a
theory, construct a spell, test it, observe its failure, revise the
construction, and eventually achieve something they did not know was
possible.

The game should not pretend that every imaginable effect is supported.
Its freedom comes from a coherent and extensible set of underlying
rules. When the engine understands the relevant concepts and operations,
players should be able to combine them in ways the developers did not
explicitly author as individual spells.

The voxel world makes those experiments tangible. The magic engine gives
them consistency. The player supplies the creativity.

**Arcane World is a sandbox where players do not merely learn magic.
They learn how to build it.**

------------------------------------------------------------------------

## Appendix A --- Current Design Status

### Established project decisions

-   Working name: Arcane World.
-   Voxel-based game presentation.
-   Terasology as the initial engine foundation.
-   Java as the primary development language, subject to engine
    compatibility.
-   Magic is a mathematical construction and simulation system.
-   Player-created spells are central to gameplay.
-   Shapes, symbols, and chants are different possible components or
    interfaces for spell construction.
-   Environmental conditions and physical resources affect spell
    outcomes.
-   A visual spell editor is the preferred primary authoring interface.

### Proposed but not finalized

-   Graph-based spell Intermediate Representation.
-   Hybrid discrete-operation and continuous-field simulation.
-   Specific geometric roles.
-   Candidate concept and operation libraries.
-   Mage domain properties.
-   Talismans and prepared magic.
-   Biomes, progression systems, and multiplayer features.

### Guiding rule

Do not hardcode a finished spell when the same behaviour can emerge from
general, well-defined magical operations. Do not assign arbitrary
effects to shapes or symbols. Derive their behaviour from the rules of
the system and make those rules testable.
