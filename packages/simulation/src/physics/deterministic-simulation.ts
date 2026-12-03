import RAPIER from "@dimforge/rapier3d-compat";
import { FixedStepCoordinator, type FrameAdvanceResult } from "../clock";
import type {
  InputCommand,
  KartDefinition,
  Quaternion,
  SimulationSnapshot,
  Vec3,
  WheelCorner,
  WheelDynamicsSnapshot,
  WheelRenderPose,
  WheelSet,
} from "../contracts";
import {
  addVec3,
  calculateAckermannSteering,
  calculateFialaTyreForces,
  calculateImplicitBrushStiffness,
  calculateWheelKinematics,
  calculateWheelNormalLoads,
  chassisDownDirectionWorld,
  dotVec3,
  multiplyQuaternions,
  normalizeVec3,
  rotateVec3ByQuaternion,
  scaleVec3,
  transformPoint,
  wheelSteeringRotation,
  DEFAULT_KART_DEFINITION,
  createPowertrainState,
  createEngineTelemetry,
  integrateLockedRearAxle,
  stepPowertrain,
  validatePowertrainDefinition,
  type PowertrainState,
} from "../vehicle";
import { DEFAULT_FIXED_TIMESTEP_SECONDS, SIMULATION_PROTOCOL_VERSION } from "../protocol";
import type { SimulationPort } from "../protocol";
import { initializeRapier } from "./rapier-runtime";

export const SIMULATION_FIXED_TIMESTEP_SECONDS = DEFAULT_FIXED_TIMESTEP_SECONDS;
export const SIMULATION_GRAVITY: Vec3 = Object.freeze({ x: 0, y: -9.81, z: 0 });

const GROUND_HALF_EXTENTS = Object.freeze({ x: 50, y: 0.5, z: 50 });
const IDENTITY_QUATERNION: Quaternion = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });
const CONTACT_RAY_EPSILON_M = 0.005;
const WHEEL_CORNERS: readonly WheelCorner[] = [
  "front-left",
  "front-right",
  "rear-left",
  "rear-right",
];
// Collision groups encode membership=1 and filter=0. Wheel rays still query the collider, but the
// chassis box cannot create a second physical ground-support reaction alongside the tyre forces.
const CHASSIS_QUERY_ONLY_GROUPS = 0x00010000;
const SIMULATION_CONSTRUCTION_TOKEN = Symbol("DeterministicSimulation construction token");
const NEUTRAL_INPUT: InputCommand = Object.freeze({
  steering: 0,
  throttle: 0,
  brake: 0,
});

export interface DeterministicSimulationOptions {
  readonly maxFrameDeltaSeconds?: number;
  readonly maxStepsPerFrame?: number;
  readonly kartDefinition?: KartDefinition;
  /** Initial world velocity for controlled integration scenarios; defaults to rest. */
  readonly initialLinearVelocityWorldMps?: Vec3;
}

export interface SimulationDiagnostics {
  readonly isDisposed: boolean;
  readonly fixedTimestepSeconds: number;
  readonly rapierTimestepSeconds: number | null;
  readonly gravity: Vec3;
  readonly rigidBodyCount: number;
  readonly colliderCount: number;
  readonly wheelCount: number;
  readonly contactingWheelCount: number;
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
type RapierCollider = ReturnType<RapierWorld["createCollider"]>;

interface MutableWheelState {
  angularVelocityRadPerS: number;
  spinAngleRad: number;
}

interface WheelTickData {
  readonly kinematics: ReturnType<typeof calculateWheelKinematics>;
  readonly driveTorqueNm: number;
  readonly inContact: boolean;
  readonly contactPointWorldM: Vec3 | null;
  readonly contactNormalWorld: Vec3 | null;
  readonly normalLoadN: number;
  readonly steerAngleRad: number;
  readonly longitudinalForceN: number;
  readonly lateralForceN: number;
}

function freezeVec3(value: Vec3): Vec3 {
  return Object.freeze({ x: value.x, y: value.y, z: value.z });
}

function freezeQuaternion(value: Quaternion): Quaternion {
  return Object.freeze({ x: value.x, y: value.y, z: value.z, w: value.w });
}

function freezeWheelSet<T>(value: Record<WheelCorner, T>): WheelSet<T> {
  return Object.freeze({
    "front-left": value["front-left"],
    "front-right": value["front-right"],
    "rear-left": value["rear-left"],
    "rear-right": value["rear-right"],
  });
}

function normalizeInput(command: InputCommand): InputCommand {
  if (![command.steering, command.throttle, command.brake].every(Number.isFinite)) {
    throw new RangeError("Input values must be finite.");
  }
  const clutch = command.clutch;
  if (clutch !== undefined && !Number.isFinite(clutch)) {
    throw new RangeError("Clutch input must be finite.");
  }
  return Object.freeze({
    steering: Math.max(-1, Math.min(1, command.steering)),
    throttle: Math.max(0, Math.min(1, command.throttle)),
    brake: Math.max(0, Math.min(1, command.brake)),
    ...(command.shiftUp === undefined ? {} : { shiftUp: Boolean(command.shiftUp) }),
    ...(command.shiftDown === undefined ? {} : { shiftDown: Boolean(command.shiftDown) }),
    ...(clutch === undefined ? {} : { clutch: Math.max(0, Math.min(1, clutch)) }),
  });
}

function validateKart(kart: KartDefinition): void {
  const dimensions = kart.chassis.dimensions;
  const positiveValues = [
    kart.chassis.massKg,
    dimensions.lengthM,
    dimensions.widthM,
    dimensions.heightM,
    kart.steering.wheelbaseM,
    kart.steering.frontTrackM,
  ];
  if (positiveValues.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new RangeError("Kart mass, dimensions, wheelbase and front track must be positive.");
  }
  const com = kart.chassis.centerOfMassLocalM;
  if (![com.x, com.y, com.z].every(Number.isFinite)) {
    throw new RangeError("Kart center of mass must be finite.");
  }
  if (
    !Number.isFinite(kart.steering.maxRoadWheelAngleRad) ||
    kart.steering.maxRoadWheelAngleRad <= 0 ||
    !Number.isFinite(kart.steering.ackermannFactor) ||
    kart.steering.ackermannFactor < 0 ||
    kart.steering.ackermannFactor > 1
  ) {
    throw new RangeError("Kart steering limits and Ackermann factor are invalid.");
  }

  for (const corner of WHEEL_CORNERS) {
    const wheel = kart.wheels[corner];
    if (wheel.corner !== corner) {
      throw new RangeError("WheelSet keys must match each WheelDefinition corner.");
    }
    const hub = wheel.hubPositionLocalM;
    if (![hub.x, hub.y, hub.z].every(Number.isFinite)) {
      throw new RangeError("Wheel hub positions must be finite.");
    }
    const tyre = wheel.tyre;
    const tyrePositiveValues = [
      tyre.radiusM,
      tyre.widthM,
      tyre.massKg,
      tyre.rotationalInertiaKgM2,
      tyre.longitudinalStiffnessN,
      tyre.corneringStiffnessNPerRad,
    ];
    if (tyrePositiveValues.some((value) => !Number.isFinite(value) || value <= 0)) {
      throw new RangeError("Tyre dimensions, mass, inertia and stiffness must be positive.");
    }
    if (
      !Number.isFinite(tyre.peakFrictionCoefficient) ||
      tyre.peakFrictionCoefficient < 0 ||
      !Number.isFinite(tyre.rollingResistanceCoefficient) ||
      tyre.rollingResistanceCoefficient < 0
    ) {
      throw new RangeError("Tyre friction and rolling resistance coefficients are invalid.");
    }
  }

  const frontWheelbase =
    (kart.wheels["rear-left"].hubPositionLocalM.z +
      kart.wheels["rear-right"].hubPositionLocalM.z -
      kart.wheels["front-left"].hubPositionLocalM.z -
      kart.wheels["front-right"].hubPositionLocalM.z) /
    2;
  if (frontWheelbase <= 1e-4 || Math.abs(frontWheelbase - kart.steering.wheelbaseM) > 0.25) {
    throw new RangeError("Steering wheelbase must agree with the configured wheel hub geometry.");
  }
  const frontTrack = Math.abs(
    kart.wheels["front-right"].hubPositionLocalM.x - kart.wheels["front-left"].hubPositionLocalM.x,
  );
  if (Math.abs(frontTrack - kart.steering.frontTrackM) > 0.25) {
    throw new RangeError("Steering front track must agree with the configured wheel hubs.");
  }
  if (
    kart.brakes !== undefined &&
    (!Number.isFinite(kart.brakes.maximumWheelTorqueNm) || kart.brakes.maximumWheelTorqueNm < 0)
  ) {
    throw new RangeError("Maximum per-wheel brake torque cannot be negative.");
  }
  if (kart.powertrain !== undefined) {
    validatePowertrainDefinition(kart.powertrain);
    if (
      !kart.wheels["rear-left"].driven ||
      !kart.wheels["rear-right"].driven ||
      kart.wheels["front-left"].driven ||
      kart.wheels["front-right"].driven
    ) {
      throw new RangeError(
        "The configured rear live axle requires two driven rear wheels and two non-driven front wheels.",
      );
    }
  }
}

/**
 * Four-wheel rigid-chassis simulation. Every wheel has independent contact, kinematics and tyre
 * forces. Powertrain karts couple both driven rear wheels to one solid-axle rotational state.
 */
export class DeterministicSimulation implements SimulationPort {
  readonly protocolVersion = SIMULATION_PROTOCOL_VERSION;

  private readonly clock: FixedStepCoordinator;
  private readonly kart: KartDefinition;
  private readonly initialLinearVelocityWorldMps: Vec3;
  private powertrainState: PowertrainState | null = null;
  private world: RapierWorld | null = null;
  private chassis: RapierRigidBody | null = null;
  /** Queryable non-chassis surfaces. The ground is the sole surface collider at this stage. */
  private wheelQueryColliders: RapierCollider[] = [];
  private tick = 0;
  private pendingInput: InputCommand = NEUTRAL_INPUT;
  private latchedInput: InputCommand = NEUTRAL_INPUT;
  private readonly wheelStates: Record<WheelCorner, MutableWheelState> = {
    "front-left": { angularVelocityRadPerS: 0, spinAngleRad: 0 },
    "front-right": { angularVelocityRadPerS: 0, spinAngleRad: 0 },
    "rear-left": { angularVelocityRadPerS: 0, spinAngleRad: 0 },
    "rear-right": { angularVelocityRadPerS: 0, spinAngleRad: 0 },
  };
  private lastAccelerationWorldMps2: Vec3 = Object.freeze({ x: 0, y: 0, z: 0 });
  private latestSnapshot: SimulationSnapshot | null = null;
  private readonly listeners = new Set<(snapshot: SimulationSnapshot) => void>();
  private disposed = false;
  private subscriberErrorCount = 0;

  private constructor(
    options: DeterministicSimulationOptions,
    token: typeof SIMULATION_CONSTRUCTION_TOKEN,
  ) {
    if (token !== SIMULATION_CONSTRUCTION_TOKEN) {
      throw new Error("DeterministicSimulation must be created through its asynchronous factory.");
    }

    this.kart = options.kartDefinition ?? DEFAULT_KART_DEFINITION;
    validateKart(this.kart);
    this.powertrainState =
      this.kart.powertrain === undefined ? null : createPowertrainState(this.kart.powertrain);
    const initialVelocity = options.initialLinearVelocityWorldMps ?? { x: 0, y: 0, z: 0 };
    if (![initialVelocity.x, initialVelocity.y, initialVelocity.z].every(Number.isFinite)) {
      throw new RangeError("Initial chassis velocity must be finite.");
    }
    this.initialLinearVelocityWorldMps = freezeVec3(initialVelocity);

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
    this.latestSnapshot = this.captureInitialSnapshot();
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
    this.pendingInput = normalizeInput(command);
  }

  advanceFrame(frameDeltaSeconds: number): SimulationFrameResult {
    this.ensureActive();
    const frameResult = this.clock.advanceFrame(frameDeltaSeconds, () => this.stepFixed());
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
    return () => this.listeners.delete(listener);
  }

  reset(): void {
    this.ensureActive();
    this.destroyWorld();
    this.clock.reset();
    this.tick = 0;
    this.pendingInput = NEUTRAL_INPUT;
    this.latchedInput = NEUTRAL_INPUT;
    this.lastAccelerationWorldMps2 = Object.freeze({ x: 0, y: 0, z: 0 });
    this.powertrainState =
      this.kart.powertrain === undefined ? null : createPowertrainState(this.kart.powertrain);
    this.createWorld();
    this.latestSnapshot = this.captureInitialSnapshot();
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
        wheelCount: 4,
        contactingWheelCount: 0,
        tick: this.tick,
        simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
        accumulatorSeconds: 0,
        totalClampedTimeSeconds: this.clock.totalClampedTimeSeconds,
        subscriberErrorCount: this.subscriberErrorCount,
      });
    }

    const wheelData = this.latestSnapshot?.wheelDynamics;
    const contactingWheelCount = wheelData
      ? WHEEL_CORNERS.filter((corner) => wheelData[corner].inContact).length
      : 0;

    return Object.freeze({
      isDisposed: false,
      fixedTimestepSeconds: SIMULATION_FIXED_TIMESTEP_SECONDS,
      rapierTimestepSeconds: this.world.timestep,
      gravity: freezeVec3(this.world.gravity),
      rigidBodyCount: 2,
      colliderCount: 2,
      wheelCount: 4,
      contactingWheelCount,
      tick: this.tick,
      simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
      accumulatorSeconds: this.clock.accumulatorSeconds,
      totalClampedTimeSeconds: this.clock.totalClampedTimeSeconds,
      subscriberErrorCount: this.subscriberErrorCount,
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.destroyWorld();
    this.listeners.clear();
    this.latestSnapshot = null;
  }

  private initialChassisPosition(): Vec3 {
    const lowestConfiguredHub = WHEEL_CORNERS.reduce((minimum, corner) => {
      const wheel = this.kart.wheels[corner];
      return Math.min(minimum, wheel.hubPositionLocalM.y);
    }, Number.POSITIVE_INFINITY);
    const largestRadius = WHEEL_CORNERS.reduce(
      (maximum, corner) => Math.max(maximum, this.kart.wheels[corner].tyre.radiusM),
      0,
    );
    // Spawn just inside the real query tolerance so no unmodeled touchdown impulse is needed.
    return {
      x: 0,
      y: largestRadius - lowestConfiguredHub + CONTACT_RAY_EPSILON_M * 0.8,
      z: 0,
    };
  }

  private createWorld(): void {
    const world = new RAPIER.World({ ...SIMULATION_GRAVITY });
    try {
      world.timestep = SIMULATION_FIXED_TIMESTEP_SECONDS;

      const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const groundColliderDesc = RAPIER.ColliderDesc.cuboid(
        GROUND_HALF_EXTENTS.x,
        GROUND_HALF_EXTENTS.y,
        GROUND_HALF_EXTENTS.z,
      )
        .setTranslation(0, -GROUND_HALF_EXTENTS.y, 0)
        .setFriction(1);
      const groundCollider = world.createCollider(groundColliderDesc, groundBody);
      const dimensions = this.kart.chassis.dimensions;
      const mass = this.kart.chassis.massKg;
      const length = dimensions.lengthM;
      const width = dimensions.widthM;
      const height = dimensions.heightM;
      const inertia = {
        x: (mass * (height * height + length * length)) / 12,
        y: (mass * (width * width + length * length)) / 12,
        z: (mass * (width * width + height * height)) / 12,
      };
      const initialPosition = this.initialChassisPosition();
      const chassisBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(
          initialPosition.x,
          initialPosition.y,
          initialPosition.z,
        ),
      );
      const chassisCollider = RAPIER.ColliderDesc.cuboid(
        dimensions.widthM / 2,
        dimensions.heightM / 2,
        dimensions.lengthM / 2,
      )
        .setMassProperties(mass, this.kart.chassis.centerOfMassLocalM, inertia, IDENTITY_QUATERNION)
        .setCollisionGroups(CHASSIS_QUERY_ONLY_GROUPS)
        .setFriction(0.8);
      world.createCollider(chassisCollider, chassisBody);

      chassisBody.setLinvel(this.initialLinearVelocityWorldMps, true);
      this.world = world;
      this.chassis = chassisBody;
      // Register only environment surfaces for wheel queries; the chassis is never queryable.
      this.wheelQueryColliders = [groundCollider];

      for (const corner of WHEEL_CORNERS) {
        this.wheelStates[corner].angularVelocityRadPerS =
          -this.initialLinearVelocityWorldMps.z / this.kart.wheels[corner].tyre.radiusM;
        this.wheelStates[corner].spinAngleRad = 0;
      }
      if (this.kart.powertrain?.transmission.rearAxle === "locked-live-axle") {
        const meanRearTyreRadiusM =
          (this.kart.wheels["rear-left"].tyre.radiusM +
            this.kart.wheels["rear-right"].tyre.radiusM) /
          2;
        const sharedAxleSpeed =
          -this.initialLinearVelocityWorldMps.z / meanRearTyreRadiusM;
        this.wheelStates["rear-left"].angularVelocityRadPerS = sharedAxleSpeed;
        this.wheelStates["rear-right"].angularVelocityRadPerS = sharedAxleSpeed;
      }
    } catch (error) {
      world.free();
      this.wheelQueryColliders = [];
      throw error;
    }
  }

  private destroyWorld(): void {
    this.world?.free();
    this.world = null;
    this.chassis = null;
    this.wheelQueryColliders = [];
  }

  private queryWheelContact(
    hubPositionWorldM: Vec3,
    downDirectionWorld: Vec3,
    radiusM: number,
  ): { readonly point: Vec3; readonly normal: Vec3 } | null {
    const ray = new RAPIER.Ray(hubPositionWorldM, downDirectionWorld);
    const maxToi = radiusM + CONTACT_RAY_EPSILON_M;
    let nearestTimeOfImpact = Number.POSITIVE_INFINITY;
    let nearestNormal: Vec3 | null = null;

    // Cast separately against each registered environment shape. The chassis collider is excluded
    // structurally: it is never added to this private surface-query list.
    for (const collider of this.wheelQueryColliders) {
      const intersection = collider.castRayAndGetNormal(ray, maxToi, true);
      if (intersection === null || intersection.timeOfImpact >= nearestTimeOfImpact) {
        continue;
      }

      const normal = intersection.normal;
      const normalMagnitude = Math.hypot(normal.x, normal.y, normal.z);
      // A solid ray starting inside a shape can report TOI=0 with a zero normal and is
      // rejected by the normal check. A zero-time hit with a valid normal is a real boundary hit.
      if (!Number.isFinite(normalMagnitude) || normalMagnitude <= 1e-12) {
        continue;
      }

      nearestTimeOfImpact = intersection.timeOfImpact;
      nearestNormal = normalizeVec3(normal);
    }

    if (nearestNormal === null) return null;
    return {
      point: freezeVec3(ray.pointAt(nearestTimeOfImpact)),
      normal: freezeVec3(nearestNormal),
    };
  }

  private stepFixed(): void {
    const world = this.world;
    const chassis = this.chassis;
    if (world === null || chassis === null) {
      throw new Error("The Rapier world is not available.");
    }

    this.latchedInput = this.pendingInput;
    const dt = SIMULATION_FIXED_TIMESTEP_SECONDS;
    const chassisPosition = chassis.translation();
    const chassisRotation = chassis.rotation();
    const linearVelocity = chassis.linvel();
    const angularVelocity = chassis.angvel();
    const down = chassisDownDirectionWorld(chassisRotation);
    const steering = calculateAckermannSteering(this.latchedInput.steering, this.kart.steering);
    const steeringByCorner: Record<WheelCorner, number> = {
      "front-left": this.kart.wheels["front-left"].steerable ? steering.frontLeftAngleRad : 0,
      "front-right": this.kart.wheels["front-right"].steerable ? steering.frontRightAngleRad : 0,
      "rear-left": 0,
      "rear-right": 0,
    };

    const contacts: Record<WheelCorner, boolean> = {
      "front-left": false,
      "front-right": false,
      "rear-left": false,
      "rear-right": false,
    };
    const contactPoints: Record<WheelCorner, Vec3 | null> = {
      "front-left": null,
      "front-right": null,
      "rear-left": null,
      "rear-right": null,
    };
    const contactNormals: Record<WheelCorner, Vec3 | null> = {
      "front-left": null,
      "front-right": null,
      "rear-left": null,
      "rear-right": null,
    };
    const kinematics: Record<WheelCorner, ReturnType<typeof calculateWheelKinematics> | null> = {
      "front-left": null,
      "front-right": null,
      "rear-left": null,
      "rear-right": null,
    };

    for (const corner of WHEEL_CORNERS) {
      const definition = this.kart.wheels[corner];
      const hub = transformPoint(chassisPosition, chassisRotation, definition.hubPositionLocalM);
      const contact = this.queryWheelContact(hub, down, definition.tyre.radiusM);
      contacts[corner] = contact !== null;
      contactPoints[corner] = contact?.point ?? null;
      contactNormals[corner] = contact?.normal ?? null;
      kinematics[corner] = calculateWheelKinematics({
        chassisPositionWorldM: chassisPosition,
        chassisRotationWorld: chassisRotation,
        chassisLinearVelocityWorldMps: linearVelocity,
        chassisAngularVelocityWorldRadPerS: angularVelocity,
        hubPositionLocalM: definition.hubPositionLocalM,
        steerAngleRad: steeringByCorner[corner],
        tyreRadiusM: definition.tyre.radiusM,
        wheelAngularVelocityRadPerS: this.wheelStates[corner].angularVelocityRadPerS,
        contactNormalWorld: contact?.normal ?? null,
      });
    }

    const chassisForward = rotateVec3ByQuaternion(chassisRotation, { x: 0, y: 0, z: -1 });
    const chassisRight = rotateVec3ByQuaternion(chassisRotation, { x: 1, y: 0, z: 0 });
    const longitudinalAcceleration = dotVec3(this.lastAccelerationWorldMps2, chassisForward);
    const lateralAcceleration = dotVec3(this.lastAccelerationWorldMps2, chassisRight);
    const contactNormalApproachSpeeds = WHEEL_CORNERS.flatMap((corner) => {
      const normal = contactNormals[corner];
      const wheelKinematics = kinematics[corner];
      if (!contacts[corner] || normal === null || wheelKinematics === null) return [];
      return [Math.max(0, -dotVec3(wheelKinematics.pointVelocityWorldMps, normal))];
    });
    const averageNormalApproachSpeedMps =
      contactNormalApproachSpeeds.length > 0
        ? contactNormalApproachSpeeds.reduce((sum, speed) => sum + speed, 0) /
          contactNormalApproachSpeeds.length
        : 0;
    const impactSupportAccelerationMps2 =
      averageNormalApproachSpeedMps / SIMULATION_FIXED_TIMESTEP_SECONDS;

    const normalLoads = calculateWheelNormalLoads({
      kart: this.kart,
      inContact: contacts,
      longitudinalAccelerationMps2: longitudinalAcceleration,
      lateralAccelerationMps2: lateralAcceleration,
      impactSupportAccelerationMps2,
    });

    chassis.resetForces(true);
    chassis.resetTorques(true);
    const wheelTickData = {} as Record<WheelCorner, WheelTickData>;
    const maximumBrakeTorque = this.kart.brakes?.maximumWheelTorqueNm ?? 0;
    const lockedRearAxle =
      this.kart.powertrain?.transmission.rearAxle === "locked-live-axle";
    const tyreReactionTorques: Record<WheelCorner, number> = {
      "front-left": 0,
      "front-right": 0,
      "rear-left": 0,
      "rear-right": 0,
    };

    for (const corner of WHEEL_CORNERS) {
      const definition = this.kart.wheels[corner];
      const tyre = definition.tyre;
      const wheelKinematics = kinematics[corner];
      if (wheelKinematics === null) {
        throw new Error("Wheel kinematics were not calculated.");
      }

      const inContact = contacts[corner];
      const normalLoadN = inContact ? normalLoads[corner] : 0;
      const longitudinalSlipVelocityScaleMps = Math.max(
        Math.abs(wheelKinematics.longitudinalVelocityMps),
        Math.abs(this.wheelStates[corner].angularVelocityRadPerS * tyre.radiusM),
        0.5,
      );
      const lateralSlipVelocityScaleMps = Math.max(
        Math.abs(wheelKinematics.longitudinalVelocityMps),
        0.5,
      );
      const com = this.kart.chassis.centerOfMassLocalM;
      const yawInertia =
        this.kart.chassis.yawInertiaKgM2 ??
        (this.kart.chassis.massKg *
          (this.kart.chassis.dimensions.lengthM ** 2 + this.kart.chassis.dimensions.widthM ** 2)) /
          12;
      const longitudinalYawLeverM = definition.hubPositionLocalM.x - com.x;
      const lateralYawLeverM = definition.hubPositionLocalM.z - com.z;
      const longitudinalEffectiveInverseMass =
        1 / this.kart.chassis.massKg +
        tyre.radiusM ** 2 / tyre.rotationalInertiaKgM2 +
        longitudinalYawLeverM ** 2 / yawInertia;
      const lateralEffectiveInverseMass =
        1 / this.kart.chassis.massKg + lateralYawLeverM ** 2 / yawInertia;

      // The configured tyre stiffness is preserved as the model parameter. Its per-tick effective
      // value is solved implicitly against wheel/chassis mass so a stiff brush does not destabilize
      // the 120 Hz discrete update.
      const effectiveLongitudinalStiffnessN = calculateImplicitBrushStiffness(
        tyre.longitudinalStiffnessN,
        longitudinalEffectiveInverseMass,
        longitudinalSlipVelocityScaleMps,
        dt,
      );
      const effectiveCorneringStiffnessNPerRad = calculateImplicitBrushStiffness(
        tyre.corneringStiffnessNPerRad,
        lateralEffectiveInverseMass,
        lateralSlipVelocityScaleMps,
        dt,
      );
      const tyreForces = calculateFialaTyreForces({
        slipRatio: wheelKinematics.longitudinalSlipRatio,
        slipAngleRad: wheelKinematics.slipAngleRad,
        longitudinalVelocityMps: wheelKinematics.longitudinalVelocityMps,
        normalLoadN,
        peakFrictionCoefficient: tyre.peakFrictionCoefficient,
        longitudinalStiffnessN: effectiveLongitudinalStiffnessN,
        corneringStiffnessNPerRad: effectiveCorneringStiffnessNPerRad,
        rollingResistanceCoefficient: tyre.rollingResistanceCoefficient,
      });

      if (inContact && normalLoadN > 0) {
        const normal = contactNormals[corner];
        const point = contactPoints[corner];
        if (normal === null || point === null) {
          throw new Error("A contacting wheel must have a contact point and normal.");
        }
        const forceWorld = addVec3(
          addVec3(
            scaleVec3(wheelKinematics.forwardWorld, tyreForces.longitudinalForceN),
            scaleVec3(wheelKinematics.rightWorld, tyreForces.lateralForceN),
          ),
          scaleVec3(normal, normalLoadN),
        );
        // Actual world contact points preserve individual tyre moment arms on the chassis.
        chassis.addForceAtPoint(forceWorld, point, true);
      }

      const wheelState = this.wheelStates[corner];
      const tyreReactionTorqueNm = -tyreForces.longitudinalForceN * tyre.radiusM;
      tyreReactionTorques[corner] = tyreReactionTorqueNm;

      // A configured live rear axle is advanced once below as a single angular degree of
      // freedom. The front pair and non-powertrain baseline kart retain independent wheel spin.
      if (!lockedRearAxle || corner === "front-left" || corner === "front-right") {
        const rollingDirection =
          Math.abs(wheelState.angularVelocityRadPerS) > 1e-4
            ? Math.sign(wheelState.angularVelocityRadPerS)
            : Math.sign(wheelKinematics.longitudinalVelocityMps);
        const brakeTorque = maximumBrakeTorque * this.latchedInput.brake * rollingDirection;
        const angularAcceleration =
          (tyreReactionTorqueNm - brakeTorque) / tyre.rotationalInertiaKgM2;
        let nextAngularVelocity = wheelState.angularVelocityRadPerS + angularAcceleration * dt;
        if (
          this.latchedInput.brake > 0 &&
          rollingDirection !== 0 &&
          nextAngularVelocity * rollingDirection < 0
        ) {
          nextAngularVelocity = 0;
        }
        wheelState.angularVelocityRadPerS = nextAngularVelocity;
        wheelState.spinAngleRad += nextAngularVelocity * dt;
        wheelState.spinAngleRad =
          ((((wheelState.spinAngleRad + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) -
          Math.PI;
      }

      wheelTickData[corner] = Object.freeze({
        kinematics: wheelKinematics,
        inContact,
        contactPointWorldM: contactPoints[corner],
        contactNormalWorld: contactNormals[corner],
        normalLoadN,
        steerAngleRad: steeringByCorner[corner],
        longitudinalForceN: tyreForces.longitudinalForceN,
        lateralForceN: tyreForces.lateralForceN,
        driveTorqueNm: 0,
      });
    }

    if (lockedRearAxle) {
      const rearLeftDefinition = this.kart.wheels["rear-left"];
      const rearRightDefinition = this.kart.wheels["rear-right"];
      const rearAxleAngularVelocityRadPerS =
        (this.wheelStates["rear-left"].angularVelocityRadPerS +
          this.wheelStates["rear-right"].angularVelocityRadPerS) /
        2;
      const rearAxleInertiaKgM2 =
        rearLeftDefinition.tyre.rotationalInertiaKgM2 +
        rearRightDefinition.tyre.rotationalInertiaKgM2;
      const tyreReactionTorqueNm =
        tyreReactionTorques["rear-left"] + tyreReactionTorques["rear-right"];
      const rearBrakeTorqueNm = maximumBrakeTorque * this.latchedInput.brake * 2;
      const brakeDirection =
        Math.abs(rearAxleAngularVelocityRadPerS) > 1e-6
          ? Math.sign(rearAxleAngularVelocityRadPerS)
          : Math.sign(-tyreReactionTorqueNm);
      const rearAxleExternalTorqueNm =
        tyreReactionTorqueNm - rearBrakeTorqueNm * brakeDirection;

      let axleDriveTorqueNm = 0;
      if (this.kart.powertrain !== undefined && this.powertrainState !== null) {
        const powertrainStep = stepPowertrain(
          this.kart.powertrain,
          this.powertrainState,
          this.latchedInput,
          rearAxleAngularVelocityRadPerS,
          rearAxleInertiaKgM2,
          rearAxleExternalTorqueNm,
          dt,
        );
        this.powertrainState = powertrainStep.state;
        axleDriveTorqueNm = powertrainStep.axleDriveTorqueNm;
      }

      const axleResult = integrateLockedRearAxle({
        angularVelocityRadPerS: rearAxleAngularVelocityRadPerS,
        driveTorqueNm: axleDriveTorqueNm,
        leftTyreReactionTorqueNm: tyreReactionTorques["rear-left"],
        rightTyreReactionTorqueNm: tyreReactionTorques["rear-right"],
        serviceBrakeTorqueNm: rearBrakeTorqueNm,
        rotationalInertiaKgM2: rearAxleInertiaKgM2,
        timestepSeconds: dt,
      });
      const nextSpinAngle =
        ((((this.wheelStates["rear-left"].spinAngleRad +
          axleResult.angularVelocityRadPerS * dt +
          Math.PI) %
          (2 * Math.PI)) +
          2 * Math.PI) %
          (2 * Math.PI)) -
        Math.PI;

      this.wheelStates["rear-left"].angularVelocityRadPerS =
        axleResult.angularVelocityRadPerS;
      this.wheelStates["rear-right"].angularVelocityRadPerS =
        axleResult.angularVelocityRadPerS;
      this.wheelStates["rear-left"].spinAngleRad = nextSpinAngle;
      this.wheelStates["rear-right"].spinAngleRad = nextSpinAngle;

      wheelTickData["rear-left"] = Object.freeze({
        ...wheelTickData["rear-left"],
        driveTorqueNm: axleResult.leftDriveTorqueNm,
      });
      wheelTickData["rear-right"] = Object.freeze({
        ...wheelTickData["rear-right"],
        driveTorqueNm: axleResult.rightDriveTorqueNm,
      });
    }

    const beforeVelocity = linearVelocity;
    world.step();
    const afterVelocity = chassis.linvel();
    this.lastAccelerationWorldMps2 = freezeVec3({
      x: (afterVelocity.x - beforeVelocity.x) / dt,
      y: (afterVelocity.y - beforeVelocity.y) / dt,
      z: (afterVelocity.z - beforeVelocity.z) / dt,
    });

    this.tick += 1;
    this.latestSnapshot = this.captureSnapshot(this.lastAccelerationWorldMps2, wheelTickData);
    this.publishSnapshot(this.latestSnapshot);
  }

  private captureInitialSnapshot(): SimulationSnapshot {
    const chassis = this.chassis;
    if (chassis === null) {
      throw new Error("The chassis rigid body is not available.");
    }

    const chassisPosition = chassis.translation();
    const chassisRotation = chassis.rotation();
    const down = chassisDownDirectionWorld(chassisRotation);
    const steering = calculateAckermannSteering(this.latchedInput.steering, this.kart.steering);
    const wheelData = {} as Record<WheelCorner, WheelTickData>;

    for (const corner of WHEEL_CORNERS) {
      const definition = this.kart.wheels[corner];
      const steerAngleRad = definition.steerable
        ? corner === "front-left"
          ? steering.frontLeftAngleRad
          : steering.frontRightAngleRad
        : 0;
      const hubPositionWorldM = transformPoint(
        chassisPosition,
        chassisRotation,
        definition.hubPositionLocalM,
      );
      const contact = this.queryWheelContact(hubPositionWorldM, down, definition.tyre.radiusM);
      const kinematics = calculateWheelKinematics({
        chassisPositionWorldM: chassisPosition,
        chassisRotationWorld: chassisRotation,
        chassisLinearVelocityWorldMps: chassis.linvel(),
        chassisAngularVelocityWorldRadPerS: chassis.angvel(),
        hubPositionLocalM: definition.hubPositionLocalM,
        steerAngleRad,
        tyreRadiusM: definition.tyre.radiusM,
        wheelAngularVelocityRadPerS: this.wheelStates[corner].angularVelocityRadPerS,
        contactNormalWorld: contact?.normal ?? null,
      });

      wheelData[corner] = Object.freeze({
        kinematics,
        inContact: contact !== null,
        contactPointWorldM: contact?.point ?? null,
        contactNormalWorld: contact?.normal ?? null,
        normalLoadN: 0,
        steerAngleRad,
        longitudinalForceN: 0,
        lateralForceN: 0,
        driveTorqueNm: 0,
      });
    }

    return this.captureSnapshot(freezeVec3({ x: 0, y: 0, z: 0 }), wheelData);
  }

  private captureSnapshot(
    accelerationWorldMps2: Vec3,
    wheelData: Record<WheelCorner, WheelTickData> | null,
  ): SimulationSnapshot {
    const chassis = this.chassis;
    if (chassis === null) {
      throw new Error("The chassis rigid body is not available.");
    }

    const chassisPosition = chassis.translation();
    const chassisRotation = chassis.rotation();
    const linearVelocity = chassis.linvel();
    const angularVelocity = chassis.angvel();
    const steering = calculateAckermannSteering(this.latchedInput.steering, this.kart.steering);
    const steeringByCorner: Record<WheelCorner, number> = {
      "front-left": this.kart.wheels["front-left"].steerable ? steering.frontLeftAngleRad : 0,
      "front-right": this.kart.wheels["front-right"].steerable ? steering.frontRightAngleRad : 0,
      "rear-left": 0,
      "rear-right": 0,
    };

    const renderPoses = {} as Record<WheelCorner, WheelRenderPose>;
    const wheelDynamics = {} as Record<WheelCorner, WheelDynamicsSnapshot>;

    for (const corner of WHEEL_CORNERS) {
      const definition = this.kart.wheels[corner];
      const state = this.wheelStates[corner];
      const hubPositionWorldM = transformPoint(
        chassisPosition,
        chassisRotation,
        definition.hubPositionLocalM,
      );
      const renderRotation = multiplyQuaternions(
        chassisRotation,
        wheelSteeringRotation(steeringByCorner[corner]),
      );
      renderPoses[corner] = Object.freeze({
        pose: Object.freeze({
          position: freezeVec3(hubPositionWorldM),
          rotation: freezeQuaternion(renderRotation),
        }),
        spinAngleRad: state.spinAngleRad,
      });

      if (wheelData === null) {
        const initialKinematics = calculateWheelKinematics({
          chassisPositionWorldM: chassisPosition,
          chassisRotationWorld: chassisRotation,
          chassisLinearVelocityWorldMps: linearVelocity,
          chassisAngularVelocityWorldRadPerS: angularVelocity,
          hubPositionLocalM: definition.hubPositionLocalM,
          steerAngleRad: steeringByCorner[corner],
          tyreRadiusM: definition.tyre.radiusM,
          wheelAngularVelocityRadPerS: state.angularVelocityRadPerS,
        });
        wheelDynamics[corner] = Object.freeze({
          corner,
          tyreRadiusM: definition.tyre.radiusM,
          tyreWidthM: definition.tyre.widthM,
          driveTorqueNm: 0,
          inContact: false,
          normalLoadN: 0,
          angularVelocityRadPerS: state.angularVelocityRadPerS,
          steerAngleRad: steeringByCorner[corner],
          longitudinalSlipRatio: initialKinematics.longitudinalSlipRatio,
          slipAngleRad: initialKinematics.slipAngleRad,
          longitudinalForceN: 0,
          lateralForceN: 0,
          hubPositionWorldM: freezeVec3(hubPositionWorldM),
          pointVelocityWorldMps: freezeVec3(initialKinematics.pointVelocityWorldMps),
          longitudinalVelocityMps: initialKinematics.longitudinalVelocityMps,
          lateralVelocityMps: initialKinematics.lateralVelocityMps,
          contactPointWorldM: null,
          contactNormalWorld: null,
        });
      } else {
        const data = wheelData[corner];
        wheelDynamics[corner] = Object.freeze({
          corner,
          tyreRadiusM: definition.tyre.radiusM,
          tyreWidthM: definition.tyre.widthM,
          driveTorqueNm: data.driveTorqueNm,
          inContact: data.inContact,
          normalLoadN: data.normalLoadN,
          angularVelocityRadPerS: state.angularVelocityRadPerS,
          steerAngleRad: data.steerAngleRad,
          longitudinalSlipRatio: data.kinematics.longitudinalSlipRatio,
          slipAngleRad: data.kinematics.slipAngleRad,
          longitudinalForceN: data.longitudinalForceN,
          lateralForceN: data.lateralForceN,
          hubPositionWorldM: freezeVec3(data.kinematics.hubPositionWorldM),
          pointVelocityWorldMps: freezeVec3(data.kinematics.pointVelocityWorldMps),
          longitudinalVelocityMps: data.kinematics.longitudinalVelocityMps,
          lateralVelocityMps: data.kinematics.lateralVelocityMps,
          contactPointWorldM:
            data.contactPointWorldM === null ? null : freezeVec3(data.contactPointWorldM),
          contactNormalWorld:
            data.contactNormalWorld === null ? null : freezeVec3(data.contactNormalWorld),
        });
      }
    }

    return Object.freeze({
      tick: this.tick,
      simulationTimeS: this.tick * SIMULATION_FIXED_TIMESTEP_SECONDS,
      chassisPose: Object.freeze({
        position: freezeVec3(chassisPosition),
        rotation: freezeQuaternion(chassisRotation),
      }),
      linearVelocityWorldMps: freezeVec3(linearVelocity),
      angularVelocityWorldRadPerS: freezeVec3(angularVelocity),
      accelerationWorldMps2: freezeVec3(accelerationWorldMps2),
      input: this.latchedInput,
      wheels: freezeWheelSet(renderPoses),
      wheelDynamics: freezeWheelSet(wheelDynamics),
      ...(this.kart.powertrain !== undefined && this.powertrainState !== null
        ? {
            powertrain: createEngineTelemetry(
              this.kart.powertrain,
              this.powertrainState,
              this.latchedInput.throttle,
              (this.wheelStates["rear-left"].angularVelocityRadPerS +
                this.wheelStates["rear-right"].angularVelocityRadPerS) /
                2,
            ),
          }
        : {}),
    });
  }

  private publishSnapshot(snapshot: SimulationSnapshot): void {
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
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
