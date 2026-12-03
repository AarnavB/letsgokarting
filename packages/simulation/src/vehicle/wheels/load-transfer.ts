import type { KartDefinition, WheelCorner, WheelSet } from "../../contracts";

const CORNERS: readonly WheelCorner[] = [
  "front-left",
  "front-right",
  "rear-left",
  "rear-right",
];

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export interface WheelNormalLoadInput {
  readonly kart: KartDefinition;
  readonly inContact: WheelSet<boolean>;
  /** Prior-tick acceleration in chassis forward (+) and right (+) directions. */
  readonly longitudinalAccelerationMps2: number;
  readonly lateralAccelerationMps2: number;
  /** One-tick support acceleration needed to arrest measured contact-normal approach speed. */
  readonly impactSupportAccelerationMps2?: number;
  readonly gravityMps2?: number;
}

/**
 * Allocate quasi-static normal load across the four wheel contact patches.
 * Static load follows the configured COM projection. Longitudinal transfer uses m*a*h/wheelbase.
 * Lateral transfer is split between axles and divided by each axle's track width.
 * Previous-tick horizontal acceleration avoids a same-tick load-transfer dependency. A transient
 * impact-support acceleration may be supplied from the measured wheel-point velocity along each
 * real contact normal; it arrests downward velocity over one fixed step instead of adding springs,
 * dampers or suspension travel. Airborne corners remain at zero load.
 */
export function calculateWheelNormalLoads(input: WheelNormalLoadInput): WheelSet<number> {
  const numeric = [
    input.longitudinalAccelerationMps2,
    input.lateralAccelerationMps2,
    input.impactSupportAccelerationMps2 ?? 0,
    input.gravityMps2 ?? 9.81,
  ];
  if (numeric.some((value) => !Number.isFinite(value))) {
    throw new RangeError("Load-transfer acceleration and gravity values must be finite.");
  }

  const kart = input.kart;
  const mass = kart.chassis.massKg;
  if (!Number.isFinite(mass) || mass <= 0) {
    throw new RangeError("Kart mass must be greater than zero.");
  }

  const wheels = kart.wheels;
  const frontLeft = wheels["front-left"].hubPositionLocalM;
  const frontRight = wheels["front-right"].hubPositionLocalM;
  const rearLeft = wheels["rear-left"].hubPositionLocalM;
  const rearRight = wheels["rear-right"].hubPositionLocalM;
  const frontZ = average([frontLeft.z, frontRight.z]);
  const rearZ = average([rearLeft.z, rearRight.z]);
  const wheelbase = rearZ - frontZ;
  const frontTrack = Math.abs(frontRight.x - frontLeft.x);
  const rearTrack = Math.abs(rearRight.x - rearLeft.x);
  if (
    !Number.isFinite(wheelbase) ||
    wheelbase <= 1e-5 ||
    !Number.isFinite(frontTrack) ||
    frontTrack <= 1e-5 ||
    !Number.isFinite(rearTrack) ||
    rearTrack <= 1e-5
  ) {
    throw new RangeError(
      "Wheel hub positions must define positive wheelbase and axle track widths.",
    );
  }

  const com = kart.chassis.centerOfMassLocalM;
  const frontFraction = clamp((rearZ - com.z) / wheelbase, 0, 1);
  const rearFraction = 1 - frontFraction;
  const leftX = average([frontLeft.x, rearLeft.x]);
  const rightX = average([frontRight.x, rearRight.x]);
  const totalTrack = rightX - leftX;
  if (totalTrack <= 1e-5) {
    throw new RangeError("Left and right wheel hub positions must be distinct.");
  }
  const leftFraction = clamp((rightX - com.x) / totalTrack, 0, 1);
  const rightFraction = 1 - leftFraction;

  const contactPlaneLocalY = average([
    frontLeft.y - wheels["front-left"].tyre.radiusM,
    frontRight.y - wheels["front-right"].tyre.radiusM,
    rearLeft.y - wheels["rear-left"].tyre.radiusM,
    rearRight.y - wheels["rear-right"].tyre.radiusM,
  ]);
  const cgHeightM = Math.max(0.05, com.y - contactPlaneLocalY);
  const impactSupportAcceleration = Math.max(0, input.impactSupportAccelerationMps2 ?? 0);
  const supportTotalN = mass * ((input.gravityMps2 ?? 9.81) + impactSupportAcceleration);
  const longitudinalTransferN =
    (-mass * input.longitudinalAccelerationMps2 * cgHeightM) / wheelbase;
  const frontLongitudinalPerWheelN = longitudinalTransferN / 2;
  const rearLongitudinalPerWheelN = -longitudinalTransferN / 2;
  const frontLateralPerWheelN =
    (mass * input.lateralAccelerationMps2 * cgHeightM) / (4 * frontTrack);
  const rearLateralPerWheelN =
    (mass * input.lateralAccelerationMps2 * cgHeightM) / (4 * rearTrack);

  const raw: Record<WheelCorner, number> = {
    "front-left":
      supportTotalN * frontFraction * leftFraction +
      frontLongitudinalPerWheelN +
      frontLateralPerWheelN,
    "front-right":
      supportTotalN * frontFraction * rightFraction +
      frontLongitudinalPerWheelN -
      frontLateralPerWheelN,
    "rear-left":
      supportTotalN * rearFraction * leftFraction +
      rearLongitudinalPerWheelN +
      rearLateralPerWheelN,
    "rear-right":
      supportTotalN * rearFraction * rightFraction +
      rearLongitudinalPerWheelN -
      rearLateralPerWheelN,
  };

  const activeCorners = CORNERS.filter((corner) => input.inContact[corner]);
  const result: Record<WheelCorner, number> = {
    "front-left": 0,
    "front-right": 0,
    "rear-left": 0,
    "rear-right": 0,
  };
  if (activeCorners.length === 0) return Object.freeze(result);

  let positiveDemandTotal = activeCorners.reduce(
    (sum, corner) => sum + Math.max(0, raw[corner]),
    0,
  );
  if (positiveDemandTotal <= 1e-9) {
    positiveDemandTotal = activeCorners.length;
    for (const corner of activeCorners) result[corner] = supportTotalN / positiveDemandTotal;
  } else {
    for (const corner of activeCorners) {
      result[corner] = (Math.max(0, raw[corner]) / positiveDemandTotal) * supportTotalN;
    }
  }
  return Object.freeze(result);
}
