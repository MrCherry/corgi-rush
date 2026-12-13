import { regions } from "../regions";
import * as THREE from "three";

export const meadowRadius = regions[0].size;
export const TAU = Math.PI * 2;
export const chaletAngles = [0.26, 0.51, 1.42, 2.58, 2.82, 4.11, 4.55, 5.57];
export const tentAngles = [-0.38, 0.83, 1.79, 2.15, 3.27, 3.74, 4.92, 5.23];
const up = new THREE.Vector3(0, 1, 0);
export const point = (angle: number, radius: number, height = 0) =>
  new THREE.Vector3(
    Math.sin(angle) * radius,
    height,
    -Math.cos(angle) * radius,
  );
export function elevation(x: number, z: number) {
  const r = Math.hypot(x, z);
  if (r <= meadowRadius + 8) return 0;
  const hill =
    Math.sin(0.22 * x + 0.13 * z) * 1.1 +
    Math.cos(0.27 * z - 0.12 * x) * 0.45 +
    Math.sin(0.46 * x + 0.39 * z) * 0.26;
  return (
    THREE.MathUtils.smoothstep(r, meadowRadius + 8, meadowRadius + 31) *
    (2.1 + hill) *
    (1 - THREE.MathUtils.smoothstep(r, meadowRadius + 44, meadowRadius + 73))
  );
}

const box = new THREE.BoxGeometry();
const pole = new THREE.CylinderGeometry(0.9, 1, 1, 5, 1, true);
const sphere = new THREE.IcosahedronGeometry(1, 0);

// Combine all small pieces of a prop into a single draw. Local frames let us
// rotate and scale repeated sections (like balconies) as a unit.
export class Batch {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private frame = new THREE.Matrix4();

  at(origin: THREE.Vector3, yaw = 0, scale = 1) {
    this.frame
      .makeRotationY(yaw)
      .scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(origin);
  }

  piece(
    geometry: THREE.BufferGeometry,
    center: THREE.Vector3,
    size: THREE.Vector3,
    hex: THREE.ColorRepresentation,
    rotation = new THREE.Quaternion(),
  ) {
    const start = this.positions.length / 3;
    const transform = new THREE.Matrix4()
      .compose(center, rotation, size)
      .premultiply(this.frame);
    const normal = new THREE.Matrix3().getNormalMatrix(transform);
    const v = new THREE.Vector3();
    const color = new THREE.Color(hex);
    const { position, normal: n } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(transform);
      this.positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      this.normals.push(v.x, v.y, v.z);
      this.colors.push(color.r, color.g, color.b);
    }
    const idx = geometry.index;
    for (let i = 0; i < (idx?.count ?? position.count); i++)
      this.indices.push(start + (idx ? idx.getX(i) : i));
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    hex: number,
    roll = 0,
  ) {
    this.piece(
      box,
      new THREE.Vector3(x, y, z),
      new THREE.Vector3(w, h, d),
      hex,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll),
    );
  }

  ball(center: THREE.Vector3, diameter: number, hex: number) {
    this.piece(
      sphere,
      center,
      new THREE.Vector3().setScalar(diameter * 0.5),
      hex,
    );
  }

  beam(
    a: THREE.Vector3,
    b: THREE.Vector3,
    thickness: number,
    hex: number,
    round = true,
  ) {
    const diff = b.clone().sub(a);
    this.piece(
      round ? pole : box,
      a.clone().lerp(b, 0.5),
      new THREE.Vector3(thickness, diff.length(), thickness),
      hex,
      new THREE.Quaternion().setFromUnitVectors(up, diff.normalize()),
    );
  }

  face(hex: THREE.ColorRepresentation, ...points: THREE.Vector3[]) {
    const start = this.positions.length / 3;
    const color = new THREE.Color(hex);
    const normal = new THREE.Triangle(points[0], points[1], points[2])
      .getNormal(new THREE.Vector3())
      .transformDirection(this.frame);
    for (const p of points) {
      const v = p.clone().applyMatrix4(this.frame);
      this.positions.push(v.x, v.y, v.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colors.push(color.r, color.g, color.b);
    }
    for (let i = 2; i < points.length; i++)
      this.indices.push(start, start + i - 1, start + i);
  }

  // Four corners ordered bottom-left to top-left. A gradient gives the
  // cladding and window reveals a little occlusion under every overhang.
  panel(
    hex: number,
    topShade: number,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
  ) {
    this.face(hex, a, b, c, d);
    for (let i = this.colors.length - 6; i < this.colors.length; i++)
      this.colors[i] *= topShade;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    return g;
  }

  mesh(
    material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  ) {
    return new THREE.Mesh(this.geometry(), material);
  }
}
