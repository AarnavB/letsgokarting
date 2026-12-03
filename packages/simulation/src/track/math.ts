import type { Quaternion, Vec3 } from "../contracts/primitives";

export const EPSILON = 1e-9;
export const UP: Vec3 = Object.freeze({ x: 0, y: 1, z: 0 });

export const vec3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3): Vec3 => vec3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (v: Vec3, n: number): Vec3 => vec3(v.x * n, v.y * n, v.z * n);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const lengthSquared = (v: Vec3): number => dot(v, v);
export const length = (v: Vec3): number => Math.sqrt(lengthSquared(v));
export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));
export const normalize = (v: Vec3): Vec3 => {
  const magnitude = length(v);
  if (magnitude < EPSILON) throw new Error("Cannot normalize a zero-length vector.");
  return scale(v, 1 / magnitude);
};
export const normalizeOr = (v: Vec3, fallback: Vec3): Vec3 =>
  length(v) < EPSILON ? fallback : normalize(v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec3 = (a: Vec3, b: Vec3, t: number): Vec3 =>
  vec3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
export const finiteVec3 = (v: Vec3): boolean =>
  !!v &&
  typeof v === "object" &&
  Number.isFinite(v.x) &&
  Number.isFinite(v.y) &&
  Number.isFinite(v.z);
export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
export const wrapDistance = (distanceM: number, lengthM: number): number =>
  ((distanceM % lengthM) + lengthM) % lengthM;

export function rotateAroundAxis(vector: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const unitAxis = normalize(axis);
  const cosine = Math.cos(angleRad);
  const sine = Math.sin(angleRad);
  return add(
    add(scale(vector, cosine), scale(cross(unitAxis, vector), sine)),
    scale(unitAxis, dot(unitAxis, vector) * (1 - cosine)),
  );
}

/** Minimal rotation that transports a vector from one tangent plane to another. */
export function transportVector(vector: Vec3, fromTangent: Vec3, toTangent: Vec3): Vec3 {
  const from = normalize(fromTangent);
  const to = normalize(toTangent);
  const axis = cross(from, to);
  const sine = length(axis);
  const cosine = clamp(dot(from, to), -1, 1);
  if (sine < 1e-8) {
    if (cosine > 0) return normalizeOr(sub(vector, scale(to, dot(vector, to))), vector);
    // A 180 degree tangent reversal has no unique minimal axis. Use the frame vector itself.
    const fallbackAxis = normalizeOr(sub(vector, scale(from, dot(vector, from))), UP);
    return rotateAroundAxis(vector, fallbackAxis, Math.PI);
  }
  return rotateAroundAxis(vector, scale(axis, 1 / sine), Math.atan2(sine, cosine));
}

export function rotateForwardByQuaternion(rotation: Quaternion): Vec3 {
  const magnitude = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
  if (magnitude < EPSILON) return vec3(0, 0, -1);
  const x = rotation.x / magnitude;
  const y = rotation.y / magnitude;
  const z = rotation.z / magnitude;
  const w = rotation.w / magnitude;
  // q * (0,0,-1) * conjugate(q)
  return normalize(vec3(-2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y))));
}

export function freezeVec3(value: Vec3): Vec3 {
  return Object.freeze(vec3(value.x, value.y, value.z));
}
