import { describe, expect, it } from "vitest";
import { calculateFialaTyreForces } from "../../src/vehicle";

const baseline = {
  slipRatio: 0,
  slipAngleRad: 0,
  longitudinalVelocityMps: 5,
  normalLoadN: 400,
  peakFrictionCoefficient: 1.3,
  longitudinalStiffnessN: 24000,
  corneringStiffnessNPerRad: 6500,
};

describe("Fiala brush tyre force model", () => {
  it("produces force in the direction of traction slip and opposite lateral slip", () => {
    const traction = calculateFialaTyreForces({ ...baseline, slipRatio: 0.02 });
    const cornering = calculateFialaTyreForces({ ...baseline, slipAngleRad: 0.04 });
    expect(traction.longitudinalForceN).toBeGreaterThan(0);
    expect(cornering.lateralForceN).toBeLessThan(0);
  });

  it("is approximately linear around zero slip before brush saturation", () => {
    const result = calculateFialaTyreForces({ ...baseline, slipAngleRad: 0.005 });
    expect(Math.abs(result.lateralForceN + 6500 * Math.tan(0.005))).toBeLessThan(1);
  });

  it("keeps combined longitudinal and lateral force inside the friction circle", () => {
    const result = calculateFialaTyreForces({
      ...baseline,
      slipRatio: 10,
      slipAngleRad: 1.2,
    });
    expect(Math.hypot(result.longitudinalForceN, result.lateralForceN)).toBeLessThanOrEqual(
      result.availableGripN + 1e-9,
    );
    expect(result.frictionUtilization).toBeCloseTo(1, 10);
  });

  it("returns no force at zero load and remains finite at extreme slip", () => {
    const unloaded = calculateFialaTyreForces({ ...baseline, normalLoadN: 0 });
    expect(unloaded.longitudinalForceN).toBe(0);
    expect(unloaded.lateralForceN).toBe(0);

    const extreme = calculateFialaTyreForces({
      ...baseline,
      slipRatio: 1e9,
      slipAngleRad: 1e9,
    });
    expect(Number.isFinite(extreme.longitudinalForceN)).toBe(true);
    expect(Number.isFinite(extreme.lateralForceN)).toBe(true);
  });
});
