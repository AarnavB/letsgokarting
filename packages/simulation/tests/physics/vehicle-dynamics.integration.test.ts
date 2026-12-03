import { afterEach, describe, expect, it } from "vitest";
import {
  createDeterministicSimulation,
  SIMULATION_FIXED_TIMESTEP_SECONDS,
  type DeterministicSimulation,
} from "../../src/physics";
import { DEFAULT_KART_DEFINITION, KART_CONFIGURATIONS } from "../../src/vehicle";

const activeSimulations: DeterministicSimulation[] = [];

async function createSimulation(
  options: Parameters<typeof createDeterministicSimulation>[0] = {},
): Promise<DeterministicSimulation> {
  const simulation = await createDeterministicSimulation(options);
  activeSimulations.push(simulation);
  return simulation;
}

function advanceTicks(simulation: DeterministicSimulation, ticks: number): void {
  for (let tick = 0; tick < ticks; tick += 1) {
    simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
  }
}

afterEach(() => {
  for (const simulation of activeSimulations.splice(0)) simulation.dispose();
});

describe("four-wheel Rapier integration", () => {
  it("allocates support load through real wheel contact forces on first touchdown", async () => {
    const simulation = await createSimulation();
    let touchdown: ReturnType<DeterministicSimulation["getLatestSnapshot"]> = null;

    for (let tick = 0; tick < 90; tick += 1) {
      advanceTicks(simulation, 1);
      const snapshot = simulation.getLatestSnapshot();
      const contacting = Object.values(snapshot?.wheelDynamics ?? {}).filter(
        (wheel) => wheel.inContact,
      ).length;
      if (contacting === 4) {
        touchdown = snapshot;
        break;
      }
    }

    expect(touchdown).not.toBeNull();
    const wheels = Object.values(touchdown?.wheelDynamics ?? {});
    expect(wheels.every((wheel) => wheel.normalLoadN > 0)).toBe(true);
    expect(wheels.reduce((sum, wheel) => sum + wheel.normalLoadN, 0)).toBeGreaterThan(
      DEFAULT_KART_DEFINITION.chassis.massKg * 9.81,
    );
    expect(Math.abs(touchdown?.accelerationWorldMps2.y ?? 0)).toBeLessThan(2);
  });

  it("detects all four real contacts and supports the chassis without suspension", async () => {
    const simulation = await createSimulation();
    const initial = simulation.getLatestSnapshot();
    advanceTicks(simulation, 1);
    const afterOneTick = simulation.getLatestSnapshot();
    advanceTicks(simulation, 1);
    const touchdown = simulation.getLatestSnapshot();
    const allContacting = Object.values(touchdown?.wheelDynamics ?? {}).every(
      (wheel) => wheel.inContact,
    );
    if (!allContacting) {
      throw new Error(
        `Wheel contact state: ${JSON.stringify({
          initial: {
            position: initial?.chassisPose.position,
            linearVelocity: initial?.linearVelocityWorldMps,
            wheels: initial?.wheelDynamics,
          },
          afterOneTick: {
            position: afterOneTick?.chassisPose.position,
            linearVelocity: afterOneTick?.linearVelocityWorldMps,
            acceleration: afterOneTick?.accelerationWorldMps2,
            wheels: afterOneTick?.wheelDynamics,
          },
          afterTwoTicks: {
            position: touchdown?.chassisPose.position,
            linearVelocity: touchdown?.linearVelocityWorldMps,
            acceleration: touchdown?.accelerationWorldMps2,
            wheels: touchdown?.wheelDynamics,
          },
        })}`,
      );
    }

    const samples = [];
    for (let tick = 3; tick <= 90; tick += 1) {
      advanceTicks(simulation, 1);
      const sample = simulation.getLatestSnapshot();
      if ([3, 5, 10, 20, 40, 60, 90].includes(tick)) {
        samples.push({
          tick,
          chassisPosition: sample?.chassisPose.position,
          linearVelocity: sample?.linearVelocityWorldMps,
          angularVelocity: sample?.angularVelocityWorldRadPerS,
          acceleration: sample?.accelerationWorldMps2,
          wheels: sample?.wheelDynamics,
        });
      }
    }
    const settled = simulation.getLatestSnapshot();
    const finalContacts = Object.values(settled?.wheelDynamics ?? {}).every(
      (wheel) => wheel.inContact,
    );
    if (!finalContacts) {
      throw new Error(`Wheel dynamics progression: ${JSON.stringify(samples)}`);
    }
    expect(
      Object.values(settled?.wheelDynamics ?? {}).every((wheel) => wheel.normalLoadN > 0),
    ).toBe(true);
    expect(settled?.wheels?.["front-left"].pose.position.y).toBeCloseTo(
      DEFAULT_KART_DEFINITION.wheels["front-left"].tyre.radiusM,
      2,
    );
  });

  it("excludes the chassis collider from the ground ray result", async () => {
    const simulation = await createSimulation();
    advanceTicks(simulation, 90);
    const wheels = simulation.getLatestSnapshot()?.wheelDynamics;
    expect(wheels).toBeDefined();
    for (const wheel of Object.values(wheels ?? {})) {
      expect(wheel.inContact).toBe(true);
      expect(wheel.contactPointWorldM?.y).toBeCloseTo(0, 5);
      expect(wheel.contactNormalWorld?.y).toBeCloseTo(1, 5);
    }
  });

  it("leaves an airborne wheel unloaded instead of inventing contact", async () => {
    const customKart = {
      ...DEFAULT_KART_DEFINITION,
      wheels: {
        ...DEFAULT_KART_DEFINITION.wheels,
        "front-left": {
          ...DEFAULT_KART_DEFINITION.wheels["front-left"],
          hubPositionLocalM: {
            ...DEFAULT_KART_DEFINITION.wheels["front-left"].hubPositionLocalM,
            y: 0.6,
          },
        },
      },
    };
    const simulation = await createSimulation({ kartDefinition: customKart });
    advanceTicks(simulation, 1);
    const wheels = simulation.getLatestSnapshot()?.wheelDynamics;
    expect(wheels?.["front-left"].inContact).toBe(false);
    expect(wheels?.["front-left"].normalLoadN).toBe(0);
    expect(wheels?.["front-left"].contactPointWorldM).toBeNull();
    expect(wheels?.["front-left"].contactNormalWorld).toBeNull();
    expect(wheels?.["front-right"].inContact).toBe(true);
    expect(wheels?.["rear-left"].inContact).toBe(true);
    expect(wheels?.["rear-right"].inContact).toBe(true);
  });

  it("responds to left steering with lateral force and positive yaw rate", async () => {
    const simulation = await createSimulation({
      initialLinearVelocityWorldMps: { x: 0, y: 0, z: -6 },
    });
    advanceTicks(simulation, 70);
    simulation.setInput({ steering: 0.65, throttle: 0, brake: 0 });
    let maximumYawRateRadPerS = 0;
    let peakFrontLateralForceN = 0;
    let finalSnapshot = simulation.getLatestSnapshot();
    for (let tick = 0; tick < 90; tick += 1) {
      advanceTicks(simulation, 1);
      finalSnapshot = simulation.getLatestSnapshot();
      maximumYawRateRadPerS = Math.max(
        maximumYawRateRadPerS,
        finalSnapshot?.angularVelocityWorldRadPerS.y ?? 0,
      );
      const frontLateralForceN =
        Math.abs(finalSnapshot?.wheelDynamics?.["front-left"].lateralForceN ?? 0) +
        Math.abs(finalSnapshot?.wheelDynamics?.["front-right"].lateralForceN ?? 0);
      peakFrontLateralForceN = Math.max(peakFrontLateralForceN, frontLateralForceN);
    }
    expect(maximumYawRateRadPerS).toBeGreaterThan(0.02);
    expect(finalSnapshot?.wheelDynamics?.["front-left"].steerAngleRad).toBeGreaterThan(
      finalSnapshot?.wheelDynamics?.["front-right"].steerAngleRad ?? 0,
    );
    expect(peakFrontLateralForceN).toBeGreaterThan(1);
  });

  it("reduces forward speed under service braking without a powertrain", async () => {
    const simulation = await createSimulation({
      initialLinearVelocityWorldMps: { x: 0, y: 0, z: -7 },
    });
    advanceTicks(simulation, 70);
    const before = simulation.getLatestSnapshot();
    simulation.setInput({ steering: 0, throttle: 0, brake: 1 });
    advanceTicks(simulation, 60);
    const after = simulation.getLatestSnapshot();
    const beforeSpeed = Math.hypot(
      before?.linearVelocityWorldMps.x ?? 0,
      before?.linearVelocityWorldMps.z ?? 0,
    );
    const afterSpeed = Math.hypot(
      after?.linearVelocityWorldMps.x ?? 0,
      after?.linearVelocityWorldMps.z ?? 0,
    );
    expect(afterSpeed).toBeLessThan(beforeSpeed);
  });

  it("produces deterministic, deeply immutable wheel snapshots", async () => {
    const first = await createSimulation();
    const second = await createSimulation();
    for (let tick = 0; tick < 90; tick += 1) {
      const steering = tick < 45 ? 0.2 : -0.2;
      first.setInput({ steering, throttle: 0, brake: 0 });
      second.setInput({ steering, throttle: 0, brake: 0 });
      first.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
      second.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    }
    const snapshot = first.getLatestSnapshot();
    expect(snapshot).toEqual(second.getLatestSnapshot());
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot?.wheels)).toBe(true);
    expect(Object.isFrozen(snapshot?.wheels?.["front-left"].pose)).toBe(true);
    expect(Object.isFrozen(snapshot?.wheels?.["front-left"].pose.position)).toBe(true);
    expect(Object.isFrozen(snapshot?.wheelDynamics)).toBe(true);
    expect(Object.isFrozen(snapshot?.wheelDynamics?.["front-left"])).toBe(true);
    expect(Object.isFrozen(snapshot?.wheelDynamics?.["front-left"].contactPointWorldM)).toBe(true);
    expect(snapshot?.wheelDynamics?.["front-left"].tyreRadiusM).toBe(
      DEFAULT_KART_DEFINITION.wheels["front-left"].tyre.radiusM,
    );
    expect(snapshot?.wheelDynamics?.["front-left"].tyreWidthM).toBe(
      DEFAULT_KART_DEFINITION.wheels["front-left"].tyre.widthM,
    );
    expect(snapshot?.wheelDynamics?.["front-left"]).not.toHaveProperty("temperatureC");
    expect(snapshot?.telemetry).toBeUndefined();
  });

  it("drives the chassis from rental engine torque and reports real single-speed telemetry", async () => {
    const simulation = await createSimulation({
      kartDefinition: KART_CONFIGURATIONS.rentalFourStroke,
    });
    const initial = simulation.getLatestSnapshot();
    expect(initial?.powertrain?.rpm).toBeCloseTo(
      KART_CONFIGURATIONS.rentalFourStroke.powertrain!.engine.idleRpm,
      6,
    );
    expect(initial?.powertrain?.gearCount).toBe(1);
    expect(initial?.powertrain?.gearIndicatorVisible).toBe(false);

    let maximumRearDriveTorqueNm = 0;
    for (let tick = 0; tick < 240; tick += 1) {
      simulation.setInput({ steering: 0, throttle: 1, brake: 0 });
      advanceTicks(simulation, 1);
      const wheels = simulation.getLatestSnapshot()?.wheelDynamics;
      maximumRearDriveTorqueNm = Math.max(
        maximumRearDriveTorqueNm,
        wheels?.["rear-left"].driveTorqueNm ?? 0,
        wheels?.["rear-right"].driveTorqueNm ?? 0,
      );
    }

    const final = simulation.getLatestSnapshot();
    expect(final?.powertrain?.rpm).toBeGreaterThan(initial?.powertrain?.rpm ?? 0);
    expect(final?.powertrain?.torqueNm).toBeGreaterThan(0);
    expect(final?.powertrain?.gear).toBe(1);
    expect(final?.powertrain?.gearIndicatorVisible).toBe(false);
    expect(maximumRearDriveTorqueNm).toBeGreaterThan(0);
    expect(
      Math.hypot(final?.linearVelocityWorldMps.x ?? 0, final?.linearVelocityWorldMps.z ?? 0),
    ).toBeGreaterThan(0.5);
    expect(final?.wheelDynamics?.["rear-left"].angularVelocityRadPerS).toBe(
      final?.wheelDynamics?.["rear-right"].angularVelocityRadPerS,
    );
    expect(final?.wheelDynamics?.["rear-left"].driveTorqueNm).toBe(
      final?.wheelDynamics?.["rear-right"].driveTorqueNm,
    );
  });

  it("shifts a sequential shifter kart from neutral using clutch input", async () => {
    const simulation = await createSimulation({
      kartDefinition: KART_CONFIGURATIONS.shifter125,
    });
    const initial = simulation.getLatestSnapshot();
    expect(initial?.powertrain?.gear).toBe(0);
    expect(initial?.powertrain?.gearCount).toBe(6);
    expect(initial?.powertrain?.gearIndicatorVisible).toBe(true);

    simulation.setInput({ steering: 0, throttle: 0, brake: 0, shiftUp: true, clutch: 1 });
    advanceTicks(simulation, 1);
    expect(simulation.getLatestSnapshot()?.powertrain?.gear).toBe(1);

    // A held shift button is edge-triggered and cannot skip several gears.
    advanceTicks(simulation, 2);
    expect(simulation.getLatestSnapshot()?.powertrain?.gear).toBe(1);

    simulation.setInput({ steering: 0, throttle: 0.8, brake: 0, shiftUp: false, clutch: 0 });
    advanceTicks(simulation, 60);
    const snapshot = simulation.getLatestSnapshot();
    expect(snapshot?.powertrain?.rpm).toBeGreaterThan(0);
    expect(snapshot?.powertrain?.clutchSlipRpm).toBeDefined();
    expect(snapshot?.wheelDynamics?.["rear-left"].angularVelocityRadPerS).toBe(
      snapshot?.wheelDynamics?.["rear-right"].angularVelocityRadPerS,
    );
    expect(snapshot?.wheelDynamics?.["rear-left"].driveTorqueNm).toBeCloseTo(
      snapshot?.wheelDynamics?.["rear-right"].driveTorqueNm ?? 0,
      8,
    );
  });

  it("replays the same powertrain inputs deterministically", async () => {
    const first = await createSimulation({
      kartDefinition: KART_CONFIGURATIONS.rentalFourStroke,
    });
    const second = await createSimulation({
      kartDefinition: KART_CONFIGURATIONS.rentalFourStroke,
    });

    for (let tick = 0; tick < 120; tick += 1) {
      const throttle = tick < 80 ? 1 : 0.25;
      const brake = tick >= 100 ? 0.15 : 0;
      const input = { steering: tick < 60 ? 0.1 : -0.1, throttle, brake };
      first.setInput(input);
      second.setInput(input);
      first.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
      second.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS);
    }

    expect(first.getLatestSnapshot()).toEqual(second.getLatestSnapshot());
    expect(Object.isFrozen(first.getLatestSnapshot()?.powertrain)).toBe(true);
  });

  it("resets wheel spin and dynamics and remains disposable", async () => {
    const simulation = await createSimulation({
      initialLinearVelocityWorldMps: { x: 0, y: 0, z: -5 },
    });
    simulation.setInput({ steering: 0.5, throttle: 1, brake: 0 });
    advanceTicks(simulation, 90);
    simulation.reset();
    expect(simulation.getLatestSnapshot()?.tick).toBe(0);
    expect(simulation.getLatestSnapshot()?.input).toEqual({
      steering: 0,
      throttle: 0,
      brake: 0,
    });
    expect(
      simulation.getLatestSnapshot()?.wheelDynamics?.["front-left"].angularVelocityRadPerS,
    ).toBeCloseTo(5 / DEFAULT_KART_DEFINITION.wheels["front-left"].tyre.radiusM, 8);
    simulation.dispose();
    expect(simulation.getDiagnostics().isDisposed).toBe(true);
    expect(() => simulation.advanceFrame(SIMULATION_FIXED_TIMESTEP_SECONDS)).toThrow(
      "This simulation has been disposed.",
    );
  });
});
