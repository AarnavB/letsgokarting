# letsgokarting

A browser-based 3D go-kart racing simulator built with React, TypeScript, Vite, Three.js, Rapier 3D, and Vitest.

## Project status

The repository currently contains the architecture baseline and simulator data contracts. The runtime application and physics implementation have not started. No placeholder or arcade physics is included.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system boundaries, physics/rendering communication, folder layout, TypeScript contracts, testing strategy, and the implementation roadmap.

## Architectural boundary

The simulation core is designed as a framework-independent TypeScript package. It owns fixed-step simulation and authoritative vehicle/track state. The React application owns input, rendering, camera presentation, HUD, and session UI. Three.js consumes interpolated snapshots and never mutates physics.

All testing and CI are intended to run locally or through GitHub Actions. Vercel tooling, APIs, previews, and verification are explicitly excluded.
