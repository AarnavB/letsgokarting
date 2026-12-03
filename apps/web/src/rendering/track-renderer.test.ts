import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTrackSceneResource,
  TrackSceneRegistry,
} from "./track-renderer";
import { generateTrackGeometry, TRACK_CATALOGUE } from "@letsgokarting/simulation";

describe("Three.js track renderer adapter", () => {
  const resources: Array<{ dispose: () => void }> = [];

  afterEach(() => {
    for (const resource of resources.splice(0)) resource.dispose();
  });

  it("uses the canonical road positions, normals and triangle indices without resampling", () => {
    const definition = TRACK_CATALOGUE.clubCircuit;
    const geometry = generateTrackGeometry(definition);
    const resource = createTrackSceneResource(definition, geometry);
    resources.push(resource);

    const position = resource.roadMesh.geometry.getAttribute("position");
    const normal = resource.roadMesh.geometry.getAttribute("normal");
    const index = resource.roadMesh.geometry.getIndex();

    expect(position.count).toBe(geometry.roadVertices.length);
    expect(normal.count).toBe(geometry.roadVertexNormals.length);
    const canonicalPositions = new Float32Array(
      geometry.roadVertices.flatMap((vertex) => [vertex.x, vertex.y, vertex.z]),
    );
    const canonicalNormals = new Float32Array(
      geometry.roadVertexNormals.flatMap((normal) => [normal.x, normal.y, normal.z]),
    );
    expect(Array.from(position.array)).toEqual(Array.from(canonicalPositions));
    expect(Array.from(normal.array)).toEqual(Array.from(canonicalNormals));
    expect(Array.from(index?.array ?? [])).toEqual(geometry.roadIndices);
    expect(resource.roadMesh.geometry.groups.reduce((sum, group) => sum + group.count, 0)).toBe(
      geometry.roadIndices.length,
    );
  });

  it("builds grass, runoff, kerbs, barriers, surface materials and gate markings", () => {
    const definition = TRACK_CATALOGUE.grandCircuit;
    const resource = createTrackSceneResource(definition, generateTrackGeometry(definition));
    resources.push(resource);

    const names: string[] = [];
    let instancedMeshes = 0;
    resource.root.traverse((object) => {
      names.push(object.name);
      if (object instanceof THREE.InstancedMesh) instancedMeshes += 1;
    });

    expect(names.some((name) => name.startsWith("track-grass-"))).toBe(true);
    expect(names.some((name) => name.startsWith("track-runoff-"))).toBe(true);
    expect(names.some((name) => name.startsWith("track-kerb-"))).toBe(true);
    expect(names.some((name) => name.startsWith("track-feature-grand-north-barrier"))).toBe(true);
    expect(names.some((name) => name.includes("start-finish-track-marking"))).toBe(true);
    expect(names.some((name) => name.includes("sector-1-track-marking"))).toBe(true);
    expect(instancedMeshes).toBeGreaterThan(0);
  });

  it("rejects duplicate registration and removes/disposes scene resources on unload", () => {
    const definition = TRACK_CATALOGUE.technicalCircuit;
    const geometry = generateTrackGeometry(definition);
    const scene = new THREE.Scene();
    const registry = new TrackSceneRegistry();
    const resource = registry.load(scene, definition, geometry);
    const roadGeometry = resource.roadMesh.geometry;
    const disposeSpy = vi.fn();
    roadGeometry.addEventListener("dispose", disposeSpy);

    expect(scene.children).toContain(resource.root);
    expect(registry.has(definition.id)).toBe(true);
    expect(() => registry.load(scene, definition, geometry)).toThrow("already registered");
    expect(registry.unload(definition.id)).toBe(true);
    expect(registry.unload(definition.id)).toBe(false);
    expect(scene.children).not.toContain(resource.root);
    expect(resource.root.children).toHaveLength(0);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    registry.dispose();
  });

  it("requires the canonical track ID and version to match", () => {
    const definition = TRACK_CATALOGUE.clubCircuit;
    const geometry = generateTrackGeometry(definition);
    expect(() =>
      createTrackSceneResource({ ...definition, version: definition.version + 1 }, geometry),
    ).toThrow("matching canonical geometry");
  });
});
