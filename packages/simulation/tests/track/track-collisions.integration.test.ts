import RAPIER from "@dimforge/rapier3d-compat";
import { afterEach, describe, expect, it } from "vitest";
import { createDeterministicSimulation, SIMULATION_FIXED_TIMESTEP_SECONDS } from "../../src/physics";
import { DEFAULT_KART_DEFINITION, KART_CONFIGURATIONS } from "../../src/vehicle";
import type { TrackDefinition } from "../../src/contracts/track";
import {
  createTrackColliders,
  generateTrackEnvironmentGeometry,
  generateTrackGeometry,
  TRACK_CHASSIS_COLLISION_GROUPS,
  TRACK_CATALOGUE,
  projectPositionOntoTrack,
} from "../../src/track";
import { initializeRapier } from "../../src/physics/rapier-runtime";

const simulations: Array<Awaited<ReturnType<typeof createDeterministicSimulation>>> = [];

async function createSimulation(trackDefinition: TrackDefinition, powered = false) {
  const simulation = await createDeterministicSimulation({
    trackDefinition,
    kartDefinition: powered ? KART_CONFIGURATIONS.rentalFourStroke : DEFAULT_KART_DEFINITION,
  });
  simulations.push(simulation);
  return simulation;
}

afterEach(() => {
  for (const simulation of simulations.splice(0)) simulation.dispose();
});

describe("Rapier track collision adapter", () => {
  it("builds surface-grouped road colliders from the exact canonical road arrays", async () => {
    await initializeRapier();
    const definition = TRACK_CATALOGUE.clubCircuit;
    const geometry = generateTrackGeometry(definition);
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    try {
      const colliders = createTrackColliders(world, definition, geometry);
      expect(colliders.trackId).toBe(definition.id);
      expect(colliders.roadVertices).toBe(geometry.roadVertices);
      expect(colliders.roadIndices).toBe(geometry.roadIndices);
      expect(colliders.roadSurfaceGroups.reduce((sum, group) => sum + group.indices.length, 0)).toBe(
        geometry.roadIndices.length,
      );
      expect(new Set(colliders.roadSurfaceGroups.map((group) => group.surfaceId))).toEqual(
        new Set(geometry.samples.map((sample) => sample.surfaceId)),
      );
      expect(colliders.wheelSurfaceColliders.some((entry) => entry.surface.id === "painted")).toBe(
        true,
      );
      expect(colliders.wheelSurfaceColliders.some((entry) => entry.surface.id === "gravel")).toBe(
        true,
      );
      expect(colliders.colliderCount).toBeGreaterThan(10);
      world.removeRigidBody(colliders.body);
    } finally {
      world.free();
    }
  });

  it("registers a generated circuit once, rejects duplicates, and unloads every track collider", async () => {
    const simulation = await createSimulation(TRACK_CATALOGUE.clubCircuit);
    expect(simulation.getLoadedTrackId()).toBe("club-circuit");
    expect(simulation.getTrackGeometry()?.trackId).toBe("club-circuit");
    expect(simulation.getDiagnostics().colliderCount).toBeGreaterThan(2);
    expect(() => simulation.loadTrack(TRACK_CATALOGUE.grandCircuit)).toThrow(
      "A track is already registered",
    );

    expect(simulation.unloadTrack()).toBe(true);
    expect(simulation.getLoadedTrackId()).toBeNull();
    expect(simulation.getTrackGeometry()).toBeNull();
    expect(simulation.getDiagnostics().colliderCount).toBe(2);
    expect(simulation.unloadTrack()).toBe(false);

    const reloaded = simulation.loadTrack(TRACK_CATALOGUE.technicalCircuit);
    expect(reloaded.trackId).toBe("technical-circuit");
    expect(simulation.getDiagnostics().colliderCount).toBeGreaterThan(2);
  });

  it("blocks a dynamic kart-body proxy at configured barriers and kerbs", async () => {
    await initializeRapier();
    const definition = TRACK_CATALOGUE.clubCircuit;
    const geometry = generateTrackGeometry(definition);
    const environment = generateTrackEnvironmentGeometry(definition, geometry);
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = SIMULATION_FIXED_TIMESTEP_SECONDS;

    try {
      const track = createTrackColliders(world, definition, geometry);
      const barrier = environment.barriers.find((feature) => feature.kind === "safety-barrier");
      expect(barrier).toBeDefined();
      const barrierBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(barrier!.position.x, barrier!.position.y, barrier!.position.z)
          .setGravityScale(0),
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.25, 0.3, 0.4).setCollisionGroups(
          TRACK_CHASSIS_COLLISION_GROUPS,
        ),
        barrierBody,
      );
      const beforeBarrier = barrierBody.translation();
      for (let tick = 0; tick < 8; tick += 1) world.step();
      const afterBarrier = barrierBody.translation();
      expect(
        Math.hypot(
          afterBarrier.x - beforeBarrier.x,
          afterBarrier.y - beforeBarrier.y,
          afterBarrier.z - beforeBarrier.z,
        ),
      ).toBeGreaterThan(0.02);

      const kerb = environment.kerbs[0];
      expect(kerb).toBeDefined();
      const kerbCentre = kerb!.positions.slice(0, 4).reduce(
        (sum, vertex) => ({ x: sum.x + vertex.x / 4, y: sum.y + vertex.y / 4, z: sum.z + vertex.z / 4 }),
        { x: 0, y: 0, z: 0 },
      );
      const kerbBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(
          kerbCentre.x,
          kerbCentre.y + 0.85,
          kerbCentre.z,
        ),
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.18, 0.22, 0.18).setCollisionGroups(
          TRACK_CHASSIS_COLLISION_GROUPS,
        ),
        kerbBody,
      );
      for (let tick = 0; tick < 90; tick += 1) world.step();
      expect(kerbBody.translation().y).toBeGreaterThan(kerbCentre.y - 0.15);
      world.removeRigidBody(track.body);
    } finally {
      world.free();
    }
  });

  it("resolves the actual contacted surface coefficients into tyre dynamics", async () => {
    const source = TRACK_CATALOGUE.clubCircuit;
    const paintedTrack: TrackDefinition = {
      ...source,
      id: "painted-test-circuit",
      centerline: source.centerline.map((point) => ({ ...point, surfaceId: "painted" })),
    };
    const simulation = await createSimulation(paintedTrack);
    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    const wheels = simulation.getLatestSnapshot()?.wheelDynamics;
    expect(wheels).toBeDefined();
    for (const wheel of Object.values(wheels ?? {})) {
      expect(wheel.inContact).toBe(true);
      expect(wheel.surfaceId).toBe("painted");
      expect(wheel.surfaceGripScale).toBeCloseTo(0.82, 8);
      expect(wheel.rollingResistanceScale).toBeCloseTo(1.12, 8);
      expect(wheel.roughnessScale).toBeCloseTo(1.35, 8);
    }
  });

  it("keeps a powered kart supported and driving on a generated racing circuit", async () => {
    const simulation = await createSimulation(TRACK_CATALOGUE.clubCircuit, true);
    simulation.setInput({ steering: 0, throttle: 1, brake: 0 });
    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);

    const initialWheels = simulation.getLatestSnapshot()?.wheelDynamics;
    expect(Object.values(initialWheels ?? {}).every((wheel) => wheel.inContact)).toBe(true);
    expect(Object.values(initialWheels ?? {}).every((wheel) => wheel.surfaceId)).toBe(true);

    for (let tick = 0; tick < 90; tick += 1) {
      simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    }

    const snapshot = simulation.getLatestSnapshot();
    expect(snapshot?.wheelDynamics).toBeDefined();
    const rearLeft = snapshot?.wheelDynamics?.["rear-left"];
    const rearRight = snapshot?.wheelDynamics?.["rear-right"];
    expect(
      Boolean(rearLeft?.inContact && rearRight?.inContact),
      JSON.stringify({
        chassisPosition: snapshot?.chassisPose.position,
        chassisRotation: snapshot?.chassisPose.rotation,
        velocity: snapshot?.linearVelocityWorldMps,
        angularVelocity: snapshot?.angularVelocityWorldRadPerS,
        centreProjection: snapshot
          ? projectPositionOntoTrack(
              simulation.getTrackGeometry()!,
              snapshot.chassisPose.position,
            )
          : null,
        frontWheels: {
          left: snapshot?.wheelDynamics?.["front-left"],
          right: snapshot?.wheelDynamics?.["front-right"],
        },
        engine: snapshot?.powertrain,
        rearLeft: rearLeft && {
          inContact: rearLeft.inContact,
          normalLoadN: rearLeft.normalLoadN,
          driveTorqueNm: rearLeft.driveTorqueNm,
          longitudinalForceN: rearLeft.longitudinalForceN,
          angularVelocityRadPerS: rearLeft.angularVelocityRadPerS,
          surfaceId: rearLeft.surfaceId,
        },
        rearRight: rearRight && {
          inContact: rearRight.inContact,
          normalLoadN: rearRight.normalLoadN,
          driveTorqueNm: rearRight.driveTorqueNm,
          longitudinalForceN: rearRight.longitudinalForceN,
          angularVelocityRadPerS: rearRight.angularVelocityRadPerS,
          surfaceId: rearRight.surfaceId,
        },
      }),
    ).toBe(true);
    expect(snapshot?.wheelDynamics?.["rear-left"].surfaceId).toBeTruthy();
    expect(snapshot?.wheelDynamics?.["rear-right"].surfaceId).toBeTruthy();
    expect(snapshot?.chassisPose.position.y).toBeGreaterThan(0.1);
    expect(snapshot?.chassisPose.position.y).toBeLessThan(3);
    const speedMps = Math.hypot(
      snapshot?.linearVelocityWorldMps.x ?? 0,
      snapshot?.linearVelocityWorldMps.z ?? 0,
    );
    expect(
      speedMps,
      JSON.stringify({
        speedMps,
        engine: snapshot?.powertrain,
        rearWheels: {
          left: snapshot?.wheelDynamics?.["rear-left"],
          right: snapshot?.wheelDynamics?.["rear-right"],
        },
      }),
    ).toBeGreaterThan(0.5);
  });
});
