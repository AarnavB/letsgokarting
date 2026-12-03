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

export type TrackFeatureKind = "kerb" | "safety-barrier" | "tyre-barrier" | "trackside-object";
export type TrackFeatureSide = "left" | "right" | "both";
export type TrackObjectType = "marshal-post" | "light-pole" | "direction-sign";

/**
 * Feature placement follows normalized circuit distance so it stays aligned with regenerated
 * canonical geometry if spline density or approximation precision changes.
 */
export interface TrackFeatureDefinition {
  readonly id: string;
  readonly kind: TrackFeatureKind;
  readonly side: TrackFeatureSide;
  readonly startFraction: number;
  readonly endFraction: number;
  /** Distance from the corresponding canonical road edge to the feature's inner edge. */
  readonly offsetFromEdgeM: number;
  /** Lateral width for kerbs/barriers, or lateral footprint for a trackside object. */
  readonly widthM: number;
  readonly heightM: number;
  /** Longitudinal length of each repeated barrier/object segment. */
  readonly segmentLengthM: number;
  readonly surfaceId?: string;
  readonly objectType?: TrackObjectType;
  readonly color?: string;
}

export interface TrackEnvironmentDefinition {
  readonly grassWidthM: number;
  readonly runoffWidthM: number;
  readonly grassSurfaceId: string;
  /** Set to a configured surface ID to create a physical, wheel-queryable runoff strip. */
  readonly runoffSurfaceId?: string;
  readonly features: readonly TrackFeatureDefinition[];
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
  /** Optional physical/visual features; older track definitions remain valid without this field. */
  readonly environment?: TrackEnvironmentDefinition;
}
