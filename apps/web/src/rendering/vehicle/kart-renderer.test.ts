import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  KART_CONFIGURATIONS,
  type SimulationSnapshot,
  type WheelCorner,
  type WheelRenderPose,
  type WheelSet,
} from "@letsgokarting/simulation";
import { createKartRenderer } from "./kart-renderer";

const corners: readonly WheelCorner[] = ["front-left", "front-right", "rear-left", "rear-right"];

function snapshot(
  kart: (typeof KART_CONFIGURATIONS)[keyof typeof KART_CONFIGURATIONS],
): SimulationSnapshot {
  const wheels = {} as Record<WheelCorner, WheelRenderPose>;
  for (const corner of corners) {
    const hub = kart.wheels[corner].hubPositionLocalM;
    const steered = corner.startsWith("front") ? (corner === "front-left" ? 0.22 : 0.18) : 0;
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), steered);
    wheels[corner] = {
      pose: {
        position: { x: 1 + hub.x, y: 0.5 + hub.y, z: -2 + hub.z },
        rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
      },
      spinAngleRad: corner === "rear-left" || corner === "rear-right" ? 2.2 : 0.8,
    };
  }
  return {
    tick: 4,
    simulationTimeS: 4 / 120,
    chassisPose: {
      position: { x: 1, y: 0.5, z: -2 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    },
    linearVelocityWorldMps: { x: 0, y: 0, z: -4 },
    angularVelocityWorldRadPerS: { x: 0, y: 0, z: 0 },
    accelerationWorldMps2: { x: 0, y: 0, z: 0 },
    input: { steering: 0.45, throttle: 0.7, brake: 0 },
    wheels: Object.freeze(wheels) as WheelSet<WheelRenderPose>,
  };
}

describe("procedural kart renderer", () => {
  const renderers: Array<{ dispose: () => void }> = [];
  afterEach(() => renderers.splice(0).forEach((renderer) => renderer.dispose()));

  it.each(Object.values(KART_CONFIGURATIONS))(
    "creates complete model parts for $displayName",
    (kart) => {
      const renderer = createKartRenderer(kart);
      renderers.push(renderer);
      const names: string[] = [];
      renderer.root.traverse((object) => names.push(object.name));
      expect(names).toContain("kart-main-chassis-pan");
      expect(names).toContain("kart-nose-fairing");
      expect(names).toContain("kart-side-pod--1");
      expect(names).toContain("kart-front-bumper");
      expect(names).toContain("kart-rear-bumper");
      expect(names).toContain("kart-seat-base");
      expect(names).toContain("kart-steering-wheel");
      expect(names).toContain("kart-rear-axle");
      expect(names).toContain("kart-engine-crankcase");
      expect(Object.keys(renderer.wheelVisuals)).toHaveLength(4);
      for (const corner of corners) {
        expect(renderer.wheelVisuals[corner].tyre.geometry.parameters.radiusTop).toBeCloseTo(
          kart.wheels[corner].tyre.radiusM,
        );
      }
    },
  );

  it("binds all four wheel world positions, steering transforms and spin to physics snapshots", () => {
    const kart = KART_CONFIGURATIONS.shifter125;
    const renderer = createKartRenderer(kart);
    renderers.push(renderer);
    const state = snapshot(kart);
    renderer.update(state);
    renderer.root.updateMatrixWorld(true);

    expect(renderer.root.position.toArray()).toEqual([1, 0.5, -2]);
    expect(renderer.steeringWheel.rotation.z).toBeCloseTo(-0.45 * 1.18);
    expect(renderer.wheelVisuals["front-left"].pivot.quaternion.y).toBeGreaterThan(0);
    expect(renderer.wheelVisuals["front-right"].pivot.quaternion.y).toBeGreaterThan(0);
    expect(renderer.wheelVisuals["rear-left"].spin.rotation.x).toBeCloseTo(2.2);
    expect(renderer.wheelVisuals["rear-right"].spin.rotation.x).toBeCloseTo(2.2);
    expect(renderer.wheelVisuals["front-left"].pivot.position.x).toBeCloseTo(
      kart.wheels["front-left"].hubPositionLocalM.x,
    );
  });

  it("disposes owned geometry and materials idempotently", () => {
    const renderer = createKartRenderer(KART_CONFIGURATIONS.rentalFourStroke);
    const geometry = renderer.wheelVisuals["front-left"].tyre.geometry;
    const disposeSpy = vi.fn();
    geometry.addEventListener("dispose", disposeSpy);
    renderer.dispose();
    renderer.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(renderer.root.children).toHaveLength(0);
  });
});
