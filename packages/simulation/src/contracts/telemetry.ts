import type { Pose3, Vec3, WheelCorner, WheelSet } from "./primitives";

export interface InputCommand {
  /** Normalized steering request in [-1, 1]. */
  readonly steering: number;
  /** Normalized pedal requests in [0, 1]. */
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
 * Wheel render poses and full vehicle telemetry are added by later vehicle-system stages.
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
  readonly telemetry?: VehicleTelemetry;
}
