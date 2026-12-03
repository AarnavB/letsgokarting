import { describe, expect, it } from "vitest";
import type { TrackDefinition } from "../../src/contracts/track";
import { TRACK_CATALOGUE } from "../../src/track/catalogue";
import { generateTrackGeometry } from "../../src/track/geometry";
import {
  calculateLateralOffset,
  calculateLongitudinalTrackDistance,
  findNearestTrackSegments,
  isWithinTrackBoundaries,
  projectPositionOntoTrack,
  resolveSurfaceAtPosition,
  sampleTrackAtDistance,
} from "../../src/track/queries";
import { getTrackSurfacePhysics } from "../../src/track/surfaces";
import {
  assertValidTrackDefinition,
  TrackValidationError,
  validateTrackCatalogue,
  validateTrackDefinition,
} from "../../src/track/validation";
import { cross, dot, length, sub } from "../../src/track/math";

const catalogueTracks = Object.values(TRACK_CATALOGUE);

function cloneTrack(track: TrackDefinition, patch: Partial<TrackDefinition>): TrackDefinition {
  return { ...track, ...patch };
}
function makePosition(x: number, z: number, y = 0) {
  return { x, y, z };
}

describe("track definition validation", () => {
  it("accepts all three deliberately authored circuits", () => {
    for (const track of catalogueTracks) {
      const result = validateTrackDefinition(track);
      expect(
        result.valid,
        track.id + ": " + result.errors.map((issue) => issue.message).join("; "),
      ).toBe(true);
      expect(result.errors).toHaveLength(0);
    }
  });

  it("rejects duplicate track and surface identifiers", () => {
    const duplicateSurface = cloneTrack(TRACK_CATALOGUE.clubCircuit, {
      surfaces: [
        ...TRACK_CATALOGUE.clubCircuit.surfaces,
        { ...TRACK_CATALOGUE.clubCircuit.surfaces[0]! },
      ],
    });
    expect(
      validateTrackDefinition(duplicateSurface).errors.some(
        (issue) => issue.code === "duplicate-surface-id",
      ),
    ).toBe(true);
    expect(
      validateTrackCatalogue([TRACK_CATALOGUE.clubCircuit, duplicateSurface]).errors.some(
        (issue) => issue.code === "duplicate-track-id",
      ),
    ).toBe(true);
  });

  it("reports invalid widths, banking, elevation, spacing and surface references", () => {
    const track = TRACK_CATALOGUE.clubCircuit;
    const points = [...track.centerline];
    points[2] = { ...points[2]!, leftWidthM: 0, bankingRad: Math.PI, surfaceId: "missing" };
    points[3] = {
      ...points[3]!,
      position: makePosition(points[3]!.position.x, points[3]!.position.z, 150),
    };
    const result = validateTrackDefinition(
      cloneTrack(track, { centerline: points, sampleSpacingM: 0 }),
    );
    const codes = new Set(result.errors.map((issue) => issue.code));
    expect(codes.has("invalid-control-point")).toBe(true);
    expect(codes.has("unknown-surface-reference")).toBe(true);
    expect(codes.has("invalid-sample-spacing")).toBe(true);
  });

  it("rejects broken start/finish and sector timing gates", () => {
    const track = TRACK_CATALOGUE.clubCircuit;
    const brokenGate = {
      ...track.startFinish,
      end: track.startFinish.start,
      forwardNormal: makePosition(0, 0),
    };
    const brokenSector = {
      ...track.sectors[0]!,
      gate: { ...track.sectors[0]!.gate, id: track.startFinish.id },
    };
    const result = validateTrackDefinition(
      cloneTrack(track, {
        startFinish: brokenGate,
        sectors: [brokenSector, ...track.sectors.slice(1)],
      }),
    );
    expect(result.errors.some((issue) => issue.code === "invalid-gate")).toBe(true);
    expect(result.errors.some((issue) => issue.code === "duplicate-gate-id")).toBe(true);
  });

  it("rejects malformed and misaligned spawn poses", () => {
    const track = TRACK_CATALOGUE.clubCircuit;
    const spawns = [...track.spawns];
    spawns[0] = {
      ...spawns[0]!,
      pose: { position: makePosition(1000, 1000), rotation: { x: 0, y: 0, z: 0, w: 1 } },
    };
    spawns[1] = {
      ...spawns[1]!,
      pose: { position: spawns[1]!.pose.position, rotation: { x: 0, y: 0, z: 0, w: 0 } },
    };
    const result = validateTrackDefinition(cloneTrack(track, { spawns }));
    expect(result.errors.some((issue) => issue.code === "invalid-spawn")).toBe(true);
    expect(result.errors.some((issue) => issue.code === "spawn-outside-track")).toBe(true);
  });

  it("detects unintended self-intersections in the spline path", () => {
    const base = TRACK_CATALOGUE.technicalCircuit;
    const crossing = [
      makePosition(0, 0),
      makePosition(20, 20),
      makePosition(0, 20),
      makePosition(20, 0),
      makePosition(30, -10),
      makePosition(30, 30),
      makePosition(-10, 30),
      makePosition(-10, -10),
    ].map((position, index) => ({
      position,
      leftWidthM: 4,
      rightWidthM: 4,
      bankingRad: 0,
      surfaceId: "asphalt",
      id: index,
    }));
    const centerline = crossing.map(
      ({ position, leftWidthM, rightWidthM, bankingRad, surfaceId }) => ({
        position,
        leftWidthM,
        rightWidthM,
        bankingRad,
        surfaceId,
      }),
    );
    const result = validateTrackDefinition(cloneTrack(base, { centerline }));
    expect(result.errors.some((issue) => issue.code === "self-intersection")).toBe(true);
  });

  it("reports malformed optional environment data without throwing", () => {
    const malformed = cloneTrack(TRACK_CATALOGUE.clubCircuit, {
      environment: null,
    } as unknown as Partial<TrackDefinition>);
    const result = validateTrackDefinition(malformed);
    expect(result.valid).toBe(false);
    expect(result.errors.some((issue) => issue.path === "environment")).toBe(true);
  });

  it("throws a typed error with paths for malformed track data", () => {
    const invalid = cloneTrack(TRACK_CATALOGUE.clubCircuit, { sampleSpacingM: -1 });
    expect(() => assertValidTrackDefinition(invalid)).toThrow(TrackValidationError);
    try {
      assertValidTrackDefinition(invalid);
    } catch (error) {
      expect((error as TrackValidationError).issues[0]!.path).toBe("sampleSpacingM");
    }
  });

  it("returns structured errors rather than crashing on malformed runtime collections", () => {
    const malformed = {
      ...TRACK_CATALOGUE.clubCircuit,
      surfaces: null,
      sectors: null,
      spawns: null,
    } as unknown as TrackDefinition;
    const result = validateTrackDefinition(malformed);
    expect(result.valid).toBe(false);
    expect(result.errors.some((issue) => issue.path === "surfaces")).toBe(true);
    expect(result.errors.some((issue) => issue.path === "sectors")).toBe(true);
    expect(result.errors.some((issue) => issue.path === "spawns")).toBe(true);
  });
});

describe("canonical track geometry", () => {
  it("generates finite, immutable closed-loop geometry for all catalogue circuits", () => {
    for (const definition of catalogueTracks) {
      const geometry = generateTrackGeometry(definition);
      expect(geometry.trackId).toBe(definition.id);
      expect(geometry.lengthM).toBeGreaterThan(100);
      expect(geometry.samples.length).toBeGreaterThan(100);
      expect(geometry.roadVertices).toHaveLength(geometry.samples.length * 2);
      expect(geometry.roadIndices).toHaveLength(geometry.samples.length * 6);
      expect(Object.isFrozen(geometry)).toBe(true);
      expect(Object.isFrozen(geometry.samples)).toBe(true);
      expect(Object.isFrozen(geometry.samples[0])).toBe(true);
      expect(
        geometry.roadIndices.every((index) => index >= 0 && index < geometry.roadVertices.length),
      ).toBe(true);
    }
  });

  it("uses uniform arc-length sample spacing and wraps the seam without a duplicate endpoint", () => {
    const geometry = generateTrackGeometry(TRACK_CATALOGUE.grandCircuit);
    expect(geometry.sampleSpacingM).toBeLessThanOrEqual(
      TRACK_CATALOGUE.grandCircuit.sampleSpacingM + 1e-8,
    );
    for (let index = 1; index < geometry.samples.length; index += 1) {
      expect(
        geometry.samples[index]!.distanceM - geometry.samples[index - 1]!.distanceM,
      ).toBeCloseTo(geometry.sampleSpacingM, 8);
    }
    const start = sampleTrackAtDistance(geometry, 0);
    const wrapped = sampleTrackAtDistance(geometry, geometry.lengthM);
    expect(length(sub(start.position, wrapped.position))).toBeLessThan(1e-9);
    expect(geometry.samples[0]!.position).not.toEqual(geometry.samples.at(-1)!.position);
  });

  it("keeps the centreline and parallel-transport frames smooth across the seam", () => {
    for (const definition of catalogueTracks) {
      const geometry = generateTrackGeometry(definition);
      for (let index = 0; index < geometry.samples.length; index += 1) {
        const current = geometry.samples[index]!;
        const next = geometry.samples[(index + 1) % geometry.samples.length]!;
        expect(dot(current.tangent, next.tangent)).toBeGreaterThan(0.7);
        expect(dot(current.lateralAxis, current.tangent)).toBeCloseTo(0, 6);
        expect(dot(current.surfaceNormal, current.tangent)).toBeCloseTo(0, 6);
        expect(
          dot(normalize(cross(current.lateralAxis, current.tangent)), current.surfaceNormal),
        ).toBeGreaterThan(0.999);
      }
      const first = sampleTrackAtDistance(geometry, 0);
      const last = sampleTrackAtDistance(
        geometry,
        geometry.lengthM - geometry.sampleSpacingM * 0.01,
      );
      expect(dot(first.tangent, last.tangent)).toBeGreaterThan(0.99);
      expect(dot(first.lateralAxis, last.lateralAxis)).toBeGreaterThan(0.99);
    }
  });

  it("preserves left/right widths, banking and elevation in generated edges", () => {
    const club = generateTrackGeometry(TRACK_CATALOGUE.clubCircuit);
    expect(Math.max(...club.samples.map((sample) => sample.trackWidthM))).toBeGreaterThan(
      Math.min(...club.samples.map((sample) => sample.trackWidthM)) + 0.5,
    );
    for (const sample of club.samples) {
      expect(length(sub(sample.leftEdge, sample.position))).toBeCloseTo(sample.leftWidthM, 5);
      expect(length(sub(sample.rightEdge, sample.position))).toBeCloseTo(sample.rightWidthM, 5);
    }
    expect(
      club.samples.some(
        (sample) => Math.abs(sample.bankingRad) > 0.03 && sample.surfaceNormal.y < 0.999,
      ),
    ).toBe(true);
    const grand = generateTrackGeometry(TRACK_CATALOGUE.grandCircuit);
    const elevations = grand.samples.map((sample) => sample.position.y);
    expect(Math.max(...elevations) - Math.min(...elevations)).toBeGreaterThan(1);
  });

  it("generates upward-facing road triangles and reusable per-vertex normals", () => {
    const geometry = generateTrackGeometry(TRACK_CATALOGUE.clubCircuit);
    expect(geometry.roadVertexNormals).toHaveLength(geometry.roadVertices.length);
    for (
      let index = 0;
      index < geometry.samples.length;
      index += Math.max(1, Math.floor(geometry.samples.length / 25))
    ) {
      const [ia, ib, ic] = geometry.roadIndices.slice(index * 6, index * 6 + 3);
      const a = geometry.roadVertices[ia!]!;
      const b = geometry.roadVertices[ib!]!;
      const c = geometry.roadVertices[ic!]!;
      expect(
        dot(cross(sub(b, a), sub(c, a)), geometry.samples[index]!.surfaceNormal),
      ).toBeGreaterThan(0);
    }
  });

  it("resolves data-driven surface physics without coupling it to tyre calculations", () => {
    const geometry = generateTrackGeometry(TRACK_CATALOGUE.clubCircuit);
    const painted = getTrackSurfacePhysics(geometry, "painted");
    expect(painted.gripScale).toBe(0.82);
    expect(painted.rollingResistanceScale).toBeGreaterThan(1);
    const paintedSample = geometry.samples.find((sample) => sample.surfaceId === "painted")!;
    expect(resolveSurfaceAtPosition(geometry, paintedSample.position).id).toBe("painted");
  });
});

describe("track projection and queries", () => {
  it("projects world points onto the nearest canonical centreline segment", () => {
    const geometry = generateTrackGeometry(TRACK_CATALOGUE.grandCircuit);
    const sample = sampleTrackAtDistance(geometry, 37);
    const worldPosition = {
      x: sample.position.x + sample.lateralAxis.x * 2.25,
      y: sample.position.y + sample.lateralAxis.y * 2.25,
      z: sample.position.z + sample.lateralAxis.z * 2.25,
    };
    const projection = projectPositionOntoTrack(geometry, worldPosition);
    expect(projection.distanceToCenterlineM).toBeCloseTo(2.25, 1);
    expect(projection.lateralOffsetM).toBeCloseTo(2.25, 1);
    expect(calculateLateralOffset(geometry, worldPosition)).toBeCloseTo(2.25, 1);
    expect(findNearestTrackSegments(geometry, worldPosition, 3)).toHaveLength(3);
  });

  it("detects road boundaries and calculates forward longitudinal distance", () => {
    const geometry = generateTrackGeometry(TRACK_CATALOGUE.clubCircuit);
    const sample = sampleTrackAtDistance(geometry, 12);
    const inside = {
      x: sample.position.x + sample.lateralAxis.x * 1.5,
      y: sample.position.y + sample.lateralAxis.y * 1.5,
      z: sample.position.z + sample.lateralAxis.z * 1.5,
    };
    const outside = {
      x: sample.position.x + sample.lateralAxis.x * (sample.rightWidthM + 2),
      y: sample.position.y + sample.lateralAxis.y * (sample.rightWidthM + 2),
      z: sample.position.z + sample.lateralAxis.z * (sample.rightWidthM + 2),
    };
    expect(isWithinTrackBoundaries(geometry, inside)).toBe(true);
    expect(isWithinTrackBoundaries(geometry, outside)).toBe(false);
    expect(calculateLongitudinalTrackDistance(geometry, geometry.lengthM - 5, 3)).toBeCloseTo(8, 8);
  });
});

function normalize(vector: { x: number; y: number; z: number }) {
  const magnitude = Math.hypot(vector.x, vector.y, vector.z);
  return { x: vector.x / magnitude, y: vector.y / magnitude, z: vector.z / magnitude };
}
