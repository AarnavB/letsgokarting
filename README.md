# Let's Go Karting

A browser-based 3D go-kart racing simulator built with React, TypeScript, Vite, Three.js, Rapier 3D, and Vitest.

## Project status

The repository now contains the Stage 1 architecture baseline and the Stage 2 development workspace. The React application shell and simulation package contracts are in place. Vehicle dynamics, tyre physics, steering, track physics, and the Three.js renderer have not been implemented.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system boundaries, fixed-step simulation and interpolation decisions, the physics/rendering/HUD protocol, project structure, testing strategy, and implementation roadmap.

## Requirements

- Node.js 22.22.2 or newer (Node.js 24 is the repository baseline)
- npm 10.9 or newer

## Installation

Clone the repository and install the npm workspaces from the repository root:

```bash
npm install
```

## Development commands

Run these commands from the repository root:

| Command | Description |
| --- | --- |
| `npm run dev` | Build simulation package contracts and start the Vite development server |
| `npm run build` | Build the simulation package and production web application |
| `npm run test` | Run the web and simulation Vitest projects once |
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
│       │   ├── contracts/    # Vehicle, track, input, and telemetry types
│       │   └── protocol.ts   # Frontend/simulation protocol
│       └── tests/            # Node-based simulation package smoke tests
├── .github/workflows/        # GitHub Actions validation
├── ARCHITECTURE.md
├── eslint.config.js
├── package.json              # npm workspace and shared scripts
├── tsconfig.json              # TypeScript project references
└── vitest.config.ts           # Web and simulation test projects
```

## Architecture boundaries

- `@letsgokarting/simulation` is a framework-independent TypeScript package. It does not import React, Three.js, browser APIs, or frontend code.
- Rapier is declared in the simulation workspace for future physics work. It is not initialized in the current stage.
- Three.js is installed in the web workspace. No renderer or WebGL context is created yet.
- The app shell owns navigation and presentation only.
- Simulation snapshots and normalized input cross the package boundary through TypeScript contracts.
- Physics will use a fixed 1/120-second timestep with rendering interpolation, as defined in the architecture document.

## Testing and CI

Run `npm run check` locally. GitHub Actions runs the same checks for pushes and pull requests. There are no deployment workflows or deployment-provider integrations in this repository setup.
