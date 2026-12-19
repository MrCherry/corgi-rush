import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { elevationAt } from "../ground";
import { rockHull, type Tree } from "../groves";
import { Batch } from "../valley/geometry";

const V = THREE.Vector3;
const casing = new THREE.CylinderGeometry(1, 1, 1, 9);
const panel = new THREE.BoxGeometry();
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
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      const cell = new V((i - 2.5) * 0.7, (j - 1) * 0.71, 0.077)
        .multiplyScalar(scale)
        .applyQuaternion(pitch)
        .add(center);
      b.piece(
        panel,
        cell,
        new V(0.665, 0.67, 0.05).multiplyScalar(scale),
        (i + j) % 3 ? 0x21317b : 0x354da1,
        pitch,
      );
    }
  }
}

function addRelay(b: Batch, top: number) {
  b.beam(new V(0, top, 0), new V(0, top + 1.55, 0), 0.065, graphite);
  for (const s of [-1, 1]) {
    b.box(s * 0.39, top + 0.57, 0, 0.8, 0.11, 0.11, graphite);
    b.box(s * 0.74, top + 0.64, 0, 0.29, 1.21, 0.19, white, s * 0.11);
    b.box(s * 0.74, top + 0.64, 0.1, 0.19, 1, 0.04, 0x617489, s * 0.11);
  }
  b.ball(new V(0, top + 1.55, 0), 0.25, 0xff4631);
}

function addMast(b: Batch, tree: Tree) {
  const top = tree.height * 0.68 - 0.25;
  const r = tree.r;
  b.piece(casing, new V(0, top / 2 - 0.15, 0), new V(r, top + 0.3, r), white);
  for (const y of [0.19, 1.28, top - 0.22]) {
    b.piece(
      casing,
      new V(0, y, 0),
      new V(r * 1.04, 0.32, r * 1.04),
      y === 1.28 ? 0xf57b26 : graphite,
    );
  }
  if (tree.kind === "birch") return addRelay(b, top);
  b.beam(new V(0, top, 0), new V(0, top + 0.85, 0), 0.09, graphite);
  addArray(b, top + 0.85, 0.72);
}

function addBoulder(b: Batch, tree: Tree) {
  const points = rockHull(tree);
  const hull = new ConvexGeometry(
    Array.from({ length: points.length / 3 }, (_, i) =>
      new V().fromArray(points, i * 3),
    ),
  );
  const { position, normal } = hull.attributes;
  const tone = Math.sin(tree.x + tree.z) > 0 ? 0x69667a : 0x494e60;
  for (let i = 0; i < position.count; i += 3) {
    const tint = normal.getY(i) > 0.78 ? 0x999aae : tone;
    b.face(
      tint,
      ...[0, 1, 2].map((j) => new V().fromBufferAttribute(position, i + j)),
    );
  }
  hull.dispose();
}

export function addEquipment(scene: THREE.Scene, trees: Tree[]) {
  const tiles = new Map<string, Batch>();
  for (const tree of trees) {
    const { x, z, kind } = tree;
    const key = Math.floor(x / 96) + "," + Math.floor(z / 96);
    const b = tiles.get(key) ?? new Batch();
    tiles.set(key, b);
    const yaw = kind === "rock" ? 0 : kind === "pine" ? -1.13 : x + z;
    b.at(new V(x, elevationAt(5, x, z), z), yaw);
    if (kind === "rock") addBoulder(b, tree);
    else addMast(b, tree);
  }
  for (const b of tiles.values()) {
    const mesh = b.mesh();
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
