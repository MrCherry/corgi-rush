import { SceneTextures } from "./scene-textures";
import * as T from "three";
import { elevationAt, incline } from "./ground";
import { elevationGLSL, groundMap } from "./height-map";
import { shelters, type Shelter } from "./shelters";
import { streetChests, roofChests, giftHeight, type Gift } from "./loot";
import { markers } from "./prize-icons";
import { pickupScale } from "./collectibles";
import { regions } from "./regions";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

type Point = { x: number; z: number };
type Circle = Point & { r: number };
const { sin, cos, PI } = Math;
const tau = 2 * PI;
const spectrum = [
  0xff2263, 0xff9834, 0xffe737, 0x33ffa1, 0x24dfff, 0x5966ff, 0xd644ff,
];

// Bake the colored parts into one geometry per toy. The groundward falloff
// keeps contact detail under strong sky illumination.
class Model {
  material: number[] = stone;
  pieces: T.BufferGeometry[] = [];
  add(
    g: T.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
    const geo = g;
    if (!geo.index)
      geo.setIndex(
        Array.from({ length: geo.getAttribute("position").count }, (_, i) => i),
      );

    const n = geo.getAttribute("normal");
    const pos = geo.getAttribute("position");
    const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2);
    const surface = new T.BufferAttribute(new Float32Array(pos.count * 4), 4);
    geo.setAttribute("uv", uv);
    geo.setAttribute("surfaceFinish", surface);
    const colors = new Float32Array(n.count * 3);
    const dye = new T.Color(color);
    for (let i = 0; i < n.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i),
        y = pos.getY(i);
      if (Math.abs(n.getY(i)) > 0.7 || this.material[2] === 3)
        uv.setXY(i, x + 0.47, z + 0.5);
      else uv.setXY(i, x * 0.84 + z * 0.67 + 0.5, y + 0.2);
      surface.setXYZW(
        i,
        this.material[0],
        this.material[1],
        this.material[2],
        this.material[3],
      );
      const value = 0.9 + 0.1 * n.getY(i);
      colors[i * 3] = dye.r * value;
      colors[i * 3 + 1] = dye.g * value;
      colors[i * 3 + 2] = dye.b * value;
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    this.pieces.push(geo);
  }
  orb(
    color: number,
    x: number,
    y: number,
    z: number,
    a: number,
    b = a,
    c = a,
    angle = 0,
    tilt = 0,
    detail = a > 0.22 ? 16 : a > 0.1 ? 10 : 5,
  ) {
    this.add(
      new T.SphereGeometry(1, detail, Math.ceil(detail * 0.65)).scale(a, b, c),
      color,
      x,
      y,
      z,
      tilt,
      angle,
    );
  }
  band(color: number, y: number, r: number, h: number, bottom = r) {
    this.add(new T.CylinderGeometry(r, bottom, h, 36), color, 0, y, 0);
  }
  hoop(
    color: number,
    y: number,
    r: number,
    t: number,
    arc = tau,
    rotation = 0,
  ) {
    this.add(
      new T.TorusGeometry(
        r,
        t,
        t < 0.03 ? 4 : 7,
        Math.ceil((48 * arc) / tau),
        arc,
      ),
      color,
      0,
      y,
      0,
      -PI / 2,
      rotation,
    );
  }
  line(color: number, r: number, a: number[], b: number[]) {
    const start = new T.Vector3().fromArray(a),
      end = new T.Vector3().fromArray(b);
    const mid = start.clone().lerp(end, 0.5);
    const q = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      end.clone().sub(start).normalize(),
    );
    this.add(
      new T.CylinderGeometry(r, r, start.distanceTo(end), 7).applyQuaternion(q),
      color,
      mid.x,
      mid.y,
      mid.z,
    );
  }
  box(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    this.add(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  lathe(color: number, profile: number[][], count = 32, organic = false) {
    const shell = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      count,
    );
    if (organic) {
      const p = shell.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        p.setXYZ(
          i,
          x * (1 + 0.024 * sin(7 * z + 4 * x)) + 0.035 * y,
          y + 0.018 * sin(9 * x + 2 * z) + 0.011 * cos(6 * z + 3 * x),
          z * (1 + 0.032 * sin(4 * x - 5 * z)),
        );
      }
      shell.computeVertexNormals();
    }
    this.add(shell, color);
  }
  finish() {
    return mergeGeometries(this.pieces);
  }
}

// One lit draw per prop family, with roughness, metalness, grain and
// self-illumination baked separately for each piece of the model.
const stone = [0.91, 0.02, 0, 0],
  wood = [0.74, 0.01, 1, 0],
  cloth = [0.94, 0, 2, 0];
const iron = [0.39, 0.67, 0, 0],
  brass = [0.32, 0.56, 0, 0],
  paint = [0.47, 0.15, 0, 0];
const rubber = [0.82, 0.02, 0, 0],
  glass = [0.15, 0.42, 0, 0.07],
  paper = [0.75, 0, 2, 2.4];
const lamp = [0.23, 0.09, 0, 3.8],
  wax = [0.59, 0, 3, 0],
  chalk = [0.9, 0, 4, 0];
const charcoal = 0x262b2c,
  alloy = 0x909897,
  bronze = 0xba8649,
  canvas = 0xe8dfc7;
let finish: T.MeshStandardMaterial | undefined;
function surfaces() {
  if (finish) return finish;
  const loader = new SceneTextures().setPath("/royale/toys/");
  function grain(file: string) {
    const map = loader.load(file + ".webp");
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  }
  const pores = grain("sandstone_cracks"),
    oak = grain("rough_wood"),
    linen = grain("rough_linen");
  finish = new T.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: pores,
    side: T.DoubleSide,
  });
  finish.onBeforeCompile = (shader) => {
    shader.uniforms.oak = { value: oak };
    shader.uniforms.linen = { value: linen };
    const varyings = "varying vec4 vFinish; varying vec3 vLocal;\n";
    shader.vertexShader =
      "attribute vec4 surfaceFinish;\n" +
      varyings +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vFinish=surfaceFinish;
        vLocal=position;`,
      );
    shader.fragmentShader =
      "uniform sampler2D oak,linen;\n" +
      varyings +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
        #include <color_fragment>
        vec2 st=vBumpMapUv;
        float grit=texture2D(bumpMap,st*1.52).g;
        float detail=texture2D(bumpMap,st*6.28).g;
        float fibers=texture2D(oak,st*vec2(.82,.43)).r;
        float weave=texture2D(linen,st*.92).r;
        float kind=vFinish.z;
        float relief=1.35*(grit-.706)+.64*(detail-.706);
        if(kind>.5&&kind<1.5)relief=2.1*(fibers-.414)+.34*(detail-.706);
        if(kind>1.5&&kind<2.5)relief=2.74*(weave-.53)+.43*(detail-.706);
        if(kind>2.5&&kind<3.5){
          vec2 uv=vLocal.xz;
          float bands=sin(uv.x*9.+sin(uv.y*13.))+cos(uv.y*8.-uv.x*4.);
          float edge=smoothstep(.57,1.02,length(uv)+.24*(grit-.71));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.363,.102),edge*.64);
          relief+=.097*bands+.42*(fibers-.42);
          diffuseColor.rgb+=vec3(.23,.18,.092)*smoothstep(.824,.903,detail+.25*(grit-.705));
        }
        if(kind>3.5)relief*=.53;
        diffuseColor.rgb*=clamp(1.+relief,.36,1.44);
      `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `float roughnessFactor=clamp(vFinish.x-.23*relief,.1,.99);`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `float metalnessFactor=vFinish.y;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
        normal=perturbNormalArb(-vViewPosition,normal,.69*vec2(dFdx(relief),dFdy(relief)),faceDirection);
      `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `totalEmissiveRadiance+=diffuseColor.rgb*vFinish.w;`,
        );
  };
  return finish;
}

function trampoline(region: number) {
  const m = new Model();
  m.material = rubber;
  m.band(0x282b2a, 0.014, 0.962, 0.264, 0.931);
  m.material = iron;
  m.band(0x636f72, 0.13, 0.965, 0.052);
  m.material = cloth;
  m.band(0x283739, 0.156, 0.713, 0.041);
  m.hoop(0x565749, 0.171, 0.705, 0.023);
  m.material = iron;
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    const coil = new T.TubeGeometry(
      new T.CatmullRomCurve3(
        Array.from({ length: 13 }, (_, j) => {
          const r = 0.706 + j * 0.0135;
          const t = j * 1.84;
          return new T.Vector3(
            r * sin(a) + 0.014 * cos(t) * cos(a),
            0.173 + 0.014 * sin(t),
            r * cos(a) - 0.014 * cos(t) * sin(a),
          );
        }),
      ),
      12,
      0.0065,
      3,
    );
    m.add(coil, i % 2 ? alloy : 0xb1b5b4);
  }
  const dye = [0x476158, 0x546d74, 0x654b52, 0x795335, 0x443938, 0x707779][
    region
  ];
  m.material = cloth;
  for (let i = 0; i < 12; i++) {
    m.hoop(dye, 0.149, 0.917, 0.085, tau / 12 - 0.009, (i * tau) / 12);
  }
  m.material = paint;
  m.hoop(0xb59058, 0.222, 0.878, 0.009);
  m.hoop(canvas, 0.178, 0.6, 0.008);
  for (const z of [-0.128, 0.104]) {
    for (const s of [-1, 1]) {
      m.box(canvas, s * 0.169, 0.181, z, 0.405, 0.008, 0.075, 0, -s * 0.54);
    }
  }
  return m.finish();
}

function mushroom() {
  const m = new Model();
  m.material = wood;
  m.lathe(
    0xdac29a,
    [
      [0.41, -0.22],
      [0.548, 0.045],
      [0.547, 0.167],
      [0.49, 0.309],
      [0.403, 0.46],
      [0.336, 0.696],
      [0.375, 0.825],
    ],
    32,
    true,
  );
  m.material = chalk;
  m.lathe(
    0xbaa17a,
    [
      [0.31, 0.74],
      [0.51, 0.737],
      [0.76, 0.779],
      [0.954, 0.855],
      [0.99, 0.89],
    ],
    42,
    true,
  );
  for (let i = 0; i < 56; i++) {
    const a = (tau * i) / 56;
    m.orb(
      i % 2 ? 0xc6aa81 : 0xe2c69a,
      0.633 * sin(a),
      0.771,
      0.633 * cos(a),
      0.018,
      0.032,
      0.31,
      a,
      -0.191,
      5,
    );
  }
  m.material = wax;
  m.lathe(
    0xa45127,
    [
      [0.906, 0.814],
      [0.982, 0.866],
      [1, 0.927],
      [0.98, 1.027],
      [0.919, 1.13],
      [0.803, 1.236],
      [0.66, 1.314],
      [0.49, 1.364],
      [0.235, 1.382],
      [0, 1.386],
    ],
    54,
    true,
  );
  return m.finish();
}

function buoy() {
  const m = new Model();
  m.material = rubber;
  m.lathe(0x303636, [
    [0.49, -0.24],
    [0.705, 0.025],
    [0.893, 0.161],
    [0.968, 0.346],
    [0.969, 0.465],
    [0.914, 0.536],
    [0.645, 0.647],
  ]);
  m.material = paint;
  const oxide = 0xc15a32;
  m.lathe(oxide, [
    [0.93, 0.469],
    [0.91, 0.56],
    [0.783, 0.61],
    [0.565, 0.672],
    [0.481, 0.76],
    [0.445, 0.829],
  ]);
  m.band(0xe4ddca, 0.913, 0.403, 0.176, 0.448);
  m.band(oxide, 1.092, 0.328, 0.192, 0.403);
  m.material = iron;
  m.band(0x556162, 1.202, 0.356, 0.079);
  m.band(alloy, 1.255, 0.16, 0.044);
  m.add(new T.TorusGeometry(0.142, 0.036, 8, 24), 0x6b7172, 0, 1.36);
  m.hoop(0x41494b, 0.395, 0.955, 0.048);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    m.orb(alloy, 0.288 * sin(a), 1.25, 0.288 * cos(a), 0.032, 0.024, 0.032);
    m.box(
      0x616d6e,
      0.975 * sin(a),
      0.351,
      0.975 * cos(a),
      0.093,
      0.165,
      0.053,
      0,
      a,
    );
  }
  m.material = cloth;
  const rope = new T.CatmullRomCurve3(
    Array.from({ length: 48 }, (_, i) => {
      const a = (tau * i) / 48;
      return new T.Vector3(sin(a), 0.379 + 0.064 * cos(a * 8), cos(a));
    }),
    true,
  );
  m.add(new T.TubeGeometry(rope, 96, 0.026, 6, true), 0xbfac88);
  return m.finish();
}

function snowman() {
  const m = new Model();
  m.material = chalk;
  for (const [x, y, a, b] of [
    [0, 0.317, 0.955, 0.546],
    [-0.031, 0.849, 0.69, 0.411],
    [0.037, 1.266, 0.493, 0.344],
  ]) {
    const snow = new T.SphereGeometry(1, 22, 14).scale(a, b, a);
    const p = snow.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n =
        1 +
        0.016 * sin(p.getX(i) * 16 + p.getY(i) * 19) +
        0.014 * cos(p.getZ(i) * 13 - p.getY(i) * 10);
      p.setXYZ(i, n * p.getX(i), n * p.getY(i), n * p.getZ(i));
    }
    snow.computeVertexNormals();
    m.add(snow, 0xe7eeed, x, y);
  }
  m.material = stone;
  for (const s of [-1, 1])
    m.add(
      new T.DodecahedronGeometry(0.034),
      charcoal,
      0.037 + s * 0.167,
      1.301,
      0.461,
      0,
      s * 0.377,
    );
  for (let i = 0; i < 3; i++)
    m.add(
      new T.DodecahedronGeometry(0.05),
      charcoal,
      0.021 * cos(i * 4),
      0.731 + i * 0.126,
      0.669,
    );
  m.material = wood;
  m.add(
    new T.ConeGeometry(0.053, 0.21, 10),
    0xba6232,
    0.05,
    1.224,
    0.552,
    1.68,
    0.22,
  );
  for (const s of [-1, 1]) {
    m.line(0x594636, 0.034, [0.47 * s, 0.788, 0], [0.946 * s, 1.08, -0.115]);
    m.line(
      0x594636,
      0.022,
      [0.94 * s, 1.07, -0.113],
      [1.046 * s, 1.235, -0.174],
    );
    m.line(
      0x594636,
      0.016,
      [0.916 * s, 1.064, -0.09],
      [1.139 * s, 1.112, 0.034],
    );
  }
  m.material = cloth;
  m.hoop(0x722e2d, 1.066, 0.578, 0.093);
  m.hoop(0x955241, 1.122, 0.563, 0.052);
  m.box(0x6c2b2c, 0.26, 0.89, 0.65, 0.199, 0.431, 0.073, -0.254, 0.291, 0.124);
  for (let i = 0; i < 8; i++)
    m.line(
      0x814135,
      0.008,
      [0.13 + 0.024 * i, 0.691, 0.72],
      [0.122 + 0.024 * i, 0.62 + 0.017 * sin(i), 0.731],
    );
  return m.finish();
}

function barrel() {
  const m = new Model();
  m.material = wood;
  m.lathe(0x402c20, [
    [0.825, -0.17],
    [0.942, 0.39],
    [0.953, 0.77],
    [0.835, 1.37],
  ]);
  const staves = 24;
  for (let i = 0; i < staves; i++) {
    const a = (i * tau) / staves;
    const surface = [
      [0.86, -0.18],
      [0.912, 0.126],
      [0.965, 0.419],
      [0.98, 0.668],
      [0.969, 0.915],
      [0.915, 1.245],
      [0.883, 1.352 + 0.009 * sin(2 * i)],
      [0.799, 1.355],
      [0.799, 1.305],
    ];
    const dye = [0x95613d, 0xaf7944, 0x864a29, 0xa56634, 0xa5724d][i % 5];
    m.add(
      new T.LatheGeometry(
        surface.map(([x, y]) => new T.Vector2(x, y)),
        3,
        a,
        tau / staves - 0.008,
      ),
      dye,
    );
  }
  m.band(0x543419, 1.271, 0.816, 0.044);
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.174;
    const d = 2 * Math.sqrt(0.807 ** 2 - x * x);
    m.box(i % 2 ? 0x935f34 : 0xa67147, x, 1.299, 0, 0.167, 0.034, d);
  }
  m.material = iron;
  for (const [y, r] of [
    [0.078, 0.917],
    [0.403, 0.974],
    [0.925, 0.978],
    [1.262, 0.925],
  ]) {
    m.band(0x414243, y, r, 0.101, r + (y > 0.7 ? 0.021 : -0.021));
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7 + 0.26;
      m.orb(0x837d6f, r * sin(a), y, r * cos(a), 0.026);
    }
  }
  m.material = wood;
  m.orb(0x694529, 0.266, 1.322, 0.325, 0.103, 0.017, 0.103);
  return m.finish();
}

function lantern() {
  const m = new Model();
  m.material = stone;
  for (const [y, w, h] of [
    [-0.028, 1.38, 0.322],
    [0.163, 1.24, 0.087],
    [0.267, 0.925, 0.143],
    [0.476, 0.685, 0.34],
    [0.621, 1.05, 0.112],
  ]) {
    m.box(0x625e58, 0, y, 0, w, h, w);
  }
  m.material = wood;
  m.box(0x39251d, 0, 0.709, 0, 1.176, 0.099, 1.176);
  m.material = paper;
  m.box(0xffad59, 0, 0.981, 0, 0.848, 0.463, 0.848);
  m.material = wood;
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      m.box(0x42281b, 0.451 * s, 0.986, 0.451 * t, 0.107, 0.52, 0.107);
      m.box(0x5e371c, 0.143 * s, 0.981, 0.436 * t, 0.024, 0.47, 0.026);
      m.box(0x5e371c, 0.436 * t, 0.981, 0.143 * s, 0.026, 0.47, 0.024);
    }
    m.box(0x59341f, 0, 1.063, 0.44 * s, 0.948, 0.026, 0.027);
    m.box(0x59341f, 0.44 * s, 1.063, 0, 0.026, 0.026, 0.95);
  }
  m.box(0x3e261c, 0, 1.226, 0, 1.23, 0.075, 1.23);
  m.material = stone;
  for (let i = 0; i < 5; i++) {
    const r = 1.091 - 0.151 * i;
    const cap = new T.CylinderGeometry(r - 0.156, r, 0.061, 4).rotateY(PI / 4);
    const p = cap.attributes.position;
    for (let j = 0; j < p.count; j++)
      p.setY(j, p.getY(j) + 0.086 * (p.getX(j) * p.getZ(j)) ** 2);
    m.add(cap, i % 2 ? 0x454947 : 0x4d504d, 0, 1.286 + i * 0.048);
  }
  m.material = brass;
  m.lathe(
    0x996c39,
    [
      [0.207, 1.48],
      [0.146, 1.534],
      [0.077, 1.538],
      [0.126, 1.601],
      [0.082, 1.67],
      [0, 1.729],
    ],
    16,
  );
  return m.finish();
}

function pod() {
  const m = new Model();
  const hull = 0xd2cfc0;
  m.material = iron;
  m.band(0x373f44, 0.087, 0.838, 0.34, 0.92);
  m.band(0x647078, 0.274, 0.899, 0.1);
  m.material = paint;
  m.lathe(hull, [
    [0.873, 0.292],
    [0.923, 0.346],
    [0.935, 0.465],
    [0.931, 0.942],
    [0.877, 1.059],
    [0.556, 1.29],
    [0.465, 1.313],
  ]);
  m.material = iron;
  m.hoop(0x364045, 0.404, 0.931, 0.035);
  m.hoop(0x879497, 0.993, 0.9, 0.03);
  m.band(0x343b3e, 1.321, 0.512, 0.083);
  m.band(alloy, 1.377, 0.327, 0.042);
  m.material = glass;
  m.band(0x1d3648, 1.402, 0.246, 0.035);
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    const at = (d: number) => [d * sin(a), d * cos(a)];
    m.material = iron;
    const [x, z] = at(0.927);
    m.box(0x444c4c, x, 0.676, z, 0.067, 0.582, 0.058, 0, a);
    const t = a + PI / 8;
    if (i % 2) {
      m.add(
        new T.TorusGeometry(0.154, 0.035, 6, 16),
        0x687075,
        0.93 * sin(t),
        0.724,
        0.93 * cos(t),
        0,
        t,
      );
      m.material = glass;
      m.add(
        new T.CylinderGeometry(0.151, 0.151, 0.038, 18),
        0x172b38,
        0.937 * sin(t),
        0.724,
        0.937 * cos(t),
        PI * 0.5,
        t,
      );
    } else {
      for (let j = 0; j < 4; j++)
        m.box(
          0x46525b,
          0.939 * sin(t),
          0.839 - j * 0.056,
          0.939 * cos(t),
          0.207,
          0.026,
          0.027,
          0,
          t,
        );
    }
    m.material = lamp;
    m.box(0xc38648, x, 0.518, z, 0.043, 0.071, 0.069, 0, a);
  }
  return m.finish();
}

function chest(region: number) {
  const m = new Model();
  const timber = [0x944928, 0x985e31, 0x4c6069, 0x88442b, 0x9d3221, 0x507080][
    region
  ];
  const gold = 0xf0b95d;
  m.material = wood;
  m.add(new RoundedBoxGeometry(0.98, 0.424, 0.7, 1, 0.04), timber, 0, 0.224);
  const arc = (radius: number, w: number) =>
    new T.CylinderGeometry(radius, radius, w, 20, 1, false, 0, PI);
  m.add(arc(0.351, 0.98), timber, 0, 0.473, 0, 0, 0, PI / 2);
  m.material = brass;
  for (const s of [-1, 1]) {
    for (const [radius, offset, w] of [
      [0.366, 0.443, 0.105],
      [0.362, 0.253, 0.046],
    ]) {
      const x = s * offset;
      m.add(arc(radius, w), gold, x, 0.473, 0, 0, 0, PI / 2);
      for (const end of [-1, 1]) {
        m.box(gold, x, 0.224, end * 0.354, w, 0.395, 0.028);
        m.material = iron;
        for (const y of [0.137, 0.345, 0.57])
          m.orb(
            0x51331b,
            x,
            y,
            end * (y > 0.5 ? 0.35 : 0.37),
            0.019,
            0.019,
            0.011,
          );
        m.material = brass;
      }
    }
    for (const y of [0.055, 0.418, 0.495])
      m.box(gold, 0, y, s * 0.355, 1, 0.052, 0.03);
    m.box(gold, s * 0.491, 0.054, 0, 0.03, 0.066, 0.716);
    m.box(gold, s * 0.491, 0.418, 0, 0.03, 0.057, 0.716);
    m.material = lamp;
    m.box(0xffad38, 0, 0.456, s * 0.349, 0.95, 0.021, 0.017);
    m.material = brass;
    m.add(
      new RoundedBoxGeometry(0.201, 0.194, 0.056, 1, 0.027),
      gold,
      0,
      0.407,
      s * 0.381,
    );
    m.material = iron;
    m.orb(0x362411, 0, 0.434, s * 0.413, 0.029, 0.03, 0.01);
    m.box(0x362411, 0, 0.392, s * 0.414, 0.029, 0.063, 0.013);
    m.add(
      new T.TorusGeometry(0.081, 0.014, 5, 14),
      bronze,
      s * 0.533,
      0.298,
      0,
      0,
      PI / 2,
    );
    m.box(charcoal, s * 0.52, 0.338, 0, 0.062, 0.059, 0.084);
    m.material = brass;
  }
  return m.finish();
}

function batches(
  parent: T.Object3D,
  geometry: T.BufferGeometry,
  material: T.Material,
  count: number,
) {
  const batch = new T.InstancedMesh(geometry, material, count);
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batch.frustumCulled = false;
  batch.count = 0;
  parent.add(batch);
  return batch;
}

function mirrorBall() {
  const m = new Model();
  m.orb(0x162442, 0, 0, 0, 0.749, 0.749, 0.749, 0, 0, 32);
  m.band(0xa6c8ef, 0.757, 0.113, 0.087);
  m.add(new T.TorusGeometry(0.093, 0.024, 7, 18), 0xb2d4fd, 0, 0.865);
  for (let row = 0; row < 16; row++) {
    const tilt = ((row - 7.5) * PI) / 16;
    const count = Math.max(3, Math.round(32 * cos(tilt)));
    for (let j = 0; j < count; j++) {
      const a = (j * tau) / count;
      const color = [
        0xffffff, 0x9bbee5, 0xcde6fe, 0xffffff, 0x789dd4, 0xd5cdf7,
      ][(j * 13 + row * 7 + Math.floor(j * row * 0.29)) % 6];
      const r = 0.758 * cos(tilt);
      m.add(
        new T.PlaneGeometry(((tau * r) / count) * 0.943, 0.139),
        color,
        r * sin(a),
        0.758 * sin(tilt),
        r * cos(a),
        -tilt,
        a,
      );
    }
  }
  return new T.Mesh(
    m.finish(),
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.48,
      roughness: 0.17,
      emissive: 0x273c62,
    }),
  );
}

// The broad elliptical light pools and contact shadows follow terrain
// curvature beyond the tangent plane used by each rigid launch pad.
function decalShader(region: number) {
  return `
    ${elevationGLSL}
    varying vec2 coord;
    #ifdef USE_INSTANCING_COLOR
      varying vec3 tint;
    #endif
    void main(){
      coord=uv;
      #ifdef USE_INSTANCING_COLOR
        tint=instanceColor;
      #endif
      vec4 point=instanceMatrix*vec4(position,1.);
      point.y+=elevationAt(${region},point.xz);
      gl_Position=projectionMatrix*modelViewMatrix*point;
    }`;
}

function spotlights(parent: T.Object3D, region: number, height: number) {
  const count = 14;
  const vertexShader = `
    varying vec3 tint;
    varying vec2 coord;
    void main(){
      tint=instanceColor;
      coord=uv;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`;
  const rayMaterial = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader,
    fragmentShader: `
      varying vec3 tint;
      varying vec2 coord;
      void main(){
        float fade=.044+.113*smoothstep(.15,.94,coord.y);
        gl_FragColor=vec4(tint,fade);
      }`,
  });
  rayMaterial.forceSinglePass = true;
  const rays = batches(
    parent,
    new T.CylinderGeometry(0.009, 1, 1, 22, 1, true).translate(0, -0.5, 0),
    rayMaterial,
    count,
  );
  const pools = batches(
    parent,
    new T.RingGeometry(0, 1, 28, 8).rotateX(-PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: { terrainHeights: { value: groundMap(region) } },
      vertexShader: decalShader(region),
      fragmentShader: `
      varying vec3 tint;
      varying vec2 coord;
      void main(){
        float d=distance(coord,vec2(.5));
        gl_FragColor=vec4(tint,(1.-smoothstep(.15,.5,d))*.64);
      }`,
    }),
    count,
  );
  const color = new T.Color();
  for (let i = 0; i < count; i++) {
    color.setHex(spectrum[i % spectrum.length]);
    rays.setColorAt(i, color);
    pools.setColorAt(i, color);
  }
  rays.count = pools.count = count;
  const beam = new T.Object3D(),
    down = new T.Vector3(0, -1, 0),
    aim = new T.Vector3();
  return (time: number) => {
    for (let i = 0; i < count; i++) {
      const angle = (tau * i) / count + time * (i % 2 ? 0.67 : -0.49);
      const reach = 10 + 6.6 * sin(time * 1.63 + i);
      const x = sin(angle) * reach,
        z = cos(angle) * reach;
      const drop = height - elevationAt(region, x, z);
      beam.position.set(0, height, 0);
      beam.quaternion.setFromUnitVectors(
        down,
        aim.set(x, -drop, z).normalize(),
      );
      const spread = 0.88 + 0.16 * sin(time * 2.7 + i);
      beam.scale.set(spread, Math.hypot(reach, drop) * 1.25, spread);
      beam.updateMatrix();
      rays.setMatrixAt(i, beam.matrix);
      beam.position.set(x, 0.073, z);
      beam.rotation.set(0, angle, 0);
      beam.scale.set(spread * 1.36, 1, spread * (1.5 + reach * 0.136));
      beam.updateMatrix();
      pools.setMatrixAt(i, beam.matrix);
    }
    rays.instanceMatrix.needsUpdate = pools.instanceMatrix.needsUpdate = true;
  };
}

export function makeToys(scene: T.Scene, region: number) {
  const chestCount =
    shelters(region).length +
    streetChests(regions[region].size) +
    roofChests(region);
  const group = new T.Group();
  group.name = "Festival toys";
  scene.add(group);
  const material = surfaces();
  const jumps = batches(group, trampoline(region), material, 4);
  const patches = batches(
    group,
    new T.RingGeometry(0, 1, 20, 4).rotateX(-PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { terrainHeights: { value: groundMap(region) } },
      vertexShader: decalShader(region),
      fragmentShader: `
      varying vec2 coord;
      void main(){
        float fade=1.-smoothstep(.06,.5,distance(coord,vec2(.5)));
        gl_FragColor=vec4(.023,.026,.05,.41*fade);
      }`,
    }),
    9 + chestCount,
  );
  const bumpers = batches(
    group,
    [mushroom, buoy, snowman, barrel, lantern, pod][region](),
    material,
    5,
  );
  const boxes = batches(group, chest(region), material, chestCount);
  const seals = markers(chestCount);
  group.add(seals.mesh);
  // Warm light spill from the paper lanterns and case beacons follows the ground.
  const pools = batches(
    group,
    new T.RingGeometry(0, 1, 20, 4).rotateX(-PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { terrainHeights: { value: groundMap(region) } },
      vertexShader: decalShader(region),
      fragmentShader: `
      varying vec2 coord;
      void main(){
        float fade=1.-smoothstep(.085,.5,distance(coord,vec2(.5)));
        gl_FragColor=vec4(1.,.51,.114,.28*fade*fade);
      }`,
    }),
    5 + chestCount,
  );
  for (const batch of [jumps, bumpers, boxes])
    batch.castShadow = batch.receiveShadow = true;
  const party = new T.Group();
  const mirror = mirrorBall();
  mirror.position.y = 6 + elevationAt(region, 0, 0);
  party.add(mirror);
  group.add(party);
  const lights = spotlights(party, region, mirror.position.y);
  const up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3(),
    slope = new T.Quaternion();
  const object = new T.Object3D();
  function place(
    batch: T.InstancedMesh,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    yaw: number,
    roof = false,
  ) {
    object.position.set(x, y, z);
    object.scale.set(sx, sy, sx);
    object.rotation.set(0, yaw, 0);
    if (roof) {
      const { dx, dz } = incline(region, x, z, y);
      normal.set(-dx, 1, -dz).normalize();
      object.quaternion.premultiply(slope.setFromUnitVectors(up, normal));
    } else if (batch === jumps || batch === boxes) {
      // Sample across the footprint, keeping the spring stroke normal to the surface.
      const d = 0.65 * sx;
      normal
        .set(
          elevationAt(region, x - d, z) - elevationAt(region, x + d, z),
          2 * d,
          elevationAt(region, x, z - d) - elevationAt(region, x, z + d),
        )
        .normalize();
      object.quaternion.premultiply(slope.setFromUnitVectors(up, normal));
    }
    object.updateMatrix();
    batch.setMatrixAt(batch.count++, object.matrix);
  }
  return {
    update(
      time: number,
      dt: number,
      pads: Circle[],
      posts: Circle[],
      gifts: Gift[],
      disco: boolean,
      hiddenLanding?: Shelter,
      camera?: T.Vector3,
    ) {
      jumps.count =
        bumpers.count =
        boxes.count =
        patches.count =
        pools.count =
          0;
      pads.forEach(({ x, z, r }) => {
        place(patches, x, 0.04, z, r * 1.25, 1, 0);
        place(jumps, x, elevationAt(region, x, z), z, r, 1, Math.atan2(x, z));
      });
      posts.forEach(({ x, z, r }, i) => {
        place(patches, x, 0.043, z, r * 1.45, 1, 0);
        if (region === 4) place(pools, x, 0.046, z, 2.1, 1, 0);
        place(
          bumpers,
          x,
          elevationAt(region, x, z),
          z,
          r,
          1,
          Math.atan2(-x, -z) + 0.17 * sin(i * 5.2),
        );
      });
      seals.mesh.count = 0;
      gifts.forEach((gift, i) => {
        const { x, z, wait, house, roof } = gift;
        if (wait > 0 || (house?.loft && house === hiddenLanding)) return;
        const range = roof ? 140 : 65;
        if (camera && (x - camera.x) ** 2 + (z - camera.z) ** 2 >= range ** 2)
          return;
        const y = giftHeight(region, gift);
        const scale = camera ? pickupScale(camera, x, y + 0.47, z, range) : 1;
        if (!scale) return;
        if (!house) {
          place(patches, x, 0.043, z, 0.94 * scale, 1, 0);
          place(pools, x, 0.046, z, 1.44 * scale, 1, 0);
        }
        place(
          boxes,
          x,
          y + 0.027,
          z,
          scale,
          scale,
          house ? house.yaw + (i % 2 ? PI : 0) : i * 2.39,
          roof,
        );
        seals.tile.setX(seals.mesh.count, gift.kind);
        place(
          seals.mesh,
          x,
          y + 1.236 + 0.064 * sin(time * 2.57 + i),
          z,
          scale,
          scale,
          0,
        );
      });
      seals.tile.needsUpdate = seals.mesh.instanceMatrix.needsUpdate = true;
      for (const batch of [jumps, bumpers, boxes, patches, pools])
        batch.instanceMatrix.needsUpdate = true;
      party.visible = disco;
      if (disco) {
        mirror.rotation.y += dt * 2.13;
        mirror.rotation.z = 0.174 * sin(time);
        lights(time);
      }
    },
  };
}
