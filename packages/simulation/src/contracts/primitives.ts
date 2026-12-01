/** Framework-independent simulator primitives. SI units; right-handed, Y-up world. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Quaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface Pose3 {
  readonly position: Vec3;
  readonly rotation: Quaternion;
}

export type WheelCorner = "front-left" | "front-right" | "rear-left" | "rear-right";

export type WheelSet<T> = Readonly<Record<WheelCorner, T>>;
