export interface LockedRearAxleInput {
  readonly angularVelocityRadPerS: number;
  readonly driveTorqueNm: number;
  readonly leftTyreReactionTorqueNm: number;
  readonly rightTyreReactionTorqueNm: number;
  /** Sum of the two rear service-brake torque capacities, always non-negative. */
  readonly serviceBrakeTorqueNm: number;
  /** Sum of the two rear wheel rotational inertias, in kg·m². */
  readonly rotationalInertiaKgM2: number;
  readonly timestepSeconds: number;
}

export interface LockedRearAxleResult {
  readonly angularVelocityRadPerS: number;
  readonly angularAccelerationRadPerS2: number;
  readonly netTorqueNm: number;
  readonly leftDriveTorqueNm: number;
  readonly rightDriveTorqueNm: number;
  readonly leftBrakeTorqueNm: number;
  readonly rightBrakeTorqueNm: number;
}

/** Equal torque split for a solid axle; left and right wheels always share one angular speed. */
export function distributeLockedAxleTorque(totalTorqueNm: number): {
  readonly leftTorqueNm: number;
  readonly rightTorqueNm: number;
} {
  if (!Number.isFinite(totalTorqueNm)) {
    throw new RangeError("Locked axle torque must be finite.");
  }
  const half = totalTorqueNm / 2;
  return Object.freeze({ leftTorqueNm: half, rightTorqueNm: half });
}

/**
 * Integrate a solid live rear axle as one rotational degree of freedom.
 * Independent tyre forces contribute separate reaction torques, but neither side can choose a
 * different axle speed. Service brakes oppose the common axle direction and cannot reverse it.
 */
export function integrateLockedRearAxle(input: LockedRearAxleInput): LockedRearAxleResult {
  const values = [
    input.angularVelocityRadPerS,
    input.driveTorqueNm,
    input.leftTyreReactionTorqueNm,
    input.rightTyreReactionTorqueNm,
    input.serviceBrakeTorqueNm,
    input.rotationalInertiaKgM2,
    input.timestepSeconds,
  ];
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError("Locked axle inputs must be finite.");
  }
  if (
    input.serviceBrakeTorqueNm < 0 ||
    input.rotationalInertiaKgM2 <= 0 ||
    input.timestepSeconds <= 0
  ) {
    throw new RangeError(
      "Locked axle inertia and timestep must be positive; brake torque non-negative.",
    );
  }

  const unbrakedTorque =
    input.driveTorqueNm + input.leftTyreReactionTorqueNm + input.rightTyreReactionTorqueNm;
  const rotationDirection =
    Math.abs(input.angularVelocityRadPerS) > 1e-6
      ? Math.sign(input.angularVelocityRadPerS)
      : Math.sign(unbrakedTorque);
  const appliedBrakeTorqueNm = input.serviceBrakeTorqueNm * rotationDirection;
  const requestedNetTorqueNm = unbrakedTorque - appliedBrakeTorqueNm;
  let nextAngularVelocity =
    input.angularVelocityRadPerS +
    (requestedNetTorqueNm / input.rotationalInertiaKgM2) * input.timestepSeconds;

  if (
    input.serviceBrakeTorqueNm > 0 &&
    rotationDirection !== 0 &&
    nextAngularVelocity * rotationDirection < 0
  ) {
    nextAngularVelocity = 0;
  }

  const angularAccelerationRadPerS2 =
    (nextAngularVelocity - input.angularVelocityRadPerS) / input.timestepSeconds;
  const netTorqueNm = angularAccelerationRadPerS2 * input.rotationalInertiaKgM2;
  const driveSplit = distributeLockedAxleTorque(input.driveTorqueNm);
  const brakeHalf = appliedBrakeTorqueNm / 2;

  return Object.freeze({
    angularVelocityRadPerS: nextAngularVelocity,
    angularAccelerationRadPerS2,
    netTorqueNm,
    leftDriveTorqueNm: driveSplit.leftTorqueNm,
    rightDriveTorqueNm: driveSplit.rightTorqueNm,
    leftBrakeTorqueNm: brakeHalf,
    rightBrakeTorqueNm: brakeHalf,
  });
}
