import * as T from "three";
import {
  Batch,
  type Point,
  paint,
  alloy,
  black,
  strap,
  sail,
  coating,
  cos,
  sin,
  PI,
  tau,
  abs,
} from "./finish";

const harness = 0x203144,
  tape = 0x344c60,
  cord = 0xf5ebd7,
  thread = 0xe6a244,
  chrome = 0xc4cdcc;
// The two marker colours are replaced by the dog's livery in the vertex shader.
const team = 0xff00fe,
  shade = 0xfe00fe;

function backpack(b: Batch) {
  for (const z of [-0.26, 0.155]) {
    b.grid(harness, strap, 28, 1, (u, v) => {
      const w = z > 0 ? 0.328 : 0.294;
      const h = z > 0 ? 0.317 : 0.292;
      return [
        cos(u * tau) * w,
        0.523 + sin(u * tau) * h,
        z + (v - 0.5) * 0.094,
      ];
    });
    for (const s of [-1, 1]) {
      const x = s * (z > 0 ? 0.327 : 0.293);
      b.box(chrome, [x, 0.525, z], [0.026, 0.111, 0.144], alloy, 0.009);
      b.box(tape, [x * 1.038, 0.525, z], [0.026, 0.071, 0.091], strap);
      b.tube(
        harness,
        [x, 0.535, z],
        [s * 0.21, 0.876, z],
        0.042,
        strap,
        0.041,
        6,
      );
      b.tube(
        thread,
        [1.105 * x, 0.59, z],
        [s * 0.246, 0.854, z],
        0.008,
        strap,
        0.008,
        4,
      );
    }
  }
  for (const s of [-1, 1]) {
    b.tube(
      tape,
      [s * 0.304, 0.513, -0.269],
      [s * 0.336, 0.555, 0.183],
      0.037,
      strap,
    );
    const chest: Point[] = [
      [s * 0.333, 0.551, 0.186],
      [s * 0.355, 0.54, 0.412],
      [s * 0.327, 0.52, 0.595],
      [s * 0.218, 0.517, 0.716],
      [0, 0.51, 0.781],
    ];
    for (let i = 1; i < chest.length; i++)
      b.tube(harness, chest[i - 1], chest[i], 0.037, strap, 0.037, 8);
  }
  b.box(harness, [0, 0.819, -0.064], [0.522, 0.194, 0.625], strap, 0.067);
  b.box(team, [0, 0.894, -0.099], [0.483, 0.157, 0.531], strap, 0.063);
  for (const x of [-0.134, 0.134]) {
    b.box(harness, [x, 0.968, -0.079], [0.055, 0.021, 0.424], strap);
    b.box(chrome, [x, 0.985, -0.226], [0.075, 0.012, 0.057], alloy);
  }
  b.box(shade, [0, 0.893, -0.355], [0.311, 0.123, 0.062], strap, 0.03);
  b.box(0xffcb43, [0, 0.891, -0.394], [0.121, 0.056, 0.03], paint, 0.013);
  for (const s of [-1, 1]) {
    b.add(
      new T.TorusGeometry(0.049, 0.013, 5, 12)
        .rotateY(PI / 2)
        .translate(s * 0.237, 0.912, -0.064),
      chrome,
      alloy,
    );
  }
}

// Nine inflated ram-air cells. Each rib is pinched at its stitching,
// with an open, recessed inlet at the leading edge and a flat trailing hem.
const cells = 9;
function surface(cell: number, u: number, chord: number, top: boolean): Point {
  const v = (2 * (cell + u)) / cells - 1;
  const span = (2.34 * sin(v * 1.08)) / sin(1.08);
  const z = (0.5 - chord) * (1.964 - 0.276 * v * v) - 0.29 * v * v;
  const y = 4.819 - 1.132 * v * v - 0.117 * z;
  const bulge = sin(PI * u);
  const envelope = (1 - chord) ** 0.72;
  const camber =
    (0.257 + 0.123 * bulge + 0.095 * sin(chord * PI * 1.4)) * envelope;
  const fold = 0.012 * sin(PI * u * 7 + chord * 6) * sin(PI * u) * chord;
  const thickness = top ? camber + 0.016 : -0.041 * bulge * envelope;
  const height = thickness + fold + 0.093 * sin(chord * PI);
  return [span + height * v * 0.68, y + height * (1 - 0.23 * v * v), z];
}

function silk(b: Batch) {
  for (let i = 0; i < cells; i++) {
    const side = Math.min(i, cells - 1 - i);
    const color = [harness, cord, team, team, team][side];
    for (const top of [true, false]) {
      for (const [a, d, c] of [
        [0, 0.082, side === 0 ? team : shade],
        [0.082, 0.693, color],
        [0.693, 0.739, side > 1 ? cord : team],
        [0.739, 0.955, side > 1 ? shade : color],
        [0.955, 1, harness],
      ]) {
        const dye = (x: number, y: number, z: number) =>
          0.86 +
          0.093 * sin(PI * (i + 0.33)) +
          0.063 * cos(11 * z + 5 * x) +
          (top ? 0.18 : 0.02);
        b.grid(
          c,
          sail,
          6,
          a === 0.082 ? 6 : a === 0.739 ? 3 : 1,
          (u, v) => surface(i, u, T.MathUtils.lerp(a, d, v), top),
          dye,
        );
      }
    }
    // Black nylon inlet throat, with a narrow reflective rim.
    b.grid(0x162638, black, 6, 2, (u, v) => {
      const p = surface(i, u, 0, false),
        q = surface(i, u, 0, true);
      return [
        T.MathUtils.lerp(p[0], q[0], v),
        T.MathUtils.lerp(p[1], q[1], v),
        p[2] - 0.109 * sin(v * PI),
      ];
    });
    for (const u of [0, 1]) {
      b.grid(i + u === 0 || i + u === cells ? team : tape, sail, 9, 1, (t, v) =>
        surface(i, u, t, !!v),
      );
    }
    for (const t of [0, 1]) {
      b.grid(t ? cord : shade, strap, 6, 1, (u, v) =>
        surface(i, u, t ? 1 - v * 0.012 : v * 0.012, true),
      );
    }
  }
}

function lines(b: Batch) {
  // The cascaded suspension and steering lines converge on front and
  // rear risers, keeping the centre of lift directly over the dog's back.
  for (const s of [-1, 1]) {
    for (const sign of [-1, 1]) {
      const ring: Point = [s * 0.237, 0.926, -0.064];
      const riser: Point = [s * 0.306, 1.393, sign * 0.138 - 0.062];
      b.tube(harness, ring, riser, 0.025, strap, 0.02, 6);
      b.tube(
        chrome,
        [riser[0], 1.348, riser[2]],
        riser,
        0.026,
        alloy,
        0.023,
        6,
      );
      for (let j = 0; j < 3; j++) {
        const fork: Point = [
          s * (0.312 + j * 0.387),
          2.551 - j * 0.174,
          0.269 * sign - 0.115,
        ];
        b.tube(
          j === 2 && sign < 0 ? thread : cord,
          riser,
          fork,
          0.0089,
          strap,
          0.0084,
          4,
        );
        for (let l = 0; l < (j === 2 ? 1 : 2); l++) {
          const idx = 2 * j + l;
          const rib = s === 1 ? 5 + idx : 4 - idx;
          const tip = surface(
            Math.min(8, rib),
            rib === 9 ? 1 : 0,
            sign === 1 ? 0.127 : 0.79,
            false,
          );
          b.tube(cord, fork, tip, 0.0069, strap, 0.0059, 4);
        }
      }
    }
    const pull: Point = [s * 0.305, 1.281, -0.184];
    b.tube(
      thread,
      pull,
      surface(s === 1 ? 8 : 0, s === 1 ? 1 : 0, 0.97, false),
      0.0079,
      strap,
      0.006,
      4,
    );
  }
}

let template: T.BufferGeometry | undefined;
function geometry() {
  if (template) return template;
  const b = new Batch();
  backpack(b);
  const dynamic = b.count;
  silk(b);
  lines(b);
  const g = b.geometry();
  const flags = new Float32Array(b.count * 2),
    colors = g.getAttribute("color");
  for (let i = 0; i < b.count; i++) {
    const marker = colors.getY(i) === 0 && colors.getZ(i) > 0.1;
    flags[2 * i] = i >= dynamic ? 1 : 0;
    flags[2 * i + 1] = marker ? (colors.getX(i) > colors.getZ(i) ? 1 : 2) : 0;
  }
  g.setAttribute("rig", new T.BufferAttribute(flags, 2));
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 2.52, 0), 3.7);
  return (template = g);
}

export function makeChute(color: number) {
  const root = new T.Group();
  root.name = "Cloudsurfer";
  const livery = new T.Color(color > 0 ? color : 0xe94325);
  const control = new T.Vector4();
  const material = coating();
  const apply = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    apply(shader, renderer);
    shader.uniforms.flight = { value: control };
    shader.uniforms.dye = { value: livery };
    // At steep angles keep the suspension and outer cells in frame, while
    // opening just the strip of fabric between the eye and the jumper.
    shader.fragmentShader =
      "varying vec3 packCentre;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `
      #include <clipping_planes_fragment>
      float along=dot(vViewPosition,packCentre)/max(.001,dot(packCentre,packCentre));
      float gap=length(vViewPosition-along*packCentre);
      float veil=(1.-smoothstep(.85,1.29,gap))*smoothstep(1.05,1.73,vHull.y)
                  *(1.-smoothstep(.9,1.,along));
      float cover=opacity*smoothstep(.15,.55,length(vViewPosition))*(1.-veil);
      if(cover<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=cover) discard;
      `,
      );
    const atRest = `
      attribute vec2 rig;
      varying vec3 packCentre;
      uniform vec4 flight; uniform vec3 dye;
    `;
    shader.vertexShader =
      atRest +
      shader.vertexShader
        .replace(
          "#include <color_vertex>",
          `
      #include <color_vertex>
      if(rig.y>.5) vColor=dye*color.r*(rig.y>1.5?.456:1.);
    `,
        )
        .replace(
          "#include <beginnormal_vertex>",
          `
      #include <beginnormal_vertex>
      float t=flight.x, deployed=flight.y;
      float climb=smoothstep(.0,.56,deployed);
      float fill=smoothstep(.21,.98,deployed);
      float roll=climb*(-.269*flight.z+.026*sin(2.07*t));
      float a=cos(roll), b=sin(roll);
      mat2 swing=mat2(a,b,-b,a);
      if(rig.x>.5) objectNormal.xy=swing*objectNormal.xy;
    `,
        )
        .replace(
          "#include <begin_vertex>",
          `
      #include <begin_vertex>
      packCentre=-(modelViewMatrix*vec4(0.,.65,0.,1.)).xyz;
      if(rig.x>.5){
        if(deployed<.002) transformed=vec3(0.,.87,0.);
        else {
          float top=smoothstep(.923,1.365,position.y);
          float cloth=smoothstep(2.57,3.54,position.y);
          float swell=1.+.046*sin(3.141593*fill)+.009*sin(t*4.13);
          vec3 q=position-vec3(0.,.926,-.064);
          q.y*=climb;
          q.xz*=mix(1.,(.08+.92*fill)*swell,top);
          q.y+=cloth*climb*((1.-fill)*(.42*abs(position.x)-.425)
                +.022*sin(t*5.25+position.x*2.9)+.013*sin(t*7.7+position.z*5.8));
          q.xy=mix(q.xy,swing*q.xy,top);
          q.z+=top*climb*(.052*sin(t*3.)-.57*(1.-fill));
          float fall=flight.w;
          q.z-=top*fall*2.35;
          q.y=mix(q.y,-.89*top+cloth*.18*sin(position.x*4.+t),fall);
          q.x*=1.-fall*top*.36;
          transformed=q+vec3(0.,.926,-.064);
        }
      }
      transformed=mix(transformed, vec3(0.,.67,0.),smoothstep(.73,1.,flight.w));
    `,
        );
  };
  const pack = new T.Mesh(geometry(), material);
  root.add(pack);
  function update(time: number, deployment: number, bank: number, fold = 0) {
    control.set(
      time + (color & 255) * 0.022,
      T.MathUtils.clamp(deployment, 0, 1),
      T.MathUtils.clamp(bank, -1, 1),
      fold,
    );
  }
  return { root, update, material };
}
