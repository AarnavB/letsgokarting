import { afterEach, describe, expect, it } from "vitest";
import { KART_CONFIGURATIONS, TRACK_CATALOGUE } from "@letsgokarting/simulation";
import { DrivingRuntime } from "./DrivingRuntime";

describe("DrivingRuntime", () => {
  const runtimes: DrivingRuntime[] = [];
  afterEach(() => {
    runtimes.splice(0).forEach((runtime) => runtime.dispose());
  });

  it("initializes the Club Circuit with the requested kart and an initial immutable snapshot", async () => {
    const runtime = await DrivingRuntime.create();
    runtimes.push(runtime);
    expect(runtime.trackDefinition.id).toBe(TRACK_CATALOGUE.clubCircuit.id);
    expect(runtime.kartDefinition.id).toBe(KART_CONFIGURATIONS.rentalFourStroke.id);
    expect(runtime.latestSnapshot.tick).toBe(0);
    expect(runtime.latestSnapshot.wheels).toBeDefined();
  });

  it("creates each of the three configured kart variants without modifying simulation definitions", async () => {
    const ids = ["rentalFourStroke", "sprintTwoStroke", "shifter125"] as const;
    for (const id of ids) {
      const runtime = await DrivingRuntime.create({ kartId: id });
      runtimes.push(runtime);
      expect(runtime.kartDefinition).toBe(KART_CONFIGURATIONS[id]);
      expect(runtime.latestSnapshot.powertrain?.gearIndicatorVisible).toBe(id === "shifter125");
    }
  });

  it("reconfigures the runtime with selected kart and track catalogue entries", async () => {
    const runtime = await DrivingRuntime.create({
      kartId: "shifter125",
      trackId: "technicalCircuit",
    });
    runtimes.push(runtime);
    expect(runtime.kartDefinition.id).toBe("shifter-125");
    expect(runtime.trackDefinition.id).toBe("technical-circuit");
    expect(runtime.latestSnapshot.powertrain?.gearIndicatorVisible).toBe(true);
  });

  it("rate-limits telemetry notifications independently of 120 Hz physics", async () => {
    const runtime = await DrivingRuntime.create();
    runtimes.push(runtime);
    const received: number[] = [];
    const unsubscribe = runtime.subscribeTelemetry((snapshot) => received.push(snapshot.tick), 10);
    runtime.setInput({ steering: 0, throttle: 0, brake: 0 });
    runtime.advanceFrame(0.1);
    expect(received.length).toBeLessThanOrEqual(2);
    expect(received[0]).toBe(0);
    unsubscribe();
    const count = received.length;
    runtime.advanceFrame(0.2);
    expect(received).toHaveLength(count);
  });

  it("sends commands through SimulationPort and advances fixed-step snapshots", async () => {
    const runtime = await DrivingRuntime.create();
    runtimes.push(runtime);
    runtime.setInput({ steering: 0.2, throttle: 0.7, brake: 0 });
    const alpha = runtime.advanceFrame(1 / 30);
    const snapshot = runtime.getInterpolatedSnapshot(alpha);
    expect(snapshot.tick).toBeGreaterThan(0);
    expect(snapshot.input.throttle).toBe(0.7);
    expect(snapshot.input.steering).toBe(0.2);
  });

  it("resets to the initial spawn and disposes idempotently", async () => {
    const runtime = await DrivingRuntime.create();
    runtime.advanceFrame(1 / 30);
    runtime.reset();
    expect(runtime.latestSnapshot.tick).toBe(0);
    runtime.dispose();
    runtime.dispose();
    expect(() => runtime.advanceFrame(1 / 60)).toThrow("disposed");
  });
});
