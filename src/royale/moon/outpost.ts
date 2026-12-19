import { addArray, addReceiver } from "./surface";
import * as THREE from "three";
import { Batch, point, TAU } from "../valley/geometry";

const V = THREE.Vector3;
const frost = 0xe7eeff,
  slate = 0x33394d,
  alloy = 0x8c99ad,
  foil = 0xebb049,
  amber = 0xff7226,
  windowBlue = 0x224778;
const cyan = new THREE.Color(0.14, 2.1, 3.8);
const tangerine = new THREE.Color(3.42, 0.51, 0.099);
const rose = new THREE.Color(3.8, 0.26, 1.26);
const ring = new THREE.CylinderGeometry(1, 1, 1, 20);
const dome = new THREE.SphereGeometry(1, 20, 10);
const up = new V(0, 1, 0);

function tube(
  batch: Batch,
  center: THREE.Vector3,
  r: number,
  height: number,
  color: THREE.ColorRepresentation,
  axis = up,
) {
  batch.piece(
    ring,
    center,
    new V(r, height, r),
    color,
    new THREE.Quaternion().setFromUnitVectors(up, axis),
  );
}

function taper(
  batch: Batch,
  x: number,
  y: number,
  z: number,
  r1: number,
  r2: number,
  h: number,
  color: number,
) {
  const shape = new THREE.CylinderGeometry(r2, r1, h, 18);
  batch.piece(shape, new V(x, y, z), new V(1, 1, 1), color);
  shape.dispose();
}

function rocket(b: Batch, lights: Batch) {
  // A passenger orbiter with round cabin windows and a trussed access gantry.
  tube(b, new V(0, 0.27, 0), 4.82, 0.54, slate);
  tube(b, new V(0, 0.58, 0), 4.76, 0.13, alloy);
  tube(lights, new V(0, 0.67, 0), 4.78, 0.072, cyan);
  tube(b, new V(0, 7.53, 0), 1.71, 10.65, frost);
  tube(b, new V(0, 3.02, 0), 1.74, 1.64, slate);
  tube(b, new V(0, 4.18, 0), 1.73, 0.67, amber);
  tube(b, new V(0, 10.79, 0), 1.74, 1.52, windowBlue);
  taper(b, 0, 14.18, 0, 1.71, 0.89, 2.73, frost);
  taper(b, 0, 16.75, 0, 0.89, 0.036, 2.43, amber);
  for (const height of [5.06, 5.34, 9.78, 11.67, 12.79])
    tube(b, new V(0, height, 0), 1.739, 0.103, alloy);
  for (let i = 0; i < 14; i++) {
    const a = (TAU * i) / 14;
    const front = point(a, 1);
    tube(b, point(a, 1.715, 8.29), 0.35, 0.116, slate, front);
    tube(
      lights,
      point(a, 1.776, 8.29),
      0.267,
      0.039,
      i % 3 ? cyan : tangerine,
      front,
    );
    b.beam(point(a, 1.74, 10.04), point(a, 1.74, 11.48), 0.064, frost);
  }
  for (const s of [-1, 1]) {
    tube(b, new V(s * 2.15, 4.9, 0), 0.74, 6.63, amber);
    taper(b, s * 2.15, 9.1, 0, 0.74, 0.052, 1.8, frost);
    for (const y of [2.4, 6.8])
      tube(b, new V(s * 2.15, y, 0), 0.764, 0.36, frost);
    b.face(
      amber,
      new V(s * 2.4, 5.28, 0),
      new V(s * 4.22, 2.15, 0),
      new V(s * 4.22, 1.27, 0),
      new V(s * 2.4, 1.89, 0),
    );
    taper(b, s * 2.15, 1.15, 0, 0.73, 0.41, 0.83, slate);
  }
  taper(b, 0, 1.41, 0, 1.42, 0.93, 1.62, slate);
  for (const side of [-1, 1]) {
    b.box(4.7 + side * 0.82, 6.68, -1, 0.21, 13.4, 0.84, 0xd54724);
    for (let i = 0; i < 8; i++) {
      const y = i * 1.63;
      b.beam(
        new V(4.7 + side * 0.77, y, -0.55),
        new V(4.7 - side * 0.77, y + 1.63, -0.55),
        0.087,
        frost,
      );
      b.box(4.7, y, -1, 1.79, 0.084, 0.89, amber);
    }
  }
  b.box(3.67, 11.62, -0.48, 4.86, 0.42, 0.98, 0xd54724);
  b.box(4.7, 13.71, -1, 2.38, 0.73, 1.21, frost);
  b.box(4.7, 13.73, -0.37, 2.28, 0.39, 0.09, windowBlue);
  b.beam(new V(5, 14, -1), new V(5, 16.2, -1), 0.063, slate);
  tube(lights, new V(5, 16.21, -1), 0.127, 0.211, rose);
}

function habitat(b: Batch, lights: Batch) {
  const xAxis = new V(1, 0, 0),
    zAxis = new V(0, 0, 1);
  tube(b, new V(0, 2.25, 0), 1.92, 12.14, frost, xAxis);
  for (const x of [-5.91, -3.85, -1.92, 1.92, 3.85, 5.91]) {
    tube(b, new V(x, 2.25, 0), 1.984, 0.19, alloy, xAxis);
    b.box(x, 0.65, 0, 0.24, 1.3, 1.92, slate);
    b.box(x, 0.11, 0, 1, 0.22, 2.31, alloy);
  }
  for (const s of [-1, 1]) {
    tube(b, new V(s * 6.2, 2.25, 0), 1.37, 0.54, slate, xAxis);
    tube(lights, new V(s * 6.5, 2.25, 0), 1.18, 0.041, tangerine, xAxis);
    for (let i = 0; i < 3; i++) {
      const x = s * (i * 1.94 + 1.11);
      tube(b, new V(x, 2.52, 1.88), 0.47, 0.24, slate, zAxis);
      tube(
        lights,
        new V(x, 2.52, 2.015),
        0.362,
        0.037,
        i === 1 ? tangerine : cyan,
        zAxis,
      );
    }
  }
  b.box(0, 1.55, 1.61, 1.39, 3.04, 1.37, amber);
  b.box(0, 1.42, 2.32, 1.03, 2.29, 0.072, slate);
  b.box(0, 1.95, 2.38, 0.79, 0.69, 0.08, windowBlue);
  b.piece(dome, new V(-2.39, 3.84, 0), new V(1.34, 1.32, 1.33), windowBlue);
  tube(b, new V(-2.39, 4.09, 0), 1.39, 0.18, alloy);
  b.box(2.84, 4.33, 0, 2.65, 0.76, 1.26, alloy);
  for (let i = 0; i < 6; i++)
    b.box(1.88 + 0.39 * i, 4.34, 0.66, 0.25, 0.42, 0.11, slate);
  for (const x of [-4.7, 4.7]) {
    b.beam(new V(x, 4, 0), new V(x, 6.65, 0), 0.055, alloy);
    tube(lights, new V(x, 6.73, 0), 0.121, 0.206, rose);
  }
  // The blue photovoltaic cells share one rigid frame.
  for (const side of [-1, 1]) {
    const x = side * 9.21;
    b.beam(new V(x, 0, 0), new V(x, 3.45, 0), 0.153, alloy);
    b.box(x, 3.37, 0, 5.43, 3.02, 0.16, frost);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 4; j++)
        b.box(
          x - 2.21 + i * 0.884,
          2.29 + j * 0.718,
          0.092,
          0.843,
          0.678,
          0.041,
          (i + j) % 3 ? 0x223786 : 0x344bad,
        );
  }
}

function dish(batch: Batch, lights: Batch) {
  tube(batch, new V(0, 0.46, 0), 1.92, 0.93, slate);
  taper(batch, 0, 2.67, 0, 1.28, 0.52, 3.84, frost);
  tube(batch, new V(0, 4.24, 0), 0.79, 0.79, amber);
  addReceiver(batch, lights, 4.33, 2.5);
}

function lander(b: Batch, lights: Batch) {
  taper(b, 0, 1.82, 0, 2.04, 1.72, 1.52, foil);
  tube(b, new V(0, 2.72, 0), 2.01, 0.31, slate);
  taper(b, 0, 3.82, 0, 1.77, 1.37, 1.93, frost);
  taper(b, 0, 5.12, 0, 1.42, 0.85, 0.76, alloy);
  b.box(0, 4.24, 1.27, 2.36, 0.91, 0.71, slate);
  for (const s of [-1, 1]) {
    b.box(s * 0.61, 4.23, 1.64, 0.97, 0.72, 0.08, windowBlue);
    b.beam(new V(s * 1.08, 4.6, 0), new V(s * 1.54, 6.47, 0), 0.04, alloy);
    tube(lights, new V(s * 1.54, 6.47, 0), 0.11, 0.16, rose);
  }
  for (let j = 0; j < 4; j++) {
    const a = (j * TAU) / 4 + Math.PI * 0.25;
    const foot = point(a, 3.68, 0.22);
    b.beam(point(a, 1.8, 2.55), foot, 0.183, foil);
    for (const s of [-1, 1])
      b.beam(point(a + s * 0.37, 2, 1.54), foot, 0.082, frost);
    tube(b, foot, 0.58, 0.4, foil);
    tube(lights, point(a, 1.91, 2.71), 0.232, 0.101, cyan);
  }
  for (const s of [-1, 1])
    b.beam(new V(s * 0.43, 0, 3.38), new V(s * 0.43, 2.91, 1.96), 0.061, alloy);
  for (let i = 0; i < 8; i++)
    b.box(0, i * 0.349, 3.38 - i * 0.17, 0.84, 0.082, 0.14, alloy);
}

function saucer(scene: THREE.Scene, radius: number) {
  const skin = new Batch(),
    light = new Batch();
  skin.piece(dome, new V(0, 0.56, 0), new V(1.8, 1.33, 1.8), 0x38b8c2);
  taper(skin, 0, 0.33, 0, 4.28, 1.61, 0.92, alloy);
  taper(skin, 0, -0.52, 0, 2.32, 4.22, 0.72, slate);
  tube(light, new V(0, -0.14, 0), 4.26, 0.105, cyan);
  tube(light, new V(0, -0.89, 0), 1.93, 0.11, rose);
  for (let i = 0; i < 16; i++)
    tube(
      light,
      point((TAU * i) / 16, 3.54, 0.195),
      0.163,
      0.126,
      i % 2 ? rose : cyan,
    );
  const ship = skin.mesh();
  ship.add(
    new THREE.Mesh(
      light.geometry(),
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    ),
  );
  scene.add(ship);
  return (time: number) => {
    const phase = (time + 8) % 28;
    ship.visible = phase < 15;
    if (!ship.visible) return;
    const s = phase / 15;
    ship.position.copy(
      point(
        s * 3.48 - 1.11 + Math.floor((time + 8) / 28) * 2.12,
        radius + 25,
        21.6 + Math.sin(phase * 1.89) * 1.48,
      ),
    );
    ship.rotation.set(
      0.16 * Math.sin(time),
      time * 2.11,
      -0.23 * Math.cos(time * 0.57),
    );
  };
}

function growBed(b: Batch, random: () => number, kind: number) {
  const leaf = new THREE.IcosahedronGeometry(1, 0);
  for (let i = 0; i < 34; i++) {
    const distance = Math.sqrt(random()) * 3.74;
    const root = point(i * 2.4, distance, 0.83);
    const height = (4.5 - distance) * (0.35 + random() * 0.43);
    const crown = root.clone().add(new V(0, height, 0));
    b.beam(root, crown, 0.054, 0x927039);
    for (let j = 0; j < 5; j++) {
      const angle = (j * TAU) / 5 + i;
      const tip = point(angle, 0.43, -j * 0.076).add(crown);
      const rotation = new THREE.Quaternion().setFromUnitVectors(
        up,
        point(angle, 1, 0.35).normalize(),
      );
      const tint = [0x73c642, 0x29aa81, 0xd7da49][(kind + i + (j % 2)) % 3];
      b.piece(leaf, tip, new V(0.21, 0.66, 0.19), tint, rotation);
    }
    if (i % 3 === kind)
      b.ball(
        crown.add(new V(0, 0.21, 0)),
        0.43,
        kind === 1 ? 0xff6184 : 0xffae24,
      );
  }
  leaf.dispose();
}

function addPod(
  scene: THREE.Scene,
  hull: Batch,
  lamp: Batch,
  origin: THREE.Vector3,
  random: () => number,
  kind: number,
) {
  hull.at(origin);
  lamp.at(origin);
  tube(hull, new V(0, 0.4, 0), 5.18, 0.85, slate);
  tube(lamp, new V(0, 0.53, 0), 5.21, 0.1, cyan);
  tube(hull, new V(0, 0.81, 0), 5.12, 0.15, frost);
  growBed(hull, random, kind);

  addRibs(hull);
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(5, 24, 8, Math.PI / 2, TAU, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x79dfff,
      transparent: true,
      opacity: 0.19,
      roughness: 0.13,
      depthWrite: false,
    }),
  );
  glass.position.copy(origin);
  glass.position.y += 0.87;
  scene.add(glass);
}

function addFuelDepot(hull: Batch, lamp: Batch, angle: number, radius: number) {
  for (const [i, offset] of [-21, -13, 17].entries()) {
    const center = point(angle + offset / (radius + 10), radius + 10);
    hull.at(center, -angle);
    lamp.at(center, -angle);

    const height = 10 + 3 * i;
    const r = 2.2 + i * 0.19;
    tube(hull, new V(0, height * 0.5, 0), r, height, frost);
    hull.piece(dome, new V(0, height, 0), new V(r, 1.53, r), frost);
    tube(hull, new V(0, 0.84, 0), r + 0.38, 1.72, slate);
    tube(hull, new V(0, height * 0.63, 0), r + 0.05, 1.73, amber);
    for (const y of [2.4, height * 0.43, height - 0.41]) {
      tube(hull, new V(0, y, 0), r + 0.08, 0.28, alloy);
    }

    tube(lamp, new V(0, height - 0.41, 0), r + 0.12, 0.14, tangerine);
    tube(hull, new V(0, height + 1.52, 0), 0.48, 0.67, slate);
    tube(lamp, new V(0, height + 1.97, 0), 0.19, 0.25, rose);

    for (const side of [-1, 1])
      tube(
        hull,
        new V(side * 0.48, height * 0.5, r + 0.22),
        0.14,
        height,
        slate,
      );
    for (let j = 0; j < height; j++)
      hull.box(0, j + 0.58, r + 0.28, 1.02, 0.08, 0.08, alloy);
  }
}

function addResearchStations(
  scene: THREE.Scene,
  hull: Batch,
  lamp: Batch,
  radius: number,
  random: () => number,
) {
  for (const [kind, angle] of [0.86, 2.29, 3.83].entries()) {
    for (const offset of [-6.4, 6.4])
      addPod(
        scene,
        hull,
        lamp,
        point(angle + offset / (radius + 8), radius + 8),
        random,
        kind,
      );
    const center = point(angle, radius + 8, 1.56);
    hull.at(center, -angle);
    tube(hull, new V(), 1.1, 4, alloy, new V(1, 0, 0));
    hull.box(0, 0, 1.01, 1.51, 2.48, 0.54, amber);
    hull.box(0, 0, 1.3, 1.13, 2.01, 0.12, windowBlue);
    addSolarField(hull, angle, radius);
  }
}

export function makeOutpost(
  scene: THREE.Scene,
  radius: number,
  random: () => number,
) {
  const hull = new Batch(),
    lamp = new Batch();
  addResearchStations(scene, hull, lamp, radius, random);

  for (const [angle, scale, decorate] of [
    [0.375, 2.03, rocket],
    [-0.752, 1.53, habitat],
    [1.264, 2.19, dish],
    [1.39, 1.3, dish],
    [1.94, 1.81, lander],
    [2.67, 1.78, rocket],
    [3.32, 1.77, habitat],
    [4.23, 1.39, dish],
    [4.36, 2.35, dish],
    [4.49, 1.3, dish],
    [5.17, 1.75, lander],
  ] as const) {
    if (decorate === rocket) addFuelDepot(hull, lamp, angle, radius);
    const origin = point(angle, radius + 11);
    hull.at(origin, -angle, scale);
    lamp.at(origin, -angle, scale);
    decorate(hull, lamp);
  }

  addMarkers(hull, lamp, radius, random);
  const station = new THREE.Mesh(
    hull.geometry(),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.53,
      metalness: 0.18,
    }),
  );
  station.castShadow = station.receiveShadow = true;
  scene.add(
    station,
    new THREE.Mesh(
      lamp.geometry(),
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    ),
  );
  return saucer(scene, radius);
}

function addRibs(hull: Batch) {
  const vertex = (i: number, j: number) =>
    point(
      (i * TAU) / 24,
      5 * Math.cos((j * TAU) / 32),
      0.87 + 5 * Math.sin((j * TAU) / 32),
    );
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 8; j++) {
      if (i % 3 === 0) hull.beam(vertex(i, j), vertex(i, j + 1), 0.059, frost);
      if (j === 2 || j === 5)
        hull.beam(vertex(i, j), vertex(i + 1, j), 0.043, alloy);
    }
  }
  tube(hull, new V(0, 5.86, 0), 0.65, 0.21, frost);
}

function addSolarField(hull: Batch, angle: number, radius: number) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      hull.at(
        point(
          angle + (side * (16 + i * 6)) / (radius + 8),
          radius + 6 + (i % 2) * 4,
        ),
        -1.13,
      );
      tube(hull, new V(0, 1.11, 0), 0.16, 2.3, alloy);
      addArray(hull, 2.35, 1.13);
    }
  }
}

function addMarkers(
  hull: Batch,
  lamp: Batch,
  radius: number,
  random: () => number,
) {
  for (let i = 0; i < 92; i++) {
    const a = (TAU * i) / 92,
      at = point(a, radius + 1.8);
    hull.at(at, -a);
    lamp.at(at, -a);
    hull.box(0, 0.29, 0, 0.32, 0.6, 0.35, slate);
    tube(lamp, new V(0, 0.68, 0), 0.17, 0.23, i % 4 ? cyan : rose);
    if (i % 4 === 0) {
      const h = 3 + random() * 1.53;
      hull.beam(new V(), new V(0, h, 0), 0.044, alloy);
      const fabric = [0xc98b57, 0xe4e4df, 0x86b7c8][i % 3];
      hull.face(
        fabric,
        new V(0, h, 0),
        new V(1.68, h - 0.33, 0.2),
        new V(0, h - 0.89, 0),
      );
    }
  }
}
