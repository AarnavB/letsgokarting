import RAPIER from "@dimforge/rapier3d-compat";
import { FixedStepCoordinator, type FrameAdvanceResult } from "../clock";
import type { InputCommand, SimulationSnapshot } from "../contracts";
import { DEFAULT_FIXED_TIMESTEP_SECONDS, SIMULATION_PROTOCOL_VERSION } from "../protocol";
import type { SimulationPort } from "../protocol";
import type { Quaternion, Vec3 } from "../contracts";
import { initializeRapier } from "./rapier-runtime";

export const SIMULATION_FIXED_TIMESTEP_SECONDS = DEFAULT_FIXED_TIMESTEP_SECONDS;
export const SIMULATION_GRAVITY: Vec3 = Object.freeze({ x: 0, y: -9.81, z: 0 });

const GROUND_HALF_EXTENTS = Object.freeze({ x: 50, y: 0.5, z: 50 });
const CHASSIS_HALF_EXTENTS = Object.freeze({ x: 0.8, y: 0.25, z: 0.5 });
const CHASSIS_START_POSITION = Object.freeze({ x: 0, y: 2, z: 0 });
const CHASSIS_DENSITY_KG_PER_M3 = 250;

const NEUTRAL_INPUT: InputCommand = Object.freeze({
  steering: 0,
  throttle: 0,
  brake: 0,
});

export interface DeterministicSimulationOptions {
  /** Maximum wall-clock delta accepted from one rendered frame. Excess is reported as clamped. */
  readonly maxFrameDeltaSeconds?: number;
  /** Maximum number of Rapier steps performed by one advanceFrame call. Backlog is retained. */
  readonly maxStepsPerFrame?: number;
}

export interface SimulationDiagnostics {
  readonly isDisposed: boolean;
  /** Canonical coordinator timestep (JavaScript number, exactly 1 / 120). */
  readonly fixedTimestepSeconds: number;
  /** Rapier WASM timestep readback; its internal f32 storage rounds 1 / 120 slightly. */
  readonly rapierTimestepSeconds: number | null;
  readonly gravity: Vec3;
  readonly rigidBodyCount: number;
  readonly colliderCount: number;
  readonly tick: number;
  readonly simulationTimeS: number;
  readonly accumulatorSeconds: number;
  readonly totalClampedTimeSeconds: number;
  readonly subscriberErrorCount: number;
}

export interface SimulationFrameResult extends FrameAdvanceResult {
  readonly tick: number;
  readonly simulationTimeS: number;
}

type RapierWorld = InstanceType<typeof RAPIER.World>;
type RapierRigidBody = ReturnType<RapierWorld["createRigidBody"]>;

function freezeVec3(value: Vec3): Vec3 {
  return Object.freeze({ x: value.x, y: value.y, z: value.z });
}

function freezeQuaternion(value: Quaternion): Quaternion {
  return Object.freeze({
    x: value.x,
    y: value.y,
    z: value.z,
    w: value.w,
  });
}

function normalizeInput(command: InputCommand): InputCommand {
  const finite = (name: string, value: number): number => {
    if (!Number.isFinite(value)) {
      throw new RangeError(`Input ${name} must be a finite number.`);
    }
    return value;
  };

  const steering = finite("steering", command.steering);
  const throttle = finite("throttle", command.throttle);
  const brake = finite("brake", command.brake);

  return Object.freeze({
    steering: Math.max(-1, Math.min(1, steering)),
    throttle: Math.max(0, Math.min(1, throttle)),
    brake: Math.max(0, Math.min(1, brake)),
  });
}

/**
 * Single-threaded Rapier simulation foundation.
 *
 * Rapier bodies and the World remain private. Callers can submit normalized input and read frozen
 * snapshots, but cannot mutate authoritative physics state through this API.
 */
const SIMULATION_CONSTRUCTION_TOKEN = Symbol("DeterministicSimulation construction token");

export class DeterministicSimulation implements SimulationPort {
  readonly protocolVersion = SIMULATION_PROTOCOL_VERSION;

  private readonly clock: FixedStepCoordinator;
  private world: RapierWorld | null = null;
  private chassis: RapierRigidBody | null = null;
  private tick = 0;
  private pendingInput: InputCommand = NEUTRAL_INPUT;
  private latchedInput: InputCommand = NEUTRAL_INPUT;
  private latestSnapshot: SimulationSnapshot | null = null;
  private readonly listeners = new Set<(snapshot: SimulationSnapshot) => void>();
  private disposed = false;
  private subscriberErrorCount = 0;

  private constructor(
    options: DeterministicSimulationOptions,
    constructionToken: typeof SIMULATION_CONSTRUCTION_TOKEN,
  ) {
    if (constructionToken !== SIMULATION_CONSTRUCTION_TOKEN) {
      throw new Error("DeterministicSimulation must be created through its asynchronous factory.");
    }

    this.clock = new FixedStepCoordinator({
      fixedStepSeconds: SIMULATION_FIXED_TIMESTEP_SECONDS,
      ...(options.maxFrameDeltaSeconds === undefined
        ? {}
        : { maxFrameDeltaSeconds: options.maxFrameDeltaSeconds }),
      ...(options.maxStepsPerFrame === undefined
        ? {}
        : { maxStepsPerFrame: options.maxStepsPerFrame }),
    });

    this.createWorld();
    this.latestSnapshot = this.captureSnapshot(freezeVec3({ x: 0, y: 0, z: 0 }));
  }

  static async create(
    options: DeterministicSimulationOptions = {},
  ): Promise<DeterministicSimulation> {
    await initializeRapier();
    return new DeterministicSimulation(options, SIMULATION_CONSTRUCTION_TOKEN);
  }

  get fixedTimestepSeconds(): number {
    return SIMULATION_FIXED_TIMESTEP_SECONDS;
  }

  setInput(command: InputCommand): void {
    this.ensureActive();
    // Queue a defensive immutable copy. It becomes active only when the next physics tick begins.
    this.pendingInput = normalizeInput(command);
  }

  advanceFrame(frameDeltaSeconds: number): SimulationFrameResult {
    this.ensureActive();

    const frameResult = this.clock.advanceFrame(frameDeltaSeconds, () => {
      this.stepFixed();
    });

    return Object.freeze({
      ...frameResult,
      tick: this.tick,
      simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
    });
  }

  getLatestSnapshot(): SimulationSnapshot | null {
    return this.disposed ? null : this.latestSnapshot;
  }

  subscribe(listener: (snapshot: SimulationSnapshot) => void): () => void {
    this.ensureActive();
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(): void {
    this.ensureActive();
    this.destroyWorld();
    this.clock.reset();
    this.tick = 0;
    this.pendingInput = NEUTRAL_INPUT;
    this.latchedInput = NEUTRAL_INPUT;
    this.createWorld();
    this.latestSnapshot = this.captureSnapshot(freezeVec3({ x: 0, y: 0, z: 0 }));
    this.publishSnapshot(this.latestSnapshot);
  }

  getDiagnostics(): SimulationDiagnostics {
    if (this.disposed || this.world === null) {
      return Object.freeze({
        isDisposed: true,
        fixedTimestepSeconds: SIMULATION_FIXED_TIMESTEP_SECONDS,
        rapierTimestepSeconds: null,
        gravity: SIMULATION_GRAVITY,
        rigidBodyCount: 0,
        colliderCount: 0,
        tick: this.tick,
        simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
        accumulatorSeconds: 0,
        totalClampedTimeSeconds: this.clock.totalClampedTimeSeconds,
        subscriberErrorCount: this.subscriberErrorCount,
      });
    }

    return Object.freeze({
      isDisposed: false,
      fixedTimestepSeconds: SIMULATION_FIXED_TIMESTEP_SECONDS,
      rapierTimestepSeconds: this.world.timestep,
      gravity: freezeVec3(this.world.gravity),
      rigidBodyCount: 2,
      colliderCount: 2,
      tick: this.tick,
      simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
      accumulatorSeconds: this.clock.accumulatorSeconds,
      totalClampedTimeSeconds: this.clock.totalClampedTimeSeconds,
      subscriberErrorCount: this.subscriberErrorCount,
    });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.destroyWorld();
    this.listeners.clear();
    this.latestSnapshot = null;
  }

  private createWorld(): void {
    const world = new RAPIER.World({ ...SIMULATION_GRAVITY });

    try {
      world.timestep = SIMULATION_FIXED_TIMESTEP_SECONDS;

      const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const groundCollider = RAPIER.ColliderDesc.cuboid(
        GROUND_HALF_EXTENTS.x,
        GROUND_HALF_EXTENTS.y,
        GROUND_HALF_EXTENTS.z,
      )
        .setTranslation(0, -GROUND_HALF_EXTENTS.y, 0)
        .setFriction(1);
      world.createCollider(groundCollider, groundBody);

      const chassisBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(
          CHASSIS_START_POSITION.x,
          CHASSIS_START_POSITION.y,
          CHASSIS_START_POSITION.z,
        ),
      );
      const chassisCollider = RAPIER.ColliderDesc.cuboid(
        CHASSIS_HALF_EXTENTS.x,
        CHASSIS_HALF_EXTENTS.y,
        CHASSIS_HALF_EXTENTS.z,
      )
        .setDensity(CHASSIS_DENSITY_KG_PER_M3)
        .setFriction(0.8);
      world.createCollider(chassisCollider, chassisBody);

      this.world = world;
      this.chassis = chassisBody;
    } catch (error) {
      world.free();
      throw error;
    }
  }

  private destroyWorld(): void {
    this.world?.free();
    this.world = null;
    this.chassis = null;
  }

  private stepFixed(): void {
    const world = this.world;
    const chassis = this.chassis;
    if (world === null || chassis === null) {
      throw new Error("The Rapier world is not available.");
    }

    // Input is latched before every fixed step, never from a renderer callback during a step.
    this.latchedInput = this.pendingInput;

    const beforeVelocity = chassis.linvel();
    world.step();
    const afterVelocity = chassis.linvel();

    const acceleration = freezeVec3({
      x: (afterVelocity.x - beforeVelocity.x) / SIMULATION_FIXED_TIMESTEP_SECONDS,
      y: (afterVelocity.y - beforeVelocity.y) / SIMULATION_FIXED_TIMESTEP_SECONDS,
      z: (afterVelocity.z - beforeVelocity.z) / SIMULATION_FIXED_TIMESTEP_SECONDS,
    });

    this.tick += 1;
    this.latestSnapshot = this.captureSnapshot(acceleration);
    this.publishSnapshot(this.latestSnapshot);
  }

  private captureSnapshot(accelerationWorldMps2: Vec3): SimulationSnapshot {
    const chassis = this.chassis;
    if (chassis === null) {
      throw new Error("The chassis rigid body is not available.");
    }

    const translation = chassis.translation();
    const rotation = chassis.rotation();
    const linearVelocity = chassis.linvel();
    const angularVelocity = chassis.angvel();

    return Object.freeze({
      tick: this.tick,
      simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
      chassisPose: Object.freeze({
        position: freezeVec3(translation),
        rotation: freezeQuaternion(rotation),
      }),
      linearVelocityWorldMps: freezeVec3(linearVelocity),
      angularVelocityWorldRadPerS: freezeVec3(angularVelocity),
      accelerationWorldMps2: freezeVec3(accelerationWorldMps2),
      input: this.latchedInput,
    });
  }

  private publishSnapshot(snapshot: SimulationSnapshot): void {
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // A consumer callback must not interrupt an authoritative physics tick.
        this.subscriberErrorCount += 1;
      }
    }
  }

  private ensureActive(): void {
    if (this.disposed) {
      throw new Error("This simulation has been disposed.");
    }
  }
}

export async function createDeterministicSimulation(
  options: DeterministicSimulationOptions = {},
): Promise<DeterministicSimulation> {
  return DeterministicSimulation.create(options);
}
