import type { Vec3, WheelCorner, WheelSet } from "./primitives";

export interface KartDimensions {
  readonly lengthM: number;
  readonly widthM: number;
  readonly heightM: number;
}

export interface ChassisDefinition {
  readonly massKg: number;
  readonly dimensions: KartDimensions;
  /** Chassis-local center of mass, in meters. */
  readonly centerOfMassLocalM: Vec3;
  /** Optional measured yaw inertia; otherwise derive from the chassis envelope. */
  readonly yawInertiaKgM2?: number;
}

export interface SteeringDefinition {
  readonly wheelbaseM: number;
  readonly frontTrackM: number;
  /** Maximum center road-wheel angle, not steering-wheel rotation. */
  readonly maxRoadWheelAngleRad: number;
  /** 1 means ideal Ackermann; 0 means parallel steering. */
  readonly ackermannFactor: number;
}

export interface TyreDefinition {
  readonly model: "fiala-brush";
  readonly radiusM: number;
  readonly widthM: number;
  readonly massKg: number;
  readonly rotationalInertiaKgM2: number;
  readonly peakFrictionCoefficient: number;
  /** Longitudinal brush stiffness in newtons per unit slip ratio. */
  readonly longitudinalStiffnessN: number;
  readonly corneringStiffnessNPerRad: number;
  readonly rollingResistanceCoefficient: number;
  readonly referenceLoadN: number;
  /** Reserved for the later tyre thermal model; no temperature is simulated yet. */
  readonly optimalTemperatureC: number;
  readonly minimumOperatingTemperatureC: number;
  readonly maximumOperatingTemperatureC: number;
  readonly thermalCapacityJPerC: number;
  readonly coolingCoefficientWPerC: number;
}

export interface WheelDefinition {
  readonly corner: WheelCorner;
  /** Wheel hub location relative to chassis origin, in meters. */
  readonly hubPositionLocalM: Vec3;
  readonly steerable: boolean;
  readonly driven: boolean;
  readonly tyre: TyreDefinition;
}

export interface BrakeDefinition {
  /** Maximum service-brake torque applied independently at each wheel for brake input 1. */
  readonly maximumWheelTorqueNm: number;
}

export interface TorquePoint {
  readonly rpm: number;
  readonly torqueNm: number;
}

export interface EngineDefinition {
  readonly idleRpm: number;
  readonly maximumRpm: number;
  readonly rotationalInertiaKgM2: number;
  /** Ordered engine crankshaft full-load torque samples; interpolated linearly between points. */
  readonly torqueCurve: readonly TorquePoint[];
  /** Full-throttle-closed engine braking torque at the crankshaft, in N·m. */
  readonly engineBrakingTorqueNm: number;
  /** Optional constant parasitic crankshaft drag, excluding engine braking. */
  readonly dragTorqueNm?: number;
  /** Optional viscous crankshaft drag coefficient, in N·m per rad/s. */
  readonly dragCoefficientNmPerRadPerS?: number;
  /** Optional low-speed idle governor torque limit, in N·m. */
  readonly idleControlTorqueNm?: number;
  /** Rev limiter releases this many RPM below maximumRpm. Defaults to 250 RPM. */
  readonly revLimiterHysteresisRpm?: number;
}

export type ClutchType = "centrifugal" | "manual";
export type GearboxType = "single-speed" | "sequential";

export interface TransmissionDefinition {
  /** Forward gear ratios in order from first to highest gear. Neutral is represented by gear 0. */
  readonly gearRatios: readonly number[];
  readonly finalDriveRatio: number;
  readonly drivenAxle: "rear";
  readonly rearAxle: "locked-live-axle";
  /** Centrifugal clutch engagement start RPM; also retained as the manual-clutch idle reference. */
  readonly clutchEngagementRpm: number;
  readonly clutchMaximumTorqueNm: number;
  /** Additive fields keep earlier definitions valid; defaults are inferred from gear count. */
  readonly gearboxType?: GearboxType;
  readonly clutchType?: ClutchType;
  /** Full centrifugal clutch engagement RPM. Defaults to clutchEngagementRpm + 1200. */
  readonly clutchFullEngagementRpm?: number;
  /** Fraction of clutch-output torque retained after chain/gear losses. Defaults to 0.94. */
  readonly drivelineEfficiency?: number;
}

export interface PowertrainDefinition {
  readonly engine: EngineDefinition;
  readonly transmission: TransmissionDefinition;
}

export interface KartDefinition {
  readonly id: string;
  readonly version: number;
  readonly displayName: string;
  readonly chassis: ChassisDefinition;
  readonly steering: SteeringDefinition;
  readonly wheels: WheelSet<WheelDefinition>;
  /** Optional until a kart powertrain is selected/configured. */
  readonly powertrain?: PowertrainDefinition;
  /** Service brakes are modeled independently; engine and drivetrain torque are not. */
  readonly brakes?: BrakeDefinition;
}
