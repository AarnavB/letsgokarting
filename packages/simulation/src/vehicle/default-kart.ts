import type { KartDefinition, TyreDefinition, WheelDefinition, WheelSet } from "../contracts";

const BASELINE_TYRE: TyreDefinition = Object.freeze({
  model: "fiala-brush",
  radiusM: 0.14,
  widthM: 0.13,
  massKg: 3.2,
  rotationalInertiaKgM2: 0.032,
  peakFrictionCoefficient: 1.3,
  longitudinalStiffnessN: 24000,
  corneringStiffnessNPerRad: 6500,
  rollingResistanceCoefficient: 0.015,
  referenceLoadN: (145 * 9.81) / 4,
  optimalTemperatureC: 65,
  minimumOperatingTemperatureC: 20,
  maximumOperatingTemperatureC: 100,
  thermalCapacityJPerC: 12000,
  coolingCoefficientWPerC: 18,
});

function wheel(
  corner: WheelDefinition["corner"],
  x: number,
  y: number,
  z: number,
  steerable: boolean,
  driven: boolean,
): WheelDefinition {
  return Object.freeze({
    corner,
    hubPositionLocalM: Object.freeze({ x, y, z }),
    steerable,
    driven,
    tyre: Object.freeze({ ...BASELINE_TYRE }),
  });
}

const wheels: WheelSet<WheelDefinition> = Object.freeze({
  "front-left": wheel("front-left", -0.46, -0.11, -0.56, true, false),
  "front-right": wheel("front-right", 0.46, -0.11, -0.56, true, false),
  "rear-left": wheel("rear-left", -0.46, -0.11, 0.56, false, true),
  "rear-right": wheel("rear-right", 0.46, -0.11, 0.56, false, true),
});

/**
 * Baseline assumptions for flat-ground dynamics tests. These values are not a calibrated kart setup.
 */
export const DEFAULT_KART_DEFINITION: KartDefinition = Object.freeze({
  id: "baseline-kart",
  version: 1,
  displayName: "Baseline kart",
  chassis: Object.freeze({
    massKg: 145,
    dimensions: Object.freeze({ lengthM: 1.55, widthM: 1.12, heightM: 0.36 }),
    centerOfMassLocalM: Object.freeze({ x: 0, y: 0.12, z: 0.01 }),
    yawInertiaKgM2: 31,
  }),
  steering: Object.freeze({
    wheelbaseM: 1.12,
    frontTrackM: 0.92,
    maxRoadWheelAngleRad: 0.45,
    ackermannFactor: 0.9,
  }),
  wheels,
  brakes: Object.freeze({ maximumWheelTorqueNm: 72 }),
});
