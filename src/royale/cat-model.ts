import * as T from "three";
import { bindSkinDetail, prepareSkin } from "./animal-detail";
import { catMaterial } from "./cat-coat";
import { sampleSwat, swat } from "./cat-swat";

const { sin, cos, PI, abs, sqrt } = Math;
const { lerp, smoothstep, clamp } = T.MathUtils;
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const Color = T.Color;
const tau = 2 * PI;
const gallopLength = 2.5;
const stance = 0.155;
const groundPhase = cos(PI * stance);
const fullWeight = 65535;
const gallopLift = (cycle: number) =>
  Math.max(0, (cos(cycle * tau) + groundPhase) / (1 + groundPhase));
function pulse(u: number, start: number, peak: number, end: number) {
  if (u <= start || u >= end) return 0;
  return u < peak ? smoothstep(u, start, peak) : 1 - smoothstep(u, peak, end);
}
// In a gallop the forefeet land as a pair, followed by the hind feet.
// The short stance travels back at exactly the resident's ground speed.
function gallopStep(cycle: number) {
  const u = cycle - Math.round(cycle);
  // The planted portion straddles the wrap from +0.5 to -0.5.
  if (Math.abs(u) >= (1 - stance) / 2)
    return gallopLength * (0.5 * Math.sign(u) - u);
  const swing = 0.5 + u / (1 - stance);
  return (
    gallopLength *
    (stance * (smoothstep(swing, 0, 1) - 0.5) -
      (1 - stance) * swing * (1 - swing) * (1 - 2 * swing) ** 3)
  );
}
type Link = { index: number; parent?: Link; point: T.Vector3; name: string };
type Skin = Link | [Link, Link, number];
type Paint = [T.Color, number];
type Vertex = { p: T.Vector3; n: T.Vector3; skin: Skin; color: Paint };
const solid = (hex: number, feature = 0): Paint => [new Color(hex), feature];
const ink = solid(0x211920),
  white = solid(0xe4d8c4);
const grey = (value: number, id: number): Paint => [
  new Color(value, value, value),
  id,
];
const coat = (light = 0.78): Paint => grey(light, 1);
const blend = (a: Link, b: Link, mix: number): Skin => [a, b, clamp(mix, 0, 1)];
const vertex = (
  p: T.Vector3,
  n: T.Vector3,
  skin: Skin,
  color: Paint,
): Vertex => ({ p, n, skin, color });

// All lodges share one bind mesh. Each cat owns its skeleton and uniforms.
function sculpt() {
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    features: number[] = [],
    regions: number[] = [];
  let region = 0;
  const indices: number[] = [],
    joints: number[] = [],
    weights: number[] = [];
  const links: Link[] = [];
  const link = (
    name: string,
    x: number,
    y: number,
    z: number,
    parent?: Link,
  ) => {
    const l = { name, index: links.length, parent, point: v(x, y, z) };
    links.push(l);
    return l;
  };
  const pelvis = link("pelvis", 0, 0.54, -0.27);
  const spine = link("spine", 0, 0.55, -0.03);
  const chest = link("chest", 0, 0.54, 0.23);
  const head = link("head", 0, 0.698, 0.354, chest);
  const muzzle = link("muzzle", 0, 0.719, 0.559, head);
  const jaw = link("jaw", 0, 0.666, 0.466, head);
  const cache: Vertex[] = [];
  let seed = 18034;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  function packWeights(skin: Skin) {
    if (!Array.isArray(skin)) {
      joints.push(skin.index, 0, 0, 0);
      weights.push(fullWeight, 0, 0, 0);
      return;
    }

    const mix = Math.round(skin[2] * fullWeight);
    joints.push(skin[0].index, skin[1].index, 0, 0);
    weights.push(fullWeight - mix, mix, 0, 0);
  }

  function put(pt: Vertex, light = 1) {
    const {
      p,
      n,
      color: [c, kind],
      skin,
    } = pt;
    const i = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    colors.push(c.r * light, c.g * light, c.b * light);
    features.push(kind);
    regions.push(region);
    packWeights(skin);
    cache[i] = pt;
    return i;
  }
  // Tapered tufts follow the skin's normal and comb direction. Each tuft
  // takes the weights of its closest root so it cannot split at a joint.
  function hair(
    a: Vertex,
    b: Vertex,
    c: Vertex,
    length: number,
    comb: T.Vector3,
  ) {
    const f = random(),
      g = random() * (1 - f);
    const p = a.p.clone().lerp(b.p, f).lerp(c.p, g);
    // Do not let pale guard hairs pierce the lip seam.
    if (region === 1 && p.z > 0.51 && p.y < 0.674 && abs(p.x) < 0.09) return;
    const n = a.n.clone().lerp(b.n, f).lerp(c.n, g).normalize();
    const axis = comb.clone().addScaledVector(n, -n.dot(comb)).normalize();
    const width = v().crossVectors(n, axis).normalize();
    const l = length * (0.55 + 0.7 * random());
    const end = p
      .clone()
      .addScaledVector(n, l * (0.17 + random() * 0.28))
      .addScaledVector(axis, l)
      .addScaledVector(width, l * (random() - 0.5) * 0.51);
    const root = p.addScaledVector(n, -0.002);
    width.multiplyScalar(0.00038 + random() * 0.001);
    const base = f > 0.5 ? b : g > 0.38 ? c : a;
    const shade = 0.76 + random() * 0.45;
    indices.push(
      put(vertex(root.clone().sub(width), n, base.skin, base.color), shade),
      put(vertex(root.add(width), n, base.skin, base.color), shade),
      put(vertex(end, n, base.skin, base.color), shade * 1.11),
    );
  }
  function surface(
    cols: number,
    rows: number,
    point: (u: number, t: number) => Vertex,
    tuft = 0,
    comb = v(0, -0.7, -1),
  ) {
    const start = positions.length / 3;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        put(point(i / cols, j / rows));
      }
    for (let j = 1; j <= rows; j++)
      for (let i = 1; i <= cols; i++) {
        const a = start + j * (cols + 1) + i;
        const b = a - 1,
          c = a - 1 - cols,
          d = c - 1;
        const one = cache[a],
          two = cache[b],
          three = cache[c],
          four = cache[d];
        const flip =
          two.p
            .clone()
            .sub(one.p)
            .cross(three.p.clone().sub(one.p))
            .dot(one.n) < 0;
        if (flip) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
        if (!tuft) continue;
        const density =
          one.p.distanceTo(two.p) * one.p.distanceTo(three.p) * 7700;
        for (let q = Math.min(12, density) + random(); q >= 1; q--) {
          if (random() < 0.5) hair(one, two, three, tuft, comb);
          else hair(four, two, three, tuft, comb);
        }
      }
    cache.length = start;
  }
  function oval(
    p: T.Vector3,
    r: T.Vector3,
    skin: Skin,
    color: Paint,
    fur = 0,
    cols = 16,
    slant = 0,
  ) {
    surface(
      cols,
      Math.ceil(cols * 0.625),
      (u, t) => {
        const h = PI * (t - 0.5),
          a = u * tau;
        const n = v(cos(a) * cos(h), sin(h), sin(a) * cos(h));
        const loc = n.clone().multiply(r);
        loc.y += slant * loc.x;
        n.divide(r);
        n.x -= slant * n.y;
        return vertex(loc.add(p), n.normalize(), skin, color);
      },
      fur,
    );
  }
  function tube(
    start: T.Vector3,
    via: T.Vector3,
    end: T.Vector3,
    r: number,
    width: number,
    skin: Skin,
    color: Paint,
    cols = 6,
    rows = 6,
  ) {
    const curve = new T.QuadraticBezierCurve3(start, via, end);
    const ref =
      abs(start.y - end.y) > 0.8 * start.distanceTo(end) ? v(1) : v(0, 1);
    surface(cols, rows, (u, t) => {
      const tangent = curve.getTangent(t);
      const across = v().crossVectors(tangent, ref).normalize();
      const side = v().crossVectors(tangent, across);
      const n = across
        .multiplyScalar(cos(tau * u))
        .addScaledVector(side, sin(tau * u));
      return vertex(
        curve.getPoint(t).addScaledVector(n, lerp(r, width, t)),
        n,
        skin,
        color,
      );
    });
  }
  // Catmull-Rom interpolation through transverse anatomical measurements.
  // Nonuniform spacing puts the most detail at the lids, lips and joints.
  function section(rows: number[][], t: number) {
    const f = clamp(t, 0, 1) * (rows.length - 1);
    const i = Math.min(rows.length - 2, Math.floor(f)),
      u = f - i;
    const a = rows[Math.max(i - 1, 0)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[Math.min(rows.length - 1, i + 2)];
    return b.map(
      (q, j) =>
        q +
        0.5 *
          u *
          (c[j] -
            a[j] +
            u *
              (2 * a[j] -
                5 * q +
                4 * c[j] -
                d[j] +
                u * (3 * (q - c[j]) + d[j] - a[j]))),
    );
  }
  // Match the exact surface normal on either side of joins. This is also the
  // local growth direction of the finer undercoat.
  function sculpted(
    position: (u: number, t: number) => T.Vector3,
    u: number,
    t: number,
    out: T.Vector3,
    skin: Skin,
    paint: Paint,
  ) {
    const du = position(u + 0.0001, t).sub(position(u - 0.0001, t));
    const dt = position(u, t + 0.0001).sub(position(u, t - 0.0001));
    const n = du.cross(dt).normalize();
    if (n.lengthSq() < 0.5) n.copy(out).normalize();
    else if (n.dot(out) < 0) n.negate();
    return vertex(position(u, t), n, skin, paint);
  }
  const ruff = link("ruff", 0, 0.628, 0.277, chest);
  // z, centre height, lateral width, dorsoventral depth, sagittal tilt.
  const torso = [
    [-0.467, 0.52, 0, 0, 0],
    [-0.45, 0.526, 0.078, 0.099, 0],
    [-0.388, 0.528, 0.132, 0.169, 0],
    [-0.302, 0.535, 0.161, 0.204, 0],
    [-0.21, 0.534, 0.157, 0.211, 0],
    [-0.11, 0.533, 0.143, 0.205, 0],
    [-0.015, 0.527, 0.144, 0.209, 0],
    [0.083, 0.519, 0.158, 0.22, 0],
    [0.163, 0.514, 0.163, 0.226, 0.06],
    [0.226, 0.527, 0.154, 0.223, 0.31],
    [0.266, 0.57, 0.147, 0.206, 0.65],
    [0.299, 0.636, 0.134, 0.167, 0.89],
    [0.332, 0.698, 0.12, 0.128, 1.08],
    [0.358, 0.743, 0.092, 0.103, 1.1],
    [0.378, 0.785, 0, 0, 1.22],
  ];
  function bodyPoint(u: number, t: number) {
    const [z, y, w, h, ang] = section(torso, t),
      a = u * tau;
    const dorsal = cos(a);
    const width = 0.92 * w * (1 - 0.18 * Math.max(0, -dorsal) ** 2);
    return v(
      width * sin(a),
      y + h * dorsal * cos(ang) * 0.933,
      z - h * dorsal * sin(ang),
    );
  }
  surface(
    48,
    66,
    (u, t) => {
      let skin: Skin;
      if (t < 0.42) skin = blend(pelvis, spine, smoothstep(t, 0.175, 0.42));
      else if (t < 0.65) skin = blend(spine, chest, smoothstep(t, 0.42, 0.65));
      else if (t < 0.8) skin = blend(chest, ruff, smoothstep(t, 0.65, 0.8));
      else skin = blend(ruff, head, smoothstep(t, 0.8, 1));
      return sculpted(
        bodyPoint,
        u,
        t,
        v(sin(u * tau), cos(u * tau), t - 0.5),
        skin,
        coat(0.74 + 0.065 * cos(u * tau)),
      );
    },
    0.026,
    v(0, -0.55, -1),
  );
  region = 1;
  // Unlike an ellipsoid the orbital rims, zygomatic arch, nasal bridge
  // and paired mystacial pads all belong to the same continuous skin.
  // height, width, nape, forward extent.
  const skull = [
    [0.635, 0, 0.382, 0.382],
    [0.651, 0.097, 0.325, 0.472],
    [0.661, 0.122, 0.302, 0.574],
    [0.673, 0.14, 0.282, 0.586],
    [0.693, 0.156, 0.269, 0.588],
    [0.713, 0.167, 0.262, 0.578],
    [0.735, 0.172, 0.252, 0.562],
    [0.756, 0.169, 0.246, 0.555],
    [0.78, 0.161, 0.247, 0.552],
    [0.8, 0.153, 0.253, 0.547],
    [0.829, 0.144, 0.264, 0.535],
    [0.854, 0.13, 0.281, 0.513],
    [0.875, 0.108, 0.303, 0.485],
    [0.891, 0.073, 0.335, 0.455],
    [0.9, 0, 0.4, 0.4],
  ];
  const bell = (a: number, b: number) => Math.exp(-(a * a + b * b));
  function relief(x: number, y: number) {
    const ax = abs(x);
    return (
      0.019 * bell(x / 0.027, (y - 0.722) / 0.031) -
      0.014 * bell((ax - 0.072) / 0.041, (y - 0.766) / 0.026) +
      0.008 * bell((ax - 0.068) / 0.063, (y - 0.801) / 0.019) +
      0.011 * bell((ax - 0.103) / 0.04, (y - 0.733) / 0.024) +
      0.014 * bell((ax - 0.036) / 0.028, (y - 0.683) / 0.029) -
      0.023 * bell((ax - 0.11) / 0.045, (y - 0.686) / 0.031)
    );
  }
  function headPoint(u: number, t: number) {
    const [y0, w, back, front] = section(skull, t),
      a = u * tau;
    const x = w * sin(a),
      d = cos(a),
      f = Math.max(0, d);
    const y =
      y0 +
      f *
        f *
        bell((y0 - 0.662) / 0.012, 0) *
        (0.005 * bell(x / 0.014, 0) -
          0.004 * bell((abs(x) - 0.038) / 0.023, 0));
    const z = lerp(back, front, 0.5 + 0.5 * d) + f * relief(x, y);
    return v(x, y, z);
  }
  function cheek(x: number, y: number) {
    let lo = 2 / 14,
      hi = 1;
    for (let i = 0; i < 10; i++) {
      const m = (lo + hi) / 2;
      if (section(skull, m)[0] < y) lo = m;
      else hi = m;
    }
    const [, w, back, front] = section(skull, (lo + hi) * 0.5);
    const f = sqrt(Math.max(0, 1 - (x / w) ** 2));
    return 0.5 * (front + back + (front - back) * f) + f * relief(x, y);
  }
  surface(
    96,
    56,
    (u, t) => {
      const point = headPoint(u, t);
      const snarl =
        smoothstep(point.z, 0.46, 0.54) *
        (1 - smoothstep(point.y, 0.706, 0.744)) *
        (1 - smoothstep(abs(point.x), 0.068, 0.12));

      return sculpted(
        headPoint,
        u,
        t,
        v(sin(u * tau), t - 0.52, cos(u * tau)),
        blend(muzzle, muzzle, snarl),
        coat(
          0.785 -
            0.12 *
              bell((abs(point.x) - 0.072) / 0.05, (point.y - 0.765) / 0.032),
        ),
      );
    },
    0.014,
    v(0, -0.23, -1),
  );
  const lip = (u: number) => {
    const p = headPoint(0.13 * u, 2 / 14);
    p.x *= 0.95;
    p.y += 0.003 * u * u;
    p.z -= 0.006 * u * u;
    return p;
  };
  // The mandible pivots at the cheek. The darker inner cheeks stretch
  // behind the lips; this leaves no hole into the neck when hissing.
  const chin = (u: number, t: number) => {
    const p = lip(2 * u - 1),
      f = sin(PI * u);
    p.y += 0.002 - (0.02 * f + 0.009) * sin(0.5 * PI * t) + 0.008 * t ** 4;
    p.z -= 0.002 + 0.002 * t + 0.122 * t ** 2 - 0.003 * sin(PI * t);
    p.x *= 0.91 + 0.13 * sin(PI * t);
    return p;
  };
  surface(
    42,
    14,
    (u, t) => sculpted(chin, u, t, v(u - 0.5, -t, 1 - t), jaw, coat(0.78)),
    0.007,
  );
  surface(46, 15, (u, t) => {
    const p = lip(2 * u - 1),
      inner = sin(PI * u);
    p.z -= inner * (0.049 + 0.024 * sin(PI * t));
    p.x *= 1 - 0.109 * t;
    p.y += 0.001;
    const cheek = smoothstep(abs(2 * u - 1), 0.59, 1);
    p.z += 0.011 * cheek * sin(PI * t);
    const color = new Color(0x391921).lerp(new Color(0x924447), cheek);
    return vertex(p, v(2 * u - 1, 0.24, 1).normalize(), blend(muzzle, jaw, t), [
      color,
      6,
    ]);
  });
  // Continue the coat around the oral commissure. Both corners follow
  // the mandible, fading back into the fixed cheek at the zygomatic arch.
  for (const s of [-1, 1]) {
    const jowl = (u: number, t: number) => {
      const p = chin(s > 0 ? 0.882 + 0.118 * u : 0.118 * (1 - u), t);
      p.x += s * 0.017 * u;
      p.y += u * (0.029 + 0.03 * t);
      p.z -= 0.003 * u;
      return p;
    };
    surface(
      12,
      14,
      (u, t) =>
        sculpted(
          jowl,
          u,
          t,
          v(s, -t, 0.6),
          blend(jaw, muzzle, smoothstep(u, 0, 1)),
          coat(0.69),
        ),
      0.009,
    );
  }
  const tongue = (u: number, t: number) => {
    const x = 2 * u - 1;
    const width = 0.036 - 0.006 * t;
    const y = 0.67 + 0.003 * sin(PI * t) - 0.001 * bell(x / 0.115, 0);
    return v(
      x * width,
      y - 0.009 * x * x - 0.003 * t * t,
      0.477 + 0.079 * t * (1 - 0.18 * x * x),
    );
  };
  surface(28, 16, (u, t) => {
    const paint = solid(0xa34b54, 6);
    paint[0].multiplyScalar(0.57 + 0.41 * t);
    return sculpted(tongue, u, t, v(0, 1, 0.25), jaw, paint);
  });
  for (const upper of [false, true]) {
    const bone = upper ? muzzle : jaw;
    const lipline = (u: number, t: number) => {
      const p = lip(2 * u - 1);
      const a = t * tau;
      p.x *= upper ? 1 : 0.91;
      p.z += 0.0027 * cos(a) - (upper ? 0.001 : 0.002);
      p.y += 0.0023 * sin(a);
      return p;
    };
    surface(46, 8, (u, t) =>
      vertex(lipline(u, t), v(0, sin(t * tau), cos(t * tau)), bone, ink),
    );
    surface(44, 8, (u, t) => {
      const p = lip(2 * u - 1);
      p.x *= upper ? 1 : 0.91;
      p.z -= 0.002 + 0.056 * t;
      p.y += (upper ? 1 : -1) * 0.001;
      return vertex(
        p,
        v(0, upper ? -1 : 1, 0.17).normalize(),
        bone,
        solid(upper ? 0x7d343e : 0x82373d, 6),
      );
    });
  }
  const canines = link("canines", 0, 0.666, 0.55, head);
  const lowerTeeth = link("lowerTeeth", 0, 0.66, 0.55, jaw);
  for (const s of [-1, 1]) {
    for (const upper of [false, true]) {
      const length = upper ? 0.029 : 0.02;
      const p = lip(s * (upper ? 0.46 : 0.377));
      p.z -= upper ? 0.009 : 0.016;
      p.y += upper ? 0.007 : -0.005;
      surface(12, 10, (u, t) => {
        const r = (upper ? 0.008 : 0.006) * Math.pow(1 - t, 0.61),
          a = u * tau;
        const n = v(cos(a), upper ? -0.18 : 0.26, sin(a)).normalize();
        const pos = p
          .clone()
          .add(
            v(
              r * cos(a) - s * t * t * 0.004,
              length * t * (upper ? -1 : 1),
              r * sin(a) - 0.006 * t * t,
            ),
          );
        return vertex(pos, n, upper ? canines : lowerTeeth, white);
      });
      for (let j = 0; j < 3; j++) {
        const inc = lip(s * (0.048 + j * 0.078));
        inc.z -= upper ? 0.009 : 0.015;
        inc.y += upper ? 0.0048 : -0.003;
        oval(
          inc,
          v(0.0036, 0.0044, 0.0027),
          upper ? canines : lowerTeeth,
          solid(0xbdaa99),
          0,
          8,
        );
      }
    }
  }
  // Nose leather forms two folded wings over a central groove.
  const nose = (u: number, t: number) => {
    const x = 2 * u - 1,
      w = 0.011 + 0.015 * sqrt(Math.max(0, t)) + 0.005 * sin(PI * t);
    const y =
      0.694 +
      0.028 * t +
      0.008 * x * x -
      0.014 * t * x * x +
      0.0015 * bell(x / 0.24, 0);
    const z =
      0.603 +
      0.004 * sin(PI * t) -
      0.017 * x * x -
      0.021 * t ** 4 -
      0.002 * bell(x / 0.14, 0);
    return v(x * w, y, z);
  };
  surface(36, 16, (u, t) => {
    const vertex = sculpted(
      nose,
      u,
      t,
      v(0, t - 0.65, 1),
      muzzle,
      grey(0.8, 5),
    );
    vertex.color[0].multiplyScalar(0.69 + 0.37 * t);
    return vertex;
  });
  const philtrum = (u: number, t: number) => {
    const x = 0.001 * (u * 2 - 1),
      y = lerp(0.666, 0.697, t);
    return v(x, y, cheek(x, y) + 0.001 + 0.002 * t);
  };
  surface(3, 10, (u, t) =>
    vertex(philtrum(u, t), v(0, 0, 1), muzzle, solid(0x5e3533)),
  );
  for (const s of [-1, 1]) {
    tube(
      v(s * 0.009, 0.703, 0.605),
      v(s * 0.017, 0.711, 0.607),
      v(s * 0.026, 0.707, 0.593),
      0.002,
      0.0031,
      muzzle,
      solid(0x2d1b20),
      8,
      11,
    );
    tube(
      v(s * 0.008, 0.706, 0.606),
      v(s * 0.017, 0.715, 0.605),
      v(s * 0.027, 0.709, 0.591),
      0.0014,
      0.0032,
      muzzle,
      grey(0.87, 5),
      8,
      11,
    );
    const ear = link("ear" + s, s * 0.111, 0.83, 0.383, head);
    const eye = link("eye" + s, s * 0.072, 0.764, 0.54, head);
    const pupil = link("pupil" + s, s * 0.069, 0.764, 0.54, eye);
    region = 5;
    const tuft = link("tuft" + s, s * 0.16, 0.952, 0.341, ear);
    // Fold the wide lower pinna around the temple, then taper to a rounded
    // apex. The inner edge rises like a rolled rim in front of the bowl.
    const pinna = (u: number, t: number) => {
      const a = u * tau,
        dx = cos(a),
        dy = sin(a);
      const q = clamp(t, 0, 1);
      const width =
        (0.083 - 0.032 * q + 0.01 * sin(PI * q)) * sqrt(Math.max(0, 1 - q));
      const cx = 0.109 + 0.057 * q + 0.008 * sin(PI * q);
      const x = cx + width * dx - 0.033 * (1 - smoothstep(q, 0, 0.32));
      const y = 0.779 + 0.21 * q - 0.016 * (1 - q) * dx;
      const rim = 0.009 * bell((abs(dx) - 0.78) / 0.19, 0);
      const cup = 0.014 * bell((dx + 0.03) / 0.57, (q - 0.42) / 0.55);
      const z =
        0.403 -
        0.054 * q -
        0.64 * width * dx +
        sqrt(1 - q) * (0.032 * dy - 0.012 + (dy > 0 ? rim - cup : 0));
      return v(s * x, y, z);
    };
    for (const inside of [true, false]) {
      surface(
        23,
        28,
        (u, t) => {
          const turn = 0.5 * (inside ? 0.061 + u * 0.878 : 0.939 + u * 1.122);
          const a = tau * turn,
            dx = cos(a),
            dy = sin(a);
          const rim = smoothstep(Math.abs(dx), 0.59, 0.979);
          const shade =
            0.42 +
            0.35 * t +
            0.27 * rim -
            0.11 * bell((dx - 0.15) / 0.41, (t - 0.23) / 0.17);
          return sculpted(
            pinna,
            turn,
            t,
            v(s * dx, 0.14, dy),
            ear,
            inside ? grey(shade, 7) : coat(0.83 - 0.15 * t),
          );
        },
        0.012,
        v(s * 0.25, 1, -0.41),
      );
    }
    // Long light ear furniture follows both rolled edges into the bowl.
    for (const fold of [-1, 1]) {
      for (let j = 0; j < 52; j++) {
        const d = random(),
          q = 0.19 + d * 0.586;
        const p = pinna(
          fold > 0 ? 0.079 + random() * 0.033 : 0.401 + random() * 0.02,
          q,
        );
        tube(
          p,
          p
            .clone()
            .add(v(-s * fold * (0.008 + random() * 0.014), 0.018, 0.012)),
          p
            .clone()
            .add(
              v(
                -s * fold * (0.009 + random() * 0.034),
                0.013 + 0.033 * random(),
                0.006 + 0.014 * random(),
              ),
            ),
          0.00046,
          0.00007,
          ear,
          solid(0xcfbfa8),
          3,
          3,
        );
      }
    }
    for (let i = 0; i < 11; i++) {
      const p = pinna(random(), 0.888 + random() * 0.09);
      tube(
        p,
        p.clone().add(v(0.004 * s, 0.023, -0.003)),
        p
          .clone()
          .add(
            v(0.006 * s + 0.003 * random(), 0.024 + 0.016 * random(), -0.01),
          ),
        0.00072,
        0.00008,
        tuft,
        coat(0.54),
        3,
        3,
      );
    }
    region = 1;
    const eyeX = 0.072,
      eyeY = 0.764;
    // Lens, limbus and wet rim use the same local coordinates. The lids
    // bridge onto the brow with a gradual fade of the blink weights.
    const aperture = (x: number, upper: boolean) => {
      const arch = Math.max(0, 1 - x * x);
      return (
        0.0048 * x +
        (upper ? 0.0186 * Math.pow(arch, 0.79) : -0.0215 * Math.pow(arch, 0.53))
      );
    };
    const lens = (dx: number, dy: number) => {
      const x = s * (eyeX + dx),
        y = eyeY + dy;
      const depth =
        0.01 * (1 - (dx / 0.0345) ** 2 - ((dy - 0.15 * dx) / 0.026) ** 2);
      return v(x, y, cheek(x, y) + 0.0023 + depth);
    };
    const iris = (u: number, t: number) => {
      const k = 2 * u - 1;
      return lens(0.0345 * k, lerp(aperture(k, false), aperture(k, true), t));
    };
    surface(46, 27, (u, t) => {
      const k = 2 * u - 1,
        y = lerp(aperture(k, false), aperture(k, true), t);
      const r = Math.hypot(k, y / 0.035),
        a = Math.atan2(y, k * 0.0345);
      const striae =
        1 +
        0.14 * sin(82 * a + 1.6 * sin(14 * a)) +
        0.07 * cos(128 * a + r * 4);
      const shade =
        (0.86 - 0.43 * r - 0.21 * (t - 0.5)) *
        striae *
        (0.32 + 0.68 * smoothstep(t, 0, 0.2) * (1 - smoothstep(t, 0.7, 1)));
      return sculpted(iris, u, t, v(0.24 * s, 0, 1), eye, grey(shade, 2));
    });
    const retina = (u: number, t: number) => {
      const a = tau * u,
        y = t * sin(a),
        x = t * cos(a) * (1 - 0.29 * y * y);
      return lens(0.011 * x - 0.0025, 0.017 * y - 0.0015).add(
        v(0, 0, 0.00221 + 0.00039 * (1 - t * t)),
      );
    };
    surface(34, 8, (u, t) =>
      sculpted(retina, u, t, v(0.24 * s, 0, 1), pupil, solid(0x090b0d, 4)),
    );
    for (const upper of [true, false]) {
      const lid = (u: number, t: number) => {
        const k = 2 * u - 1,
          dist = Math.max(0, 1 - k * k);
        const point = lens(k * 0.0345, aperture(k, upper));
        point.x += s * 0.016 * k * t;
        point.y +=
          (upper ? 1 : -1) * t * (0.017 * dist + 0.001) + k * t * 0.005;
        const face = cheek(point.x, point.y);
        point.z = lerp(point.z + 0.001, face - 0.001, t) + 0.0024 * sin(t * PI);
        return point;
      };
      const edge = upper ? 0.26 : 0.147;
      for (const rim of [true, false]) {
        surface(42, rim ? 3 : 7, (u, d) => {
          const t = rim ? d * edge : lerp(edge, 1, d);
          return sculpted(
            lid,
            u,
            t,
            v(0.2 * s, upper ? -0.18 : 0.18, 1),
            blend(eye, muzzle, t),
            rim ? ink : coat(0.44 + 0.37 * t),
          );
        });
      }
    }
    for (const [x, y, r] of [
      [-0.01, 0.009, 0.0023],
      [-0.006, 0.011, 0.00096],
      [0.013, -0.012, 0.0007],
    ]) {
      const p = lens(x * s, y);
      p.z += 0.0026;
      oval(p, v(r, r, 0.0013), eye, solid(0xfaf8eb, 3), 0, 9);
    }
    for (let i = 0; i < 10; i++) {
      const x = s * (0.031 + (i % 5) * 0.009 + 0.003 * random());
      const y =
        0.677 + 0.012 * Math.floor(i / 5) + 0.005 * random() + 0.036 * abs(x);
      const p = v(x, y, cheek(x, y));
      oval(p, v(0.00137, 0.00112, 0.00081), muzzle, solid(0x473b32), 0, 5);
      const d = i / 10 - 0.45;
      tube(
        p,
        p
          .clone()
          .add(
            v(
              s * (0.064 + 0.029 * random()),
              0.009 + 0.066 * d + 0.012 * random(),
              0.016 + 0.022 * random(),
            ),
          ),
        v(
          s * (0.193 + random() * 0.075),
          0.632 + 0.125 * d + 0.058 * random(),
          0.469 + 0.101 * random(),
        ),
        0.00047,
        0.000065,
        muzzle,
        solid(0xb7ac9a),
        3,
        7,
      );
    }
    for (let i = 0; i < 5; i++) {
      const x = s * (0.06 + i * 0.006),
        y = 0.805 + 0.006 * random();
      const p = v(x, y, cheek(x, y));
      tube(
        p,
        p.clone().add(v(0.019 * s, 0.03, 0.021)),
        p
          .clone()
          .add(v((0.038 + i * 0.014) * s, 0.065 + random() * 0.041, -0.015)),
        0.00033,
        0.00004,
        head,
        solid(0xa69687),
        3,
        6,
      );
    }
  }
  // Each leg is lofted from the shoulder or pelvis through the joint
  // centres into the pads. The four toes share one continuous sole.
  for (const s of [-1, 1]) {
    for (const front of [true, false]) {
      region = front ? 2 : 3;
      const x = s * (front ? 0.12 : 0.134);
      const upper = front
        ? link("shoulder" + s, x, 0.537, 0.235, chest)
        : link("hip" + s, x, 0.515, -0.283, pelvis);
      const lower = front
        ? link("elbow" + s, x, 0.312, 0.157, upper)
        : link("knee" + s, x, 0.342, -0.176, upper);
      const hock = front ? lower : link("hock" + s, x, 0.185, -0.367, lower);
      const paw = front
        ? link("paw" + s, x, 0.078, 0.268, lower)
        : link("hind" + s, x, 0.078, -0.324, hock);
      // height, fore-aft offset, width, depth
      const limb = front
        ? [
            [0.666, 0.223, 0, 0],
            [0.627, 0.232, 0.046, 0.078],
            [0.573, 0.234, 0.067, 0.111],
            [0.507, 0.226, 0.075, 0.11],
            [0.424, 0.209, 0.072, 0.097],
            [0.353, 0.181, 0.068, 0.084],
            [0.309, 0.178, 0.061, 0.071],
            [0.258, 0.198, 0.054, 0.061],
            [0.212, 0.221, 0.048, 0.054],
            [0.165, 0.241, 0.045, 0.049],
            [0.124, 0.254, 0.044, 0.048],
            [0.096, 0.263, 0.045, 0.049],
          ]
        : [
            [0.671, -0.29, 0, 0],
            [0.624, -0.29, 0.061, 0.09],
            [0.56, -0.285, 0.084, 0.126],
            [0.5, -0.27, 0.094, 0.142],
            [0.439, -0.254, 0.099, 0.149],
            [0.372, -0.245, 0.096, 0.141],
            [0.323, -0.249, 0.085, 0.134],
            [0.276, -0.28, 0.071, 0.103],
            [0.224, -0.327, 0.055, 0.075],
            [0.185, -0.356, 0.047, 0.061],
            [0.13, -0.35, 0.04, 0.05],
            [0.096, -0.338, 0.042, 0.049],
          ];
      const z = paw.point.z;
      limb.push(
        [0.078, z + 0.006, 0.05, 0.058],
        [0.061, z + 0.022, 0.057, 0.076],
        [0.043, z + 0.031, 0.061, 0.086],
        [0.026, z + 0.035, 0.06, 0.085],
        [0.009, z + 0.038, 0.051, 0.069],
        [0.003, z + 0.032, 0.031, 0.039],
        [0.002, z + 0.03, 0, 0],
      );
      const legPoint = (u: number, t: number) => {
        const [y, cz, w, d] = section(limb, t),
          a = u * tau;
        const lateral = cos(a),
          toe = sin(a);
        const fold = smoothstep(t, 0.665, 0.786) * Math.max(0, toe);
        const grooves =
          fold *
          (bell(lateral / 0.061, 0) + bell((abs(lateral) - 0.49) / 0.065, 0));
        const proximal = 1 - smoothstep(t, 0.18, 0.56);
        return v(
          x * (1 - proximal * 0.23) + w * lateral * (1 - 0.085 * proximal),
          y - 0.005 * grooves * smoothstep(y, 0.006, 0.02),
          cz + d * toe - 0.011 * grooves,
        );
      };
      surface(
        34,
        40,
        (u, t) => {
          const ring = t * (limb.length - 1);
          let skin: Skin;
          if (ring < 3)
            skin = blend(
              front ? chest : pelvis,
              upper,
              smoothstep(ring, 0.3, 3),
            );
          else if (ring < 7.5)
            skin = blend(upper, lower, smoothstep(ring, 4.1, 7.5));
          else if (ring < 10)
            skin = blend(lower, hock, smoothstep(ring, 7.5, 10));
          else skin = blend(hock, paw, smoothstep(ring, 10, 12.5));
          return sculpted(
            legPoint,
            u,
            t,
            v(cos(tau * u), 0.3 - t, sin(tau * u)),
            skin,
            coat(0.75 - 0.17 * smoothstep(t, 0.83, 1)),
          );
        },
        0.012,
        v(0, -1, 0.28),
      );
      if (front) {
        const claws = link("claws" + s, x, 0.041, z + 0.096, paw);
        for (let i = 0; i < 4; i++) {
          const dx = (i - 1.5) * 0.026;
          const root = v(x + dx, 0.042, z + 0.097 - Math.abs(dx) * 0.286);
          tube(
            root,
            root.clone().add(v(0, 0.001, 0.04)),
            root.clone().add(v(0, -0.025, 0.046)),
            0.0052,
            0.00023,
            claws,
            solid(0xc9bb9f),
            7,
            8,
          );
        }
      }
      const pad = solid(0x714e49);
      oval(v(x, 0.009, z + 0.021), v(0.032, 0.009, 0.031), paw, pad, 0, 10);
      for (let i = 0; i < 4; i++) {
        const dx = (i - 1.5) * 0.026;
        oval(
          v(x + dx, 0.012, z + 0.079 - abs(dx) * 0.43),
          v(0.012, 0.012, 0.017),
          paw,
          pad,
          0,
          8,
        );
      }
    }
  }
  region = 4;
  const tail: Link[] = [];
  for (let i = 0; i < 9; i++)
    tail.push(link("tail" + i, 0, 0.573, -0.389 - 0.092 * i, pelvis));
  surface(
    20,
    54,
    (u, t) => {
      const at = t * 9,
        a = tau * u,
        i = Math.min(8, Math.floor(at));
      const r =
        (0.043 + 0.013 * sin(PI * t) - 0.013 * t * t) *
        Math.sqrt(Math.min(1, (1 - t) * 17));
      return vertex(
        v(r * cos(a), 0.573 + r * sin(a), -0.389 - t * 0.828),
        v(cos(a), sin(a), -0.22 * t ** 4).normalize(),
        blend(tail[i], tail[Math.min(8, i + 1)], at - i),
        coat(0.76),
      );
    },
    0.032,
    v(0, 0, -1),
  );
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("feature", new T.Uint8BufferAttribute(features, 1));
  geometry.setAttribute("region", new T.Uint8BufferAttribute(regions, 1));
  geometry.setAttribute(
    "skinWeight",
    new T.Uint16BufferAttribute(weights, 4, true),
  );
  geometry.setAttribute("skinIndex", new T.Uint8BufferAttribute(joints, 4));

  const { levels } = prepareSkin(geometry, (i) => regions[i] * 8 + features[i]);
  return { levels: [geometry, ...levels], links };
}

let template: ReturnType<typeof sculpt> | undefined;
export function makeCat(id: number) {
  const { levels, links } = (template ??= sculpt());
  const root = new T.Group();
  root.name = "House cat " + id;
  const { material, aggression } = catMaterial(id);
  const mesh = new T.SkinnedMesh(levels[0], material);
  const updateDetail = bindSkinDetail(mesh, levels);
  mesh.name = "Tabby";
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.boundingSphere = new T.Sphere(v(0, 0.61, 0), 1.58);
  const bones = links.map((l) => {
    const bone = new T.Bone();
    bone.name = l.name;
    bone.position.copy(l.point);
    if (l.parent) bone.position.sub(l.parent.point);
    return bone;
  });
  const named: Record<string, T.Bone> = {};
  links.forEach(({ parent, name }, i) => {
    (parent ? bones[parent.index] : mesh).add(bones[i]);
    named[name] = bones[i];
  });
  root.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  const phase = id * 2.39996;
  const { spine, chest, head, jaw } = named;
  const sides = [-1, 1].map((s) => ({
    s,
    ear: named["ear" + s],
    eye: named["eye" + s],
    arm: named["shoulder" + s],
    elbow: named["elbow" + s],
    pupil: named["pupil" + s],
    claws: named["claws" + s],
    knee: named["knee" + s],
    paw: named["paw" + s],
    hip: named["hip" + s],
    hock: named["hock" + s],
    hind: named["hind" + s],
  }));
  const tail = Array.from({ length: 9 }, (_, i) => named["tail" + i]);
  // Stable lengths in bind space. Use the same joint solver for the
  // planted support paws, active paw and the folded crouch.
  const rootQ = new T.Quaternion(),
    lowerQ = new T.Quaternion();
  const axis = v(),
    bend = v(),
    segment = v(),
    joint = v(),
    start = v(),
    goal = v(),
    sole = v(),
    pole = v();
  function chain(top: T.Bone, mid: T.Bone, end: T.Bone) {
    const upper = mid.position.clone(),
      lower = end.position.clone();
    const baseUpper = upper.length(),
      baseLower = lower.length();
    upper.normalize();
    lower.normalize();
    return (
      base: T.Bone,
      from: T.Vector3,
      at: T.Vector3,
      pole: T.Vector3,
      endQ: T.Quaternion,
      fold = 0,
    ) => {
      const l1 = baseUpper * (1 - 0.194 * fold),
        l2 = baseLower * (1 - 0.194 * fold);
      axis.subVectors(at, from);
      const length = axis.length();
      axis.normalize();
      bend.copy(pole).addScaledVector(axis, -pole.dot(axis)).normalize();
      const along = (length * length + l1 * l1 - l2 * l2) / (2 * length);
      const height = sqrt(Math.max(0, l1 * l1 - along * along));
      joint.copy(axis).multiplyScalar(along).addScaledVector(bend, height);
      segment.subVectors(at, from).sub(joint);
      rootQ.setFromUnitVectors(upper, bend.copy(joint).normalize());
      lowerQ.setFromUnitVectors(lower, bend.copy(segment).normalize());
      top.quaternion.copy(base.quaternion).invert().multiply(rootQ);
      mid.quaternion.copy(rootQ).invert().multiply(lowerQ);
      end.quaternion.copy(lowerQ).invert().multiply(endQ);
      mid.position.copy(joint).applyQuaternion(rootQ.invert());
      end.position.copy(segment).applyQuaternion(lowerQ.invert());
    };
  }
  const skeleton = sides.map((side) => ({
    ...side,
    front: chain(side.arm, side.elbow, side.paw),
    rear: chain(side.hip, side.knee, side.hock),
  }));
  // Head width, ear size, fur volume, tail thickness and ear tips. Shape
  // variation is kept local to the skeleton so the shared mesh stays valid.
  const [width, ears, fluff, brush, tips] = [
    [1, 1, 1, 1, 0.6],
    [1.04, 0.99, 1.05, 1.08, 0.72],
    [0.907, 1.13, 0.91, 0.77, 0.24],
    [0.971, 1.04, 0.97, 0.94, 0.46],
    [1.035, 0.97, 1.22, 1.39, 1.17],
    [0.984, 1.02, 1.02, 1.11, 0.65],
    [1.06, 1.04, 1.31, 1.46, 1.59],
    [1.097, 0.89, 1.16, 1.19, 0.47],
  ][id % 8];
  head.scale.set(width, 0.96 + 0.04 * width, 1.08 - 0.08 * width);
  named.ruff.scale.set(fluff, 1, 1 + 0.32 * (fluff - 1));
  spine.scale.x = 0.54 + 0.46 * fluff;
  for (const { s, ear } of sides) {
    ear.scale.set(ears, ears, ears);
    named["tuft" + s].scale.y = tips;
  }
  const hockQ = new T.Quaternion(),
    pawQ = new T.Quaternion(),
    pawEuler = new T.Euler();
  const lowPrev = new T.Quaternion(),
    tailLow = new T.Quaternion(),
    tailAngles = new T.Euler();
  const wrist = new Array<number>(6);
  function pose(
    time: number,
    anger: number,
    swipe: number,
    side: number,
    stride = 0,
    crouch = 0,
    travel = time * 2,
    lowTarget = 0,
    leap = 0,
  ) {
    const t = time + phase,
      a = clamp(anger, 0, 1),
      p = clamp(swipe, 0, 1);
    const idle = 1 - a;
    const load = smoothstep(p, 0, 0.13) * (1 - smoothstep(p, 0.13, swat.apex));
    const rearUp =
      smoothstep(p, 0.055, swat.apex) * (1 - smoothstep(p, 0.355, 0.73));
    const strike =
      smoothstep(p, 0.24, swat.contact) *
      (1 - smoothstep(p, swat.contact, 0.69));
    const follow =
      smoothstep(p, 0.38, swat.follow) * (1 - smoothstep(p, swat.follow, 0.84));
    const dip =
      lowTarget *
      smoothstep(p, swat.apex, swat.contact) *
      (1 - smoothstep(p, swat.contact, 0.65));
    if (p) sampleSwat(p, wrist);
    const engaged = smoothstep(p, 0, 0.14) * (1 - smoothstep(p, 0.82, 1));
    // The view moves the root on its ballistic arc from .12 to .89.
    // Compress against the ground, push from the haunches, then absorb
    // the landing at the shoulders. A swipe can take over during recovery.
    const jump = smoothstep(leap, 0, 0.1) * (1 - smoothstep(leap, 0.91, 1));
    const free = 1 - engaged;
    const brace = pulse(leap, 0, 0.071, 0.18) * free;
    const rise = pulse(leap, 0.08, 0.265, 0.51) * free;
    const extend = pulse(leap, 0.12, 0.495, 0.86) * free;
    const dive = pulse(leap, 0.48, 0.72, 0.929) * free;
    const absorb = pulse(leap, 0.806, 0.925, 1) * free;
    const run = (1 - jump) * free;
    const gait = clamp(stride, 0, 1) * run;
    const c = clamp(crouch, 0, 1) * (1 - gait) * run * idle;
    // The paw planted for half the cycle moves back by the exact distance
    // covered, both on a charge and on the slower return to cover.
    const strideLength = 0.625;
    const cycle = (travel / strideLength) * tau + phase;
    // Keep the cadence under six cycles/s even when overtaking a sprinter.
    // Alternate between gathering and stretching the spine in suspension.
    const gallop = smoothstep(stride, 1, 2) * run;
    const beat = travel / gallopLength + phase / tau;
    const flex = gallop * sin(beat * tau);
    const bob =
      0.013 * (gait - gallop) * cos(cycle * 2) -
      gallop * (0.04 + 0.041 * cos(beat * tau * 2));
    const breath = 0.005 * sin(3.2 * t);
    const blink = idle * Math.pow(Math.max(0, cos(1.74 * t + 0.38)), 168);
    const huff = 0.5 + 0.5 * sin(time * 12.7 + phase);
    aggression.value = smoothstep(a, 0.09, 0.89);
    const pelvis = named.pelvis;
    // Load the opposite shoulder, then pivot up off both hind feet. The
    // free foreleg folds in while the striking shoulder slides forward.
    pelvis.position.set(
      -side * 0.036 * load,
      0.54 + bob - 0.234 * c - 0.046 * load + 0.027 * rearUp,
      -0.27 +
        0.012 * c +
        0.067 * strike -
        0.045 * load +
        0.059 * dip +
        0.045 * flex,
    );
    spine.position.z = -0.03 - 0.032 * rearUp + 0.073 * strike + 0.091 * dip;
    spine.rotation.x = -0.52 * rearUp;
    spine.position.y =
      0.55 +
      0.65 * bob +
      breath +
      0.076 * a +
      0.061 * flex -
      0.073 * gallop -
      0.044 * strike -
      0.262 * c +
      0.129 * rearUp -
      0.061 * load;
    spine.scale.y = 1 + 0.096 * a - 0.052 * strike - 0.056 * c;
    chest.position.set(
      side * (0.025 * strike - 0.066 * load - 0.029 * rearUp),
      0.54 +
        bob +
        breath -
        0.026 * a +
        0.342 * rearUp -
        0.052 * load -
        0.041 * strike -
        0.282 * c,
      0.23 -
        0.033 * a +
        0.123 * strike +
        0.127 * dip -
        0.067 * rearUp -
        0.043 * load +
        0.026 * c -
        0.045 * flex,
    );
    chest.rotation.set(
      0.16 * a - 0.78 * rearUp + 0.227 * c,
      -side * (0.28 * strike - 0.14 * rearUp + 0.19 * follow),
      side * (0.24 * rearUp + 0.08 * load - 0.24 * follow),
    );
    // The shoulder blades and pelvis separate as the arched back uncoils.
    // Counter-rotate the neck to keep the gaze on the target.
    const pitch = -0.22 * rise - 0.1 * extend + 0.205 * dive;
    pelvis.position.y +=
      -0.137 * brace - 0.072 * rise + 0.055 * dive - 0.079 * absorb;
    pelvis.position.z += 0.052 * brace - 0.061 * extend + 0.036 * absorb;
    spine.position.y -= 0.084 * brace + 0.113 * extend + 0.091 * absorb;
    spine.rotation.x += pitch;
    chest.position.y +=
      -0.076 * brace + 0.054 * rise - 0.049 * dive - 0.135 * absorb;
    chest.position.z += -0.044 * brace + 0.066 * extend + 0.025 * dive;
    chest.rotation.x += pitch;
    head.position.y = 0.158 - 0.041 * c - 0.048 * extend + 0.037 * absorb;
    head.rotation.set(
      0.026 * sin(2.7 * t) -
        0.224 * a +
        0.035 * huff * a -
        0.262 * c +
        0.89 * rearUp +
        0.08 * follow -
        pitch +
        0.157 * extend +
        0.098 * dive,
      -0.145 * sin(1.44 * t) * idle +
        side * (0.19 * strike - 0.15 * rearUp + 0.15 * follow),
      0.034 * sin(1.91 * t) * idle - side * (0.19 * rearUp - 0.18 * follow),
    );
    // The upper lip pulls back before the jaw opens. The whisker pads
    // and nose leather ride the same muscles, while teeth stay on the skull.
    const curl =
      smoothstep(a, 0.035, 0.78) * (0.76 + 0.18 * huff + 0.15 * strike);
    named.muzzle.position.y = 0.021 + 0.003 * curl;
    named.muzzle.scale.set(
      1 + 0.045 * curl,
      1 - 0.112 * curl,
      1 - 0.044 * curl,
    );
    const reveal = smoothstep(a, 0.09, 0.46);
    named.canines.scale.y = named.lowerTeeth.scale.y = 0.06 + 0.94 * reveal;
    named.canines.position.y = -0.032 + 0.0058 * curl;
    named.canines.position.z = 0.196 - 0.038 * (1 - reveal);
    named.lowerTeeth.position.z = 0.084 - 0.038 * (1 - reveal);
    jaw.rotation.x = -0.012 + a * (0.52 + 0.089 * huff + 0.093 * strike);
    for (const {
      s,
      ear,
      eye,
      pupil,
      arm,
      hip,
      hind,
      claws,
      front,
      rear,
    } of skeleton) {
      eye.rotation.z = s * 0.077 * curl;
      eye.scale.y = (1 - 0.91 * blink) * (1 - 0.075 * a + 0.041 * strike);
      pupil.scale.x = 0.91 + 0.105 * sin(0.83 * t) + 0.21 * c - 0.165 * a;
      ear.rotation.set(
        -a * 0.55 + 0.038 * cos(t * 4 + s) - 0.22 * extend,
        s * (-0.34 * a + 0.126 * sin(2 * t + s)),
        s * (-0.68 * a - 0.087 * Math.pow(Math.max(0, cos(t * 3.11 + s)), 18)),
      );
      const trot = gait - gallop;
      const offset = ((strideLength * trot) / tau) * Math.asin(s * cos(cycle));
      const frontBeat = beat + s * 0.043,
        rearBeat = beat + 0.49 + s * 0.052;
      // The trailing foot follows a little later. Keep both pairs planted
      // outside the flight interval, regardless of which side is leading.
      const lead = (id % 2 ? s : -s) * 0.017;
      const tuck = pulse(leap, 0.12, 0.26 + lead, 0.49) * free;
      const reach = pulse(leap, 0.246 + lead, 0.551 + lead, 0.89) * free;
      const trail = pulse(leap, 0.12, 0.444 - lead, 0.765) * free;
      const gather = pulse(leap, 0.512 - lead, 0.715 - lead, 0.89) * free;
      const lift =
        0.091 * trot * Math.max(0, -s * sin(cycle)) ** 2 +
        0.18 * gallop * gallopLift(frontBeat);
      const rearLift =
        0.098 * trot * Math.max(0, s * sin(cycle)) ** 2 +
        0.193 * gallop * gallopLift(rearBeat);
      const hockFlex =
        (0.49 * rearLift) / 0.098 + 0.81 * c - 1.28 * trail + 0.89 * gather;
      hockQ.setFromAxisAngle(axis.set(1, 0, 0), -hockFlex);
      hind.quaternion.setFromAxisAngle(axis, hockFlex + 0.79 * trail);
      start.copy(hip.position).add(pelvis.position);
      sole.set(
        0.134 * s,
        0.078 + rearLift + 0.314 * trail + 0.206 * gather,
        -0.324 -
          offset +
          0.152 * c +
          gallop * gallopStep(rearBeat) -
          0.422 * trail +
          0.166 * gather,
      );
      goal.copy(hind.position).applyQuaternion(hockQ).negate().add(sole);
      rear(pelvis, start, goal, pole.set(s * 0.165, 0, 1), hockQ);
      const active = side === s;
      const hit = active ? strike : 0;
      arm.position.z =
        0.005 + (active ? 0.077 * rearUp + 0.048 * strike : 0) + 0.064 * reach;
      arm.position.y = -0.003 + (active ? 0.033 * rearUp : -0.029 * rearUp);
      start
        .copy(arm.position)
        .applyQuaternion(chest.quaternion)
        .add(chest.position);
      if (active && p) {
        const [x, y, z, flex, turn, roll] = wrist;
        goal.set(s * x, y + lift - 0.155 * dip, z + offset + 0.185 * dip);
        pawEuler.set(flex, s * turn, s * roll);
      } else {
        goal.set(
          s * (0.12 - 0.034 * c + 0.028 * rearUp),
          0.078 + lift + 0.371 * rearUp,
          0.268 +
            offset +
            0.052 * c +
            0.144 * rearUp +
            gallop * gallopStep(frontBeat),
        );
        pawEuler.set(0.91 * rearUp, -s * 0.18 * rearUp, 0);
      }
      goal.x += s * 0.036 * tuck;
      goal.y += 0.309 * tuck + 0.317 * reach;
      goal.z += -0.056 * tuck + (0.494 + lead) * reach;
      pawEuler.x += 0.94 * tuck - 0.18 * reach;
      pawQ.setFromEuler(pawEuler);
      claws.scale.z = 0.12 + 0.88 * Math.max(hit, reach);
      front(
        chest,
        start,
        goal,
        pole.set(
          s *
            (0.064 +
              0.16 * tuck +
              0.2 * c +
              (active ? 0.61 : 0.14) * rearUp +
              0.48 * follow),
          -0.46 - 0.56 * rearUp - 0.75 * reach,
          -1,
        ),
        pawQ,
        c,
      );
    }
    // Each segment pivots about its own centreline rather than inheriting
    // the preceding segment’s thickness. Even a bushy tail can wrap cleanly
    // around the hind feet without growing as the joints turn.
    lowPrev.identity();
    for (let i = 0; i < tail.length; i++) {
      const b = tail[i],
        tip = i / 8;
      const high =
        (i === 0 ? 0.545 - 0.59 * a : 0.147 - 0.097 * a) -
        0.233 * tip ** 4 +
        0.049 * sin(t * 3.24 - tip * 2) +
        strike * 0.059 +
        (i === 0 ? 1 : 0.12) * (0.35 * dive - 0.24 * rise + 0.159 * absorb);
      const swish =
        (0.08 + 0.22 * tip * tip) * sin(t * 2.68 - tip * 3.4) +
        a * 0.125 * sin(10.3 * t - 2 * tip);
      b.quaternion.setFromEuler(tailAngles.set(high, swish, 0, "XYZ"));
      const pitch = -0.847 * (1 - smoothstep(tip, -0.12, 0.744)) + 0.051 * tip;
      const yaw =
        (id % 2 ? 1 : -1) *
        (0.177 + tip * 3.22 + 0.26 * tip * tip * sin(3.11 * t - tip));
      tailLow.setFromEuler(tailAngles.set(pitch, yaw, 0, "YXZ"));
      b.quaternion.slerp(lowPrev.invert().multiply(tailLow), c);
      lowPrev.copy(tailLow);
      b.scale.x = b.scale.y = brush * (1 + 0.18 * a);
      if (i) {
        const prev = tail[i - 1];
        b.quaternion.premultiply(prev.quaternion);
        b.position
          .set(0, 0, -0.092)
          .applyQuaternion(prev.quaternion)
          .add(prev.position);
      }
    }
  }
  pose(0, 0, 0, 1);
  return {
    root,
    pose,
    updateDetail,
    paws: sides.flatMap(({ paw, hind }) => [paw, hind]),
  };
}
