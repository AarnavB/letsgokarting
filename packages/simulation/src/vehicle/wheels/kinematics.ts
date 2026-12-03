import type { Quaternion, Vec3 } from "../../contracts";
import {
  crossVec3,
  dotVec3,
  normalizeVec3,
  pointVelocity,
  projectOntoPlane,
  rotateVec3ByQuaternion,
  transformPoint,
} from "../vector-math";

export interface WheelKinematicsInput {
  readonly chassisPositionWorldM: Vec3;
  readonly chassisRotationWorld: Quaternion;
  readonly chassisLinearVelocityWorldMps: Vec3;
  readonly chassisAngularVelocityWorldRadPerS: Vec3;
  readonly hubPositionLocalM: Vec3;
  readonly steerAngleRad: number;
  readonly tyreRadiusM: number;
  readonly wheelAngularVelocityRadPerS: number;
  readonly contactNormalWorld?: Vec3 | null;
  readonly lowSpeedThresholdMps?: number;
}

export interface WheelKinematics {
  readonly hubPositionWorldM: Vec3;
  readonly pointVelocityWorldMps: Vec3;
  readonly forwardWorld: Vec3;
  readonly rightWorld: Vec3;
  readonly longitudinalVelocityMps: number;
  readonly lateralVelocityMps: number;
  readonly longitudinalSlipRatio: number;
  readonly slipAngleRad: number;
}

/**
 * Chassis-local +X is right, +Y is up and -Z is forward. Wheel steering rotates around local +Y.
 * Hub point velocity is v + omega cross r; velocity is resolved in the steered wheel frame.
 */
export function calculateWheelKinematics(input: WheelKinematicsInput): WheelKinematics {
  const values = [
    input.steerAngleRad,
    input.tyreRadiusM,
    input.wheelAngularVelocityRadPerS,
    input.lowSpeedThresholdMps ?? 0.5,
  ];
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError("Wheel kinematics inputs must be finite.");
  }
  if (input.tyreRadiusM <= 0 || (input.lowSpeedThresholdMps ?? 0.5) <= 0) {
    throw new RangeError("Tyre radius and low-speed threshold must be greater than zero.");
  }

  const hubPositionWorldM = transformPoint(
    input.chassisPositionWorldM,
    input.chassisRotationWorld,
    input.hubPositionLocalM,
  );
  const hubOffsetWorldM = {
    x: hubPositionWorldM.x - input.chassisPositionWorldM.x,
    y: hubPositionWorldM.y - input.chassisPositionWorldM.y,
    z: hubPositionWorldM.z - input.chassisPositionWorldM.z,
  };
  const pointVelocityWorldMps = pointVelocity(
    input.chassisLinearVelocityWorldMps,
    input.chassisAngularVelocityWorldRadPerS,
    hubOffsetWorldM,
  );

  const localForward = {
    x: -Math.sin(input.steerAngleRad),
    y: 0,
    z: -Math.cos(input.steerAngleRad),
  };
  const localRight = {
    x: Math.cos(input.steerAngleRad),
    y: 0,
    z: -Math.sin(input.steerAngleRad),
  };
  const unprojectedForward = rotateVec3ByQuaternion(input.chassisRotationWorld, localForward);
  const unprojectedRight = rotateVec3ByQuaternion(input.chassisRotationWorld, localRight);

  let forwardWorld = normalizeVec3(unprojectedForward);
  let rightWorld = normalizeVec3(unprojectedRight);
  if (input.contactNormalWorld != null) {
    const normal = normalizeVec3(input.contactNormalWorld);
    forwardWorld = normalizeVec3(
      projectOntoPlane(unprojectedForward, normal),
      unprojectedForward,
    );
    rightWorld = normalizeVec3(crossVec3(forwardWorld, normal), unprojectedRight);
  }

  const longitudinalVelocityMps = dotVec3(pointVelocityWorldMps, forwardWorld);
  const lateralVelocityMps = dotVec3(pointVelocityWorldMps, rightWorld);
  const wheelPeripheralVelocityMps = input.wheelAngularVelocityRadPerS * input.tyreRadiusM;
  const lowSpeed = input.lowSpeedThresholdMps ?? 0.5;
  const slipDenominator = Math.max(
    Math.abs(longitudinalVelocityMps),
    Math.abs(wheelPeripheralVelocityMps),
    lowSpeed,
  );
  const longitudinalSlipRatio =
    (wheelPeripheralVelocityMps - longitudinalVelocityMps) / slipDenominator;
  const slipAngleRad = Math.atan2(
    lateralVelocityMps,
    Math.max(Math.abs(longitudinalVelocityMps), lowSpeed),
  );

  return Object.freeze({
    hubPositionWorldM: Object.freeze({ ...hubPositionWorldM }),
    pointVelocityWorldMps: Object.freeze({ ...pointVelocityWorldMps }),
    forwardWorld: Object.freeze({ ...forwardWorld }),
    rightWorld: Object.freeze({ ...rightWorld }),
    longitudinalVelocityMps,
    lateralVelocityMps,
    longitudinalSlipRatio,
    slipAngleRad,
  });
}

export function chassisDownDirectionWorld(rotation: Quaternion): Vec3 {
  return normalizeVec3(rotateVec3ByQuaternion(rotation, { x: 0, y: -1, z: 0 }));
}

export function wheelSteeringRotation(steerAngleRad: number): Quaternion {
  return {
    x: 0,
    y: Math.sin(steerAngleRad / 2),
    z: 0,
    w: Math.cos(steerAngleRad / 2),
  };
}
