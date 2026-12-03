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
  readonly torqueCurve: readonly TorquePoint[];
  readonly engineBrakingTorqueNm: number;
}

export interface TransmissionDefinition {
  readonly gearRatios: readonly number[];
  readonly finalDriveRatio: number;
  readonly drivenAxle: "rear";
  readonly rearAxle: "locked-live-axle";
  readonly clutchEngagementRpm: number;
  readonly clutchMaximumTorqueNm: number;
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
  /** Optional until the dedicated powertrain stage is implemented. */
  readonly powertrain?: PowertrainDefinition;
  /** Service brakes are modeled independently; engine and drivetrain torque are not. */
  readonly brakes?: BrakeDefinition;
}
