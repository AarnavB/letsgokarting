import { describe, expect, it } from "vitest";
import {
  KART_CONFIGURATIONS,
  calculateEngineTorque,
  calculateOverallGearRatio,
  createPowertrainState,
  createEngineTelemetry,
  distributeLockedAxleTorque,
  integrateLockedRearAxle,
  interpolateTorqueCurve,
  stepPowertrain,
} from "../../src/vehicle";
import type { InputCommand, PowertrainDefinition } from "../../src/contracts";

const rental = KART_CONFIGURATIONS.rentalFourStroke.powertrain!;
const shifter = KART_CONFIGURATIONS.shifter125.powertrain!;

function neutralInput(overrides: Partial<InputCommand> = {}): InputCommand {
  return { steering: 0, throttle: 0, brake: 0, ...overrides };
}

describe("engine torque and rotational state", () => {
  it("interpolates torque curve segments and clamps at the curve endpoints", () => {
    const curve = rental.engine.torqueCurve;
    expect(interpolateTorqueCurve(curve, 1500)).toBeCloseTo(5.5, 10);
    expect(interpolateTorqueCurve(curve, 2600)).toBeCloseTo(11.75, 10);
    expect(interpolateTorqueCurve(curve, 6500)).toBeCloseTo(7, 10);
  });

  it("raises crankshaft RPM under throttle according to torque and inertia", () => {
    let state = createPowertrainState(rental);
    const initialRpm = state.engineAngularVelocityRadPerS * (60 / (2 * Math.PI));
    for (let tick = 0; tick < 120; tick += 1) {
      state = stepPowertrain(
        rental,
        state,
        neutralInput({ throttle: 1 }),
        0,
        0.064,
        0,
        1 / 120,
      ).state;
    }
    const finalRpm = state.engineAngularVelocityRadPerS * (60 / (2 * Math.PI));
    expect(finalRpm).toBeGreaterThan(initialRpm + 100);
  });

  it("adds idle control below idle and activates/releases the rev limiter with hysteresis", () => {
    const belowIdle = calculateEngineTorque(
      rental.engine,
      (rental.engine.idleRpm - 300) * ((2 * Math.PI) / 60),
      0,
    );
    expect(belowIdle.idleControlTorqueNm).toBeGreaterThan(0);

    const atLimit = calculateEngineTorque(
      rental.engine,
      rental.engine.maximumRpm * ((2 * Math.PI) / 60),
      1,
    );
    expect(atLimit.revLimiterActive).toBe(true);
    expect(atLimit.combustionTorqueNm).toBe(0);

    const stillLimited = calculateEngineTorque(
      rental.engine,
      (rental.engine.maximumRpm - 100) * ((2 * Math.PI) / 60),
      1,
      true,
    );
    expect(stillLimited.revLimiterActive).toBe(true);

    const released = calculateEngineTorque(
      rental.engine,
      (rental.engine.maximumRpm - 300) * ((2 * Math.PI) / 60),
      1,
      true,
    );
    expect(released.revLimiterActive).toBe(false);
    expect(released.combustionTorqueNm).toBeGreaterThan(0);
  });

  it("produces negative crankshaft torque from engine braking and drag at closed throttle", () => {
    const rpm = 4200;
    const closedThrottle = calculateEngineTorque(rental.engine, rpm * ((2 * Math.PI) / 60), 0);
    const openThrottle = calculateEngineTorque(rental.engine, rpm * ((2 * Math.PI) / 60), 1);
    expect(closedThrottle.netTorqueNm).toBeLessThan(0);
    expect(closedThrottle.netTorqueNm).toBeLessThan(openThrottle.netTorqueNm);
  });

  it("publishes truthful engine and gearbox telemetry for each preset", () => {
    const rentalState = createPowertrainState(rental);
    const rentalTelemetry = createEngineTelemetry(rental, rentalState, 0);
    expect(rentalTelemetry.rpm).toBeCloseTo(rental.engine.idleRpm, 8);
    expect(rentalTelemetry.gear).toBe(1);
    expect(rentalTelemetry.gearCount).toBe(1);
    expect(rentalTelemetry.transmissionType).toBe("single-speed");
    expect(rentalTelemetry.gearIndicatorVisible).toBe(false);

    const shifterState = createPowertrainState(shifter);
    const shifterTelemetry = createEngineTelemetry(shifter, shifterState, 0);
    expect(shifterTelemetry.gear).toBe(0);
    expect(shifterTelemetry.gearCount).toBe(6);
    expect(shifterTelemetry.transmissionType).toBe("sequential");
    expect(shifterTelemetry.gearIndicatorVisible).toBe(true);

    expect(KART_CONFIGURATIONS.sprintTwoStroke.powertrain?.engine.torqueCurve).not.toEqual(
      rental.engine.torqueCurve,
    );
    expect(KART_CONFIGURATIONS.sprintTwoStroke.powertrain?.transmission.gearRatios).toHaveLength(1);
  });

  it("transmits closed-throttle engine braking through an engaged clutch and gear", () => {
    const state = {
      ...createPowertrainState(rental),
      engineAngularVelocityRadPerS: 3800 * ((2 * Math.PI) / 60),
      currentGear: 1,
    };
    const overallRatio = calculateOverallGearRatio(rental.transmission, 1);
    const matchedAxleSpeed = state.engineAngularVelocityRadPerS / overallRatio;
    const step = stepPowertrain(
      rental,
      state,
      neutralInput({ throttle: 0 }),
      matchedAxleSpeed,
      0.064,
      0,
      1 / 120,
    );

    expect(step.state.engineTorqueNm).toBeLessThan(0);
    expect(step.state.clutchTorqueNm).toBeLessThan(0);
    expect(step.axleDriveTorqueNm).toBeLessThan(0);
  });

  it("keeps torque curves and rotational inertia validation explicit", () => {
    expect(() =>
      interpolateTorqueCurve(
        [
          { rpm: 2000, torqueNm: 4 },
          { rpm: 2000, torqueNm: 5 },
        ],
        2000,
      ),
    ).toThrow(RangeError);
    const invalid = {
      ...rental,
      engine: { ...rental.engine, rotationalInertiaKgM2: 0 },
    } as PowertrainDefinition;
    expect(() => createPowertrainState(invalid)).toThrow(RangeError);
  });
});

describe("clutch and transmission behaviour", () => {
  it("cuts positive engine torque at the actual maximum RPM without free-rev overshoot", () => {
    const state = {
      ...createPowertrainState(rental),
      engineAngularVelocityRadPerS: (rental.engine.maximumRpm - 5) * ((2 * Math.PI) / 60),
    };
    const matchedAxleSpeed =
      state.engineAngularVelocityRadPerS / calculateOverallGearRatio(rental.transmission, 1);
    const step = stepPowertrain(
      rental,
      state,
      neutralInput({ throttle: 1 }),
      matchedAxleSpeed,
      0.064,
      0,
      1 / 120,
    );
    const resultingRpm = step.state.engineAngularVelocityRadPerS * (60 / (2 * Math.PI));
    expect(resultingRpm).toBeLessThanOrEqual(rental.engine.maximumRpm + 1e-8);
    expect(step.state.revLimiterActive).toBe(true);
  });

  it("engages a centrifugal clutch progressively with engine RPM", () => {
    const idleState = createPowertrainState(rental);
    const idleStep = stepPowertrain(
      rental,
      idleState,
      neutralInput({ throttle: 0.5 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(idleStep.state.clutchEngagement).toBe(0);
    expect(idleStep.axleDriveTorqueNm).toBe(0);

    const highState = {
      ...idleState,
      engineAngularVelocityRadPerS: 3300 * ((2 * Math.PI) / 60),
    };
    const highStep = stepPowertrain(
      rental,
      highState,
      neutralInput({ throttle: 0.5 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(highStep.state.clutchEngagement).toBeGreaterThan(0);
    expect(highStep.axleDriveTorqueNm).toBeGreaterThan(0);
  });

  it("disengages a manual clutch fully and transmits torque as it is released", () => {
    const state = {
      ...createPowertrainState(shifter),
      currentGear: 1,
      engineAngularVelocityRadPerS: 7000 * ((2 * Math.PI) / 60),
    };
    const disengaged = stepPowertrain(
      shifter,
      state,
      neutralInput({ throttle: 0.8, clutch: 1 }),
      30,
      0.064,
      0,
      1 / 120,
    );
    expect(disengaged.state.clutchTorqueNm).toBe(0);
    expect(disengaged.axleDriveTorqueNm).toBe(0);

    const engaged = stepPowertrain(
      shifter,
      state,
      neutralInput({ throttle: 0.8, clutch: 0 }),
      30,
      0.064,
      0,
      1 / 120,
    );
    expect(engaged.state.clutchTorqueNm).toBeGreaterThan(0);
    expect(engaged.axleDriveTorqueNm).toBeGreaterThan(0);
  });

  it("calculates overall forward and neutral ratios from gearbox and final drive", () => {
    expect(calculateOverallGearRatio(shifter.transmission, 1)).toBeCloseTo(2.75 * 2.8, 12);
    expect(calculateOverallGearRatio(shifter.transmission, 6)).toBeCloseTo(1.08 * 2.8, 12);
    expect(calculateOverallGearRatio(shifter.transmission, 0)).toBe(0);
    expect(() => calculateOverallGearRatio(shifter.transmission, 7)).toThrow(RangeError);
  });

  it("shifts sequentially with a clutch interlock, edge detection and neutral limits", () => {
    let state = createPowertrainState(shifter);
    expect(state.currentGear).toBe(0);

    const first = stepPowertrain(
      shifter,
      state,
      neutralInput({ shiftUp: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    state = first.state;
    expect(state.currentGear).toBe(1);

    const held = stepPowertrain(
      shifter,
      state,
      neutralInput({ shiftUp: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(held.state.currentGear).toBe(1);

    const release = stepPowertrain(
      shifter,
      held.state,
      neutralInput({ shiftUp: false, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    const second = stepPowertrain(
      shifter,
      release.state,
      neutralInput({ shiftUp: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(second.state.currentGear).toBe(2);

    const down = stepPowertrain(
      shifter,
      second.state,
      neutralInput({ shiftUp: false, shiftDown: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(down.state.currentGear).toBe(1);

    const neutral = stepPowertrain(
      shifter,
      down.state,
      neutralInput({ shiftDown: false, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    const downAgain = stepPowertrain(
      shifter,
      neutral.state,
      neutralInput({ shiftDown: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(downAgain.state.currentGear).toBe(0);

    const stillNeutral = stepPowertrain(
      shifter,
      downAgain.state,
      neutralInput({ shiftDown: false, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    const extraDown = stepPowertrain(
      shifter,
      stillNeutral.state,
      neutralInput({ shiftDown: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(extraDown.state.currentGear).toBe(0);
  });

  it("does not select a gear above the highest ratio or below neutral", () => {
    const maximumGearState = {
      ...createPowertrainState(shifter),
      currentGear: shifter.transmission.gearRatios.length,
    };
    const overShift = stepPowertrain(
      shifter,
      maximumGearState,
      neutralInput({ shiftUp: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(overShift.state.currentGear).toBe(shifter.transmission.gearRatios.length);

    const neutralState = { ...createPowertrainState(shifter), shiftDownHeld: false };
    const underShift = stepPowertrain(
      shifter,
      neutralState,
      neutralInput({ shiftDown: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(underShift.state.currentGear).toBe(0);
  });

  it("keeps a single-speed kart fixed in its only gear with no gear indicator", () => {
    const state = createPowertrainState(rental);
    const stepped = stepPowertrain(
      rental,
      state,
      neutralInput({ shiftUp: true, shiftDown: true, clutch: 1 }),
      0,
      0.064,
      0,
      1 / 120,
    );
    expect(stepped.state.currentGear).toBe(1);
    expect(stepped.transmissionType).toBe("single-speed");
    expect(stepped.transmissionType === "single-speed").toBe(true);
  });
});

describe("locked live rear axle", () => {
  it("splits total drivetrain torque equally between the two rear wheels", () => {
    expect(distributeLockedAxleTorque(120)).toEqual({
      leftTorqueNm: 60,
      rightTorqueNm: 60,
    });
  });

  it("integrates both rear wheels as one axle despite different tyre reaction torques", () => {
    const result = integrateLockedRearAxle({
      angularVelocityRadPerS: 20,
      driveTorqueNm: 80,
      leftTyreReactionTorqueNm: -18,
      rightTyreReactionTorqueNm: -10,
      serviceBrakeTorqueNm: 0,
      rotationalInertiaKgM2: 0.064,
      timestepSeconds: 1 / 120,
    });
    expect(result.angularVelocityRadPerS).toBeGreaterThan(20);
    expect(result.leftDriveTorqueNm).toBe(40);
    expect(result.rightDriveTorqueNm).toBe(40);
    expect(result.angularAccelerationRadPerS2).toBeCloseTo((80 - 18 - 10) / 0.064, 10);
  });

  it("brakes the shared axle without allowing service braking to reverse it", () => {
    const result = integrateLockedRearAxle({
      angularVelocityRadPerS: 1,
      driveTorqueNm: 0,
      leftTyreReactionTorqueNm: 0,
      rightTyreReactionTorqueNm: 0,
      serviceBrakeTorqueNm: 120,
      rotationalInertiaKgM2: 0.064,
      timestepSeconds: 1 / 120,
    });
    expect(result.angularVelocityRadPerS).toBe(0);
    expect(result.leftBrakeTorqueNm).toBe(60);
    expect(result.rightBrakeTorqueNm).toBe(60);
  });
});
