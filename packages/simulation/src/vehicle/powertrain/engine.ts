import type { EngineDefinition, TorquePoint } from "../../contracts";

export const RPM_PER_RADIAN_PER_SECOND = 60 / (2 * Math.PI);
export const RADIAN_PER_SECOND_PER_RPM = (2 * Math.PI) / 60;

function assertTorqueCurve(curve: readonly TorquePoint[]): void {
  if (curve.length < 2) {
    throw new RangeError("Engine torque curve must contain at least two points.");
  }
  let previousRpm = Number.NEGATIVE_INFINITY;
  for (const point of curve) {
    if (
      !Number.isFinite(point.rpm) ||
      !Number.isFinite(point.torqueNm) ||
      point.rpm <= previousRpm ||
      point.torqueNm < 0
    ) {
      throw new RangeError(
        "Engine torque curve RPM values must increase and torque values must be finite and non-negative.",
      );
    }
    previousRpm = point.rpm;
  }
}

/** Linear interpolation of full-load crankshaft torque. Values outside the curve use its endpoints. */
export function interpolateTorqueCurve(
  curve: readonly TorquePoint[],
  rpm: number,
): number {
  if (!Number.isFinite(rpm)) {
    throw new RangeError("Engine RPM must be finite.");
  }
  assertTorqueCurve(curve);

  const first = curve.at(0);
  const last = curve.at(-1);
  if (first === undefined || last === undefined) {
    throw new RangeError("Engine torque curve cannot be empty.");
  }
  if (rpm <= first.rpm) return first.torqueNm;
  if (rpm >= last.rpm) return last.torqueNm;

  for (let index = 1; index < curve.length; index += 1) {
    const upper = curve[index];
    const lower = curve[index - 1];
    if (upper === undefined || lower === undefined) continue;
    if (rpm <= upper.rpm) {
      const fraction = (rpm - lower.rpm) / (upper.rpm - lower.rpm);
      return lower.torqueNm + (upper.torqueNm - lower.torqueNm) * fraction;
    }
  }
  return last.torqueNm;
}

export interface EngineTorqueResult {
  readonly rpm: number;
  readonly fullLoadTorqueNm: number;
  readonly combustionTorqueNm: number;
  readonly idleControlTorqueNm: number;
  readonly dragTorqueNm: number;
  readonly engineBrakingTorqueNm: number;
  readonly netTorqueNm: number;
  readonly revLimiterActive: boolean;
}

/** Calculate crankshaft torque from the measured engine state and normalized throttle. */
export function calculateEngineTorque(
  definition: EngineDefinition,
  engineAngularVelocityRadPerS: number,
  throttle: number,
  priorRevLimiterActive = false,
): EngineTorqueResult {
  if (
    !Number.isFinite(engineAngularVelocityRadPerS) ||
    !Number.isFinite(throttle) ||
    throttle < 0 ||
    throttle > 1
  ) {
    throw new RangeError("Engine speed must be finite and throttle must be in [0, 1].");
  }
  const rpm = engineAngularVelocityRadPerS * RPM_PER_RADIAN_PER_SECOND;
  const hysteresis = definition.revLimiterHysteresisRpm ?? 250;
  if (
    !Number.isFinite(definition.idleRpm) ||
    !Number.isFinite(definition.maximumRpm) ||
    definition.idleRpm <= 0 ||
    definition.maximumRpm <= definition.idleRpm ||
    !Number.isFinite(hysteresis) ||
    hysteresis < 0
  ) {
    throw new RangeError("Engine idle, maximum RPM and rev-limiter hysteresis are invalid.");
  }

  const revLimiterActive = priorRevLimiterActive
    ? rpm > definition.maximumRpm - hysteresis
    : rpm >= definition.maximumRpm;
  const fullLoadTorqueNm = interpolateTorqueCurve(definition.torqueCurve, rpm);
  const combustionTorqueNm = revLimiterActive ? 0 : fullLoadTorqueNm * throttle;
  const idleControlLimit = definition.idleControlTorqueNm ?? fullLoadTorqueNm * 0.35;
  const idleDeficit = Math.max(0, Math.min(1, (definition.idleRpm - rpm) / definition.idleRpm));
  const idleControlTorqueNm = idleControlLimit * idleDeficit;
  const angularSpeedMagnitude = Math.abs(engineAngularVelocityRadPerS);
  const dragMagnitude =
    (definition.dragTorqueNm ?? 0.45) +
    (definition.dragCoefficientNmPerRadPerS ?? 0.0015) * angularSpeedMagnitude;
  const engineBrakeMagnitude = definition.engineBrakingTorqueNm * (1 - throttle);
  const rotationSign = Math.sign(engineAngularVelocityRadPerS);
  const dragTorqueNm = dragMagnitude * rotationSign;
  const engineBrakingTorqueNm = engineBrakeMagnitude * rotationSign;
  const netTorqueNm =
    combustionTorqueNm + idleControlTorqueNm - dragTorqueNm - engineBrakingTorqueNm;

  return Object.freeze({
    rpm,
    fullLoadTorqueNm,
    combustionTorqueNm,
    idleControlTorqueNm,
    dragTorqueNm,
    engineBrakingTorqueNm,
    netTorqueNm,
    revLimiterActive,
  });
}
