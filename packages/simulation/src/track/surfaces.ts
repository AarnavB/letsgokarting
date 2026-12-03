import type { TrackSurfaceDefinition } from "../contracts/track";
import type { TrackGeometry } from "./geometry";

export interface TrackSurfacePhysics {
  readonly surfaceId: string;
  readonly surfaceType: TrackSurfaceDefinition["surfaceType"];
  readonly gripScale: number;
  readonly rollingResistanceScale: number;
  readonly roughnessScale: number;
  readonly referenceTemperatureC: number;
}

export function getTrackSurface(
  geometry: TrackGeometry,
  surfaceId: string,
): TrackSurfaceDefinition {
  const surface = geometry.surfaces[surfaceId];
  if (!surface)
    throw new Error(
      "Unknown track surface '" + surfaceId + "' on track '" + geometry.trackId + "'.",
    );
  return surface;
}

/** Coefficients are data only; tyre calculations remain independent of track material names. */
export function getTrackSurfacePhysics(
  geometry: TrackGeometry,
  surfaceId: string,
): TrackSurfacePhysics {
  const surface = getTrackSurface(geometry, surfaceId);
  return Object.freeze({
    surfaceId: surface.id,
    surfaceType: surface.surfaceType,
    gripScale: surface.gripScale,
    rollingResistanceScale: surface.rollingResistanceScale,
    roughnessScale: surface.roughnessScale,
    referenceTemperatureC: surface.referenceTemperatureC,
  });
}
