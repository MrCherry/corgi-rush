import { footpaths } from "../valley/paths";
import { cabanas } from "./cabanas";
import * as THREE from "three";
import { elevationAt } from "../ground";
import type { Tree } from "../groves";
import { Batch, point, TAU } from "../valley/geometry";
import { makeHorizon } from "./horizon";

type Random = () => number;
const V = THREE.Vector3;
const white = 0xfff8df;
const trim = 0xe6b880;
const colors = [0xd04c36, 0xe7ab3d, 0x188699, 0xd98883, 0x356490];

function umbrella(batch: Batch, color: number) {
  batch.beam(new V(0, -0.08, 0), new V(0, 3.32, 0), 0.064, 0xecc78d);
  batch.ball(new V(0, 3.33, 0), 0.16, white);
  const sections = 12;
  for (let i = 0; i < sections; i++) {
    const angle = (i * TAU) / sections;
    const fabric = i % 2 ? color : white;
    const vertex = (t: number, k: number) => {
      const bulge = Math.sin(t * Math.PI);
      return point(
        angle + (t * TAU) / sections,
        k * (1.91 + 0.049 * bulge),
        3.29 - 0.4 * k - 0.51 * k * k + 0.074 * bulge * k,
      );
    };
    batch.beam(new V(0, 2.14, 0), vertex(0, 0.59), 0.022, trim);
    batch.beam(vertex(0, 0.05), vertex(0, 0.61), 0.02, trim);
    batch.beam(vertex(0, 0.61), vertex(0, 1), 0.019, trim);
    for (let j = 0; j < 4; j++) {
      const u = j / 4,
        v = (j + 1) / 4;
      for (let k = 0; k < 3; k++) {
        const a = vertex(u, k / 3),
          b = vertex(v, k / 3),
          c = vertex(v, (k + 1) / 3),
          d = vertex(u, (k + 1) / 3);
        if (k === 0) batch.face(fabric, a, c, d);
        else batch.face(fabric, a, b, c, d);
      }
      const e = vertex(u, 1),
        f = vertex(v, 1);
      batch.face(
        fabric,
        e,
        f,
        f.clone().add(new V(0, -0.077 - 0.22 * Math.sin(v * Math.PI), 0)),
        e.clone().add(new V(0, -0.077 - 0.22 * Math.sin(u * Math.PI), 0)),
      );
    }
  }
}

function chair(batch: Batch, x: number, color: number) {
  const fabric = (n: number, v: number) =>
    new V(x - 0.45 + n * 0.1, 0.34 + 0.94 * v * v, 0.59 - 1.33 * v);
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 6; j++) {
      batch.face(
        i % 2 ? color : white,
        fabric(i, j / 6),
        fabric(i + 1, j / 6),
        fabric(i + 1, (j + 1) / 6),
        fabric(i, (j + 1) / 6),
      );
    }
  }
  for (const s of [-1, 1]) {
    const side = x + s * 0.48;
    batch.beam(new V(side, 0, 0.51), new V(side, 1.31, -0.74), 0.045, trim);
    batch.beam(new V(side, 0, -0.62), new V(side, 0.34, 0.61), 0.044, trim);
    batch.beam(new V(side, 0.48, -0.78), new V(side, 0.65, 0.38), 0.044, trim);
    batch.beam(new V(side, 0.27, 0.39), new V(side, 0.65, 0.27), 0.029, trim);
  }
  for (const j of [0, 1]) batch.beam(fabric(0, j), fabric(9, j), 0.047, trim);
}

function star(batch: Batch, random: Random) {
  const size = 0.072 + random() * 0.14,
    color = random() < 0.5 ? 0xff8353 : 0xf06152;
  const mid = new V(0, size * 0.23, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5,
      p = point(a - 0.62, size * 0.34, 0.006),
      q = point(a + 0.62, size * 0.34, 0.006);
    const tip = point(a, size, 0.006);
    batch.face(color, mid, p, tip);
    batch.face(color, mid, q, tip);
  }
}

function arrangeLoungers(furniture: Batch, radius: number, random: Random) {
  const palms: Tree[] = [];
  const beaches = [-0.06, 0.53, 1, 1.57, 2.52, 3.21, 3.81, 4.59, 4.93, 5.62];
  for (const [i, center] of beaches.entries()) {
    for (let j = 0; j < 4; j++) {
      const angle = center + (j % 2 ? 1 : -1) * (0.059 + (j >> 1) * 0.025);
      const p = point(angle, radius + 2.17 + random() * 1.25);
      palms.push({
        kind: "pine",
        x: p.x,
        z: p.z,
        r: 0.21 + random() * 0.13,
        height: 5.8 + random() * 3.26,
      });
    }

    const color = colors[i % colors.length];
    const count = 2 + (i % 2);
    for (let j = 0; j < count; j++) {
      const angle = center + 0.031 * (j - 0.5 * (count - 1));
      const anchor = point(angle, radius + 4.77 + random() * 0.37);
      furniture.at(anchor, Math.PI - angle + (random() - 0.5) * 0.24);
      umbrella(furniture, color);
      chair(furniture, -0.91, color);
      chair(furniture, 0.91, color);
      furniture.box(-2, 0.008, 0.69, 0.89, 0.013, 1.8, 0x2fbebc);
      for (const z of [-0.08, 0.04, 1.35, 1.47])
        furniture.box(-2, 0.018, z, 0.89, 0.004, 0.046, white);
    }
  }
  return palms;
}

function scatterShells(scene: THREE.Scene, radius: number, random: Random) {
  const sand = new Batch();
  const pebble = new THREE.OctahedronGeometry(1);
  for (let i = 0; i < 685; i++) {
    const angle = random() * TAU;
    const r = radius + 4.4 - random() ** 1.45 * 23;
    const at = point(angle, r);
    if (footpaths(1).at(at.x, at.z) > 0.3) continue;
    sand.at(at, angle);
    if (i % 8 === 0) star(sand, random);
    else {
      const color = i % 3 ? 0xe5bc91 : 0xfff0cf;
      for (let j = 0; j < 4; j++) {
        const origin = point(random() * TAU, random() * 0.34, -0.014);
        const size = 0.018 + random() ** 2 * 0.033;
        sand.piece(pebble, origin, new V(size * 1.1, size * 0.83, size), color);
      }
    }
  }
  pebble.dispose();

  const shells = sand.mesh();
  const vertices = shells.geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const ground = elevationAt(1, vertices.getX(i), vertices.getZ(i));
    vertices.setY(i, vertices.getY(i) + ground);
  }
  shells.geometry.computeVertexNormals();
  shells.receiveShadow = true;
  scene.add(shells);
}

export function makeResort(
  scene: THREE.Scene,
  radius: number,
  random: Random,
  boats: THREE.Vector3[],
) {
  const furniture = new Batch();
  const palms = arrangeLoungers(furniture, radius, random);
  cabanas(furniture, radius);
  const mesh = furniture.mesh();
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  scatterShells(scene, radius, random);
  return { palms, animate: makeHorizon(scene, random, boats, radius) };
}
