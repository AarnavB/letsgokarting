import { afterEach, describe, expect, it } from "vitest";
import {
  createDeterministicSimulation,
  DeterministicSimulation,
  SIMULATION_FIXED_TIMESTEP_SECONDS,
  SIMULATION_GRAVITY,
} from "../../src/physics";

const activeSimulations: DeterministicSimulation[] = [];

async function createSimulation(
  options: Parameters<typeof createDeterministicSimulation>[0] = {},
): Promise<DeterministicSimulation> {
  const simulation = await createDeterministicSimulation(options);
  activeSimulations.push(simulation);
  return simulation;
}

afterEach(() => {
  for (const simulation of activeSimulations.splice(0)) {
    simulation.dispose();
  }
});

describe("Rapier deterministic simulation foundation", () => {
  it("initializes Rapier WASM through the asynchronous factory before constructing a world", async () => {
    const creation = createDeterministicSimulation();
    expect(creation).toBeInstanceOf(Promise);
    const simulation = await creation;
    activeSimulations.push(simulation);
    const diagnostics = simulation.getDiagnostics();

    expect(diagnostics.isDisposed).toBe(false);
    expect(diagnostics.fixedTimestepSeconds).toBe(1 / 120);
    expect(diagnostics.rapierTimestepSeconds).toBeCloseTo(1 / 120, 8);
    expect(diagnostics.gravity.x).toBeCloseTo(0, 12);
    expect(diagnostics.gravity.y).toBeCloseTo(-9.81, 5);
    expect(diagnostics.gravity.z).toBeCloseTo(0, 12);
    expect(diagnostics.rigidBodyCount).toBe(2);
    expect(diagnostics.colliderCount).toBe(2);
  });

  it("rejects direct construction outside the asynchronous factory", () => {
    const RuntimeConstructor = DeterministicSimulation as unknown as new () => unknown;

    expect(() => new RuntimeConstructor()).toThrow(
      "DeterministicSimulation must be created through its asynchronous factory.",
    );
  });

  it("uses the configured gravity and supported four-wheel load at the fixed 120 Hz tick", async () => {
    const simulation = await createSimulation();

    expect(simulation.getDiagnostics().gravity).toEqual(SIMULATION_GRAVITY);
    expect(simulation.getDiagnostics().fixedTimestepSeconds).toBe(
      SIMULATION_FIXED_TIMESTEP_SECONDS,
    );
    expect(simulation.getDiagnostics().rapierTimestepSeconds).toBeCloseTo(
      SIMULATION_FIXED_TIMESTEP_SECONDS,
      8,
    );

    const result = simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    const snapshot = simulation.getLatestSnapshot();
    expect(result.stepsExecuted).toBe(1);
    expect(
      Object.values(snapshot?.wheelDynamics ?? {}).every(
        (wheel) => wheel.inContact && wheel.normalLoadN > 0,
      ),
    ).toBe(true);
    expect(snapshot?.accelerationWorldMps2.y).toBeCloseTo(0, 1);
    expect(snapshot?.linearVelocityWorldMps.y).toBeCloseTo(0, 4);
  });

  it("accumulates rendered-frame deltas without changing the physics timestep", async () => {
    const simulation = await createSimulation();

    const first = simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS / 2);
    expect(first.stepsExecuted).toBe(0);
    expect(simulation.getLatestSnapshot()?.tick).toBe(0);

    const second = simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS / 2);
    expect(second.stepsExecuted).toBe(1);
    expect(simulation.getLatestSnapshot()?.tick).toBe(1);
    expect(simulation.getDiagnostics().fixedTimestepSeconds).toBe(
      SIMULATION_FIXED_TIMESTEP_SECONDS,
    );
  });

  it("runs multiple Rapier steps in a single rendered frame", async () => {
    const simulation = await createSimulation();

    const result = simulation.advanceFrame(7 * SIMULATION_FIXED_TIMESTEP_SECONDS);

    expect(result.stepsExecuted).toBe(7);
    expect(result.tick).toBe(7);
    expect(result.simulationTimeS).toBeCloseTo(7 / 120, 12);
  });

  it("collides with the static ground instead of falling through it", async () => {
    const simulation = await createSimulation();

    for (let frame = 0; frame < 120; frame += 1) {
      simulation.advanceFrame(1 / 60);
    }

    const snapshot = simulation.getLatestSnapshot();
    expect(snapshot?.tick).toBe(240);
    expect(snapshot?.chassisPose.position.y).toBeCloseTo(0.254, 2);
    expect(snapshot?.linearVelocityWorldMps.y).toBeCloseTo(0, 2);
  });

  it("produces repeatable snapshots for identical inputs in the same runtime", async () => {
    const first = await createSimulation();
    const second = await createSimulation();

    for (let frame = 0; frame < 80; frame += 1) {
      const input = {
        steering: frame % 20 < 10 ? -0.25 : 0.25,
        throttle: frame % 16 < 8 ? 0.7 : 0.2,
        brake: frame % 24 < 12 ? 0 : 0.1,
      };
      first.setInput(input);
      second.setInput(input);
      first.advanceFrame(2 * SIMULATION_FIXED_TIMESTEP_SECONDS);
      second.advanceFrame(2 * SIMULATION_FIXED_TIMESTEP_SECONDS);
    }

    expect(first.getLatestSnapshot()).toEqual(second.getLatestSnapshot());
  });

  it("reports exact tick/time progression and freezes snapshots deeply", async () => {
    const simulation = await createSimulation();

    for (let tick = 0; tick < 37; tick += 1) {
      simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    }

    const snapshot = simulation.getLatestSnapshot();
    expect(snapshot?.tick).toBe(37);
    expect(snapshot?.simulationTimeS).toBeCloseTo(37 / 120, 12);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot?.chassisPose)).toBe(true);
    expect(Object.isFrozen(snapshot?.chassisPose.position)).toBe(true);
    expect(Object.isFrozen(snapshot?.chassisPose.rotation)).toBe(true);
    expect(Object.isFrozen(snapshot?.linearVelocityWorldMps)).toBe(true);
    expect(Object.isFrozen(snapshot?.angularVelocityWorldRadPerS)).toBe(true);
    expect(Object.isFrozen(snapshot?.accelerationWorldMps2)).toBe(true);
    expect(Object.isFrozen(snapshot?.input)).toBe(true);
  });

  it("latches input only at fixed-step boundaries", async () => {
    const simulation = await createSimulation();
    const nextInput = { steering: 0.5, throttle: 0.8, brake: 0.1 };

    simulation.setInput(nextInput);
    expect(simulation.getLatestSnapshot()?.input).toEqual({
      steering: 0,
      throttle: 0,
      brake: 0,
    });

    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS / 2);
    expect(simulation.getLatestSnapshot()?.input).toEqual({
      steering: 0,
      throttle: 0,
      brake: 0,
    });

    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS / 2);
    expect(simulation.getLatestSnapshot()?.input).toEqual(nextInput);

    simulation.setInput({ steering: 2, throttle: -1, brake: 0.5 });
    expect(simulation.getLatestSnapshot()?.input).toEqual(nextInput);

    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    expect(simulation.getLatestSnapshot()?.input).toEqual({
      steering: 1,
      throttle: 0,
      brake: 0.5,
    });
  });

  it("reports overload and drains retained steps without silently skipping them", async () => {
    const simulation = await createSimulation({
      maxFrameDeltaSeconds: 0.25,
      maxStepsPerFrame: 2,
    });

    const first = simulation.advanceFrame(1);
    expect(first.clampedFrameDeltaSeconds).toBeCloseTo(0.75, 12);
    expect(first.stepsExecuted).toBe(2);
    expect(first.pendingStepCount).toBe(28);
    expect(first.overloaded).toBe(true);
    expect(first.tick).toBe(2);

    const drain = simulation.advanceFrame(0);
    expect(drain.stepsExecuted).toBe(2);
    expect(drain.pendingStepCount).toBe(26);
    expect(drain.tick).toBe(4);
    expect(drain.totalClampedTimeSeconds).toBeCloseTo(0.75, 12);
  });

  it("resets the world, clock, chassis and latched input", async () => {
    const simulation = await createSimulation();
    simulation.setInput({ steering: 1, throttle: 1, brake: 0 });
    simulation.advanceFrame(30 * SIMULATION_FIXED_TIMESTEP_SECONDS);

    simulation.reset();

    const snapshot = simulation.getLatestSnapshot();
    expect(snapshot?.tick).toBe(0);
    expect(snapshot?.simulationTimeS).toBe(0);
    expect(snapshot?.chassisPose.position.x).toBe(0);
    expect(snapshot?.chassisPose.position.y).toBeCloseTo(0.254, 5);
    expect(snapshot?.chassisPose.position.z).toBe(0);
    expect(snapshot?.linearVelocityWorldMps).toEqual({ x: 0, y: 0, z: 0 });
    expect(snapshot?.input).toEqual({ steering: 0, throttle: 0, brake: 0 });
    expect(simulation.getDiagnostics().accumulatorSeconds).toBe(0);
  });

  it("disposes idempotently and prevents any subsequent physics stepping", async () => {
    const simulation = await createSimulation();
    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);

    simulation.dispose();
    simulation.dispose();

    expect(simulation.getLatestSnapshot()).toBeNull();
    expect(simulation.getDiagnostics().isDisposed).toBe(true);
    expect(() => simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS)).toThrow(
      "This simulation has been disposed.",
    );
    expect(() => simulation.reset()).toThrow("This simulation has been disposed.");
    expect(() => simulation.setInput({ steering: 0, throttle: 0, brake: 0 })).toThrow(
      "This simulation has been disposed.",
    );
  });

  it("isolates subscriber errors from the authoritative physics step", async () => {
    const simulation = await createSimulation();
    const unsubscribe = simulation.subscribe(() => {
      throw new Error("renderer callback failed");
    });

    const result = simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    unsubscribe();

    expect(result.stepsExecuted).toBe(1);
    expect(result.tick).toBe(1);
    expect(simulation.getDiagnostics().subscriberErrorCount).toBe(1);
  });
});
