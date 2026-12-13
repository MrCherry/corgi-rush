import { contains, intersects, surface, type Loft, type Solid } from "../lofts";
import {
  type Structure,
  base,
  cedar,
  metal,
  plank,
  plaster,
  light,
  glass,
} from "./structure";

const oak = 0x613a24,
  honey = 0xc28b52,
  brass = 0xc58942,
  ink = 0x362b24,
  linen = 0xffe6b9;

// A cut through a gallery removes its trim, handrail and floor together.
// Keep the opposite flight in view when the player ducks under a stair.
export const landingSection = 6;
function section(s: Solid, loft: Loft) {
  switch (s.kind) {
    case "lintel":
      return s.z > 0 ? 3 : 4;
    case "counter":
      return base;
    case "stair":
    case "banister":
      return s.x > 0 ? 7 : 8;
    default:
      if (Math.abs(s.z) < Math.abs(loft.landing) * 0.5) return 9;
      return s.z * loft.landing > 0 ? landingSection : 10;
  }
}
type Point = { x: number; y: number; z: number };
export function cutLoft(loft: Loft, p: Point, eye: Point) {
  let mask = 0;
  for (const s of loft.solids) {
    if (s.kind !== "gallery" && s.kind !== "stair") continue;
    if (p.y + 0.35 >= surface(s, p.z)) continue;
    if (
      (eye.y > surface(s, eye.z) && contains(s, p, 0.45)) ||
      intersects(s, { ...p, y: p.y + 0.5 }, eye, 0.08)
    )
      mask |= 1 << section(s, loft);
  }
  return mask;
}

function rail(b: Structure, s: Solid) {
  const pitch = -Math.atan(s.slope),
    length = s.d * Math.hypot(1, s.slope);
  const along = s.d > s.w,
    count = Math.ceil(Math.max(s.d, s.w) / 0.39);
  for (const [dy, thick, tint] of [
    [-0.055, 0.11, oak],
    [-0.64, 0.075, honey],
  ]) {
    b.box(
      s.x,
      s.top + dy,
      s.z,
      s.w + 0.035,
      thick,
      length + 0.035,
      tint,
      cedar,
      0,
      pitch,
    );
  }
  for (let i = 0; i <= count; i++) {
    const t = i / count - 0.5,
      x = s.x + (along ? 0 : s.w * t),
      z = s.z + (along ? s.d * t : 0);
    const y = surface(s, z);
    const end = i === 0 || i === count;
    const r = end ? 0.135 : 0.052;
    b.box(x, y - 0.425, z, r, 0.87, r, end ? oak : ink, end ? cedar : metal);
    if (end) {
      b.box(x, y + 0.012, z, 0.16, 0.077, 0.16, honey, cedar);
      b.box(x, y - 0.176, z, 0.146, 0.039, 0.146, brass, metal);
    }
  }
}

function stairs(b: Structure, s: Solid, accent: number) {
  const count = 18,
    tread = s.d / count,
    rise = Math.abs(s.slope) * tread;
  const dir = Math.sign(s.slope);
  for (let i = 0; i < count; i++) {
    const t = i + 0.5,
      z = dir * (t * tread - s.d / 2),
      y = t * rise;
    // Keep the solid steps visible through doorways even at a distance.
    b.detail = false;
    b.silhouette = true;
    b.box(s.x, y - rise * 0.5, z, s.w, rise + 0.016, tread, oak, cedar);
    b.silhouette = false;
    b.detail = true;
    b.box(
      s.x,
      y - 0.001,
      z,
      s.w + 0.015,
      0.053,
      tread + 0.039,
      i % 2 ? honey : 0xcc995e,
      plank,
    );
    // Flat woven runner leaves the solid oak margins exposed.
    b.box(s.x, y + 0.032, z, s.w * 0.61, 0.018, tread + 0.015, accent, plaster);
    for (const side of [-1, 1])
      b.box(
        s.x + side * s.w * 0.274,
        y + 0.043,
        z,
        0.041,
        0.009,
        tread + 0.012,
        linen,
      );
  }
  for (const dir of [-1, 1])
    b.box(
      s.x + dir * (s.w / 2 - 0.068),
      s.top - 0.125,
      0,
      0.148,
      0.22,
      s.d * Math.hypot(1, s.slope),
      oak,
      plank,
      0,
      -Math.atan(s.slope),
    );
}

function cupboard(b: Structure, s: Solid, accent: number) {
  const { x, z, top, w, d } = s;
  b.detail = false;
  b.silhouette = true;
  b.box(x, top / 2, z, w - 0.13, top - 0.12, d - 0.11, oak, cedar);
  b.box(x, top - 0.063, z, w, 0.126, d, honey, plank);
  b.silhouette = false;
  b.detail = true;
  b.box(x, 0.081, z, w, 0.16, d, ink, cedar);
  for (let i = -1; i <= 1; i++)
    for (const side of [-1, 1]) {
      const face = x + side * (w * 0.5 - 0.06);
      b.box(face, top * 0.49, z + i, 0.062, top - 0.39, 0.91, accent, plank);
      b.box(
        face + side * 0.032,
        top * 0.49,
        z + i,
        0.024,
        top - 0.56,
        0.74,
        oak,
        cedar,
      );
      b.box(
        face + side * 0.064,
        top - 0.36,
        z + i,
        0.053,
        0.045,
        0.23,
        brass,
        metal,
      );
    }
  // Folded linens, serving board, dark bottles and a small lit lamp.
  for (let i = 0; i < 3; i++) {
    b.box(
      x,
      top + 0.033 + i * 0.069,
      z - 1.08,
      0.57,
      0.066,
      0.74,
      i === 1 ? accent : linen,
      plaster,
    );
    const j = x + (i - 1) * 0.19;
    b.drum(
      j,
      top + 0.127,
      z + 0.92 + 0.12 * Math.sin(i * 3),
      0.14,
      0.25,
      0x32503c,
      glass,
    );
    b.drum(
      j,
      top + 0.28,
      z + 0.92 + 0.12 * Math.sin(i * 3),
      0.067,
      0.095,
      0x32503c,
      glass,
    );
  }
  b.box(x, top + 0.025, z, 0.79, 0.05, 0.52, honey, cedar);
  b.drum(x, top + 0.1, z, 0.23, 0.092, brass);
  b.drum(x, top + 0.235, z, 0.13, 0.18, 0xffbb4e, light);
  b.drum(x, top + 0.338, z, 0.2, 0.04, ink);
}

export function gallery(
  b: Structure,
  loft: Loft,
  accent: number,
  wallTint: number,
  wall: number,
) {
  b.face(0, 0, 0);
  b.detail = true;
  for (const s of loft.solids) {
    b.section = section(s, loft);
    const { x, z, w, d, top, thickness } = s;
    if (s.kind === "lintel") {
      b.detail = false;
      b.silhouette = true;
      // The windowed upper wall spans the doorway from gallery height.
      const rise = loft.height - (top - thickness);
      b.box(x, loft.height - rise * 0.5, z, w, rise, d, wallTint, wall);
      b.box(x, top - thickness, z, w + 0.19, 0.18, d + 0.18, oak, plank);
      b.silhouette = false;
      b.detail = true;
    } else if (s.kind === "stair") stairs(b, s, accent);
    else if (s.kind === "rail" || s.kind === "banister") rail(b, s);
    else if (s.kind === "counter") cupboard(b, s, accent);
    else {
      b.detail = false;
      b.silhouette = true;
      b.box(x, top - thickness / 2, z, w, thickness, d, 0xf6c999, plank);
      b.silhouette = false;
      b.detail = true;
      const side = d > w;
      for (const sign of [-1, 1]) {
        const edgeX = x + (side ? sign * (w / 2 - 0.06) : 0),
          edgeZ = z + (side ? 0 : sign * (d / 2 - 0.06));
        b.box(
          edgeX,
          top - 0.131,
          edgeZ,
          side ? 0.123 : w,
          0.26,
          side ? d : 0.123,
          oak,
          cedar,
        );
        b.box(
          edgeX,
          top + 0.006,
          edgeZ,
          side ? 0.06 : w,
          0.013,
          side ? d : 0.06,
          honey,
          cedar,
        );
      }
      if (b.section === landingSection) {
        b.box(x, top + 0.014, z, w * 0.55, 0.025, 1.66, accent, plaster);
        for (const sign of [-1, 1]) {
          b.box(x, top + 0.028, z + sign * 0.71, w * 0.53, 0.01, 0.042, linen);
          b.box(
            x + sign * (w * 0.265 - 0.02),
            top + 0.028,
            z,
            0.04,
            0.01,
            1.42,
            linen,
          );
        }
      }
    }
  }
  b.detail = false;
  b.section = base;
}
