import type { KartDefinition, PowertrainDefinition } from "../contracts";
import { DEFAULT_KART_DEFINITION } from "./default-kart";

const rentalPowertrain: PowertrainDefinition = Object.freeze({
  engine: Object.freeze({
    idleRpm: 1700,
    maximumRpm: 6000,
    rotationalInertiaKgM2: 0.045,
    engineBrakingTorqueNm: 2.6,
    dragTorqueNm: 0.55,
    dragCoefficientNmPerRadPerS: 0.0018,
    idleControlTorqueNm: 2.8,
    revLimiterHysteresisRpm: 220,
    torqueCurve: Object.freeze([
      Object.freeze({ rpm: 1500, torqueNm: 5.5 }),
      Object.freeze({ rpm: 2200, torqueNm: 10.5 }),
      Object.freeze({ rpm: 3000, torqueNm: 13.0 }),
      Object.freeze({ rpm: 3800, torqueNm: 14.0 }),
      Object.freeze({ rpm: 4600, torqueNm: 13.2 }),
      Object.freeze({ rpm: 5400, torqueNm: 10.0 }),
      Object.freeze({ rpm: 6000, torqueNm: 7.0 }),
    ]),
  }),
  transmission: Object.freeze({
    gearboxType: "single-speed",
    clutchType: "centrifugal",
    gearRatios: Object.freeze([1.0]),
    finalDriveRatio: 4.8,
    drivenAxle: "rear",
    rearAxle: "locked-live-axle",
    clutchEngagementRpm: 2200,
    clutchFullEngagementRpm: 3600,
    clutchMaximumTorqueNm: 38,
    drivelineEfficiency: 0.91,
  }),
});

const sprintPowertrain: PowertrainDefinition = Object.freeze({
  engine: Object.freeze({
    idleRpm: 3500,
    maximumRpm: 14500,
    rotationalInertiaKgM2: 0.018,
    engineBrakingTorqueNm: 1.3,
    dragTorqueNm: 0.35,
    dragCoefficientNmPerRadPerS: 0.00045,
    idleControlTorqueNm: 1.6,
    revLimiterHysteresisRpm: 320,
    torqueCurve: Object.freeze([
      Object.freeze({ rpm: 3000, torqueNm: 5.0 }),
      Object.freeze({ rpm: 5000, torqueNm: 11.5 }),
      Object.freeze({ rpm: 7000, torqueNm: 17.0 }),
      Object.freeze({ rpm: 9000, torqueNm: 20.0 }),
      Object.freeze({ rpm: 11000, torqueNm: 21.0 }),
      Object.freeze({ rpm: 12500, torqueNm: 19.0 }),
      Object.freeze({ rpm: 14000, torqueNm: 14.0 }),
      Object.freeze({ rpm: 14500, torqueNm: 11.0 }),
    ]),
  }),
  transmission: Object.freeze({
    gearboxType: "single-speed",
    clutchType: "centrifugal",
    gearRatios: Object.freeze([1.0]),
    finalDriveRatio: 4.4,
    drivenAxle: "rear",
    rearAxle: "locked-live-axle",
    clutchEngagementRpm: 6200,
    clutchFullEngagementRpm: 8500,
    clutchMaximumTorqueNm: 46,
    drivelineEfficiency: 0.93,
  }),
});

const shifterPowertrain: PowertrainDefinition = Object.freeze({
  engine: Object.freeze({
    idleRpm: 3000,
    maximumRpm: 15000,
    rotationalInertiaKgM2: 0.014,
    engineBrakingTorqueNm: 2.0,
    dragTorqueNm: 0.42,
    dragCoefficientNmPerRadPerS: 0.0005,
    idleControlTorqueNm: 1.8,
    revLimiterHysteresisRpm: 300,
    torqueCurve: Object.freeze([
      Object.freeze({ rpm: 3000, torqueNm: 5.0 }),
      Object.freeze({ rpm: 5500, torqueNm: 10.0 }),
      Object.freeze({ rpm: 8000, torqueNm: 15.5 }),
      Object.freeze({ rpm: 10000, torqueNm: 19.5 }),
      Object.freeze({ rpm: 11500, torqueNm: 22.0 }),
      Object.freeze({ rpm: 13000, torqueNm: 21.0 }),
      Object.freeze({ rpm: 14200, torqueNm: 17.0 }),
      Object.freeze({ rpm: 15000, torqueNm: 12.0 }),
    ]),
  }),
  transmission: Object.freeze({
    gearboxType: "sequential",
    clutchType: "manual",
    gearRatios: Object.freeze([2.75, 2.05, 1.65, 1.4, 1.22, 1.08]),
    finalDriveRatio: 2.8,
    drivenAxle: "rear",
    rearAxle: "locked-live-axle",
    clutchEngagementRpm: 3000,
    clutchMaximumTorqueNm: 55,
    drivelineEfficiency: 0.94,
  }),
});

/**
 * These three public presets are example simulation assumptions, not manufacturer specifications
 * or measured kart calibrations. Replace their engine curves and ratios with measured data when it
 * becomes available.
 */
export const KART_CONFIGURATIONS = Object.freeze({
  rentalFourStroke: Object.freeze({
    ...DEFAULT_KART_DEFINITION,
    id: "rental-4-stroke",
    version: 1,
    displayName: "Rental 4-stroke",
    powertrain: rentalPowertrain,
  }) satisfies KartDefinition,
  sprintTwoStroke: Object.freeze({
    ...DEFAULT_KART_DEFINITION,
    id: "sprint-2-stroke",
    version: 1,
    displayName: "2-stroke sprint kart",
    powertrain: sprintPowertrain,
  }) satisfies KartDefinition,
  shifter125: Object.freeze({
    ...DEFAULT_KART_DEFINITION,
    id: "shifter-125",
    version: 1,
    displayName: "125cc shifter kart",
    powertrain: shifterPowertrain,
  }) satisfies KartDefinition,
});

export type KartConfigurationId = keyof typeof KART_CONFIGURATIONS;
