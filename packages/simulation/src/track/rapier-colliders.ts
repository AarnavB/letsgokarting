import RAPIER from "@dimforge/rapier3d-compat";
import type { TrackDefinition, TrackSurfaceDefinition } from "../contracts/track";
import type { TrackGeometry } from "./geometry";
import { generateTrackEnvironmentGeometry, type TrackStripGeometry } from "./features";

type RapierWorld = InstanceType<typeof RAPIER.World>;
type RapierRigidBody = ReturnType<RapierWorld["createRigidBody"]>;
type RapierCollider = ReturnType<RapierWorld["createCollider"]>;

const CHASSIS_MEMBERSHIP = 0x0001;
const ROAD_QUERY_ONLY_GROUPS = 0x00020000;
const KERB_COLLISION_GROUPS = (0x0008 << 16) | CHASSIS_MEMBERSHIP;
const BARRIER_COLLISION_GROUPS = (0x0004 << 16) | CHASSIS_MEMBERSHIP;

export interface WheelSurfaceCollider {
  readonly collider: RapierCollider;
  readonly surface: TrackSurfaceDefinition;
}

export interface TrackColliderSet {
  readonly trackId: string;
  readonly body: RapierRigidBody;
  readonly wheelSurfaceColliders: readonly WheelSurfaceCollider[];
  readonly collisionColliders: readonly RapierCollider[];
  readonly colliderCount: number;
  /** The canonical road arrays consumed by the trimesh adapter, retained for consistency checks. */
  readonly roadVertices: TrackGeometry["roadVertices"];
  readonly roadIndices: TrackGeometry["roadIndices"];
  readonly roadSurfaceGroups: readonly {
    readonly surfaceId: string;
    readonly indices: readonly number[];
  }[];
}

function toVertices(
  values: readonly { readonly x: number; readonly y: number; readonly z: number }[],
): Float32Array {
  const result = new Float32Array(values.length * 3);
  values.forEach((value, index) => {
    result[index * 3] = value.x;
    result[index * 3 + 1] = value.y;
    result[index * 3 + 2] = value.z;
  });
  return result;
}

function addSurfaceMesh(
  world: RapierWorld,
  body: RapierRigidBody,
  positions: Float32Array,
  indices: readonly number[],
  surface: TrackSurfaceDefinition,
  wheelSurfaceColliders: WheelSurfaceCollider[],
  collisionColliders: RapierCollider[],
  groups: number,
): void {
  if (indices.length < 3) return;
  const indexBuffer = new Uint32Array(indices);
  const description = RAPIER.ColliderDesc.trimesh(positions, indexBuffer)
    .setFriction(surface.gripScale)
    .setRestitution(0)
    .setCollisionGroups(groups);
  const collider = world.createCollider(description, body);
  collisionColliders.push(collider);
  wheelSurfaceColliders.push(Object.freeze({ collider, surface }));
}

function addStripCollider(
  world: RapierWorld,
  body: RapierRigidBody,
  strip: TrackStripGeometry,
  definition: TrackDefinition,
  wheelSurfaceColliders: WheelSurfaceCollider[],
  collisionColliders: RapierCollider[],
  groups: number,
): void {
  const surface = definition.surfaces.find((candidate) => candidate.id === strip.surfaceId);
  if (!surface) {
    throw new Error(
      "Track feature '" + strip.id + "' references unknown surface '" + strip.surfaceId + "'.",
    );
  }
  addSurfaceMesh(
    world,
    body,
    toVertices(strip.positions),
    strip.indices,
    surface,
    wheelSurfaceColliders,
    collisionColliders,
    groups,
  );
}

/**
 * Register static Rapier colliders from the canonical track geometry and deterministic feature data.
 * The road uses the canonical vertex buffer and canonical index values without resampling/retriangulation.
 */
export function createTrackColliders(
  world: RapierWorld,
  definition: TrackDefinition,
  geometry: TrackGeometry,
): TrackColliderSet {
  if (definition.id !== geometry.trackId || definition.version !== geometry.version) {
    throw new Error("Track definition and canonical geometry identity/version must match.");
  }

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const wheelSurfaceColliders: WheelSurfaceCollider[] = [];
  const collisionColliders: RapierCollider[] = [];

  try {
    const positions = toVertices(geometry.roadVertices);
    const indicesBySurface = new Map<string, number[]>();
    for (let sampleIndex = 0; sampleIndex < geometry.samples.length; sampleIndex += 1) {
      const surfaceId = geometry.samples[sampleIndex]!.surfaceId;
      const indices = indicesBySurface.get(surfaceId) ?? [];
      indices.push(...geometry.roadIndices.slice(sampleIndex * 6, sampleIndex * 6 + 6));
      indicesBySurface.set(surfaceId, indices);
    }

    for (const [surfaceId, indices] of indicesBySurface) {
      const surface = geometry.surfaces[surfaceId];
      if (!surface)
        throw new Error("Canonical road references unknown surface '" + surfaceId + "'.");
      addSurfaceMesh(
        world,
        body,
        positions,
        indices,
        surface,
        wheelSurfaceColliders,
        collisionColliders,
        ROAD_QUERY_ONLY_GROUPS,
      );
    }

    const environmentGeometry = generateTrackEnvironmentGeometry(definition, geometry);
    for (const strip of environmentGeometry.runoff) {
      // A configured runoffSurfaceId explicitly opts into physical wheel support.
      if (definition.environment?.runoffSurfaceId) {
        addStripCollider(
          world,
          body,
          strip,
          definition,
          wheelSurfaceColliders,
          collisionColliders,
          ROAD_QUERY_ONLY_GROUPS,
        );
      }
    }
    for (const strip of environmentGeometry.kerbs) {
      addStripCollider(
        world,
        body,
        strip,
        definition,
        wheelSurfaceColliders,
        collisionColliders,
        KERB_COLLISION_GROUPS,
      );
    }

    for (const segment of [...environmentGeometry.barriers, ...environmentGeometry.objects]) {
      const description = RAPIER.ColliderDesc.cuboid(
        segment.depthM / 2,
        segment.heightM / 2,
        segment.lengthM / 2,
      )
        .setTranslation(segment.position.x, segment.position.y, segment.position.z)
        .setRotation(segment.rotation)
        .setFriction(0.75)
        .setRestitution(0.05)
        .setCollisionGroups(BARRIER_COLLISION_GROUPS);
      collisionColliders.push(world.createCollider(description, body));
    }

    return Object.freeze({
      trackId: definition.id,
      body,
      wheelSurfaceColliders: Object.freeze(wheelSurfaceColliders),
      collisionColliders: Object.freeze(collisionColliders),
      colliderCount: collisionColliders.length,
      roadVertices: geometry.roadVertices,
      roadIndices: geometry.roadIndices,
      roadSurfaceGroups: Object.freeze(
        [...indicesBySurface.entries()].map(([surfaceId, indices]) =>
          Object.freeze({ surfaceId, indices: Object.freeze([...indices]) }),
        ),
      ),
    });
  } catch (error) {
    world.removeRigidBody(body);
    throw error;
  }
}

/** Chassis collides with barriers/kerbs, but the wheel-force road is deliberately query-only for the chassis. */
export const TRACK_CHASSIS_COLLISION_GROUPS = (CHASSIS_MEMBERSHIP << 16) | 0x000c;
export const TRACK_COLLISION_GROUPS = Object.freeze({
  roadQueryOnly: ROAD_QUERY_ONLY_GROUPS,
  kerbs: KERB_COLLISION_GROUPS,
  barriers: BARRIER_COLLISION_GROUPS,
});
