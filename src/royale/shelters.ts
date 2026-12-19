import { layOutHomes } from "./districts";
import {
  contains,
  floorPlan,
  intersects,
  type Loft,
  type Solid,
} from "./lofts";
import { ceiling, roofFinish, roofObstacles } from "./roof";
export { ceiling, roofFinish } from "./roof";
import { regions } from "./regions";
import { elevationAt } from "./terrain";

type Point = { x: number; z: number };
type Place = Point & { y: number };
export interface Wall extends Point {
  w: number;
  d: number;
}
export interface Shelter extends Place {
  width: number;
  depth: number;
  height: number;
  style: number;
  yaw: number;
  walls: Wall[];
  rooftop: Solid[];
  reach: number;
  loft?: Loft;
  cos: number;
  sin: number;
}

const cache: Shelter[][] = [];
export function houseWorld(h: Shelter, x: number, z: number) {
  return { x: h.x + h.cos * x + h.sin * z, z: h.z - h.sin * x + h.cos * z };
}
export function houseLocal(h: Shelter, p: Point) {
  const x = p.x - h.x,
    z = p.z - h.z;
  return { x: x * h.cos - z * h.sin, z: x * h.sin + z * h.cos };
}
function fitHome(h: Shelter, region: number, i: number, door: number) {
  const { width, depth } = h;

  for (const sign of [-1, 1]) {
    h.walls.push({
      x: (sign * (width - 0.28)) / 2,
      z: 0,
      w: 0.28,
      d: depth - 0.56,
    });
    for (const s of [-1, 1])
      h.walls.push({
        x: (s * (width + door)) / 4,
        z: (sign * (depth - 0.28)) / 2,
        w: (width - door) / 2,
        d: 0.28,
      });
  }

  let low = Infinity,
    high = -Infinity;
  for (const u of [-0.5, 0, 0.5])
    for (const v of [-0.5, 0, 0.5]) {
      const p = houseWorld(h, width * u, depth * v);
      const height = elevationAt(region, p.x, p.z);
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
  h.y = Math.max(region === 4 ? 0.24 : 0, (high + low) * 0.5);
  h.rooftop = roofObstacles(region, h, i).map((part) => ({
    ...part,
    kind: "roof",
    thickness: part.top - h.height - ceiling,
    slope: 0,
  }));
}
function gradeStreets(homes: Shelter[], size: number) {
  // Leave enough land between the outer foundations and the shoreline
  // for a gentle descent. Then share the cut and fill across short streets.
  // Revisit pairs since levelling one street also moves its neighbours.
  for (let pass = 0; pass < 4; pass++) {
    for (const [i, a] of homes.entries()) {
      const shore = size - Math.hypot(a.x, a.z) - a.reach;
      a.y = Math.min(a.y, (shore - 0.5) * 0.16);
      for (let j = 0; j < i; j++) {
        const b = homes[j];
        const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.reach - b.reach;
        // Two flat 1.5 m aprons, then a 6% street grade. Beyond the
        // village keep the original hills between distant buildings.
        const limit =
          Math.max(0, gap - 3) * 0.06 + Math.max(0, gap - 15) * 0.27;
        const delta = a.y - b.y;
        if (Math.abs(delta) <= limit) continue;
        const shift = (delta - Math.sign(delta) * limit) / 2;
        a.y -= shift;
        b.y += shift;
      }
    }
  }
}
function build(region: number) {
  const size = regions[region].size;
  const homes: Shelter[] = [];
  for (const [i, site] of layOutHomes(region).entries()) {
    const style = (region + i) % 3;
    const large = [0, 1, 3].includes(i % 5);
    const width = large
        ? [13, 14.4, 12.8][style]
        : [8.5, 10.2, 8][style] + (region ? 0 : 1.62 * Math.sin(i * 2.51)),
      depth = large
        ? [12.4, 13.4, 12.9][style]
        : [7.2, 7.8, 8.5][style] + (region ? 0 : 0.97 * Math.cos(i * 1.52));
    const door = [2.92, 3.54, 2.7][style];
    const h: Shelter = {
      ...site,
      y: 0,
      cos: Math.cos(site.yaw),
      sin: Math.sin(site.yaw),
      style,
      width,
      depth,
      reach: Math.hypot(width, depth) * 0.5,
      height: large
        ? [6.26, 6.65, 6.4][style]
        : [3.92, 4.29, 3.83][style] +
          (region ? 0 : 0.31 + 0.59 * Math.sin(i * 1.41)),
      walls: [],
      rooftop: [],
    };

    if (large) h.loft = floorPlan(width, depth, door, h.height, style, i);
    fitHome(h, region, i, door);
    homes.push(h);
  }
  gradeStreets(homes, size);
  return homes;
}
export function shelters(region: number): Shelter[] {
  return (cache[region] ??= build(region));
}
export function covers(h: Shelter, p: Point, margin = 0) {
  if (
    Math.abs(h.x - p.x) > h.reach + Math.max(0, margin) * 1.42 ||
    Math.abs(h.z - p.z) > h.reach + Math.max(0, margin) * 1.42
  )
    return false;
  const v = houseLocal(h, p);
  return (
    Math.abs(v.x) <= h.width / 2 + margin &&
    Math.abs(v.z) <= h.depth / 2 + margin
  );
}
export function insideShelter(h: Shelter, p: Place, margin = 0) {
  return p.y < h.y + h.height && covers(h, p, margin);
}
export function roofAt(region: number, x: number, z: number, y: number) {
  if (y < 3.6) return 0;
  for (const h of shelters(region)) {
    const top = h.y + h.height + ceiling;
    if (y < top - 0.09 || !covers(h, { x, z }, 1)) continue;
    const local = houseLocal(h, { x, z });
    let height =
      Math.abs(local.x) <= h.width / 2 && Math.abs(local.z) <= h.depth / 2
        ? top + roofFinish(region, h, local.z)
        : 0;
    for (const part of h.rooftop)
      if (y >= h.y + part.top - 0.09 && contains(part, local))
        height = Math.max(height, h.y + part.top);
    if (height) return height;
  }
  return 0;
}

// Slab clipping in building coordinates. A ray through both open doorways
// stays clear. The same test with clearance is used by route planning.
export function crossesWall(h: Shelter, a: Point, b: Point, pad = 0) {
  const r = h.reach + pad * 1.42;
  if (
    h.x < Math.min(a.x, b.x) - r ||
    h.x > Math.max(a.x, b.x) + r ||
    h.z < Math.min(a.z, b.z) - r ||
    h.z > Math.max(a.z, b.z) + r
  )
    return false;
  const start = houseLocal(h, a),
    end = houseLocal(h, b);
  const dx = end.x - start.x,
    dz = end.z - start.z;
  for (const w of h.walls) {
    const x = start.x - w.x,
      z = start.z - w.z;
    const hw = w.w * 0.5 + pad,
      hd = w.d * 0.5 + pad;
    if (Math.abs(dx) < 1e-8 && Math.abs(x) > hw) continue;
    if (Math.abs(dz) < 1e-8 && Math.abs(z) > hd) continue;
    const xa = (-hw - x) / (dx || 1e-12),
      xb = (hw - x) / (dx || 1e-12);
    const za = (-hd - z) / (dz || 1e-12),
      zb = (hd - z) / (dz || 1e-12);
    if (
      Math.max(0, Math.min(xa, xb), Math.min(za, zb)) <=
      Math.min(1, Math.max(xa, xb), Math.max(za, zb))
    )
      return true;
  }
  return false;
}
export function obstructed(region: number, a: Place, b: Place) {
  for (const h of shelters(region)) {
    const roof = h.y + h.height;
    const above = a.y >= roof && b.y >= roof;
    if (!above && crossesWall(h, a, b)) return true;
    const solids = above ? h.rooftop : h.loft?.solids;
    if (
      solids?.length &&
      h.x >= Math.min(a.x, b.x) - h.reach &&
      h.x <= Math.max(a.x, b.x) + h.reach &&
      h.z >= Math.min(a.z, b.z) - h.reach &&
      h.z <= Math.max(a.z, b.z) + h.reach
    ) {
      const start = { ...houseLocal(h, a), y: a.y - h.y },
        end = { ...houseLocal(h, b), y: b.y - h.y };
      if (solids.some((s) => intersects(s, start, end))) return true;
    }
    if (
      (a.y >= roof || b.y >= roof) &&
      (insideShelter(h, a) || insideShelter(h, b))
    )
      return true;
  }
  return false;
}
