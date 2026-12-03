import * as THREE from "three";
import type {
  SimulationSnapshot,
  WheelCorner,
  WheelRenderPose,
  WheelSet,
} from "@letsgokarting/simulation";

const WHEEL_CORNERS: readonly WheelCorner[] = [
  "front-left",
  "front-right",
  "rear-left",
  "rear-right",
];

export function interpolateAngle(previous: number, current: number, alpha: number): number {
  const delta = Math.atan2(Math.sin(current - previous), Math.cos(current - previous));
  return previous + delta * THREE.MathUtils.clamp(alpha, 0, 1);
}

function interpolateWheelSet(
  previous: WheelSet<WheelRenderPose> | undefined,
  current: WheelSet<WheelRenderPose> | undefined,
  alpha: number,
): WheelSet<WheelRenderPose> | undefined {
  if (!current) return undefined;
  if (!previous) return current;
  const result = {} as Record<WheelCorner, WheelRenderPose>;
  for (const corner of WHEEL_CORNERS) {
    const a = previous[corner];
    const b = current[corner];
    const rotationA = new THREE.Quaternion(
      a.pose.rotation.x,
      a.pose.rotation.y,
      a.pose.rotation.z,
      a.pose.rotation.w,
    );
    const rotationB = new THREE.Quaternion(
      b.pose.rotation.x,
      b.pose.rotation.y,
      b.pose.rotation.z,
      b.pose.rotation.w,
    );
    rotationA.slerp(rotationB, alpha);
    result[corner] = Object.freeze({
      pose: Object.freeze({
        position: Object.freeze({
          x: THREE.MathUtils.lerp(a.pose.position.x, b.pose.position.x, alpha),
          y: THREE.MathUtils.lerp(a.pose.position.y, b.pose.position.y, alpha),
          z: THREE.MathUtils.lerp(a.pose.position.z, b.pose.position.z, alpha),
        }),
        rotation: Object.freeze({
          x: rotationA.x,
          y: rotationA.y,
          z: rotationA.z,
          w: rotationA.w,
        }),
      }),
      spinAngleRad: interpolateAngle(a.spinAngleRad, b.spinAngleRad, alpha),
    });
  }
  return Object.freeze(result);
}

/**
 * Creates render-only transforms between two completed immutable physics snapshots.
 * The simulation owns chassis/wheel motion; this adapter only interpolates those results.
 */
export function interpolateSimulationSnapshots(
  previous: SimulationSnapshot,
  current: SimulationSnapshot,
  alpha: number,
): SimulationSnapshot {
  const t = THREE.MathUtils.clamp(alpha, 0, 1);
  const previousRotation = new THREE.Quaternion(
    previous.chassisPose.rotation.x,
    previous.chassisPose.rotation.y,
    previous.chassisPose.rotation.z,
    previous.chassisPose.rotation.w,
  );
  const currentRotation = new THREE.Quaternion(
    current.chassisPose.rotation.x,
    current.chassisPose.rotation.y,
    current.chassisPose.rotation.z,
    current.chassisPose.rotation.w,
  );
  previousRotation.slerp(currentRotation, t);
  return Object.freeze({
    ...current,
    chassisPose: Object.freeze({
      position: Object.freeze({
        x: THREE.MathUtils.lerp(previous.chassisPose.position.x, current.chassisPose.position.x, t),
        y: THREE.MathUtils.lerp(previous.chassisPose.position.y, current.chassisPose.position.y, t),
        z: THREE.MathUtils.lerp(previous.chassisPose.position.z, current.chassisPose.position.z, t),
      }),
      rotation: Object.freeze({
        x: previousRotation.x,
        y: previousRotation.y,
        z: previousRotation.z,
        w: previousRotation.w,
      }),
    }),
    ...(interpolateWheelSet(previous.wheels, current.wheels, t) === undefined
      ? {}
      : { wheels: interpolateWheelSet(previous.wheels, current.wheels, t)! }),
  });
}
