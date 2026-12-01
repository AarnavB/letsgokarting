/**
 * Frontend-facing types are re-exported from the framework-independent package.
 * Runtime adapters will be implemented when the simulation engine is introduced.
 */
export type {
  InputCommand,
  SimulationPort,
  SimulationSessionOptions,
  SimulationSnapshot,
  VehicleTelemetry,
} from "@letsgokarting/simulation";
