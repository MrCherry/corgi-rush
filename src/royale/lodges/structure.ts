import { SceneTextures } from "../scene-textures";
import * as T from "three";
import { firstSign, printAtlas, printUV } from "./prints";
import { CameraBounds } from "../camera";
import { fadeLodge } from "./detail";

// The eight photographic tiles are arranged in two rows, see lodges/CREDITS.md.
// Negative slots identify hardware, glazing, lanterns and the printed atlas.
export const plank = 0,
  stone = 1,
  plaster = 2,
  brick = 3,
  slate = 4,
  sheet = 5,
  tile = 6,
  cedar = 7,
  paint = -1,
  metal = -2,
  glass = -3,
  light = -4,
  hearth = -60;
export const flameTime = { value: 0 };
const colorChannel = (value: number) =>
  Math.min(65535, Math.round(65535 * value));
const metres = [2.4, 1.8, 1.55, 2.7, 1.95, 2.5, 2.65, 1.85];

// Match only the shared joinery palette. Orange hull markings can use
// exactly the same material slots as a stair tread or cabinet door.
const lunarTints = new Map([
  [0x613a24, 0x52667a],
  [0x362b24, 0x283345],
  [0x342820, 0x293449],
  [0xc28b52, 0xc4d2de],
  [0xcc995e, 0xd7e3ed],
  [0xf6c999, 0x94a9bb],
  [0xc58942, 0x8eabba],
  [0xcb9652, 0x9eaebe],
  [0xb48447, 0x8597ae],
  [0xffe6b9, 0xeaf0f6],
  [0xe4cba3, 0xd2e6ef],
  [0xffefcf, 0xeaf0f6],
  [0xecc595, 0xb5c9d7],
  [0x9a8b76, 0x7d8b94],
  [0xeccaaa, 0xd3dee6],
  [0xffe8c9, 0xd7e2ea],
  [0xffe6bf, 0xeaf0f6],
  [0xcfa287, 0xb7cfe0],
  [0xc68a5b, 0xb5c3cb],
  [0xedcebd, 0xb0bec7],
  [0x954230, 0x30373f],
]);

export function cladding() {
  const loader = new SceneTextures().setPath("/royale/lodges/");
  const map = loader.load("color.webp");
  map.colorSpace = T.SRGBColorSpace;
  const normalMap = loader.load("normal.webp");
  map.anisotropy = normalMap.anisotropy = 4;
  const material = new T.MeshStandardMaterial({
    map,
    normalMap,
    vertexColors: true,
  });
  const prints = printAtlas();
  material.onBeforeCompile = (shader) => {
    fadeLodge(shader);
    shader.uniforms.lodgePrints = { value: prints };
    shader.uniforms.flameTime = flameTime;
    shader.vertexShader =
      "attribute float finish; varying vec3 vRoom, vAt; varying float vFinish;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n vFinish = finish; vRoom=room.xyz/16.; vAt=position;",
      );
    shader.fragmentShader =
      "varying float vFinish; varying vec3 vRoom, vAt; uniform sampler2D lodgePrints; uniform float flameTime;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      // Gradients in unwrapped coordinates prevent a blurry line at repeats.
      vec2 lodgeSize=vec2(.25,.5);
      vec2 dxTile=dFdx(vMapUv)*lodgeSize,dyTile=dFdy(vMapUv)*lodgeSize;
      float slot=floor(vFinish+.5);
      vec2 at=vec2(mod(slot,4.),1.-floor(slot*.25));
      vec2 guard=clamp(1.05*fwidth(vMapUv),vec2(.002),vec2(.29));
      vec2 localUV=clamp(fract(vMapUv),guard,1.-guard);
      vec2 sampleUV=(at+localUV)*lodgeSize;
      if(slot>=0.){
        vec3 pigment=textureGrad(map,sampleUV,dxTile,dyTile).rgb;
        if(slot==2. || slot==5.) pigment=mix(pigment,vec3(dot(pigment,vec3(.31,.59,.1))),.88);
        float gain=slot==2. ? 2.45 : slot==5. ? 2.9 : slot==3. ? 1.42 : 1.13;
        diffuseColor.rgb*=pigment*gain;
      } else if (slot<=-5. && slot!=-60.){
        diffuseColor.rgb*=textureGrad(lodgePrints,vMapUv,dxTile/lodgeSize,dyTile/lodgeSize).rgb;
      }
      // Distance into the room, in the unrotated building frame. Darken
      // the plinth, corners and the junction between a beam and its soffit.
      vec2 margin=vRoom.xz*.5-abs(vAt.xz);
      float inward=smoothstep(.04,.25,min(margin.x,margin.y))*
        (1.-smoothstep(.0,.08,vAt.y-vRoom.y));
      float joint=min(vAt.y,vRoom.y-vAt.y);
      float wallGap=min(margin.x,margin.y);
      float contact = 1.-smoothstep(.27,.98,wallGap);
      float corner = 1.-smoothstep(.3,1.15,max(margin.x,margin.y));
      float edge = 1.-smoothstep(.03,.54,joint);
      diffuseColor.rgb*=1.-inward*(.36*contact*edge+.23*corner);
      diffuseColor.rgb*=1.-.24*(1.-inward)*(1.-smoothstep(.0,.83,vAt.y));

    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      if(slot>=0.){
        vec3 relief=textureGrad(normalMap,sampleUV,dxTile,dyTile).rgb*2.-1.;
        relief.xy*=.78;
        normal=normalize(tbn*relief);
      }
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
      float roughnessFactor=slot==-3. ? .14 : slot==-2. ? .34 : slot==5. ? .56 : .87;
    `,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `
      float metalnessFactor=slot==-3. ? .43 : slot==-2. ? .61 : slot==5. ? .38 : 0.;
    `,
        )
        .replace(
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
           // The roof blocks the open sky. Keep sun through openings and
           // local lamps, with a shallower falloff just inside the doors.
           float shelter = inward * mix(.26, .64, smoothstep(.1, 2.6, wallGap));
           reflectedLight.indirectDiffuse *= 1. - shelter;
           reflectedLight.indirectSpecular *= 1. - shelter;
          `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
      if(slot==-60.) {
        vec2 st = vMapUv;
        float core = 1.-smoothstep(.17,.5,abs(st.x-.5));
        float t=flameTime;
        float lift=st.y*9.-t*4.;
        float flicker=sin(21.*st.x+sin(lift))+sin(37.*st.x+.83*sin(1.7*lift+t));
        float plume=(.46+.085*flicker+.077*sin(13.*st.x+lift))*core-st.y;
        vec3 fire=mix(vec3(1.,.092,.007),vec3(1.,.66,.15),smoothstep(.0,.48,plume));
        totalEmissiveRadiance+=fire*(.55+2.6*smoothstep(-.11,.16,plume))*smoothstep(-.27,.048,plume)*core;
      }
      if(slot==-4.) totalEmissiveRadiance+=diffuseColor.rgb*2.35;
      if(slot==-3.) totalEmissiveRadiance+=diffuseColor.rgb*.36;
      if(inward>.001 && slot!=-4.) {
        // Lamps throw warm pools up the wall and across the plaster.
        vec3 delta = vec3(margin.x-.44,vAt.y-2.32,margin.y-.85);
        float sconce=1./(1.+6.*dot(delta,delta));
        float crown=1./(1.+.34*dot(vAt.xz,vAt.xz)+1.4*pow(max(0.,vRoom.y-vAt.y),2.));
        totalEmissiveRadiance+=diffuseColor.rgb*inward*vec3(1.,.57,.28)*
          (.16+1.6*sconce+.87*crown);
      }
    `,
        );
  };
  return material;
}

// A single translucent draw per nearby building. The interior and
// landscape remain visible head-on, the sky takes over at grazing angles.
export function windowGlass() {
  const m = new T.MeshStandardMaterial({
    color: 0x91b6bf,
    roughness: 0.105,
    metalness: 0.28,
    opacity: 0.115,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
  });
  m.forceSinglePass = true;
  m.onBeforeCompile = (shader) => {
    fadeLodge(shader, true);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      float edge = 1.-abs(dot(normal,normalize(vViewPosition)));
      diffuseColor.a=(diffuseColor.a+.63*edge*edge*edge)*vLodgeCoverage;
      #include <opaque_fragment>`,
    );
  };
  return m;
}

const cube = new T.BoxGeometry();
const spire = new T.CylinderGeometry(0.018, 0.5, 1, 8);
const round = new T.CylinderGeometry(0.5, 0.5, 1, 10);
const sphere = new T.SphereGeometry(0.5, 5, 4);
const pipe = new T.TorusGeometry(0.44, 0.06, 5, 16);
export const base = 0,
  roof = 5;
const sectionsPerLevel = 11;

// All parts in a house share one draw, including fittings and the cut edges.
// Section IDs follow the four exterior normals (+X, -X, +Z, -Z) and the roof.
// 6–10 are the gallery and independently removable stair flights.
export class Structure {
  private bounds = new CameraBounds();
  private wallAxis = new T.Vector3(0, 1, 0);
  private orientation = new T.Quaternion();
  constructor(
    private width: number,
    private depth: number,
    private height: number,
    private readonly lunar = false,
  ) {}
  section = base;
  detail = false;
  silhouette = false;
  private x = 0;
  private z = 0;
  private cos = 1;
  private sin = 0;
  private panes: number[] = [];
  private position: number[] = [];
  private normals: number[] = [];
  private uv: number[] = [];
  private colors: number[] = [];
  private finishes: number[] = [];
  private parts = Array.from(
    { length: 3 * sectionsPerLevel },
    () => [] as number[],
  );
  private dye = new T.Color();
  private v = new T.Vector3();
  private n = new T.Vector3();
  private euler = new T.Euler();
  private rotation = new T.Quaternion();
  face(x: number, z: number, angle: number) {
    this.x = x;
    this.z = z;
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
  }
  private get bucket() {
    return (
      this.section +
      sectionsPerLevel * (this.detail ? 2 : this.silhouette ? 0 : 1)
    );
  }

  // A pair of continuous spandrels straddles the opening. The solid
  // masonry piers retain their end faces for real, shadowed reveals.
  windows(
    span: number,
    low: number,
    high: number,
    centres: number[],
    y: number,
    width: number,
    height: number,
    tint: number,
    surface: number,
    upper = false,
  ) {
    const back = upper ? -0.28 : -0.14,
      front = upper ? 0.105 : 0.14;
    const c = this.cos,
      s = this.sin,
      z = upper ? 0.154 : 0.181;
    const bottom = y - height / 2,
      top = y + height / 2;
    const solid = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 > x0 && y1 > y0)
        this.box(
          (x0 + x1) / 2,
          (y0 + y1) / 2,
          (back + front) / 2,
          x1 - x0,
          y1 - y0,
          front - back,
          tint,
          surface,
        );
    };
    solid(-span / 2, span / 2, low, bottom);
    solid(-span / 2, span / 2, top, high);
    let next = -span / 2;
    for (const mid of centres) {
      const l = mid - width / 2,
        r = mid + width / 2;
      solid(next, l, bottom, top);
      next = r;
      for (const [x, v] of [
        [l, bottom],
        [r, bottom],
        [r, top],
        [l, bottom],
        [r, top],
        [l, top],
      ]) {
        this.panes.push(this.x + c * x + s * z, v, this.z + c * z - s * x);
      }
    }
    solid(next, span / 2, bottom, top);
  }

  private applyFinish(tint: number, surface: number) {
    if (!this.lunar || surface <= glass) {
      this.dye.set(tint);
      return surface;
    }

    this.dye.set(lunarTints.get(tint) ?? tint);
    if (surface === cedar) return metal;
    if (surface === plaster) return paint;
    if (surface === plank || surface === brick || surface === stone)
      return sheet;
    return surface;
  }

  // Vertical trapezoid used for a gable, dormer or pennant.
  panel(
    left: number,
    right: number,
    bottom: number,
    highLeft: number,
    highRight: number,
    z: number,
    tint: number,
    surface: number,
  ) {
    const c = this.cos,
      s = this.sin,
      first = this.finishes.length;
    this.parts[this.bucket].push(
      first,
      first + 1,
      first + 2,
      first,
      first + 2,
      first + 3,
    );

    surface = this.applyFinish(tint, surface);
    const color = this.dye,
      scale = 1 / (metres[surface] ?? 1);
    for (const [x, y] of [
      [left, bottom],
      [right, bottom],
      [right, highRight],
      [left, highLeft],
    ]) {
      this.position.push(this.x + c * x + s * z, y, this.z + c * z - s * x);
      this.normals.push(Math.round(127 * s), 0, Math.round(127 * c));
      this.uv.push(x * scale, y * scale);
      this.finishes.push(surface);
      this.colors.push(
        colorChannel(color.r),
        colorChannel(color.g),
        colorChannel(color.b),
      );
    }
  }

  cone(
    x: number,
    y: number,
    z: number,
    diameter: number,
    h: number,
    tint: number,
    surface = metal,
  ) {
    this.piece(spire, x, y, z, diameter, h, diameter, tint, surface);
  }

  // Coordinates run along a wall, up from grade and out from its center plane.
  private piece(
    shape: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    surface: number,
    roll = 0,
    pitch = 0,
  ) {
    const c = this.cos,
      s = this.sin;
    const source = shape.attributes.position,
      norm = shape.attributes.normal;
    const first = this.finishes.length;
    const buffer = this.parts[this.bucket];
    const idx = shape.index!;
    for (let i = 0; i < idx.count; i++) buffer.push(first + idx.getX(i));

    surface = this.applyFinish(tint, surface);
    const dye = this.dye;
    const scale = 1 / (metres[surface] ?? 1);
    const q = this.rotation.setFromEuler(this.euler.set(pitch, 0, roll));
    if (w * h * d > 0.01 && Math.max(w, h, d) > 0.32) {
      this.orientation
        .setFromAxisAngle(this.wallAxis, Math.atan2(s, c))
        .multiply(q);
      this.bounds.add(
        this.x + c * x + s * z,
        y,
        this.z + c * z - s * x,
        w,
        h,
        d,
        this.orientation,
      );
    }

    for (let i = 0; i < source.count; i++) {
      const p = this.v
        .set(source.getX(i) * w, source.getY(i) * h, source.getZ(i) * d)
        .applyQuaternion(q);
      const n = this.n
        .set(norm.getX(i) / w, norm.getY(i) / h, norm.getZ(i) / d)
        .normalize()
        .applyQuaternion(q);
      const X = x + p.x,
        Y = y + p.y,
        Z = z + p.z;
      this.position.push(this.x + c * X + s * Z, Y, this.z + c * Z - s * X);
      this.normals.push(
        Math.round(127 * (c * n.x + s * n.z)),
        Math.round(127 * n.y),
        Math.round(127 * (c * n.z - s * n.x)),
      );

      this.finishes.push(surface);
      const top = Math.abs(n.y) > 0.75;
      const u = Math.abs(n.x) > 0.75 ? -Z : X,
        v = top ? -Z : Y;
      if (surface === hearth)
        this.uv.push(shape.attributes.uv.getX(i), shape.attributes.uv.getY(i));
      else if (surface <= firstSign)
        printUV(
          this.uv,
          surface,
          shape.attributes.uv.getX(i),
          shape.attributes.uv.getY(i),
        );
      else this.uv.push(u * scale, v * scale);
      const ao =
        0.74 + 0.25 * T.MathUtils.smoothstep(Y, -0.44, 1.08) + 0.04 * n.y;
      this.colors.push(
        colorChannel(dye.r * ao),
        colorChannel(dye.g * ao),
        colorChannel(dye.b * ao),
      );
    }
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    surface = paint,
    roll = 0,
    pitch = 0,
  ) {
    this.piece(cube, x, y, z, w, h, d, tint, surface, roll, pitch);
  }
  drum(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    tint: number,
    surface = metal,
    pitch = 0,
  ) {
    this.piece(round, x, y, z, w, h, w, tint, surface, 0, pitch);
  }
  oval(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    roll = 0,
  ) {
    this.piece(sphere, x, y, z, w, h, d, tint, paint, roll);
  }
  ring(x: number, y: number, z: number, width: number, color: number) {
    this.piece(pipe, x, y, z, width, width, width, color, paint);
  }
  build() {
    const geo = new T.BufferGeometry();
    geo.setAttribute(
      "position",
      new T.Float32BufferAttribute(this.position, 3),
    );
    geo.setAttribute(
      "normal",
      new T.BufferAttribute(new Int8Array(this.normals), 3, true),
    );
    geo.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute(
      "color",
      new T.BufferAttribute(new Uint16Array(this.colors), 3, true),
    );
    geo.setAttribute(
      "finish",
      new T.BufferAttribute(new Int8Array(this.finishes), 1),
    );
    // No vertices are shared between pieces. Pack the detail tier in the
    // fourth byte so all levels can still use a single indexed draw.
    const room = new Uint8Array(this.finishes.length * 4);
    const x = Math.round(this.width * 16),
      y = Math.round(this.height * 16),
      z = Math.round(this.depth * 16);
    for (let i = 0; i < room.length; i += 4) {
      room[i] = x;
      room[i + 1] = y;
      room[i + 2] = z;
    }
    for (let i = sectionsPerLevel; i < this.parts.length; i++) {
      const tier = Math.floor(i / sectionsPerLevel);
      for (const vertex of this.parts[i]) room[4 * vertex + 3] = tier;
    }
    geo.setAttribute("room", new T.BufferAttribute(room, 4));
    const Element = this.finishes.length < 65535 ? Uint16Array : Uint32Array;
    const sections = this.parts.map((part) => new Element(part));
    const elements = new T.BufferAttribute(
      new Element(sections.reduce((sum, p) => sum + p.length, 0)),
      1,
    );
    geo.setIndex(elements);
    geo.computeBoundingSphere();
    // Distance-only changes are free of GPU uploads. Reorder the index
    // buffer only on crossing a doorway or rotating the cutaway.
    let previous = -1;
    const counts = [0, 0, 0];
    function cut(mask: number, level: number) {
      if (previous !== mask) {
        previous = mask;
        let count = 0;
        for (let i = 0; i < sections.length; i++) {
          if (!(mask & (1 << (i % sectionsPerLevel)))) {
            elements.array.set(sections[i], count);
            count += sections[i].length;
          }
          if ((i + 1) % sectionsPerLevel === 0)
            counts[Math.floor(i / sectionsPerLevel)] = count;
        }
        elements.needsUpdate = true;
      }
      geo.setDrawRange(0, counts[level]);
    }
    cut(0, 0);
    const panes = new T.BufferGeometry();
    panes.setAttribute("position", new T.Float32BufferAttribute(this.panes, 3));
    panes.computeVertexNormals();
    return { geo, cut, panes, bounds: this.bounds };
  }
}
