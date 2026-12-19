import * as THREE from "three";
import { addBasalt } from "./boulders";
import { elevationAt } from "../ground";
import type { Tree } from "../groves";
import { Batch, TAU } from "../valley/geometry";

const V = THREE.Vector3;
const casing = new THREE.CylinderGeometry(1, 1, 1, 9);
const panel = new THREE.BoxGeometry();
const cell = new THREE.PlaneGeometry();
const sphere = new THREE.SphereGeometry(1, 12, 8);
const warning = 0xff7626;
const blue = new THREE.Color(0.15, 2.1, 3.8);
const ember = new THREE.Color(4, 0.48, 0.12);
const pitch = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), -0.62);
const white = 0xe7eeff,
  graphite = 0x30374c;

export function addArray(b: Batch, height: number, scale: number) {
  const center = new V(0, height, 0);
  b.piece(
    panel,
    center,
    new V(4.3, 2.25, 0.12).multiplyScalar(scale),
    white,
    pitch,
  );
  for (const x of [-1.62, -0.54, 0.54, 1.62]) {
    const rib = new V(x, 0, -0.091)
      .multiplyScalar(scale)
      .applyQuaternion(pitch)
      .add(center);
    b.piece(
      panel,
      rib,
      new V(0.127, 2.18, 0.089).multiplyScalar(scale),
      graphite,
      pitch,
    );
  }

  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      const offset = new V((i - 2.5) * 0.7, (j - 1) * 0.71, 0.077)
        .multiplyScalar(scale)
        .applyQuaternion(pitch)
        .add(center);
      b.piece(
        cell,
        offset,
        new V(0.665, 0.67, 1).multiplyScalar(scale),
        (i + j) % 3 ? 0x21317b : 0x354da1,
        pitch,
      );
    }
  }
}

function addRelay(b: Batch, lamp: Batch, top: number) {
  b.beam(new V(0, top, 0), new V(0, top + 1.55, 0), 0.065, graphite);
  for (const s of [-1, 1]) {
    b.box(s * 0.39, top + 0.57, 0, 0.8, 0.11, 0.11, graphite);
    b.box(s * 0.74, top + 0.64, 0, 0.29, 1.21, 0.19, white, s * 0.11);
    b.box(s * 0.74, top + 0.64, 0.1, 0.19, 1, 0.04, 0x617489, s * 0.11);
  }
  lamp.piece(casing, new V(0, top + 1.55, 0), new V(0.135, 0.23, 0.135), ember);
}

function addRadar(b: Batch, lamp: Batch, top: number, r: number) {
  const width = 1.02 + r;
  b.piece(casing, new V(0, top, 0), new V(width, 0.73, width), graphite);
  b.piece(sphere, new V(0, top + 0.33, 0), new V(width, width, width), white);
  lamp.piece(
    casing,
    new V(0, top + 0.17, 0),
    new V(width + 0.014, 0.107, width + 0.014),
    blue,
  );
  for (const side of [-1, 1]) {
    b.beam(
      new V(0, top - 1.6, 0),
      new V(side * 0.88, top - 0.33, 0),
      0.124,
      warning,
    );
  }
}

export function addReceiver(b: Batch, lamp: Batch, top: number, scale = 1) {
  const shape = new V(0.84, 0.72, 0.24).normalize();
  const transverse = new V(0, 0, 1).cross(shape).normalize();
  const across = transverse.clone().cross(shape);
  const base = new V(0, top + 0.27 * scale, 0);
  const feed = base.clone().addScaledVector(shape, 1.58 * scale);
  const surface = (a: number, r: number) =>
    base
      .clone()
      .addScaledVector(transverse, r * Math.cos(a) * scale)
      .addScaledVector(across, r * Math.sin(a) * scale)
      .addScaledVector(shape, 0.21 * r * r * scale);

  const segments = scale > 1 ? 28 : 16;
  for (let i = 0; i < segments; i++) {
    const a = (TAU * i) / segments,
      next = (TAU * (i + 1)) / segments;
    const edge = surface(a, 1.51),
      tip = surface(next, 1.51);
    const inner = surface(a, 0.77),
      end = surface(next, 0.77);
    const tint = i % 2 ? white : 0xb9c8dc;
    b.face(tint, base, inner, end);
    b.face(tint, inner, edge, tip, end);
    b.beam(edge, tip, 0.04 * scale, graphite);
    if (i % (segments / 4) === 0) b.beam(edge, feed, 0.037 * scale, warning);
  }

  b.piece(
    casing,
    base,
    new V(0.37, 0.73, 0.37).multiplyScalar(scale),
    graphite,
  );
  lamp.piece(
    casing,
    feed,
    new V(0.115, 0.19, 0.115).multiplyScalar(scale),
    scale > 1 ? blue : ember,
  );
}

function fitConduits(b: Batch, lamp: Batch, top: number, r: number) {
  const high = top - 0.85;
  b.piece(casing, new V(0, high, 0), new V(r + 0.06, 0.49, r + 0.06), graphite);
  lamp.piece(
    casing,
    new V(0, high, 0),
    new V(r + 0.074, 0.076, r + 0.074),
    blue,
  );

  for (const s of [-1, 1]) {
    const x = s * r;
    b.beam(new V(x, 1.16, 0), new V(x, high, 0), 0.067, graphite);
    b.beam(new V(x, 0.15, 0), new V(x, 1.28, 0), 0.079, 0x8497a4);
  }
  for (const y of [2.28, top * 0.71]) {
    b.piece(
      casing,
      new V(0, y, 0),
      new V(r + 0.047, 0.103, r + 0.047),
      0x6a7990,
    );
  }
}

function addMast(b: Batch, lamp: Batch, tree: Tree) {
  const top = tree.height * 0.68 - 0.25;
  const r = tree.r;
  const shell = tree.kind === "birch" ? 0x9caec2 : 0xb8c6ce;
  b.piece(casing, new V(0, top / 2 - 0.15, 0), new V(r, top + 0.3, r), shell);
  b.piece(
    casing,
    new V(0, 0.35, 0),
    new V(r + 0.083, 1.15, r + 0.083),
    graphite,
  );

  for (const y of [0.83, 1.16, top - 0.27]) {
    b.piece(casing, new V(0, y, 0), new V(r + 0.1, 0.162, r + 0.1), warning);
  }
  lamp.piece(
    casing,
    new V(0, 1.01, 0),
    new V(r + 0.014, 0.094, r + 0.014),
    blue,
  );
  b.box(0, 1.78, r, 0.27, 0.68, 0.114, graphite);
  b.box(0, 1.81, r + 0.061, 0.18, 0.47, 0.02, 0x57b8d7);

  fitConduits(b, lamp, top, r);

  if (tree.kind === "birch") {
    if (Math.cos(tree.x + tree.z) < -0.16) return addRadar(b, lamp, top, r);
    return addRelay(b, lamp, top);
  }
  if (Math.sin(tree.x * 4 + tree.z) > 0.41) return addReceiver(b, lamp, top);
  b.beam(new V(0, top, 0), new V(0, top + 0.85, 0), 0.09, graphite);
  for (const side of [-1, 1])
    b.beam(
      new V(0, top - 0.65, 0),
      new V(side * 1.26, top + 0.85, 0),
      0.073,
      graphite,
    );
  addArray(b, top + 0.85, 0.76);
}

export function addEquipment(
  scene: THREE.Scene,
  trees: Tree[],
  map?: THREE.Texture,
) {
  addBasalt(scene, trees, map);
  const tiles = new Map<string, Batch>();
  const lights = new Batch();
  for (const tree of trees) {
    const { x, z, kind } = tree;
    if (kind === "rock") continue;
    const key = Math.floor(x / 96) + "," + Math.floor(z / 96);
    const b = tiles.get(key) ?? new Batch();
    tiles.set(key, b);
    const yaw = kind === "pine" ? -1.13 : x + z;
    const base = new V(x, elevationAt(5, x, z), z);
    b.at(base, yaw);
    lights.at(base, yaw);
    addMast(b, lights, tree);
  }

  if (!tiles.size) return;
  const shell = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 0.47,
    metalness: 0.28,
    vertexColors: true,
  });
  for (const b of tiles.values()) {
    const mesh = new THREE.Mesh(b.geometry(), shell);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  scene.add(
    new THREE.Mesh(
      lights.geometry(),
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    ),
  );
}
