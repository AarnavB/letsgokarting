# Simulator Architecture

**Status:** Architecture baseline, deterministic vehicle/powertrain simulation, canonical track geometry, Three.js track rendering, Rapier track collision/surface integration, procedural kart rendering, physics snapshot interpolation, driving cameras, browser input integration, React game screens, live HUD and persistent driving preferences implemented  
**Scope:** System boundaries, data contracts, implemented simulation stages, validation requirements, and deferred integration work.

## 1. Repository assessment

The repository was initially inspected before Stage 1. At that point it contained only a minimal README and the initial commit. The architecture baseline was first developed on `docs/simulator-architecture`, subsequently reviewed and merged into `main`. Stage 2 then established the npm workspaces and application shell and was also merged into `main`.

## 2. Guiding constraints

- React must not be imported by the simulation core.
- Three.js must not own, calculate, or mutate authoritative physics state.
- Rapier provides rigid-body integration, collision detection, ray casts, and contact queries. Kart-specific steering, wheel, tyre, drivetrain, and thermal behavior are explicit simulator systems.
- Physics advances only in fixed-size steps. Rendering interpolates between completed physics states.
- Track collision and track visuals must be generated from one validated track source, not maintained as unrelated approximations.
- Core simulation behavior must be testable in Vitest without a browser, React, or WebGL.
- No paid service or proprietary runtime dependency is required.
- Tests run locally and in GitHub Actions. Vercel is explicitly out of scope for tooling, previews, testing, and automation.

## 3. High-level architecture

The repository is organized around two primary runtime boundaries:

1. **simulation** — a framework-independent TypeScript package that owns simulation time, vehicle state, Rapier world interaction, vehicle dynamics, track queries, and telemetry production.
2. **web app** — the browser application that owns React screens, input devices, Three.js rendering, camera presentation, HUD, menus, and session orchestration.

The simulation package may depend on Rapier and pure TypeScript utilities. It must not depend on React, the DOM, Three.js, browser storage, or UI state libraries. The web app may depend on simulation, Three.js, React, and browser APIs. Data crosses the boundary through typed commands and immutable snapshots.

    Browser / React application
      ├─ App shell and session flow
      ├─ Input adapters (keyboard / gamepad)
      ├─ Three.js renderer and first-person camera
      ├─ HUD and menus
      └─ Simulation adapter
              │ commands in / snapshots out
              ▼
    Framework-independent simulation
      ├─ Fixed-step simulation coordinator
      ├─ Rapier world adapter
      ├─ Vehicle dynamics
      │    ├─ Ackermann steering geometry
      │    ├─ Four independent wheel/tyre states
      │    ├─ Tyre force and temperature models
      │    └─ Engine, clutch, gearbox, rear axle
      ├─ Track geometry and surface queries
      └─ Telemetry and session timing

### Dependency direction

Allowed:
- web app → simulation contracts and public API
- web app → Three.js and React
- simulation → Rapier and pure TypeScript modules
- tests → individual modules under test

Disallowed:
- simulation → React, Three.js, DOM, browser globals, or components
- vehicle models → HUD or renderer modules
- renderer → direct mutation of Rapier bodies or vehicle state
- HUD → direct polling of Rapier objects
- track visuals and track collision → independently authored conflicting road geometry

The public API should be narrow. The web app creates a simulation session, submits input commands, advances it through the frame scheduler, and reads snapshots. Internal physics objects remain private to simulation.

## 4. System responsibilities

### 4.1 Simulation coordinator and clock

The coordinator owns the fixed-step accumulator and defines the order of work within a tick. It must not know about React or render objects.

Recommended initial configuration:
- Fixed physics timestep: 1/120 second (120 Hz).
- Rapier timestep: exactly the same fixed duration.
- Rendering: requestAnimationFrame at display refresh rate.
- Interpolation: linear interpolation for positions and spherical interpolation for rotations, using the accumulator fraction between the previous and current completed physics states.
- Input: sample device state in the browser layer and latch a normalized command for the next physics tick.
- Background tabs: pause or suspend simulation while the document is hidden, then reset wall-clock accumulation on resume rather than simulating a large hidden-time catch-up.

Per rendered frame:
1. Read elapsed wall-clock time and add the clamped frame delta to the accumulator.
2. While at least one fixed step remains, consume the input command for that tick and run one complete simulation tick.
3. Preserve the previous and current completed snapshots.
4. Compute interpolation alpha as accumulator / fixed timestep.
5. Render interpolated presentation transforms. Never write interpolated values back into physics.
6. Publish the latest telemetry through a lower-frequency presentation adapter.

Do not vary the physics timestep to match frame rate. Avoid silently skipping physics steps to make a slow frame appear caught up; record simulation overload and keep the stepping policy observable. A future worker-based simulation may use the same command/snapshot protocol, but the first implementation should remain single-threaded until profiling demonstrates a need.

### 4.2 Physics system

Rapier is the rigid-body and collision foundation, not a complete kart vehicle model.

Responsibilities:
- Initialize Rapier's browser-compatible WASM runtime before creating a world.
- Own the Rapier world, chassis rigid body, collision shapes, and physical track colliders.
- Query each wheel's contact point and surface normal using a suspension/contact ray or shape query.
- Apply forces and torques at the individual wheel contact points.
- Resolve chassis collisions and other rigid-body interactions.
- Expose only simulator-owned state snapshots, not raw Rapier handles, to rendering or UI.

The kart dynamics layer computes wheel forces. The physics adapter applies those forces to the chassis body at their corresponding contact points, preserving correct moment arms and load transfer effects. Rapier integrates the resulting rigid-body motion while tyre behavior remains explicit and testable.

### 4.3 Vehicle and wheel dynamics

Each kart has one chassis body and four separately modeled wheel/tyre states. Every wheel has its own contact result, angular speed, steering angle, normal load, slip ratio, slip angle, longitudinal and lateral force, and tyre temperature.

**Ackermann steering**

The steering system converts normalized steering input to a central road-wheel angle and then calculates separate inside and outside front-wheel angles from wheelbase and front track width. For a turn radius R at the rear axle center and wheelbase L:

- inner angle = atan(L / (R - frontTrack/2))
- outer angle = atan(L / (R + frontTrack/2))

The left/right assignment changes with steering direction. Straight-ahead and very-small-angle cases must be handled without division instability. Ackermann geometry should be a pure function with unit tests. The configured Ackermann factor permits measured steering systems to be represented between ideal Ackermann and parallel steering.

**Tyre model**

Use an explicit brush/Fiala-style tyre force model as the first physically grounded implementation. It must consume per-wheel normal load, longitudinal slip, slip angle, surface grip, and tyre configuration. Combined longitudinal and lateral demand must be limited by a combined-friction envelope; independent unlimited force curves are not acceptable.

The model returns forces and derived slip/force telemetry. It must not be replaced with a constant-force or arcade placeholder.

**Tyre temperature**

Each wheel owns an independent temperature state. Temperature changes from slip work and rolling losses, then cools toward ambient/track temperature. The configured operating window influences available grip. Temperature must be integrated in simulation time, not advanced once per rendered frame. Initial coefficients are configuration data and will require calibration against reference behavior.

**Engine and transmission**

Keep the powertrain as a separate subsystem. Model engine angular speed, torque curve, throttle response, rotational inertia, drag/friction, clutch engagement/slip, gear selection, gear ratios, final drive, and delivered axle torque. Rear-wheel drive and a locked live rear axle are the natural first kart configuration; make the configuration explicit so other drivetrains do not require rewriting the vehicle coordinator.

Wheel rotational dynamics must account for drive torque, brake torque, tyre reaction torque, and wheel inertia. Engine RPM must be coupled to vehicle speed through the selected ratio and clutch state, not assigned directly from speed.

### 4.4 Track system

A track definition is versioned, declarative data. It describes the centerline, left/right road width, banking/elevation, surface identifiers, timing gates, sectors, and spawn locations.

The track pipeline should:
1. Validate track data and references to surface definitions.
2. Sample the centerline into consistent road geometry.
3. Generate or load the render road mesh and corresponding collision geometry from the same source.
4. Build surface/material lookup data for tyre grip and rolling resistance.
5. Construct timing gates and sector boundaries in the same track coordinate system.
6. Expose track projection and surface queries to simulation.

A track surface definition carries physical coefficients such as grip and rolling-resistance scales separately from its visual material. Curbs, runoff, barriers, and decorative meshes can be added as explicit track features. Do not use visual-only triangles as a substitute for the physical road surface.

For scanned or mesh-authored circuits, the later asset pipeline can support a visual GLB plus a validated collision mesh and metadata. The road collision mesh and visual road mesh must share a versioned asset manifest and alignment checks.

### 4.5 Rendering and camera system

Three.js owns presentation only:
- Create and dispose of the renderer, scene, lights, environment, track visuals, kart meshes, and wheel meshes.
- Read previous/current simulation snapshots and interpolate chassis and wheel presentation transforms.
- Apply steering and wheel spin to visual nodes using snapshot data.
- Position the first-person camera from a cockpit/driver-eye transform attached to the kart's interpolated pose.
- Add presentation-only camera effects such as restrained vibration, smoothing, and FOV response. These must never feed back into physics.
- Render track visuals using the same track asset version as the physical world.

The renderer may keep references to Three.js objects, but not to mutable vehicle dynamics objects or Rapier bodies. A rendering adapter translates typed snapshots into scene transforms.

### 4.6 Input and UI systems

The browser input layer normalizes keyboard and gamepad state into a small command: steering [-1, 1], throttle [0, 1], brake [0, 1], and optional auxiliary controls. Device-specific logic stays outside simulation.

React owns:
- Main menu and kart/track selection.
- Practice and time-trial setup.
- Pause and session lifecycle controls.
- HUD layout and accessible controls.
- Display of session state, lap times, driving metrics, and warnings.

React must not render at the physics tick rate. Keep high-frequency snapshots in a mutable adapter or external snapshot source, and expose a throttled immutable HUD view through React's useSyncExternalStore (or an equivalently small adapter). A 10–20 Hz HUD update is a sensible starting point; camera and wheel visual transforms can still update every render frame.

Practice and time-trial rules live in a session layer. Lap detection and timing should be driven by simulation/track gate crossings, not by UI timers.

## 5. Physics-to-renderer and physics-to-HUD communication

The one-way data flow is:

    Keyboard / Gamepad
          │ normalized InputCommand
          ▼
    Web Simulation Adapter
          │ command latched at tick boundary
          ▼
    simulation fixed-step coordinator
          │ Rapier + vehicle + track systems
          ├──────────────────┐
          ▼                  ▼
    Previous/current      Immutable telemetry
    simulation snapshots      snapshot
          │                  │
          ▼                  ▼
    Three.js interpolation  HUD snapshot adapter
          │                  │
          ▼                  ▼
    Canvas render           React subscription

The physics tick produces a completed SimulationSnapshot. It contains the chassis pose, per-wheel presentation poses, and immutable telemetry for the same simulation tick. The coordinator retains the previous and current snapshots.

The renderer receives an interpolation alpha and derives presentation-only transforms between those two snapshots. Position is lerped; orientation is slerped. Wheel spin angles should use wrapped-angle-safe interpolation.

The HUD adapter reads the newest completed telemetry snapshot and publishes a lower-rate view. It should avoid allocating large objects on every physics tick. A ring buffer or reusable snapshot storage can be introduced if profiling shows allocation pressure.

This protocol also creates a future worker boundary: commands can be sent to a worker and snapshots returned without changing React or Three.js contracts. Worker migration is not part of the first implementation.

## 6. Target project structure

The following is the intended structure as modules are introduced. This architecture stage creates the core contracts under packages/simulation; the remaining directories are a roadmap, not empty placeholder implementations.

    .
    ├── apps/
    │   └── web/
    │       ├── index.html
    │       └── src/
    │           ├── app/                 # React bootstrap and route/session shell
    │           ├── input/               # Keyboard and gamepad adapters
    │           ├── integration/         # simulation lifecycle and snapshot adapters
    │           ├── rendering/
    │           │   ├── scene/           # Three.js scene setup and render loop
    │           │   ├── camera/          # First-person cockpit camera
    │           │   ├── vehicles/        # Kart and wheel visual bindings
    │           │   └── tracks/          # Track meshes, environment, materials
    │           ├── ui/
    │           │   ├── hud/
    │           │   ├── menus/
    │           │   └── session/
    │           └── assets/              # UI-only assets and asset manifests
    ├── packages/
    │   └── simulation/
    │       ├── src/
    │       │   ├── contracts/           # Public data contracts (created now)
    │       │   ├── clock/               # Fixed-step accumulator and scheduler
    │       │   ├── physics/             # Rapier world and contact-query adapter
    │       │   ├── vehicle/
    │       │   │   ├── steering/        # Ackermann geometry
    │       │   │   ├── wheels/          # Wheel state and contact kinematics
    │       │   │   ├── tyres/           # Tyre forces and thermal model
    │       │   │   └── powertrain/      # Engine, clutch, gearbox, axle
    │       │   ├── tracks/              # Track validation, projection, surfaces
    │       │   ├── telemetry/           # Snapshot production and session metrics
    │       │   └── index.ts             # Deliberate public API
    │       └── tests/
    │           ├── unit/
    │           └── integration/
    ├── public/
    │   └── assets/                      # Shared track and kart runtime assets
    ├── docs/
    ├── .github/
    │   └── workflows/                   # Local/GitHub Actions checks only
    ├── ARCHITECTURE.md
    ├── README.md
    ├── package.json                     # Workspace scripts and package manager
    ├── tsconfig.base.json
    └── vitest.workspace.ts

Keep the public contracts small and stable. Internal modules should not all be re-exported from the package root.

## 7. TypeScript contracts

The initial contract files live in packages/simulation/src/contracts. They define data exchanged between systems, not physics algorithms. Distances are meters, time is seconds, angles are radians, angular speed is radians/second, forces are newtons, torque is newton-meters, and temperatures are Celsius unless a field states otherwise. The world coordinate system is right-handed with Y up.

The contracts are intentionally data-only. Runtime validation of imported kart and track definitions should be added when loaders are implemented.

- primitives.ts defines vector, quaternion, pose, and wheel-corner shapes.
- vehicle.ts defines kart dimensions, steering, wheel/tyre, engine, and transmission configuration.
- track.ts defines track centerline, surface, timing gate, sector, and spawn data.
- telemetry.ts defines normalized input, per-wheel telemetry, vehicle telemetry, and render snapshots.

## 8. Testing and quality strategy

Vitest is the test runner. The majority of simulation tests should be pure Node-compatible tests and must not require a browser or WebGL.

Planned test groups:
- **Math and steering:** left/right Ackermann angles, straight-ahead limits, turn-direction symmetry, and geometry edge cases.
- **Tyres:** force sign, low-slip behavior, peak/combined-slip limits, load sensitivity, and temperature-dependent grip.
- **Thermal model:** heating under slip, cooling without slip, and stable integration across fixed timesteps.
- **Powertrain:** torque-curve lookup, RPM limits, clutch engagement, gear-ratio behavior, and axle torque conservation.
- **Physics integration:** fixed-step stability, contact query behavior, chassis response, and collision handling.
- **Tracks:** malformed data rejection, surface lookup, track projection, timing gate direction, and sector crossing.
- **Session timing:** lap completion, invalid/reverse crossings, and best/last lap bookkeeping.
- **Regression scenarios:** deterministic inputs and fixed configurations with bounded tolerances for speed, yaw response, braking distance, and lap-time behavior.

Use unit tests for individual equations and integration tests for a complete kart/world tick. Avoid exact floating-point equality for physics outputs; assert physically meaningful tolerances. Add benchmark scenarios before optimizing.

The eventual GitHub Actions workflow should install dependencies from the committed lockfile and run type checking, Vitest, and a production build. The same commands must be runnable locally. There must be no Vercel actions, secrets, APIs, deployment previews, or verification steps.

## 9. Incremental development roadmap

### Stage 0 — Architecture baseline (this change)
- Inspect the repository and record its starting state.
- Establish package boundaries and the target folder layout.
- Define vehicle, track, input, and telemetry contracts.
- Record fixed-step, interpolation, and system communication decisions.

### Stage 1 — Workspace and application shell (implemented)
- Add npm workspace/package manifests, TypeScript configuration, Vite React entry point, and Vitest configuration.
- Add the web shell and an empty Three.js scene lifecycle.
- Add local scripts and GitHub Actions for typecheck, tests, and build.
- Keep simulation importable and free of React/Three.js dependencies.

### Stage 2 — Deterministic simulation foundation (implemented in project Stage 3)
- Initialize Rapier and create a fixed-step world coordinator.
- Add the chassis body, track ground collision, input latching, and snapshot production.
- Test timestep behavior and basic collision integration before adding tyre complexity.

### Stage 3 — Vehicle kinematics and four-wheel dynamics (implemented in this change)
- Add wheel contact queries and four separate wheel states.
- Implement and test Ackermann steering geometry.
- Add per-wheel slip kinematics and a brush/Fiala tyre force model.
- Apply tyre forces at contact points and validate braking/cornering behavior.

### Stage 4 — Engine and drivetrain (powertrain implemented; tyre thermal behavior deferred)
- [x] Implement crankshaft angular speed, rotational inertia, interpolated torque curves, throttle torque, idle control, engine drag, engine braking and a hysteretic rev limiter.
- [x] Implement centrifugal and manual clutches, clutch slip/torque capacity, fixed single-speed and sequential gearboxes, final drive and shift input.
- [x] Couple the two rear driven wheels through one locked live-axle angular state and distribute drivetrain torque equally.
- [x] Add rental four-stroke, 2-stroke sprint and 125cc shifter data presets with explicitly uncalibrated example curves/ratios.
- [x] Publish actual powertrain telemetry and add pure/integration regression tests.
- [ ] Implement independent tyre temperature evolution and temperature/grip coupling in a later stage.

### Stage 5 — Kart definitions and selection
- Add validated kart configuration loading and at least two meaningfully distinct kart setups.
- Tune mass, geometry, tyre, engine, and gearing from documented configuration data rather than conditionals in physics code.

### Stage 6 — Track pipeline
- Implement versioned track definitions, geometry sampling, collision generation, material lookup, spawn points, sectors, and timing gates.
- Add a first test circuit and a second track with meaningfully different geometry/surface characteristics.
- Verify render/physics alignment.

### Stage 7 — Rendering and driving camera
- Bind simulation snapshots to Three.js kart and wheel visuals.
- Implement the first-person cockpit camera and presentation effects.
- Validate high-refresh rendering against fixed-rate simulation.

### Stage 8 — HUD and session modes
- Add the minimal racing HUD and responsive menus.
- Implement Practice and Time Trial session rules, lap timing, sectors, pause/reset, and best-lap persistence.
- Ensure React updates are decoupled from the physics tick.

### Stage 9 — Calibration, performance, and release readiness
- Tune vehicle and tyre parameters against reference measurements.
- Add regression scenarios for representative tracks and kart setups.
- Profile long sessions, memory, physics cost, and rendering cost.
- Consider worker execution only if measured main-thread pressure warrants it.

## 10. Architecture decisions

| Decision | Rationale |
|---|---|
| Separate simulation package | Enforces independence from React and Three.js and keeps physics unit-testable. |
| Rapier as rigid-body/collision foundation | Provides robust integration and queries while custom kart behavior remains explicit. |
| Custom per-wheel tyre forces | Necessary for individual slip, load, temperature, and combined-force behavior. |
| 120 Hz fixed timestep | A clear initial simulation frequency independent of display refresh; validate with stability tests and performance profiling. |
| Snapshot interpolation | Smooth display-rate rendering without changing authoritative physics state. |
| Single source for track geometry | Keeps visuals, collision, surface grip, and timing aligned. |
| Typed, data-driven kart/track definitions | Makes vehicle and track selection scalable without embedding tuning values in algorithms. |
| React subscribes to reduced-rate telemetry | Prevents UI reconciliation from running at physics frequency. |
| Single-threaded first implementation | Simplifies determinism and debugging; preserve a worker-ready message boundary for later. |
| Local and GitHub Actions validation only | Honors the repository's explicit Vercel restriction. |

## 11. Original architecture-baseline scope

The original Stage 1 architecture change added documentation and compile-time data contracts only. At that point it did not create a running game, physics approximation, demo track, placeholder vehicle, UI, installed dependencies, or deployment configuration. The workspace, React application shell, and deterministic simulation foundation are implemented in later stages documented below.


## 12. Stage 2 workspace implementation

The workspace bootstrap introduces the runtime package as `@letsgokarting/simulation` under `packages/simulation`, following the frontend/simulation boundary in this document. The earlier design label `sim-core` is superseded by this package name and path.

The package exports typed vehicle, track, input, telemetry, and render contracts plus a versioned `SimulationPort` protocol. It has no React, DOM, Three.js, or UI dependencies. Rapier is declared as a simulation-package dependency for the future physics implementation, but is not initialized or used in this stage.

The `apps/web` workspace contains the React shell, navigation state, rendering placeholder, and a frontend-facing type-only integration boundary. No renderer or simulation runtime is implemented yet. The workspace also includes strict TypeScript project references, Vitest projects for Node and jsdom tests, ESLint, Prettier, and GitHub Actions CI.

This stage deliberately adds no vehicle dynamics, tyre forces, steering calculations, track physics, or fake simulation implementation.


## 13. Stage 3 deterministic simulation foundation

The deterministic foundation is implemented in `packages/simulation`. The `SimulationPort` contract now requires `advanceFrame(frameDeltaSeconds)` and `reset()`, so `SIMULATION_PROTOCOL_VERSION` is incremented from 1 to 2. The web package receives only typed immutable snapshots; Rapier `World` and `RigidBody` instances remain private.

### Rapier lifecycle and world

- The `DeterministicSimulation` constructor is private and guarded by a module-scoped token. Callers use the asynchronous `createDeterministicSimulation()` or `DeterministicSimulation.create()` factory; both await `initializeRapier()` before constructing the world.
- `initializeRapier()` awaits `RAPIER.init()` from the installed `@dimforge/rapier3d-compat` package. A shared module-level promise makes concurrent calls share initialization; a rejected initialization clears the promise so a later attempt can retry.
- A world is created only after initialization. Gravity is `{ x: 0, y: -9.81, z: 0 }`.
- The world timestep is assigned once from the canonical JavaScript constant `1 / 120` seconds. Every call to `World.step()` is made without a variable timestep argument. Rapier's WASM integration parameter is stored as a 32-bit float, so its `world.timestep` readback is `0.008333333767950535`; diagnostics expose both the exact coordinator constant and Rapier's rounded readback. This is a fixed timestep with a constant f32 representation, not a per-frame variable step.
- The ground is a fixed rigid body with a cuboid collider; the initial chassis is a dynamic rigid body with a cuboid collider. Collider density supplies the initial chassis mass properties.
- `reset()` frees the old Rapier world and recreates the ground and chassis, returning tick/time/input/accumulator state to their initial values.
- `dispose()` calls `World.free()` once, clears subscriptions and the latest snapshot, and prevents future input, reset, subscription, or stepping calls.

### Fixed-step and overload policy

`FixedStepCoordinator` is pure TypeScript and owns the frame-time accumulator. It defaults to a 0.25 second maximum accepted frame delta and an 8-step per-frame work budget. The fixed physics timestep is not configurable and remains exactly `1 / 120` second.

Frame time above the maximum is deliberately clamped and reported as `clampedFrameDeltaSeconds` and `totalClampedTimeSeconds`. Reaching the per-frame step budget does **not** subtract any remaining full steps: they stay in `accumulatorSeconds`, are counted by `pendingStepCount`, and set `overloaded` to true. A later call with a zero frame delta can drain this retained backlog. The clock subtracts a step only after the physics callback succeeds.

### Input and immutable snapshots

`setInput` validates finite input, clamps the normalized ranges, and stores an immutable defensive copy as the pending command. The coordinator latches it immediately before each Rapier step. The snapshot for that completed step includes that latched command. This stage does not apply steering, throttle, or brake forces.

A completed `SimulationSnapshot` contains:
- Tick and `tick * (1 / 120)` simulation time.
- Immutable chassis position and quaternion rotation.
- Immutable world-space linear and angular velocity.
- Immutable world-space acceleration calculated from the linear-velocity change across that fixed step.
- The normalized input command latched at the start of that tick.

Per-wheel render poses and wheel-dynamics snapshots are implemented in Section 14. Engine, gearbox, and tyre-temperature telemetry remain absent until their dedicated systems are implemented.

### Testing scope and limitations

Vitest covers runtime initialization, gravity, ground collision, fixed-step accumulation, multi-step frames, same-runtime repeatability, snapshot timing/immutability, input latching, overload visibility, reset, disposal, and subscriber isolation. Repeatability is intentionally scoped to identical initial state and inputs in the same runtime; the installed non-deterministic compatibility build does not promise bit-identical results across different hardware or runtimes.

The cuboid chassis and flat ground remain a temporary integration surface rather than a completed circuit. The vehicle kinematics and four-wheel tyre-force foundation is documented in Section 14. Powertrain, tyre-temperature evolution, suspension, track geometry/collision, cross-platform bit-identical execution, rendering interpolation, worker execution, and browser visibility/pause integration remain out of scope.


## 14. Vehicle kinematics and four-wheel dynamics foundation

This stage adds the first wheel/tyre force layer to the deterministic Rapier chassis. It reuses the existing `KartDefinition`, `SteeringDefinition`, `WheelDefinition`, `TyreDefinition`, `WheelSet`, `InputCommand` and `SimulationSnapshot` contracts. The baseline kart is configuration data only; callers may supply another compatible `KartDefinition` to the asynchronous simulation factory. Powertrain data is optional until the powertrain stage.

### Coordinates and force signs

- Chassis-local axes are right-handed: +X right, +Y up, -Z forward.
- Positive normalized steering means a left turn. Front-left is inside for left turns; front-right is inside for right turns.
- Positive wheel longitudinal velocity is along wheel-forward. Positive slip ratio means tyre peripheral speed exceeds road speed (traction); braking slip is negative.
- Positive lateral velocity is toward wheel-right. Positive slip angle yields a restoring negative lateral tyre force.
- Contact force vectors are expressed in world coordinates and applied to the chassis at the measured world contact point.

### Ackermann and wheel kinematics

- The pure Ackermann function maps normalized steering to a bounded center road-wheel angle, computes ideal inside/outside angles, and blends with parallel steering using `ackermannFactor` (1 = ideal Ackermann, 0 = parallel).
- Four independent wheel states follow the existing corner-keyed `WheelSet`. Each wheel uses its own configured hub transform, tyre radius/width, steering eligibility, angular speed and spin angle.
- Hub velocity is `v + ω × r`. The chassis orientation and per-wheel steering angle transform wheel-forward and wheel-right; when a contact normal is available, the wheel axes are projected into its tangent plane.
- Longitudinal slip ratio uses the difference between wheel peripheral speed and wheel-point longitudinal speed. Slip angle uses the lateral/longitudinal wheel-point velocity. Both use a 0.5 m/s denominator floor to avoid low-speed singularities.

### Contact, load transfer and force application

1. Every wheel casts a separate Rapier ray from its configured hub along chassis-down for its configured tyre radius plus a 5 mm query tolerance. The baseline chassis spawns with the wheel hubs within 4 mm of the actual ground contact plane; custom hub positions can still leave individual wheels airborne. The query excludes the chassis rigid body. A miss is recorded as airborne with null contact point/normal, zero normal load and zero tyre force.
2. Normal loads use the configured center-of-mass projection between actual hub coordinates plus quasi-static longitudinal `m·a·h / wheelbase` and lateral load transfer split across the front and rear axle tracks. Acceleration is sampled from the previous completed fixed tick so the load calculation has no same-tick algebraic dependency. Contacting wheels share the positive support demand; airborne corners remain exactly zero. This is a rigid-chassis approximation, not independent suspension or chassis-roll simulation.
3. The tyre module calculates each wheel's longitudinal and lateral forces independently. Surface grip defaults to the configured peak coefficient on the temporary ground; track surface lookup is not implemented yet.
4. The resultant tyre force is constrained by a friction circle `hypot(Fx, Fy) <= μ·Fz`. Normal and tyre force vectors are applied at each wheel's actual world contact point with Rapier `RigidBody.addForceAtPoint`, preserving each contact's moment arm. Rapier then integrates the chassis with the unchanged 1/120-second timestep.
5. Wheel angular speed integrates tyre reaction torque and service-brake torque at the fixed timestep. Kart definitions with a powertrain also integrate engine, clutch, transmission and locked rear-axle torque as described in Section 15; the no-powertrain baseline continues to have no drive torque.

### Tyre model and limitations

The pure Fiala/brush approximation uses the existing longitudinal stiffness, cornering stiffness, peak friction coefficient, rolling resistance and wheel normal load. Longitudinal force uses a stiffness-based smooth saturation; lateral force follows the cubic Fiala brush relation up to its saturation region. A final friction-circle projection enforces the combined grip limit. Zero normal load produces zero tyre force, and extreme slip inputs are bounded for numerical safety.

The existing tyre temperature configuration is retained but no temperature state is integrated or published. Snapshots include deeply frozen per-wheel render poses and wheel-dynamics records with contact, point velocity, resolved wheel velocities, slip, normal load, forces, steering, wheel spin, drive torque and configured tyre dimensions. Powertrain telemetry appears only for definitions that actually configure a powertrain; tyre temperature remains absent.

The baseline coefficients and load-transfer model are starting assumptions rather than a calibrated real-world kart setup. Suspension travel, chassis roll, tyre transient relaxation, camber thrust, powertrain calibration, tyre thermal evolution and kart camera-follow/rendering remain future work. Canonical track surfaces are now applied at wheel contact using per-collider coefficients.


## 15. Engine, clutch, transmission and locked rear axle

The powertrain is implemented as framework-independent code under `packages/simulation/src/vehicle/powertrain` and advances only from the existing 120 Hz fixed tick. The existing `EngineDefinition`, `TransmissionDefinition`, `PowertrainDefinition`, `WheelDefinition` and `KartDefinition` contracts are reused and extended additively. `SimulationPort` remains unchanged and the protocol stays at version 2: gear-shift and clutch members on `InputCommand`, engine telemetry on `SimulationSnapshot`, and new configuration fields are optional for existing callers.

### Engine state and torque

- Engine speed is stored as crankshaft angular velocity (rad/s). RPM is derived from that integrated state; it is never assigned from vehicle speed.
- Full-load crankshaft torque is read from the configured torque curve using linear interpolation between strictly ordered points and endpoint clamping. Throttle scales that torque.
- Crankshaft acceleration is the net torque divided by configured rotational inertia. Net torque includes combustion, a low-speed idle governor, parasitic drag, and throttle-closed engine braking.
- The rev limiter cuts positive combustion torque at maximum RPM and releases below the limit using configured hysteresis. If the drivetrain mechanically back-drives the engine, overrun RPM can exceed the limiter threshold; the limiter does not erase that mechanical coupling.
- Engine state is initialized at its configured idle RPM. There is no starter motor, ignition switch, or restart animation in this stage.

### Clutch and transmission

- `clutchType: "centrifugal"` uses a smooth engagement ramp between `clutchEngagementRpm` and `clutchFullEngagementRpm`. Rental and sprint single-speed presets use this type.
- `clutchType: "manual"` interprets optional `InputCommand.clutch` as a normalized pedal: 0 is engaged and 1 is fully disengaged. A sequential shift is accepted on a rising-edge up/down command only while the clutch input is at least 0.5.
- Clutch torque opposes relative speed between the crankshaft and gearbox input. The one-step coupled-inertia solution is limited by configured clutch capacity; transmitted torque is then multiplied by the selected gear ratio, final drive and driveline efficiency.
- A single-speed transmission has exactly one fixed forward ratio and remains in gear 1. Its telemetry explicitly sets `gearIndicatorVisible: false`.
- A sequential gearbox uses the configured ordered forward ratios. Gear 0 is neutral and gears 1..N are forward; shift requests are edge-triggered and clamped to these limits. Its telemetry exposes gear count and `gearIndicatorVisible: true`.

### Solid rear axle

- When the configured transmission is a `locked-live-axle`, the rear-left and rear-right wheels share one angular velocity and spin phase. Their individual tyre contact, normal load, slip and tyre reaction torque remain separate.
- The axle integrates the sum of the two tyre reaction torques, total rear brake torque and transmitted drivetrain torque against the combined rear wheel rotational inertia.
- Engine/gearbox output torque is split equally between the two rear wheel telemetry records. This is a solid axle, not an open differential; no independent left/right speed is calculated.
- Front wheel rotational states remain independent.

### Configurations and telemetry

`KART_CONFIGURATIONS` exports three typed, data-driven presets: rental 4-stroke (single-speed/centrifugal clutch), 2-stroke sprint (single-speed/centrifugal clutch), and 125cc shifter (six-speed sequential/manual clutch). Their torque points, inertias, engagement RPM values and ratios are example starting assumptions, not manufacturer specifications or measured calibrations.

A snapshot contains `powertrain` telemetry only when its kart definition supplies a powertrain. It reports integrated engine RPM, net crankshaft torque, throttle, current gear, forward gear count, signed clutch slip RPM, clutch and axle torque, clutch-engagement state, engine state, transmission type and gear-indicator visibility. A chassis-only kart has no engine telemetry object. No tyre temperatures or thermal grip values are produced.

### Model boundaries and calibration

The clutch is an idealized capacity-limited torsional coupling solved once per fixed step; this stage does not model clutch heat/wear, dog-ring impact, shift-cut electronics, chain elasticity/lash, starter/ignition, or a measured engine map. The locked rear axle uses the configured tyre rotational inertias and per-wheel contact reaction torques; it is not a differential or independent suspension. Preset values require comparison with measured engine dynamometer curves, gear ratios and track data before claiming manufacturer-level fidelity. Kart-selection UI, tyre thermal evolution, AI opponents, engine animations, race sessions, lap timing and the Three.js kart renderer remain unimplemented. Track rendering and collider adapters are now available as described in Section 17.


## 16. Track definitions, canonical geometry and queries

The existing TrackDefinition, TrackControlPoint, TrackSurfaceDefinition, TrackGateDefinition, TrackSectorDefinition and TrackSpawnDefinition contracts are the only track data model. They are extended additively with an optional semantic surfaceType; physical behavior continues to come from the configured grip, rolling-resistance, roughness and reference-temperature coefficients. No competing track schema was introduced.

### Validation

validateTrackDefinition returns immutable path-specific errors and warnings. It validates non-empty track/surface IDs, version and coordinate-system tags, target sample spacing (0.25–5 m), at least four ordered control points, finite centreline positions, positive left/right widths, elevation limits and adjacent grade, banking limits, valid surface references and physical coefficient ranges. It also checks the implicit closing segment, tangent continuity at the seam, repeated adjacent control points, and non-adjacent near-level XZ spline intersections. Crossings separated vertically by at least 1.25 m are treated as grade-separated and are allowed.

Start/finish and sector gates must have unique IDs, finite endpoints, adequate span, a midpoint near the centreline, a forward normal aligned with the racing direction, and an endpoint axis that crosses the road rather than running along it. Spawn slots must have unique IDs, finite positions, non-zero finite quaternions, forward headings, and positions inside the local road boundary/elevation allowance. validateTrackCatalogue enforces track ID uniqueness across a set; assertValidTrackDefinition throws TrackValidationError and retains all issues for callers that require fail-fast behavior.

### Spline sampling and reference frames

The geometry system is pure TypeScript under packages/simulation/src/track. A closed centripetal Catmull-Rom/Hermite spline interpolates the 3D centreline and smooths width/banking without scalar overshoot. The circuit is implicitly closed from the final control point to point zero; callers do not repeat the first point at the end. A deterministic dense lookup is accumulated into arc length, then binary-searched to resample at constant spacing. The final spacing is length / ceil(length / requestedSpacing) and therefore never exceeds the configured spacing.

Tangents are calculated from periodic neighbouring samples. A parallel-transport frame moves laterally from sample to sample using the minimal rotation between successive tangents, avoiding Frenet-frame flips through straight sections and corners. The residual roll accumulated after one complete loop is distributed around the circuit, closing the lateral frame at the start/finish seam. Banking rotates the lateral and surface-normal axes around the forward tangent; variable left and right widths are then applied independently to construct the road boundaries.

### Canonical immutable geometry

 generateTrackGeometry first validates the definition and returns a deeply frozen TrackGeometry containing track identity/version/length/spacing; ordered centreline samples with cumulative distance, world position, tangent, banked surface normal, lateral axis, banking, left/right/total width and surface ID; left/right edges; interleaved left/right road vertices; per-vertex normals; triangle-list indices including the closing seam; and an immutable surface lookup.

This format contains no React, browser globals, Three.js, Rapier handles, or runtime-specific buffers. The web renderer converts these canonical vectors and indices to GPU buffers; the simulation's Rapier adapter derives surface-grouped road trimeshes from the same exact vertices and canonical triangle index subsets. Neither adapter independently resamples or redefines the road.

### Surfaces and queries

The surface lookup resolves a sample's surface ID to its immutable TrackSurfaceDefinition, exposing grip scale, rolling resistance scale, roughness scale and reference temperature. surfaceType is optional descriptive metadata (asphalt, painted, concrete, gravel, grass or custom); no coefficient is inferred from the type and no tyre-force formula is modified by this feature.

The query API includes sampleTrackAtDistance, findNearestTrackSegments, projectPositionOntoTrack, calculateLongitudinalTrackDistance, calculateLateralOffset, isWithinTrackBoundaries, resolveSurfaceAtProjection and resolveSurfaceAtPosition. All consume generated canonical geometry. Distance sampling wraps around the closed loop; longitudinal distance is positive and forward modulo the circuit length; lateral offset is positive to the right and negative to the left.

### Original authored catalogue

TRACK_CATALOGUE includes three fictional, hand-authored layouts with distinct corner sequences, explicit straights, braking zones, width changes, gates and grid rows:

| Circuit | Approx. length | Target spacing | Grid slots | Layout intent |
| --- | ---: | ---: | ---: | --- |
| Club Circuit | 272 m | 0.75 m | 8 | Mid-length club layout with a flowing double-apex and compact hairpin. |
| Grand Circuit | 543 m | 0.90 m | 12 | Extended circuit with a long straight, sweepers, downhill zone and elevation profile. |
| Technical Circuit | 177 m | 0.50 m | 8 | Compact sequence of linked corners, short transitions and low-speed rotation. |

Surfaces include asphalt, painted kerb and concrete apron examples. Track layouts and their dimensions are original simulation data, not replicas or scans of existing tracks. These coefficient and geometry values are plausible authored starting points, not surveyed or physically calibrated facility data.

### Limitations and next integration boundary

The current geometry is a closed road ribbon, not a complete venue: barriers, terrain, runoff, pit buildings, decals, scenery, and independent curb geometry are absent. Self-intersection checking tests the sampled centreline in XZ and allows grade-separated crossings; it does not yet perform a complete road-corridor polygon overlap analysis. Nearest-segment projection currently scans canonical samples linearly and can be accelerated with a spatial index if needed. Track surfaces are resolved from the wheel-query collider and their grip and rolling-resistance coefficients are passed into the tyre force calculation. Track colliders and a Three.js track renderer are implemented; kart models, lap timing and race-session behavior remain deferred.


## 17. Three.js track renderer, Rapier collision and surface integration

This stage adds separate adapters around the canonical `TrackGeometry`. The simulation package continues to own the track contracts, spline generation, environment feature placement, wheel contact and vehicle forces. Three.js is referenced only by `apps/web`; Rapier colliders are created only inside the simulation package. The two adapters do not call each other and do not create parallel approximations of the road.

### Data-driven environment features

`TrackDefinition.environment` is optional so existing authored definitions and callers remain valid. It provides grass/runoff extents, the surface IDs used by those strips, and an ordered list of feature definitions. Features are located by normalized circuit-distance intervals and side (`left`, `right`, or `both`), then specify the offset from the canonical edge, transverse width, height and longitudinal segment spacing. Supported feature kinds are kerbs, safety barriers, tyre barriers and trackside objects. Marshal posts, light poles and direction signs are represented as trackside object types. Validation checks unique feature IDs, supported kinds/sides, normalized intervals, positive dimensions/spacing and all referenced surface IDs.

`generateTrackEnvironmentGeometry` is pure TypeScript. It consumes `TrackGeometry` samples to build runoff, grass and raised kerb strips and oriented barrier/object segments. Its output is deterministic and independent of rendering or physics runtimes. The same feature output is used by both adapters so positions cannot drift between visuals and colliders.

### Three.js renderer boundary

`apps/web/src/rendering/track-renderer.ts` creates one continuous `BufferGeometry` road mesh. Its position attribute is exactly the canonical road vertex list, its normals are the canonical road normals, and its index buffer is exactly the canonical triangle list. Consecutive segment groups select separate surface materials from `TrackSurfaceDefinition`; no road resampling or index regeneration occurs. Separate geometry renders the environment strips and markings. Kerbs use alternating red/white vertex colors; the start/finish line uses a checker stripe and sector gates receive distinct markings. Repeated barriers, tyre stacks and basic trackside objects are instanced from authored feature segments.

The track scene includes standard physical road/surface materials, grass and gravel runoff materials, ambient/hemisphere/directional lighting and shadow casting. `TrackSceneRegistry` owns root scene groups by track ID and rejects duplicate registration. Unload removes the root and disposes every owned `BufferGeometry` and `Material`; it does not dispose caller-owned renderers, cameras or the surrounding scene. `TrackViewport` demonstrates the adapter with the Club Circuit and orbit controls, but does not implement the full application menu or kart model rendering.

### Rapier collision boundary

`packages/simulation/src/track/rapier-colliders.ts` creates a single fixed rigid body per loaded circuit. Road trimeshes are grouped by contacted surface ID, but all groups use the same full canonical road vertex buffer and exact canonical triangle index entries for the corresponding sample segments. Configured runoff strips and raised kerb strips produce separate wheel-queryable surface colliders. Barriers, tyre barriers and physical trackside objects become oriented static cuboids from the feature-generator positions. Repeated barrier segments overlap by one canonical sample interval, preventing sampling-quantization gaps between adjacent collision proxies.

Collision groups intentionally separate tyre support from chassis-body collision. Road and runoff surfaces are query-only for the chassis because the existing per-wheel tyre model supplies the normal and friction forces; allowing the chassis box to collide with the entire road would double-count support. Kerbs and barriers have reciprocal collision masks with the kart chassis, so they remain physical obstacles. Wheel queries cast against the registered road/runoff/kerb colliders and retain the exact surface definition associated with the nearest hit. On loaded circuits, the query range includes a bounded 30 mm pneumatic-tyre compliance envelope beyond nominal tyre radius to maintain support through small chassis pitch/roll transients; contact points and normals remain the exact Rapier surface hit. The temporary fallback ground retains its original tighter ray range.

### Contact material integration

`queryWheelContact` now returns both the contact point/normal and its `TrackSurfaceDefinition`. For each contacting wheel, the Fiala tyre model receives `surfaceGripScale = surface.gripScale` and `rollingResistanceCoefficient = tyre.rollingResistanceCoefficient * surface.rollingResistanceScale`. The contacted surface ID and grip/rolling-resistance/roughness scales are copied to immutable wheel dynamics telemetry. The fallback ground uses a neutral concrete-like surface definition so the pre-track integration environment continues to behave as before. Roughness is exposed to future transient tyre effects but is not yet a vibration model.

### Track lifecycle

A `trackDefinition` can be supplied when creating `DeterministicSimulation`; geometry is generated and static colliders are registered as part of world creation. `loadTrack` and `unloadTrack` allow explicit changes after construction. Only one track can be loaded at a time: a duplicate/second registration is rejected. Unloading removes the track's fixed rigid body (and every attached collider), clears wheel-query surface references and restores the temporary integration ground. Reset recreates the currently configured track; dispose frees the entire world and all track colliders. `getTrackGeometry` returns immutable canonical data for the separate renderer adapter. The Three.js `TrackSceneRegistry` independently handles GPU resources and scene membership.

### Validation coverage and limitations

Track tests verify the road vertex/index identity consumed by the Rapier adapter, surface-group index accounting, collider registration/removal, duplicate-load protection, wheel ray contact on a generated circuit, material coefficient propagation, and powered kart support while driving. Renderer tests verify canonical position/normal/index parity, surface grouping, environment feature presence, duplicate registration and GPU-resource disposal. Existing wheel, vehicle and powertrain integration tests remain in the same CI run.

The road remains a triangulated closed ribbon. Terrain, physical grass, runoff outside explicitly configured wheel-support strips, guardrail end caps, continuous rail bending, pit buildings and high-detail scenery are not generated. Barriers and trackside objects use repeated oriented cuboids, and kerbs use raised surface meshes; these are useful collision proxies rather than certified safety structures. The track renderer currently previews the Club Circuit, not a full track-selection UI. Shadow casting is enabled, but per-device shadow-map tuning, reflection probes, weather, sky simulation, kart visual assets, AI, lap timing and race sessions remain deferred. No WebGL work is performed by the simulation package, and no Rapier handle crosses into the renderer.


## 18. Procedural kart rendering, driving cameras and browser input

### Runtime integration

The web app's `DrivingRuntime` creates a simulation through `createDeterministicSimulation`, passing one existing `KartDefinition` and the canonical Club Circuit `TrackDefinition`. The selected preset is one of `KART_CONFIGURATIONS.rentalFourStroke`, `sprintTwoStroke` or `shifter125`. The simulation package remains framework independent; the runtime owns only the `SimulationPort`, selected definitions, and the previous/current immutable snapshots.

For every fixed-step publication, the runtime advances its previous/current snapshot pair. Each render frame calls the normal `advanceFrame` scheduler and receives its interpolation alpha, then derives an interpolated presentation snapshot. Chassis position is linearly interpolated, chassis/wheel rotations use quaternion slerp, wheel spin uses shortest-path wrapped-angle interpolation, and wheel hub positions are interpolated independently. No interpolated value is sent back into Rapier or the simulation.

### Kart renderer

`apps/web/src/rendering/vehicle/kart-renderer.ts` creates procedural Three.js meshes from the supplied kart definition. It includes the chassis pan and frame rails, front bumper, rear bumper, nose fairing, side pods, seat, steering wheel/column, front steering links, rear axle, individual tyre/rim/hub assemblies and an engine representation when the definition has a powertrain. Wheel tyre radius and width come from each `WheelDefinition`; chassis proportions use `KartDimensions`. The renderer uses visual-only materials and does not add manufacturers' logos, paid assets or assumed performance specifications.

Each wheel assembly is placed from the corresponding snapshot `WheelRenderPose`. The wheel quaternion follows its snapshot orientation (including front road-wheel steering), and the wheel spin group follows the snapshot `spinAngleRad`. The steering rim follows the snapshot's latched steering input. The renderer does not calculate chassis movement, road-wheel angles, wheel spin, tyre force, suspension or drivetrain behaviour. It owns Three.js geometries/materials and disposes them on teardown.

### Driving cameras

`DrivingCameraController` is presentation-only. Cockpit mode attaches the camera to a driver-eye offset derived from the configured kart dimensions and keeps the nose, steering wheel and front wheel assemblies in the view. Chase mode follows behind and above the interpolated chassis pose and looks toward the kart. Both modes use smoothed position/orientation changes and expose a clamped adjustable FOV (55–90 degrees). Cockpit feedback is limited to a small deterministic engine/road vibration and a restrained brake-dependent pitch/FOV response. Camera output is never consumed by physics.

### Browser input boundary

`apps/web/src/input/driving-input.ts` owns keyboard event listeners and receives sampled Gamepad objects from the viewport animation loop. It converts device state to the normalized `InputCommand` contract and never imports Rapier or uses simulation internals.

Keyboard defaults:
- W / Up: throttle; S / Down: brake.
- A / Left: left steering; D / Right: right steering.
- R: reset the active simulation to the configured spawn.
- Shift: sequential upshift; Ctrl: sequential downshift.
- Space: clutch (the clutch binding is configurable in the adapter).

Standard Gamepad mapping:
- Axis 0: analogue steering with a configurable deadzone.
- Button 7 / right trigger: throttle; Button 6 / left trigger: brake.
- Button 0: clutch; Button 5 / right shoulder: upshift; Button 4 / left shoulder: downshift.

Shift commands are rising-edge requests. Device APIs and event listeners remain inside the web workspace; commands cross into the simulation only through `SimulationPort.setInput`.

### First playable viewport

`DrivingViewport` replaces the earlier static development viewport in the active Drive workspace. It creates the Three.js renderer, canonical Club Circuit scene group, procedural kart renderer, browser input adapter and driving camera controller. The frame loop pauses stepping while the page is hidden and uses the existing fixed-step coordinator when visible. The UI exposes cockpit/chase selection and FOV adjustment without adding a complete kart-selection menu or live HUD.

### Validation

Web tests cover all three kart model configurations, presence of procedural chassis/body/engine parts, four independent wheel assemblies, physics-authored wheel placement, steering input presentation, wheel rotation and GPU resource disposal. Additional tests cover interpolation, wrapped wheel spin, driver/chase camera placement, FOV limits and brake feedback, keyboard/Gamepad mappings, simulation runtime creation/reset/disposal and the selected kart definitions.

The simulation package and its physics source are unchanged. The new implementation consumes the existing protocol and public definitions. No tyre temperature, lap-time, AI, suspension or race-session values are added to simulation telemetry.


## 19. React frontend, runtime configuration and telemetry presentation

### Application and design system

The production React UI lives under `apps/web/src/app` and `apps/web/src/ui`. It follows the Stage 8 source-controlled prototype in `docs/design/prototype/`; the prototype is not embedded or loaded as an iframe. The web stylesheet imports the prototype's `tokens.css` and `components.css`, then implements responsive application-specific compositions and live simulator instrumentation.

The application shell provides Overview, Drive, Karts, Tracks, Garage, Telemetry, Results and Settings navigation. A dedicated pause overlay is entered from the active driving workspace. The complete screens are implemented as reusable React screen/components in `ui/screens/GameScreens.tsx`; the main navigation is an independently accessible component. Cards, controls and settings are semantic buttons/inputs with keyboard-visible focus states, selected states and compact responsive layouts.

### Catalogue-backed selection and runtime reconfiguration

Kart selection uses the exported `KART_CONFIGURATIONS` registry. The cards display definition-backed chassis mass, configured engine RPM ceiling, driven-wheel count, and gearbox type/count. Garage values—including chassis envelope, wheelbase, track width, maximum road-wheel angle, Ackermann factor, tyre dimensions/friction, engine configuration, clutch/transmission, gear ratios, final drive and rear axle—are read directly from the selected `KartDefinition`. Setup is read-only because the current simulation definitions do not expose a validated user tuning API.

Track selection uses the exported `TRACK_CATALOGUE` registry. Each SVG outline is generated from `generateTrackGeometry(trackDefinition).samples`, not from independent hand-authored map artwork. Length, generated sample spacing, authored width range, sector count, spawn count and surface catalogue are displayed from the canonical track data. When the selected kart or track key changes, the persistent `DrivingViewport` remounts its renderer/runtime boundary and calls `DrivingRuntime.create({ kartId, trackId })`. The runtime resolves the selected definition from the actual registries and constructs the corresponding deterministic simulation and track colliders. The selection itself therefore changes the vehicle and circuit used by the simulation, not just the visible card state.

### Persistent preferences and input/camera configuration

`useDrivingPreferences` stores validated camera mode, camera FOV, Gamepad steering deadzone and keyboard bindings in `localStorage` under `letsgokarting.driving-preferences.v1`. Values are normalized when loaded; unavailable or malformed storage falls back to safe defaults. Storage failures do not prevent startup.

The DrivingViewport observes those preferences and applies them directly to `DrivingCameraController` and `KeyboardGamepadInput.configure` without rebuilding the physics runtime. Keyboard bindings can be captured from focused controls. The existing input mapping remains in the browser adapter and sends the current `InputCommand` to `SimulationPort`. There is no audio subsystem yet, so audio preferences are clearly marked unavailable rather than showing inert mute/volume sliders.

### Live HUD and telemetry dashboard

`DrivingRuntime.subscribeTelemetry(listener, frequencyHz)` adds an opt-in, rate-limited presentation subscription. It defaults to 10 Hz (valid range is greater than 0 and no more than 60 Hz), while the simulation continues at its established fixed 120 Hz. It reports the latest immutable snapshot immediately and then only publishes when the subscriber's presentation interval has elapsed. The React HUD and telemetry screen use this subscription; neither causes React to render on every physics tick.

The HUD derives speed from the magnitude of `linearVelocityWorldMps` and converts m/s to km/h. RPM, net engine torque/state, gear and gear count are read from `snapshot.powertrain`; the gear panel is omitted unless `gearIndicatorVisible` is true. Throttle, brake and steering are the latched input values in the snapshot. Four wheel cells read `wheelDynamics` independently for FL/FR/RL/RR contact, normal load, longitudinal slip ratio and slip angle. Missing fields render as unavailable rather than being inferred.

The current simulation does not evolve tyre temperature and does not publish race-session lap timing. The HUD therefore uses the explicit `THERMAL MODEL PENDING` and `LAP TIMING UNAVAILABLE` states. The Results screen reports that no completed race session exists; it does not display fabricated lap times, positions or records. Audio is also unavailable until a browser audio subsystem is implemented.

### Pause, lifecycle and screen behaviour

The session viewport remains mounted while navigating between screens so a selected kart/track runtime is retained. Physics advances during Drive and the live Telemetry screen; it is suspended while viewing Overview, Karts, Tracks, Garage, Settings or the Pause overlay. Reset uses the existing `DrivingRuntime.reset()` method. Changing the selected kart or track unmounts the old viewport, unsubscribes/disposes the old runtime and creates a new one through the async simulation factory. The simulation package remains unaware of React, localStorage, keyboard events, Gamepad APIs or Three.js.

### Test coverage

Frontend tests cover the application shell and navigation, kart/track registry rendering and selection callbacks, actual runtime configuration changes, garage data binding, HUD speed/RPM/input/wheel data binding, conditional gear visibility, explicit unavailable thermal and race-timing states, keyboard/camera/deadzone settings, local preferences persistence, the pause flow, and responsive shell structure. Existing procedural kart renderer, snapshot interpolation, camera, input, track renderer/collision, simulation, vehicle, powertrain and track catalogue tests continue to run in the same Vitest suite.
