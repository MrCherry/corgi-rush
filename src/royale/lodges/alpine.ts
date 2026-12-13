import type { Shelter } from "../shelters";
import { roofVariant } from "../roof";
import {
  type Structure,
  light,
  metal,
  paint,
  plank,
  plaster,
  roof,
  sheet,
  stone,
} from "./structure";

const oak = 0x4c3021,
  cream = 0xffe6bf,
  iron = 0x30373f;
const sides = [-1, 1];

// The two passages and the walkable roof planes are shared with the
// collision model. Vary what hangs from those planes instead of moving them.
export function trade(h: Shelter, index: number) {
  if (h.style === 0)
    return h.loft ? "inn" : index % 9 === 0 ? "chalet" : "farm";
  if (h.style === 1)
    return h.loft || roofVariant(h) === 0 ? "hall" : "workshop";
  return h.loft ? "villa" : "cafe";
}

export type Trade = ReturnType<typeof trade>;

// Keep the window reveals at every distance. Only the near model needs
// the glazing bars, shutter straps or folds in the curtains.
function sash(
  b: Structure,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: number,
  bright: boolean,
  masonry: boolean,
) {
  const edge = w * 0.5;
  const bottom = y - h * 0.5;
  const top = y + h * 0.5;
  const frame = masonry ? cream : oak;
  b.silhouette = true;
  for (const s of sides) {
    b.box(x + s * edge, y, -0.062, 0.087, h + 0.125, 0.48, frame);
    b.box(x, y + s * h * 0.5, -0.062, w + 0.095, 0.093, 0.48, frame);
  }
  if (bright) {
    b.detail = true;
    b.drum(x + 0.26, bottom + 0.195, -0.315, 0.096, 0.295, cream, paint);
    b.drum(x + 0.26, bottom + 0.374, -0.315, 0.037, 0.081, 0xffbc53, light);
    b.detail = false;
  }
  if (!masonry)
    for (const s of sides) {
      const at = x + s * (edge + 0.316);
      b.panel(
        at - 0.202,
        at + 0.202,
        bottom - 0.03,
        top + 0.03,
        top + 0.03,
        0.161,
        accent,
        paint,
      );
    }
  b.silhouette = false;
  b.box(x, bottom - 0.087, 0.19, w + 0.374, 0.12, 0.262, cream, plaster);
  b.box(x, top + 0.066, 0.18, w + 0.286, 0.143, 0.141, frame);
  b.box(x, y, 0.195, 0.073, h + 0.111, 0.084, frame);
  b.box(x, y + 0.178, 0.197, w, 0.073, 0.086, frame);
  b.detail = true;
  if (!masonry) {
    b.box(x, top + 0.131, -0.333, w + 0.433, 0.047, 0.049, iron, metal);
    b.box(x, bottom - 0.052, -0.321, w + 0.293, 0.076, 0.241, 0xd3a170, plank);
    for (const s of sides) {
      // Gathered curtains with a cinched waist and splayed hem.
      const cloth = bright ? 0xe1b980 : accent;
      for (let j = 0; j < 3; j++) {
        const at = x + s * (edge - 0.057 + j * 0.075);
        b.box(
          at,
          y + 0.215,
          -0.346 - (j % 2) * 0.037,
          0.107,
          h * 0.77,
          0.064,
          cloth,
          plaster,
          s * (0.168 - 0.031 * j),
        );
        b.box(
          at + s * 0.031,
          bottom + 0.171,
          -0.346 - (j % 2) * 0.037,
          0.103,
          0.38,
          0.068,
          cloth,
          plaster,
          -s * 0.241,
        );
      }
      b.box(
        x + s * (edge + 0.079),
        bottom + 0.366,
        -0.361,
        0.267,
        0.083,
        0.162,
        0xca954a,
        metal,
      );
    }
  }
  for (const s of sides) {
    b.box(x + s * edge * 0.49, y, 0.196, 0.03, h, 0.039, frame);
    if (!masonry) {
      const at = x + s * (edge + 0.316);
      for (const row of sides)
        b.box(at, y + row * h * 0.34, 0.181, 0.345, 0.064, 0.052, iron, metal);
      b.box(at, y, 0.183, 0.064, h * 0.72, 0.04, oak, paint, s * 0.251);
    }
  }
  b.detail = false;
}

// A timber balcony projects from the wall above the doors, with four
// open bays and real gaps between the diagonal rails.
function gallery(
  b: Structure,
  span: number,
  y: number,
  top: number,
  accent: number,
  inn: boolean,
) {
  const frame = inn ? oak : iron;
  const length = inn ? span - 0.58 : Math.min(span * 0.54, 7.92);
  const bays = inn ? 4 : 3;
  const gap = length / bays;
  const ledge = inn ? 1.432 : 0.986;
  b.section = roof;
  b.silhouette = true;
  b.box(
    0,
    y,
    ledge * 0.5,
    length + 0.296,
    0.218,
    ledge + 0.232,
    inn ? 0xcd9868 : 0xead8b8,
    inn ? plank : stone,
  );
  b.box(0, y + 0.936, ledge, length + 0.268, 0.104, 0.137, frame);
  b.box(0, y + 0.248, ledge, length + 0.156, 0.106, 0.091, frame);
  const canopy = top - 0.45;
  if (inn) {
    b.box(
      0,
      canopy + 0.167,
      ledge * 0.54,
      length + 0.863,
      0.153,
      ledge + 0.529,
      0x7d877f,
      sheet,
      0,
      0.202,
    );
    b.box(0, canopy - 0.054, ledge + 0.24, length + 0.923, 0.178, 0.183, oak);
    b.box(
      0,
      canopy - 0.084,
      ledge + 0.338,
      length + 0.905,
      0.044,
      0.039,
      cream,
    );
  }
  for (const s of sides)
    b.box(s * length * 0.5, y + 0.934, ledge * 0.5, 0.116, 0.115, ledge, frame);
  for (let i = 0; i <= bays; i++) {
    const x = (i - bays * 0.5) * gap;
    const rise = inn ? canopy - y : 1.054;
    b.box(x, y + rise * 0.5, ledge, 0.129, rise, 0.145, frame);
    b.silhouette = false;
    // Keep the bracket feet away from the passage under the centre bay.
    if (Math.abs(x) > 1.93)
      b.box(
        x,
        y - 0.425,
        ledge * 0.47,
        0.138,
        0.146,
        Math.hypot(ledge, 0.834),
        frame,
        paint,
        0,
        -Math.atan2(0.834, ledge),
      );
    if (inn)
      for (const s of sides) {
        if ((s === 1 && i === bays) || (s === -1 && i === 0)) continue;
        b.box(
          x + s * 0.338,
          canopy - 0.352,
          ledge,
          0.093,
          1.022,
          0.091,
          frame,
          paint,
          -s * 0.793,
        );
      }
    if (i < bays) {
      const at = x + gap * 0.5;
      for (const s of sides)
        b.box(
          at,
          y + 0.592,
          ledge,
          Math.hypot(gap, 0.668),
          0.081,
          0.065,
          frame,
          paint,
          s * Math.atan2(0.668, gap),
        );
      b.detail = true;
      b.box(
        at,
        y + 0.583,
        ledge + 0.053,
        0.213,
        0.213,
        0.072,
        accent,
        paint,
        Math.PI / 4,
      );
      if (inn) {
        for (let j = 0; j < 5; j++) {
          const a = j / 5,
            bend = (u: number) => canopy - 0.233 - u * (1 - u) * 1.31;
          const dy = bend(a + 0.2) - bend(a);
          b.box(
            x + gap * (a + 0.1),
            bend(a) + dy * 0.5,
            ledge + 0.17,
            Math.hypot(gap / 5, dy),
            0.018,
            0.021,
            iron,
            metal,
            Math.atan2(dy, gap / 5),
          );
          b.box(
            x + gap * a,
            bend(a) - 0.038,
            ledge + 0.17,
            0.045,
            0.086,
            0.049,
            iron,
            metal,
          );
          b.drum(
            x + gap * a,
            bend(a) - 0.115,
            ledge + 0.17,
            0.081,
            0.091,
            0xffc972,
            light,
          );
        }
      }
      if ((inn && i % 2 === 0) || (!inn && i !== 1)) {
        b.box(at, y + 0.851, ledge + 0.152, 1.491, 0.203, 0.237, accent);
        for (let j = -3; j <= 3; j++) {
          b.oval(
            at + j * 0.194,
            y + 0.999,
            ledge + 0.192,
            0.259,
            0.183,
            0.223,
            0x365427,
          );
          b.oval(
            at + j * 0.194 + 0.05,
            y + 1.031,
            ledge + 0.262,
            0.143,
            0.132,
            0.118,
            j % 2 ? 0xa02835 : 0xf2bd85,
          );
        }
      }
      b.detail = false;
    }
    b.silhouette = true;
  }
  b.silhouette = false;
}

export function upperStorey(
  b: Structure,
  h: Shelter,
  role: Trade,
  accent: number,
) {
  if (!h.loft) return;
  const y = h.loft.height;
  const high = h.height - y;
  const inn = role === "inn",
    hall = role === "hall";
  const timber = hall ? iron : oak;
  for (const side of sides)
    for (const front of [true, false]) {
      const span = front ? h.width : h.depth;
      b.face(
        front ? 0 : (side * h.width) / 2,
        front ? (side * h.depth) / 2 : 0,
        front ? (side > 0 ? 0 : Math.PI) : (side * Math.PI) / 2,
      );
      b.section = front ? (side > 0 ? 3 : 4) : side > 0 ? 1 : 2;
      b.silhouette = true;
      // A projecting sill breaks up the storeys. Upper infill and corner
      // posts follow the wall masks even when the gallery is cut away.
      b.box(0, y + 0.095, 0.074, span + 0.24, 0.252, 0.267, timber);
      b.box(0, h.height - 0.198, 0.101, span + 0.203, 0.208, 0.22, timber);
      const count = span >= 11.5 ? 4 : 3;
      const gap = (span - 0.23) / count;
      const width = Math.min(hall ? 1.927 : 1.324, gap - 1.446);
      const centres = Array.from(
        { length: count },
        (_, i) => (i - (count - 1) / 2) * gap,
      );
      b.windows(
        span,
        y,
        h.height,
        centres,
        y + high * 0.499,
        width,
        high * 0.445,
        inn ? 0xffe6bf : hall ? 0xeac498 : 0xeacdb3,
        hall ? stone : plaster,
        true,
      );
      for (let i = 0; i <= count; i++) {
        const x = gap * (i - count / 2);
        b.box(
          x,
          y + high / 2,
          0.124,
          hall ? 0.291 : 0.163,
          high - 0.1,
          0.16,
          hall ? cream : timber,
          hall ? plaster : paint,
        );
        if (i === count) break;
        sash(
          b,
          x + gap / 2,
          y + high * 0.499,
          width,
          high * 0.445,
          accent,
          (i + (side > 0 ? 1 : 0)) % 3 === 0,
          hall,
        );
        if (!hall) {
          for (const s of sides)
            b.box(
              x + gap / 2 + s * gap * 0.35,
              y + high - 0.57,
              0.17,
              0.112,
              Math.hypot(gap * 0.28, 0.763),
              0.098,
              oak,
              paint,
              -s * Math.atan2(gap * 0.28, 0.763),
            );
        }
        b.silhouette = true;
      }
      b.silhouette = false;
      if (!front) {
        b.drum(
          span / 2 - 0.64,
          (h.height + 3.45) * 0.5,
          0.242,
          0.116,
          h.height - 3.45,
          0x93603e,
        );
      } else if (hall) {
        // Heraldic cloth marks the main entrance on both approaches.
        for (const s of sides) {
          const x = s * (gap - 0.28);
          b.silhouette = true;
          b.box(x, 4.217, 0.309, 0.826, 3.193, 0.076, accent);
          b.box(x, 5.847, 0.307, 1.067, 0.084, 0.116, iron, metal);
          b.silhouette = false;
          b.box(x, 2.663, 0.349, 0.815, 0.094, 0.032, 0xf6c776);
          for (const j of sides) {
            b.box(x + j * 0.357, 4.229, 0.347, 0.029, 3.136, 0.023, 0xf6c776);
            b.box(
              x + j * 0.117,
              4.516,
              0.368,
              0.095,
              0.448,
              0.032,
              cream,
              paint,
              -j * 0.644,
            );
            b.box(
              x + j * 0.117,
              4.872,
              0.368,
              0.095,
              0.448,
              0.032,
              cream,
              paint,
              j * 0.644,
            );
            b.box(x + j * 0.374, 5.85, 0.143, 0.089, 0.079, 0.363, iron, metal);
          }
          b.drum(x, 4.694, 0.37, 0.127, 0.051, 0xf6c776, paint, Math.PI / 2);
        }
      } else {
        gallery(b, span, y, h.height, accent, inn);
      }
    }
}
