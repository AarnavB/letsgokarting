import type { Pose3, Vec3, WheelCorner, WheelSet } from "./primitives";
import type { GearboxType } from "./vehicle";

export interface InputCommand {
  /** Normalized steering request in [-1, 1]. */
  readonly steering: number;
  /** Normalized pedal requests in [0, 1]. */
  readonly throttle: number;
  readonly brake: number;
  /** Rising-edge sequential upshift request. Ignored by single-speed transmissions. */
  readonly shiftUp?: boolean;
  /** Rising-edge sequential downshift request. Ignored by single-speed transmissions. */
  readonly shiftDown?: boolean;
  /** Manual clutch pedal: 0 is engaged, 1 is fully disengaged. Ignored by centrifugal clutches. */
  readonly clutch?: number;
}

export interface EngineTelemetry {
  /** Actual crankshaft speed derived from integrated engine angular velocity. */
  readonly rpm: number;
  /** Net crankshaft torque after engine drag/braking and before clutch reaction. */
  readonly torqueNm: number;
  readonly throttle: number;
  /** Current forward gear number; 0 denotes neutral. */
  readonly gear: number;
  readonly gearCount: number;
  /** Signed crankshaft-to-gearbox-input speed difference. */
  readonly clutchSlipRpm: number;
  readonly clutchTorqueNm: number;
  readonly axleTorqueNm: number;
  readonly clutchEngaged: boolean;
  readonly engineState: "running" | "rev-limited" | "stalled";
  readonly transmissionType: GearboxType;
  /** False for single-speed karts so the HUD does not draw a fictional selector. */
  readonly gearIndicatorVisible: boolean;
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
  /** Actual drive torque applied to this wheel/axle share; zero on non-driven wheels. */
  readonly driveTorqueNm: number;
  readonly hubPositionWorldM: Vec3;
  readonly pointVelocityWorldMps: Vec3;
  readonly longitudinalVelocityMps: number;
  readonly lateralVelocityMps: number;
  /** Null when the wheel ray did not hit a surface within the tyre radius. */
  readonly contactPointWorldM: Vec3 | null;
  readonly contactNormalWorld: Vec3 | null;
  /** Present for real environment contacts; identifies the resolved collider material. */
  readonly surfaceId?: string;
  readonly surfaceGripScale?: number;
  readonly rollingResistanceScale?: number;
  readonly roughnessScale?: number;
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
  /** Absent for chassis-only/no-powertrain configurations. */
  readonly engine?: EngineTelemetry;
  readonly wheels?: WheelSet<WheelTelemetry>;
}

export interface WheelRenderPose {
  readonly pose: Pose3;
  readonly spinAngleRad: number;
}

/**
 * Immutable physics state captured after a completed fixed step.
 * Engine telemetry is absent when no powertrain is configured; tyre temperatures are not simulated.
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
  readonly powertrain?: EngineTelemetry;
  readonly telemetry?: VehicleTelemetry;
}
