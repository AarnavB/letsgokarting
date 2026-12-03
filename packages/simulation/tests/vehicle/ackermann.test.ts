import { describe, expect, it } from "vitest";
import { calculateAckermannSteering } from "../../src/vehicle";
import type { SteeringDefinition } from "../../src/contracts";

const definition: SteeringDefinition = {
  wheelbaseM: 1.12,
  frontTrackM: 0.92,
  maxRoadWheelAngleRad: 0.45,
  ackermannFactor: 1,
};

describe("Ackermann steering geometry", () => {
  it("assigns the larger inside angle to the front-left wheel on a left turn", () => {
    const result = calculateAckermannSteering(0.7, definition);
    expect(result.insideCorner).toBe("front-left");
    expect(result.frontLeftAngleRad).toBeGreaterThan(result.centerRoadWheelAngleRad);
    expect(result.frontRightAngleRad).toBeLessThan(result.centerRoadWheelAngleRad);
    expect(result.frontLeftAngleRad).toBeGreaterThan(result.frontRightAngleRad);
  });

  it("mirrors left-turn geometry for a right turn", () => {
    const left = calculateAckermannSteering(0.7, definition);
    const right = calculateAckermannSteering(-0.7, definition);
    expect(right.insideCorner).toBe("front-right");
    expect(right.frontLeftAngleRad).toBeCloseTo(-left.frontRightAngleRad, 12);
    expect(right.frontRightAngleRad).toBeCloseTo(-left.frontLeftAngleRad, 12);
  });

  it("uses equal parallel front-wheel angles when Ackermann factor is zero", () => {
    const result = calculateAckermannSteering(0.8, { ...definition, ackermannFactor: 0 });
    expect(result.frontLeftAngleRad).toBeCloseTo(result.centerRoadWheelAngleRad, 12);
    expect(result.frontRightAngleRad).toBeCloseTo(result.centerRoadWheelAngleRad, 12);
  });

  it("returns straight wheels for zero and near-zero steering", () => {
    expect(calculateAckermannSteering(0, definition).frontLeftAngleRad).toBe(0);
    expect(calculateAckermannSteering(1e-9, definition).frontRightAngleRad).toBe(0);
  });

  it("clamps unsafe angles and rejects invalid dimensions", () => {
    const result = calculateAckermannSteering(1, {
      ...definition,
      maxRoadWheelAngleRad: Math.PI,
    });
    expect(Number.isFinite(result.frontLeftAngleRad)).toBe(true);
    expect(Math.abs(result.frontLeftAngleRad)).toBeLessThan(Math.PI / 2);
    expect(() => calculateAckermannSteering(0.5, { ...definition, wheelbaseM: 0 })).toThrow(
      RangeError,
    );
    expect(() => calculateAckermannSteering(0.5, { ...definition, frontTrackM: -1 })).toThrow(
      RangeError,
    );
  });
});
