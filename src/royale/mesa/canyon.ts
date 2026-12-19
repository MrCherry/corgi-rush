import * as T from "three";
import { TAU, point } from "../valley/geometry";

// A broad talus apron, steep eroded flanks, and a hard projecting cap. Keep
// each column's fractures coherent from one sedimentary layer to the next.
const beds = [
  [0, 1.83, 0.61],
  [0.13, 1.38, 0.84],
  [0.22, 1.18, 1.15],
  [0.25, 1.12, 0.78],
  [0.325, 0.97, 0.94],
  [0.343, 0.94, 0.52],
  [0.35, 0.993, 0.86],
  [0.372, 0.988, 1.07],
  [0.54, 0.928, 0.76],
  [0.61, 0.91, 0.95],
  [0.72, 0.88, 0.72],
  [0.736, 0.856, 0.57],
  [0.748, 0.903, 1.12],
  [0.88, 0.896, 0.8],
  [0.922, 0.829, 0.67],
  [0.926, 0.884, 0.91],
  [0.967, 0.87, 1.15],
  [1, 0.81, 1.13],
];

const square = (n: number) => Math.sign(n) * Math.abs(n) ** 0.61;

function traceRidge(angle: number) {
  const fault =
    angle + 0.072 * Math.sin(angle * 7) + 0.02 * Math.cos(angle * 21);
  const crest = 0.62 + 0.24 * Math.cos(fault * 9) + 0.14 * Math.sin(fault * 17);
  const ledges =
    0.073 * Math.sin(fault * 44) +
    0.058 * Math.cos(angle * 83) +
    0.013 * Math.sin(angle * 131);
  const sun = T.MathUtils.smoothstep(Math.cos(angle + 0.276), 0.94, 0.991);
  return (crest + ledges) * (1 - 0.46 * sun);
}

export function canyon(
  radius: number,
  random: () => number,
  load: (file: string, srgb?: boolean) => T.Texture,
) {
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    uv: number[] = [];

  function vertex(p: T.Vector3, u: number, v: number, value: number) {
    pos.push(p.x, p.y, p.z);
    uv.push(u, v);
    colors.push(1.75 * value, 0.87 * value, 0.82 * value);
  }

  function wall(a: number, b: number, c: number, d: number) {
    indices.push(a, b, c, a, c, d);
  }

  function butte(
    center: T.Vector3,
    w: number,
    h: number,
    depth: number,
    yaw: number,
    segments = 32,
  ) {
    const first = pos.length / 3;
    const cols = segments + 1;
    const fractures = Array.from({ length: segments }, () => random());
    const tilt = (random() - 0.5) * 0.151;
    const width = Math.max(1, Math.round(((w + depth) * 3.35) / 20));
    const dx = Math.cos(yaw),
      dz = Math.sin(yaw);
    const shift = random() * 3;

    for (const [row, [height, scale, shade]] of beds.entries()) {
      for (let i = 0; i < cols; i++) {
        const a = (i / segments) * TAU;
        const split = fractures[i % segments];
        const erosion =
          0.97 +
          0.078 * Math.sin(5 * a + shift) +
          0.05 * Math.cos(9 * a) +
          0.051 * Math.sin(7 * a + height * 7);
        const radial = scale * (erosion + 0.104 * split - 0.197 * split ** 8);
        const x = square(Math.cos(a)) * radial * w;
        const z = square(Math.sin(a)) * radial * depth;
        const y =
          (height +
            height * 0.48 * tilt * Math.sin(a) +
            0.019 * Math.cos(3 * a) +
            0.019 * split) *
            h -
          1.6;

        const p = new T.Vector3(
          center.x + x * dx - z * dz,
          y,
          center.z + x * dz + z * dx,
        );
        vertex(
          p,
          shift + (width * i) / segments,
          y / 17 + shift,
          shade * (1 - 0.59 * split ** 5),
        );
        const base = first + row * cols + i;
        if (row && i) wall(base - cols - 1, base - 1, base, base - cols);
      }
    }

    const last = pos.length / 3 - cols;
    const cap = pos.length / 3;
    vertex(
      new T.Vector3(center.x, h - 1.68, center.z),
      shift + width * 0.5,
      h / 17 + shift + 0.26,
      1,
    );
    for (let i = 0; i < segments; i++)
      indices.push(last + i, cap, last + i + 1);
  }

  function buildRidge(distance: number, height: number, turn: number) {
    const segments = 574;
    const start = pos.length / 3;
    const slope = [
      [-50, -0.09],
      [-36, 0.15],
      [-25, 0.41],
      [-13, 0.49],
      [-6, 0.78],
      [-2, 0.8],
      [0, 1],
      [9, 0.94],
      [31, 0.39],
      [49, -0.1],
    ];

    for (let i = 0; i <= segments; i++) {
      const angle = (TAU * i) / segments;
      const crest = height * traceRidge(angle + turn);
      const edge =
        distance + 9 * Math.sin(angle * 13) + 3 * Math.sin(angle * 55 + turn);
      for (const [j, [side, level]] of slope.entries()) {
        const a = angle + 0.00074 * side * Math.cos(angle * 7);
        const y = crest * level + 1.4 * Math.cos(angle * 94 + j * 0.8);
        const d = edge + side * (0.95 + 0.13 * Math.cos(angle * 41));
        vertex(point(a, d, y), angle * 13, y / 19, 0.81 + 0.19 * level);
        const b = start + i * slope.length + j;
        if (i && j) wall(b - slope.length - 1, b - slope.length, b, b - 1);
      }
    }
  }

  buildRidge(radius + 145, 54, 0);
  buildRidge(radius + 213, 73, 1.72);

  for (const [a, d, w, h, depth] of [
    [-1.04, 53, 38, 63, 18],
    [-0.94, 37, 17, 47, 11],
    [-0.81, 46, 9, 73, 13],
    [-0.72, 39, 5, 49, 8],
    [-0.7, 42, 3.2, 55, 6],
    [-0.59, 35, 18, 19, 9],
    [-0.55, 61, 8, 36, 11],
    [0.03, 43, 13, 30, 11],
    [0.16, 51, 24, 58, 18],
    [0.28, 58, 28, 87, 22],
    [0.35, 42, 13, 49, 13],
    [0.42, 41, 5.3, 25, 7],
    [0.49, 37, 6, 48, 9],
    [0.51, 33, 3.8, 39, 6],
    [0.97, 52, 39, 59, 19],
    [1.09, 41, 11, 72, 14],
    [1.17, 34, 8, 27, 9],
    [1.37, 43, 8, 53, 13],
    [1.45, 37, 5, 37, 6],
    [1.78, 44, 18, 34, 13],
    [1.89, 39, 10, 25, 9],
    [1.98, 53, 29, 76, 19],
    [2.06, 39, 12, 47, 12],
    [2.13, 36, 4, 60, 9],
    [2.76, 35, 9, 27, 9],
    [2.97, 50, 37, 49, 17],
    [3.04, 48, 12, 61, 16],
    [3.19, 38, 6, 38, 9],
    [3.58, 44, 22, 43, 16],
    [3.69, 61, 34, 84, 23],
    [3.74, 47, 22, 60, 15],
    [3.87, 36, 6, 36, 10],
    [4.23, 35, 9, 34, 9],
    [4.5, 54, 31, 69, 19],
    [4.58, 44, 18, 41, 12],
    [4.9, 39, 6, 53, 8],
    [4.95, 34, 4, 37, 7],
    [5.02, 39, 23, 23, 12],
  ])
    butte(point(a, radius + d), w, h, depth, a, w > 15 ? 40 : 20);

  for (let i = 0; i < 34; i++) {
    const a = (TAU * (i + 0.33)) / 34;
    const pass = Math.cos(a + 0.27) > 0.965 || Math.cos(a - 2.382) > 0.97;
    const h = pass ? 9 + random() * 5 : 22 + random() * 29;
    butte(
      point(a, radius + 86 + random() * 18),
      26 + random() * 42,
      h,
      9 + random() * 13,
      a,
      20,
    );
  }

  for (let i = 0; i < 84; i++) {
    const a = random() * TAU;
    butte(
      point(a, radius + 23 + random() * 13),
      3 + random() * 9,
      4 + random() ** 2 * 14,
      2 + random() * 4,
      a,
      12,
    );
  }

  // A wind-cut stone bridge crosses the southeast gap.
  const az = 2.382,
    origin = point(az, radius + 40);
  const local = (x: number, y: number, z: number) =>
    new T.Vector3(x, y, z)
      .multiplyScalar(2.28)
      .applyAxisAngle(new T.Vector3(0, 1, 0), -az)
      .add(origin);
  for (const s of [-1, 1]) butte(local(12 * s, 0, 0), 13, 40, 12.5, az, 32);

  const start = pos.length / 3;
  for (let i = 0; i <= 36; i++) {
    const x = i / 18 - 1;
    const base =
      2 + 10.91 * Math.sqrt(Math.max(0, 1 - x * x)) + random() * 0.56;
    const top = 15.67 + Math.sin(x * 5) * 0.51 + random() * 0.67;
    for (let j = 0; j <= 16; j++) {
      const a = (j * TAU) / 16;
      const y = T.MathUtils.lerp(base, top, 0.5 + 0.5 * square(Math.sin(a)));
      const z = 2.65 * square(Math.cos(a)) * (1 + 0.07 * Math.sin(i * 1.6));
      vertex(local(x * 12, y, z), x * 1.3, y * 0.11, 0.91 + 0.19 * Math.sin(a));
      const b = start + i * 17 + j;
      if (i && j) wall(b - 18, b - 1, b, b - 17);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const rock = new T.MeshStandardMaterial({
    vertexColors: true,
    map: load("cliff_side"),
    normalMap: load("cliff_side-n", false),
    normalScale: new T.Vector2(0.67, 0.67),
    roughness: 0.89,
    emissive: 0x34100e,
    side: T.DoubleSide,
  });

  rock.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 cliffPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        cliffPoint=position;`,
      );

    shader.fragmentShader =
      "varying vec3 cliffPoint;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
         float strata=cliffPoint.y+.031*cliffPoint.x+.016*cliffPoint.z+.63*sin(cliffPoint.x*.11);
         float seam=smoothstep(.43,.87,sin(strata*.55)+.32*sin(strata*2.7));
         float sandstone=smoothstep(-.2,.95,sin(strata*.24));
         diffuseColor.rgb*=mix(vec3(.74,.59,.65),vec3(1.32,1.51,1.35),sandstone);
         diffuseColor.rgb*=1.-seam*.21;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `vec3 sight=cliffPoint-cameraPosition;
        float low=1.-smoothstep(2.,31.,cliffPoint.y);
        float backlight=pow(max(0.,dot(normalize(sight),normalize(vec3(-.28,.11,-1.)))),6.);
        float haze=smoothstep(39.,225.,length(sight));
        vec3 dust=mix(vec3(.68,.21,.17),vec3(1.24,.61,.26),backlight);
        outgoingLight=mix(outgoingLight,dust,haze*(.019+low*.31+backlight*.11));
        float distanceMist=smoothstep(290.,427.,length(cliffPoint.xz));
        outgoingLight=mix(outgoingLight,vec3(.62,.295,.259),.62*distanceMist);
        #include <opaque_fragment>`,
        );
  };

  return new T.Mesh(geo, rock);
}
