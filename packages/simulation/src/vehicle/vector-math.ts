import type { Quaternion, Vec3 } from "../contracts";

const VECTOR_EPSILON = 1e-12;

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subtractVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(value: Vec3, scale: number): Vec3 {
  return { x: value.x * scale, y: value.y * scale, z: value.z * scale };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function magnitudeVec3(value: Vec3): number {
  return Math.sqrt(dotVec3(value, value));
}

export function normalizeVec3(value: Vec3, fallback?: Vec3): Vec3 {
  const magnitude = magnitudeVec3(value);
  if (!Number.isFinite(magnitude) || magnitude <= VECTOR_EPSILON) {
    if (fallback !== undefined) return normalizeVec3(fallback);
    throw new RangeError("Cannot normalize a zero-length or non-finite vector.");
  }
  return scaleVec3(value, 1 / magnitude);
}

export function rotateVec3ByQuaternion(rotation: Quaternion, value: Vec3): Vec3 {
  const norm = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
  if (!Number.isFinite(norm) || norm <= VECTOR_EPSILON) {
    throw new RangeError(
      "Rotation quaternion must have a finite non-zero magnitude.",
    );
  }

  const q = {
    x: rotation.x / norm,
    y: rotation.y / norm,
    z: rotation.z / norm,
  };
  const uv = crossVec3(q, value);
  const uuv = crossVec3(q, uv);
  return addVec3(
    value,
    scaleVec3(addVec3(scaleVec3(uv, rotation.w / norm), uuv), 2),
  );
}

export function multiplyQuaternions(a: Quaternion, b: Quaternion): Quaternion {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function transformPoint(position: Vec3, rotation: Quaternion, localPoint: Vec3): Vec3 {
  return addVec3(position, rotateVec3ByQuaternion(rotation, localPoint));
}

export function pointVelocity(
  linearVelocityWorldMps: Vec3,
  angularVelocityWorldRadPerS: Vec3,
  pointOffsetFromOriginWorldM: Vec3,
): Vec3 {
  return addVec3(
    linearVelocityWorldMps,
    crossVec3(angularVelocityWorldRadPerS, pointOffsetFromOriginWorldM),
  );
}

export function projectOntoPlane(value: Vec3, unitNormal: Vec3): Vec3 {
  return subtractVec3(value, scaleVec3(unitNormal, dotVec3(value, unitNormal)));
}
