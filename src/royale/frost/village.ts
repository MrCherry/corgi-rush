import * as T from "three";
import { Batch, point, TAU } from "../valley/geometry";
import { FairyLights, chimneySmoke, peaks } from "./night";

const V = T.Vector3;
const snow = 0xf8fdff;
const wood = 0x5d3633;
const spectrum = [0xff383a, 0xffcf48, 0x33fdb4, 0x56b6ff, 0xfb51ff];

export function bank(radius: number, x: number, z: number) {
  const edge = Math.hypot(x, z) - radius;
  const u = T.MathUtils.smoothstep(edge, 5, 21);
  const angle = Math.atan2(x, -z);
  const ridge =
    T.MathUtils.smoothstep(edge, 26, 38) *
    (4.15 +
      1.43 * Math.sin(angle * 15) +
      0.85 * Math.cos(angle * 34) +
      0.48 * Math.sin(angle * 57)) *
    (1 - 0.72 * T.MathUtils.smoothstep(Math.cos(angle), 0.63, 1));
  return (
    u *
      (1.9 +
        0.67 * Math.sin(0.28 * x + 0.43 * z) +
        0.61 * Math.cos(0.47 * x - 0.14 * z)) +
    ridge
  );
}

function iceFalls(scene: T.Scene, radius: number, random: () => number) {
  const crag = new Batch();
  const ice = new Batch();
  const icicle = new T.ConeGeometry(1, 1, 7).rotateZ(Math.PI);
  for (const angle of [1.56, 4.02]) {
    const origin = point(angle, radius + 24);
    crag.at(origin, -angle);
    ice.at(origin, -angle);
    const edges = Array.from({ length: 41 }, (_, i) => {
      const x = i - 20;
      const apron = T.MathUtils.smoothstep(Math.abs(x), 10, 20);
      const h =
        (10.5 +
          random() * 0.72 +
          T.MathUtils.smoothstep(Math.abs(x), 3, 9) *
            (3.1 + Math.sin(x * 0.45) * 2.1 + random() * 1.7)) *
        (1 - apron * 0.89);
      const z = Math.abs(x) < 4.5 ? 0 : random() * 2;
      return [
        new V(x, 0, z + 3.91),
        new V(x, h * 0.48, z + 1.2 + random() * 0.6),
        new V(x, h - 0.63, z),
        new V(x, h, z - 0.14),
        new V(x, h - 1, z - 3),
      ];
    });
    for (let i = 0; i < edges.length - 1; i++) {
      const left = edges[i],
        right = edges[i + 1];
      for (let j = 0; j < 4; j++) {
        const c = j < 2 ? (i % 2 ? 0x344c6b : 0x426585) : snow;
        crag.panel(
          c,
          j === 1 ? 0.59 : 1.13,
          left[j],
          right[j],
          right[j + 1],
          left[j + 1],
        );
      }
      if (Math.abs(i - 19.5) > 4.5 && i % 2) {
        const h = 0.63 + random() * 2.38;
        ice.piece(
          icicle,
          left[3].clone().add(new V(0, -h * 0.5, 0.45)),
          new V(0.26, h, 0.32),
          0xa7fbff,
        );
      }
    }

    // Frozen falls fan out at the base. Bright ridges in front of darker
    // channels catch the moonlight from oblique viewing angles.
    const columns = Array.from({ length: 61 }, (_, i) => {
      const x = (i - 30) * 0.146;
      const z = random() * 0.48;
      return [
        new V(x * 1.52, 0, z + 5.66),
        new V(x * 1.1, 4.32, z + 3.43),
        new V(x, 10.43, z + 0.95),
        new V(x, 11.19, -0.46),
      ];
    });
    for (let i = 0; i < columns.length - 1; i++) {
      const left = columns[i],
        right = columns[i + 1];
      for (let j = 0; j < 3; j++) {
        const color = [0x92eefb, 0x66ccfa, 0xbaf8ff, 0x33b8da, 0x88ccff][i % 5];
        ice.panel(
          j === 2 ? snow : color,
          j === 0 ? 0.73 : 1.26,
          left[j],
          right[j],
          right[j + 1],
          left[j + 1],
        );
      }
    }
  }
  const glacier = ice.mesh();
  glacier.material.emissive.setHex(0x085d78);
  scene.add(crag.mesh(), glacier);
}

function cabin(
  b: Batch,
  warm: Batch,
  lights: FairyLights,
  origin: T.Vector3,
  yaw: number,
  paint: number,
) {
  b.at(origin, yaw);
  warm.at(origin, yaw);
  // A steep snow-loaded gable with stained timber, amber glass and a lit ridge.
  for (let i = 0; i < 24; i++) {
    const y = i * 0.27;
    const half = 3.48 * (1 - y / 6.65);
    b.box(0, y, -0.02, half * 2, 0.266, 5.25, i % 2 ? paint : wood);
  }
  for (const s of [-1, 1]) {
    b.box(s * 1.84, 3.28, 0, 0.49, 8.24, 6.6, wood, s * 0.484);
    b.box(s * 2.03, 3.41, 0, 0.38, 8.38, 6.75, snow, s * 0.484);
    for (let i = 0; i < 12; i++) {
      const p = new V(s * (0.19 + i * 0.31), 6.79 - i * 0.586, 3.44)
        .applyAxisAngle(new V(0, 1, 0), yaw)
        .add(origin);
      lights.add(p, 0xffb640, 0.87);
    }
    warm.box(s * 1.6, 1.56, 2.658, 1.16, 1.54, 0.07, 0xffaf52);
    b.box(s * 1.6, 1.56, 2.71, 1.26, 0.084, 0.08, wood);
    b.box(s * 1.6, 1.56, 2.71, 0.08, 1.61, 0.08, wood);
    b.box(s * 1.6, 0.76, 2.76, 1.41, 0.16, 0.29, snow);
  }
  b.box(0, 1.07, 2.69, 1.35, 2.3, 0.15, 0x492433);
  warm.box(0, 1.63, 2.788, 0.87, 0.61, 0.09, 0xffd073);
  b.box(0, 0.14, 3.02, 2.2, 0.34, 0.8, snow);
  warm.face(
    0xffcd61,
    new V(-1.28, 3.21, 2.662),
    new V(1.28, 3.21, 2.662),
    new V(0, 5.67, 2.662),
  );
  b.box(0, 4.52, 2.74, 0.1, 2.78, 0.11, wood);
  b.box(0, 4.16, 2.74, 1.73, 0.11, 0.11, wood);
  b.box(-1.14, 5.92, -1.62, 0.75, 2.7, 0.74, 0x99524a);
  b.box(-1.14, 7.3, -1.62, 0.9, 0.29, 0.88, snow);
}

function fir(
  b: Batch,
  random: () => number,
  p: T.Vector3,
  h: number,
  lights?: FairyLights,
) {
  b.at(p, 0, h);
  b.beam(new V(), new V(0, 0.89, 0), 0.017, wood);
  const levels = lights ? 9 : 6;
  for (let j = 0; j < levels; j++) {
    const height = 0.14 + (0.77 * j) / levels;
    const w = 0.193 * (1 - (0.77 * j) / levels);
    const top = new V(0, Math.min(1, height + 0.28), 0);
    const count = lights ? 28 : 16;
    const rim = Array.from({ length: count }, (_, i) =>
      point(
        j * 1.71 + (TAU * i) / count,
        w * ((i % 2 ? 0.63 : 1) + random() * 0.16),
        height + random() * 0.047,
      ),
    );
    for (let i = 0; i < count; i++) {
      const a = rim[i],
        d = rim[(i + 1) % count];
      const frost = lights ? 0.24 : 0.74;
      const edgeA = top.clone().lerp(a, frost);
      const edgeB = top.clone().lerp(d, frost);
      b.face(i % 2 ? 0x0d5255 : 0x0e3c4c, a, d, edgeB, edgeA);
      b.face(i % 2 ? 0xd4e7fc : 0xe9f9ff, edgeA, edgeB, top);
      if (lights && i % 2 === 0)
        lights.add(
          a.clone().multiplyScalar(h).add(p),
          spectrum[(i + j) % spectrum.length],
          1.45,
        );
    }
  }
  if (lights) {
    const star = new V(0, 1.045, 0);
    for (let i = 0; i < 5; i++) {
      const tip = (TAU * i) / 5;
      const v = (a: number, r: number) =>
        new V(Math.sin(a) * r, Math.cos(a) * r, 0).add(star);
      b.face(
        0xffc521,
        v(tip - 0.6, 0.028),
        v(tip, 0.071),
        v(tip + 0.6, 0.028),
        star,
      );
    }
    lights.add(star.clone().multiplyScalar(h).add(p), 0xffbd36, 6.75);
  }
}

const ball = new T.SphereGeometry(1, 14, 8);

function snowPup(b: Batch, angle: number, r: number, accent: number) {
  b.at(point(angle, r), -angle, 1.2);
  b.piece(ball, new V(0, 0.69, 0), new V(0.83, 0.82, 0.83), snow);
  b.piece(ball, new V(0, 1.79, 0), new V(0.7, 0.63, 0.64), snow);
  b.piece(ball, new V(0, 1.29, 0), new V(0.71, 0.16, 0.66), accent);
  b.box(-0.25, 1.03, 0.698, 0.25, 0.71, 0.13, accent, -0.14);
  for (const s of [-1, 1]) {
    b.ball(new V(s * 0.275, 1.84, 0.584), 0.134, 0x151221);
    b.beam(new V(s * 0.61, 0.94, 0), new V(s * 1.26, 1.41, 0), 0.044, wood);
    b.beam(new V(s * 1.03, 1.24, 0), new V(s * 1.04, 1.48, 0), 0.032, wood);
    b.piece(
      new T.ConeGeometry(0.268, 0.61, 7),
      new V(s * 0.42, 2.39, 0),
      new V(1, 1, 0.61),
      snow,
      new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), -s * 0.4),
    );
  }
  b.ball(new V(0, 1.7, 0.72), 0.22, 0x221926);
  for (let i = 0; i < 3; i++)
    b.ball(new V(0, 0.54 + i * 0.19, 0.811), 0.116, 0x221926);
  b.box(0.96, 0.31, 0.59, 0.63, 0.62, 0.65, accent);
  b.box(0.96, 0.32, 0.59, 0.137, 0.66, 0.68, 0xffd047);
  b.box(0.96, 0.32, 0.59, 0.67, 0.67, 0.137, 0xffd047);
}

export const lampCount = 44;
export function village(
  scene: T.Scene,
  radius: number,
  random: () => number,
  time: { value: number },
) {
  const lights = new FairyLights();
  const posts = new Batch();
  const lamps = new Batch();
  const count = lampCount;
  const r = radius + 5.9;
  for (let i = 0; i < count; i++) {
    const a = (TAU * (i + 0.5)) / count;
    const p = point(a, r);
    for (let j = 0; j < 13; j++) {
      posts.beam(
        p.clone().setY(0.28 * j),
        p.clone().setY(0.28 * (j + 1)),
        0.096,
        j % 2 ? 0xd82427 : snow,
      );
    }
    const crown = p.clone().setY(3.64);
    lamps.ball(crown, 0.45, 0xffdf8b);
    lights.add(crown, 0xffac41, 3.88);
    const cable = (t: number) => {
      const v = crown.clone().lerp(point(a + TAU / count, r, 3.64), t);
      v.y -= 4.6 * t * (1 - t);
      return v;
    };
    for (let j = 0; j < 14; j++) {
      posts.beam(cable(j / 14), cable((j + 1) / 14), 0.017, 0x2a2337);
      const light = cable((j + 0.5) / 14);
      light.y -= 0.088;
      lights.add(light, spectrum[(i + j) % spectrum.length], 1.18);
    }
  }
  const main = built(posts);
  scene.add(main);

  const cabins = new Batch();
  const trees = new Batch();
  const sculptures = new Batch();
  const vents: T.Vector3[] = [];
  const huts = [
    -0.73, 0.28, 0.52, 1.23, 1.95, 2.18, 2.89, 3.23, 3.92, 4.24, 4.57, 5.17,
  ];
  for (const [i, angle] of huts.entries()) {
    const p = point(angle, radius + 11);
    p.y = bank(radius, p.x, p.z) - 0.24;
    const yaw = -angle + 0.18 * Math.sin(i);
    vents.push(
      new V(-1.14, 7.44, -1.62).applyAxisAngle(new V(0, 1, 0), yaw).add(p),
    );
    cabin(cabins, lamps, lights, p, yaw, [0xad4f38, 0x315064, 0x986039][i % 3]);
    snowPup(
      sculptures,
      angle - 0.176,
      radius + 4.9,
      spectrum[i % spectrum.length],
    );
  }
  for (let i = 0; i < 234; i++) {
    const a = random() * TAU;
    const near = huts.some((angle) => Math.cos(a - angle) > 0.989);
    const p = point(a, radius + (near ? 16 : 9) + random() * 20);
    p.y = bank(radius, p.x, p.z) - 0.2;
    fir(
      trees,
      random,
      p,
      (4 + random() * 5) *
        (1 - 0.52 * T.MathUtils.smoothstep(Math.cos(a), 0.92, 1)),
    );
  }
  for (const a of [-0.32, 0.81, 2.38, 3.54, 4.69]) {
    fir(trees, random, point(a, radius + 8.9), 8.35, lights);
  }
  const glass = new T.Mesh(
    lamps.geometry(),
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      toneMapped: false,
    }),
  );
  scene.add(built(cabins), built(sculptures), trees.mesh(), glass);
  lights.build(scene, time);
  iceFalls(scene, radius, random);
  peaks(scene, radius, random);
  chimneySmoke(scene, vents, time);
}

function built(b: Batch) {
  const mesh = b.mesh();
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
