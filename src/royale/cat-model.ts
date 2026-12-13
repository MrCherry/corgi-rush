import * as T from "three";

const { sin, cos, PI, abs, sqrt } = Math;
const { lerp, smoothstep, clamp } = T.MathUtils;
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const { Color } = T;
const tau = 2 * PI;
type Link = { index: number; parent?: Link; point: T.Vector3; name: string };
type Skin = Link | [Link, Link, number];
type Paint = [T.Color, number];
type Vertex = { p: T.Vector3; n: T.Vector3; skin: Skin; color: Paint };
const solid = (hex: number, feature = 0): Paint => [new Color(hex), feature];
const ink = solid(0x201413),
  dark = solid(0x14090d),
  white = solid(0xf7ebd8);
const coat = (light: number): Paint => [new Color(light, light, light), 1];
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
    features: number[] = [];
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
  const jaw = link("jaw", 0, 0.658, 0.45, head);
  const cache: Vertex[] = [];
  let seed = 18034;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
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
    if (Array.isArray(skin)) {
      joints.push(skin[0].index, skin[1].index, 0, 0);
      weights.push(1 - skin[2], skin[2], 0, 0);
    } else {
      joints.push(skin.index, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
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
    const n = a.n.clone().lerp(b.n, f).lerp(c.n, g).normalize();
    const axis = comb.clone().addScaledVector(n, -n.dot(comb)).normalize();
    const width = v().crossVectors(n, axis).normalize();
    const l = length * (0.55 + 0.7 * random());
    const end = p
      .clone()
      .addScaledVector(n, l * (0.28 + random() * 0.43))
      .addScaledVector(axis, l)
      .addScaledVector(width, l * (random() - 0.5) * 0.51);
    const root = p.addScaledVector(n, -0.002);
    width.multiplyScalar(0.0011 + random() * 0.0023);
    const base = f > 0.5 ? b : g > 0.38 ? c : a;
    const shade = 0.67 + random() * 0.57;
    indices.push(
      put(vertex(root.clone().sub(width), n, base.skin, base.color), shade),
      put(vertex(root.add(width), n, base.skin, base.color), shade),
      put(vertex(end, n, base.skin, base.color), shade * 1.35),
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
          one.p.distanceTo(two.p) * one.p.distanceTo(three.p) * 4800;
        for (let q = Math.min(8, density) + random(); q >= 1; q--) {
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
  function stripe(t: number) {
    return smoothstep(sin(t), 0.27, 0.91);
  }
  // Barrel, tucked flank, croup and shoulder flow into one continuous skin.
  surface(
    44,
    56,
    (u, t) => {
      const a = tau * u,
        z = lerp(-0.467, 0.392, t);
      const waist = 1 - 0.23 * Math.exp(-((z + 0.025) ** 2) / 0.013);
      const end = Math.sqrt(
        Math.max(0, 1 - Math.max(0, 1 - 5.3 * Math.min(t, 1 - t)) ** 2),
      );
      const x = 0.178 * end * waist * sin(a),
        h = cos(a);
      const y =
        0.53 + 0.21 * end * h * (h < 0 ? waist : 1) + 0.022 * cos(z * 11);
      const n = v(
        sin(a),
        h,
        1.9 * (Math.max(0, 1 - 5.3 * (1 - t)) - Math.max(0, 1 - 5.3 * t)),
      ).normalize();
      const color =
        0.56 +
        0.07 * cos(13 * z) -
        0.455 *
          stripe(49 * z + 2.2 * sin(9 * z + h * 4) + h * 2.7) *
          smoothstep(h, -0.68, 0.36);
      return vertex(
        v(x, y, z),
        n,
        z < -0.03
          ? blend(pelvis, spine, smoothstep(z, -0.382, -0.03))
          : blend(spine, chest, smoothstep(z, -0.03, 0.236)),
        h < -0.79 ? white : coat(color),
      );
    },
    0.039,
  );
  oval(
    v(0, 0.63, 0.292),
    v(0.155, 0.197, 0.16),
    blend(chest, head, 0.36),
    coat(0.6),
    0.033,
    24,
  );
  oval(v(0, 0.523, 0.341), v(0.116, 0.177, 0.084), chest, white, 0.033, 22);
  // A broad skull and high cheekbones taper down to a short upper lip.
  surface(
    58,
    36,
    (u, t) => {
      const a = tau * u,
        h = PI * (t - 0.5);
      const n = v(cos(a) * cos(h), sin(h), sin(a) * cos(h));
      const x = 0.181 * n.x * (1 - 0.09 * n.y),
        y = 0.754 + 0.145 * n.y,
        z = 0.404 + 0.148 * n.z;
      const ax = abs(x);
      let pigment =
        0.54 -
        0.42 *
          stripe(ax * 117 + sin(25 * y + ax * 24) * 0.87) *
          smoothstep(y, 0.778, 0.842);
      if (y < 0.77 && ax > 0.085)
        pigment -= 0.37 * stripe(y * 151 - ax * 17 + 2.3 * sin(z * 18));
      if (y < 0.78 && y > 0.705 && ax < 0.127 && ax > 0.035 && z > 0.494)
        pigment += 0.25;
      return vertex(v(x, y, z), n, head, y < 0.68 ? white : coat(pigment));
    },
    0.019,
    v(0, -0.23, -1),
  );
  oval(v(0, 0.665, 0.498), v(0.085, 0.041, 0.069), blend(head, jaw, 0.5), dark);
  oval(v(0, 0.649, 0.506), v(0.076, 0.032, 0.075), jaw, white, 0.008, 20);
  oval(v(0, 0.664, 0.519), v(0.073, 0.021, 0.068), jaw, ink);
  oval(v(0, 0.671, 0.525), v(0.051, 0.017, 0.05), jaw, solid(0xbf5764));
  const canines = link("canines", 0, 0.67, 0.564, head);
  for (const s of [-1, 1]) {
    const ear = link("ear" + s, s * 0.124, 0.836, 0.38, head);
    const eye = link("eye" + s, s * 0.074, 0.766, 0.526, head);
    // Concave pinnae with a soft curved rim, dark apex and peach interior.
    surface(
      26,
      21,
      (u, t) => {
        const a = tau * u,
          w = (0.076 - 0.024 * t) * Math.pow(1 - t, 0.62);
        const center = 0.112 + 0.055 * t + 0.017 * sin(PI * t);
        const front = sin(a) > 0;
        const x = s * (center + w * cos(a)),
          y = 0.814 + 0.191 * t;
        const z =
          0.385 -
          0.058 * t -
          0.044 * s * w * cos(a) +
          (front ? 0.045 : 0.054) * sin(a) * (1 - t) -
          0.034 * Math.max(0, sin(a)) ** 4 * sin(PI * t);
        const n = v(s * cos(a), 0.28, sin(a)).normalize();
        const inner = front && sin(a) > 0.53 && t > 0.154 && t < 0.88;
        return vertex(
          v(x, y, z),
          n,
          ear,
          inner ? solid(0xa86666) : coat(0.47 - 0.32 * t),
        );
      },
      0.014,
      v(s * 0.46, 1, 0.2),
    );
    for (let i = 0; i < 8; i++) {
      const d = i / 7 - 0.5;
      tube(
        v(s * (0.139 + d * 0.081), 0.847, 0.414),
        v(s * (0.145 + d * 0.077), 0.876, 0.427),
        v(s * (0.144 + d * 0.102), 0.903 + random() * 0.031, 0.394),
        0.0025,
        0.00025,
        ear,
        white,
        4,
        3,
      );
    }
    // Eye sockets, radial irises, tapered pupils, tear lines and catchlights.
    const ey = eye.point;
    const eyePoint = (x: number, y: number, z: number) =>
      v(s * x, y + x * 0.18, z - x * 0.32).add(ey);
    surface(44, 14, (u, t) => {
      const a = tau * u,
        dx = cos(a) * t,
        dy = sin(a) * t;
      const h = 0.037 * dy * (1 - 0.43 * dx * dx);
      const pupil =
        abs(dx) < 0.226 * Math.pow(Math.max(0, 1 - dy * dy), 0.7) && t < 0.84;
      const color = pupil
        ? solid(0x09090d)
        : t > 0.87
          ? ink
          : solid(0x9bad52, 2);
      if (color[1] === 2)
        color[0].multiplyScalar(
          (0.96 + 0.18 * sin(174 * a) - 0.28 * dy) * (1 - 0.31 * t),
        );
      return vertex(
        eyePoint(0.044 * dx, h, 0.022 * (1 - t * t)),
        v(s * (dx + 0.31), dy, 1).normalize(),
        eye,
        color,
      );
    });
    oval(
      eyePoint(-s * 0.012, 0.013, 0.0189),
      v(0.0068, 0.0068, 0.0032),
      eye,
      solid(0xffffff, 3),
      0,
      9,
    );
    oval(
      eyePoint(-s * 0.002, 0.019, 0.0167),
      v(0.003, 0.003, 0.002),
      eye,
      solid(0xffffff, 3),
      0,
      7,
    );
    tube(
      eyePoint(-0.047, -0.01, -0.003),
      eyePoint(-0.005, 0.074, 0.026),
      eyePoint(0.051, 0.003, -0.003),
      0.011,
      0.005,
      eye,
      coat(0.32),
      8,
      12,
    );
    oval(
      v(s * 0.044, 0.698, 0.539),
      v(0.057, 0.044, 0.055),
      head,
      white,
      0.007,
      24,
    );
    tube(
      v(s * 0.055, 0.67, 0.564),
      v(s * 0.057, 0.653, 0.559),
      v(s * 0.049, 0.632, 0.553),
      0.009,
      0.0005,
      canines,
      white,
      10,
      7,
    );
    tube(
      v(s * 0.049, 0.674, 0.563),
      v(s * 0.048, 0.684, 0.571),
      v(s * 0.041, 0.697, 0.57),
      0.006,
      0.0004,
      jaw,
      white,
      8,
      4,
    );
    for (let j = 0; j < 12; j++) {
      const t = j / 11;
      const p = v(
        s * (0.044 + 0.011 * (j % 3)),
        0.683 + 0.023 * t,
        0.59 - 0.006 * (j % 3),
      );
      oval(p, v(0.0017, 0.0017, 0.0017), head, ink, 0, 6);
      tube(
        p,
        p.clone().add(v(s * 0.095, 0.015 + 0.057 * (t - 0.45), 0.06)),
        v(
          s * (0.247 + random() * 0.099),
          0.587 + 0.21 * t,
          0.475 + random() * 0.101,
        ),
        0.0011,
        0.00023,
        head,
        white,
        4,
        7,
      );
    }
    for (let j = 0; j < 3; j++)
      tube(
        v(s * 0.073, 0.818, 0.519),
        v(s * (0.1 + 0.024 * j), 0.883, 0.546),
        v(s * (0.155 + 0.026 * j), 0.932 - 0.017 * j, 0.48),
        0.0012,
        0.00018,
        head,
        white,
        4,
        6,
      );
    // Haunch, bent hock and flat hind paw.
    const hip = link("hip" + s, s * 0.142, 0.5, -0.277, pelvis);
    const hock = link("hock" + s, s * 0.142, 0.212, -0.324, hip);
    const hind = link("hind" + s, s * 0.142, 0.078, -0.324, hock);
    oval(
      v(s * 0.125, 0.409, -0.277),
      v(0.102, 0.194, 0.146),
      blend(hip, pelvis, 0.18),
      coat(0.39),
      0.035,
      22,
    );
    oval(
      v(s * 0.137, 0.26, -0.303),
      v(0.065, 0.13, 0.08),
      blend(hip, hock, 0.32),
      coat(0.46),
      0.023,
    );
    oval(
      v(s * 0.142, 0.16, -0.324),
      v(0.047, 0.143, 0.054),
      hock,
      coat(0.59),
      0.022,
    );
    const shoulder = link("shoulder" + s, s * 0.12, 0.537, 0.235, chest);
    const wrist = link("wrist" + s, s * 0.12, 0.27, 0.25, shoulder);
    const paw = link("paw" + s, s * 0.12, 0.078, 0.268, wrist);
    surface(
      24,
      28,
      (u, t) => {
        const a = tau * u;
        const r =
          (0.043 + 0.042 * t ** 3 + 0.013 * (1 - t)) *
          Math.sqrt(Math.min(1, 8 * t, 9 * (1 - t)));
        const y = 0.059 + 0.546 * t;
        const z = 0.263 - 0.067 * sin(t * PI) + 0.019 * t;
        const skin =
          y < 0.192
            ? blend(paw, wrist, smoothstep(y, 0.075, 0.192))
            : blend(wrist, shoulder, smoothstep(y, 0.207, 0.335));
        return vertex(
          v(s * 0.12 + r * cos(a), y, z + r * sin(a)),
          v(cos(a), t > 0.9 ? 0.4 : 0, sin(a)).normalize(),
          skin,
          y < 0.15 ? white : coat(0.52 - 0.33 * stripe(y * 71 + cos(a)) * 0.8),
        );
      },
      0.017,
      v(0, -1, 0.1),
    );
    for (const front of [true, false]) {
      const z = front ? 0.29 : -0.295;
      const x = s * (front ? 0.12 : 0.142);
      const bone = front ? paw : hind;
      oval(v(x, 0.054, z), v(0.062, 0.054, 0.084), bone, white, 0.011);
      for (let i = -1; i <= 1; i++) {
        const toe = v(x + i * 0.031, 0.036, z + 0.058 - 0.01 * i * i);
        oval(toe, v(0.024, 0.034, 0.044), bone, white, 0.005, 10);
        if (front)
          tube(
            toe.clone().add(v(0, 0.016, 0.027)),
            toe.clone().add(v(0, 0.017, 0.055)),
            toe.clone().add(v(0, -0.014, 0.06)),
            0.006,
            0.0004,
            bone,
            solid(0xc9be9e),
            6,
            4,
          );
      }
    }
  }
  // Nose leather, nostrils and central cleft.
  surface(26, 14, (u, t) => {
    const a = tau * u,
      h = t * PI - PI / 2;
    return vertex(
      v(
        0.031 * cos(a) * cos(h) * (1 + 0.63 * sin(h)),
        0.721 + 0.019 * sin(h),
        0.593 + 0.015 * sin(a) * cos(h),
      ),
      v(cos(a) * cos(h), sin(h), sin(a) * cos(h)),
      head,
      solid(0x8c4c49),
    );
  });
  for (const s of [-1, 1])
    oval(
      v(s * 0.016, 0.721, 0.605),
      v(0.008, 0.0038, 0.003),
      head,
      ink,
      0,
      10,
      s * 0.23,
    );
  tube(
    v(0, 0.709, 0.594),
    v(0, 0.687, 0.583),
    v(0, 0.675, 0.57),
    0.0028,
    0.0016,
    head,
    ink,
  );
  const tail: Link[] = [];
  for (let i = 0; i < 9; i++)
    tail.push(
      link("tail" + i, 0, 0.573, -0.389 - 0.092 * i, i ? tail[i - 1] : pelvis),
    );
  surface(
    20,
    54,
    (u, t) => {
      const at = t * 9,
        a = tau * u,
        i = Math.min(8, Math.floor(at));
      const r =
        (0.046 + 0.023 * sin(PI * t)) * Math.sqrt(Math.min(1, (1 - t) * 17));
      return vertex(
        v(r * cos(a), 0.573 + r * sin(a), -0.389 - t * 0.828),
        v(cos(a), sin(a), -0.22 * t ** 4).normalize(),
        blend(tail[i], tail[Math.min(8, i + 1)], at - i),
        t > 0.917 ? coat(0.074) : coat(0.42 - 0.35 * stripe(t * 53)),
      );
    },
    0.046,
    v(0, 0, -1),
  );
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  for (const [name, data, size] of [
    ["position", positions, 3],
    ["color", colors, 3],
    ["normal", normals, 3],
    ["feature", features, 1],
    ["skinWeight", weights, 4],
  ] as const)
    geometry.setAttribute(name, new T.Float32BufferAttribute(data, size));
  geometry.setAttribute("skinIndex", new T.Uint16BufferAttribute(joints, 4));
  return { geometry, links };
}

let template: ReturnType<typeof sculpt> | undefined;
const pelts = [0xbba998, 0xe08d42, 0x697587, 0xb69475, 0x716054, 0xb8bec3];
export function makeCat(id: number) {
  const { geometry, links } = (template ??= sculpt());
  const root = new T.Group();
  root.name = "House cat " + id;
  const aggression = { value: 0 };
  const tint = { value: new Color(pelts[id % pelts.length]) };
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.89,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.catRage = aggression;
    shader.uniforms.catTint = tint;
    const varying = "varying float catPart; varying vec3 catPos;\n";
    shader.vertexShader =
      "attribute float feature;\n" +
      varying +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
     #include <begin_vertex>
     catPart=feature;
     catPos=position;
   `,
      );
    shader.fragmentShader =
      varying +
      "uniform float catRage; uniform vec3 catTint;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      float fur=1.-step(.01,abs(catPart-1.));
      float iris=smoothstep(1.7,2.,catPart)*(1.-step(2.5,catPart));
      float glint=step(2.5,catPart);
      float detail=1.-smoothstep(.002,.009,length(fwidth(catPos)));
      float fleck=fract(52.982*fract(dot(floor(catPos*vec3(745.,142.,324.)),vec3(.06711,.005837,.0441))));
      diffuseColor.rgb*=mix(vec3(1.),catTint*(1.+detail*(fleck-.5)*.49),fur);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.009,.001),iris*catRage);
      float coverage=smoothstep(.15,.55,length(vViewPosition));
      if(coverage<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))>coverage)discard;
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
       #include <normal_fragment_maps>
       if (!gl_FrontFacing && fur>.5) normal=-normal;
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
       #include <roughnessmap_fragment>
       roughnessFactor=mix(roughnessFactor,.16,iris);
    `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
       #include <emissivemap_fragment>
       totalEmissiveRadiance+=iris*mix(vec3(.073,.092,.008),vec3(2.65,.006,.001),catRage)+vec3(glint*.78);
    `,
        );
  };
  const mesh = new T.SkinnedMesh(geometry, material);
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
    wrist: named["wrist" + s],
    paw: named["paw" + s],
    hip: named["hip" + s],
    hock: named["hock" + s],
    hind: named["hind" + s],
  }));
  const tail = Array.from({ length: 9 }, (_, i) => named["tail" + i]);
  const rootDelta = v(),
    target = v(),
    restArm = v(0, -0.459, 0.033),
    restLength = restArm.length();
  restArm.normalize();
  const inverse = new T.Quaternion(),
    planted = new T.Quaternion();
  function pose(
    time: number,
    anger: number,
    swipe: number,
    side: number,
    stride = 0,
  ) {
    const t = time + phase,
      a = clamp(anger, 0, 1),
      p = clamp(swipe, 0, 1);
    const idle = 1 - a;
    // At 3.2 cycles/s each paw travels 31.25 cm in stance at 2 m/s.
    const cycle = time * tau * 3.2 + phase;
    const gait =
      clamp(stride, 0, 1) *
      (1 - smoothstep(p, 0, 0.14) * (1 - smoothstep(p, 0.82, 1)));
    const bob = 0.013 * gait * cos(cycle * 2);
    named.pelvis.position.y = 0.54 + bob;
    const load = smoothstep(p, 0, 0.2) * (1 - smoothstep(p, 0.2, 0.4));
    const strike = smoothstep(p, 0.19, 0.42) * (1 - smoothstep(p, 0.46, 0.88));
    const recover = smoothstep(p, 0.48, 0.7) * (1 - smoothstep(p, 0.72, 1));
    const huff = 0.5 + 0.5 * sin(time * 12.7 + phase);
    const blink = idle * Math.pow(Math.max(0, cos(1.74 * t)), 160);
    aggression.value = smoothstep(a, 0.09, 0.89);
    spine.position.y =
      0.55 + 0.6 * bob + 0.007 * sin(t * 3.47) + 0.092 * a - 0.064 * strike;
    spine.scale.y = 1 + 0.17 * a - 0.096 * strike;
    chest.position.y =
      0.54 +
      bob +
      0.006 * sin(t * 3.47) -
      a * 0.024 +
      0.025 * load +
      0.024 * strike;
    chest.position.z = 0.23 - 0.055 * a + 0.176 * strike - 0.024 * load;
    chest.position.x = side * (0.056 * strike - 0.023 * load);
    chest.rotation.set(
      0.16 * a - 0.195 * strike,
      -side * (0.19 * strike - 0.094 * load),
      side * (0.065 * strike + 0.07 * load),
    );
    head.rotation.set(
      0.035 * sin(2.7 * t) - 0.19 * a + 0.045 * huff * a,
      -0.09 * sin(1.44 * t) * idle + 0.18 * side * strike,
      0.053 * sin(1.91 * t) * idle - 0.077 * side * strike,
    );
    named.canines.scale.y = 0.12 + 0.88 * a;
    jaw.rotation.x = -0.134 + a * (0.66 + 0.11 * huff + 0.148 * strike);
    for (const { s, ear, eye, arm, wrist, paw, hip, hock, hind } of sides) {
      // A diagonal pair bears weight while the other pair swings through.
      const offset = ((0.15625 * gait * 2) / PI) * Math.asin(s * cos(cycle));
      const lift = 0.091 * gait * Math.max(0, -s * sin(cycle)) ** 2;
      const rearLift = 0.098 * gait * Math.max(0, s * sin(cycle)) ** 2;
      const bend = (0.46 * rearLift) / 0.098;
      const dz = -0.047 - offset - 0.134 * sin(bend);
      const dy = -0.422 + rearLift - bob + 0.134 * cos(bend);
      hip.rotation.x = Math.atan2(-dz, -dy) - Math.atan2(0.047, 0.288);
      hock.position
        .set(0, dy, dz)
        .applyQuaternion(inverse.copy(hip.quaternion).invert());
      hock.rotation.x = -bend - hip.rotation.x;
      hind.rotation.x = bend;

      eye.scale.y = (1 - 0.93 * blink) * (1 - 0.18 * a + 0.095 * strike);
      ear.rotation.set(
        -a * 0.73 + 0.034 * cos(t * 4 + s),
        s * (-0.26 * a + 0.117 * sin(2 * t + s)),
        s * (-0.83 * a - 0.07 * Math.pow(Math.max(0, cos(t * 3.11 + s)), 18)),
      );
      // Pin the resting paws to their bind points as the shoulders roll.
      // Blend the selected paw out of its constraint during the wind-up.
      const moving =
        side === s ? smoothstep(p, 0, 0.135) * (1 - smoothstep(p, 0.79, 1)) : 0;
      rootDelta
        .copy(arm.position)
        .applyQuaternion(chest.quaternion)
        .add(chest.position);
      inverse.copy(chest.quaternion).invert();
      target
        .set(0.12 * s, 0.078 + lift, 0.268 + offset)
        .sub(rootDelta)
        .applyQuaternion(inverse);
      const reach = lerp(
        target.length() / restLength,
        1 + 0.093 * strike - 0.167 * recover - 0.15 * load,
        moving,
      );
      planted.setFromUnitVectors(restArm, target.normalize());
      arm.rotation.set(
        -1.36 * load - 1.455 * strike - 0.68 * recover,
        s * (0.42 * load - 0.24 * strike - 0.14 * recover),
        s * (0.67 * load - 0.045 * strike + 0.21 * recover),
      );
      arm.quaternion.slerp(planted, 1 - moving);
      wrist.position.set(0, -0.267 * reach, 0.015 * reach);
      paw.position.set(0, -0.192 * reach, 0.018 * reach);
      wrist.rotation.set(
        (0.97 * load - 0.07 * strike + 0.51 * recover) * moving,
        -s * 0.2 * strike * moving,
        s * 0.12 * strike * moving,
      );
      paw.rotation.set(
        0.96 * load + 1.34 * strike + 0.45 * recover,
        0,
        -s * 0.33 * strike,
      );
      paw.quaternion.slerp(planted.invert().multiply(inverse), 1 - moving);
    }
    for (let i = 0; i < tail.length; i++) {
      const b = tail[i],
        tip = i / 8;
      b.rotation.x =
        (i === 0 ? 0.53 - 0.55 * a : 0.147 - 0.097 * a) -
        0.233 * tip ** 4 +
        0.074 * sin(t * 3.24 - tip * 2) +
        strike * 0.059;
      b.rotation.y =
        (0.08 + 0.22 * tip * tip) * sin(t * 2.68 - tip * 3.4) +
        a * 0.125 * sin(10.3 * t - 2 * tip);
      // Enlarge the root once so child scales never compound.
      if (!i) b.scale.x = b.scale.y = 1 + 0.25 * a;
    }
  }
  pose(0, 0, 0, 1);
  return { root, pose };
}
