import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { KART_CONFIGURATIONS } from "@letsgokarting/simulation";
import type { SimulationSnapshot } from "@letsgokarting/simulation";
import { DrivingCameraController } from "./driver-camera";

function snapshot(overrides: Partial<SimulationSnapshot> = {}): SimulationSnapshot {
  return {
    tick: 1,
    simulationTimeS: 0.1,
    chassisPose: {
      position: { x: 2, y: 0.4, z: -3 },
      rotation: { x: 0, y: 0.2, z: 0, w: Math.sqrt(0.96) },
    },
    linearVelocityWorldMps: { x: 0, y: 0, z: -8 },
    angularVelocityWorldRadPerS: { x: 0, y: 0.1, z: 0 },
    accelerationWorldMps2: { x: 0, y: 0, z: 0 },
    input: { steering: 0, throttle: 0.4, brake: 0 },
    ...overrides,
  };
}

describe("DrivingCameraController", () => {
  it("positions the primary camera at the driver's eye relative to the chassis", () => {
    const controller = new DrivingCameraController(KART_CONFIGURATIONS.rentalFourStroke);
    controller.update(snapshot(), 1 / 60);
    expect(controller.cameraMode).toBe("cockpit");
    expect(controller.camera.position.y).toBeGreaterThan(0.8);
    expect(Number.isFinite(controller.camera.position.x)).toBe(true);
    expect(controller.camera.position.z).toBeLessThan(-2.5);
  });

  it("switches to a smoothed chase camera behind and above the kart", () => {
    const controller = new DrivingCameraController(KART_CONFIGURATIONS.rentalFourStroke);
    controller.update(snapshot(), 1 / 60);
    controller.setMode("chase");
    for (let frame = 0; frame < 24; frame += 1) controller.update(snapshot(), 1 / 60);
    expect(controller.cameraMode).toBe("chase");
    expect(controller.camera.position.y).toBeGreaterThan(1.8);
    expect(controller.camera.position.z).toBeGreaterThan(-3);
  });

  it("clamps adjustable FOV and applies restrained brake feedback", () => {
    const controller = new DrivingCameraController(KART_CONFIGURATIONS.rentalFourStroke, {
      fovDegrees: 70,
    });
    controller.setFov(120);
    expect(controller.fovDegrees).toBe(90);
    controller.update(snapshot({ input: { steering: 0, throttle: 0, brake: 1 } }), 1 / 60);
    expect(controller.camera.fov).toBeLessThan(90);
    expect(controller.camera.fov).toBeGreaterThan(88);
  });

  it("does not modify the supplied immutable physics snapshot", () => {
    const input = { steering: 0.2, throttle: 0.5, brake: 0.25 };
    const source = snapshot({ input });
    const before = structuredClone(source);
    const controller = new DrivingCameraController(KART_CONFIGURATIONS.shifter125);
    controller.update(source, 1 / 60);
    expect(source).toEqual(before);
    expect(controller.camera.quaternion).toBeInstanceOf(THREE.Quaternion);
  });
});
