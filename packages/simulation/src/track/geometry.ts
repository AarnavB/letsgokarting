import type { Vec3 } from "../contracts/primitives";
import type { TrackDefinition, TrackSurfaceDefinition } from "../contracts/track";
import { approximateClosedSpline, evaluateClosedSplineAt } from "./spline";
import {
  add,
  cross,
  distance,
  dot,
  freezeVec3,
  lerp,
  normalize,
  normalizeOr,
  rotateAroundAxis,
  scale,
  sub,
  transportVector,
  vec3,
} from "./math";
import { assertValidTrackDefinition } from "./validation";

export interface TrackGeometrySample {
  readonly distanceM: number;
  readonly position: Vec3;
  readonly tangent: Vec3;
  /** Road normal after banking, in world coordinates. */
  readonly surfaceNormal: Vec3;
  /** Positive lateral axis points to the kart's right. */
  readonly lateralAxis: Vec3;
  readonly leftEdge: Vec3;
  readonly rightEdge: Vec3;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  readonly trackWidthM: number;
  readonly bankingRad: number;
  readonly surfaceId: string;
}

export interface TrackGeometry {
  readonly trackId: string;
  readonly version: number;
  readonly lengthM: number;
  readonly sampleSpacingM: number;
  readonly samples: readonly TrackGeometrySample[];
  /** Interleaved left/right road vertices, two per canonical centreline sample. */
  readonly roadVertices: readonly Vec3[];
  readonly roadVertexNormals: readonly Vec3[];
  /** Triangle-list indices with upward-facing winding, including the closing seam. */
  readonly roadIndices: readonly number[];
  readonly surfaces: Readonly<Record<string, TrackSurfaceDefinition>>;
}

interface DenseEntry {
  readonly parameter: number;
  readonly position: Vec3;
  readonly cumulativeDistanceM: number;
}

function findDenseSegment(
  entries: readonly DenseEntry[],
  targetDistanceM: number,
): { readonly a: DenseEntry; readonly b: DenseEntry; readonly fraction: number } {
  let low = 0;
  let high = entries.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (entries[middle]!.cumulativeDistanceM < targetDistanceM) low = middle + 1;
    else high = middle;
  }
  const bIndex = Math.max(1, low);
  const a = entries[bIndex - 1]!;
  const b = entries[bIndex]!;
  const span = b.cumulativeDistanceM - a.cumulativeDistanceM;
  return { a, b, fraction: span > 1e-9 ? (targetDistanceM - a.cumulativeDistanceM) / span : 0 };
}

function buildArcLengthTable(definition: TrackDefinition): {
  readonly entries: readonly DenseEntry[];
  readonly lengthM: number;
} {
  const dense = approximateClosedSpline(definition.centerline, 40);
  const entries: DenseEntry[] = [];
  let cumulativeDistanceM = 0;
  for (let index = 0; index < dense.length; index += 1) {
    const current = dense[index]!;
    if (index > 0)
      cumulativeDistanceM += distance(dense[index - 1]!.point.position, current.point.position);
    entries.push({
      parameter: current.segmentIndex + current.t,
      position: current.point.position,
      cumulativeDistanceM,
    });
  }
  cumulativeDistanceM += distance(
    dense[dense.length - 1]!.point.position,
    dense[0]!.point.position,
  );
  entries.push({
    parameter: definition.centerline.length,
    position: dense[0]!.point.position,
    cumulativeDistanceM,
  });
  return { entries, lengthM: cumulativeDistanceM };
}

function initialFrame(tangent: Vec3): { readonly side: Vec3; readonly up: Vec3 } {
  let referenceUp = vec3(0, 1, 0);
  if (Math.abs(dot(tangent, referenceUp)) > 0.94) referenceUp = vec3(0, 0, 1);
  const side = normalize(cross(tangent, referenceUp));
  return { side, up: normalize(cross(side, tangent)) };
}

function freezeSample(sample: TrackGeometrySample): TrackGeometrySample {
  return Object.freeze({
    ...sample,
    position: freezeVec3(sample.position),
    tangent: freezeVec3(sample.tangent),
    surfaceNormal: freezeVec3(sample.surfaceNormal),
    lateralAxis: freezeVec3(sample.lateralAxis),
    leftEdge: freezeVec3(sample.leftEdge),
    rightEdge: freezeVec3(sample.rightEdge),
  });
}

/** Generate the one canonical, deterministic road representation used by rendering and collision adapters. */
export function generateTrackGeometry(definition: TrackDefinition): TrackGeometry {
  assertValidTrackDefinition(definition);
  const { entries, lengthM } = buildArcLengthTable(definition);
  if (!Number.isFinite(lengthM) || lengthM < 10)
    throw new Error("Track spline length must be at least 10 metres.");
  const sampleCount = Math.max(16, Math.ceil(lengthM / definition.sampleSpacingM));
  const sampleSpacingM = lengthM / sampleCount;
  const raw = Array.from({ length: sampleCount }, (_, index) => {
    const targetDistanceM = index * sampleSpacingM;
    const { a, b, fraction } = findDenseSegment(entries, targetDistanceM);
    const parameter = lerp(a.parameter, b.parameter, fraction);
    return {
      distanceM: targetDistanceM,
      ...evaluateClosedSplineAt(definition.centerline, parameter),
    };
  });

  const tangents = raw.map((_, index) => {
    const previous = raw[(index - 1 + sampleCount) % sampleCount]!.position;
    const next = raw[(index + 1) % sampleCount]!.position;
    return normalize(sub(next, previous));
  });

  // Parallel transport avoids Frenet-frame flips at zero-curvature points and hairpins.
  const unbankedSide: Vec3[] = new Array(sampleCount);
  const unbankedUp: Vec3[] = new Array(sampleCount);
  const firstFrame = initialFrame(tangents[0]!);
  unbankedSide[0] = firstFrame.side;
  unbankedUp[0] = firstFrame.up;
  for (let index = 1; index < sampleCount; index += 1) {
    const transported = transportVector(
      unbankedSide[index - 1]!,
      tangents[index - 1]!,
      tangents[index]!,
    );
    const side = normalizeOr(
      sub(transported, scale(tangents[index]!, dot(transported, tangents[index]!))),
      unbankedSide[index - 1]!,
    );
    unbankedSide[index] = side;
    unbankedUp[index] = normalize(cross(side, tangents[index]!));
  }

  // Distribute the residual roll around the loop so the final-to-first frame closes cleanly.
  const transportedAtSeam = transportVector(
    unbankedSide[sampleCount - 1]!,
    tangents[sampleCount - 1]!,
    tangents[0]!,
  );
  const seamAngle = Math.atan2(
    dot(tangents[0]!, cross(transportedAtSeam, unbankedSide[0]!)),
    dot(transportedAtSeam, unbankedSide[0]!),
  );

  const samples: TrackGeometrySample[] = raw.map((entry, index) => {
    const correction = seamAngle * (index / sampleCount);
    const correctedSide = normalize(
      rotateAroundAxis(unbankedSide[index]!, tangents[index]!, correction),
    );
    const correctedUp = normalize(cross(correctedSide, tangents[index]!));
    const side = normalize(rotateAroundAxis(correctedSide, tangents[index]!, -entry.bankingRad));
    const normal = normalize(rotateAroundAxis(correctedUp, tangents[index]!, -entry.bankingRad));
    return freezeSample({
      distanceM: entry.distanceM,
      position: entry.position,
      tangent: tangents[index]!,
      surfaceNormal: normal,
      lateralAxis: side,
      leftEdge: sub(entry.position, scale(side, entry.leftWidthM)),
      rightEdge: add(entry.position, scale(side, entry.rightWidthM)),
      leftWidthM: entry.leftWidthM,
      rightWidthM: entry.rightWidthM,
      trackWidthM: entry.leftWidthM + entry.rightWidthM,
      bankingRad: entry.bankingRad,
      surfaceId: entry.surfaceId,
    });
  });

  const roadVertices: Vec3[] = [];
  const roadVertexNormals: Vec3[] = [];
  const roadIndices: number[] = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const sample = samples[index]!;
    roadVertices.push(sample.leftEdge, sample.rightEdge);
    roadVertexNormals.push(sample.surfaceNormal, sample.surfaceNormal);
    const next = (index + 1) % sampleCount;
    const left = index * 2;
    const right = left + 1;
    const nextLeft = next * 2;
    const nextRight = nextLeft + 1;
    // left -> right -> nextLeft has an upward-facing normal for +X-right/-Z-forward.
    roadIndices.push(left, right, nextLeft, right, nextRight, nextLeft);
  }

  const surfaceMap: Record<string, TrackSurfaceDefinition> = Object.create(null) as Record<
    string,
    TrackSurfaceDefinition
  >;
  for (const surface of definition.surfaces) surfaceMap[surface.id] = Object.freeze({ ...surface });

  return Object.freeze({
    trackId: definition.id,
    version: definition.version,
    lengthM,
    sampleSpacingM,
    samples: Object.freeze(samples),
    roadVertices: Object.freeze(roadVertices.map(freezeVec3)),
    roadVertexNormals: Object.freeze(roadVertexNormals.map(freezeVec3)),
    roadIndices: Object.freeze(roadIndices),
    surfaces: Object.freeze(surfaceMap),
  });
}
