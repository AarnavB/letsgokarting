import {
  createDeterministicSimulation,
  KART_CONFIGURATIONS,
  TRACK_CATALOGUE,
  type InputCommand,
  type KartDefinition,
  type SimulationPort,
  type SimulationSnapshot,
  type TrackDefinition,
} from "@letsgokarting/simulation";
import type { KartConfigurationId, TrackCatalogueKey } from "@letsgokarting/simulation";
import { interpolateSimulationSnapshots } from "../rendering/snapshot-interpolation";

export interface DrivingRuntimeOptions {
  readonly kartId?: KartConfigurationId;
  readonly trackDefinition?: TrackDefinition;
  readonly trackId?: TrackCatalogueKey;
}

export type RuntimeSnapshotListener = (snapshot: SimulationSnapshot) => void;

interface TelemetrySubscriber {
  readonly listener: RuntimeSnapshotListener;
  readonly intervalSeconds: number;
  lastPublishedAtS: number;
}

/**
 * Browser-independent owner of one driving session. It only uses the public simulation port and
 * publishes interpolated copies of immutable snapshots to the rendering layer.
 */
export class DrivingRuntime {
  readonly kartDefinition: KartDefinition;
  readonly trackDefinition: TrackDefinition;
  private readonly simulation: SimulationPort;
  private previousSnapshot: SimulationSnapshot;
  private currentSnapshot: SimulationSnapshot;
  private readonly unsubscribe: () => void;
  private readonly telemetrySubscribers = new Set<TelemetrySubscriber>();
  private disposed = false;

  private constructor(
    simulation: SimulationPort,
    kartDefinition: KartDefinition,
    trackDefinition: TrackDefinition,
    initialSnapshot: SimulationSnapshot,
  ) {
    this.simulation = simulation;
    this.kartDefinition = kartDefinition;
    this.trackDefinition = trackDefinition;
    this.previousSnapshot = initialSnapshot;
    this.currentSnapshot = initialSnapshot;
    this.unsubscribe = simulation.subscribe((snapshot) => {
      if (this.disposed) return;
      this.previousSnapshot = this.currentSnapshot;
      this.currentSnapshot = snapshot;
      this.publishTelemetry(snapshot);
    });
  }

  static async create(options: DrivingRuntimeOptions = {}): Promise<DrivingRuntime> {
    const kartId = options.kartId ?? "rentalFourStroke";
    const kartDefinition = KART_CONFIGURATIONS[kartId];
    const trackDefinition = options.trackDefinition ?? TRACK_CATALOGUE[options.trackId ?? "clubCircuit"];
    const simulation = await createDeterministicSimulation({
      kartDefinition,
      trackDefinition,
    });
    const initialSnapshot = simulation.getLatestSnapshot();
    if (!initialSnapshot) {
      simulation.dispose();
      throw new Error("Simulation did not publish its initial snapshot.");
    }
    return new DrivingRuntime(simulation, kartDefinition, trackDefinition, initialSnapshot);
  }

  get latestSnapshot(): SimulationSnapshot {
    this.ensureActive();
    return this.currentSnapshot;
  }

  setInput(command: InputCommand): void {
    this.ensureActive();
    this.simulation.setInput(command);
  }

  /** Advance exactly the existing fixed-step simulation and return its interpolation alpha. */
  advanceFrame(frameDeltaSeconds: number): number {
    this.ensureActive();
    return this.simulation.advanceFrame(frameDeltaSeconds).interpolationAlpha;
  }

  getInterpolatedSnapshot(alpha: number): SimulationSnapshot {
    this.ensureActive();
    return interpolateSimulationSnapshots(this.previousSnapshot, this.currentSnapshot, alpha);
  }

  /**
   * Subscribe to snapshots at a bounded presentation rate. Physics still runs at 120 Hz; React
   * consumers default to 10 Hz so telemetry overlays do not render on every physics tick.
   */
  subscribeTelemetry(listener: RuntimeSnapshotListener, frequencyHz = 10): () => void {
    this.ensureActive();
    if (!Number.isFinite(frequencyHz) || frequencyHz <= 0 || frequencyHz > 60) {
      throw new RangeError("Telemetry subscription frequency must be in (0, 60] Hz.");
    }
    const subscriber: TelemetrySubscriber = {
      listener,
      intervalSeconds: 1 / frequencyHz,
      lastPublishedAtS: this.currentSnapshot.simulationTimeS,
    };
    this.telemetrySubscribers.add(subscriber);
    listener(this.currentSnapshot);
    return () => this.telemetrySubscribers.delete(subscriber);
  }

  reset(): void {
    this.ensureActive();
    this.simulation.reset();
    const snapshot = this.simulation.getLatestSnapshot();
    if (!snapshot) throw new Error("Simulation reset did not publish a snapshot.");
    this.previousSnapshot = snapshot;
    this.currentSnapshot = snapshot;
    this.publishTelemetry(snapshot, true);
  }

  private publishTelemetry(snapshot: SimulationSnapshot, force = false): void {
    for (const subscriber of this.telemetrySubscribers) {
      if (
        force ||
        snapshot.simulationTimeS - subscriber.lastPublishedAtS + 1e-9 >=
          subscriber.intervalSeconds
      ) {
        subscriber.lastPublishedAtS = snapshot.simulationTimeS;
        subscriber.listener(snapshot);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe();
    this.telemetrySubscribers.clear();
    this.simulation.dispose();
  }

  private ensureActive(): void {
    if (this.disposed) throw new Error("Driving runtime has been disposed.");
  }
}
