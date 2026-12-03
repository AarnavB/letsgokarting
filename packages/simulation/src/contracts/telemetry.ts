import type { Pose3, Vec3, WheelCorner, WheelSet } from "./primitives";

export interface InputCommand {
  /** Normalized steering request in [-1, 1]. */
  readonly steering: number;
  /** Normalized pedal requests in [0, 1]. Throttle has no engine before the powertrain stage. */
  readonly throttle: number;
  readonly brake: number;
}

export interface EngineTelemetry {
  readonly rpm: number;
  readonly torqueNm: number;
  readonly throttle: number;
  readonly gear: number;
  readonly clutchSlipRpm: number;
}

export interface WheelTelemetry {
  readonly corner: WheelCorner;
  readonly inContact: boolean;
  readonly normalLoadN: number;
  readonly angularVelocityRadPerS: number;
  readonly steerAngleRad: number;
  readonly longitudinalSlipRatio: number;
  readonly slipAngleRad: number;
  readonly longitudinalForceN: number;
  readonly lateralForceN: number;
  readonly temperatureC: number;
}

/** Snapshot form of wheel telemetry before a thermal model exists. */
export interface WheelDynamicsSnapshot extends Omit<WheelTelemetry, "temperatureC"> {
  readonly tyreRadiusM: number;
  readonly tyreWidthM: number;
  readonly hubPositionWorldM: Vec3;
  readonly pointVelocityWorldMps: Vec3;
  readonly longitudinalVelocityMps: number;
  readonly lateralVelocityMps: number;
  /** Null when the wheel ray did not hit a surface within the tyre radius. */
  readonly contactPointWorldM: Vec3 | null;
  readonly contactNormalWorld: Vec3 | null;
}

export interface VehicleTelemetry {
  readonly tick: number;
  readonly simulationTimeS: number;
  readonly speedMps: number;
  readonly velocityWorldMps: Vec3;
  readonly accelerationWorldMps2: Vec3;
  readonly yawRateRadPerS: number;
  readonly longitudinalG: number;
  readonly lateralG: number;
  readonly engine: EngineTelemetry;
  readonly wheels: WheelSet<WheelTelemetry>;
}

export interface WheelRenderPose {
  readonly pose: Pose3;
  readonly spinAngleRad: number;
}

/**
 * Immutable physics state captured after a completed fixed step.
 * Engine, transmission and tyre temperature telemetry remain absent until implemented.
 */
export interface SimulationSnapshot {
  readonly tick: number;
  readonly simulationTimeS: number;
  readonly chassisPose: Pose3;
  readonly linearVelocityWorldMps: Vec3;
  readonly angularVelocityWorldRadPerS: Vec3;
  readonly accelerationWorldMps2: Vec3;
  /** The input command latched at the beginning of this snapshot's physics tick. */
  readonly input: InputCommand;
  readonly wheels?: WheelSet<WheelRenderPose>;
  readonly wheelDynamics?: WheelSet<WheelDynamicsSnapshot>;
  readonly telemetry?: VehicleTelemetry;
}
