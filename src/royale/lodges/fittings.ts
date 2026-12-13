import type { Shelter } from "../shelters";
import {
  type Structure,
  base,
  roof,
  plaster,
  cedar,
  plank,
  sheet,
  metal,
  light,
  paint,
} from "./structure";
import { firstRug, firstSign } from "./prints";

const brass = 0xcb9652,
  oak = 0x673c25,
  iron = 0x282728,
  cream = 0xffddb5;

// Everything here is overhead or within the existing wall margin. Leave
// both entryways and the wide central route usable for a full-speed chase.
export function fittings(
  b: Structure,
  h: Shelter,
  region: number,
  index: number,
  accent: number,
  lampY: number,
) {
  const { width: w, depth: d, height: y, style } = h;
  const orbital = region === 5,
    japan = region === 4,
    publicHall = style === 1;
  const beam = orbital ? 0x728294 : publicHall ? iron : oak;
  const surface = orbital ? sheet : publicHall ? metal : cedar;
  b.face(0, 0, 0);
  b.section = base;
  b.detail = true;
  const rugD = Math.min(d - 3.31, h.loft ? 6.75 : 4.42);
  const rugW = Math.min(w - 1.95, h.loft ? 4.47 : 4.29);
  if (!orbital) {
    // Woven runner between the staircases. A fringe appears only from up close.
    b.box(
      0,
      0.026,
      0,
      rugW,
      0.014,
      rugD,
      0xffffff,
      firstRug - ((index + region) % 4),
    );
    for (const s of [-1, 1]) {
      b.box(
        0,
        0.023,
        s * (rugD * 0.5 + 0.039),
        rugW - 0.06,
        0.008,
        0.087,
        cream,
        plaster,
      );
      b.box(
        0,
        0.028,
        s * (rugD * 0.5 + 0.018),
        rugW - 0.03,
        0.007,
        0.022,
        accent,
      );
    }
  }
  b.section = roof;
  b.box(
    0,
    y - 0.025,
    0,
    w - 0.53,
    0.051,
    d - 0.53,
    orbital ? 0x95b1bd : style === 0 ? 0xffd599 : 0xfff0cf,
    orbital ? sheet : style === 0 ? plank : plaster,
  );
  const count = h.loft ? 3 : 2;
  for (let i = -count; i <= count; i++) {
    const z = (i * (d - 0.91)) / (count * 2);
    b.box(0, y - 0.127, z, w - 0.46, 0.18, 0.164, beam, surface);
    if (i === 0 || Math.abs(i) === count) {
      for (const s of [-1, 1]) {
        b.box(
          s * (w / 2 - 0.667),
          y - 0.485,
          z,
          0.122,
          1.135,
          0.121,
          beam,
          surface,
          -s * 0.85,
        );
        b.box(
          s * (w / 2 - 1.155),
          y - 0.138,
          z,
          0.082,
          0.186,
          0.181,
          brass,
          metal,
        );
      }
    }
  }
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.366);
    b.box(x, y - 0.154, 0, 0.172, 0.229, d - 0.43, beam, surface);
  }
  // Old brass chandelier in the inns, milk-glass pendants in public buildings.
  const shade = orbital ? 0xb7e6ff : japan ? 0xffc692 : 0xffcf81;
  const span = h.loft ? 0.704 : 0.42;
  b.drum(0, (y + lampY) / 2, 0, 0.042, y - lampY, beam);
  b.drum(0, y - 0.192, 0, 0.279, 0.099, beam);
  b.drum(0, lampY, 0, 0.15, 0.227, brass);
  const arms = orbital ? 0 : h.loft ? 6 : 3;
  for (let i = 0; i < arms; i++) {
    b.face(0, 0, (i * 2 * Math.PI) / arms);
    b.box(span * 0.5, lampY - 0.043, 0, span, 0.058, 0.06, beam, metal);
    b.drum(span, lampY - 0.029, 0, 0.183, 0.095, brass);
    if (japan) b.box(span, lampY + 0.12, 0, 0.214, 0.236, 0.214, shade, light);
    else b.drum(span, lampY + 0.122, 0, 0.181, 0.227, shade, light);
    b.drum(span, lampY + 0.245, 0, 0.216, 0.041, beam);
    if (publicHall || style === 2)
      b.cone(span, lampY + 0.295, 0, 0.36, 0.15, accent, paint);
  }
  b.face(0, 0, 0);
  b.drum(0, lampY - 0.105, 0, orbital ? 0.88 : 0.26, 0.086, beam);
  b.drum(0, lampY - 0.182, 0, orbital ? 0.751 : 0.132, 0.081, shade, light);
  b.detail = false;
}

// Suspended lettering on the lodging balconies, enamelled projecting
// shop signs at the smaller houses. All chains attach above the dog.
export function shopfront(
  b: Structure,
  h: Shelter,
  index: number,
  sign: number,
) {
  const hall = h.style === 1;
  const distance = (h.depth / 2) * sign;
  b.section = roof;
  b.silhouette = false;
  if (h.loft) {
    const y = hall ? 3.656 : 2.808;
    const z = hall ? 0.321 : h.style === 0 ? 1.626 : 1.196;
    b.box(0, y, z, 2.38, 0.571, 0.096, oak, cedar);
    b.box(0, y, z + 0.055, 2.297, 0.51, 0.025, 0xffffff, firstSign - index);
    b.detail = true;
    for (const s of [-1, 1]) {
      b.box(s * 0.903, y, z * 0.5, 0.087, 0.107, z, hall ? iron : brass, metal);
      b.drum(s * 0.984, y, z + 0.077, 0.038, 0.03, brass, metal, Math.PI / 2);
    }
    b.detail = false;
    return;
  }
  const x = h.width / 2 - 0.31;
  b.face(x, distance, (sign * Math.PI) / 2);
  const y = Math.min(h.height - 0.72, 2.867);
  b.box(-1.06, y + 0.462, 0, 2.24, 0.099, 0.096, iron, metal);
  b.box(-0.414, y + 0.247, 0, 1.071, 0.074, 0.081, iron, metal, 0.468);
  b.box(-1.198, y, 0, 1.638, 0.628, 0.091, oak, cedar);
  b.box(-1.198, y, 0, 1.581, 0.573, 0.105, 0xffffff, firstSign - index);
  for (const dx of [-0.57, 0.57])
    b.drum(-1.198 + dx, y + 0.395, 0, 0.04, 0.203, brass);
}
