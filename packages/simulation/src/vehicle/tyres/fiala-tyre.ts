export interface FialaTyreInput {
  /** Positive when wheel peripheral speed exceeds forward road speed (traction slip). */
  readonly slipRatio: number;
  /** Positive when the contact patch moves toward wheel-right; lateral tyre force is then negative. */
  readonly slipAngleRad: number;
  readonly longitudinalVelocityMps: number;
  readonly normalLoadN: number;
  readonly peakFrictionCoefficient: number;
  readonly longitudinalStiffnessN: number;
  readonly corneringStiffnessNPerRad: number;
  readonly rollingResistanceCoefficient?: number;
  readonly surfaceGripScale?: number;
}

export interface FialaTyreForces {
  readonly longitudinalForceN: number;
  readonly lateralForceN: number;
  readonly availableGripN: number;
  readonly frictionUtilization: number;
}

const MAX_SLIP_ANGLE_RAD = 1.45;
const ROLLING_RESISTANCE_LOW_SPEED_MPS = 0.05;

/**
 * Pure combined-slip Fiala/brush approximation.
 * Forces are reported on the chassis: +longitudinal follows wheel-forward, +lateral points to
 * wheel-right. Positive traction slip produces +Fx; positive lateral slip produces restoring -Fy.
 * Lateral force uses the Fiala cubic brush equation. Longitudinal force uses smooth tanh saturation.
 * The resultant is projected onto a friction circle so hypot(Fx, Fy) <= mu * Fz.
 */
export function calculateFialaTyreForces(input: FialaTyreInput): FialaTyreForces {
  const values = [
    input.slipRatio,
    input.slipAngleRad,
    input.longitudinalVelocityMps,
    input.normalLoadN,
    input.peakFrictionCoefficient,
    input.longitudinalStiffnessN,
    input.corneringStiffnessNPerRad,
    input.rollingResistanceCoefficient ?? 0,
    input.surfaceGripScale ?? 1,
  ];
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError("Tyre inputs and coefficients must be finite.");
  }
  if (input.peakFrictionCoefficient < 0) {
    throw new RangeError("Peak friction coefficient cannot be negative.");
  }
  if (input.longitudinalStiffnessN <= 0 || input.corneringStiffnessNPerRad <= 0) {
    throw new RangeError("Tyre stiffness values must be greater than zero.");
  }
  if ((input.rollingResistanceCoefficient ?? 0) < 0 || (input.surfaceGripScale ?? 1) < 0) {
    throw new RangeError("Rolling resistance and surface grip scale cannot be negative.");
  }

  const normalLoad = Math.max(0, input.normalLoadN);
  const availableGripN =
    normalLoad * input.peakFrictionCoefficient * (input.surfaceGripScale ?? 1);
  if (normalLoad <= 0 || availableGripN <= 0) {
    return Object.freeze({
      longitudinalForceN: 0,
      lateralForceN: 0,
      availableGripN: 0,
      frictionUtilization: 0,
    });
  }

  const slipAngle = Math.max(
    -MAX_SLIP_ANGLE_RAD,
    Math.min(MAX_SLIP_ANGLE_RAD, input.slipAngleRad),
  );
  const tangentSlipAngle = Math.tan(slipAngle);
  const longitudinalDemand = input.longitudinalStiffnessN * Math.tanh(input.slipRatio);
  const rollingDirection =
    Math.abs(input.longitudinalVelocityMps) <= ROLLING_RESISTANCE_LOW_SPEED_MPS
      ? 0
      : Math.sign(input.longitudinalVelocityMps);
  const rollingResistance =
    (input.rollingResistanceCoefficient ?? 0) * normalLoad * rollingDirection;
  const rawLongitudinal = longitudinalDemand - rollingResistance;

  const cornering = input.corneringStiffnessNPerRad;
  const criticalTangent = (3 * availableGripN) / cornering;
  let rawLateral: number;
  if (Math.abs(tangentSlipAngle) >= criticalTangent) {
    rawLateral = -availableGripN * Math.sign(tangentSlipAngle);
  } else {
    const absoluteTangent = Math.abs(tangentSlipAngle);
    rawLateral =
      -cornering * tangentSlipAngle +
      (cornering * cornering * absoluteTangent * tangentSlipAngle) /
        (3 * availableGripN) -
      (cornering * cornering * cornering * tangentSlipAngle ** 3) /
        (27 * availableGripN * availableGripN);
  }

  const demandMagnitude = Math.hypot(rawLongitudinal, rawLateral);
  const scale = demandMagnitude > availableGripN ? availableGripN / demandMagnitude : 1;
  const longitudinalForceN = rawLongitudinal * scale;
  const lateralForceN = rawLateral * scale;

  return Object.freeze({
    longitudinalForceN,
    lateralForceN,
    availableGripN,
    frictionUtilization:
      availableGripN > 0
        ? Math.min(1, Math.hypot(longitudinalForceN, lateralForceN) / availableGripN)
        : 0,
  });
}
