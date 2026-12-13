import type { Shelter } from "../shelters";
import {
  type Structure,
  glass,
  light,
  metal,
  paint,
  plank,
  brick,
  sheet,
  plaster,
} from "./structure";

const oak = 0x4c3021,
  cream = 0xffe6bf,
  iron = 0x30373f,
  patina = 0x548576;
const sides = [-1, 1];

// A glazed monitor on the rear slope gives the smithy a long industrial
// roofline. Kilns stand off to one side with different coping heights.
export function workshopRoof(
  b: Structure,
  h: Shelter,
  height: (z: number) => number,
  index: number,
) {
  const half = h.depth / 2,
    width = h.width * 0.542;
  const x = h.width * (index % 2 ? 0.147 : -0.147);
  const z = -half * 0.407;
  const top = Math.max(height(z - 0.837), height(z + 0.837)) + 1.062;
  b.face(x, z, 0);
  b.silhouette = true;
  b.box(0, top - 0.842, 0, width, 1.688, 1.646, 0x26373e, glass);
  for (const s of sides) {
    b.box(
      0,
      top + 0.139,
      s * 0.482,
      width + 0.392,
      0.12,
      1.125,
      0x7d969c,
      sheet,
      0,
      s * 0.341,
    );
    b.box(0, top - 0.045, s * 0.915, width + 0.402, 0.119, 0.188, iron, metal);
    b.box(
      (s * width) / 2,
      top - 0.715,
      0,
      0.125,
      1.443,
      1.731,
      0xb7b9b8,
      sheet,
    );
    b.silhouette = false;
    for (let i = 0; i < 8; i++) {
      const gap = width / 8;
      b.box(
        (i - 3.5) * gap,
        top - 0.62,
        s * 0.83,
        gap - 0.082,
        0.501,
        0.037,
        0xb9874a,
        light,
      );
      b.box((i - 3) * gap, top - 0.521, s * 0.846, 0.068, 1.064, 0.086, iron);
    }
    b.silhouette = true;
  }
  b.face(-Math.sign(x) * (h.width * 0.5 - 1.228), 0, 0);
  for (const s of sides) {
    const zz = -half * 0.505 + s * 0.78;
    const floor = height(zz);
    const chimney = top + 1.164 + s * 0.488;
    b.box(0, floor + 0.042, zz, 1.077, 0.762, 1.102, 0xf2bc9c, brick);
    b.drum(
      0,
      (floor + chimney) * 0.5,
      zz,
      0.796,
      chimney - floor,
      0xb17655,
      brick,
    );
    b.drum(0, chimney - 0.16, zz, 0.954, 0.204, 0xe7d5b5, plaster);
    b.drum(0, chimney + 0.021, zz, 0.858, 0.129, iron, metal);
    b.silhouette = false;
    for (const level of [0.51, 0.83])
      b.drum(0, chimney - level, zz, 0.832, 0.107, cream, paint);
    b.silhouette = true;
  }
  b.silhouette = false;
}

export function hayDoors(b: Structure, bottom: number, width: number) {
  const red = 0x9a4332;
  b.silhouette = true;
  const w = Math.min(2.932, width * 0.856);
  b.box(0, bottom + 0.709, 0.235, w, 1.428, 0.142, red, plank);
  b.box(0, bottom, 0.344, w + 0.234, 0.136, 0.348, oak);
  b.box(0, bottom + 1.395, 0.33, w + 0.148, 0.091, 0.122, cream);
  b.box(0, bottom + 0.68, 0.328, 0.098, 1.437, 0.126, cream);
  for (const side of sides) {
    b.box(side * w * 0.5, bottom + 0.692, 0.341, 0.104, 1.474, 0.131, cream);
    for (const d of sides)
      b.box(
        side * w * 0.25,
        bottom + 0.692,
        0.337,
        Math.hypot(w / 2, 1.286),
        0.084,
        0.061,
        cream,
        paint,
        d * Math.atan2(1.286, w / 2),
      );
  }
  b.box(0, bottom + 1.907, 0.768, 0.154, 0.179, 1.535, oak);
  b.silhouette = false;
  b.drum(0, bottom + 1.732, 1.338, 0.347, 0.133, iron, metal, Math.PI / 2);
  b.drum(0, bottom + 1.732, 1.424, 0.193, 0.044, 0xb88d54, metal, Math.PI / 2);
  b.drum(0.118, bottom + 1.385, 1.346, 0.031, 0.734, 0xe5bd82, paint);
  b.ring(0.107, bottom + 0.956, 1.35, 0.205, iron);
}

export function vane(b: Structure, x: number, y: number, accent: number) {
  b.face(x, 0, 0);
  b.silhouette = true;
  b.drum(0, y + 0.714, 0, 0.055, 1.506, iron, metal);
  b.oval(0, y + 0.253, 0, 0.257, 0.259, 0.257, 0xc3894b);
  b.box(0, y + 1.13, 0, 1.483, 0.064, 0.072, iron);
  for (const s of sides) {
    b.box(
      -0.541,
      y + 1.13 + s * 0.093,
      0,
      0.304,
      0.158,
      0.052,
      accent,
      paint,
      -s * 0.28,
    );
    b.box(
      0.611,
      y + 1.13 + s * 0.066,
      0,
      0.324,
      0.069,
      0.068,
      iron,
      paint,
      -s * 0.443,
    );
  }
  b.silhouette = false;
}

export function hallSpire(b: Structure, y: number, tall: boolean) {
  // Green copper roof with kicked eaves, a louvred lantern and gold finial.
  b.silhouette = true;
  b.cone(0, y + 0.57, 0, 4.341, 1.152, patina);
  b.drum(0, y + 1.039, 0, 1.298, 0.691, 0x262b29);
  b.drum(0, y + 0.811, 0, 1.488, 0.113, patina);
  b.drum(0, y + 1.342, 0, 1.579, 0.094, patina);
  b.silhouette = false;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    b.box(
      0.638 * Math.sin(a),
      y + 1.084,
      0.638 * Math.cos(a),
      0.117,
      0.717,
      0.109,
      cream,
    );
  }
  b.silhouette = true;
  const rise = tall ? 2.54 : 1.482;
  b.cone(0, y + 1.367 + rise * 0.5, 0, 1.927, rise, patina);
  b.drum(0, y + 1.411 + rise, 0, 0.073, 0.802, 0xd29942);
  b.oval(0, y + 1.417 + rise, 0, 0.279, 0.303, 0.282, 0xffcb71);
  b.silhouette = false;
}
