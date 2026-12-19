import * as T from "three";
import { TAU, point } from "../valley/geometry";

// A broad talus apron, steep eroded flanks, and a hard projecting cap. Keep
// each column's fractures coherent from one sedimentary layer to the next.
const beds = [
  [0, 1.77, 0.67],
  [0.13, 1.44, 0.88],
  [0.22, 1.14, 1.18],
  [0.25, 1.12, 0.78],
  [0.325, 0.97, 0.94],
  [0.343, 0.94, 0.52],
  [0.35, 0.993, 0.86],
  [0.372, 0.988, 1.07],
  [0.61, 0.91, 0.89],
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
    colors.push(1.69 * value, 0.73 * value, 0.65 * value);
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
    const tilt = (random() - 0.5) * 0.084;
    const width = Math.max(1, Math.round(((w + depth) * 3.35) / 13));
    const dx = Math.cos(yaw),
      dz = Math.sin(yaw);
    const shift = random() * 3;
    for (const [row, [height, scale, shade]] of beds.entries()) {
      for (let i = 0; i < cols; i++) {
        const a = (i / segments) * TAU;
        const split = fractures[i % segments];
        const erosion =
          0.97 +
          0.056 * Math.sin(5 * a + shift) +
          0.038 * Math.cos(9 * a) +
          0.035 * Math.sin(7 * a + height * 7);
        const radial = scale * (erosion + 0.097 * split - 0.113 * split ** 9);
        const x = square(Math.cos(a)) * radial * w;
        const z = square(Math.sin(a)) * radial * depth;
        const y =
          (height +
            height * 0.48 * tilt * Math.sin(a) +
            0.012 * Math.cos(3 * a) +
            0.011 * split) *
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
          y / 10.25 + shift,
          shade * (1 - 0.33 * split ** 6),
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
      h / 10.25 + shift + 0.26,
      1,
    );
    for (let i = 0; i < segments; i++)
      indices.push(last + i, cap, last + i + 1);
  }

  // Leave the sunset pass open. Isolated spires sit in front of larger
  // mesas, with valleys between them to expose the hazier far canyon.
  for (const [a, d, w, h, b] of [
    [-0.94, 43, 9, 23, 7],
    [-0.72, 35, 3.8, 19.5, 4],
    [-0.624, 36, 1.6, 22.4, 2],
    [-0.55, 59, 5.5, 15, 4],
    [0.078, 64, 5.4, 15, 6],
    [0.26, 43, 10.4, 21.5, 7.3],
    [0.438, 40, 3.8, 17.1, 5],
    [0.534, 39, 2.1, 20.8, 3],
    [0.99, 51, 14, 25, 11],
    [1.32, 37, 5, 21, 6],
    [1.76, 44, 12, 16, 9],
    [1.98, 39, 4, 22, 6],
    [2.77, 31, 5, 15.2, 5],
    [2.99, 43, 7, 18, 8],
    [3.14, 41, 2.8, 21, 4],
    [3.7, 62, 12, 26, 10],
    [3.98, 42, 10, 20, 7],
    [4.29, 35, 4, 18, 6],
    [4.57, 49, 10, 24, 7],
    [5.01, 40, 3.5, 21, 5],
  ])
    butte(point(a, radius + d), w * 1.41, h * 1.67, b * 1.14, a + 0.31);

  for (let i = 0; i < 48; i++) {
    const a = (TAU * (i + 0.33)) / 48;
    const gap = Math.cos(a + 0.27) > 0.965;
    butte(
      point(a, radius + 64 + random() * 11),
      12 + random() * 11,
      gap ? 7 + random() * 3 : 15 + random() * 13,
      5 + random() * 4,
      a,
      16,
    );
  }
  for (let i = 0; i < 86; i++) {
    const a = random() * TAU;
    butte(
      point(a, radius + 14 + random() * 12),
      1.25 + random() * 2.5,
      2.53 + random() * 4,
      1.4 + random() * 1.7,
      a,
      10,
    );
  }

  // A wind-cut stone bridge crosses the southeast gap.
  const az = 2.382,
    origin = point(az, radius + 39);
  const local = (x: number, y: number, z: number) =>
    new T.Vector3(x, y, z)
      .applyAxisAngle(new T.Vector3(0, 1, 0), -az)
      .add(origin);
  for (const s of [-1, 1]) butte(local(12 * s, 0, 0), 5.6, 17.9, 5.1, az, 26);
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
    side: T.DoubleSide,
  });
  // The valley is in permanent shade on the side facing the low sun.
  // Dust scattering keeps the rock's red reflectance visible in that shade.
  rock.emissive.setHex(0x34100e);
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
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 sight=cliffPoint-cameraPosition;
        float low=1.-smoothstep(1.,16.,cliffPoint.y);
        float backlight=pow(max(0.,dot(normalize(sight),normalize(vec3(-.28,.11,-1.)))),6.);
        float haze=smoothstep(19.,110.,length(sight));
        vec3 dust=mix(vec3(.33,.096,.082),vec3(1.64,.71,.24),backlight);
        outgoingLight=mix(outgoingLight,dust,haze*(.079+low*.39+backlight*.24));
        #include <opaque_fragment>`,
      );
  };
  return new T.Mesh(geo, rock);
}
