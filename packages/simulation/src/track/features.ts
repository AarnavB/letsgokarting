import type { Quaternion, Vec3 } from "../contracts/primitives";
import type { TrackDefinition, TrackFeatureDefinition, TrackFeatureKind } from "../contracts/track";
import type { TrackGeometry, TrackGeometrySample } from "./geometry";
import { add, dot, scale } from "./math";
import { assertValidTrackDefinition } from "./validation";

export interface TrackStripGeometry {
  readonly id: string;
  readonly kind: "runoff" | "grass" | "kerb";
  readonly surfaceId: string;
  readonly positions: readonly Vec3[];
  readonly normals: readonly Vec3[];
  readonly indices: readonly number[];
  /** Optional per-vertex linear RGB values; used by alternating kerb stripes. */
  readonly colors?: readonly number[];
}

export interface TrackFeatureSegment {
  readonly featureId: string;
  readonly kind: Exclude<TrackFeatureKind, "kerb">;
  readonly objectType?: TrackFeatureDefinition["objectType"];
  readonly position: Vec3;
  readonly rotation: Quaternion;
  readonly lengthM: number;
  readonly heightM: number;
  readonly depthM: number;
  readonly color: string;
}

export interface TrackEnvironmentGeometry {
  readonly runoff: readonly TrackStripGeometry[];
  readonly grass: readonly TrackStripGeometry[];
  readonly kerbs: readonly TrackStripGeometry[];
  readonly barriers: readonly TrackFeatureSegment[];
  readonly objects: readonly TrackFeatureSegment[];
}

const WHITE = [0.92, 0.92, 0.88] as const;
const RED = [0.72, 0.035, 0.025] as const;

function freezeVector(vector: Vec3): Vec3 {
  return Object.freeze({ x: vector.x, y: vector.y, z: vector.z });
}

function freezeStrip(strip: TrackStripGeometry): TrackStripGeometry {
  return Object.freeze({
    ...strip,
    positions: Object.freeze(strip.positions.map(freezeVector)),
    normals: Object.freeze(strip.normals.map(freezeVector)),
    indices: Object.freeze([...strip.indices]),
    ...(strip.colors === undefined ? {} : { colors: Object.freeze([...strip.colors]) }),
  });
}

function sideSign(side: "left" | "right"): number {
  return side === "right" ? 1 : -1;
}

function edgeAt(sample: TrackGeometrySample, side: "left" | "right"): Vec3 {
  return side === "left" ? sample.leftEdge : sample.rightEdge;
}

function makeStrip(
  geometry: TrackGeometry,
  id: string,
  kind: TrackStripGeometry["kind"],
  surfaceId: string,
  side: "left" | "right",
  startFraction: number,
  endFraction: number,
  innerOffsetM: number,
  widthM: number,
  liftM: number,
  alternatingKerb: boolean,
  kerbStripeLengthM = 0.7,
): TrackStripGeometry {
  const positions: Vec3[] = [];
  const normals: Vec3[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const sign = sideSign(side);
  const sampleCount = geometry.samples.length;

  for (let index = 0; index < sampleCount; index += 1) {
    const a = geometry.samples[index]!;
    const b = geometry.samples[(index + 1) % sampleCount]!;
    const fraction = a.distanceM / geometry.lengthM;
    if (fraction < startFraction || fraction >= endFraction) continue;

    const aEdge = edgeAt(a, side);
    const bEdge = edgeAt(b, side);
    const aInner = add(
      add(aEdge, scale(a.lateralAxis, sign * innerOffsetM)),
      scale(a.surfaceNormal, liftM),
    );
    const bInner = add(
      add(bEdge, scale(b.lateralAxis, sign * innerOffsetM)),
      scale(b.surfaceNormal, liftM),
    );
    const aOuter = add(aInner, scale(a.lateralAxis, sign * widthM));
    const bOuter = add(bInner, scale(b.lateralAxis, sign * widthM));
    const base = positions.length;
    positions.push(aInner, aOuter, bInner, bOuter);
    normals.push(a.surfaceNormal, a.surfaceNormal, b.surfaceNormal, b.surfaceNormal);

    const firstTriangle = [base, base + 1, base + 2];
    const secondTriangle = [base + 1, base + 3, base + 2];
    if (
      dot(
        {
          x:
            (positions[firstTriangle[1]!]!.y - positions[firstTriangle[0]!]!.y) *
              (positions[firstTriangle[2]!]!.z - positions[firstTriangle[0]!]!.z) -
            (positions[firstTriangle[1]!]!.z - positions[firstTriangle[0]!]!.z) *
              (positions[firstTriangle[2]!]!.y - positions[firstTriangle[0]!]!.y),
          y:
            (positions[firstTriangle[1]!]!.z - positions[firstTriangle[0]!]!.z) *
              (positions[firstTriangle[2]!]!.x - positions[firstTriangle[0]!]!.x) -
            (positions[firstTriangle[1]!]!.x - positions[firstTriangle[0]!]!.x) *
              (positions[firstTriangle[2]!]!.z - positions[firstTriangle[0]!]!.z),
          z:
            (positions[firstTriangle[1]!]!.x - positions[firstTriangle[0]!]!.x) *
              (positions[firstTriangle[2]!]!.y - positions[firstTriangle[0]!]!.y) -
            (positions[firstTriangle[1]!]!.y - positions[firstTriangle[0]!]!.y) *
              (positions[firstTriangle[2]!]!.x - positions[firstTriangle[0]!]!.x),
        },
        a.surfaceNormal,
      ) >= 0
    ) {
      indices.push(...firstTriangle, ...secondTriangle);
    } else {
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }

    if (alternatingKerb) {
      const color =
        Math.floor((a.distanceM - startFraction * geometry.lengthM) / kerbStripeLengthM) % 2 === 0
          ? RED
          : WHITE;
      for (let vertex = 0; vertex < 4; vertex += 1) colors.push(...color);
    }
  }

  return freezeStrip({
    id,
    kind,
    surfaceId,
    positions,
    normals,
    indices,
    ...(alternatingKerb ? { colors } : {}),
  });
}

function quaternionFromAxes(xAxis: Vec3, yAxis: Vec3, zAxis: Vec3): Quaternion {
  const m00 = xAxis.x;
  const m01 = yAxis.x;
  const m02 = zAxis.x;
  const m10 = xAxis.y;
  const m11 = yAxis.y;
  const m12 = zAxis.y;
  const m20 = xAxis.z;
  const m21 = yAxis.z;
  const m22 = zAxis.z;
  const trace = m00 + m11 + m22;
  let x: number;
  let y: number;
  let z: number;
  let w: number;

  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    w = 0.25 * s;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }

  const magnitude = Math.hypot(x, y, z, w);
  return Object.freeze({ x: x / magnitude, y: y / magnitude, z: z / magnitude, w: w / magnitude });
}

function featureSegments(
  geometry: TrackGeometry,
  feature: TrackFeatureDefinition,
  side: "left" | "right",
): readonly TrackFeatureSegment[] {
  const segments: TrackFeatureSegment[] = [];
  const targetSpacing = feature.segmentLengthM;
  const startDistanceM = feature.startFraction * geometry.lengthM;
  let nextDistanceM = startDistanceM;

  for (const sample of geometry.samples) {
    if (sample.distanceM + 1e-8 < startDistanceM) continue;
    if (sample.distanceM >= feature.endFraction * geometry.lengthM) break;
    if (sample.distanceM + 1e-8 < nextDistanceM) continue;
    const sign = sideSign(side);
    const centreOffset = feature.offsetFromEdgeM + feature.widthM / 2;
    const edge = edgeAt(sample, side);
    const position = add(
      add(edge, scale(sample.lateralAxis, sign * centreOffset)),
      scale(sample.surfaceNormal, feature.heightM / 2),
    );
    const xAxis = sample.lateralAxis;
    const yAxis = sample.surfaceNormal;
    const zAxis = scale(sample.tangent, -1);
    segments.push(
      Object.freeze({
        featureId: feature.id,
        kind: feature.kind as Exclude<TrackFeatureKind, "kerb">,
        ...(feature.objectType === undefined ? {} : { objectType: feature.objectType }),
        position: freezeVector(position),
        rotation: quaternionFromAxes(xAxis, yAxis, zAxis),
        lengthM:
          feature.kind === "trackside-object"
            ? Math.min(0.9, targetSpacing * 0.2)
            : feature.segmentLengthM + geometry.sampleSpacingM,
        heightM: feature.heightM,
        depthM: feature.widthM,
        color: feature.color ?? (feature.kind === "safety-barrier" ? "#e4e6e8" : "#252a2e"),
      }),
    );
    nextDistanceM = sample.distanceM + targetSpacing;
  }
  return Object.freeze(segments);
}

function featureSides(side: TrackFeatureDefinition["side"]): readonly ("left" | "right")[] {
  return side === "both" ? ["left", "right"] : [side];
}

/** Generate deterministic visual and physical environment primitives in canonical track coordinates. */
export function generateTrackEnvironmentGeometry(
  definition: TrackDefinition,
  geometry: TrackGeometry,
): TrackEnvironmentGeometry {
  if (definition.id !== geometry.trackId || definition.version !== geometry.version) {
    throw new Error("Track definition and canonical geometry identity/version must match.");
  }
  assertValidTrackDefinition(definition);
  const environment = definition.environment;
  if (!environment) {
    return Object.freeze({
      runoff: Object.freeze([]),
      grass: Object.freeze([]),
      kerbs: Object.freeze([]),
      barriers: Object.freeze([]),
      objects: Object.freeze([]),
    });
  }

  const runoff: TrackStripGeometry[] = [];
  const grass: TrackStripGeometry[] = [];
  const kerbs: TrackStripGeometry[] = [];
  const barriers: TrackFeatureSegment[] = [];
  const objects: TrackFeatureSegment[] = [];

  for (const side of ["left", "right"] as const) {
    if (environment.runoffWidthM > 0) {
      runoff.push(
        makeStrip(
          geometry,
          "runoff-" + side,
          "runoff",
          environment.runoffSurfaceId ?? environment.grassSurfaceId,
          side,
          0,
          1,
          0,
          environment.runoffWidthM,
          0.005,
          false,
        ),
      );
    }
    if (environment.grassWidthM > 0) {
      grass.push(
        makeStrip(
          geometry,
          "grass-" + side,
          "grass",
          environment.grassSurfaceId,
          side,
          0,
          1,
          environment.runoffWidthM,
          environment.grassWidthM,
          0,
          false,
        ),
      );
    }
  }

  for (const feature of environment.features) {
    for (const side of featureSides(feature.side)) {
      if (feature.kind === "kerb") {
        kerbs.push(
          makeStrip(
            geometry,
            feature.id + "-" + side,
            "kerb",
            feature.surfaceId ?? "painted",
            side,
            feature.startFraction,
            feature.endFraction,
            feature.offsetFromEdgeM,
            feature.widthM,
            feature.heightM,
            true,
            feature.segmentLengthM,
          ),
        );
      } else {
        const segments = featureSegments(geometry, feature, side);
        if (feature.kind === "trackside-object") objects.push(...segments);
        else barriers.push(...segments);
      }
    }
  }

  return Object.freeze({
    runoff: Object.freeze(runoff),
    grass: Object.freeze(grass),
    kerbs: Object.freeze(kerbs),
    barriers: Object.freeze(barriers),
    objects: Object.freeze(objects),
  });
}
