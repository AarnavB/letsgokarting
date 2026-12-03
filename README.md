# Let's Go Karting

A browser-based 3D go-kart racing simulator built with React, TypeScript, Vite, Three.js, Rapier 3D, and Vitest.

## Project status

The repository contains the architecture baseline, npm workspace and React application shell, deterministic Rapier foundation, four-wheel vehicle kinematics/tyre forces, and an engine/clutch/transmission/locked-axle layer. Three data-driven kart presets are available. The simulation advances all engine and wheel states at a fixed 120 Hz and publishes immutable per-wheel and optional powertrain snapshots. Tyre temperature evolution, suspension, kart-selection UI, track pipeline and kart renderer are not implemented.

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
│           ├── input/        # Future keyboard and gamepad adapters
│           ├── integration/  # Typed boundary to simulation package
│           ├── rendering/    # Future Three.js renderer and camera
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
│       │   └── protocol.ts   # Frontend/simulation protocol
│       └── tests/
│           ├── clock/        # Fixed-step unit tests
│           └── physics/      # Rapier integration tests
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
- Immutable snapshots include per-wheel drive torque and optional engine RPM, net torque, throttle, gear/count, clutch slip/torque, engine state, transmission type and gear-indicator visibility. No temperature telemetry is invented.
- The frontend/simulation protocol is version 2. `DeterministicSimulation` has a private constructor; use its asynchronous factory so Rapier initialization completes before a world is created.
- The simulation world uses gravity `(0, -9.81, 0)` and a constant `1 / 120` second scheduler timestep. Rapier WASM stores its timestep parameter in float32; diagnostics expose its rounded readback as well.
- `advanceFrame(frameDeltaSeconds)` accumulates wall-clock time. A per-frame step budget limits workload but does not discard pending physics steps. Clamped time and remaining overload are reported.
- Input is copied when submitted and latched immediately before a fixed physics tick. The chassis-only foundation records input but does not yet apply vehicle controls.
- Snapshots are immutable copies. They include tick, simulation time, chassis pose, linear and angular velocity, acceleration, and the input latched for that tick.
- Rapier handles and the mutable world never cross the package boundary. The renderer cannot mutate authoritative state.
- Three.js is installed in the web workspace. No renderer or WebGL context is created yet.
- No vehicle dynamics, tyre forces, steering, suspension, engine, gearbox, or track physics are implemented.

## Deterministic simulation foundation

The initial chassis is a simple dynamic cuboid with four independently queried wheel/tyre states above a temporary static ground cuboid. The wheel/tyre layer computes Ackermann steering, contact, slip, normal load and combined-limited Fiala forces. Optional powertrain definitions add engine, clutch, gearbox and solid rear-axle torque to that same rigid chassis. The ground remains an integration test surface, not a completed race circuit.

Default frame scheduling accepts at most 0.25 seconds from one rendered frame and executes at most 8 fixed physics steps in that call. Excess wall-clock time is reported as clamped. Any whole physics steps remaining after the per-frame budget are retained in the accumulator and reported as overload; a subsequent `advanceFrame(0)` can drain them. The defaults can be changed for tests or host scheduling without changing the fixed Rapier timestep.

## Testing and CI

Run `npm run check` locally. GitHub Actions runs `npm ci`, the same quality checks, and a Vite development-server smoke test on Node.js 24. No deployment workflows or deployment-provider integrations are configured.


## Vehicle kinematics and four-wheel dynamics

Each fixed physics tick queries front-left, front-right, rear-left and rear-right wheel contacts separately through Rapier, excluding the chassis body. The resulting wheel point velocities include chassis angular velocity. Ackermann steering, Fiala/brush tyre force, and quasi-static normal-load calculations run as deterministic simulation-package code, and individual wheel forces are applied at their actual contact points.

The service-brake model remains per wheel. For powertrain presets, throttle scales an interpolated engine torque curve; engine RPM follows crankshaft inertia, drag, engine braking, clutch reaction and rev limiting. A centrifugal clutch ramps engagement with engine RPM, while the shifter uses a manual clutch and edge-triggered sequential shifts. Gear 0 is neutral. The locked rear axle has one common rotational state and shares drive torque equally between the rear tyres. Single-speed telemetry hides the gear selector; chassis-only definitions publish no powertrain telemetry.

The three presets are example assumptions, not manufacturer-calibrated specifications. The flat ground is only an integration test surface, not a completed race circuit. There is no independent suspension, tyre thermal evolution, kart-selection UI, track material pipeline, AI, or finished kart renderer. Engine curves and ratios need measured calibration.


## Engine and drivetrain foundation

The simulation package exports `KART_CONFIGURATIONS.rentalFourStroke`, `KART_CONFIGURATIONS.sprintTwoStroke` and `KART_CONFIGURATIONS.shifter125`. The example torque curves, engine inertias, clutch engagement points, gear ratios and final drives are clearly starting assumptions; they are not manufacturer specifications.

Engine RPM is the integrated crankshaft angular velocity converted to RPM. Throttle torque, idle control, drag, engine braking and rev limiting act on that rotational state. Clutch slip is the actual crankshaft-to-gearbox-input speed difference. The selected gear and final drive multiply the clutch torque, and driveline efficiency accounts for chain/gear losses.

For a configured locked-live-axle kart, both rear wheels share the same angular speed. Their separate tyre forces create separate reaction torques that load the common axle, while transmitted drive torque is distributed equally. The optional `shiftUp`, `shiftDown` and `clutch` input members are latched on the normal fixed-tick boundary; existing three-pedal callers remain valid.

Powertrain telemetry is included only for configured powertrain karts. It exposes RPM, net crank torque, throttle, current gear, gear count, signed clutch slip, clutch/axle torque, engine state, transmission type and whether a gear indicator should be shown. Single-speed presets set gear-indicator visibility to false. Tyre temperature, engine-start controls, clutch thermal effects, suspension, track selection and kart-selection UI are not part of this stage.
