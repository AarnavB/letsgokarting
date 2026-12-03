import * as THREE from "three";
import type {
  KartDefinition,
  SimulationSnapshot,
  WheelCorner,
} from "@letsgokarting/simulation";

export interface KartWheelVisual {
  readonly pivot: THREE.Group;
  readonly spin: THREE.Group;
  readonly tyre: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
}

export interface KartRenderer {
  readonly root: THREE.Group;
  readonly wheelVisuals: Readonly<Record<WheelCorner, KartWheelVisual>>;
  readonly steeringWheel: THREE.Group;
  update(snapshot: SimulationSnapshot): void;
  dispose(): void;
}

const WHEEL_CORNERS: readonly WheelCorner[] = [
  "front-left",
  "front-right",
  "rear-left",
  "rear-right",
];

function addBox(
  parent: THREE.Object3D,
  name: string,
  size: THREE.Vector3,
  position: THREE.Vector3,
  material: THREE.Material,
): THREE.Mesh<THREE.BoxGeometry, THREE.Material> {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
  mesh.name = name;
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addTubeBetween(
  parent: THREE.Object3D,
  name: string,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
): THREE.Mesh<THREE.CylinderGeometry, THREE.Material> {
  const delta = end.clone().sub(start);
  const length = delta.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, Math.max(length, 0.001), 8),
    material,
  );
  mesh.name = name;
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addNoseFairing(
  parent: THREE.Object3D,
  width: number,
  length: number,
  material: THREE.Material,
): void {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.48, -0.035);
  shape.lineTo(-width * 0.3, 0.105);
  shape.lineTo(width * 0.3, 0.105);
  shape.lineTo(width * 0.48, -0.035);
  shape.quadraticCurveTo(width * 0.5, -0.075, width * 0.38, -0.08);
  shape.lineTo(-width * 0.38, -0.08);
  shape.quadraticCurveTo(-width * 0.5, -0.075, -width * 0.48, -0.035);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -length / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "kart-nose-fairing";
  mesh.position.set(0, 0.075, -length * 0.38);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function makeMaterials(kart: KartDefinition): {
  frame: THREE.MeshStandardMaterial;
  body: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  engine: THREE.MeshStandardMaterial;
} {
  const bodyColor = kart.id.includes("sprint")
    ? "#e7e9e8"
    : kart.id.includes("shifter")
      ? "#c7e965"
      : "#b8e35b";
  const accentColor = kart.id.includes("sprint") ? "#d88c37" : "#85b735";
  return {
    frame: new THREE.MeshStandardMaterial({ color: "#222c32", metalness: 0.65, roughness: 0.42 }),
    body: new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.08, roughness: 0.46 }),
    accent: new THREE.MeshStandardMaterial({ color: accentColor, metalness: 0.08, roughness: 0.48 }),
    seat: new THREE.MeshStandardMaterial({ color: "#11171b", roughness: 0.88 }),
    tyre: new THREE.MeshStandardMaterial({ color: "#111416", roughness: 0.96 }),
    rim: new THREE.MeshStandardMaterial({ color: "#87949a", metalness: 0.78, roughness: 0.28 }),
    engine: new THREE.MeshStandardMaterial({ color: "#424b50", metalness: 0.72, roughness: 0.42 }),
  };
}

function createWheel(
  corner: WheelCorner,
  radius: number,
  width: number,
  materials: ReturnType<typeof makeMaterials>,
): KartWheelVisual {
  const pivot = new THREE.Group();
  pivot.name = "wheel-pivot-" + corner;
  pivot.userData.corner = corner;
  const spin = new THREE.Group();
  spin.name = "wheel-spin-" + corner;
  pivot.add(spin);

  const tyreGeometry = new THREE.CylinderGeometry(radius, radius, width * 0.78, 28, 1);
  tyreGeometry.rotateZ(Math.PI / 2);
  const tyre = new THREE.Mesh(tyreGeometry, materials.tyre);
  tyre.name = "tyre-" + corner;
  tyre.castShadow = true;
  tyre.receiveShadow = true;
  spin.add(tyre);

  const rimWidth = width * 0.18;
  const rimGeometry = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, rimWidth, 20);
  rimGeometry.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeometry, materials.rim);
  rim.name = "wheel-rim-" + corner;
  rim.castShadow = true;
  spin.add(rim);

  const outerRingGeometry = new THREE.TorusGeometry(radius * 0.68, Math.max(width * 0.045, 0.006), 6, 24);
  const leftRing = new THREE.Mesh(outerRingGeometry, materials.rim);
  leftRing.name = "wheel-face-ring-left-" + corner;
  leftRing.rotation.y = Math.PI / 2;
  leftRing.position.x = -width * 0.38;
  spin.add(leftRing);
  const rightRing = leftRing.clone();
  rightRing.name = "wheel-face-ring-right-" + corner;
  rightRing.position.x = width * 0.38;
  spin.add(rightRing);

  const hubGeometry = new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, width * 0.92, 12);
  hubGeometry.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeometry, materials.frame);
  hub.name = "wheel-hub-" + corner;
  spin.add(hub);

  for (let spokeIndex = 0; spokeIndex < 5; spokeIndex += 1) {
    const angle = (spokeIndex / 5) * Math.PI * 2;
    const end = new THREE.Vector3(
      0,
      Math.sin(angle) * radius * 0.56,
      Math.cos(angle) * radius * 0.56,
    );
    addTubeBetween(
      spin,
      "wheel-spoke-" + corner + "-" + spokeIndex,
      new THREE.Vector3(0, 0, 0),
      end,
      0.008,
      materials.frame,
    );
  }
  return { pivot, spin, tyre };
}

function createChassisAndBody(
  root: THREE.Group,
  kart: KartDefinition,
  materials: ReturnType<typeof makeMaterials>,
): THREE.Group {
  const details = new THREE.Group();
  details.name = "kart-chassis-visuals";
  root.add(details);
  const width = kart.chassis.dimensions.widthM;
  const length = kart.chassis.dimensions.lengthM;
  const height = kart.chassis.dimensions.heightM;
  const leftFront = kart.wheels["front-left"].hubPositionLocalM;
  const rightFront = kart.wheels["front-right"].hubPositionLocalM;
  const leftRear = kart.wheels["rear-left"].hubPositionLocalM;
  const rightRear = kart.wheels["rear-right"].hubPositionLocalM;
  const v = (point: { x: number; y: number; z: number }) =>
    new THREE.Vector3(point.x, point.y, point.z);

  addBox(
    details,
    "kart-main-chassis-pan",
    new THREE.Vector3(width * 0.56, 0.055, length * 0.78),
    new THREE.Vector3(0, -0.045, 0.015),
    materials.frame,
  );

  const railX = width * 0.31;
  const railFrontZ = leftFront.z - 0.18;
  const railRearZ = leftRear.z + 0.19;
  for (const side of [-1, 1]) {
    addTubeBetween(
      details,
      "kart-frame-side-rail-" + side,
      new THREE.Vector3(side * railX, -0.105, railFrontZ),
      new THREE.Vector3(side * railX, -0.105, railRearZ),
      0.023,
      materials.frame,
    );
    addTubeBetween(
      details,
      "kart-front-steering-link-" + side,
      new THREE.Vector3(side * railX * 0.78, -0.045, leftFront.z + 0.07),
      new THREE.Vector3(side * Math.abs(leftFront.x) * 0.82, leftFront.y + 0.025, leftFront.z + 0.09),
      0.014,
      materials.frame,
    );
    addTubeBetween(
      details,
      "kart-rear-axle-support-" + side,
      new THREE.Vector3(side * railX, -0.11, leftRear.z - 0.03),
      new THREE.Vector3(side * Math.abs(leftRear.x), leftRear.y + 0.015, leftRear.z),
      0.018,
      materials.frame,
    );
  }
  addTubeBetween(
    details,
    "kart-front-crossmember",
    new THREE.Vector3(-railX, -0.105, railFrontZ),
    new THREE.Vector3(railX, -0.105, railFrontZ),
    0.022,
    materials.frame,
  );
  addTubeBetween(
    details,
    "kart-rear-crossmember",
    new THREE.Vector3(-railX, -0.105, railRearZ),
    new THREE.Vector3(railX, -0.105, railRearZ),
    0.022,
    materials.frame,
  );

  // Front and rear bumpers follow the configured chassis envelope.
  const bumperY = -0.045;
  const bumperHalfWidth = width * 0.47;
  addTubeBetween(
    details,
    "kart-front-bumper",
    new THREE.Vector3(-bumperHalfWidth, bumperY, -length * 0.53),
    new THREE.Vector3(bumperHalfWidth, bumperY, -length * 0.53),
    0.035,
    materials.frame,
  );
  addTubeBetween(
    details,
    "kart-rear-bumper",
    new THREE.Vector3(-bumperHalfWidth, bumperY, length * 0.52),
    new THREE.Vector3(bumperHalfWidth, bumperY, length * 0.52),
    0.035,
    materials.frame,
  );
  for (const side of [-1, 1]) {
    addTubeBetween(
      details,
      "kart-bumper-return-" + side,
      new THREE.Vector3(side * bumperHalfWidth, bumperY, -length * 0.53),
      new THREE.Vector3(side * bumperHalfWidth, bumperY, -length * 0.45),
      0.03,
      materials.frame,
    );
    addTubeBetween(
      details,
      "kart-rear-bumper-return-" + side,
      new THREE.Vector3(side * bumperHalfWidth, bumperY, length * 0.52),
      new THREE.Vector3(side * bumperHalfWidth, bumperY, length * 0.43),
      0.03,
      materials.frame,
    );
  }

  addNoseFairing(details, width * 0.54, length * 0.27, materials.body);
  addBox(
    details,
    "kart-nose-stripe",
    new THREE.Vector3(width * 0.06, 0.008, length * 0.21),
    new THREE.Vector3(0, 0.145, -length * 0.43),
    materials.accent,
  );

  for (const side of [-1, 1]) {
    addBox(
      details,
      "kart-side-pod-" + side,
      new THREE.Vector3(width * 0.27, height * 0.35, length * 0.44),
      new THREE.Vector3(side * width * 0.39, -0.005, 0.015),
      materials.body,
    );
    addBox(
      details,
      "kart-side-pod-inset-" + side,
      new THREE.Vector3(width * 0.04, height * 0.1, length * 0.22),
      new THREE.Vector3(side * width * 0.535, -0.018, 0.015),
      materials.accent,
    );
  }

  // Seat pan and a slightly reclined back shell.
  addBox(
    details,
    "kart-seat-base",
    new THREE.Vector3(width * 0.3, 0.075, length * 0.27),
    new THREE.Vector3(0, 0.055, length * 0.17),
    materials.seat,
  );
  const seatBack = addBox(
    details,
    "kart-seat-back",
    new THREE.Vector3(width * 0.29, height * 0.72, 0.09),
    new THREE.Vector3(0, height * 0.38, length * 0.28),
    materials.seat,
  );
  seatBack.rotation.x = -0.12;

  // Steering column and steering wheel are separate so wheel input animates the rim.
  const steeringWheel = new THREE.Group();
  steeringWheel.name = "kart-steering-wheel";
  steeringWheel.position.set(0, height * 1.18, -length * 0.11);
  const steeringRim = new THREE.Mesh(
    new THREE.TorusGeometry(width * 0.115, 0.018, 8, 28),
    materials.frame,
  );
  steeringRim.name = "steering-wheel-rim";
  steeringWheel.add(steeringRim);
  addTubeBetween(
    steeringWheel,
    "steering-wheel-spoke-centre",
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.095, 0),
    0.012,
    materials.rim,
  );
  addTubeBetween(
    steeringWheel,
    "steering-wheel-spoke-left",
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-width * 0.09, -0.045, 0),
    0.011,
    materials.rim,
  );
  addTubeBetween(
    steeringWheel,
    "steering-wheel-spoke-right",
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(width * 0.09, -0.045, 0),
    0.011,
    materials.rim,
  );
  details.add(steeringWheel);
  addTubeBetween(
    details,
    "kart-steering-column",
    new THREE.Vector3(0, height * 0.35, -length * 0.015),
    steeringWheel.position.clone(),
    0.025,
    materials.frame,
  );

  // Rear axle and engine are visual assemblies only; torque comes exclusively from the simulation.
  addTubeBetween(details, "kart-rear-axle", v(leftRear), v(rightRear), 0.026, materials.rim);
  if (kart.powertrain) {
    addBox(
      details,
      "kart-engine-crankcase",
      new THREE.Vector3(width * 0.25, height * 0.42, length * 0.23),
      new THREE.Vector3(width * 0.2, 0.12, length * 0.43),
      materials.engine,
    );
    addBox(
      details,
      "kart-engine-cylinder",
      new THREE.Vector3(width * 0.16, height * 0.62, length * 0.11),
      new THREE.Vector3(width * 0.2, height * 0.49, length * 0.39),
      materials.engine,
    );
    addTubeBetween(
      details,
      "kart-exhaust",
      new THREE.Vector3(width * 0.31, 0.18, length * 0.35),
      new THREE.Vector3(width * 0.48, 0.25, length * 0.49),
      0.025,
      materials.rim,
    );
  }

  return steeringWheel;
}

/** Procedural kart model with physics-authored wheel poses and spin angles. */
export function createKartRenderer(kart: KartDefinition): KartRenderer {
  const materials = makeMaterials(kart);
  const root = new THREE.Group();
  root.name = "kart-model-" + kart.id;
  root.userData.kartId = kart.id;

  const steeringWheel = createChassisAndBody(root, kart, materials);
  const wheelVisuals = {} as Record<WheelCorner, KartWheelVisual>;
  for (const corner of WHEEL_CORNERS) {
    const definition = kart.wheels[corner];
    const visual = createWheel(
      corner,
      definition.tyre.radiusM,
      definition.tyre.widthM,
      materials,
    );
    wheelVisuals[corner] = visual;
    root.add(visual.pivot);
  }

  let disposed = false;
  return Object.freeze({
    root,
    wheelVisuals: Object.freeze(wheelVisuals),
    steeringWheel,
    update(snapshot: SimulationSnapshot) {
      if (disposed) return;
      const chassisPosition = snapshot.chassisPose.position;
      const chassisRotation = new THREE.Quaternion(
        snapshot.chassisPose.rotation.x,
        snapshot.chassisPose.rotation.y,
        snapshot.chassisPose.rotation.z,
        snapshot.chassisPose.rotation.w,
      );
      const inverseRotation = chassisRotation.clone().invert();
      root.position.set(chassisPosition.x, chassisPosition.y, chassisPosition.z);
      root.quaternion.copy(chassisRotation);
      root.updateMatrixWorld(true);

      steeringWheel.rotation.z = -snapshot.input.steering * 1.18;
      const wheelPoses = snapshot.wheels;
      if (!wheelPoses) return;
      for (const corner of WHEEL_CORNERS) {
        const wheelPose = wheelPoses[corner];
        const wheelWorldPosition = new THREE.Vector3(
          wheelPose.pose.position.x,
          wheelPose.pose.position.y,
          wheelPose.pose.position.z,
        );
        const wheelWorldRotation = new THREE.Quaternion(
          wheelPose.pose.rotation.x,
          wheelPose.pose.rotation.y,
          wheelPose.pose.rotation.z,
          wheelPose.pose.rotation.w,
        );
        const visual = wheelVisuals[corner];
        visual.pivot.position.copy(
          wheelWorldPosition.sub(root.position).applyQuaternion(inverseRotation),
        );
        visual.pivot.quaternion.copy(inverseRotation).multiply(wheelWorldRotation);
        visual.spin.rotation.x = wheelPose.spinAngleRad;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      const ownedMaterials = new Set<THREE.Material>(Object.values(materials));
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry instanceof THREE.BufferGeometry) geometries.add(mesh.geometry);
        const meshMaterials = Array.isArray(mesh.material)
          ? mesh.material
          : mesh.material
            ? [mesh.material]
            : [];
        for (const material of meshMaterials) ownedMaterials.add(material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      ownedMaterials.forEach((material) => material.dispose());
      root.clear();
    },
  });
}
