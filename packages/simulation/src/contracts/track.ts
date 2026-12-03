import type { Pose3, Vec3 } from "./primitives";

export interface TrackControlPoint {
  /** World-space centreline position in metres; Y is the road elevation. */
  readonly position: Vec3;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  /** Positive banking raises the road's right edge around the forward axis. */
  readonly bankingRad: number;
  readonly surfaceId: string;
}

/** Semantic surface class; physics is defined by the coefficient fields, never by this label. */
export type TrackSurfaceType = "asphalt" | "painted" | "concrete" | "gravel" | "grass" | "custom";

export interface TrackSurfaceDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly surfaceType?: TrackSurfaceType;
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

/** A closed circuit: centreline control points are ordered and the final segment wraps to point zero. */
export interface TrackDefinition {
  readonly id: string;
  readonly version: number;
  readonly displayName: string;
  readonly coordinateSystem: "right-handed-y-up";
  /** Target geometry spacing in metres; generated samples are uniform and no farther apart than this value. */
  readonly sampleSpacingM: number;
  readonly centerline: readonly TrackControlPoint[];
  readonly surfaces: readonly TrackSurfaceDefinition[];
  readonly startFinish: TrackGateDefinition;
  readonly sectors: readonly TrackSectorDefinition[];
  readonly spawns: readonly TrackSpawnDefinition[];
}
