import type { InputCommand, SimulationSnapshot } from "./contracts";

/** Bump when the frontend/simulation message contract changes incompatibly. */
export const SIMULATION_PROTOCOL_VERSION = 1 as const;

/** The Stage 1 architecture baseline: 120 fixed physics steps per second. */
export const DEFAULT_FIXED_TIMESTEP_SECONDS = 1 / 120;

export interface SimulationSessionOptions {
  readonly kartId: string;
  readonly trackId: string;
}

export interface SimulationPort {
  readonly protocolVersion: typeof SIMULATION_PROTOCOL_VERSION;
  setInput(command: InputCommand): void;
  getLatestSnapshot(): SimulationSnapshot | null;
  subscribe(listener: (snapshot: SimulationSnapshot) => void): () => void;
  dispose(): void;
}
