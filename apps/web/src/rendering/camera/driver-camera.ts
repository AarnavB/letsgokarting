import * as THREE from "three";
import type { KartDefinition, SimulationSnapshot } from "@letsgokarting/simulation";

export type DrivingCameraMode = "cockpit" | "chase";

export interface DrivingCameraOptions {
  readonly initialMode?: DrivingCameraMode;
  readonly fovDegrees?: number;
}

function rotateOffset(offset: THREE.Vector3, rotation: THREE.Quaternion): THREE.Vector3 {
  return offset.clone().applyQuaternion(rotation);
}

function chassisQuaternion(snapshot: SimulationSnapshot): THREE.Quaternion {
  const rotation = snapshot.chassisPose.rotation;
  return new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
}

function chassisPosition(snapshot: SimulationSnapshot): THREE.Vector3 {
  const position = snapshot.chassisPose.position;
  return new THREE.Vector3(position.x, position.y, position.z);
}

/** Presentation-only camera controller; no camera value is fed back to simulation. */
export class DrivingCameraController {
  readonly camera: THREE.PerspectiveCamera;
  private mode: DrivingCameraMode;
  private baseFov: number;
  private initialized = false;
  private readonly lookTarget = new THREE.Object3D();
  private readonly kart: KartDefinition;

  constructor(kart: KartDefinition, options: DrivingCameraOptions = {}) {
    this.kart = kart;
    this.mode = options.initialMode ?? "cockpit";
    this.baseFov = THREE.MathUtils.clamp(options.fovDegrees ?? 74, 55, 90);
    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1, 0.04, 1500);
    this.camera.name = "kart-driver-camera";
    this.camera.up.set(0, 1, 0);
  }

  get cameraMode(): DrivingCameraMode {
    return this.mode;
  }

  get fovDegrees(): number {
    return this.baseFov;
  }

  setMode(mode: DrivingCameraMode): void {
    this.mode = mode;
  }

  setFov(degrees: number): void {
    this.baseFov = THREE.MathUtils.clamp(degrees, 55, 90);
  }

  update(snapshot: SimulationSnapshot, deltaSeconds: number): void {
    const dt = THREE.MathUtils.clamp(deltaSeconds, 0, 0.1);
    const chassisPositionWorld = chassisPosition(snapshot);
    const chassisRotationWorld = chassisQuaternion(snapshot);
    const forwardSpeed = snapshot.linearVelocityWorldMps
      ? Math.hypot(
          snapshot.linearVelocityWorldMps.x,
          snapshot.linearVelocityWorldMps.z,
        )
      : 0;
    const smoothing = this.initialized ? 1 - Math.exp(-dt * 9) : 1;
    const desiredPosition = chassisPositionWorld.clone();
    const desiredQuaternion = chassisRotationWorld.clone();

    if (this.mode === "cockpit") {
      const dimensions = this.kart.chassis.dimensions;
      const eyeOffset = new THREE.Vector3(
        0,
        Math.max(dimensions.heightM * 1.45, 0.52),
        Math.max(dimensions.lengthM * 0.13, 0.18),
      );
      desiredPosition.add(rotateOffset(eyeOffset, chassisRotationWorld));

      // A small downward driver pitch keeps the wheel, nose and racing line in view.
      const brake = THREE.MathUtils.clamp(snapshot.input.brake, 0, 1);
      const pitch = -0.105 - brake * 0.018;
      const pitchRotation = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        pitch,
      );
      desiredQuaternion.multiply(pitchRotation);

      // Low-amplitude, deterministic engine/road texture. It is render-only and never affects physics.
      const time = snapshot.simulationTimeS;
      const rpm = snapshot.powertrain?.rpm ?? 0;
      const engineFrequency = 8 + Math.min(rpm / 60, 220) * 0.08;
      const vibrationScale = THREE.MathUtils.clamp(forwardSpeed / 8, 0, 1);
      const verticalVibration =
        Math.sin(time * engineFrequency * Math.PI * 2) * 0.0014 * vibrationScale;
      const lateralVibration =
        Math.sin(time * engineFrequency * Math.PI * 1.31) * 0.0008 * vibrationScale;
      desiredPosition.add(rotateOffset(
        new THREE.Vector3(lateralVibration, verticalVibration, 0),
        chassisRotationWorld,
      ));
      const yawTexture = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.sin(time * 17) * 0.0008 * vibrationScale,
      );
      desiredQuaternion.multiply(yawTexture);
    } else {
      const chaseOffset = new THREE.Vector3(0, 1.9, 4.9);
      desiredPosition.add(rotateOffset(chaseOffset, chassisRotationWorld));
      const target = chassisPositionWorld.clone().add(
        rotateOffset(new THREE.Vector3(0, 0.28, -0.42), chassisRotationWorld),
      );
      this.lookTarget.position.copy(desiredPosition);
      this.lookTarget.up.set(0, 1, 0);
      this.lookTarget.lookAt(target);
      desiredQuaternion.copy(this.lookTarget.quaternion);
    }

    if (!this.initialized) {
      this.camera.position.copy(desiredPosition);
      this.camera.quaternion.copy(desiredQuaternion);
      this.initialized = true;
    } else {
      this.camera.position.lerp(desiredPosition, smoothing);
      this.camera.quaternion.slerp(desiredQuaternion, smoothing);
    }

    const speedFov = THREE.MathUtils.clamp(forwardSpeed * 0.035, 0, 2.5);
    const brakingFov = THREE.MathUtils.clamp(snapshot.input.brake, 0, 1) * 0.65;
    const nextFov = THREE.MathUtils.clamp(this.baseFov + speedFov - brakingFov, 55, 92.5);
    if (Math.abs(this.camera.fov - nextFov) > 0.001) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
