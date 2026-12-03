import type {
  EngineDefinition,
  EngineTelemetry,
  GearboxType,
  InputCommand,
  PowertrainDefinition,
} from "../../contracts";
import {
  calculateEngineTorque,
  RADIAN_PER_SECOND_PER_RPM,
  RPM_PER_RADIAN_PER_SECOND,
} from "./engine";

export interface PowertrainState {
  readonly engineAngularVelocityRadPerS: number;
  /** 0 is neutral; forward gears are 1-based. */
  readonly currentGear: number;
  readonly revLimiterActive: boolean;
  readonly shiftUpHeld: boolean;
  readonly shiftDownHeld: boolean;
  readonly engineTorqueNm: number;
  readonly clutchTorqueNm: number;
  readonly axleTorqueNm: number;
  readonly clutchSlipRpm: number;
  readonly clutchEngagement: number;
}

export interface PowertrainStepResult {
  readonly state: PowertrainState;
  readonly axleDriveTorqueNm: number;
  readonly gearRatio: number;
  readonly transmissionType: GearboxType;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function getGearboxType(
  definition: PowertrainDefinition["transmission"],
): GearboxType {
  return definition.gearboxType ?? (definition.gearRatios.length > 1 ? "sequential" : "single-speed");
}

export function createPowertrainState(
  definition: PowertrainDefinition,
): PowertrainState {
  const transmissionType = getGearboxType(definition.transmission);
  return Object.freeze({
    engineAngularVelocityRadPerS:
      definition.engine.idleRpm * RADIAN_PER_SECOND_PER_RPM,
    currentGear: transmissionType === "single-speed" ? 1 : 0,
    revLimiterActive: false,
    shiftUpHeld: false,
    shiftDownHeld: false,
    engineTorqueNm: 0,
    clutchTorqueNm: 0,
    axleTorqueNm: 0,
    clutchSlipRpm: 0,
    clutchEngagement: 0,
  });
}

function clutchEngagementFraction(
  definition: PowertrainDefinition["transmission"],
  engineRpm: number,
  manualClutch: number,
): number {
  const clutchType = definition.clutchType ??
    (getGearboxType(definition) === "sequential" ? "manual" : "centrifugal");
  if (clutchType === "manual") return 1 - clamp(manualClutch, 0, 1);

  const start = definition.clutchEngagementRpm;
  const full = definition.clutchFullEngagementRpm ?? start + 1200;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(full) ||
    start < 0 ||
    full <= start
  ) {
    throw new RangeError("Centrifugal clutch engagement RPM range is invalid.");
  }
  const linear = clamp((engineRpm - start) / (full - start), 0, 1);
  return linear * linear * (3 - 2 * linear);
}

function gearRatioForState(
  transmission: PowertrainDefinition["transmission"],
  gear: number,
): number {
  if (gear === 0) return 0;
  const ratio = transmission.gearRatios[gear - 1];
  if (ratio === undefined) return 0;
  return ratio * transmission.finalDriveRatio;
}

/** Create the initial powertrain state. Shifter karts start in neutral; single-speed karts are fixed in gear 1. */
export function stepPowertrain(
  definition: PowertrainDefinition,
  priorState: PowertrainState,
  input: InputCommand,
  rearAxleAngularVelocityRadPerS: number,
  rearAxleInertiaKgM2: number,
  rearAxleExternalTorqueNm: number,
  timestepSeconds: number,
): PowertrainStepResult {
  const transmission = definition.transmission;
  const engine = definition.engine;
  const numeric = [
    rearAxleAngularVelocityRadPerS,
    rearAxleInertiaKgM2,
    rearAxleExternalTorqueNm,
    timestepSeconds,
  ];
  if (numeric.some((value) => !Number.isFinite(value))) {
    throw new RangeError("Powertrain load, axle state and timestep must be finite.");
  }
  if (rearAxleInertiaKgM2 <= 0 || timestepSeconds <= 0) {
    throw new RangeError("Powertrain axle inertia and timestep must be positive.");
  }

  const transmissionType = getGearboxType(transmission);
  let currentGear = priorState.currentGear;
  const shiftUp = Boolean(input.shiftUp) && !priorState.shiftUpHeld;
  const shiftDown = Boolean(input.shiftDown) && !priorState.shiftDownHeld;

  if (transmissionType === "single-speed") {
    currentGear = 1;
  } else if ((input.clutch ?? 0) >= 0.5) {
    if (shiftUp && !shiftDown) {
      currentGear = Math.min(transmission.gearRatios.length, currentGear + 1);
    } else if (shiftDown && !shiftUp) {
      currentGear = Math.max(0, currentGear - 1);
    }
  }

  const preStepRpm = priorState.engineAngularVelocityRadPerS * RPM_PER_RADIAN_PER_SECOND;
  const engineTorque = calculateEngineTorque(
    engine,
    priorState.engineAngularVelocityRadPerS,
    input.throttle,
    priorState.revLimiterActive,
  );
  const gearRatio = gearRatioForState(transmission, currentGear);
  const clutchEngagement = gearRatio > 0
    ? clutchEngagementFraction(transmission, preStepRpm, input.clutch ?? 0)
    : 0;
  const clutchCapacityNm = transmission.clutchMaximumTorqueNm * clutchEngagement;
  const clutchSlipRadPerS =
    priorState.engineAngularVelocityRadPerS - rearAxleAngularVelocityRadPerS * gearRatio;
  const efficiency = transmission.drivelineEfficiency ?? 0.94;
  if (!Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 1) {
    throw new RangeError("Driveline efficiency must be in (0, 1].");
  }

  let clutchTorqueNm = 0;
  if (clutchCapacityNm > 0 && gearRatio > 0) {
    // Solve the one-step clutch impulse against the actual engine and rear-axle inertias.
    // The requested torque would remove the relative shaft speed in this fixed tick while also
    // accounting for net crank torque and tyre/brake load on the axle; capacity limits transmitted torque.
    const engineFreeAcceleration =
      engineTorque.netTorqueNm / engine.rotationalInertiaKgM2;
    const axleFreeAcceleration = rearAxleExternalTorqueNm / rearAxleInertiaKgM2;
    const relativeSpeedCorrection = clutchSlipRadPerS / timestepSeconds;
    const effectiveInverseInertia =
      1 / engine.rotationalInertiaKgM2 +
      (gearRatio * gearRatio * efficiency) / rearAxleInertiaKgM2;
    const requestedClutchTorque =
      (relativeSpeedCorrection + engineFreeAcceleration - gearRatio * axleFreeAcceleration) /
      effectiveInverseInertia;
    clutchTorqueNm = clamp(requestedClutchTorque, -clutchCapacityNm, clutchCapacityNm);
  }

  const axleDriveTorqueNm = clutchTorqueNm * gearRatio * efficiency;
  const engineAngularAcceleration =
    (engineTorque.netTorqueNm - clutchTorqueNm) / engine.rotationalInertiaKgM2;
  const engineAngularVelocityRadPerS = Math.max(
    0,
    priorState.engineAngularVelocityRadPerS + engineAngularAcceleration * timestepSeconds,
  );
  const postStepRpm = engineAngularVelocityRadPerS * RPM_PER_RADIAN_PER_SECOND;
  const revLimiterHysteresis = engine.revLimiterHysteresisRpm ?? 250;
  const revLimiterActive = engineTorque.revLimiterActive
    ? postStepRpm > engine.maximumRpm - revLimiterHysteresis
    : postStepRpm >= engine.maximumRpm;
  const clutchSlipRpm =
    (priorState.engineAngularVelocityRadPerS - rearAxleAngularVelocityRadPerS * gearRatio) *
    RPM_PER_RADIAN_PER_SECOND;

  const state: PowertrainState = Object.freeze({
    engineAngularVelocityRadPerS,
    currentGear,
    revLimiterActive,
    shiftUpHeld: Boolean(input.shiftUp),
    shiftDownHeld: Boolean(input.shiftDown),
    engineTorqueNm: engineTorque.netTorqueNm,
    clutchTorqueNm,
    axleTorqueNm: axleDriveTorqueNm,
    clutchSlipRpm,
    clutchEngagement,
  });

  return Object.freeze({ state, axleDriveTorqueNm, gearRatio, transmissionType });
}

export function createEngineTelemetry(
  definition: PowertrainDefinition,
  state: PowertrainState,
  throttle: number,
): EngineTelemetry {
  const transmissionType = getGearboxType(definition.transmission);
  const rpm = state.engineAngularVelocityRadPerS * RPM_PER_RADIAN_PER_SECOND;
  const gearCount = definition.transmission.gearRatios.length;
  return Object.freeze({
    rpm,
    torqueNm: state.engineTorqueNm,
    throttle,
    gear: state.currentGear,
    gearCount,
    clutchSlipRpm: state.clutchSlipRpm,
    clutchTorqueNm: state.clutchTorqueNm,
    axleTorqueNm: state.axleTorqueNm,
    clutchEngaged: state.clutchEngagement >= 0.5,
    engineState: state.revLimiterActive
      ? "rev-limited"
      : rpm < definition.engine.idleRpm * 0.45
        ? "stalled"
        : "running",
    transmissionType,
    gearIndicatorVisible: transmissionType === "sequential",
  });
}
