import type { Vec3 } from "../contracts/primitives";
import type { TrackSurfaceDefinition } from "../contracts/track";
import type { TrackGeometry, TrackGeometrySample } from "./geometry";
import {
  add,
  clamp,
  dot,
  lerp,
  lerpVec3,
  length,
  normalizeOr,
  scale,
  sub,
  wrapDistance,
} from "./math";

export interface TrackPositionSample {
  readonly distanceM: number;
  readonly position: Vec3;
  readonly tangent: Vec3;
  readonly surfaceNormal: Vec3;
  readonly lateralAxis: Vec3;
  readonly leftEdge: Vec3;
  readonly rightEdge: Vec3;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  readonly trackWidthM: number;
  readonly bankingRad: number;
  readonly surfaceId: string;
}

export interface TrackProjection {
  readonly segmentIndex: number;
  readonly distanceM: number;
  readonly position: Vec3;
  readonly distanceToCenterlineM: number;
  /** Signed offset from centreline; positive is right, negative is left. */
  readonly lateralOffsetM: number;
  readonly normalOffsetM: number;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  readonly surfaceId: string;
  readonly tangent: Vec3;
  readonly surfaceNormal: Vec3;
  readonly lateralAxis: Vec3;
}

export interface TrackBoundaryOptions {
  readonly marginM?: number;
  readonly maxNormalDistanceM?: number;
}

function interpolateSample(
  a: TrackGeometrySample,
  b: TrackGeometrySample,
  t: number,
  distanceM: number,
): TrackPositionSample {
  const tangent = normalizeOr(lerpVec3(a.tangent, b.tangent, t), a.tangent);
  const lateralAxis = normalizeOr(lerpVec3(a.lateralAxis, b.lateralAxis, t), a.lateralAxis);
  const surfaceNormal = normalizeOr(lerpVec3(a.surfaceNormal, b.surfaceNormal, t), a.surfaceNormal);
  const leftWidthM = lerp(a.leftWidthM, b.leftWidthM, t);
  const rightWidthM = lerp(a.rightWidthM, b.rightWidthM, t);
  return {
    distanceM,
    position: lerpVec3(a.position, b.position, t),
    tangent,
    surfaceNormal,
    lateralAxis,
    leftEdge: lerpVec3(a.leftEdge, b.leftEdge, t),
    rightEdge: lerpVec3(a.rightEdge, b.rightEdge, t),
    leftWidthM,
    rightWidthM,
    trackWidthM: leftWidthM + rightWidthM,
    bankingRad: lerp(a.bankingRad, b.bankingRad, t),
    surfaceId: t < 0.5 ? a.surfaceId : b.surfaceId,
  };
}

export function sampleTrackAtDistance(
  geometry: TrackGeometry,
  distanceM: number,
): TrackPositionSample {
  const wrappedDistance = wrapDistance(distanceM, geometry.lengthM);
  const spacing = geometry.sampleSpacingM;
  const index = Math.min(geometry.samples.length - 1, Math.floor(wrappedDistance / spacing));
  const next = (index + 1) % geometry.samples.length;
  const startDistance = geometry.samples[index]!.distanceM;
  const span =
    next === 0
      ? geometry.lengthM - startDistance
      : geometry.samples[next]!.distanceM - startDistance;
  const t = span > 1e-9 ? clamp((wrappedDistance - startDistance) / span, 0, 1) : 0;
  return interpolateSample(geometry.samples[index]!, geometry.samples[next]!, t, wrappedDistance);
}

function projectOntoSegment(
  geometry: TrackGeometry,
  segmentIndex: number,
  worldPosition: Vec3,
): TrackProjection {
  const a = geometry.samples[segmentIndex]!;
  const b = geometry.samples[(segmentIndex + 1) % geometry.samples.length]!;
  const segment = sub(b.position, a.position);
  const segmentLengthSquared = dot(segment, segment);
  const t =
    segmentLengthSquared > 1e-12
      ? clamp(dot(sub(worldPosition, a.position), segment) / segmentLengthSquared, 0, 1)
      : 0;
  const position = add(a.position, scale(segment, t));
  const lateralAxis = normalizeOr(lerpVec3(a.lateralAxis, b.lateralAxis, t), a.lateralAxis);
  const surfaceNormal = normalizeOr(lerpVec3(a.surfaceNormal, b.surfaceNormal, t), a.surfaceNormal);
  const tangent = normalizeOr(lerpVec3(a.tangent, b.tangent, t), a.tangent);
  const offset = sub(worldPosition, position);
  const lateralOffsetM = dot(offset, lateralAxis);
  const normalOffsetM = dot(offset, surfaceNormal);
  const distanceM = a.distanceM + t * geometry.sampleSpacingM;
  const leftWidthM = lerp(a.leftWidthM, b.leftWidthM, t);
  const rightWidthM = lerp(a.rightWidthM, b.rightWidthM, t);
  return {
    segmentIndex,
    distanceM: wrapDistance(distanceM, geometry.lengthM),
    position,
    distanceToCenterlineM: length(offset),
    lateralOffsetM,
    normalOffsetM,
    leftWidthM,
    rightWidthM,
    surfaceId: t < 0.5 ? a.surfaceId : b.surfaceId,
    tangent,
    surfaceNormal,
    lateralAxis,
  };
}

export function findNearestTrackSegments(
  geometry: TrackGeometry,
  worldPosition: Vec3,
  limit = 4,
): readonly TrackProjection[] {
  if (!Number.isInteger(limit) || limit < 1)
    throw new Error("Nearest segment limit must be a positive integer.");
  const projections = geometry.samples.map((_, index) =>
    projectOntoSegment(geometry, index, worldPosition),
  );
  projections.sort((a, b) => a.distanceToCenterlineM - b.distanceToCenterlineM);
  return Object.freeze(
    projections.slice(0, Math.min(limit, projections.length)).map((entry) => Object.freeze(entry)),
  );
}

export function projectPositionOntoTrack(
  geometry: TrackGeometry,
  worldPosition: Vec3,
): TrackProjection {
  if (![worldPosition.x, worldPosition.y, worldPosition.z].every(Number.isFinite)) {
    throw new Error("World position must contain finite coordinates.");
  }
  return findNearestTrackSegments(geometry, worldPosition, 1)[0]!;
}

export function calculateLongitudinalTrackDistance(
  geometry: TrackGeometry,
  fromDistanceM: number,
  toDistanceM: number,
): number {
  return wrapDistance(toDistanceM - fromDistanceM, geometry.lengthM);
}

export function calculateLateralOffset(geometry: TrackGeometry, worldPosition: Vec3): number {
  return projectPositionOntoTrack(geometry, worldPosition).lateralOffsetM;
}

export function isWithinTrackBoundaries(
  geometry: TrackGeometry,
  worldPosition: Vec3,
  options: TrackBoundaryOptions = {},
): boolean {
  const projection = projectPositionOntoTrack(geometry, worldPosition);
  const marginM = options.marginM ?? 0;
  const maxNormalDistanceM = options.maxNormalDistanceM ?? 2.5;
  if (!Number.isFinite(marginM) || marginM < 0)
    throw new Error("Boundary margin must be a non-negative finite value.");
  if (!Number.isFinite(maxNormalDistanceM) || maxNormalDistanceM < 0)
    throw new Error("Maximum normal distance must be a non-negative finite value.");
  return (
    projection.lateralOffsetM >= -projection.leftWidthM + marginM &&
    projection.lateralOffsetM <= projection.rightWidthM - marginM &&
    Math.abs(projection.normalOffsetM) <= maxNormalDistanceM
  );
}

export function resolveSurfaceAtProjection(
  geometry: TrackGeometry,
  projection: TrackProjection,
): TrackSurfaceDefinition {
  const surface = geometry.surfaces[projection.surfaceId];
  if (!surface)
    throw new Error("Track geometry references unknown surface '" + projection.surfaceId + "'.");
  return surface;
}

export function resolveSurfaceAtPosition(
  geometry: TrackGeometry,
  worldPosition: Vec3,
): TrackSurfaceDefinition {
  return resolveSurfaceAtProjection(geometry, projectPositionOntoTrack(geometry, worldPosition));
}
