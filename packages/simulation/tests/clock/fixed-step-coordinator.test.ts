import { describe, expect, it } from "vitest";
import { FixedStepCoordinator } from "../../src/clock";

describe("FixedStepCoordinator", () => {
  it("accumulates partial frame deltas until one exact fixed step is due", () => {
    const coordinator = new FixedStepCoordinator();
    let steps = 0;

    expect(coordinator.advanceFrame(1 / 360, () => steps++).stepsExecuted).toBe(0);
    expect(coordinator.advanceFrame(1 / 360, () => steps++).stepsExecuted).toBe(0);

    const result = coordinator.advanceFrame(1 / 360, () => steps++);

    expect(result.stepsExecuted).toBe(1);
    expect(steps).toBe(1);
    expect(result.pendingStepCount).toBe(0);
    expect(result.accumulatorSeconds).toBeCloseTo(0, 12);
  });

  it("executes multiple fixed steps in one rendered frame", () => {
    const coordinator = new FixedStepCoordinator();
    let steps = 0;

    const result = coordinator.advanceFrame(5 / 120, () => steps++);

    expect(result.stepsExecuted).toBe(5);
    expect(steps).toBe(5);
    expect(result.overloaded).toBe(false);
  });

  it("reports clamped frame time and retains every unprocessed physics step", () => {
    const coordinator = new FixedStepCoordinator({
      maxFrameDeltaSeconds: 0.25,
      maxStepsPerFrame: 2,
    });
    let steps = 0;

    const firstFrame = coordinator.advanceFrame(1, () => steps++);

    expect(firstFrame.acceptedFrameDeltaSeconds).toBeCloseTo(0.25, 12);
    expect(firstFrame.clampedFrameDeltaSeconds).toBeCloseTo(0.75, 12);
    expect(firstFrame.totalClampedTimeSeconds).toBeCloseTo(0.75, 12);
    expect(firstFrame.stepsExecuted).toBe(2);
    expect(firstFrame.pendingStepCount).toBe(28);
    expect(firstFrame.overloaded).toBe(true);

    const drainFrame = coordinator.advanceFrame(0, () => steps++);

    expect(drainFrame.stepsExecuted).toBe(2);
    expect(drainFrame.pendingStepCount).toBe(26);
    expect(drainFrame.totalClampedTimeSeconds).toBeCloseTo(0.75, 12);
    expect(steps).toBe(4);
  });

  it("does not consume a fixed step when its callback throws", () => {
    const coordinator = new FixedStepCoordinator();

    expect(() =>
      coordinator.advanceFrame(1 / 120, () => {
        throw new Error("step failure");
      }),
    ).toThrow("step failure");
    expect(coordinator.accumulatorSeconds).toBeCloseTo(1 / 120, 12);

    let steps = 0;
    const result = coordinator.advanceFrame(0, () => steps++);

    expect(result.stepsExecuted).toBe(1);
    expect(steps).toBe(1);
  });

  it("rejects invalid frame deltas and coordinator limits", () => {
    const coordinator = new FixedStepCoordinator();

    expect(() => coordinator.advanceFrame(Number.NaN, () => undefined)).toThrow(RangeError);
    expect(() => coordinator.advanceFrame(-0.01, () => undefined)).toThrow(RangeError);
    expect(() => new FixedStepCoordinator({ fixedStepSeconds: 0 })).toThrow(RangeError);
    expect(() => new FixedStepCoordinator({ maxStepsPerFrame: 0 })).toThrow(RangeError);
  });

  it("resets accumulator and clamped-time diagnostics", () => {
    const coordinator = new FixedStepCoordinator({ maxFrameDeltaSeconds: 0.1 });
    coordinator.advanceFrame(0.2, () => undefined);

    coordinator.reset();

    expect(coordinator.accumulatorSeconds).toBe(0);
    expect(coordinator.totalClampedTimeSeconds).toBe(0);
  });
});
