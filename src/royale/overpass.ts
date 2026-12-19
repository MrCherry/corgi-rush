import { SceneTextures } from "./scene-textures";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  axes,
  approach,
  crest,
  deckHeight,
  deckY,
  halfWidth,
  local,
} from "./ground";

const wood = 1,
  iron = 2,
  rope = 3,
  stone = 4,
  snow = 5,
  glow = 6,
  grip = 7;
const styles = [
  {
    boards: [0x926941, 0x93643d, 0x886141, 0xa67e53],
    timber: 0x513627,
    trim: 0x554736,
  },
  {
    boards: [0xc1ac8d, 0xb99c77, 0xc0ad91, 0x9f907a],
    timber: 0x645343,
    trim: 0x356260,
  },
  {
    boards: [0x665342, 0x735f4a, 0x7d6856, 0x715946],
    timber: 0x493932,
    trim: 0x313539,
  },
  {
    boards: [0x815438, 0x693e2b, 0x926246, 0x754630],
    timber: 0x543227,
    trim: 0x574034,
  },
  {
    boards: [0x72422d, 0x673b2a, 0x79432b, 0x824733],
    timber: 0x3a221f,
    trim: 0x8e361e,
  },
  {
    boards: [0x9a9d9c, 0xa4a69e, 0x8b908e, 0x929998],
    timber: 0x505a60,
    trim: 0x363f47,
  },
];
type Coord = [number, number, number];
function structure(region: number) {
  const theme = styles[region],
    alpine = region === 0,
    bay = region === 1,
    winter = region === 2,
    rail = region === 3,
    japan = region === 4,
    moon = region === 5;
  const frame = moon ? iron : wood;
  const dark = 0x343332,
    bronze = 0xad7a40,
    steel = 0x8b9090;
  const { sin, cos, PI } = Math;
  const parts: T.BufferGeometry[] = [];
  function add(
    geo: T.BufferGeometry,
    color: number,
    finish: number,
    onDeck = false,
    along = false,
  ) {
    const p = geo.getAttribute("position");
    const uv = geo.getAttribute("uv");
    const ox = sin(parts.length * 2.39),
      oy = cos(parts.length * 7.12);
    if (onDeck) {
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + deckY(p.getX(i)));
      geo.computeVertexNormals();
    }
    const colors = new Float32Array(p.count * 3);
    const dye = new T.Color(color);
    const n = geo.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (finish === wood && !along && !onDeck) {
        uv.setXY(i, ox + x * 0.81 + z * 0.69, oy + y * 0.43);
      } else if (finish === wood) {
        uv.setXY(
          i,
          ox + (along ? z : x) * 0.98 + (y - (onDeck ? deckY(x) : 0)) * 0.68,
          oy + (along ? x : z) * 0.31 + y * 0.12,
        );
      } else uv.setXY(i, x * 0.6 - z * 0.42 + ox, y * 0.7 + 0.41 * z + oy);
      const ao =
        0.72 +
        0.28 * Math.min(1, Math.max(0, y * 1.6)) * (0.8 + 0.2 * n.getY(i));
      colors[3 * i] = dye.r * ao;
      colors[3 * i + 1] = dye.g * ao;
      colors[3 * i + 2] = dye.b * ao;
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    geo.setAttribute(
      "finish",
      new T.BufferAttribute(new Float32Array(p.count).fill(finish), 1),
    );
    if (!geo.index) geo.setIndex(Array.from({ length: p.count }, (_, i) => i));
    parts.push(geo);
  }
  function board(
    x: number,
    y: number,
    z: number,
    length: number,
    h: number,
    w: number,
    color: number,
    finish = wood,
    bevel = 0,
    followDeck = true,
  ) {
    // Only the two long top edges need a bevel on each walking plank.
    if (bevel && w > 1) {
      const shape = new T.Shape();
      const l = 0.5 * length,
        t = 0.5 * h;
      shape.moveTo(-l, -t);
      shape.lineTo(l, -t);
      shape.lineTo(l, t - bevel);
      shape.lineTo(l - bevel, t);
      shape.lineTo(-l + bevel, t);
      shape.lineTo(-l, t - bevel);
      shape.closePath();
      add(
        new T.ExtrudeGeometry(shape, {
          depth: w,
          bevelEnabled: false,
        }).translate(x, y, z - w * 0.5),
        color,
        finish,
        followDeck,
      );
      return;
    }
    const piece = bevel
      ? new RoundedBoxGeometry(length, h, w, 1, bevel)
      : new T.BoxGeometry(length, h, w);
    add(piece.translate(x, y, z), color, finish, followDeck, length > w);
  }
  function beam(
    start: Coord,
    end: Coord,
    r: number,
    color: number,
    finish = wood,
    square = false,
  ) {
    const a = new T.Vector3(...start),
      b = new T.Vector3(...end);
    const q = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    const mid = a.clone().lerp(b, 0.5);
    const h = a.distanceTo(b);
    const piece = square
      ? new T.BoxGeometry(2 * r, h, 2 * r)
      : new T.CylinderGeometry(r, r, h, r > 0.12 ? 14 : 7);
    add(
      piece.applyQuaternion(q).translate(mid.x, mid.y, mid.z),
      color,
      finish,
      false,
      Math.abs(a.x - b.x) > 0.25,
    );
  }
  const spans = [-approach, -crest, crest, approach];
  const width = halfWidth * 2;
  for (let k = 0; k < 3; k++) {
    const start = spans[k],
      length = spans[k + 1] - start,
      center = start + length / 2;
    const count = moon ? 8 : bay ? 30 : rail ? 25 : alpine ? 21 : 27;
    const pitch = length / count;
    board(center, -0.126, 0, length, 0.224, width - 0.08, theme.timber, frame);
    for (let i = 0; i < count; i++) {
      const x = start + (i + 0.5) * pitch;
      const shade =
        theme.boards[(i * 3 + k + Math.floor(i * 0.38)) % theme.boards.length];
      if (moon) {
        for (const lane of [-1, 0, 1]) {
          const z = (lane * width) / 3;
          board(
            x,
            -0.036,
            z,
            pitch - 0.015,
            0.072,
            width / 3 - 0.016,
            lane ? shade : 0x565e61,
            lane ? iron : grip,
            0.012,
          );
          for (const d of [-1, 1]) {
            board(
              x + d * pitch * 0.324,
              0.001,
              z,
              0.023,
              0.003,
              0.92,
              0x383c3d,
              grip,
            );
          }
        }
      } else {
        const weather = alpine || bay || rail;
        const edge = weather ? 0.021 * sin(x * 71) : 0;
        board(
          x,
          -0.045,
          edge,
          pitch - (weather ? 0.016 : 0.009),
          0.09,
          width,
          shade,
          wood,
          0.008,
        );
      }
      for (const s of [-1, 1]) {
        const z = s * (halfWidth - (moon ? 0.35 : 0.28));
        add(
          new T.CylinderGeometry(0.026, 0.029, 0.009, 6).translate(
            x,
            -0.001,
            z,
          ),
          rail ? dark : 0x63594e,
          iron,
          true,
        );
        if (moon || (winter && i % 4 === 0)) {
          board(
            x,
            0.001,
            s * (halfWidth - 0.139),
            moon ? 0.28 : 0.102,
            0.009,
            0.034,
            moon ? 0xe9aa5d : 0xf9c286,
            glow,
          );
        }
      }
    }
    for (const s of [-1, 1]) {
      const z = halfWidth * s;
      board(
        center,
        -0.147,
        z - 0.064 * s,
        length,
        0.168,
        0.138,
        theme.trim,
        frame,
      );
      board(
        center,
        -0.212,
        z - 0.217 * s,
        length,
        0.15,
        0.161,
        theme.timber,
        frame,
      );
      if (rail) {
        // Recessed rail heads set into the sleeper surface.
        board(center, -0.021, 0.872 * s, length, 0.049, 0.119, 0x6a6561, iron);
        board(center, -0.009, 0.872 * s, length, 0.039, 0.065, steel, iron);
        for (let i = 0; i < count; i += 2) {
          const x = start + (i + 0.5) * pitch;
          board(x, 0.003, 0.872 * s, 0.116, 0.01, 0.265, theme.trim, iron);
          for (const d of [-1, 1])
            board(
              x,
              0.011,
              0.872 * s + d * 0.094,
              0.045,
              0.009,
              0.04,
              dark,
              iron,
            );
        }
      }
      if (winter) {
        board(
          center,
          -0.022,
          s * (halfWidth - 0.091),
          length,
          0.082,
          0.182,
          0xe0edf2,
          snow,
          0.034,
        );
      }
      if (japan) {
        board(center, -0.223, z, length, 0.03, 0.046, bronze, iron);
        board(center, -0.035, z, length, 0.09, 0.078, theme.trim, wood, 0.012);
      }
      if (bay || moon) {
        board(
          center,
          -0.026,
          z - 0.045 * s,
          length,
          0.061,
          0.099,
          theme.trim,
          moon ? iron : wood,
        );
      }
    }
  }

  // The rigid ramps are solid beyond x=7. Skin those volumes so their
  // collision boundary is visible when approached from below.
  for (const s of [-1, 1]) {
    const x = 4 * s;
    const toe = s * 7;
    const wall = new T.Shape();
    wall.moveTo(toe, -0.05);
    wall.lineTo(toe, 2.18);
    wall.lineTo(s * 13.4, -0.05);
    wall.closePath();
    add(
      new T.ExtrudeGeometry(wall, {
        depth: width - 0.06,
        bevelEnabled: false,
      }).translate(0, 0, -halfWidth + 0.03),
      moon ? theme.timber : rail ? 0x593929 : japan ? 0x605852 : 0x68665c,
      moon ? iron : stone,
    );
    for (const side of [-1, 1]) {
      const z = side * 1.86;
      const rim = side * halfWidth;
      const pier = alpine || bay || winter;
      const footing = japan ? 0x837b71 : 0x56534f;
      if (pier) {
        const log = new T.CylinderGeometry(0.191, 0.204, 2.94, 15, 12);
        const p = log.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const a = p.getX(i),
            b = p.getZ(i),
            h = p.getY(i);
          const f =
            1 +
            0.029 * cos(a * 31 + h * 3) +
            0.052 * sin(b * 45 + a * 25 + h * 0.6);
          p.setXYZ(i, a * f + 0.012 * sin(h * 5), h, b * f);
        }
        log.computeVertexNormals();
        add(log.translate(x, 1.47, z), theme.timber, wood);
      } else {
        beam([x, 0, z], [x, 2.91, z], 0.174, theme.timber, frame, true);
      }
      beam(
        [x, -0.01, z],
        [x, 0.18, z],
        0.217,
        moon ? steel : footing,
        moon ? iron : stone,
        !pier,
      );
      for (const y of [0.23, 2.59]) {
        if (bay || alpine) {
          for (let j = 0; j < 5; j++)
            add(
              new T.TorusGeometry(0.205, 0.023, 4, 13)
                .rotateX(PI / 2)
                .rotateZ(0.024)
                .translate(x, y + j * 0.043, z),
              j % 2 ? 0xa38a65 : 0xc2a884,
              rope,
            );
        } else
          beam(
            [x, y, z],
            [x, y + 0.127, z],
            pier ? 0.215 : 0.186,
            japan ? bronze : moon ? steel : dark,
            iron,
            !pier,
          );
      }
      for (const d of [-1, 1]) {
        beam(
          [x, 2.26, z],
          [x + 0.82 * d, 2.881, z],
          0.088,
          theme.timber,
          frame,
          !pier,
        );
      }
      if (moon) {
        for (const y of [0.392, 2.48])
          beam([x, y, z], [x, y + 0.025, z], 0.186, 0x93d7e7, glow, true);
      }
      if (rail || moon || bay) {
        const shade = moon ? 0x81898e : theme.timber;
        for (let i = 0; i < 6; i++) {
          const a = 7 + i * 0.975,
            b = a + 0.975;
          const h = deckY(a) - 0.194;
          beam([s * a, 0, rim], [s * a, h, rim], 0.075, shade, frame, true);
          beam(
            [s * a, 0.042, rim],
            [s * b, Math.max(0.055, deckY(b) - 0.229), rim],
            0.055,
            shade,
            frame,
            true,
          );
          if (rail)
            beam(
              [s * b, 0.042, rim + 0.014 * side],
              [s * a, h, rim + 0.014 * side],
              0.047,
              theme.trim,
              wood,
              true,
            );
        }
      } else {
        for (let row = 0; row < 6; row++) {
          const h = 0.323 * row + 0.115,
            limit = (2.18 - h - 0.137) * 2.87;
          for (let i = 0; i < limit; i += 0.94) {
            const w = Math.min(limit - i, 0.94);
            const tint = [0x8b8476, 0x7d786b, 0x64645b, 0x726f67][
              (row * 3 + Math.round(i)) % 4
            ];
            board(
              s * (7 + i + w * 0.5),
              h,
              rim - 0.036 * side,
              w - 0.012,
              0.306,
              0.122,
              tint,
              stone,
              0.022,
              false,
            );
          }
        }
      }
    }
    beam([x, 2.75, -2.14], [x, 2.75, 2.14], 0.111, theme.timber, frame, true);
  }

  for (const s of [-1, 1]) {
    const z = s * (halfWidth + 0.035);
    if (japan) {
      // A low arched stringer and cross ties support the flat walking surface.
      const arch = (x: number) => deckHeight - 0.32 - 0.604 * (x / 4.18) ** 2;
      for (let j = 0; j < 20; j++) {
        const a = -4.2 + j * 0.42,
          b = a + 0.42;
        beam([a, arch(a), z], [b, arch(b), z], 0.101, 0x55231a, wood, true);
        beam(
          [a, arch(a) - 0.088, z],
          [b, arch(b) - 0.088, z],
          0.018,
          bronze,
          iron,
          true,
        );
        if (j % 2 === 0)
          beam(
            [a, arch(a), z],
            [a, deckHeight - 0.133, z],
            0.059,
            theme.trim,
            wood,
            true,
          );
      }
      for (const x of [-7, -4, 0, 4, 7]) {
        const y = deckY(x);
        const outer = z + 0.109 * s;
        board(x, -0.114, outer, 0.32, 0.091, 0.389, theme.timber, wood);
        board(x, -0.042, outer, 0.217, 0.063, 0.217, bronze, iron);
        board(x, 0.108, outer, 0.174, 0.258, 0.174, 0xffa958, glow);
        for (const a of [-1, 1])
          for (const b of [-1, 1]) {
            const xx = x + 0.092 * a,
              zz = outer + 0.092 * b;
            beam(
              [xx, y - 0.043, zz],
              [xx, y + 0.246, zz],
              0.015,
              theme.timber,
              wood,
              true,
            );
          }
        board(x, 0.238, outer, 0.276, 0.044, 0.276, theme.timber, wood, 0.008);
        add(
          new T.CylinderGeometry(0.065, 0.204, 0.085, 4)
            .rotateY(PI / 4)
            .translate(x, 0.297, outer),
          0x554634,
          iron,
          true,
        );
        add(
          new T.SphereGeometry(0.034, 8, 5).translate(x, 0.357, outer),
          bronze,
          iron,
          true,
        );
      }
    } else if (alpine || bay || winter) {
      const step = alpine ? 3.5 : 2.5;
      for (let span = -3; span < 3; span++) {
        const x = step * span;
        const line = new T.CatmullRomCurve3(
          Array.from({ length: 11 }, (_, i) => {
            const a = x + i * 0.1 * step;
            return new T.Vector3(
              a,
              deckY(a) - 0.146 - (alpine ? 0.31 : 0.21) * sin(PI * i * 0.1),
              z,
            );
          }),
        );
        add(
          new T.TubeGeometry(line, 14, bay ? 0.034 : alpine ? 0.025 : 0.014, 6),
          winter ? dark : 0x9a825d,
          winter ? iron : rope,
        );
        if (winter) {
          for (let j = 0; j < 8; j++) {
            const t = j / 8;
            const a = x + t * step;
            const h = 0.09 + 0.135 * (1 + sin(a * 97));
            add(
              new T.ConeGeometry(0.053, h, 6)
                .rotateZ(PI)
                .translate(a, -0.127 - h * 0.5, z),
              0xb6d5e0,
              snow,
              true,
            );
            if (j % 2 === 0) {
              const p = line.getPoint((j + 0.5) / 8);
              add(
                new T.SphereGeometry(0.047, 7, 5).translate(
                  p.x,
                  p.y - 0.043,
                  z + s * 0.038,
                ),
                0xffbd76,
                glow,
              );
            }
          }
        }
        if (bay) {
          add(
            new T.TorusGeometry(0.081, 0.022, 6, 16).translate(x, -0.156, z),
            steel,
            iron,
            true,
          );
          if (span % 2 === 0) {
            add(
              new T.TorusGeometry(0.228, 0.091, 9, 24).translate(
                x,
                -0.323,
                z + s * 0.081,
              ),
              0x242827,
              grip,
              true,
            );
            add(
              new T.TorusGeometry(0.217, 0.012, 5, 20).translate(
                x,
                -0.323,
                z + s * 0.17,
              ),
              0x494d4a,
              grip,
              true,
            );
          }
        }
        if (alpine) {
          for (const j of [-1, 0, 1]) {
            add(
              new T.TorusGeometry(0.111, 0.022, 4, 12)
                .rotateY(PI / 2)
                .translate(x + 0.046 * j, -0.116, z - s * 0.081),
              0xaf8e60,
              rope,
              true,
            );
          }
        }
      }
    } else {
      // Open side trusses stay underneath the deck, preserving the crossing.
      const bottom = deckHeight - (moon ? 0.445 : 0.512);
      beam([-5, bottom, z], [5, bottom, z], 0.049, theme.trim, frame, true);
      for (let j = 0; j < 20; j++) {
        const x = -5 + j * 0.5,
          h = deckHeight - 0.122;
        beam(
          [x, j % 2 ? h : bottom, z],
          [x + 0.5, j % 2 ? bottom : h, z],
          0.039,
          moon ? steel : theme.trim,
          frame,
          true,
        );
        if (j % 2 === 0) {
          board(
            x,
            bottom,
            z + 0.043 * s,
            0.121,
            0.121,
            0.025,
            moon ? steel : dark,
            iron,
            0,
            false,
          );
          if (moon)
            board(
              x,
              bottom,
              z + 0.065 * s,
              0.074,
              0.032,
              0.018,
              0xf2a355,
              glow,
              0,
              false,
            );
        }
      }
    }
  }
  return mergeGeometries(parts);
}

let scans: T.Texture[] | undefined;
function deckMaterial(region: number) {
  if (!scans) {
    const loader = new SceneTextures().setPath("/royale/toys/");
    scans = ["rough_wood", "sandstone_cracks", "rough_linen"].map((name) => {
      const t = loader.load(name + ".webp");
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    });
  }
  const [oak, rock, linen] = scans;
  const dog = new T.Vector3(),
    eye = new T.Vector3();
  const clock = { value: 0 };
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    bumpMap: rock,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.woodScan = { value: oak };
    shader.uniforms.weaveScan = { value: linen };
    shader.uniforms.biome = { value: region };
    shader.uniforms.pet = { value: dog };
    shader.uniforms.viewer = { value: eye };
    shader.uniforms.showTime = clock;
    shader.vertexShader =
      `
      attribute float finish;
      varying vec3 bridgePoint;
      varying float surfaceType;
      uniform float showTime;
      ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        bridgePoint=position;
        surfaceType=finish;
        `,
      );
    shader.fragmentShader =
      `
      varying vec3 bridgePoint;
      varying float surfaceType;
      uniform vec3 pet,viewer;
      uniform float showTime,biome;
      uniform sampler2D woodScan,weaveScan;
      ` +
      shader.fragmentShader
        .replace(
          "#include <clipping_planes_fragment>",
          `
        #include <clipping_planes_fragment>
        // Only the decorative rails need a view corridor. Keep the deck
        // opaque even when looking up from directly underneath it.
        vec3 sight=viewer-pet;
        vec3 delta=bridgePoint-pet;
        float bridgeDepth=dot(sight,delta)/max(dot(sight,sight),.0001);
        float bridgeOffset=length(delta-clamp(bridgeDepth,0.,1.)*sight);
        float corridor=(1.-smoothstep(1.18,1.87,bridgeOffset))*smoothstep(-.09,.05,bridgeDepth);
        corridor*=smoothstep(-.594,-.408,delta.y);
        float deck=${deckHeight.toFixed(2)}*clamp((${approach.toFixed(2)}-abs(bridgePoint.x))/${(approach - crest).toFixed(2)},0.,1.);
        float wipe=max(corridor,1.-smoothstep(.42,.93,distance(viewer,bridgePoint)))
                   *smoothstep(.06,.19,bridgePoint.y-deck);
        if(wipe>0. && wipe>=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))) discard;
      `,
        )
        .replace(
          "#include <color_fragment>",
          `
        #include <color_fragment>
        vec2 st=vBumpMapUv;
        float grit=texture2D(bumpMap,st*2.71).r-.706;
        float fibers=texture2D(woodScan,st).r-.414;
        float weave=texture2D(weaveScan,st*2.3).r-.53;
        float patina=texture2D(bumpMap,bridgePoint.xz*.19).g-.706;
        float relief=grit+patina*.53;
        float wear=smoothstep(1.82,2.16,abs(bridgePoint.z));
        if(surfaceType<1.5){
          relief=2.28*fibers+.62*grit+.78*patina;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.237,.164,.101),wear*.153);
          if(biome==0.){
            float moss=wear*smoothstep(.03,.24,grit+patina);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.125,.043),.43*moss);
          }else if(biome==1.){
            float stripe=1.-smoothstep(.032,.038,abs(abs(bridgePoint.z)-1.705));
            float scuffs=smoothstep(-.156,.116,grit+patina+fibers);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.786,.747,.607),.82*stripe*scuffs);
          }else if(biome==2.){
            float dust=smoothstep(.02,.31,.17*wear+.68*patina+.84*grit);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.83,.88),dust*.93);
          }
        }else if(surfaceType<2.5){
          relief=.67*grit+.19*weave+.35*patina;
        }else if(surfaceType<3.5){
          relief=2.02*weave+1.6*grit;
        }else if(surfaceType<4.5){
          relief=2.16*grit+.77*patina;
        }else if(surfaceType>6.5){
          relief=1.53*weave+grit;
          if(biome==5.){
            vec2 tread=bridgePoint.xz*vec2(13.,15.);
            float fade=1.-smoothstep(.084,.44,length(fwidth(tread)));
            float rib=abs(fract(tread.x+tread.y)-.5);
            float crossRib=abs(fract(tread.x-tread.y)-.5);
            relief+=.32*fade*(1.-smoothstep(.04,.18,min(rib,crossRib)));
          }
        }
        diffuseColor.rgb*=clamp(1.+relief,.32,1.52);
      `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
          normal=perturbNormalArb(-vViewPosition,normal,.86*vec2(dFdx(relief),dFdy(relief)),faceDirection);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
          float roughnessFactor=clamp((abs(surfaceType-2.)<.1?.39:surfaceType<1.5?.71:.88)-.35*relief,.22,1.);
        `,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `
          float metalnessFactor=abs(surfaceType-2.)<.1?.59:.0;
        `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
          #include <emissivemap_fragment>
          if(abs(surfaceType-6.)<.1) totalEmissiveRadiance+=diffuseColor.rgb*(2.15+.04*sin(showTime*2.+bridgePoint.x));
          if(biome==4.){
            vec3 p=abs(bridgePoint);
            float dx=min(p.x,abs(p.x-4.));
            float d=min(length(vec2(dx,p.y-3.18)),length(vec2(p.x-7.,p.y-2.46)));
            float f=1.-smoothstep(.0,.84,length(vec2(d,p.z-2.30)));
            totalEmissiveRadiance+=vec3(.394,.158,.035)*f*f;
          }`,
        );
  };
  return { material, dog, eye, clock };
}

export function makeOverpass(scene: T.Scene, region: number) {
  const shader = deckMaterial(region);
  const bridge = new T.Mesh(structure(region), shader.material);
  bridge.name = [
    "Pine log crossing",
    "Tidewater pier",
    "Frosted footbridge",
    "Canyon trestle",
    "Lantern bridge",
    "Lunar gantry",
  ][region];
  bridge.rotation.y = axes[region];
  bridge.receiveShadow = bridge.castShadow = true;
  scene.add(bridge);
  return {
    update(player: T.Vector3, camera: T.Vector3, time: number) {
      const dog = local(region, player.x, player.z),
        eye = local(region, camera.x, camera.z);
      shader.dog.set(dog.x, player.y + 0.636, dog.z);
      shader.eye.set(eye.x, camera.y, eye.z);
      shader.clock.value = time;
    },
  };
}
