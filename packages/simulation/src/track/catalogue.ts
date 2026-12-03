import type { Quaternion, Vec3 } from "../contracts/primitives";
import type {
  TrackControlPoint,
  TrackDefinition,
  TrackGateDefinition,
  TrackSurfaceDefinition,
} from "../contracts/track";
import { add, cross, normalize, rotateAroundAxis, scale, sub, vec3 } from "./math";

interface AuthoredPoint {
  readonly x: number;
  readonly z: number;
  readonly elevation?: number;
  readonly leftWidth?: number;
  readonly rightWidth?: number;
  readonly bank?: number;
  readonly surface?: string;
}

const SURFACES: readonly TrackSurfaceDefinition[] = Object.freeze([
  Object.freeze({
    id: "asphalt",
    displayName: "Karting asphalt",
    surfaceType: "asphalt",
    gripScale: 1,
    rollingResistanceScale: 1,
    roughnessScale: 1,
    referenceTemperatureC: 25,
  }),
  Object.freeze({
    id: "painted",
    displayName: "Painted kerb",
    surfaceType: "painted",
    gripScale: 0.82,
    rollingResistanceScale: 1.12,
    roughnessScale: 1.35,
    referenceTemperatureC: 25,
  }),
  Object.freeze({
    id: "concrete",
    displayName: "Pit apron concrete",
    surfaceType: "concrete",
    gripScale: 0.9,
    rollingResistanceScale: 1.04,
    roughnessScale: 0.85,
    referenceTemperatureC: 25,
  }),
]);

function toControlPoints(
  points: readonly AuthoredPoint[],
  defaultWidthM: number,
): readonly TrackControlPoint[] {
  return Object.freeze(
    points.map((point, index) =>
      Object.freeze({
        position: Object.freeze(vec3(point.x, point.elevation ?? 0, point.z)),
        leftWidthM: point.leftWidth ?? defaultWidthM,
        rightWidthM: point.rightWidth ?? defaultWidthM,
        bankingRad: point.bank ?? 0,
        surfaceId: point.surface ?? (index % 13 === 8 ? "painted" : "asphalt"),
      }),
    ),
  );
}

function tangentAt(points: readonly TrackControlPoint[], index: number): Vec3 {
  const previous = points[(index - 1 + points.length) % points.length]!.position;
  const next = points[(index + 1) % points.length]!.position;
  return normalize(sub(next, previous));
}

function gateAt(
  points: readonly TrackControlPoint[],
  index: number,
  id: string,
): TrackGateDefinition {
  const point = points[index]!;
  const tangent = tangentAt(points, index);
  const unbankedRight = normalize(cross(tangent, vec3(0, 1, 0)));
  const right = normalize(rotateAroundAxis(unbankedRight, tangent, -point.bankingRad));
  return Object.freeze({
    id,
    start: Object.freeze(sub(point.position, scale(right, point.leftWidthM))),
    end: Object.freeze(add(point.position, scale(right, point.rightWidthM))),
    forwardNormal: Object.freeze(tangent),
  });
}

function quaternionFacing(tangent: Vec3): Quaternion {
  const yaw = Math.atan2(-tangent.x, -tangent.z);
  return Object.freeze({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
}

function createCircuit(args: {
  readonly id: string;
  readonly displayName: string;
  readonly points: readonly AuthoredPoint[];
  readonly widthM: number;
  readonly spacingM: number;
  readonly sectorIndices: readonly number[];
  readonly spawnCount: number;
}): TrackDefinition {
  const centerline = toControlPoints(args.points, args.widthM);
  const startPoint = centerline[0]!;
  const startTangent = tangentAt(centerline, 0);
  const right = normalize(cross(startTangent, vec3(0, 1, 0)));
  const spawns = Array.from({ length: args.spawnCount }, (_, index) => {
    const row = Math.floor(index / 2);
    const side = index % 2 === 0 ? -1 : 1;
    const position = add(
      add(startPoint.position, scale(startTangent, -(2.8 + row * 3.2))),
      add(scale(right, side * 1.15), vec3(0, 0.18, 0)),
    );
    return Object.freeze({
      id: "grid-" + String(index + 1).padStart(2, "0"),
      pose: Object.freeze({
        position: Object.freeze(position),
        rotation: quaternionFacing(startTangent),
      }),
    });
  });
  const sectors = args.sectorIndices.map((index, sectorIndex) =>
    Object.freeze({
      id: "sector-" + (sectorIndex + 1),
      name: "Sector " + (sectorIndex + 1),
      gate: gateAt(centerline, index, "sector-gate-" + (sectorIndex + 1)),
    }),
  );
  return Object.freeze({
    id: args.id,
    version: 1,
    displayName: args.displayName,
    coordinateSystem: "right-handed-y-up",
    sampleSpacingM: args.spacingM,
    centerline,
    surfaces: SURFACES,
    startFinish: gateAt(centerline, 0, "start-finish"),
    sectors: Object.freeze(sectors),
    spawns: Object.freeze(spawns),
  });
}

/** Original fictional club-level layout: flowing north straight, double-apex right and a compact final hairpin. */
const CLUB_POINTS: readonly AuthoredPoint[] = [
  { x: 0, z: 0, leftWidth: 4.8, rightWidth: 4.8 },
  { x: 0, z: -28, leftWidth: 4.8, rightWidth: 5.1 },
  { x: 6, z: -37, bank: 0.04 },
  { x: 18, z: -41, bank: 0.08 },
  { x: 34, z: -40, bank: 0.06 },
  { x: 45, z: -32, bank: -0.02 },
  { x: 49, z: -19, leftWidth: 5.2, rightWidth: 4.2 },
  { x: 45, z: -7, bank: -0.06 },
  { x: 35, z: -2, surface: "painted" },
  { x: 29, z: 5, leftWidth: 4.1, rightWidth: 4.4 },
  { x: 31, z: 15, bank: 0.07 },
  { x: 41, z: 23, bank: 0.05 },
  { x: 43, z: 35, leftWidth: 5.1, rightWidth: 4.4 },
  { x: 35, z: 45, bank: -0.04 },
  { x: 19, z: 49, elevation: 0.7 },
  { x: 3, z: 45, elevation: 0.5 },
  { x: -8, z: 35, bank: 0.05 },
  { x: -10, z: 21, leftWidth: 4.2, rightWidth: 5.0 },
  { x: -2, z: 22, surface: "painted" },
  { x: 0, z: 16 },
];

/** Original extended layout: long acceleration straight, broad sweepers, a downhill braking zone and a linked final complex. */
const GRAND_POINTS: readonly AuthoredPoint[] = [
  { x: 0, z: 0, leftWidth: 5.6, rightWidth: 5.6 },
  { x: 0, z: -65, leftWidth: 5.8, rightWidth: 5.8 },
  { x: 10, z: -82, elevation: 1.1, bank: 0.05 },
  { x: 34, z: -90, elevation: 1.6, bank: 0.09 },
  { x: 63, z: -82, elevation: 1.1, bank: 0.08 },
  { x: 78, z: -62, bank: -0.02 },
  { x: 82, z: -38, leftWidth: 6.1, rightWidth: 5.2 },
  { x: 72, z: -18, bank: -0.06 },
  { x: 55, z: -7, bank: -0.03 },
  { x: 38, z: -4, surface: "painted" },
  { x: 29, z: 8, elevation: 0.4 },
  { x: 33, z: 25, bank: 0.08 },
  { x: 50, z: 38, bank: 0.1 },
  { x: 63, z: 56, elevation: -0.6, bank: 0.04 },
  { x: 60, z: 76, elevation: -1.1 },
  { x: 44, z: 90, elevation: -1.2, bank: -0.05 },
  { x: 20, z: 91, elevation: -0.8, leftWidth: 6.2, rightWidth: 5.7 },
  { x: -4, z: 83, elevation: -0.3 },
  { x: -20, z: 66, bank: 0.07 },
  { x: -28, z: 43, bank: 0.11 },
  { x: -24, z: 22, bank: 0.04 },
  { x: -12, z: 26, surface: "concrete" },
  { x: -5, z: 29 },
  { x: 0, z: 22 },
];

/** Original compact technical layout: alternating hairpins and short transitions with deliberately varied road widths. */
const TECHNICAL_POINTS: readonly AuthoredPoint[] = [
  { x: 0, z: -36, leftWidth: 4.1, rightWidth: 4.1 },
  { x: 10, z: -36, leftWidth: 4.0, rightWidth: 4.1 },
  { x: 19, z: -33 },
  { x: 26, z: -25, bank: 0.05 },
  { x: 29, z: -14, bank: 0.08 },
  { x: 27, z: -4, leftWidth: 4.5, rightWidth: 3.8 },
  { x: 20, z: 4 },
  { x: 10, z: 8, surface: "painted" },
  { x: 3, z: 6 },
  { x: -2, z: 13 },
  { x: -12, z: 15, bank: -0.04 },
  { x: -22, z: 8 },
  { x: -27, z: -3, bank: 0.05 },
  { x: -26, z: -16 },
  { x: -18, z: -27 },
  { x: -16, z: -36, leftWidth: 4.6, rightWidth: 4.0 },
];

export const TRACK_CATALOGUE = Object.freeze({
  clubCircuit: createCircuit({
    id: "club-circuit",
    displayName: "Club Circuit",
    points: CLUB_POINTS,
    widthM: 4.7,
    spacingM: 0.75,
    sectorIndices: [6, 13],
    spawnCount: 8,
  }),
  grandCircuit: createCircuit({
    id: "grand-circuit",
    displayName: "Grand Circuit",
    points: GRAND_POINTS,
    widthM: 5.6,
    spacingM: 0.9,
    sectorIndices: [7, 15],
    spawnCount: 12,
  }),
  technicalCircuit: createCircuit({
    id: "technical-circuit",
    displayName: "Technical Circuit",
    points: TECHNICAL_POINTS,
    widthM: 4.2,
    spacingM: 0.5,
    sectorIndices: [4, 11],
    spawnCount: 8,
  }),
});

export type TrackCatalogueKey = keyof typeof TRACK_CATALOGUE;
