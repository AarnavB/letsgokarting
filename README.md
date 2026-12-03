# Let's Go Karting

A browser-based 3D go-kart racing simulator built with React, TypeScript, Vite, Three.js, Rapier 3D, and Vitest.

## Project status

The repository contains the Stage 1 architecture baseline, the Stage 2 npm workspace and React application shell, and the deterministic Rapier simulation foundation. The simulation now initializes Rapier WASM, advances at a fixed 120 Hz, accumulates rendered-frame time, and publishes immutable chassis snapshots. Vehicle dynamics, tyre physics, steering, suspension, powertrain physics, track physics, and the Three.js renderer have not been implemented.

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
│       │   ├── physics/      # Rapier initialization and deterministic world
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
- The frontend/simulation protocol is version 2. `DeterministicSimulation` has a private constructor; use its asynchronous factory so Rapier initialization completes before a world is created.
- The simulation world uses gravity `(0, -9.81, 0)` and a constant `1 / 120` second scheduler timestep. Rapier WASM stores its timestep parameter in float32; diagnostics expose its rounded readback as well.
- `advanceFrame(frameDeltaSeconds)` accumulates wall-clock time. A per-frame step budget limits workload but does not discard pending physics steps. Clamped time and remaining overload are reported.
- Input is copied when submitted and latched immediately before a fixed physics tick. The chassis-only foundation records input but does not yet apply vehicle controls.
- Snapshots are immutable copies. They include tick, simulation time, chassis pose, linear and angular velocity, acceleration, and the input latched for that tick.
- Rapier handles and the mutable world never cross the package boundary. The renderer cannot mutate authoritative state.
- Three.js is installed in the web workspace. No renderer or WebGL context is created yet.
- No vehicle dynamics, tyre forces, steering, suspension, engine, gearbox, or track physics are implemented.

## Deterministic simulation foundation

The initial chassis is a simple dynamic cuboid above a static ground cuboid. This verifies WASM initialization, gravity, rigid-body integration, collision response, fixed-step timing, snapshots, reset, and disposal only. It is not a kart handling model.

Default frame scheduling accepts at most 0.25 seconds from one rendered frame and executes at most 8 fixed physics steps in that call. Excess wall-clock time is reported as clamped. Any whole physics steps remaining after the per-frame budget are retained in the accumulator and reported as overload; a subsequent `advanceFrame(0)` can drain them. The defaults can be changed for tests or host scheduling without changing the fixed Rapier timestep.

## Testing and CI

Run `npm run check` locally. GitHub Actions runs `npm ci`, the same quality checks, and a Vite development-server smoke test on Node.js 24. No deployment workflows or deployment-provider integrations are configured.
