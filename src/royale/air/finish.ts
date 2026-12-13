import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type Point = [number, number, number];
export type Finish = [number, number, number];
export const paint: Finish = [0.36, 0.24, 0];
export const glass: Finish = [0.13, 0.43, 0.09];
export const alloy: Finish = [0.32, 0.71, 0];
export const black: Finish = [0.73, 0.09, 0];
export const lamp: Finish = [0.27, 0.1, 3.8];
export const sail: Finish = [0.71, 0.03, 0.24];
export const strap: Finish = [0.9, 0.04, 0.055];
export const { PI, cos, sin, abs } = Math;
export const tau = PI * 2;

export function coating() {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  m.onBeforeCompile = (shader) => {
    const vars = "varying vec3 vFinish, vHull;\n";
    shader.vertexShader =
      "attribute vec3 finish;\n" +
      vars +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      vFinish=finish;
      vHull=position;`,
      );
    shader.fragmentShader =
      vars +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
    #include <color_fragment>
    // Tiny differences in the clear coat and a coarser nylon weave.
    vec3 grain = fract(floor(vHull*248.)*.1031);
    grain+=dot(grain,grain.yzx+33.33);
    float fleck=fract((grain.x+grain.y)*grain.z)-.5;
    float cloth=smoothstep(.57,.71,vFinish.x);
    fleck*=1.-smoothstep(.002,.016,length(fwidth(vHull)));
    diffuseColor.rgb*=1.+fleck*(.04+cloth*.13);
    `,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "float metalnessFactor=vFinish.y;",
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor=clamp(vFinish.x+.073*fleck,.08,.99);",
        )
        .replace(
          "#include <emissivemap_fragment>",
          "totalEmissiveRadiance+=diffuseColor.rgb*vFinish.z;",
        );
  };
  return m;
}

// Preserve separate tangent directions at folds and panel breaks while
// sharing the paint, metal, glass and fabric shader in a single draw.
export class Batch {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private surface: number[] = [];
  private indices: number[] = [];
  public get count() {
    return this.p.length / 3;
  }
  add(
    g: T.BufferGeometry,
    color: number,
    f: Finish = paint,
    dye?: (x: number, y: number, z: number) => number,
  ) {
    const base = this.count,
      p = g.getAttribute("position"),
      n = g.getAttribute("normal");
    const tint = new T.Color(color);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      this.p.push(x, y, z);
      this.n.push(n.getX(i), n.getY(i), n.getZ(i));
      const d = dye ? dye(x, y, z) : 1;
      this.c.push(d * tint.r, d * tint.g, d * tint.b);
      this.surface.push(...f);
    }
    const idx = g.index;
    for (let i = 0; i < (idx?.count ?? p.count); i++)
      this.indices.push(base + (idx ? idx.getX(i) : i));
  }
  grid(
    col: number,
    f: Finish,
    w: number,
    h: number,
    fn: (u: number, v: number) => Point,
    dye?: (x: number, y: number, z: number) => number,
  ) {
    const g = new T.BufferGeometry(),
      p: number[] = [],
      indices: number[] = [];
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        p.push(...fn(i / w, j / h));
        if (i && j) {
          const a = j * (w + 1) + i - w - 2,
            b = a + w + 1;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.add(g, col, f, dye);
  }
  panel(col: number, f: Finish, a: Point, b: Point, c: Point, d: Point) {
    this.grid(col, f, 1, 1, (u, v) => (u ? (v ? c : b) : v ? d : a));
  }
  box(
    col: number,
    at: Point,
    size: Point,
    f: Finish = paint,
    round = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const g = round
      ? new RoundedBoxGeometry(...size, 1, round)
      : new T.BoxGeometry(...size);
    this.add(
      g
        .rotateX(rx)
        .rotateZ(rz)
        .rotateY(ry)
        .translate(...at),
      col,
      f,
    );
  }
  oval(col: number, at: Point, size: Point, f: Finish = paint, n = 16) {
    this.add(
      new T.SphereGeometry(1, n, Math.ceil(n * 0.625))
        .scale(...size)
        .translate(...at),
      col,
      f,
    );
  }
  tube(
    col: number,
    a: Point,
    b: Point,
    r: number,
    f: Finish = alloy,
    r2 = r,
    n = 8,
  ) {
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const q = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    this.add(
      new T.CylinderGeometry(r2, r, dir.length(), n, 1, true)
        .applyQuaternion(q)
        .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
      col,
      f,
    );
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [name, arr] of Object.entries({
      position: this.p,
      normal: this.n,
      color: this.c,
      finish: this.surface,
    }))
      g.setAttribute(name, new T.Float32BufferAttribute(arr, 3));
    g.setIndex(this.indices);
    return g;
  }
}
