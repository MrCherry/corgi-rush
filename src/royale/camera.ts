import R from "@dimforge/rapier3d-compat";
import { MathUtils, Quaternion, Vector3 } from "three";
import { houseLocal, insideShelter, shelters, type Shelter } from "./shelters";

const identity = { x: 0, y: 0, z: 0, w: 1 };
const lens = new R.Ball(0.215);
const slim = new R.Ball(0.1);
const skin = 0.047;

interface Detail {
  center: Vector3;
  half: Vector3;
  inv: Quaternion;
  reach: number;
}

// The render mesh contains overhanging beams, dormers and counters which are
// deliberately absent from the runner's collision hull. Keep a compact copy
// of their oriented boxes, independent of the current render LOD and cutaway.
export class CameraBounds {
  private parts: Detail[] = [];
  private start = new Vector3();
  private ray = new Vector3();
  private p = new Vector3();
  private v = new Vector3();

  add(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotation: Quaternion,
  ) {
    const half = new Vector3(w / 2, h / 2, d / 2);
    this.parts.push({
      center: new Vector3(x, y, z),
      half,
      inv: rotation.clone().invert(),
      reach: half.length() + 0.4,
    });
  }

  limit(house: Shelter, origin: Vector3, dir: Vector3, cap: number) {
    const start = houseLocal(house, origin);
    this.start.set(start.x, origin.y - house.y, start.z);
    const { cos: c, sin: s } = house;
    this.ray.set(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c);
    const { p, v } = this;
    for (const { center, half, inv, reach } of this.parts) {
      p.subVectors(this.start, center);
      const depth = -p.dot(this.ray);
      if (
        depth < -reach ||
        depth > cap + reach ||
        p.lengthSq() > depth * depth + reach * reach
      )
        continue;
      p.applyQuaternion(inv);
      v.copy(this.ray).applyQuaternion(inv);
      let near = -Infinity,
        far = cap;
      for (const axis of axes) {
        const d = v[axis],
          a = p[axis],
          extent = half[axis] + 0.18;
        if (Math.abs(d) < 1e-7) {
          if (Math.abs(a) > extent) {
            far = -Infinity;
            break;
          }
          continue;
        }
        const t = -a / d,
          span = extent / Math.abs(d);
        near = Math.max(near, t - span);
        far = Math.min(far, t + span);
        if (near > far) break;
      }
      // A prop may overlap a playable area. Never trap the view inside a prop
      // when the camera is already leaving its padded box.
      if (near >= 0 && near <= far) cap = near;
    }
    return cap;
  }
}
const axes = ["x", "y", "z"] as const;

export function interiorWeight(region: number, pos: Vector3) {
  for (const h of shelters(region)) {
    if (!insideShelter(h, pos, 2.1)) continue;
    const local = houseLocal(h, pos);
    const width = h.width / 2 - Math.abs(local.x);
    const depth = h.depth / 2 - Math.abs(local.z);
    if (width >= 0 && depth >= 0) return 1;
    // Begin to pull in on the approach to a doorway, not along a blank wall.
    const door = h.width / 2 - h.walls[1].w;
    if (Math.abs(local.x) < door + 0.17 && pos.y < h.y + 2.8)
      return MathUtils.smoothstep(depth, -2.1, 0);
  }
  return 0;
}

// A swept ball protects the whole near plane, including oblique corners.
// Cast from the current dog on *every* frame, before damping the extension.
// Smoothing the constrained position itself would interpolate through walls.
export class FollowCamera {
  private body = new Vector3();
  private dir = new Vector3();
  private length = Infinity;

  reset() {
    this.length = Infinity;
  }

  private clearance(
    world: R.World,
    region: number,
    bounds: CameraBounds[],
    start: Vector3,
    desired: number,
  ) {
    const d = this.dir;
    const cast = (shape: R.Ball) =>
      world.castShape(
        start,
        identity,
        d,
        shape,
        0,
        desired,
        true,
        R.QueryFilterFlags.ONLY_FIXED,
      );
    let hit = cast(lens);
    // A rolled chest can come closer to a sloping floor than the lens radius.
    if (hit && hit.time_of_impact < 0.001) hit = cast(slim);
    let cap = hit?.time_of_impact ?? desired;
    const houses = shelters(region);
    for (let i = 0; i < bounds.length; i++) {
      const h = houses[i],
        reach = h.reach + cap + 4;
      if (
        Math.abs(start.x - h.x) > reach ||
        Math.abs(start.z - h.z) > reach ||
        start.y > h.y + h.height + cap + 12
      )
        continue;
      cap = bounds[i].limit(h, start, d, cap);
    }
    return cap < desired ? Math.max(0, cap - skin) : desired;
  }

  resolve(
    world: R.World,
    region: number,
    bounds: CameraBounds[],
    pos: Vector3,
    aim: Vector3,
    eye: Vector3,
    dt: number,
  ) {
    // Limit both the shoulder offset and the main boom. Under a stair or
    // during a sprint the lagging target itself could otherwise be through a wall.
    this.body.copy(pos);
    this.body.y += 0.065;
    const arm = this.dir.subVectors(eye, aim).length();
    if (arm < 1e-6) return;
    eye.copy(this.dir).divideScalar(arm);
    const offset = this.dir.subVectors(aim, this.body).length();
    if (offset > 1e-5) {
      this.dir.divideScalar(offset);
      const free = this.clearance(world, region, bounds, this.body, offset);
      aim.copy(this.body).addScaledVector(this.dir, free);
    }
    this.dir.copy(eye);
    const safe = this.clearance(world, region, bounds, aim, arm);
    this.length =
      safe < this.length ? safe : MathUtils.damp(this.length, safe, 7.8, dt);
    eye.copy(aim).addScaledVector(this.dir, this.length);
    // Preserve the viewing direction even at zero reach.
    if (this.length < 0.05) aim.addScaledVector(this.dir, -0.1);
  }
}
