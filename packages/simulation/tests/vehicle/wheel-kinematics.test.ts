import { describe, expect, it } from "vitest";
import { DEFAULT_KART_DEFINITION, calculateWheelKinematics } from "../../src/vehicle";

const identity = { x: 0, y: 0, z: 0, w: 1 };

describe("independent wheel kinematics", () => {
  it("transforms all configured hub positions in four-corner order", () => {
    const expected = {
      "front-left": { x: -0.46, y: -0.11, z: -0.56 },
      "front-right": { x: 0.46, y: -0.11, z: -0.56 },
      "rear-left": { x: -0.46, y: -0.11, z: 0.56 },
      "rear-right": { x: 0.46, y: -0.11, z: 0.56 },
    };
    for (const corner of Object.keys(expected) as (keyof typeof expected)[]) {
      const kinematics = calculateWheelKinematics({
        chassisPositionWorldM: { x: 0, y: 0, z: 0 },
        chassisRotationWorld: identity,
        chassisLinearVelocityWorldMps: { x: 0, y: 0, z: 0 },
        chassisAngularVelocityWorldRadPerS: { x: 0, y: 0, z: 0 },
        hubPositionLocalM: DEFAULT_KART_DEFINITION.wheels[corner].hubPositionLocalM,
        steerAngleRad: 0,
        tyreRadiusM: DEFAULT_KART_DEFINITION.wheels[corner].tyre.radiusM,
        wheelAngularVelocityRadPerS: 0,
      });
      expect(kinematics.hubPositionWorldM).toEqual(expected[corner]);
    }
  });

  it("includes angular point velocity rather than only chassis translation", () => {
    const kinematics = calculateWheelKinematics({
      chassisPositionWorldM: { x: 0, y: 0, z: 0 },
      chassisRotationWorld: identity,
      chassisLinearVelocityWorldMps: { x: 0, y: 0, z: 0 },
      chassisAngularVelocityWorldRadPerS: { x: 0, y: 2, z: 0 },
      hubPositionLocalM: { x: 1, y: 0, z: 0 },
      steerAngleRad: 0,
      tyreRadiusM: 0.2,
      wheelAngularVelocityRadPerS: 0,
    });
    expect(kinematics.pointVelocityWorldMps.z).toBeCloseTo(-2, 12);
  });

  it("produces near-zero slip for free rolling and stable values at rest", () => {
    const rolling = calculateWheelKinematics({
      chassisPositionWorldM: { x: 0, y: 0, z: 0 },
      chassisRotationWorld: identity,
      chassisLinearVelocityWorldMps: { x: 0, y: 0, z: -5 },
      chassisAngularVelocityWorldRadPerS: { x: 0, y: 0, z: 0 },
      hubPositionLocalM: { x: 0, y: 0, z: 0 },
      steerAngleRad: 0,
      tyreRadiusM: 0.2,
      wheelAngularVelocityRadPerS: 25,
    });
    expect(rolling.longitudinalVelocityMps).toBeCloseTo(5, 12);
    expect(rolling.longitudinalSlipRatio).toBeCloseTo(0, 12);
    expect(rolling.slipAngleRad).toBeCloseTo(0, 12);

    const still = calculateWheelKinematics({
      chassisPositionWorldM: { x: 0, y: 0, z: 0 },
      chassisRotationWorld: identity,
      chassisLinearVelocityWorldMps: { x: 0, y: 0, z: 0 },
      chassisAngularVelocityWorldRadPerS: { x: 0, y: 0, z: 0 },
      hubPositionLocalM: { x: 0, y: 0, z: 0 },
      steerAngleRad: 0,
      tyreRadiusM: 0.2,
      wheelAngularVelocityRadPerS: 0,
    });
    expect(still.longitudinalSlipRatio).toBe(0);
    expect(still.slipAngleRad).toBe(0);
    expect(Number.isFinite(still.slipAngleRad)).toBe(true);
  });
});
