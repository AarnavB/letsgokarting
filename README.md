# Let's Go Karting

A browser-based 3D go-kart racing simulator built with React, TypeScript, Vite, Three.js, Rapier 3D, and Vitest.

## Project status

The repository contains the architecture baseline, npm workspace and React application shell, deterministic Rapier foundation, four-wheel vehicle dynamics, and an engine/clutch/transmission/locked-axle layer. Three data-driven kart presets are available. The simulation advances engine and wheel states at a fixed 120 Hz and publishes immutable snapshots. A framework-independent track core validates declarative closed-circuit definitions, generates canonical road geometry and resolves physical surfaces for three original circuits. A separate Three.js adapter renders that geometry and data-driven trackside features, while a Rapier adapter creates matching static road, runoff, kerb and barrier colliders. Wheel ray contacts now pass surface grip and rolling-resistance scales into the tyre model. The web application now contains a React game interface built from the Stage 8 design tokens and visual prototype. It includes a main menu, actual kart and track selection, a read-only engineering garage, persistent driving preferences, a live telemetry HUD and telemetry dashboard, a pause menu, and an explicit unavailable state for race results. Kart/track selection recreates the selected `DrivingRuntime`; the HUD is subscribed to actual snapshots at 10 Hz. Tyre temperature evolution, race-session lap timing, AI and race sessions remain out of scope.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system boundaries, fixed-step and overload policy, Rapier lifecycle decisions, snapshot protocol, testing strategy, and the implementation roadmap.

## Requirements

- Node.js 24
- npm 10.9 or newer

Use the repository's `.nvmrc` to select Node.js 24.

## Installation

Clone the repository and install the npm workspaces from the repository root:

```bash
npm ci
```

## Development commands

Run these commands from the repository root:

| Command | Description |
| --- | --- |
| `npm run dev` | Build simulation package contracts and start the Vite development server |
| `npm run build` | Build the simulation package and production web application |
| `npm run test` | Run web and simulation Vitest projects once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run typecheck` | Build strict TypeScript project references and check Vite config |
| `npm run lint` | Run ESLint across the repository |
| `npm run format` | Format supported files with Prettier |
| `npm run format:check` | Check formatting without modifying files |
| `npm run check` | Run typecheck, lint, tests, formatting check, and production build |

The development server prints its local URL when started. Stop it with Ctrl+C.

## Workspace structure

```text
.
├── apps/
│   └── web/
│       └── src/
│           ├── app/          # React application shell
│           ├── input/        # Keyboard and Gamepad command adapters
│           ├── integration/  # DrivingRuntime and typed simulation boundary
│           ├── rendering/    # Three.js track, kart, snapshot interpolation and cameras
│           ├── state/        # Frontend application state
│           ├── styles/
│           └── ui/           # Navigation, HUD, and menus
├── packages/
│   └── simulation/
│       ├── src/
│       │   ├── clock/        # Fixed-step accumulator and overload diagnostics
│       │   ├── contracts/    # Vehicle, track, input, snapshot and telemetry types
│       │   ├── physics/      # Rapier world, per-wheel contacts and fixed-tick integration
│       │   ├── vehicle/      # Ackermann, wheel kinematics, tyres and powertrain
│       │   │   └── powertrain/ # Engine, clutch, gearbox and locked rear axle
│       │   ├── track/        # Validation, spline geometry, features, Rapier colliders, queries and catalogue
│       │   └── protocol.ts   # Frontend/simulation protocol
│       └── tests/
│           ├── clock/        # Fixed-step unit tests
│           ├── physics/      # Rapier integration tests
│           └── track/        # Track validation, geometry, collider and query tests
├── .github/workflows/        # GitHub Actions validation
├── ARCHITECTURE.md
├── eslint.config.js
├── package-lock.json         # Exact npm workspace dependency tree
├── package.json              # npm workspace and shared scripts
├── tsconfig.json              # TypeScript project references
└── vitest.config.ts           # Web and simulation test projects
```

## Architecture boundaries

- `@letsgokarting/simulation` is a framework-independent TypeScript package. It does not import React, Three.js, browser APIs, or frontend code.
- Rapier owns rigid-body integration and collision detection. Its WebAssembly runtime is initialized once before any world is created.
- The simulation package includes a baseline `KartDefinition` and accepts custom definitions through the async simulation factory.
- Four independently queried wheels exclude the chassis from contact rays. Airborne wheels receive no contact load or tyre force.
- Ackermann steering and Fiala/brush tyre forces are pure TypeScript modules. Combined longitudinal/lateral tyre force is friction-circle limited.
- Quasi-static load transfer uses configured COM and wheel geometry plus previous-tick acceleration; it is not a suspension model.
- Optional `PowertrainDefinition` data drives engine angular velocity, interpolated torque curves, idle governor, drag, engine braking and rev limiting through configured rotational inertia.
- Centrifugal and manual clutches transmit torque according to engagement and relative shaft speed. Single-speed and sequential gearboxes use configured ratios/final drive; shift inputs are optional and latched per physics tick.
- The two driven rear wheels share one locked live-axle angular state. Their independent tyre reaction torques are summed, engine torque is split equally, and the front wheels remain independently rotating.
- Per-wheel service braking remains active. Throttle drives the engine only on definitions with a configured powertrain; the original chassis-only baseline still has no engine.
- When a track is loaded, each wheel ray resolves the contacted surface collider and passes that surface's grip and rolling-resistance scales into the Fiala tyre model. Roughness is retained in wheel telemetry for future transient effects.
- Immutable snapshots include per-wheel drive torque and optional engine RPM, net torque, throttle, gear/count, clutch slip/torque, engine state, transmission type and gear-indicator visibility. No temperature telemetry is invented.
- The frontend/simulation protocol is version 2. `DeterministicSimulation` has a private constructor; use its asynchronous factory so Rapier initialization completes before a world is created.
- The simulation world uses gravity `(0, -9.81, 0)` and a constant `1 / 120` second scheduler timestep. Rapier WASM stores its timestep parameter in float32; diagnostics expose its rounded readback as well.
- `advanceFrame(frameDeltaSeconds)` accumulates wall-clock time. A per-frame step budget limits workload but does not discard pending physics steps. Clamped time and remaining overload are reported.
- Input is copied when submitted and latched immediately before a fixed physics tick. The chassis-only foundation records input but does not yet apply vehicle controls.
- Snapshots are immutable copies. They include tick, simulation time, chassis pose, linear and angular velocity, acceleration, and the input latched for that tick.
- Rapier handles and the mutable world never cross the package boundary. The renderer cannot mutate authoritative state.
- The web workspace contains Three.js track and procedural kart renderers, physics snapshot interpolation, a first-person/chase camera controller, and a browser input adapter. These remain presentation-side consumers of immutable snapshots and do not calculate or mutate vehicle motion.
- Track meshes are created only by the web rendering adapter. Static track collision shapes are registered only by the simulation/Rapier adapter. Both are derived from the same immutable canonical geometry and environment feature generator.

## Deterministic simulation foundation

The initial chassis is a simple dynamic cuboid with four independently queried wheel/tyre states above a temporary static ground cuboid. The wheel/tyre layer computes Ackermann steering, contact, slip, normal load and combined-limited Fiala forces. Optional powertrain definitions add engine, clutch, gearbox and solid rear-axle torque to that same rigid chassis. The ground remains an integration test surface, not a completed race circuit.

Default frame scheduling accepts at most 0.25 seconds from one rendered frame and executes at most 8 fixed physics steps in that call. Excess wall-clock time is reported as clamped. Any whole physics steps remaining after the per-frame budget are retained in the accumulator and reported as overload; a subsequent `advanceFrame(0)` can drain them. The defaults can be changed for tests or host scheduling without changing the fixed Rapier timestep.

## Testing and CI

Run `npm run check` locally. GitHub Actions runs `npm ci`, the same quality checks, and a Vite development-server smoke test on Node.js 24. No deployment workflows or deployment-provider integrations are configured.


## Vehicle kinematics and four-wheel dynamics

Each fixed physics tick queries front-left, front-right, rear-left and rear-right wheel contacts separately through Rapier, excluding the chassis body. The resulting wheel point velocities include chassis angular velocity. Ackermann steering, Fiala/brush tyre force, and quasi-static normal-load calculations run as deterministic simulation-package code, and individual wheel forces are applied at their actual contact points.

The service-brake model remains per wheel. For powertrain presets, throttle scales an interpolated engine torque curve; engine RPM follows crankshaft inertia, drag, engine braking, clutch reaction and rev limiting. A centrifugal clutch ramps engagement with engine RPM, while the shifter uses a manual clutch and edge-triggered sequential shifts. Gear 0 is neutral. The locked rear axle has one common rotational state and shares drive torque equally between the rear tyres. Single-speed telemetry hides the gear selector; chassis-only definitions publish no powertrain telemetry.

The three kart presets are example assumptions, not manufacturer-calibrated specifications. The temporary flat ground remains the fallback integration surface when no circuit is loaded. Authored circuits now have canonical geometry, Three.js track rendering, and Rapier road/kerb/runoff/barrier colliders with wheel-contact surface lookup. Independent suspension, tyre thermal evolution, kart-selection UI, AI, race sessions and the finished kart renderer remain out of scope. Track coefficients and engine curves/ratios are starting data that need measured calibration.


## Engine and drivetrain foundation

The simulation package exports `KART_CONFIGURATIONS.rentalFourStroke`, `KART_CONFIGURATIONS.sprintTwoStroke` and `KART_CONFIGURATIONS.shifter125`. The example torque curves, engine inertias, clutch engagement points, gear ratios and final drives are clearly starting assumptions; they are not manufacturer specifications.

Engine RPM is the integrated crankshaft angular velocity converted to RPM. Throttle torque, idle control, drag, engine braking and rev limiting act on that rotational state. Clutch slip is the actual crankshaft-to-gearbox-input speed difference. The selected gear and final drive multiply the clutch torque, and driveline efficiency accounts for chain/gear losses.

For a configured locked-live-axle kart, both rear wheels share the same angular speed. Their separate tyre forces create separate reaction torques that load the common axle, while transmitted drive torque is distributed equally. The optional `shiftUp`, `shiftDown` and `clutch` input members are latched on the normal fixed-tick boundary; existing three-pedal callers remain valid.

Powertrain telemetry is included only for configured powertrain karts. It exposes RPM, net crank torque, throttle, current gear, gear count, signed clutch slip, clutch/axle torque, engine state, transmission type and whether a gear indicator should be shown. Single-speed presets set gear-indicator visibility to false. Tyre temperature, engine-start controls, clutch thermal effects, suspension, track selection and kart-selection UI are not part of this stage.


## Track geometry foundation

The simulation package exports the existing TrackDefinition contract with runtime validation and an immutable geometry pipeline. Circuit centreline control points form an implicitly closed loop. A centripetal Catmull-Rom/Hermite spline smooths position, width and banking; a deterministic arc-length table then produces uniform samples no farther apart than the configured target spacing. Tangents and stable parallel-transport frames define the banked road normal, lateral axis, and left/right boundaries. A distributed closure correction prevents the frame from twisting at the start/finish seam.

`generateTrackGeometry` is the canonical boundary between declarative track data and downstream consumers. Its immutable samples, cumulative distance, surface identifiers, road vertices, vertex normals and triangle indices are plain TypeScript data in metres using the right-handed Y-up convention. The same geometry is intended to feed a future Three.js renderer and Rapier collider adapter; neither integration is part of this stage.

Track definitions are checked for unique IDs, finite centreline coordinates, positive left/right widths, bounded elevation/banking/grade, valid surface references and coefficients, closed-loop seam continuity, unintended near-level self-intersections, gate placement/orientation/span, and spawn pose, heading and road-boundary alignment. `validateTrackCatalogue` detects duplicate track identifiers across a catalogue; `assertValidTrackDefinition` throws a TrackValidationError carrying path-specific issues.

Track surfaces retain independent grip, rolling-resistance and roughness scales plus a reference temperature. An optional surface type is descriptive only; no surface names or coefficients are hardcoded into tyre calculations. Track queries operate on generated canonical geometry and include distance sampling, nearest segments, world-position projection, forward longitudinal distance, signed lateral offset, road-boundary checks, and surface resolution.

### Original circuit catalogue

| Circuit | Approx. length | Target sample spacing | Grid positions | Character |
| --- | ---: | ---: | ---: | --- |
| Club Circuit | 272 m | 0.75 m | 8 | Club layout with a long approach, flowing double-apex sequence and tight final hairpin; painted kerb sections and varied widths. |
| Grand Circuit | 543 m | 0.90 m | 12 | Extended circuit with a long acceleration straight, sweepers, a downhill braking section, elevation change and concrete apron. |
| Technical Circuit | 177 m | 0.50 m | 8 | Compact low-speed layout with linked direction changes, tight corners and frequent braking/rotation points. |

These are original fictional layouts authored from explicit control-point data, not random spline samples or replicas of known circuits. Gate definitions and grid poses are authored in the same coordinate system and validated with the road geometry.

### Track-core boundaries

The current geometry is a centreline/ribbon representation. It does not create barriers, runoff, kerbs as separate collision bodies, terrain, pit buildings, or decorative scene assets. Self-intersection validation detects near-level XZ crossings of the sampled centreline; grade-separated crossings with at least 1.25 m vertical separation are allowed, and narrow corridor overlaps between otherwise non-crossing centreline segments are not yet exhaustively diagnosed. Projection currently scans the canonical sample segments; spatial acceleration structures can be added if circuit scale or query volume later requires them.


## Track rendering and collision adapters

The `TrackViewport` loads the authored Club Circuit for the current development viewport. `TrackSceneRegistry` creates and owns a Three.js scene group per track, rejects duplicate IDs, and disposes all geometries and materials on unload. The renderer builds one continuous multi-material road mesh using the canonical `roadVertices`, `roadVertexNormals` and `roadIndices` without resampling. Road markings, the start/finish checker stripe, sector markings, grass, gravel runoff, painted kerbs, safety barriers, tyre stacks and trackside objects are separate scene features generated from the track's data-driven environment definitions. Hemisphere, ambient and directional lighting are included; the directional light casts shadows.

The simulation remains independent of Three.js. `createTrackColliders` consumes the same `TrackGeometry` and `TrackEnvironmentGeometry`. Surface-grouped Rapier road trimeshes reuse the exact canonical vertex positions and the corresponding subset of canonical triangle indices. Configured runoff and kerbs use generated strips; safety barriers, tyre barriers and trackside objects are static cuboids positioned from canonical track samples. Repeated barrier segments overlap by one canonical sample interval so sampling quantization cannot leave gaps between adjacent collision proxies. Collision groups allow the kart chassis to collide with kerbs/barriers while leaving the tyre-force road query-only for the chassis, avoiding duplicate rigid-body support. Wheel ray queries are registered per surface collider and return the associated `TrackSurfaceDefinition`; grip and rolling resistance are then applied by the tyre model rather than being collapsed into one global friction constant.

`DeterministicSimulationOptions.trackDefinition` loads a circuit during construction. `loadTrack` and `unloadTrack` support explicit lifecycle changes, enforce one registered track at a time, and remove all track colliders on unload. `getTrackGeometry` exposes the canonical immutable geometry for an external renderer adapter. Reset recreates the configured circuit; dispose frees the Rapier world. Three.js resource ownership is separate and lives in `TrackSceneRegistry`.

### Renderer and physics boundaries

| Adapter | Owns | Must not own |
| --- | --- | --- |
| `apps/web/src/rendering/track-renderer.ts` | Three.js meshes, materials, scene lights, markings and GPU resource disposal | Canonical geometry generation, wheel physics or Rapier handles |
| `packages/simulation/src/track/rapier-colliders.ts` | Static Rapier bodies/colliders, collision groups and wheel-query surface registrations | Three.js objects, materials or browser APIs |
| `packages/simulation/src/track/features.ts` | Deterministic, framework-independent runoff/grass/kerb/barrier feature placement | GPU buffers or Rapier world state |

No new runtime dependency was added. The main menu, kart selection, kart model renderer, AI competitors, lap timing, race sessions, editor, pit buildings and decorative asset pipeline remain out of scope.


Track wheel rays allow a bounded 30 mm compliance envelope beyond nominal tyre radius on loaded circuits to avoid losing support during small chassis pitch/roll transients. Contact points and normals still come from the exact Rapier surface hit; the fallback test ground keeps its original contact tolerance.


## Driving viewport

The Drive workspace now starts a practice runtime on the authored Club Circuit with the Rental 4-stroke preset. It uses the existing deterministic simulation factory and protocol. The Three.js scene renders the existing canonical track geometry and a procedural kart model; chassis, wheel hub position/orientation, front-wheel steering and wheel spin are read from immutable `SimulationSnapshot` values and interpolated between completed physics ticks.

The primary camera is mounted at a driver's-eye position and shows the kart nose, steering wheel and front wheel assemblies. Use the in-viewport controls to switch to the third-person chase camera and adjust the base field of view. The camera adds only low-amplitude presentation vibration and restrained brake feedback; it does not affect physics.

### Driving controls

| Input | Action |
| --- | --- |
| W / Up | Throttle |
| S / Down | Brake |
| A / Left | Steer left |
| D / Right | Steer right |
| R | Reset kart to the configured start position |
| Shift | Sequential upshift |
| Ctrl | Sequential downshift |
| Space | Manual clutch (shifter preset) |
| C | Toggle cockpit / chase camera |

A standard-mapped Gamepad uses left stick X for analogue steering, right trigger (button 7) for throttle, left trigger (button 6) for braking, A / bottom button (button 0) for clutch, right shoulder (button 5) for upshift, and left shoulder (button 4) for downshift. Inputs are sampled in the web workspace and sent through `InputCommand`; the simulation core has no DOM or Gamepad API dependency.

The three kart presets remain data definitions from the simulation package. Their procedural visuals are assembled from chassis dimensions, wheel hub positions, tyre radii and widths, and optional powertrain presence; the renderer does not create independent movement, steering, suspension or drivetrain calculations. These models are visual references rather than manufacturer-specific CAD.

### Scope and known limitations

This stage does not introduce a menu/selection flow, live HUD, AI, race sessions, lap timing, tyre thermal evolution or a suspension model. The default runtime uses the Rental 4-stroke on Club Circuit; selecting another preset is currently a runtime configuration change, not a user-facing selection workflow. A Gamepad is supported through the browser's standard mapping and the documented button indices. Engine/tyre audio, weather, trackside asset libraries and calibrated kart mesh detail are future presentation work.


## React frontend

The production React application uses the Stage 8 source-controlled prototype as its visual reference; it does not embed the prototype. The application stylesheet imports `docs/design/prototype/tokens.css` and `components.css` directly, then supplies responsive application layouts and live simulator components.

Available screens: simulator overview, kart selection, track selection, kart garage, driving viewport, pause menu, settings, live telemetry dashboard and race results availability. The kart and track selection screens read the real `KART_CONFIGURATIONS` and `TRACK_CATALOGUE` registries. Selecting a different kart or track recreates the web-side `DrivingRuntime` with those actual definitions. Track preview outlines and length/sample-spacing metadata are derived from `generateTrackGeometry`; kart specifications are read-only values from the active definition.

The Drive screen renders the existing canonical Three.js circuit and procedural kart. The React HUD overlays actual `SimulationSnapshot` values: speed, engine RPM/redline/state, conditional gear, driver inputs and per-wheel contact/load/slip data. Runtime telemetry subscriptions are capped at 10 Hz for React presentation while physics continues at 120 Hz. The gear component is omitted for single-speed configurations. Tyre temperatures show `THERMAL MODEL PENDING`; lap timing and race results remain unavailable until a session timing system exists. No sample values are substituted for live simulation data.

Camera mode/FOV, keyboard remappings and Gamepad steering deadzone are persisted to local storage and applied to the corresponding camera/input adapters. Audio controls are disabled because the application currently has no audio subsystem. The garage is intentionally read-only: no decorative setup control is presented unless it changes an existing simulation parameter.

The web application remains independent of deployment services. Run `npm run check` or use the Node.js 24 GitHub Actions workflow for validation; production deployment is a separate manual operation.
