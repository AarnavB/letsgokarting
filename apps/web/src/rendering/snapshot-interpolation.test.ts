import { describe, expect, it } from "vitest";
import type { SimulationSnapshot } from "@letsgokarting/simulation";
import { interpolateAngle, interpolateSimulationSnapshots } from "./snapshot-interpolation";

const baseSnapshot = (): SimulationSnapshot => {
  const identity = { x: 0, y: 0, z: 0, w: 1 };
  const wheel = {
    pose: { position: { x: 0, y: 0, z: 0 }, rotation: identity },
    spinAngleRad: 3.1,
  };
  return {
    tick: 1,
    simulationTimeS: 1 / 120,
    chassisPose: { position: { x: 0, y: 1, z: 0 }, rotation: identity },
    linearVelocityWorldMps: { x: 0, y: 0, z: 0 },
    angularVelocityWorldRadPerS: { x: 0, y: 0, z: 0 },
    accelerationWorldMps2: { x: 0, y: 0, z: 0 },
    input: { steering: 0, throttle: 0, brake: 0 },
    wheels: {
      "front-left": wheel,
      "front-right": wheel,
      "rear-left": wheel,
      "rear-right": wheel,
    },
  };
};

describe("physics snapshot interpolation", () => {
  it("linearly interpolates chassis and all four wheel hub positions", () => {
    const previous = baseSnapshot();
    const current = {
      ...baseSnapshot(),
      chassisPose: { position: { x: 4, y: 3, z: -2 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      wheels: Object.fromEntries(
        Object.keys(previous.wheels!).map((key) => [
          key,
          {
            pose: { position: { x: 2, y: 1, z: 4 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            spinAngleRad: -3.1,
          },
        ]),
      ) as NonNullable<SimulationSnapshot["wheels"]>,
    };
    const result = interpolateSimulationSnapshots(previous, current, 0.5);
    expect(result.chassisPose.position).toEqual({ x: 2, y: 2, z: -1 });
    expect(result.wheels?.["front-left"].pose.position).toEqual({ x: 1, y: 0.5, z: 2 });
    expect(result.wheels?.["rear-right"].pose.position).toEqual({ x: 1, y: 0.5, z: 2 });
    expect(result.tick).toBe(current.tick);
  });

  it("uses shortest-path angle interpolation across the wrap boundary", () => {
    const middle = interpolateAngle(3.1, -3.1, 0.5);
    expect(Math.abs(Math.abs(middle) - Math.PI)).toBeLessThan(0.05);
  });

  it("clamps interpolation alpha and preserves immutable source snapshots", () => {
    const previous = baseSnapshot();
    const current = baseSnapshot();
    const result = interpolateSimulationSnapshots(previous, current, 2);
    expect(result.chassisPose.position).toEqual(current.chassisPose.position);
    expect(Object.isFrozen(result)).toBe(true);
    expect(previous.chassisPose.position.y).toBe(1);
  });
});
