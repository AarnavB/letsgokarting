import type { TrackControlPoint } from "../contracts/track";
import type { Vec3 } from "../contracts/primitives";
import { clamp, distance, lerp, vec3 } from "./math";

export interface SplinePoint {
  readonly position: Vec3;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  readonly bankingRad: number;
  readonly surfaceId: string;
}

export interface SplineParameter {
  readonly segmentIndex: number;
  readonly t: number;
  readonly point: SplinePoint;
}

function pointAt(points: readonly TrackControlPoint[], index: number): TrackControlPoint {
  const count = points.length;
  return points[((index % count) + count) % count]!;
}

function centripetalHermite(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const d01 = Math.max(Math.sqrt(distance(p0, p1)), 1e-4);
  const d12 = Math.max(Math.sqrt(distance(p1, p2)), 1e-4);
  const d23 = Math.max(Math.sqrt(distance(p2, p3)), 1e-4);
  const m1 = vec3(
    ((p1.x - p0.x) / d01 - (p2.x - p0.x) / (d01 + d12) + (p2.x - p1.x) / d12) * d12,
    ((p1.y - p0.y) / d01 - (p2.y - p0.y) / (d01 + d12) + (p2.y - p1.y) / d12) * d12,
    ((p1.z - p0.z) / d01 - (p2.z - p0.z) / (d01 + d12) + (p2.z - p1.z) / d12) * d12,
  );
  const m2 = vec3(
    ((p2.x - p1.x) / d12 - (p3.x - p1.x) / (d12 + d23) + (p3.x - p2.x) / d23) * d12,
    ((p2.y - p1.y) / d12 - (p3.y - p1.y) / (d12 + d23) + (p3.y - p2.y) / d23) * d12,
    ((p2.z - p1.z) / d12 - (p3.z - p1.z) / (d12 + d23) + (p3.z - p2.z) / d23) * d12,
  );
  const t2 = t * t;
  const t3 = t2 * t;
  return vec3(
    (2 * t3 - 3 * t2 + 1) * p1.x +
      (t3 - 2 * t2 + t) * m1.x +
      (-2 * t3 + 3 * t2) * p2.x +
      (t3 - t2) * m2.x,
    (2 * t3 - 3 * t2 + 1) * p1.y +
      (t3 - 2 * t2 + t) * m1.y +
      (-2 * t3 + 3 * t2) * p2.y +
      (t3 - t2) * m2.y,
    (2 * t3 - 3 * t2 + 1) * p1.z +
      (t3 - 2 * t2 + t) * m1.z +
      (-2 * t3 + 3 * t2) * p2.z +
      (t3 - t2) * m2.z,
  );
}

function catmullScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const m1 = 0.5 * (p2 - p0);
  const m2 = 0.5 * (p3 - p1);
  const t2 = t * t;
  const t3 = t2 * t;
  const value =
    (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2;
  // Widths and banking should not overshoot the segment's control values.
  return clamp(value, Math.min(p1, p2), Math.max(p1, p2));
}

export function evaluateSplineSegment(
  points: readonly TrackControlPoint[],
  segmentIndex: number,
  rawT: number,
): SplinePoint {
  const t = clamp(rawT, 0, 1);
  const p0 = pointAt(points, segmentIndex - 1);
  const p1 = pointAt(points, segmentIndex);
  const p2 = pointAt(points, segmentIndex + 1);
  const p3 = pointAt(points, segmentIndex + 2);
  return {
    position: centripetalHermite(p0.position, p1.position, p2.position, p3.position, t),
    leftWidthM: catmullScalar(p0.leftWidthM, p1.leftWidthM, p2.leftWidthM, p3.leftWidthM, t),
    rightWidthM: catmullScalar(p0.rightWidthM, p1.rightWidthM, p2.rightWidthM, p3.rightWidthM, t),
    bankingRad: catmullScalar(p0.bankingRad, p1.bankingRad, p2.bankingRad, p3.bankingRad, t),
    surfaceId: t < 0.5 ? p1.surfaceId : p2.surfaceId,
  };
}

export function evaluateSplineParameter(
  points: readonly TrackControlPoint[],
  segmentIndex: number,
  t: number,
): SplinePoint {
  const count = points.length;
  const wholeSegments = Math.floor(t);
  const normalized = t - wholeSegments;
  return evaluateSplineSegment(points, (segmentIndex + wholeSegments + count) % count, normalized);
}

export function approximateClosedSpline(
  points: readonly TrackControlPoint[],
  subdivisionsPerSegment = 24,
): readonly SplineParameter[] {
  const result: SplineParameter[] = [];
  for (let segmentIndex = 0; segmentIndex < points.length; segmentIndex += 1) {
    for (let step = 0; step < subdivisionsPerSegment; step += 1) {
      const t = step / subdivisionsPerSegment;
      result.push({ segmentIndex, t, point: evaluateSplineSegment(points, segmentIndex, t) });
    }
  }
  return result;
}

export function evaluateClosedSplineAt(
  points: readonly TrackControlPoint[],
  parameter: number,
): SplinePoint {
  const wrapped = ((parameter % points.length) + points.length) % points.length;
  const segmentIndex = Math.floor(wrapped);
  return evaluateSplineSegment(points, segmentIndex, wrapped - segmentIndex);
}

export function interpolateSplineParameter(
  a: SplineParameter,
  b: SplineParameter,
  t: number,
): SplineParameter {
  if (a.segmentIndex === b.segmentIndex) {
    const parameter = lerp(a.t, b.t, t);
    return { segmentIndex: a.segmentIndex, t: parameter, point: a.point };
  }
  return t < 0.5 ? a : b;
}
