import type { Pose3, Vec3 } from "../contracts/primitives";
import type {
  TrackDefinition,
  TrackGateDefinition,
  TrackSurfaceDefinition,
} from "../contracts/track";
import { approximateClosedSpline, evaluateClosedSplineAt } from "./spline";
import {
  add,
  clamp,
  cross,
  distance,
  dot,
  finiteVec3,
  length,
  normalizeOr,
  scale,
  sub,
} from "./math";

export type TrackValidationCode =
  | "invalid-track"
  | "invalid-version"
  | "invalid-coordinate-system"
  | "invalid-sample-spacing"
  | "insufficient-control-points"
  | "invalid-control-point"
  | "duplicate-control-point"
  | "invalid-surface"
  | "duplicate-track-id"
  | "duplicate-surface-id"
  | "unknown-surface-reference"
  | "invalid-gate"
  | "duplicate-gate-id"
  | "invalid-sector"
  | "duplicate-sector-id"
  | "invalid-spawn"
  | "duplicate-spawn-id"
  | "spawn-outside-track"
  | "spawn-orientation"
  | "self-intersection"
  | "seam-discontinuity";

export interface TrackValidationIssue {
  readonly code: TrackValidationCode;
  readonly path: string;
  readonly message: string;
}
export interface TrackValidationResult {
  readonly valid: boolean;
  readonly errors: readonly TrackValidationIssue[];
  readonly warnings: readonly TrackValidationIssue[];
}
export class TrackValidationError extends Error {
  readonly issues: readonly TrackValidationIssue[];
  constructor(issues: readonly TrackValidationIssue[]) {
    super(
      "Track definition is invalid:\n" +
        issues.map((issue) => "- " + issue.path + ": " + issue.message).join("\n"),
    );
    this.name = "TrackValidationError";
    this.issues = Object.freeze([...issues]);
  }
}

interface Projection {
  readonly distanceM: number;
  readonly lateralOffsetM: number;
  readonly leftWidthM: number;
  readonly rightWidthM: number;
  readonly tangent: Vec3;
  readonly elevationDifferenceM: number;
}

function projectOntoPolyline(
  point: Vec3,
  samples: ReturnType<typeof approximateClosedSpline>,
): Projection {
  let bestDistance = Number.POSITIVE_INFINITY;
  let best: Projection = {
    distanceM: bestDistance,
    lateralOffsetM: 0,
    leftWidthM: 0,
    rightWidthM: 0,
    tangent: { x: 0, y: 0, z: -1 },
    elevationDifferenceM: bestDistance,
  };
  for (let index = 0; index < samples.length; index += 1) {
    const a = samples[index]!.point;
    const b = samples[(index + 1) % samples.length]!.point;
    const delta = sub(b.position, a.position);
    const denominator = dot(delta, delta);
    if (denominator < 1e-12) continue;
    const t = clamp(dot(sub(point, a.position), delta) / denominator, 0, 1);
    const closest = add(a.position, scale(delta, t));
    const offset = sub(point, closest);
    const tangent = normalizeOr(delta, { x: 0, y: 0, z: -1 });
    const right = normalizeOr(cross(tangent, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 });
    const d = length(offset);
    if (d < bestDistance) {
      bestDistance = d;
      best = {
        distanceM: d,
        lateralOffsetM: dot(offset, right),
        leftWidthM: a.leftWidthM + (b.leftWidthM - a.leftWidthM) * t,
        rightWidthM: a.rightWidthM + (b.rightWidthM - a.rightWidthM) * t,
        tangent,
        elevationDifferenceM: offset.y,
      };
    }
  }
  return best;
}

function validSurface(
  surface: TrackSurfaceDefinition,
  path: string,
  addError: (code: TrackValidationCode, path: string, message: string) => void,
): void {
  if (typeof surface.displayName !== "string" || !surface.displayName.trim()) {
    addError(
      "invalid-surface",
      path + ".displayName",
      "Surface displayName must be a non-empty string.",
    );
  }
  if (
    surface.surfaceType &&
    !["asphalt", "painted", "concrete", "gravel", "grass", "custom"].includes(surface.surfaceType)
  ) {
    addError("invalid-surface", path + ".surfaceType", "Surface type is not supported.");
  }
  if (!Number.isFinite(surface.gripScale) || surface.gripScale <= 0 || surface.gripScale > 3) {
    addError(
      "invalid-surface",
      path + ".gripScale",
      "Grip scale must be finite, greater than 0 and no more than 3.",
    );
  }
  if (
    !Number.isFinite(surface.rollingResistanceScale) ||
    surface.rollingResistanceScale < 0 ||
    surface.rollingResistanceScale > 5
  ) {
    addError(
      "invalid-surface",
      path + ".rollingResistanceScale",
      "Rolling-resistance scale must be finite and between 0 and 5.",
    );
  }
  if (
    !Number.isFinite(surface.roughnessScale) ||
    surface.roughnessScale < 0 ||
    surface.roughnessScale > 10
  ) {
    addError(
      "invalid-surface",
      path + ".roughnessScale",
      "Roughness scale must be finite and between 0 and 10.",
    );
  }
  if (
    !Number.isFinite(surface.referenceTemperatureC) ||
    surface.referenceTemperatureC < -50 ||
    surface.referenceTemperatureC > 100
  ) {
    addError(
      "invalid-surface",
      path + ".referenceTemperatureC",
      "Reference temperature must be finite and between -50 °C and 100 °C.",
    );
  }
}

function gateMidpoint(gate: TrackGateDefinition): Vec3 {
  return scale(add(gate.start, gate.end), 0.5);
}

function validGate(
  gate: TrackGateDefinition,
  path: string,
  samples: ReturnType<typeof approximateClosedSpline>,
  errors: TrackValidationIssue[],
): void {
  const addError = (message: string) => errors.push({ code: "invalid-gate", path, message });
  if (!gate || typeof gate.id !== "string" || !gate.id.trim()) {
    addError("Gate must have a non-empty id.");
    return;
  }
  if (!finiteVec3(gate.start) || !finiteVec3(gate.end) || !finiteVec3(gate.forwardNormal)) {
    addError("Gate endpoints and forwardNormal must contain finite coordinates.");
    return;
  }
  const gateLength = distance(gate.start, gate.end);
  if (gateLength < 1) addError("Gate endpoints must be at least 1 metre apart.");
  if (length(gate.forwardNormal) < 1e-5) addError("forwardNormal must be a non-zero direction.");
  if (gateLength <= 0 || length(gate.forwardNormal) < 1e-5) return;
  const projection = projectOntoPolyline(gateMidpoint(gate), samples);
  const alignment = dot(normalizeOr(gate.forwardNormal, projection.tangent), projection.tangent);
  if (projection.distanceM > Math.max(projection.leftWidthM, projection.rightWidthM) * 1.75) {
    addError("Gate midpoint is too far from the circuit centreline.");
  }
  if (alignment < 0.35) addError("Gate forwardNormal must point along the circuit direction.");
  const gateAxis = normalizeOr(sub(gate.end, gate.start), projection.tangent);
  if (Math.abs(dot(gateAxis, projection.tangent)) > 0.35) {
    addError(
      "Gate endpoints must span across the road, approximately perpendicular to the circuit tangent.",
    );
  }
  const roadWidth = projection.leftWidthM + projection.rightWidthM;
  if (gateLength < roadWidth * 0.8)
    addError("Gate span must cover at least 80% of the local road width.");
  if (gateLength > roadWidth * 2.8) addError("Gate span is implausibly wider than the road.");
}

function intersection2D(
  a: Vec3,
  b: Vec3,
  c: Vec3,
  d: Vec3,
): { readonly ta: number; readonly tb: number } | null {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const cdx = d.x - c.x;
  const cdz = d.z - c.z;
  const denominator = abx * cdz - abz * cdx;
  if (Math.abs(denominator) < 1e-8) return null;
  const acx = c.x - a.x;
  const acz = c.z - a.z;
  const ta = (acx * cdz - acz * cdx) / denominator;
  const tb = (acx * abz - acz * abx) / denominator;
  return ta > 1e-5 && ta < 1 - 1e-5 && tb > 1e-5 && tb < 1 - 1e-5 ? { ta, tb } : null;
}

function detectSelfIntersections(
  samples: ReturnType<typeof approximateClosedSpline>,
  errors: TrackValidationIssue[],
): void {
  const points = samples.map((sample) => sample.point.position);
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    for (let j = i + 2; j < points.length; j += 1) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j]!;
      const d = points[(j + 1) % points.length]!;
      const crossing = intersection2D(a, b, c, d);
      if (!crossing) continue;
      const yA = a.y + (b.y - a.y) * crossing.ta;
      const yB = c.y + (d.y - c.y) * crossing.tb;
      // Grade-separated crossings are allowed, for example an authored bridge.
      if (Math.abs(yA - yB) < 1.25) {
        errors.push({
          code: "self-intersection",
          path: "centerline[" + i + "]",
          message:
            "Spline segment " +
            i +
            " crosses non-adjacent segment " +
            j +
            " at a vertical separation of " +
            Math.abs(yA - yB).toFixed(2) +
            " m.",
        });
        return;
      }
    }
  }
}

function validPose(pose: Pose3 | undefined): pose is Pose3 {
  if (!pose || !finiteVec3(pose.position) || !pose.rotation) return false;
  const q = pose.rotation;
  return [q.x, q.y, q.z, q.w].every(Number.isFinite) && Math.hypot(q.x, q.y, q.z, q.w) > 1e-6;
}

function poseForward(pose: Pose3): Vec3 {
  const { x, y, z, w } = pose.rotation;
  const magnitude = Math.hypot(x, y, z, w);
  const qx = x / magnitude;
  const qy = y / magnitude;
  const qz = z / magnitude;
  const qw = w / magnitude;
  return normalizeOr(
    {
      x: -2 * (qx * qz + qy * qw),
      y: -2 * (qy * qz - qx * qw),
      z: -(1 - 2 * (qx * qx + qy * qy)),
    },
    { x: 0, y: 0, z: -1 },
  );
}

export function validateTrackDefinition(track: TrackDefinition): TrackValidationResult {
  const errors: TrackValidationIssue[] = [];
  const warnings: TrackValidationIssue[] = [];
  const addError = (code: TrackValidationCode, path: string, message: string) =>
    errors.push({ code, path, message });
  if (!track || typeof track !== "object") {
    addError("invalid-track", "track", "Track definition must be an object.");
    return Object.freeze({
      valid: false,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
    });
  }
  if (typeof track.id !== "string" || !track.id.trim())
    addError("invalid-track", "id", "Track id must be a non-empty string.");
  if (typeof track.displayName !== "string" || !track.displayName.trim())
    addError("invalid-track", "displayName", "Track displayName must be a non-empty string.");
  if (!Number.isInteger(track.version) || track.version < 1)
    addError("invalid-version", "version", "Track version must be a positive integer.");
  if (track.coordinateSystem !== "right-handed-y-up")
    addError(
      "invalid-coordinate-system",
      "coordinateSystem",
      "Only the right-handed Y-up coordinate system is supported.",
    );
  if (
    !Number.isFinite(track.sampleSpacingM) ||
    track.sampleSpacingM < 0.25 ||
    track.sampleSpacingM > 5
  ) {
    addError(
      "invalid-sample-spacing",
      "sampleSpacingM",
      "Sample spacing must be finite and between 0.25 m and 5 m.",
    );
  }

  const centerline = Array.isArray(track.centerline) ? track.centerline : [];
  const surfaces = Array.isArray(track.surfaces) ? track.surfaces : [];
  const sectors = Array.isArray(track.sectors) ? track.sectors : [];
  const spawns = Array.isArray(track.spawns) ? track.spawns : [];
  if (centerline.length < 4)
    addError(
      "insufficient-control-points",
      "centerline",
      "A closed spline requires at least four ordered control points.",
    );
  if (!surfaces.length)
    addError("invalid-surface", "surfaces", "At least one track surface definition is required.");
  if (!Array.isArray(track.sectors))
    addError("invalid-sector", "sectors", "Sectors must be an array.");
  if (spawns.length < 2)
    addError("invalid-spawn", "spawns", "At least two starting grid spawn positions are required.");

  const surfaceIds = new Set<string>();
  for (const [index, surface] of surfaces.entries()) {
    const path = "surfaces[" + index + "]";
    if (!surface || typeof surface.id !== "string" || !surface.id.trim()) {
      addError("invalid-surface", path + ".id", "Surface id must be a non-empty string.");
      continue;
    }
    if (surfaceIds.has(surface.id))
      addError(
        "duplicate-surface-id",
        path + ".id",
        "Surface id '" + surface.id + "' is duplicated.",
      );
    surfaceIds.add(surface.id);
    validSurface(surface, path, addError);
  }

  let hasValidCenterline = centerline.length >= 4;
  for (const [index, point] of centerline.entries()) {
    const path = "centerline[" + index + "]";
    if (!point || !finiteVec3(point.position)) {
      addError(
        "invalid-control-point",
        path + ".position",
        "Control point position must contain finite X, Y (elevation), and Z values.",
      );
      hasValidCenterline = false;
      continue;
    }
    if (!Number.isFinite(point.leftWidthM) || point.leftWidthM <= 0)
      addError(
        "invalid-control-point",
        path + ".leftWidthM",
        "Left track width must be a positive finite value in metres.",
      );
    if (!Number.isFinite(point.rightWidthM) || point.rightWidthM <= 0)
      addError(
        "invalid-control-point",
        path + ".rightWidthM",
        "Right track width must be a positive finite value in metres.",
      );
    if (Math.abs(point.position.y) > 100)
      addError(
        "invalid-control-point",
        path + ".position.y",
        "Elevation must be within ±100 m of the track datum.",
      );
    if (!Number.isFinite(point.bankingRad) || Math.abs(point.bankingRad) > Math.PI / 3)
      addError(
        "invalid-control-point",
        path + ".bankingRad",
        "Banking must be finite and within ±60 degrees.",
      );
    if (typeof point.surfaceId !== "string" || !surfaceIds.has(point.surfaceId)) {
      addError(
        "unknown-surface-reference",
        path + ".surfaceId",
        "Surface reference '" + String(point.surfaceId) + "' does not exist.",
      );
    }
    const next = centerline[(index + 1) % centerline.length];
    if (next?.position && finiteVec3(next.position)) {
      const segmentLength = distance(point.position, next.position);
      if (segmentLength < 0.1)
        addError(
          "duplicate-control-point",
          path,
          "Adjacent control points, including the closing pair, must be at least 0.1 m apart.",
        );
      else if (Math.abs(next.position.y - point.position.y) / segmentLength > 0.25) {
        addError(
          "invalid-control-point",
          path + ".position.y",
          "Elevation grade between adjacent control points must not exceed 25%.",
        );
      }
    }
  }

  if (hasValidCenterline) {
    const samples = approximateClosedSpline(centerline, 12);
    const nearEnd = evaluateClosedSplineAt(centerline, centerline.length - 1e-4).position;
    const justBeforeEnd = evaluateClosedSplineAt(centerline, centerline.length - 2e-4).position;
    const justAfterStart = evaluateClosedSplineAt(centerline, 1e-4).position;
    const start = evaluateClosedSplineAt(centerline, 0).position;
    const seamBefore = normalizeOr(sub(nearEnd, justBeforeEnd), { x: 0, y: 0, z: -1 });
    const seamAfter = normalizeOr(sub(justAfterStart, start), { x: 0, y: 0, z: -1 });
    if (dot(seamBefore, seamAfter) < 0.75) {
      addError(
        "seam-discontinuity",
        "centerline",
        "The closed spline tangent is discontinuous at the start/finish seam.",
      );
    }
    if (
      centerline[0] &&
      centerline.at(-1) &&
      distance(centerline[0].position, centerline.at(-1)!.position) < 0.5
    ) {
      warnings.push({
        code: "duplicate-control-point",
        path: "centerline",
        message:
          "The last control point nearly duplicates the first; closure is implicit and should not repeat the seam point.",
      });
    }
    detectSelfIntersections(samples, errors);

    const gateIds = new Set<string>();
    const checkGateId = (gate: TrackGateDefinition, path: string) => {
      if (!gate?.id) return;
      if (gateIds.has(gate.id))
        addError("duplicate-gate-id", path + ".id", "Gate id '" + gate.id + "' is duplicated.");
      gateIds.add(gate.id);
    };
    validGate(track.startFinish, "startFinish", samples, errors);
    checkGateId(track.startFinish, "startFinish");

    const sectorIds = new Set<string>();
    for (const [index, sector] of sectors.entries()) {
      const path = "sectors[" + index + "]";
      if (
        typeof sector?.id !== "string" ||
        !sector.id.trim() ||
        typeof sector.name !== "string" ||
        !sector.name.trim()
      ) {
        addError("invalid-sector", path, "Every sector needs a non-empty id and name.");
      } else if (sectorIds.has(sector.id))
        addError(
          "duplicate-sector-id",
          path + ".id",
          "Sector id '" + sector.id + "' is duplicated.",
        );
      if (sector?.id) sectorIds.add(sector.id);
      if (sector?.gate) {
        validGate(sector.gate, path + ".gate", samples, errors);
        checkGateId(sector.gate, path + ".gate");
      } else addError("invalid-gate", path + ".gate", "Sector gate definition is required.");
    }

    const spawnIds = new Set<string>();
    for (const [index, spawn] of spawns.entries()) {
      const path = "spawns[" + index + "]";
      if (typeof spawn?.id !== "string" || !spawn.id.trim())
        addError("invalid-spawn", path + ".id", "Spawn id must be a non-empty string.");
      if (spawn?.id && spawnIds.has(spawn.id))
        addError("duplicate-spawn-id", path + ".id", "Spawn id '" + spawn.id + "' is duplicated.");
      if (spawn?.id) spawnIds.add(spawn.id);
      if (!validPose(spawn?.pose)) {
        addError(
          "invalid-spawn",
          path + ".pose",
          "Spawn pose requires finite position and a finite, non-zero quaternion.",
        );
        continue;
      }
      const projection = projectOntoPolyline(spawn.pose.position, samples);
      const localWidth =
        projection.lateralOffsetM < 0 ? projection.leftWidthM : projection.rightWidthM;
      if (
        Math.abs(projection.lateralOffsetM) > localWidth - 0.2 ||
        Math.abs(projection.elevationDifferenceM) > 2.5
      ) {
        addError(
          "spawn-outside-track",
          path + ".pose.position",
          "Spawn position must lie inside road boundaries and within 2.5 m of local road elevation.",
        );
      }
      if (dot(poseForward(spawn.pose), projection.tangent) < 0.35) {
        addError(
          "spawn-orientation",
          path + ".pose.rotation",
          "Spawn orientation must face forward along the circuit tangent.",
        );
      }
    }
  }

  if (track.environment !== undefined) {
    const environment = track.environment;
    if (!environment || typeof environment !== "object") {
      addError("invalid-surface", "environment", "Track environment must be an object.");
    } else {
      if (!Number.isFinite(environment.grassWidthM) || environment.grassWidthM < 0) {
        addError(
          "invalid-surface",
          "environment.grassWidthM",
          "Grass width must be a non-negative finite value.",
        );
      }
      if (!Number.isFinite(environment.runoffWidthM) || environment.runoffWidthM < 0) {
        addError(
          "invalid-surface",
          "environment.runoffWidthM",
          "Runoff width must be a non-negative finite value.",
        );
      }
      if (!surfaceIds.has(environment.grassSurfaceId)) {
        addError(
          "unknown-surface-reference",
          "environment.grassSurfaceId",
          "Grass surface reference does not exist.",
        );
      }
      if (
        environment.runoffSurfaceId !== undefined &&
        !surfaceIds.has(environment.runoffSurfaceId)
      ) {
        addError(
          "unknown-surface-reference",
          "environment.runoffSurfaceId",
          "Runoff surface reference does not exist.",
        );
      }
      if (!Array.isArray(environment.features)) {
        addError(
          "invalid-control-point",
          "environment.features",
          "Track features must be an array.",
        );
      } else {
        const featureIds = new Set<string>();
        for (const [index, feature] of environment.features.entries()) {
          const path = "environment.features[" + index + "]";
          if (!feature || typeof feature.id !== "string" || !feature.id.trim()) {
            addError(
              "invalid-control-point",
              path + ".id",
              "Feature ID must be a non-empty string.",
            );
            continue;
          }
          if (featureIds.has(feature.id)) {
            addError(
              "invalid-control-point",
              path + ".id",
              "Feature ID '" + feature.id + "' is duplicated.",
            );
          }
          featureIds.add(feature.id);
          if (
            !["kerb", "safety-barrier", "tyre-barrier", "trackside-object"].includes(feature.kind)
          ) {
            addError("invalid-control-point", path + ".kind", "Feature kind is not supported.");
          }
          if (!["left", "right", "both"].includes(feature.side)) {
            addError(
              "invalid-control-point",
              path + ".side",
              "Feature side must be left, right or both.",
            );
          }
          if (
            !Number.isFinite(feature.startFraction) ||
            !Number.isFinite(feature.endFraction) ||
            feature.startFraction < 0 ||
            feature.endFraction > 1 ||
            feature.endFraction <= feature.startFraction
          ) {
            addError(
              "invalid-control-point",
              path,
              "Feature fractions must satisfy 0 <= startFraction < endFraction <= 1.",
            );
          }
          if (
            !Number.isFinite(feature.offsetFromEdgeM) ||
            feature.offsetFromEdgeM < 0 ||
            !Number.isFinite(feature.widthM) ||
            feature.widthM <= 0 ||
            !Number.isFinite(feature.heightM) ||
            feature.heightM <= 0 ||
            !Number.isFinite(feature.segmentLengthM) ||
            feature.segmentLengthM <= 0
          ) {
            addError(
              "invalid-control-point",
              path,
              "Feature offset must be non-negative and width, height and segment length must be positive finite metres.",
            );
          }
          if (feature.surfaceId !== undefined && !surfaceIds.has(feature.surfaceId)) {
            addError(
              "unknown-surface-reference",
              path + ".surfaceId",
              "Feature surface reference '" + feature.surfaceId + "' does not exist.",
            );
          }
          if (
            feature.kind === "kerb" &&
            feature.surfaceId === undefined &&
            !surfaceIds.has("painted")
          ) {
            addError(
              "unknown-surface-reference",
              path + ".surfaceId",
              "Kerbs require an explicit surfaceId when no 'painted' surface exists.",
            );
          }
          if (
            feature.kind === "trackside-object" &&
            feature.objectType !== undefined &&
            !["marshal-post", "light-pole", "direction-sign"].includes(feature.objectType)
          ) {
            addError(
              "invalid-control-point",
              path + ".objectType",
              "Trackside object type is not supported.",
            );
          }
        }
      }
    }
  }

  return Object.freeze({
    valid: errors.length === 0,
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
  });
}

export function validateTrackCatalogue(tracks: readonly TrackDefinition[]): TrackValidationResult {
  const errors: TrackValidationIssue[] = [];
  const warnings: TrackValidationIssue[] = [];
  const seen = new Set<string>();
  tracks.forEach((track, index) => {
    const result = validateTrackDefinition(track);
    errors.push(
      ...result.errors.map((issue) => ({ ...issue, path: "tracks[" + index + "]." + issue.path })),
    );
    warnings.push(
      ...result.warnings.map((issue) => ({
        ...issue,
        path: "tracks[" + index + "]." + issue.path,
      })),
    );
    if (track?.id) {
      if (seen.has(track.id))
        errors.push({
          code: "duplicate-track-id",
          path: "tracks[" + index + "].id",
          message: "Track id '" + track.id + "' is duplicated in the catalogue.",
        });
      seen.add(track.id);
    }
  });
  return Object.freeze({
    valid: errors.length === 0,
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
  });
}

export function assertValidTrackDefinition(track: TrackDefinition): void {
  const result = validateTrackDefinition(track);
  if (!result.valid) throw new TrackValidationError(result.errors);
}
