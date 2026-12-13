import { footpaths } from "../valley/paths";
import { cabanas } from "./cabanas";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { Batch, point, TAU } from "../valley/geometry";
import { makeHorizon } from "./horizon";

type Random = () => number;
const V = THREE.Vector3;
const white = 0xfff8df;
const trim = 0xe6b880;
const colors = [0xd04c36, 0xe7ab3d, 0x188699, 0xd98883, 0x356490];

function palm(wood: Batch, leaves: Batch, direction: number, random: Random) {
  const height = 5.8 + random() * 3.2;
  const lean = direction * (0.55 + random() * 0.54 + random() * 1.94);
  const center = (t: number) =>
    new V(lean * t * (1.82 - t), height * t - 0.09, 0.52 * t * t);
  const trunk = new THREE.Color(0xd4b491);
  const rings = 23;
  for (let n = 0; n < rings; n++) {
    const t = n / rings,
      next = (n + 1) / rings;
    const radius = 0.128 + 0.21 * Math.exp(-t * 7) + 0.031 * Math.sin(t * 7);
    const p = center(t),
      q = center(next);
    wood.beam(
      p,
      q,
      radius,
      trunk
        .clone()
        .multiplyScalar(0.71 + random() * 0.45)
        .getHex(),
    );
    wood.beam(p, p.clone().lerp(q, 0.14), radius * 1.04, 0x76513a);
  }
  const head = center(1);
  for (let i = 0; i < 6; i++)
    wood.ball(
      head.clone().add(point(i * 1.25, 0.27, -0.32 + random() * 0.35)),
      0.29 + random() * 0.12,
      i % 3 ? 0xac932c : 0x879528,
    );

  // Each frond is a bowed central spine with tapered leaflets on either side.
  for (let i = 0; i < 12; i++) {
    const a = 2.4 * i + random() * 0.26;
    const h = i / 11,
      extension = 2.85 + 0.9 * random() - h * 0.45;
    const rise = 1.5 + 2.9 * h,
      fall = 4.3 - 1.6 * h;
    const spine = (t: number) =>
      head.clone().add(point(a, extension * t, rise * t - fall * t * t));
    const color = new THREE.Color().lerpColors(
      new THREE.Color(0x25591b),
      new THREE.Color(0x8dae33),
      h,
    );
    const leavesPerSide = 17;
    for (let n = 0; n < leavesPerSide; n++) {
      const t = n / leavesPerSide,
        next = (n + 1) / leavesPerSide;
      const p = spine(t),
        q = spine(next);
      const rib = point(a + Math.PI * 0.5, 0.033 - 0.019 * t);
      leaves.face(0xadc347, p, q, q.clone().add(rib), p.clone().add(rib));
      for (const s of [-1, 1]) {
        const length =
          (0.24 + Math.sin(Math.PI * t) * 0.46) * (0.8 + random() * 0.36);
        const side = point(
          a + s * 1.13,
          length,
          -length * (0.38 + random() * 0.53),
        );
        const reach = point(a, 0.27 + t * 0.32, 0.05);
        const tip = p.clone().add(side).add(reach);
        const edge = q
          .clone()
          .addScaledVector(side, 0.93)
          .addScaledVector(reach, 0.83);
        const tint = color
          .clone()
          .multiplyScalar(0.67 + 0.34 * t + random() * 0.5);
        const mid = p.clone().lerp(tip, 0.57);
        const heel = q.clone().lerp(edge, 0.57);
        mid.y += 0.045;
        heel.y += 0.032;
        leaves.face(tint, p, q, heel, mid);
        leaves.face(
          tint.multiplyScalar(0.94),
          mid,
          heel,
          edge.lerp(tip, 0.64),
          tip,
        );
      }
    }
  }
}

function shrub(batch: Batch, random: Random) {
  for (let i = 0; i < 24; i++) {
    const angle = i * 2.39;
    const length = 0.32 + random() * 0.86;
    const middle = point(angle, length * 0.48, 0.6 + random() * 0.35);
    const side = point(angle + 1.57, 0.14, 0.08);
    const a = middle.clone().add(side),
      b = middle.clone().sub(side);
    const tip = point(angle, length, 0.45 + random() * 0.69);
    batch.face(i % 3 ? 0x4c8f2f : 0x85b232, new V(), a, tip, b);
  }
  for (let i = 0; i < 5; i++) {
    const bloom = point(random() * TAU, 0.6, 0.79 + random() * 0.26);
    for (let j = 0; j < 5; j++) {
      const direction = (TAU * j) / 5;
      batch.face(
        i % 2 ? 0xff5842 : 0xffae23,
        bloom,
        bloom.clone().add(point(direction - 0.56, 0.1, 0.036)),
        bloom.clone().add(point(direction, 0.149, 0.084)),
        bloom.clone().add(point(direction + 0.56, 0.1, 0.036)),
      );
    }
    batch.ball(bloom.clone().add(new V(0, 0.077, 0)), 0.07, 0xffdf42);
  }
}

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

export function makeResort(
  scene: THREE.Scene,
  radius: number,
  random: Random,
  boats: THREE.Vector3[],
) {
  const wood = new Batch(),
    leaves = new Batch(),
    furniture = new Batch(),
    sand = new Batch();
  const groves = 18;
  const step = TAU / groves;
  for (let i = 0; i < groves; i++) {
    const angle = (i - 0.5) * step + (random() - 0.5) * 0.094;
    for (let j = 0; j < (i % 3 === 0 ? 1 : 2); j++) {
      const origin = point(angle + 0.051 * j, radius + 4.38 + random() * 0.76);
      const scale = j ? 0.79 : 1;
      wood.at(origin, -angle, scale);
      leaves.at(origin, -angle, scale);
      palm(wood, leaves, j ? 1 : -1, random);
      leaves.at(origin, -angle, 0.83 + random() * 0.33);
      shrub(leaves, random);
    }
    if (i === 2 || i === 5 || i === 7) continue;
    const placement = angle + (i % 2 ? 0.178 : -0.112);
    const color = colors[i % colors.length];
    const anchor = point(placement, radius + 5.25);
    furniture.at(anchor, -placement);
    umbrella(furniture, color);
    chair(furniture, -0.91, color);
    chair(furniture, 0.91, color);
    const towel = 0x2fbebc;
    furniture.box(-2, 0.008, 0.69, 0.89, 0.013, 1.8, towel);
    for (const z of [-0.08, 0.04, 1.35, 1.47])
      furniture.box(-2, 0.018, z, 0.89, 0.004, 0.046, white);
  }

  const pebble = new THREE.OctahedronGeometry(1);
  for (let i = 0; i < 685; i++) {
    const angle = random() * TAU;
    const r = (radius + 5) * Math.sqrt(random());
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

  cabanas(furniture, radius);
  for (const batch of [wood, furniture]) {
    const mesh = batch.mesh();
    if (batch === wood) {
      const bark = new THREE.TextureLoader().load(
        "/royale/beach/palm_tree_bark.webp",
      );
      bark.colorSpace = THREE.SRGBColorSpace;
      bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
      mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.bark = { value: bark };
        shader.vertexShader =
          "varying vec3 trunkPosition;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
        trunkPosition=position;`,
          );
        shader.fragmentShader =
          "uniform sampler2D bark; varying vec3 trunkPosition;\n" +
          shader.fragmentShader.replace(
            "#include <map_fragment>",
            `#include <map_fragment>
        vec2 st=vec2(trunkPosition.x+trunkPosition.z,trunkPosition.y)*vec2(.92,.56);
        diffuseColor.rgb*=texture2D(bark,st).rgb*2.15;`,
          );
      };
    }
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const shells = sand.mesh();
  const vertices = shells.geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const ground = elevationAt(1, vertices.getX(i), vertices.getZ(i));
    vertices.setY(i, vertices.getY(i) + ground);
  }
  shells.geometry.computeVertexNormals();
  shells.receiveShadow = true;
  scene.add(shells);
  const grove = leaves.mesh();
  grove.castShadow = true;
  const time = { value: 0 };
  grove.material.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = time;
    shader.vertexShader =
      "uniform float seconds;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      float rustle=sin(seconds*2.2+position.x*.82+position.z*.32)+.28*sin(position.y*3.1+seconds*4.);
      transformed.xz+=vec2(.079,.045)*rustle*smoothstep(3.,7.,position.y);
      transformed.y+=.036*rustle;`,
      );
  };
  scene.add(grove);
  const animate = makeHorizon(scene, random, boats, radius);
  return (elapsed: number) => {
    time.value = elapsed;
    animate(elapsed);
  };
}
