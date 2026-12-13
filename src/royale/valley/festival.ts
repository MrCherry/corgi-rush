import * as THREE from "three";
import {
  Batch,
  TAU,
  chaletAngles,
  meadowRadius,
  tentAngles,
  elevation,
  point,
} from "./geometry";

const V = THREE.Vector3;
const cream = 0xfff0cc;
const darkWood = 0x5d382a;
const timber = 0xb27746;
const red = 0xea3830;
const gold = 0xffb400;
const teal = 0x00b8ae;
const blue = 0x3886d8;
const colors = [red, gold, teal, cream, blue, 0xfd6525];

function windowFrame(
  b: Batch,
  x: number,
  y: number,
  side: number,
  accent: number,
) {
  const outer = side ? 3 : 2.5;
  const pos = (u: number, v: number, depth: number) =>
    side
      ? new V(side * (outer + depth), y + v, x + u)
      : new V(x + u, y + v, outer + depth);
  const box = (
    u: number,
    v: number,
    depth: number,
    w: number,
    h: number,
    d: number,
    hex: number,
  ) => {
    const p = pos(u, v, depth);
    b.box(p.x, p.y, p.z, side ? d : w, h, side ? w : d, hex);
  };
  box(0, 0, 0.074, 1.08, 1.27, 0.1, 0x552f1f);
  const glass = side === 1 && y > 2 ? 0xffba57 : 0x64879b;
  b.panel(
    glass,
    0.24,
    pos(-0.46, -0.54, 0.13),
    pos(0.46, -0.54, 0.13),
    pos(0.46, 0.54, 0.13),
    pos(-0.46, 0.54, 0.13),
  );
  box(0, 0, 0.15, 0.062, 1.08, 0.044, cream);
  box(0, 0.15, 0.15, 0.92, 0.065, 0.044, cream);
  box(0, -0.61, 0.14, 1.28, 0.13, 0.29, timber);
  box(0, 0.65, 0.14, 1.22, 0.085, 0.23, timber);
  if (y < 2)
    for (const j of [-1, 1]) {
      box(j * 0.74, 0, 0.095, 0.35, 1.14, 0.097, accent);
      for (const v of [-0.4, 0.4])
        box(j * 0.74, v, 0.16, 0.34, 0.058, 0.056, darkWood);
    }
}

function cedarSiding(b: Batch) {
  const cedar = [0xb96e3e, 0x9d5532, 0xbc7141, 0x9e5d38, 0xa65e36];
  const half = (y: number) => Math.min(3, (6.48 - y) / 0.66);
  for (let i = 0; i < 19; i++) {
    const y = 2.69 + i * 0.198;
    const top = y + 0.186;
    const color = cedar[i % cedar.length];
    b.panel(
      color,
      0.61,
      new V(-half(y), y, 2.52),
      new V(half(y), y, 2.52),
      new V(half(top), top, 2.52),
      new V(-half(top), top, 2.52),
    );
    if (top <= 4.51)
      for (const side of [-1, 1]) {
        const x = side * 3.017;
        b.panel(
          color,
          0.56,
          new V(x, y, -2.5),
          new V(x, y, 2.5),
          new V(x, top, 2.5),
          new V(x, top, -2.5),
        );
      }
  }
}

function chalet(b: Batch, accent: number) {
  b.box(0, 1.3, 0, 6, 2.7, 5, 0xeccba0);
  b.box(0, 3.54, 0, 6, 1.95, 5, darkWood);
  b.box(0, 0.15, 0, 6.12, 0.4, 5.08, 0x89787a);
  b.box(0, 2.6, 0.02, 6.2, 0.22, 5.2, timber);
  cedarSiding(b);
  for (const x of [-1.88, 0, 1.88]) {
    if (x !== 0) windowFrame(b, x, 1.32, 0, accent);
    windowFrame(b, x, 3.58, 0, accent);
  }
  for (const side of [-1, 1]) {
    b.face(
      darkWood,
      new V(-3, 4.5, 2.5 * side),
      new V(3, 4.5, 2.5 * side),
      new V(0, 6.48, 2.5 * side),
    );
    b.box(side * 1.67, 5.31, 0, 4.38, 0.21, 6.53, accent, -side * 0.586);
    b.box(side * 1.67, 5.19, 0.01, 4.46, 0.17, 6.6, 0x492e22, -side * 0.586);
    b.box(side * 1.67, 5.2, 3.31, 4.53, 0.1, 0.04, 0xffd49b, -side * 0.586);
    b.box(side * 2.83, 1.32, 2.58, 0.22, 2.64, 0.24, darkWood);
    for (let i = 0; i < 7; i++) {
      b.box(
        side * 1.67,
        5.45,
        i - 3,
        4.41,
        0.054,
        0.072,
        0x964832,
        -side * 0.586,
      );
    }
    for (const z of [-1.22, 1.22]) {
      windowFrame(b, z, 1.32, side, accent);
      windowFrame(b, z, 3.58, side, accent);
    }
    for (const z of [-2.4, 0, 2.4]) {
      b.box(side * 3.04, 2.1, z, 0.16, 4.2, 0.16, darkWood);
      b.beam(
        new V(side * 3.07, 3.82, z),
        new V(side * 3.56, 4.09, z),
        0.12,
        timber,
        false,
      );
    }
    b.box(side * 2.83, 3.48, 2.63, 0.19, 1.82, 0.22, darkWood);
    b.box(side * 1.21, 5.55, 2.66, 3.06, 0.14, 0.22, darkWood, -side * 0.586);
    b.box(side * 1.46, 4.6, 2.62, 0.14, 1.32, 0.19, darkWood, side * 0.8);
    b.box(side * 0.76, 5.14, 2.62, 0.12, 1.74, 0.22, darkWood);
    b.box(side * 2.12, 1.61, 3.15, 0.22, 1.89, 0.24, darkWood);
    b.beam(
      new V(side * 2.12, 1.96, 3.15),
      new V(side * 1.51, 2.44, 3.15),
      0.13,
      timber,
      false,
    );
  }
  b.box(0, 4.38, 2.6, 6.45, 0.17, 0.22, darkWood);
  b.box(0, 0.26, 2.95, 1.58, 0.27, 0.87, 0x968473);
  b.box(0, 0.09, 3.25, 1.83, 0.24, 0.93, 0xb2977d);
  b.box(0, 1.12, 2.61, 1.41, 2.32, 0.1, timber);
  b.box(0, 1, 2.58, 1.12, 2.14, 0.2, darkWood);
  b.box(0, 2.5, 2.95, 6.32, 0.19, 1.17, darkWood);
  b.box(0, 3.24, 3.44, 6.28, 0.12, 0.17, timber);
  for (let i = 0; i < 27; i++)
    b.box((i - 13) * 0.232, 2.87, 3.42, 0.12, 0.78, 0.08, 0x774632);
  for (const x of [-2, 0, 2]) {
    b.box(x, 3.07, 3.61, 1.37, 0.24, 0.31, 0x913d23);
    b.box(x, 3.21, 3.61, 1.45, 0.16, 0.34, 0x53972d);
    for (let i = -2; i <= 2; i++)
      b.ball(new V(x + i * 0.27, 3.32, 3.7), 0.23, i % 2 ? 0xe4304d : 0xf66461);
  }
  b.box(1.59, 5.89, -1.23, 0.7, 2.06, 0.68, 0x927769);
  b.box(1.59, 6.97, -1.23, 0.84, 0.19, 0.82, darkWood);
  b.box(0, 5.41, 2.55, 0.93, 0.89, 0.075, cream);
  b.box(0, 5.41, 2.59, 0.77, 0.73, 0.046, 0x283c48);
  b.box(0, 5.41, 2.62, 0.8, 0.067, 0.067, cream);
  b.box(0, 5.41, 2.62, 0.06, 0.72, 0.04, cream);
}

function tent(b: Batch, accent: number) {
  const n = 20;
  const top = new V(0, 4.46, 0);
  for (let j = 0; j < n; j++) {
    const a = (TAU * j) / n;
    const c = j % 2 ? accent : cream;
    const left = point(a, 2.82, 2.61);
    const right = point(a + TAU / n, 2.82, 2.61);
    const mid = point(a + Math.PI / n, 2.82, 2.12);
    b.face(c, left, right, top);
    b.face(
      c,
      left,
      right,
      right.clone().setY(2.33),
      mid,
      left.clone().setY(2.33),
    );
    if (j % 4 === 0) b.beam(left.clone().setY(0), left, 0.061, timber);
  }
  b.beam(top, new V(0, 5.26, 0), 0.044, darkWood);
  b.face(accent, new V(0, 5.22, 0), new V(1.18, 4.92, 0), new V(0, 4.72, 0));
  b.box(0, 0.58, 0.67, 4.2, 1.17, 0.92, accent);
  b.box(0, 1.18, 0.67, 4.37, 0.13, 1.03, cream);
  b.box(0, 1.2, -1.55, 3.8, 2.48, 0.085, cream);
  for (let i = -4; i <= 4; i++)
    b.box(i * 0.42, 0.57, 1.16, 0.19, 1.12, 0.035, cream);
}

function village(random: () => number) {
  const b = new Batch();
  for (const [i, a] of chaletAngles.entries()) {
    const p = point(a, meadowRadius + 12 + random() * 5);
    p.y = elevation(p.x, p.z) - 0.47;
    b.at(p, -a + (random() - 0.5) * 0.8, 0.83 + random() * 0.43);
    chalet(b, [0xac462a, 0x2b6f73, 0x95432f][i % 3]);
  }
  for (const [i, a] of tentAngles.entries()) {
    b.at(point(a, meadowRadius + 9), -a, 0.91 + random() * 0.14);
    tent(b, colors[i % 3]);
  }
  const mesh = b.mesh();
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function bunting(scene: THREE.Scene) {
  const supports = new Batch();
  const cloth = new Batch();
  const posts = Math.ceil(((meadowRadius + 4.8) * TAU) / 4.2);
  for (let i = 0; i < posts; i++) {
    const a = ((i + 0.5) * TAU) / posts;
    const rail = (j: number, y: number) =>
      point(a + (TAU * j) / posts, meadowRadius + 4.8, y);
    supports.beam(rail(0, 0), rail(0, 1.03), 0.17, timber, false);
    for (const y of [0.35, 0.81])
      supports.beam(rail(0, y), rail(1, y), 0.111, 0x976548, false);
  }
  // Keep the pennants over each market stall. The open meadows and the
  // distant ridgeline should not be cut in two by a continuous string.
  for (const [i, angle] of tentAngles.entries()) {
    const step = 5.8 / (meadowRadius + 6);
    const top = point(angle - step, meadowRadius + 6, 3.98);
    const next = point(angle + step, meadowRadius + 6, 4.21);
    for (const end of [top, next]) {
      supports.beam(end.clone().setY(0), end, 0.079, timber);
      supports.ball(end, 0.19, gold);
    }
    const rope = (t: number) => {
      const p = top.clone().lerp(next, t);
      p.y -= 2.95 * t * (1 - t);
      return p;
    };
    for (let j = 0; j < 15; j++) {
      supports.beam(rope(j / 15), rope((j + 1) / 15), 0.014, 0x6e4931);
      const left = rope((j + 0.11) / 15);
      const right = rope((j + 0.89) / 15);
      const tip = left.clone().lerp(right, 0.5);
      tip.y -= 0.52;
      tip.x += 0.12;
      cloth.face(colors[(i * 15 + j) % colors.length], left, tip, right);
      if (j % 3 === 0) supports.ball(right, 0.113, 0xffdf83);
    }
  }
  const poles = supports.mesh();
  poles.castShadow = true;
  const flags = cloth.mesh();
  const flutter = { value: 0 };
  flags.material.onBeforeCompile = (shader) => {
    shader.uniforms.flutter = flutter;
    shader.vertexShader =
      "uniform float flutter;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      if(gl_VertexID%3==1){
        float gust=sin(position.x*.83+position.z+flutter*3.1);
        transformed.xz+=vec2(.16+.13*gust,.2*gust);
        transformed.y+=.096*gust*gust;
      }`,
      );
  };
  flags.material.emissive.setHex(0x261506);
  scene.add(poles, flags);
  return flutter;
}

function envelope(a: number, h: number, r: number) {
  return point(a, r * (1 - 0.028 * Math.cos(16 * a)), h);
}

function balloon(colors: number[]) {
  const basket = new Batch();
  basket.box(0, -1.14, 0, 0.61, 0.48, 0.61, 0xaf692f);
  for (const h of [-0.87, -1.06, -1.3])
    basket.box(0, h, 0, 0.66, 0.054, 0.66, 0x704126);
  for (let i = 0; i < 4; i++) {
    const angle = (i + 0.5) * Math.PI * 0.5;
    basket.beam(
      point(angle, 0.395, -0.92),
      point(angle, 0.51, 0.08),
      0.018,
      0x704525,
    );
  }
  const fabric = new Batch();
  const profile = [
    [0, 0.51],
    [0.39, 0.72],
    [1.11, 1.32],
    [1.75, 1.77],
    [1.91, 1.87],
    [2.28, 2.04],
    [2.5, 2.1],
    [2.84, 2.15],
    [3.32, 2.12],
    [3.78, 1.99],
    [4.12, 1.81],
    [4.43, 1.55],
    [4.68, 1.23],
    [4.91, 0.73],
    [5.01, 0.36],
    [5.03, 0.01],
  ];
  for (let j = 0; j < 64; j++) {
    const a = (TAU * j) / 64;
    const next = a + TAU / 64;
    const stripe = Math.floor(j / 4);
    for (let k = 1; k < profile.length; k++) {
      const [h0, r0] = profile[k - 1],
        [h1, r1] = profile[k];
      const color =
        colors[(stripe + (k === 5 || k === 6 ? 1 : 0)) % colors.length];
      const c = new THREE.Color(color).multiplyScalar(
        j % 4 === 0 || j % 4 === 3 ? 0.87 : 1,
      );
      fabric.face(
        c,
        envelope(a, h0, r0),
        envelope(a, h1, r1),
        envelope(next, h1, r1),
        envelope(next, h0, r0),
      );
    }
  }
  const deco = basket.mesh();
  const shell = fabric.mesh();
  shell.material.emissive.setHex(0x37180d);
  deco.add(shell);
  return deco;
}

function swifts(scene: THREE.Scene) {
  const bird = new Batch();
  for (const s of [-1, 1]) {
    bird.face(
      0x362637,
      new V(0, 0, 0.19),
      new V(s * 0.24, 0.067, 0.135),
      new V(s * 0.465, 0.04, -0.076),
      new V(s * 0.24, 0.044, 0.007),
      new V(0, 0, -0.067),
    );
    bird.face(
      0x47343c,
      new V(0, 0, 0.224),
      new V(s * 0.058, 0, 0.068),
      new V(s * 0.069, 0.013, -0.238),
      new V(0, 0.01, -0.14),
    );
  }
  const flock = new THREE.InstancedMesh(
    bird.geometry(),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }),
    28,
  );
  const flight = { value: 0 };
  flock.material.onBeforeCompile = (shader) => {
    shader.uniforms.flight = flight;
    shader.vertexShader =
      "uniform float flight;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       float phase=float(gl_InstanceID)*5.33;
       float flap=smoothstep(.03,.72,sin(flight*1.25+phase));
       transformed.y+=abs(position.x)*flap*.44*sin(flight*22.+phase);`,
      );
  };
  flock.frustumCulled = false;
  scene.add(flock);
  const body = new THREE.Object3D();
  return (time: number) => {
    flight.value = time;
    for (let i = 0; i < flock.count; i++) {
      const group = Math.floor(i / 4);
      const orbit = meadowRadius * (0.16 + 0.121 * group);
      const a =
        (time * (8 + group * 0.49)) / orbit +
        ((i % 4) * 4.5) / orbit +
        group * 2.39;
      const r = orbit + 0.92 * (i % 3) + 3.6 * Math.sin(i * 1.92 + time * 0.29);
      body.position.set(
        Math.sin(a) * r,
        (group === 0 ? 13 : 28) + Math.sin(i * 0.88 + time * 0.71) * 1.15,
        -Math.cos(a) * r,
      );
      body.rotation.set(
        0.08 * Math.cos(i + time * 0.65),
        Math.PI * 0.5 - a,
        0.39 * Math.sin(i * 0.66 + time * 0.86),
        "YXZ",
      );
      body.updateMatrix();
      flock.setMatrixAt(i, body.matrix);
    }
    flock.instanceMatrix.needsUpdate = true;
  };
}

export function makeFestival(scene: THREE.Scene, random: () => number) {
  const fly = swifts(scene);
  const flutter = bunting(scene);
  const cottages = village(random);
  scene.add(cottages);
  const fleet = [
    {
      theta: -0.55,
      r: 28,
      y: 8,
      scale: 1.55,
      palette: [red, gold, cream, red],
    },
    {
      theta: 0.19,
      r: 44,
      y: 9.6,
      scale: 1.16,
      palette: [blue, teal, cream, teal],
    },
    {
      theta: 1.37,
      r: 24,
      y: 7.8,
      scale: 1.44,
      palette: [gold, cream, blue, cream],
    },
    {
      theta: 2.7,
      r: 35,
      y: 9.3,
      scale: 1.65,
      palette: [teal, cream, red, cream],
    },
    {
      theta: 3.64,
      r: 21,
      y: 7.5,
      scale: 0.98,
      palette: [red, gold, cream, gold],
    },
    {
      theta: 4.7,
      r: 27,
      y: 10.4,
      scale: 1.5,
      palette: [red, cream, blue, cream],
    },
  ].map((spec) => {
    const mesh = balloon(spec.palette);
    const p = point(spec.theta, meadowRadius + spec.r, spec.y * 4.25);
    mesh.scale.setScalar(spec.scale * 1.72);
    mesh.position.copy(p);
    scene.add(mesh);
    return { mesh, p };
  });
  return (time: number) => {
    flutter.value = time;
    fly(time);
    for (const [i, { mesh, p }] of fleet.entries()) {
      mesh.position.x = p.x + Math.sin(time * 0.06 + i) * 3.9;
      mesh.position.y = p.y + Math.cos(time * 0.32 + i) * 0.85;
      mesh.rotation.set(
        0.03 * Math.sin(time * 0.9 + i),
        0.08 * time,
        0.05 * Math.cos(time * 0.63 + i),
      );
    }
  };
}
