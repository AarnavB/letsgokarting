import * as THREE from "three";
import {
  generateTrackEnvironmentGeometry,
  sampleTrackAtDistance,
  type TrackDefinition,
  type TrackGeometry,
  type TrackStripGeometry,
  type TrackFeatureSegment,
} from "@letsgokarting/simulation";

export interface TrackSceneResource {
  readonly trackId: string;
  readonly root: THREE.Group;
  readonly roadMesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
  dispose(): void;
}

function flattenVectors(
  values: readonly { readonly x: number; readonly y: number; readonly z: number }[],
): Float32Array {
  const result = new Float32Array(values.length * 3);
  values.forEach((value, index) => {
    result[index * 3] = value.x;
    result[index * 3 + 1] = value.y;
    result[index * 3 + 2] = value.z;
  });
  return result;
}

function surfaceColor(type: TrackDefinition["surfaces"][number]["surfaceType"]): string {
  switch (type) {
    case "asphalt":
      return "#30353b";
    case "painted":
      return "#aeb5bb";
    case "concrete":
      return "#868e94";
    case "gravel":
      return "#a99a7d";
    case "grass":
      return "#3f7045";
    default:
      return "#69747d";
  }
}

function createSurfaceMaterial(
  definition: TrackDefinition["surfaces"][number],
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: surfaceColor(definition.surfaceType),
    roughness: definition.surfaceType === "painted" ? 0.78 : 0.94,
    metalness: 0,
    side: THREE.FrontSide,
  });
}

function createRoadMesh(definition: TrackDefinition, geometry: TrackGeometry): THREE.Mesh {
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(flattenVectors(geometry.roadVertices), 3),
  );
  roadGeometry.setAttribute(
    "normal",
    new THREE.BufferAttribute(flattenVectors(geometry.roadVertexNormals), 3),
  );
  roadGeometry.setIndex(new THREE.BufferAttribute(new Uint32Array(geometry.roadIndices), 1));

  const usedSurfaceIds = [...new Set(geometry.samples.map((sample) => sample.surfaceId))];
  const materialIndex = new Map<string, number>();
  const materials = usedSurfaceIds.map((surfaceId, index) => {
    const surface = geometry.surfaces[surfaceId];
    if (!surface) throw new Error("Road mesh references missing surface '" + surfaceId + "'.");
    materialIndex.set(surfaceId, index);
    return createSurfaceMaterial(surface);
  });

  let runStart = 0;
  let runSurface = geometry.samples[0]!.surfaceId;
  for (let index = 1; index <= geometry.samples.length; index += 1) {
    const nextSurface = index < geometry.samples.length ? geometry.samples[index]!.surfaceId : null;
    if (nextSurface !== runSurface) {
      roadGeometry.addGroup(runStart * 6, (index - runStart) * 6, materialIndex.get(runSurface)!);
      runStart = index;
      if (nextSurface !== null) runSurface = nextSurface;
    }
  }

  roadGeometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(roadGeometry, materials);
  mesh.name = "track-road-" + definition.id;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.trackId = definition.id;
  mesh.userData.canonicalGeometryVersion = geometry.version;
  return mesh;
}

function createStripMesh(
  strip: TrackStripGeometry,
  materials: Map<string, THREE.Material>,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(flattenVectors(strip.positions), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(flattenVectors(strip.normals), 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(strip.indices), 1));
  if (strip.colors) {
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(strip.colors), 3));
  }
  geometry.computeBoundingSphere();

  const material =
    strip.kind === "kerb"
      ? new THREE.MeshStandardMaterial({
          color: "#ffffff",
          vertexColors: true,
          roughness: 0.82,
          side: THREE.DoubleSide,
        })
      : (materials.get(strip.surfaceId) ??
        new THREE.MeshStandardMaterial({ color: "#3f7045", roughness: 1 }));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "track-" + strip.kind + "-" + strip.id;
  mesh.receiveShadow = true;
  mesh.castShadow = strip.kind === "kerb";
  return mesh;
}

function createFeatureInstances(segments: readonly TrackFeatureSegment[]): THREE.Object3D[] {
  const grouped = new Map<string, TrackFeatureSegment[]>();
  for (const segment of segments) {
    const key = segment.featureId;
    const values = grouped.get(key) ?? [];
    values.push(segment);
    grouped.set(key, values);
  }

  const result: THREE.Object3D[] = [];
  for (const [featureId, values] of grouped) {
    const first = values[0]!;
    const geometry = new THREE.BoxGeometry(first.depthM, first.heightM, first.lengthM);
    const material = new THREE.MeshStandardMaterial({
      color: first.color,
      roughness: first.kind === "tyre-barrier" ? 0.95 : 0.72,
      metalness: first.kind === "safety-barrier" ? 0.12 : 0,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, values.length);
    mesh.name = "track-feature-" + featureId;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    values.forEach((segment, index) => {
      position.set(segment.position.x, segment.position.y, segment.position.z);
      rotation.set(segment.rotation.x, segment.rotation.y, segment.rotation.z, segment.rotation.w);
      matrix.compose(position, rotation, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    result.push(mesh);
  }
  return result;
}

function addEdgeMarkings(root: THREE.Group, geometry: TrackGeometry): void {
  const lineMaterial = new THREE.LineBasicMaterial({
    color: "#e4e6e3",
    transparent: true,
    opacity: 0.84,
  });
  for (const side of ["left", "right"] as const) {
    const points = geometry.samples.map((sample) => {
      const edge = side === "left" ? sample.leftEdge : sample.rightEdge;
      return new THREE.Vector3(
        edge.x + sample.surfaceNormal.x * 0.018,
        edge.y + sample.surfaceNormal.y * 0.018,
        edge.z + sample.surfaceNormal.z * 0.018,
      );
    });
    const lineGeometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.LineLoop(lineGeometry, lineMaterial);
    line.name = "road-edge-marking-" + side;
    line.renderOrder = 3;
    root.add(line);
  }

  const dashPositions: THREE.Vector3[] = [];
  for (let distanceM = 5; distanceM < geometry.lengthM; distanceM += 13) {
    const start = sampleTrackAtDistance(geometry, distanceM);
    const end = sampleTrackAtDistance(geometry, Math.min(distanceM + 3.2, geometry.lengthM));
    dashPositions.push(
      new THREE.Vector3(
        start.position.x + start.surfaceNormal.x * 0.022,
        start.position.y + start.surfaceNormal.y * 0.022,
        start.position.z + start.surfaceNormal.z * 0.022,
      ),
      new THREE.Vector3(
        end.position.x + end.surfaceNormal.x * 0.022,
        end.position.y + end.surfaceNormal.y * 0.022,
        end.position.z + end.surfaceNormal.z * 0.022,
      ),
    );
  }
  const dashGeometry = new THREE.BufferGeometry().setFromPoints(dashPositions);
  const dashMaterial = new THREE.LineBasicMaterial({
    color: "#d9d9d2",
    transparent: true,
    opacity: 0.62,
  });
  const centreDashes = new THREE.LineSegments(dashGeometry, dashMaterial);
  centreDashes.name = "road-centre-dashes";
  centreDashes.renderOrder = 3;
  root.add(centreDashes);
}

function createGateMarkings(
  root: THREE.Group,
  gate: TrackDefinition["startFinish"],
  name: string,
  colors: readonly string[],
): void {
  const start = new THREE.Vector3(gate.start.x, gate.start.y, gate.start.z);
  const end = new THREE.Vector3(gate.end.x, gate.end.y, gate.end.z);
  const forward = new THREE.Vector3(
    gate.forwardNormal.x,
    gate.forwardNormal.y,
    gate.forwardNormal.z,
  ).normalize();
  const originLift = new THREE.Vector3(0, 0.026, 0);
  const stripeLengthM = name === "start-finish" ? 0.82 : 0.42;
  const positions: number[] = [];
  const indices: number[] = [];
  const colorValues: number[] = [];
  const colorObjects = colors.map((color) => new THREE.Color(color));
  const stripeCount = name === "start-finish" ? 12 : 1;

  for (let stripe = 0; stripe < stripeCount; stripe += 1) {
    const a = THREE.MathUtils.lerp(0, 1, stripe / stripeCount);
    const b = (stripe + 1) / stripeCount;
    const first = start.clone().lerp(end, a).add(originLift);
    const second = start.clone().lerp(end, b).add(originLift);
    const base = positions.length / 3;
    const nextFirst = first.clone().addScaledVector(forward, stripeLengthM);
    const nextSecond = second.clone().addScaledVector(forward, stripeLengthM);
    for (const point of [first, second, nextFirst, nextSecond]) {
      positions.push(point.x, point.y, point.z);
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    const color = colorObjects[stripe % colorObjects.length]!;
    for (let vertex = 0; vertex < 4; vertex += 1) {
      colorValues.push(color.r, color.g, color.b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colorValues, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  mesh.name = name + "-track-marking";
  mesh.renderOrder = 4;
  root.add(mesh);
}

function addLighting(root: THREE.Group): void {
  const hemisphere = new THREE.HemisphereLight("#e6f0ff", "#526347", 1.35);
  hemisphere.name = "track-hemisphere-light";
  root.add(hemisphere);

  const ambient = new THREE.AmbientLight("#ffffff", 0.24);
  ambient.name = "track-ambient-light";
  root.add(ambient);

  const sun = new THREE.DirectionalLight("#fff0d8", 2.1);
  sun.name = "track-sunlight";
  sun.position.set(-75, 115, 45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 320;
  sun.shadow.camera.left = -150;
  sun.shadow.camera.right = 150;
  sun.shadow.camera.top = 150;
  sun.shadow.camera.bottom = -150;
  sun.shadow.bias = -0.00012;
  root.add(sun);
}

function disposeObjectResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry instanceof THREE.BufferGeometry) geometries.add(mesh.geometry);
    const meshMaterials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const material of meshMaterials) materials.add(material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export function createTrackSceneResource(
  definition: TrackDefinition,
  geometry: TrackGeometry,
): TrackSceneResource {
  if (definition.id !== geometry.trackId || definition.version !== geometry.version) {
    throw new Error("Track renderer requires matching canonical geometry identity and version.");
  }

  const root = new THREE.Group();
  root.name = "track-scene-" + definition.id;
  const roadMesh = createRoadMesh(definition, geometry);
  root.add(roadMesh);

  const environment = generateTrackEnvironmentGeometry(definition, geometry);
  const surfaceMaterials = new Map<string, THREE.Material>();
  const environmentSurfaceIds = new Set([
    ...environment.grass.map((strip) => strip.surfaceId),
    ...environment.runoff.map((strip) => strip.surfaceId),
  ]);
  for (const surface of definition.surfaces) {
    if (environmentSurfaceIds.has(surface.id)) {
      surfaceMaterials.set(surface.id, createSurfaceMaterial(surface));
    }
  }
  for (const strip of environment.grass) root.add(createStripMesh(strip, surfaceMaterials));
  for (const strip of environment.runoff) root.add(createStripMesh(strip, surfaceMaterials));
  for (const strip of environment.kerbs) root.add(createStripMesh(strip, surfaceMaterials));
  createFeatureInstances(environment.barriers).forEach((feature) => root.add(feature));
  createFeatureInstances(environment.objects).forEach((feature) => root.add(feature));

  addEdgeMarkings(root, geometry);
  createGateMarkings(root, definition.startFinish, "start-finish", ["#f4f2e9", "#25292d"]);
  definition.sectors.forEach((sector, index) => {
    createGateMarkings(root, sector.gate, "sector-" + (index + 1), ["#e7b84f"]);
  });
  addLighting(root);

  let disposed = false;
  return Object.freeze({
    trackId: definition.id,
    root,
    roadMesh,
    dispose() {
      if (disposed) return;
      disposed = true;
      disposeObjectResources(root);
      root.clear();
    },
  });
}

/** Owns per-track scene resources and rejects accidental duplicate registration. */
export class TrackSceneRegistry {
  private readonly entries = new Map<
    string,
    { readonly scene: THREE.Scene; readonly resource: TrackSceneResource }
  >();

  load(
    scene: THREE.Scene,
    definition: TrackDefinition,
    geometry: TrackGeometry,
  ): TrackSceneResource {
    if (this.entries.has(definition.id)) {
      throw new Error(
        "Track '" + definition.id + "' is already registered in this scene registry.",
      );
    }
    const resource = createTrackSceneResource(definition, geometry);
    scene.add(resource.root);
    this.entries.set(definition.id, { scene, resource });
    return resource;
  }

  unload(trackId: string): boolean {
    const entry = this.entries.get(trackId);
    if (!entry) return false;
    entry.scene.remove(entry.resource.root);
    entry.resource.dispose();
    this.entries.delete(trackId);
    return true;
  }

  has(trackId: string): boolean {
    return this.entries.has(trackId);
  }

  dispose(): void {
    for (const trackId of [...this.entries.keys()]) this.unload(trackId);
  }
}
