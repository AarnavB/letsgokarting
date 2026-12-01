import type { Pose3, Vec3 } from "./primitives";

export interface TrackControlPoint {
  readonly position: Vec3;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  readonly bankingRad: number;
  readonly surfaceId: string;
}

export interface TrackSurfaceDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly gripScale: number;
  readonly rollingResistanceScale: number;
  readonly roughnessScale: number;
  readonly referenceTemperatureC: number;
}

export interface TrackGateDefinition {
  readonly id: string;
  readonly start: Vec3;
  readonly end: Vec3;
  /** Horizontal/3D forward direction used to reject reverse crossings. */
  readonly forwardNormal: Vec3;
}

export interface TrackSectorDefinition {
  readonly id: string;
  readonly name: string;
  readonly gate: TrackGateDefinition;
}

export interface TrackSpawnDefinition {
  readonly id: string;
  readonly pose: Pose3;
}

export interface TrackDefinition {
  readonly id: string;
  readonly version: number;
  readonly displayName: string;
  readonly coordinateSystem: "right-handed-y-up";
  readonly sampleSpacingM: number;
  readonly centerline: readonly TrackControlPoint[];
  readonly surfaces: readonly TrackSurfaceDefinition[];
  readonly startFinish: TrackGateDefinition;
  readonly sectors: readonly TrackSectorDefinition[];
  readonly spawns: readonly TrackSpawnDefinition[];
}
