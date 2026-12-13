import { Vector3 } from "three";

type Point = { x: number; y: number; z: number };
export type Jaw = [Vector3, Vector3];
export type Contact = Point & { dx: number; dz: number };

// Trace both canines during the downstroke. The 340 ms animation and the
// collision arc share the same normalized pose and 15 cm forward extension.
export function teeth(at: Point, yaw: number, pose: number) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const reach = 1.02 + 0.15 * Math.sin(Math.PI * pose);
  const y = at.y + 0.17 + 0.115 * Math.sin(2 * Math.PI * pose - Math.PI);
  return [-0.126, 0.126].map(
    (x) => new Vector3(at.x + s * reach + c * x, y, at.z + c * reach - s * x),
  ) as Jaw;
}

// Three overlapping spheres follow the pelvis, ribcage and skull. Sweep
// between physics samples so a fast dash cannot skip a glancing contact.
const volumes = [
  [-0.38, 0.035, 0.373],
  [0.15, 0.095, 0.417],
  [0.64, 0.35, 0.343],
];
export function biteContact(
  previous: Jaw,
  now: Jaw,
  target: Point,
  yaw: number,
  angry = false,
): Contact | undefined {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  let closest = Infinity,
    result: Contact | undefined;
  for (const [z, y, r] of volumes) {
    const center = new Vector3(
      target.x + s * z,
      target.y + y,
      target.z + c * z,
    );
    for (let i = 0; i < 2; i++) {
      const delta = now[i].clone().sub(previous[i]);
      const offset = center.clone().sub(previous[i]);
      const t = Math.max(
        0,
        Math.min(1, offset.dot(delta) / Math.max(1e-8, delta.lengthSq())),
      );
      const normal = previous[i].clone().addScaledVector(delta, t).sub(center);
      const gap = normal.length() - r;
      if (gap >= (angry ? 0.286 : 0.147) || gap >= closest) continue;
      normal.normalize();
      const point = center.addScaledVector(normal, r);
      closest = gap;
      result = {
        x: point.x,
        y: point.y,
        z: point.z,
        dx: -normal.x,
        dz: -normal.z,
      };
    }
  }
  return result;
}
