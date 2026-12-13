import type { Wall } from "./shelters";

type Point = { x: number; z: number };
type Place = Point & { y: number };
// Heights and footprints are in the house's frame. For sloped solids the
// upper surface is top + slope * (z - centreZ), with a vertical thickness.
export interface Solid extends Wall {
  kind:
    | "gallery"
    | "stair"
    | "banister"
    | "counter"
    | "lintel"
    | "rail"
    | "roof";
  top: number;
  thickness: number;
  slope: number;
}
export interface Loft {
  height: number;
  solids: Solid[];
  stairs: Solid[];
  landing: number;
  prize: Point;
}
export function floorPlan(
  width: number,
  depth: number,
  door: number,
  roof: number,
  style: number,
  index: number,
): Loft {
  const height = 3.08;
  const solids: Solid[] = [],
    stairs: Solid[] = [];
  function add(
    kind: Solid["kind"],
    x: number,
    z: number,
    w: number,
    d: number,
    top: number,
    thickness: number,
    slope = 0,
  ) {
    const part = { kind, x, z, w, d, top, thickness, slope };
    solids.push(part);
    return part;
  }
  const side = index % 2 ? 1 : -1;
  const end = index % 4 < 2 ? -1 : 1;
  const half = width / 2 - 0.24,
    span = depth / 2 - 0.24;
  const run = span - 2.85,
    lane = half - 1.53;
  const landing = end * (run + 1.4);
  const twin = style === 1;
  // The main hall stays open in both directions. The three plans wrap
  // a gallery around it, connect two flights, or return across the entry.
  add("gallery", 0, landing, 2 * half, 2.9, height, 0.2);
  for (const s of [-1, 1]) {
    add(
      "lintel",
      0,
      s * (depth / 2 - 0.14),
      door,
      0.28,
      roof,
      roof - height + 0.1,
    );
    if (s !== side && !twin) continue;
    const gradient = (end * height) / (2 * run);
    stairs.push(
      add("stair", s * lane, 0, 3.04, run * 2, height / 2, 0.22, gradient),
    );
    add(
      "banister",
      s * (lane - 1.47),
      0,
      0.1,
      run * 2 - 0.12,
      height / 2 + 0.83,
      0.9,
      gradient,
    );
    add(
      "rail",
      s * 2.35,
      end * (run + 0.055),
      1.44,
      0.095,
      height + 0.82,
      0.82,
    );
  }
  if (!twin) {
    const back = style === 2;
    const start = back ? run : span;
    add(
      "gallery",
      -side * lane,
      (end * (run - start)) / 2,
      3.06,
      run + start,
      height,
      0.2,
    );
    add(
      "rail",
      -side * (lane - 1.49),
      0,
      0.095,
      run * 1.35,
      height + 0.82,
      0.82,
    );
    if (back) {
      add("gallery", 0, -landing, half * 2, 2.8, height, 0.2);
      add("rail", 0, -end * (run + 0.07), 5.86, 0.095, height + 0.82, 0.82);
    }
    // A solid island leaves space to hide between it and the shelving.
    add(
      "counter",
      -side * (lane - 0.86),
      0,
      1.14,
      3.36,
      style === 2 ? 1.31 : 1.06,
      style === 2 ? 1.31 : 1.06,
    );
  }
  return {
    height,
    solids,
    stairs,
    landing,
    prize: { x: -side * 1.75, z: landing },
  };
}

export function contains(s: Wall, p: Point, pad = 0) {
  return (
    Math.abs(p.x - s.x) <= s.w / 2 + pad && Math.abs(p.z - s.z) <= s.d / 2 + pad
  );
}

export function surface(s: Solid, z: number) {
  return s.top + s.slope * (z - s.z);
}

// Transform the sight line into the slab's unpitched coordinate system.
// This keeps the space under the upper treads passable and visible.
export function intersects(s: Solid, a: Place, b: Place, pad = 0) {
  let enter = 0,
    leave = 1;
  function clip(u: number, v: number, half: number) {
    const delta = v - u;
    if (Math.abs(delta) < 1e-8) return Math.abs(u) <= half;
    const t0 = (-half - u) / delta,
      t1 = (half - u) / delta;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    return enter <= leave;
  }
  const half = s.thickness / 2;
  return (
    clip(a.x - s.x, b.x - s.x, s.w / 2 + pad) &&
    clip(a.z - s.z, b.z - s.z, s.d / 2 + pad) &&
    clip(a.y - surface(s, a.z) + half, b.y - surface(s, b.z) + half, half)
  );
}
