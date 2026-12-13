import * as THREE from "three";
import { Batch, point } from "../valley/geometry";

const V = THREE.Vector3;
const white = 0xfffae9;

function surfboard(batch: Batch, x: number, tint: number, tilt: number) {
  const shape = (y: number, u: number, side: number) => {
    const width =
      Math.sqrt(Math.max(0, 1 - (y * 2 - 1) ** 2)) * (0.44 - y * 0.12);
    return new V(
      x + u * width + tilt * y,
      y * 2.7 - 0.078,
      0.13 - y * 0.3 + side * 0.074 * (1 - u * u) + 0.25 * y ** 5,
    );
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const lo = i / 18,
        hi = (i + 1) / 18;
      for (const [a, b] of [
        [-1, -0.22],
        [-0.22, 0.22],
        [0.22, 1],
      ]) {
        let color = a === -0.22 ? white : tint;
        if (i === 2 || i === 4 || i === 13)
          color = color === tint ? white : tint;
        const p = shape(lo, a, s),
          q = shape(lo, b, s),
          r = shape(hi, b, s),
          v = shape(hi, a, s);
        if (i === 0) batch.face(color, p, r, v);
        else if (i === 17) batch.face(color, p, q, r);
        else batch.face(color, p, q, r, v);
      }
    }
  }
}

function hut(batch: Batch) {
  const teal = 0x00a7bb,
    red = 0xf35235,
    wood = 0xbe8a52;
  for (const s of [-1, 1]) {
    for (const z of [-1, 1]) {
      batch.beam(
        new V(s * 1.35, -0.18, z * 1.18),
        new V(s * 1.16, 1.52, z * 1.04),
        0.17,
        wood,
        false,
      );
      batch.beam(
        new V(s * 1.25, 1.45, z * 1.08),
        new V(s * 1.25, 3.54, z * 1.08),
        0.082,
        white,
        false,
      );
    }
    batch.beam(
      new V(s * 1.35, 0.16, -1.2),
      new V(-s * 1.17, 1.47, -1.2),
      0.12,
      wood,
      false,
    );
    batch.box(s * 1.25, 2.1, 0, 0.1, 0.76, 2.22, teal);
    batch.box(s * 1.25, 2.53, 0, 0.146, 0.1, 2.31, white);
    batch.beam(
      new V(s * 0.46, -0.08, 1.99),
      new V(s * 0.46, 1.59, 1.1),
      0.093,
      wood,
      false,
    );
  }
  for (let i = 0; i < 6; i++)
    batch.box(0, 0.15 + i * 0.244, 1.88 - i * 0.128, 1.07, 0.083, 0.237, white);
  batch.box(0, 1.58, 0, 3.06, 0.22, 2.57, wood);
  batch.box(0, 1.74, 0, 3.09, 0.1, 2.63, white);
  batch.box(0, 2.1, -1.04, 2.44, 0.76, 0.1, teal);
  batch.box(0, 2.53, -1.04, 2.45, 0.08, 0.14, white);
  for (const s of [-1, 1]) {
    batch.box(0.91 * s, 2.1, 1.04, 0.78, 0.76, 0.1, teal);
    batch.box(0.91 * s, 2.53, 1.04, 0.78, 0.08, 0.14, white);
    batch.box(0.84 * s, 3.67, 0, 1.83, 0.136, 3.05, red, -s * 0.29);
    batch.box(0.84 * s, 3.56, 0, 1.85, 0.103, 3.09, white, -s * 0.29);
  }
  batch.beam(new V(-1.41, 3.41, 0), new V(-1.41, 5.19, 0), 0.044, white);
  batch.face(
    0xffc12e,
    new V(-1.41, 5.18, 0),
    new V(-2.87, 4.91, 0.35),
    new V(-1.41, 4.66, 0),
  );
  const ring = new THREE.TorusGeometry(0.316, 0.078, 6, 24);
  batch.piece(ring, new V(0.94, 2.12, 1.178), new V(1, 1, 1), red);
  ring.dispose();
}

export function cabanas(batch: Batch, radius: number) {
  for (const a of [-0.205, 1.13, 2.72, 4.22, 5.38]) {
    batch.at(point(a, radius + 4.41), -a);
    batch.beam(
      new V(-1.01, 1.35, -0.12),
      new V(1.01, 1.35, -0.12),
      0.061,
      0xb48454,
    );
    for (const s of [-1, 1])
      batch.beam(
        new V(s * 0.93, 0, -0.12),
        new V(s * 0.93, 1.58, -0.12),
        0.058,
        0xb48454,
      );
    surfboard(batch, -0.38, 0xff6929, -0.31);
    surfboard(batch, 0.38, 0x04b3d6, 0.18);
  }
  for (const a of [1.32, 4.39]) {
    batch.at(point(a, radius + 5.33), -a);
    hut(batch);
  }
}
