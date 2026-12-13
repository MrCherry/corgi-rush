import * as T from "three";
import { cargo } from "./air/cargo";
import { transportScale } from "./air/layout";
import {
  Batch,
  type Point,
  type Finish,
  paint,
  alloy,
  black,
  lamp,
  glass,
  coating,
  cos,
  sin,
  PI,
  tau,
  abs,
} from "./air/finish";
export { makeChute } from "./air/canopy";

const pearl = 0xfffaf0,
  mist = 0xd3dfdd,
  ink = 0x143245,
  petrol = 0x087b84,
  mint = 0x34cfbf;
const coral = 0xf04328,
  amber = 0xffb52b,
  steel = 0xa8b5b6,
  coal = 0x16262c,
  rubber = 0x101b21;
const lerp = T.MathUtils.lerp;
type Frame = [z: number, width: number, bottom: number, top: number];

// Rounded-rectangle pressure frames, narrowing at the radome.
const shell: Frame[] = [
  [2.78, 1.98, -0.49, 3.18],
  [3.32, 2.025, -0.53, 3.22],
  [4.4, 2.05, -0.56, 3.25],
  [10.33, 2.05, -0.56, 3.25],
  [12.68, 2.03, -0.52, 3.22],
  [13.62, 1.99, -0.48, 3.15],
  [14.41, 1.92, -0.425, 3.04],
  [14.93, 1.82, -0.37, 2.88],
  [15.42, 1.686, -0.3, 2.59],
  [15.92, 1.487, -0.2, 2.24],
  [16.36, 1.298, -0.092, 1.941],
  [16.91, 1.058, 0.064, 1.75],
  [17.34, 0.784, 0.246, 1.58],
  [17.625, 0.5, 0.443, 1.401],
  [17.772, 0.28, 0.625, 1.234],
  [17.85, 0.115, 0.773, 1.078],
  [17.88, 0.0001, 0.924, 0.925],
];
const boom: Frame[] = [
  [-4.02, 0.002, 3.18, 3.184],
  [-3.86, 0.236, 3.02, 3.324],
  [-3.23, 0.465, 2.92, 3.44],
  [-2.32, 0.831, 2.81, 3.47],
  [-1.42, 1.12, 2.727, 3.46],
  [0.05, 1.51, 2.625, 3.389],
  [1.5, 1.84, 2.49, 3.293],
  [2.83, 1.934, 2.43, 3.18],
  [3.54, 1.82, 2.36, 3.15],
];

function station(frames: Frame[], z: number, t: number, d = 0): Point {
  const i = frames.findIndex((f) => f[0] >= z),
    b = frames[i < 0 ? frames.length - 1 : i],
    a = frames[Math.max(0, i - 1)];
  const blend = i < 1 ? 1 : (z - a[0]) / (b[0] - a[0]);
  const w = lerp(a[1], b[1], blend),
    bot = lerp(a[2], b[2], blend),
    top = lerp(a[3], b[3], blend);
  const curved = (x: number) =>
    Math.sign(x) *
    abs(x) ** lerp(0.71, 0.985, T.MathUtils.smoothstep(z, 13, 17.1));
  return [
    (w + d) * curved(cos(t)),
    (top + bot) * 0.5 + (d + (top - bot) * 0.5) * curved(sin(t)),
    z,
  ];
}

function fuselage(b: Batch) {
  for (const s of [-1, 1]) {
    const band = (
      col: number,
      f: Finish,
      z1: number,
      z2: number,
      a: number,
      d: number,
      h: number,
      n: number,
      offset = 0,
    ) => {
      const stops = [
        z1,
        ...shell.map((v) => v[0]).filter((v) => v > z1 && v < z2),
        z2,
      ];
      b.grid(col, f, n, stops.length - 1, (u, v) => {
        const z = stops[Math.round(v * (stops.length - 1))];
        const rise = h * T.MathUtils.smoothstep(7 - z, 0, 4.22);
        const [x, y] = station(shell, z, lerp(a, d, u) + rise, offset);
        return [s * x, y, z];
      });
    };
    band(pearl, paint, 2.78, 17.88, -PI / 2, PI / 2, 0, 36);
    // Swept maritime rescue colours. The waterline turns up at the ramp.
    band(ink, paint, 2.78, 17.88, -PI / 2, -0.33, 0, 18, 0.007);
    band(petrol, paint, 2.78, 17.88, -0.36, -0.221, 0, 3, 0.009);
    band(coral, paint, 2.78, 17.88, -0.207, -0.151, 0, 3, 0.009);
    band(ink, paint, 2.78, 7.5, -0.35, -0.32, 0.81, 12, 0.013);
    band(petrol, paint, 2.78, 7.5, -0.32, -0.22, 0.81, 4, 0.015);
    band(coral, paint, 2.78, 7.5, -0.203, -0.147, 0.81, 3, 0.015);
    for (const z of [3.36, 5.16, 7.06, 9.23, 11.38, 13.39, 14.55, 16.91])
      band(0x899c9e, alloy, z, z + 0.012, -PI / 2, PI / 2, 0, 40, 0.017);
    // Reinforced cut-outs and recessed, rubber-sealed side windows.
    for (const z of [4.25, 5.69, 7.13, 8.57, 10.01, 11.45, 12.89]) {
      const x = station(shell, z, 0.14)[0];
      b.oval(
        steel,
        [s * (x - 0.033), 1.626, z],
        [0.097, 0.414, 0.376],
        alloy,
        18,
      );
      b.oval(
        coal,
        [s * (x + 0.009), 1.626, z],
        [0.081, 0.359, 0.325],
        black,
        18,
      );
      b.oval(
        0x33536a,
        [s * (x + 0.034), 1.626, z],
        [0.071, 0.317, 0.289],
        glass,
        18,
      );
    }
    const windshield = (
      col: number,
      f: Finish,
      low: number,
      high: number,
      za: number,
      zb: number,
      off: number,
    ) => {
      b.grid(col, f, 9, 7, (u, v) => {
        const t = lerp(low, high, u);
        const z = lerp(za, zb, v) - 0.56 * (1 - Math.sin(t)) * (1 - v);
        const [x, y] = station(shell, z, t + 0.083 * cos(t) * (z - 15.5), off);
        return [s * x, y, z];
      });
    };
    windshield(ink, black, 0.195, 1.571, 15.101, 16.392, 0.021);
    for (const [a, d] of [
      [0.213, 0.544],
      [0.579, 0.838],
      [0.882, 1.545],
    ])
      windshield(0x274758, glass, a, d, 15.158, 16.346, 0.044);
    // External hot-air seals and polished mullions.
    for (const t of [0.56, 0.86, 1.565]) {
      let last: Point | undefined;
      for (let j = 0; j <= 6; j++) {
        const v = j / 6,
          z = lerp(15.105, 16.392, v) - 0.56 * (1 - sin(t)) * (1 - v);
        const [x, y] = station(
          shell,
          z,
          t + 0.083 * cos(t) * (z - 15.5),
          0.041,
        );
        const point: Point = [s * x, y, z];
        if (last) b.tube(steel, last, point, 0.023, alloy, 0.023, 5);
        last = point;
      }
    }
    // Sponsons with retracted gear doors.
    b.oval(ink, [s * 1.829, 0.19, 7.985], [0.474, 0.631, 3.74], paint, 32);
    b.box(coal, [s * 2.087, -0.031, 8], [0.185, 0.454, 3.944], black, 0.084);
    b.box(petrol, [s * 2.122, -0.031, 8], [0.154, 0.427, 3.9], paint, 0.073);
    b.box(steel, [s * 1.99, -0.211, 8.3], [0.08, 0.136, 3.04], alloy, 0.033);
    for (const z of [6.628, 7.511, 8.489, 9.372])
      b.box(steel, [s * 2.27, 0.263, z], [0.063, 0.052, 0.203], alloy, 0.022);
    b.tube(
      steel,
      [s * 1.59, 1.266, 15.61],
      [s * 1.72, 1.3, 16.56],
      0.03,
      alloy,
      0.014,
    );
    // Upswept side fairing frames the ramp opening.
    const bottom: Point = [s * 1.678, -0.08, 2.793],
      corner: Point = [s * 1.65, 2.481, 1.46];
    b.panel(
      ink,
      paint,
      bottom,
      corner,
      [s * 1.859, 2.948, 1.412],
      [s * 1.874, 2.69, 2.797],
    );
    b.panel(
      petrol,
      paint,
      [s * 1.874, 2.69, 2.797],
      [s * 1.859, 2.948, 1.412],
      [s * 1.656, 3.121, 1.55],
      [s * 1.364, 3.113, 2.797],
    );
    b.tube(steel, bottom, corner, 0.058);
    for (const y of [0.5, 1.36, 2.19]) {
      const z = 2.754 - y * 0.495;
      b.box(
        amber,
        [s * 1.717, y, z],
        [0.054, 0.128, 0.088],
        paint,
        0.012,
        0.482,
      );
    }
  }
  b.grid(petrol, paint, 36, boom.length - 1, (u, v) =>
    station(boom, boom[Math.round(v * (boom.length - 1))][0], u * tau),
  );
  b.grid(ink, paint, 20, boom.length - 1, (u, v) =>
    station(
      boom,
      boom[Math.round(v * (boom.length - 1))][0],
      PI + u * PI,
      0.01,
    ),
  );
  b.oval(blackNose, [0, 0.926, 17.712], [0.452, 0.459, 0.208], black);
  b.oval(pearl, [0, 3.202, 10.93], [0.362, 0.22, 0.711], paint);
  for (const z of [5.1, 11.9]) {
    b.tube(steel, [0, 3.178, z], [0, 3.834, z - 0.21], 0.046, alloy, 0.012);
  }
}
const blackNose = 0x354a50;

function hold(b: Batch) {
  const sides = [-1, 1];
  const canvas: Finish = [0.87, 0.025, 0.086];
  // Forward pressure bulkhead, gasketed access hatch and recessed controls.
  b.box(0x374852, [0, 1.26, 13.49], [3.841, 3, 0.118], black);
  b.box(rubber, [0, 0.894, 13.396], [1.054, 1.786, 0.083], black, 0.038);
  b.box(0x6c8185, [0, 0.892, 13.343], [0.953, 1.693, 0.063], paint, 0.031);
  b.box(coal, [0, 1.283, 13.294], [0.506, 0.401, 0.047], black, 0.022);
  b.box(0x38596b, [0, 1.285, 13.266], [0.451, 0.352, 0.021], glass);
  b.box(amber, [0, 1.613, 13.29], [0.338, 0.051, 0.024]);
  b.box(coal, [0.341, 0.77, 13.287], [0.089, 0.201, 0.057], black);
  b.box(steel, [0.267, 0.81, 13.228], [0.238, 0.039, 0.053], alloy);
  for (const s of sides) {
    b.box(steel, [s * 0.586, 1.263, 13.381], [0.054, 2.553, 0.108], alloy);
    b.box(ink, [s * 0.736, 1.426, 13.308], [0.206, 0.473, 0.148]);
    for (let i = 0; i < 4; i++)
      b.box(
        i === 2 ? amber : mint,
        [s * 0.734, 1.302 + i * 0.076, 13.23],
        [0.075, 0.024, 0.021],
        lamp,
      );
  }
  for (let j = 0; j < 4; j++)
    b.box(
      steel,
      [-0.492, 0.276 + j * 0.395, 13.303],
      [0.103, 0.129, 0.048],
      alloy,
    );
  b.box(steel, [0, 1.919, 13.371], [3.3, 0.067, 0.121], alloy);
  b.box(0xffefd7, [0, 2.378, 13.341], [0.685, 0.037, 0.072], lamp);

  // The pressure frames run between the exterior porthole stations.
  b.box(0x39464d, [0, 2.731, 8.16], [2.85, 0.142, 10.71], black);
  for (const s of sides) {
    b.box(0x66767b, [s * 1.759, 1.237, 8.174], [0.167, 2.836, 10.834], black);
    b.box(0x37454c, [s * 1.66, 0.374, 8.174], [0.159, 0.748, 10.8], black);
    b.box(
      0x42545a,
      [s * 1.471, 2.531, 8.136],
      [0.676, 0.305, 10.82],
      black,
      0,
      0,
      0,
      s * 0.532,
    );
    b.box(amber, [s * 1.572, 0.714, 8.16], [0.056, 0.025, 10.729]);
    for (const [x, y, r, dye] of [
      [1.521, 2.17, 0.038, steel],
      [1.501, 2.058, 0.027, 0xbb6327],
      [0.679, 2.547, 0.043, 0x52636c],
    ])
      b.tube(dye, [s * x, y, 2.807], [s * x, y, 13.413], r, alloy, r, 7);
    for (let i = 0; i < 7; i++) {
      const z = 4.25 + i * 1.44;
      const frame = z - 0.72;
      b.box(0x36434d, [s * 1.651, 1.193, frame], [0.117, 2.422, 0.135], paint);
      b.box(steel, [s * 1.558, 1.457, frame], [0.037, 1.376, 0.071], alloy);
      b.tube(
        steel,
        [s * 1.6, 2.233, frame],
        [s * 1.178, 2.634, frame],
        0.085,
        alloy,
        0.085,
        6,
      );
      b.box(mist, [s * 0.616, 2.653, frame], [1.264, 0.098, 0.114], alloy);
      b.box(ink, [s * 1.265, 2.514, z], [0.15, 0.079, 1.034], paint);
      b.box(0xfff6cf, [s * 1.263, 2.475, z], [0.091, 0.051, 0.883], lamp);
      for (const y of [0.836, 1.421, 1.978, 2.15])
        b.box(ink, [s * 1.531, y, frame], [0.024, 0.049, 0.059], black);
      // Concentric pressed aluminium reveal, dark seal and pale sky glass.
      const rings = [
        [1, 1.666],
        [0.927, 1.601],
        [0.826, 1.592],
        [0.768, 1.603],
        [0.702, 1.622],
        [0.003, 1.655],
      ];
      for (let k = 1; k < rings.length; k++) {
        const a = rings[k - 1],
          d = rings[k];
        b.grid(
          [0, 0x455b67, 0x92a6ac, 0x20323c, 0x688393, 0x9abdc5][k],
          k === 5 ? glass : k === 3 ? black : alloy,
          18,
          1,
          (u, v) => {
            const [r, x] = v ? d : a;
            return [
              x * s,
              1.626 + 0.359 * r * sin(u * tau),
              z + 0.325 * r * cos(u * tau),
            ];
          },
          (_x, y) => (k === 5 ? 0.69 + 0.52 * (y - 1.6) : 1),
        );
      }
    }
    // Stowed web seats with folded pans, handrails and buckle plates.
    const end = s > 0 ? 6.278 : 5.874;
    b.tube(
      steel,
      [s * 1.435, 1.059, 2.966],
      [s * 1.435, 1.059, end],
      0.021,
      alloy,
      0.021,
      7,
    );
    for (const z of [3.012, 4.432, end - 0.05]) {
      b.tube(
        steel,
        [s * 1.435, 1.059, z],
        [s * 1.679, 1.059, z],
        0.021,
        alloy,
        0.023,
        6,
      );
      b.tube(
        coal,
        [s * 1.435, 1.059, z - 0.032],
        [s * 1.435, 1.059, z + 0.032],
        0.031,
        black,
        0.031,
        6,
      );
    }
    for (let i = 0; i < 4; i++) {
      const at = 3.176 + i * 0.631;
      b.box(0x562f2c, [s * 1.533, 0.379, at], [0.105, 0.552, 0.594], canvas);
      for (const y of [0.182, 0.566])
        b.box(0xa34b38, [s * 1.458, y, at], [0.069, 0.127, 0.588], canvas);
      for (const hand of sides) {
        b.box(
          0xb7563a,
          [s * 1.425, 0.445, at + hand * 0.181],
          [0.016, 0.725, 0.072],
          canvas,
        );
        b.box(
          steel,
          [s * 1.411, 0.465, at + hand * 0.181],
          [0.022, 0.071, 0.089],
          alloy,
        );
      }
      b.tube(
        steel,
        [s * 1.465, 0.787, at - 0.294],
        [s * 1.465, 0.787, at + 0.294],
        0.024,
        alloy,
        0.024,
        6,
      );
    }
    cargo(b, s, end);

    // Exit jambs sit behind the animated red/green go lights. Exposed
    // actuator rods, fastening tabs and a dark compression seal frame them.
    b.box(steel, [s * 1.769, 1.29, 2.788], [0.302, 2.73, 0.11], alloy, 0.041);
    b.box(0x243a45, [s * 1.596, 1.281, 2.737], [0.164, 2.559, 0.131], black);
    b.box(0x102326, [s * 1.505, 1.255, 2.708], [0.044, 2.466, 0.072], black);
    b.box(0xc06933, [s * 1.704, 1.285, 2.71], [0.027, 2.517, 0.042]);
    for (let i = 0; i < 15; i++) {
      const y = 0.089 + i * 0.167;
      b.box(coal, [s * 1.825, y, 2.72], [0.041, 0.042, 0.027], black);
      if (i % 3 === 0)
        b.box(
          steel,
          [s * 1.526, y + 0.062, 2.656],
          [0.152, 0.046, 0.071],
          alloy,
        );
    }
    for (const y of [0.217, 2.256]) {
      b.box(ink, [s * 1.666, y, 2.655], [0.164, 0.319, 0.078]);
      b.box(0xffedc4, [s * 1.666, y, 2.609], [0.088, 0.211, 0.028], lamp);
    }
    b.box(rubber, [s * 1.586, 1.245, 2.755], [0.213, 0.64, 0.14], black);
    b.tube(
      steel,
      [s * 1.494, 0.083, 2.867],
      [s * 1.494, 0.846, 3.346],
      0.023,
      alloy,
      0.023,
      8,
    );
    b.tube(
      petrol,
      [s * 1.494, 0.483, 3.118],
      [s * 1.494, 0.859, 3.353],
      0.048,
      paint,
      0.048,
      8,
    );
    for (const y of [0.546, 0.791]) {
      const z = 2.815 + y * 0.63;
      b.tube(
        steel,
        [s * 1.494, y - 0.017, z - 0.011],
        [s * 1.494, y + 0.017, z + 0.011],
        0.054,
        alloy,
        0.054,
        7,
      );
    }
  }
  b.box(ink, [0, 2.578, 2.313], [3.451, 0.234, 0.285], paint, 0.056);
  b.box(0xffefd7, [0, 2.46, 2.23], [1.352, 0.04, 0.055], lamp);

  // Flush cargo panels and recessed lashing tracks. Markings finish below
  // y=.003 so the contact patches remain visible even at triple scale.
  b.box(0x1e292f, [0, -0.119, 8.19], [3.65, 0.23, 10.86], black);
  const plate = (
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    color: number,
    finish: Finish,
  ) => {
    b.panel(
      color,
      finish,
      [x - w / 2, y, z - d / 2],
      [x - w / 2, y, z + d / 2],
      [x + w / 2, y, z + d / 2],
      [x + w / 2, y, z - d / 2],
    );
  };
  for (let i = 0; i < 14; i++) {
    const z = 3.155 + 0.756 * i;
    plate(
      0,
      z,
      1.608,
      0.743,
      -0.0006,
      [0x485760, 0x4d5c64, 0x48535d][i % 3],
      black,
    );
    for (const s of sides) {
      plate(s * 0.874, z, 0.122, 0.746, -0.0015, 0x1b2b32, black);
      plate(s * 1.151, z, 0.424, 0.743, -0.0006, 0x46545d, black);
      plate(s * 1.368, z, 0.064, 0.747, 0.0005, amber, paint);
      for (const x of [0.823, 0.926])
        plate(s * x, z, 0.018, 0.746, 0.0013, steel, alloy);
      for (let j = 0; j < 4; j++) {
        const at = z + 0.187 * j - 0.278;
        plate(s * 0.875, at, 0.068, 0.085, 0.0004, 0x738288, alloy);
        plate(s * 0.875, at, 0.032, 0.059, 0.0012, coal, black);
      }
      for (const x of [0.447, 0.688, 1.058]) {
        plate(s * x, z - 0.339, 0.019, 0.018, 0.001, 0x18272b, black);
        plate(s * x, z + 0.339, 0.018, 0.018, 0.001, steel, alloy);
      }
      if (i < 11) {
        plate(s * 1.295, z, 0.047, 0.601, 0.001, ink, paint);
        plate(s * 1.295, z, 0.025, 0.301, 0.0026, 0x82c9bb, lamp);
      }
    }
  }
}

function door() {
  const b = new Batch();
  b.box(ink, [0, -0.09, -1.401], [3.282, 0.181, 2.812], paint, 0.069);
  b.box(coal, [0, -0.02, -1.404], [3.2, 0.04, 2.765], black);
  // One paint layer on each raised tread. Keep the centre unobstructed
  // and continue the deck tracks through the hinge to the trailing edge.
  const sides = [-1, 1];
  for (let j = 0; j < 20; j++) {
    const z = -0.152 - 0.128 * j;
    const center = [0x4a5a64, 0x485762, 0x48565e, 0x43525b][j % 4];
    b.box(center, [0, -0.002, z], [1.608, 0.007, 0.109], black);
    for (const s of sides) {
      b.box(center, [s * 1.118, -0.002, z], [0.383, 0.007, 0.109], black);
      b.box(
        j % 2 ? amber : rubber,
        [s * 1.43, 0.003, z],
        [0.225, 0.012, 0.122],
        paint,
        0,
        0.343 * s,
      );
      b.panel(
        0x687d83,
        alloy,
        [0.84 * s, 0.002, z - 0.025],
        [0.84 * s, 0.002, z + 0.025],
        [0.911 * s, 0.002, z + 0.025],
        [0.911 * s, 0.002, z - 0.025],
      );
      if (j % 4 === 2) {
        // Paired inlaid chevrons point down the ramp.
        for (const hand of sides) {
          const x = s * 1.106,
            edge = x + hand * 0.121;
          b.panel(
            0xe4cc85,
            paint,
            [x, 0.0028, z - 0.049],
            [edge, 0.0028, z + 0.017],
            [edge, 0.0028, z + 0.046],
            [x, 0.0028, z - 0.019],
          );
        }
      }
    }
  }
  for (const s of sides) {
    for (const x of [0.821, 0.926])
      b.box(steel, [s * x, -0.003, -1.398], [0.022, 0.011, 2.723], alloy);
    b.box(
      steel,
      [s * 1.382, -0.177, -1.401],
      [0.153, 0.076, 2.584],
      alloy,
      0.017,
    );
    b.box(0xe06336, [s * 1.19, -0.183, -1.39], [0.109, 0.021, 2.601]);
    b.box(steel, [1.567 * s, 0.004, -1.404], [0.055, 0.047, 2.784], alloy);
    for (let j = 0; j < 7; j++) {
      const z = -0.191 - 0.395 * j;
      b.box(steel, [s * 1.499, -0.089, z], [0.162, 0.101, 0.148], alloy);
      b.box(coal, [s * 1.586, 0.023, z], [0.104, 0.037, 0.202], black);
      b.box(0xffbf5d, [s * 1.586, 0.047, z], [0.066, 0.018, 0.143], lamp);
      b.box(0x88cdca, [s * 1.286, 0.004, z], [0.028, 0.004, 0.228], lamp);
      b.box(rubber, [s * 1.539, -0.183, z], [0.088, 0.019, 0.231], black);
    }
    for (const z of [-2.353, -1.355, -0.361]) {
      b.box(steel, [1.543 * s, -0.104, z], [0.221, 0.105, 0.148], alloy);
    }
    b.box(0xffc258, [s * 0.715, -0.009, -2.712], [1.391, 0.023, 0.042], paint);
  }
  b.box(steel, [0, -0.052, -2.786], [3.266, 0.103, 0.08], alloy);
  return b.geometry();
}

// Stations give span, dihedral, centre of chord, chord length and section height.
type Spar = [number, number, number, number, number];
const mainWing: Spar[] = [
  [0, 3.068, 8.777, 4.212, 0.746],
  [2.124, 3.078, 8.731, 4.146, 0.724],
  [5.18, 3.106, 8.62, 3.764, 0.664],
  [7.468, 3.274, 8.53, 3.295, 0.593],
  [10.742, 3.566, 8.43, 2.614, 0.41],
  [11.03, 3.609, 8.4, 2.54, 0.369],
  [11.712, 3.706, 8.33, 2.29, 0.274],
  [12.041, 3.771, 8.309, 2.083, 0.235],
  [12.279, 3.84, 8.27, 1.53, 0.129],
  [12.353, 3.892, 8.27, 0.291, 0.007],
];
const stabilizer: Spar[] = [
  [0, 3.485, -1.829, 2.535, 0.434],
  [1.257, 3.51, -1.929, 2.244, 0.368],
  [3.927, 3.779, -2.323, 1.497, 0.216],
  [4.588, 3.847, -2.458, 1.297, 0.166],
  [4.876, 3.878, -2.498, 1.026, 0.108],
  [4.992, 3.901, -2.53, 0.229, 0.011],
];
const fin: Spar[] = [
  [2.91, 0, -0.469, 5.273, 0.786],
  [3.57, 0, -0.787, 4.697, 0.68],
  [4.75, 0, -1.502, 3.697, 0.566],
  [6.91, 0, -2.514, 2.178, 0.31],
  [7.061, 0, -2.583, 2.036, 0.281],
  [7.23, 0, -2.707, 1.788, 0.237],
  [7.301, 0, -2.818, 1.384, 0.088],
  [7.328, 0, -2.871, 0.658, 0.007],
];

function foil(b: Batch, profile: Spar[], s: number) {
  const vertical = profile === fin,
    wing = profile === mainWing;
  function sample(t: number, j: number): Point {
    const [span, rise, mid, chord, thickness] = profile[j];
    const x = (1 - cos(t)) * 0.5;
    const h =
      0.5 *
      thickness *
      (sin(t) * (0.971 + 0.45 * cos(t)) +
        0.12 * (vertical ? 0 : 1) * sin(t) ** 2);
    return vertical
      ? [s * h, span, mid + chord * (0.5 - x)]
      : [s * span, rise + h, mid + chord * (0.5 - x)];
  }
  for (let j = 1; j < profile.length; j++) {
    const main = vertical
      ? petrol
      : j < profile.length - 4
        ? pearl
        : j === profile.length - 4
          ? mint
          : j === profile.length - 3
            ? ink
            : coral;
    for (const [a, d, n, c] of [
      [0, 0.297, 4, ink],
      [0.297, 0.36, 1, vertical ? amber : mist],
      [0.36, 2.045, 11, main],
      [2.045, 2.079, 1, vertical ? ink : steel],
      [2.079, PI, 7, vertical ? ink : main],
    ]) {
      b.grid(c, paint, n, 1, (u, v) => sample(lerp(a, d, u), v + j - 1));
      if (!vertical)
        b.grid(c, paint, n, 1, (u, v) => sample(-lerp(a, d, u), v + j - 1));
    }
  }
  if (vertical) {
    b.oval(pearl, [s * 0.25, 5.392, -1.591], [0.052, 0.388, 0.47], paint, 24);
    for (const [y, z] of [
      [5.833, -2.091],
      [6.077, -1.815],
      [6.117, -1.493],
      [5.889, -1.189],
    ])
      b.oval(pearl, [s * 0.211, y, z], [0.063, 0.206, 0.141], paint, 16);
    return;
  }
  if (wing) {
    // Surface coordinates for painted identification and removable wing panels.
    function skin(span: number, chord: number, depth = 0.009): Point {
      const k = profile.findIndex((p) => p[0] >= span);
      const t = Math.acos(1 - 2 * chord);
      const a = sample(t, k - 1),
        d = sample(t, k);
      const y = lerp(a[1], d[1], (span - abs(a[0])) / (abs(d[0]) - abs(a[0])));
      return [
        s * span,
        y + depth,
        lerp(a[2], d[2], (span - abs(a[0])) / (abs(d[0]) - abs(a[0]))),
      ];
    }
    const inkLine = (
      col: number,
      x1: number,
      x2: number,
      y1: number,
      y2: number,
    ) => {
      b.grid(
        col,
        paint,
        Math.max(1, Math.ceil(abs(x1 - x2) * 2)),
        Math.max(1, Math.ceil(abs(y1 - y2) * 13)),
        (u, v) => skin(lerp(x1, x2, u), lerp(y1, y2, v)),
      );
    };
    for (const xx of [2.77, 3.98, 5.17, 6.53, 7.53, 9.13, 10.6]) {
      inkLine(steel, xx, xx + 0.01, 0.062, 0.719);
      inkLine(ink, xx, xx + 0.015, 0.758, 0.992);
    }
    for (const x of [3.012, 4.24, 5.48, 6.91]) {
      const [a, y, z] = skin(x, 0.28);
      b.oval(steel, [a, y, z], [0.147, 0.022, 0.147], alloy, 12);
      b.oval(coral, [a, y + 0.018, z], [0.101, 0.012, 0.101], paint, 12);
    }
    if (s === -1) {
      // K9-16 registration follows the cambers of the starboard panels.
      const segments = [
        [0, 0, 0.61, 0.09],
        [0, 0.46, 0.61, 0.54],
        [0, 0.91, 0.61, 1],
        [0, 0, 0.098, 0.5],
        [0.512, 0, 0.61, 0.5],
        [0, 0.5, 0.098, 1],
        [0.512, 0.5, 0.61, 1],
      ];
      const x0 = 6.826;
      for (const [i, digits] of [
        [0, "35"],
        [1, "012346"],
        [2, "1"],
        [3, "46"],
        [4, "012356"],
      ] as const) {
        const x = x0 + i * 0.783;
        for (const n of digits) {
          const [a, y, c, z] = segments[Number(n)];
          inkLine(ink, x + a, x + c, 0.21 + 0.39 * y, 0.21 + 0.39 * z);
        }
      }
      for (const turn of [-1, 1])
        b.grid(ink, paint, 2, 6, (u, v) =>
          skin(x0 + 0.034 + v * 0.488 + u * 0.116, 0.406 + turn * v * 0.195),
        );
    }
    for (const xx of [2.864, 4.04, 6.53, 7.621, 9.096, 10.628]) {
      const z = lerp(6.6, 7.115, xx / 11),
        y = 3.012 + 0.085 * Math.max(xx - 5, 0);
      b.oval(
        mist,
        [xx * s, y - 0.106, z + 0.151],
        [0.098, 0.131, 0.706],
        paint,
      );
      b.tube(
        steel,
        [xx * s, y - 0.045, z - 0.281],
        [xx * s, y + 0.255, z + 1.414],
        0.016,
      );
    }
    b.oval(
      s > 0 ? 0xff1914 : 0x0dff8d,
      [s * 12.281, 3.84, 8.902],
      [0.099, 0.089, 0.25],
      lamp,
    );
    b.oval(0xffefc6, [s * 8.944, 3.413, 9.944], [0.249, 0.121, 0.113], lamp);
  }
}

function nacelle(b: Batch, x: number) {
  const y = 2.364;
  const rows = [
    [5.683, 0.072, 0.062, 0.409],
    [6.008, 0.314, 0.286, 0.299],
    [6.828, 0.568, 0.561, 0.156],
    [7.3, 0.715, 0.761, 0.048],
    [8.494, 0.764, 0.805, 0.023],
    [9.768, 0.774, 0.786, 0],
    [10.33, 0.769, 0.74, 0],
    [10.51, 0.746, 0.687, -0.023],
    [10.785, 0.651, 0.58, -0.06],
    [10.994, 0.5, 0.456, -0.068],
    [11.096, 0.361, 0.324, -0.047],
    [11.131, 0.064, 0.06, 0],
  ];
  for (let j = 1; j < rows.length; j++) {
    b.grid(
      j <= 5
        ? petrol
        : j === 6
          ? ink
          : j === 7
            ? amber
            : j < 10
              ? coral
              : steel,
      j < 10 ? paint : alloy,
      32,
      1,
      (u, v) => {
        const [z, w, h, h0] = rows[j - 1 + v];
        return [x + w * cos(tau * u), y + h0 + h * sin(tau * u), z];
      },
    );
  }
  b.oval(ink, [x, y - 0.471, 10.817], [0.464, 0.241, 0.205], black);
  b.oval(rubber, [x, y - 0.47, 10.931], [0.423, 0.192, 0.129], black);
  b.tube(steel, [x, y, 10.981], [x, y, 11.418], 0.29, alloy, 0.27, 20);
  for (const s of [-1, 1]) {
    b.tube(
      steel,
      [x + s * 0.642, y - 0.119, 8.41],
      [x + s * 0.922, y - 0.226, 6.775],
      0.201,
      alloy,
      0.259,
      18,
    );
    b.tube(
      coal,
      [x + s * 0.889, y - 0.219, 6.958],
      [x + s * 0.922, y - 0.226, 6.772],
      0.156,
      black,
      0.226,
      18,
    );
    b.oval(
      rubber,
      [x + s * 0.898, y - 0.22, 6.84],
      [0.221, 0.221, 0.042],
      black,
    );
    for (let i = 0; i < 8; i++) {
      b.box(
        coal,
        [x + 0.768 * s, y + 0.086, 9.586 - 0.102 * i],
        [0.021, 0.312, 0.04],
        black,
        0,
        0.252,
      );
    }
  }
  for (const z of [7.313, 8.493, 9.762]) {
    b.add(
      new T.TorusGeometry(z < 8 ? 0.738 : 0.768, 0.014, 4, 32)
        .scale(1, 1.034, 1)
        .translate(x, y, z),
      steel,
      alloy,
    );
  }
}

function spinner() {
  const blades = new Batch();
  blades.oval(steel, [0, 0, 0.095], [0.407, 0.407, 0.592], alloy, 28);
  blades.oval(ink, [0, 0, 0.551], [0.259, 0.259, 0.175], paint, 20);
  for (let i = 0; i < 6; i++) {
    const angle = (i * tau) / 6;
    for (const [a, d, c] of [
      [0.33, 0.58, steel],
      [0.58, 1.953, rubber],
      [1.953, 2.026, pearl],
      [2.026, 2.206, amber],
      [2.206, 2.26, coral],
    ]) {
      blades.grid(c, c === steel ? alloy : black, 10, 6, (u, v) => {
        const r = lerp(a, d, v),
          t = sin((PI * (r - 0.25)) / 2.367);
        const x = (0.077 + 0.126 * t) * cos(u * tau) - 0.028 * r * r * r;
        return [
          r * cos(angle) + x * sin(angle),
          r * sin(angle) - x * cos(angle),
          x * (0.865 - 0.276 * r) + sin(u * tau) * 0.035,
        ];
      });
    }
  }
  return blades.geometry();
}

// A translucent streak follows each propeller so it reads as a spinning
// disk even when the frame rate is close to the blade pass frequency.
function propWake() {
  const g = new T.PlaneGeometry(4.566, 4.566);
  const m = new T.ShaderMaterial({
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;
      void main(){
        float r=length(p);
        if(r>1.||r<.165)discard;
        float m=smoothstep(.88,.891,r)*(1.-smoothstep(.967,1.,r));
        float a=atan(p.y,p.x)*6.;
        float wave=.5+.5*cos(a+r*r*.86);
        gl_FragColor=vec4(mix(vec3(.021,.038,.045),vec3(.99,.52,.057),m),
          (.185+.26*pow(wave,4.))*(1.-smoothstep(.969,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(g, m);
}

export function makeAircraft() {
  const root = new T.Group(),
    b = new Batch(),
    surface = coating();
  root.name = "Pelican Express";
  root.scale.setScalar(transportScale);
  fuselage(b);
  hold(b);
  const rotor = spinner(),
    wake = propWake();
  const rotors: T.Mesh[] = [];
  for (const s of [-1, 1]) {
    for (const profile of [mainWing, stabilizer, fin]) foil(b, profile, s);
    nacelle(b, s * 5.18);
    const hub = new T.Mesh(rotor, surface);
    hub.position.set(s * 5.18, 2.364, 11.246);
    hub.add(wake.clone());
    root.add(hub);
    rotors.push(hub);
  }
  const frame = new T.Mesh(b.geometry(), surface),
    ramp = new T.Mesh(door(), surface);
  ramp.position.set(0, 0, 2.798);
  root.add(frame, ramp);
  const signal = new Batch();
  for (const x of [-1.59, 1.59]) {
    signal.oval(0xffffff, [x, 1.241, 2.667], [0.086, 0.223, 0.09], lamp);
    for (const z of [3.384, 5.69, 7.974, 10.271, 12.58])
      signal.box(0xffffff, [x * 0.797, 2.43, z], [0.066, 0.052, 0.47], lamp);
  }
  const light = surface.clone();
  light.onBeforeCompile = surface.onBeforeCompile;
  const lamps = new T.Mesh(signal.geometry(), light);
  root.add(lamps);
  const beacon = new T.Mesh(
    new T.SphereGeometry(0.129, 12, 8),
    new T.MeshBasicMaterial({ color: 0xff1520 }),
  );
  beacon.position.set(0, 7.363, -2.652);
  root.add(beacon);
  function update(time: number, opening: number, ready = opening > 0.92) {
    const t = T.MathUtils.clamp(opening, 0, 1);
    ramp.rotation.x = 1.075 * (1 - t);
    light.color
      .setHex(ready ? 0x2dff81 : 0xff3021)
      .multiplyScalar(ready ? 1 : 0.56 + 0.44 * cos(time * 13));
    beacon.material.color
      .setHex(0xff1212)
      .multiplyScalar(
        0.64 + 7 * Math.pow(Math.max(0, cos(time * tau * 0.91)), 23),
      );
    rotors[0].rotation.z = time * 92.81;
    rotors[1].rotation.z = 0.585 + time * 92.75;
  }
  update(0, 0);
  return { root, update };
}
