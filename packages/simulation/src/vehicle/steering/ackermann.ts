import type { SteeringDefinition, WheelCorner } from "../../contracts";

const NEAR_ZERO_ANGLE_RAD = 1e-7;
const GEOMETRY_EPSILON_M = 1e-5;
const SAFE_RIGHT_ANGLE_EPSILON_RAD = 1e-4;

export interface AckermannSteeringAngles {
  readonly centerRoadWheelAngleRad: number;
  readonly frontLeftAngleRad: number;
  readonly frontRightAngleRad: number;
  readonly insideCorner: WheelCorner | null;
}

/**
 * Map normalized steering to inside/outside front road-wheel angles.
 * Positive steering is a left turn, so the front-left wheel is inside.
 * Ackermann factor 1 uses ideal geometry; factor 0 produces parallel steering.
 * The center angle is bounded to keep the turn-radius calculation stable.
 */
export function calculateAckermannSteering(
  normalizedSteering: number,
  definition: SteeringDefinition,
): AckermannSteeringAngles {
  if (!Number.isFinite(normalizedSteering)) {
    throw new RangeError("Steering input must be finite.");
  }
  if (!Number.isFinite(definition.wheelbaseM) || definition.wheelbaseM <= 0) {
    throw new RangeError("Steering wheelbase must be greater than zero.");
  }
  if (!Number.isFinite(definition.frontTrackM) || definition.frontTrackM <= 0) {
    throw new RangeError("Front track must be greater than zero.");
  }
  if (
    !Number.isFinite(definition.maxRoadWheelAngleRad) ||
    definition.maxRoadWheelAngleRad <= 0
  ) {
    throw new RangeError("Maximum road-wheel angle must be greater than zero.");
  }
  if (
    !Number.isFinite(definition.ackermannFactor) ||
    definition.ackermannFactor < 0 ||
    definition.ackermannFactor > 1
  ) {
    throw new RangeError("Ackermann factor must be in [0, 1].");
  }

  const halfTrack = definition.frontTrackM / 2;
  const safeGeometryAngle = Math.atan2(
    definition.wheelbaseM,
    halfTrack + GEOMETRY_EPSILON_M,
  );
  const configuredLimit = Math.min(
    definition.maxRoadWheelAngleRad,
    Math.PI / 2 - SAFE_RIGHT_ANGLE_EPSILON_RAD,
  );
  const safeCenterLimit = Math.min(configuredLimit, safeGeometryAngle);
  const requestedAngle = Math.max(-1, Math.min(1, normalizedSteering)) * safeCenterLimit;

  if (Math.abs(requestedAngle) <= NEAR_ZERO_ANGLE_RAD) {
    return Object.freeze({
      centerRoadWheelAngleRad: 0,
      frontLeftAngleRad: 0,
      frontRightAngleRad: 0,
      insideCorner: null,
    });
  }

  const magnitude = Math.abs(requestedAngle);
  const radius = definition.wheelbaseM / Math.tan(magnitude);
  const innerIdeal = Math.atan2(definition.wheelbaseM, radius - halfTrack);
  const outerIdeal = Math.atan2(definition.wheelbaseM, radius + halfTrack);
  const factor = definition.ackermannFactor;
  const inner = magnitude + factor * (innerIdeal - magnitude);
  const outer = magnitude + factor * (outerIdeal - magnitude);
  const innerSigned = Math.sign(requestedAngle) * inner;
  const outerSigned = Math.sign(requestedAngle) * outer;

  return Object.freeze({
    centerRoadWheelAngleRad: requestedAngle,
    frontLeftAngleRad: requestedAngle > 0 ? innerSigned : outerSigned,
    frontRightAngleRad: requestedAngle > 0 ? outerSigned : innerSigned,
    insideCorner: requestedAngle > 0 ? "front-left" : "front-right",
  });
}
