import { footpaths } from "../valley/paths";
import * as T from "three";
import { elevationAt, fromLocal } from "../ground";
import { Batch, point, TAU } from "../valley/geometry";

const V = T.Vector3;
const boards = 0xaa6335,
  beam = 0x5e3421,
  ivory = 0xffe6ba,
  roof = 0x583f3b,
  steel = 0x536069;
const rock = new T.IcosahedronGeometry(1, 0);

function barn(b: Batch) {
  b.box(0, 2, 0, 9, 4, 6, 0xa73425);
  for (const s of [-1, 1]) {
    b.face(
      0x932c23,
      new V(-4.5, 4, s * 3),
      new V(-3, 6.51, s * 3),
      new V(0, 7.6, s * 3),
      new V(3, 6.51, s * 3),
      new V(4.5, 4, s * 3),
    );
    b.box(s * 3.86, 5.19, 0, 3.33, 0.19, 7.08, roof, -s * 1.03);
    b.box(s * 1.56, 7.15, 0, 3.43, 0.22, 7.08, roof, -s * 0.35);
    b.box(s * 3.86, 5.19, 3.56, 3.47, 0.16, 0.17, ivory, -s * 1.03);
    b.box(s * 1.56, 7.15, 3.56, 3.46, 0.16, 0.17, ivory, -s * 0.35);
    b.box(s * 4.44, 2.1, 3.06, 0.22, 4.2, 0.23, ivory);
    b.box(s * 1.9, 1.92, 3.22, 0.19, 3.94, 0.17, ivory);
    b.box(s * 3.16, 2.49, 3.06, 1.31, 1.16, 0.19, 0x231d28);
    b.box(s * 3.16, 2.49, 3.22, 0.075, 1.26, 0.08, ivory);
    b.box(s * 3.16, 2.49, 3.22, 1.41, 0.071, 0.08, ivory);
    b.box(0, 1.94, 3.25, 5.3, 0.14, 0.12, ivory, s * 0.79);
    for (let i = 0; i < 5; i++) {
      b.box(s * (2.14 + i * 0.51), 2, 3.04, 0.061, 4, 0.075, 0xb84729);
      b.box(s * 4.51, 2, i * 1.24 - 2.44, 0.15, 4, 0.13, boards);
    }
    for (let i = 0; i < 3; i++)
      b.box(s * 4.58, 2.51, i * 1.77 - 1.74, 0.19, 0.95, 1.08, 0x241d24);
  }
  b.box(0, 1.91, 3.1, 3.74, 3.82, 0.21, 0x84311d);
  b.box(0, 1.91, 3.2, 0.1, 3.82, 0.18, ivory);
  b.box(0, 4.1, 3.05, 9.3, 0.22, 0.21, ivory);
  b.box(0, 5.66, 3.05, 1.83, 1.82, 0.27, ivory);
  b.box(0, 5.66, 3.2, 1.58, 1.57, 0.14, 0x231d28);
  b.box(0, 5.66, 3.3, 0.09, 1.65, 0.09, ivory);
  b.box(0, 5.66, 3.3, 1.65, 0.09, 0.09, ivory);
  for (let i = 0; i < 3; i++) {
    const x = 5.81 + (i % 2) * 2.1,
      y = 0.62 + Math.floor(i / 2) * 1.23;
    b.box(x, y, 2, 2, 1.2, 1.74, 0xe6a43d);
    for (const s of [-1, 1]) b.box(x + s * 0.58, y, 2, 0.079, 1.24, 1.78, beam);
  }
}

function tower(b: Batch, height: number, width: number) {
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const anchor = (i: number, s: number) =>
        new V(
          s * x * width * (1.16 - 0.095 * i),
          (height * i) / 4,
          z * width * (1.16 - 0.095 * i),
        );
      b.beam(anchor(0, 1), anchor(4, 1), 0.23, beam, false);
      for (let i = 0; i < 4; i++) {
        b.beam(anchor(i, 1), anchor(i, -1), 0.11, boards, false);
        b.beam(anchor(i, 1), anchor(i + 1, -1), 0.08, beam, false);
      }
    }
}

function tank(b: Batch) {
  tower(b, 6.32, 1.12);
  b.box(0, 6.36, 0, 4, 0.19, 4, beam);
  b.piece(
    new T.CylinderGeometry(1.63, 1.64, 3.55, 24),
    new V(0, 8.1, 0),
    new V(1, 1, 1),
    boards,
  );
  const hoop = new T.CylinderGeometry(1.68, 1.68, 0.145, 24);
  for (let i = 0; i < 4; i++)
    b.piece(hoop, new V(0, 6.71 + i * 0.98, 0), new V(1, 1, 1), steel);
  b.piece(
    new T.ConeGeometry(1.98, 1.13, 18),
    new V(0, 10.4, 0),
    new V(1, 1, 1),
    0x782d25,
  );
  for (const s of [-1, 1]) b.box(s * 0.36, 3.62, 2.02, 0.08, 7.3, 0.08, steel);
  for (let i = 0; i < 18; i++)
    b.box(0, 0.37 * i + 0.13, 2.02, 0.81, 0.063, 0.071, steel);
}

function windmill(scene: T.Scene, angle: number, r: number) {
  const b = new Batch();
  const base = point(angle, r);
  b.at(base, -angle);
  tower(b, 9.22, 0.63);
  b.box(0, 9.2, 0, 1.49, 0.37, 1.45, beam);
  b.box(0, 9.75, -1.47, 0.12, 0.19, 4.79, steel);
  b.box(0, 9.9, -3.22, 0.1, 1.42, 1.36, 0xb23820);
  scene.add(b.mesh());
  const rotor = new Batch();
  const blade = (a: number, radius: number, offset: number) =>
    new V(radius * Math.sin(a), radius * Math.cos(a), offset);
  for (let i = 0; i < 16; i++) {
    const a = (TAU * i) / 16;
    rotor.face(
      i % 4 ? 0xbbc5c6 : 0xd54d2d,
      blade(a - 0.12, 1.21, 0.13),
      blade(a - 0.16, 2.87, 0.18),
      blade(a + 0.147, 2.87, -0.1),
      blade(a + 0.11, 1.21, -0.08),
    );
    rotor.beam(
      blade(a - 0.16, 2.87, 0.18),
      blade(a + 0.24, 2.87, 0.18),
      0.037,
      steel,
    );
    rotor.beam(new V(), blade(a, 1.34, 0), 0.067, steel);
  }
  rotor.ball(new V(), 0.53, 0x912a1d);
  const spin = rotor.mesh();
  spin.position.copy(point(angle, r - 0.96, 9.74));
  scene.add(spin);
  return (time: number) => spin.rotation.set(0, -angle, -time * 0.86, "YXZ");
}

function saguaro(b: Batch, random: () => number) {
  const h = 3 + random() * 1.5;
  const green = 0x387652;
  b.beam(new V(), new V(0, h, 0), 0.235, green);
  b.ball(new V(0, h, 0), 0.431, green);
  for (let j = 0; j < 5; j++) {
    const rib = point((j * TAU) / 5, 0.205);
    b.beam(rib, rib.clone().setY(h), 0.034, 0x719649);
  }
  for (const s of [-1, 1]) {
    const y = h * (0.26 + random() * 0.29);
    const top = new V(s * 0.78, y + 0.74 + random() * 0.8, 0);
    const trail = [
      new V(0, y, 0),
      new V(s * 0.56, y, 0),
      new V(s * 0.78, y + 0.29, 0),
      top,
    ];
    for (let i = 1; i < trail.length; i++) {
      b.beam(trail[i - 1], trail[i], 0.17, green);
      b.ball(trail[i], 0.337, green);
    }
    if (random() < 0.66)
      b.ball(top.clone().add(new V(0.06, 0.172, 0.03)), 0.201, 0xfc4931);
  }
}

function scrub(scene: T.Scene, r: number, random: () => number) {
  const plants = new Batch();
  for (let i = 0; i < 78; i++) {
    const a = random() * TAU;
    plants.at(point(a, r + 4.4 + random() * 8.6), -a, 0.55 + random() * 0.79);
    saguaro(plants, random);
  }
  const growth = plants.mesh();
  growth.castShadow = true;
  scene.add(growth);
  const litter = new Batch();
  for (let i = 0; i < 1110; i++) {
    const dist =
      random() < 0.49 ? Math.sqrt(random()) * r : r + 1.5 + random() * 12;
    const origin = point(random() * TAU, dist);
    origin.y = elevationAt(3, origin.x, origin.z) - 0.027;
    if (footpaths(3).at(origin.x, origin.z) > 0.3) continue;
    const size = (dist < r ? 0.35 : 1.75) * (0.31 + random());
    litter.at(origin, random() * TAU, size);
    if (i % 3) {
      litter.piece(
        rock,
        new V(),
        new V(0.33, 0.19, 0.26),
        [0x8c4d36, 0xb47448, 0xb45426][i % 3],
      );
      continue;
    }
    for (let j = 0; j < 17; j++) {
      const a = TAU * random();
      const cut = point(a, 0.091, 0.14);
      const tip = point(a, 0.26 + random() * 0.31, 0.18 + random() * 0.46);
      const edge = point(a + TAU * 0.25, 0.052);
      litter.face(
        j % 2 ? 0xa4a456 : 0xc9a351,
        new V(),
        cut.clone().add(edge),
        tip,
        cut.clone().sub(edge),
      );
    }
  }
  scene.add(litter.mesh());
}

function tumbleweeds(scene: T.Scene, radius: number, random: () => number) {
  const branches: number[] = [];
  for (let i = 0; i < 44; i++) {
    const turn = new T.Quaternion().setFromEuler(
      new T.Euler(random() * TAU, random() * TAU, random() * TAU),
    );
    let p = new V();
    for (let j = 0; j < 9; j++) {
      const q = point(
        0.29 * j,
        0.04 * j + random() * 0.096,
        random() * 0.11,
      ).applyQuaternion(turn);
      branches.push(p.x, p.y, p.z, q.x, q.y, q.z);
      const twig = q.clone().multiplyScalar(1.24);
      twig.x += 0.053;
      branches.push(q.x, q.y, q.z, twig.x, twig.y, twig.z);
      p = q;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(branches, 3));
  const bunch = new T.LineSegments(
    geometry,
    new T.LineBasicMaterial({ color: 0x743c1f }),
  );
  const moving = Array.from({ length: 5 }, () => bunch.clone());
  scene.add(...moving);
  const axis = fromLocal(3, 1, 0);
  const rotation = new V(axis.z, 0, -axis.x);
  return (time: number) => {
    for (let i = 0; i < moving.length; i++) {
      const travel = time * (2.1 + 0.23 * i) + i * 21;
      const along = (travel % (radius * 2.35)) - radius * 1.175;
      const at = fromLocal(
        3,
        along,
        (-1) ** i * (4.7 + 9.2 * i) + Math.sin(travel * 0.36),
      );
      const clump = moving[i];
      clump.position.set(
        at.x,
        elevationAt(3, at.x, at.z) +
          0.394 +
          0.093 * Math.abs(Math.sin(travel * 1.3)),
        at.z,
      );
      clump.scale.setScalar(
        1 -
          T.MathUtils.smoothstep(
            Math.hypot(at.x, at.z),
            radius + 0.4,
            radius + 4,
          ),
      );
      clump.quaternion.setFromAxisAngle(rotation, travel / 0.395);
    }
  };
}

export function ranch(scene: T.Scene, radius: number, random: () => number) {
  const buildings = new Batch();
  for (const a of [-0.76, 1.15, 3.28, 4.52]) {
    buildings.at(point(a, radius + 12), -a);
    barn(buildings);
    buildings.at(point(a + 0.275, radius + 11), -a - 0.16);
    tank(buildings);
  }
  const posts = Math.ceil((TAU * (radius + 4.53)) / 2.49);
  for (let i = 0; i < posts; i++) {
    if (i % 19 < 4) continue;
    const a = (TAU * i) / posts,
      d = radius + 4.53;
    buildings.at(point(a, d), -a);
    buildings.box(0, 0.653, 0, 0.149, 1.32, 0.151, beam);
    for (const y of [0.48, 1.01])
      buildings.box(1.24, y, 0.035, 2.56, 0.142, 0.08, boards);
  }
  const homes = buildings.mesh();
  homes.castShadow = homes.receiveShadow = true;
  scene.add(homes);
  const west = windmill(scene, 0.43, radius + 8.8);
  const east = windmill(scene, 2.63, radius + 9);
  scrub(scene, radius, random);
  const roll = tumbleweeds(scene, radius, random);
  return (time: number) => {
    west(time);
    east(time + 0.92);
    roll(time);
  };
}
