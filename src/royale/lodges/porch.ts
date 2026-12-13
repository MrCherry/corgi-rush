import { trade, type Trade } from "./alpine";
import type { Shelter } from "../shelters";
import {
  plank,
  stone,
  Structure,
  metal,
  plaster,
  slate,
  light,
  sheet,
  paint,
  glass,
} from "./structure";

const oak = 0x472e22,
  linen = 0xffefcf,
  iron = 0x363739,
  brass = 0xb48447;
const sides = [-1, 1];
const { sin, cos, PI } = Math;

// Enamel signboards read from the street without text. Each emblem
// projects in front of the porch fascia and shares the roof cutaway.
function guildSign(
  b: Structure,
  role: Trade,
  y: number,
  z: number,
  accent: number,
) {
  b.silhouette = true;
  b.drum(0, y, z, 1.084, 0.101, brass, metal, PI / 2);
  b.drum(0, y, z + 0.062, 0.981, 0.052, accent, paint, PI / 2);
  b.silhouette = false;
  const front = z + 0.109;
  if (role === "inn" || role === "cafe") {
    // Foaming tankard or porcelain cup.
    const inn = role === "inn";
    b.ring(0.171, y + 0.015, front, 0.275, linen);
    b.box(
      -0.043,
      y - 0.032,
      front + 0.021,
      0.382,
      inn ? 0.461 : 0.296,
      0.05,
      inn ? 0xda9530 : linen,
    );
    b.box(
      -0.046,
      y - (inn ? 0.237 : 0.219),
      front + 0.053,
      inn ? 0.436 : 0.546,
      0.063,
      0.047,
      linen,
    );
    for (let i = -1; i <= 1; i++) {
      const x = -0.041 + i * 0.134;
      if (inn) {
        b.oval(
          x,
          y + 0.183 + 0.052 * cos(2 * i),
          front + 0.058,
          0.207,
          0.168,
          0.08,
          linen,
        );
        b.box(x, y - 0.058, front + 0.056, 0.028, 0.222, 0.037, linen);
      } else
        b.box(
          x,
          y + 0.221,
          front + 0.021,
          0.032,
          0.127,
          0.033,
          linen,
          paint,
          -0.305,
        );
    }
  } else if (role === "workshop") {
    b.drum(0, y, front, 0.581, 0.058, brass, paint, PI / 2);
    b.drum(0, y, front + 0.034, 0.287, 0.048, iron, paint, PI / 2);
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4;
      b.box(
        sin(a) * 0.314,
        y + cos(a) * 0.314,
        front,
        0.125,
        0.143,
        0.046,
        brass,
        paint,
        -a,
      );
    }
  } else if (role === "farm") {
    b.box(0, y - 0.031, front, 0.045, 0.623, 0.048, brass);
    for (const s of sides)
      for (let i = 0; i < 3; i++)
        b.oval(
          0.103 * s,
          y - 0.164 + i * 0.16,
          front + 0.009,
          0.112,
          0.234,
          0.058,
          linen,
          -s * 0.777,
        );
    b.oval(0, y + 0.291, front + 0.011, 0.127, 0.196, 0.065, linen);
  } else {
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4;
      b.oval(
        0.213 * sin(a),
        y + 0.213 * cos(a),
        front,
        0.136,
        0.303,
        0.082,
        linen,
        -a,
      );
    }
    b.drum(0, y, front + 0.036, 0.211, 0.043, brass, paint, PI / 2);
  }
  b.detail = true;
  for (const s of sides)
    b.drum(0.414 * s, y, front, 0.041, 0.033, brass, metal, PI / 2);
  b.detail = false;
}

function carriageArch(
  b: Structure,
  door: number,
  floor: number,
  accent: number,
) {
  // A low segmental arch supports the clock hall. Keep the imposts on
  // the solid piers, outside the two playable door edges.
  const radius = door / 2 + 0.13;
  for (const sign of sides) {
    const x = sign * radius;
    b.silhouette = true;
    b.box(x, 1.696, 0.11, 0.225, 2.211, 0.278, linen, stone);
    b.box(x, 2.779, 0.142, 0.252, 0.15, 0.295, linen, plaster);
  }
  const n = 17;
  const rise = Math.max(0.444, floor - 2.773);
  b.box(0, floor + 0.162, 0.139, door + 0.71, 0.134, 0.413, accent);
  for (let i = 0; i < n; i++) {
    const a = PI * ((i + 0.5) / n - 0.5);
    const dx = radius * cos(a),
      dy = rise * sin(a);
    const keystone = i === 8;
    b.box(
      radius * sin(a),
      2.788 + rise * cos(a),
      0.14,
      ((Math.hypot(dx, dy) * PI) / n) * 0.976,
      keystone ? 0.438 : 0.254,
      keystone ? 0.523 : 0.333,
      keystone ? 0xc38d5e : linen,
      plaster,
      -Math.atan2(dy, dx),
    );
  }
  b.silhouette = false;
}

// The threshold stays clear across its full width. All projecting
// architectural members are overhead or cantilevered from a solid wall.
export function porch(
  b: Structure,
  kind: number,
  h: number,
  door: number,
  index: number,
  accent: number,
  moon: boolean,
  alpine?: Shelter,
) {
  const role = alpine && trade(alpine, index);
  const loft = alpine?.loft;
  if (role === "hall") {
    carriageArch(b, door, loft?.height ?? h - 0.151, accent);
    return;
  }
  if (loft && (role === "villa" || role === "inn")) {
    guildSign(
      b,
      role,
      loft.height + 0.617,
      role === "inn" ? 1.551 : 1.101,
      accent,
    );
    return;
  }
  const half = door * 0.5;
  const span = door + 0.73;
  b.silhouette = true;
  if (kind === 0 && !moon) {
    // Deep shingled portico with an exposed king post and two diagonal braces.
    const bottom = h - 0.34;
    const rise = span * 0.229;
    for (const s of sides) {
      const x = s * span * 0.25;
      b.box(
        x,
        bottom + rise * 0.5,
        0.664,
        span * 0.59,
        0.128,
        1.687,
        0x909a9f,
        slate,
        -s * 0.43,
      );
      b.box(
        x,
        bottom + rise * 0.5 - 0.07,
        1.485,
        span * 0.6,
        0.144,
        0.143,
        oak,
        paint,
        -s * 0.43,
      );
      b.box(
        s * (half + 0.169),
        bottom - 0.226,
        0.628,
        0.134,
        0.132,
        1.456,
        oak,
      );
      b.box(
        s * (half + 0.169),
        bottom - 0.583,
        0.489,
        0.108,
        0.122,
        1.118,
        oak,
        paint,
        0,
        -0.741,
      );
      b.box(
        s * span * 0.166,
        bottom + rise * 0.21,
        1.389,
        0.086,
        rise * 0.89,
        0.113,
        oak,
        paint,
        -s * 0.772,
      );
    }
    b.box(0, bottom - 0.139, 1.387, span + 0.103, 0.146, 0.155, oak);
    b.box(0, bottom + rise * 0.376, 1.391, 0.12, rise * 1.22, 0.119, oak);
    if (role === "farm") {
      // A sliding pair of timber barn doors stays parked against the
      // solid jambs. Iron straps and hangers pick up the hayloft above.
      b.box(0, bottom - 0.139, 0.217, span + 1.285, 0.109, 0.213, iron, metal);
      for (const s of sides) {
        const x = s * (half + 0.347);
        const height = bottom - 0.193;
        b.box(x, height / 2, 0.121, 0.673, height, 0.161, 0xb84d35, plank);
        b.box(
          x,
          height / 2,
          0.205,
          0.094,
          height - 0.21,
          0.075,
          linen,
          paint,
          s * Math.atan2(0.54, height),
        );
        for (const y of [0.155, height - 0.173]) {
          b.box(x, y, 0.202, 0.65, 0.108, 0.074, linen);
          b.box(x, y + 0.014, 0.244, 0.38, 0.056, 0.038, iron, metal);
        }
      }
      guildSign(b, role, bottom + 0.163, 1.547, 0x753820);
      return;
    }
    b.drum(0, bottom + 0.174, 1.513, 0.48, 0.081, brass, metal, PI / 2);
    b.drum(0, bottom + 0.174, 1.56, 0.369, 0.052, accent, paint, PI / 2);
    b.box(0, bottom + 0.174, 1.597, 0.241, 0.059, 0.026, linen);
    b.box(0, bottom + 0.174, 1.597, 0.059, 0.241, 0.026, linen);
  } else if (kind === 2 && !moon) {
    // Scalloped fabric sunshade over the tea room.
    const high = h - 0.49;
    const n = 11;
    const color = index % 2 ? accent : 0x9e4437;
    for (let i = 0; i < n; i++) {
      const x = ((i - (n - 1) * 0.5) * span) / n;
      const tint = i % 2 ? linen : color;
      b.box(
        x,
        high - 0.114,
        0.69,
        span / n,
        0.064,
        1.505,
        tint,
        paint,
        0,
        0.269,
      );
      b.box(x, high - 0.426, 1.384, span / n, 0.187, 0.055, tint);
      b.detail = true;
      b.drum(x, high - 0.496, 1.388, span / n, 0.047, tint, paint, PI / 2);
      b.detail = false;
    }
    for (const s of sides)
      b.box(
        s * (half + 0.195),
        high - 0.486,
        0.688,
        0.046,
        0.057,
        1.404,
        iron,
        metal,
        0,
        -0.26,
      );
    if (role === "cafe") guildSign(b, role, h - 0.501, 1.485, color);
  } else {
    // Depot canopy with split glazed transom and a rescue beacon.
    b.box(
      0,
      h - 0.19,
      0.615,
      span + 0.56,
      0.12,
      1.378,
      0xb5b9b8,
      sheet,
      0,
      0.135,
    );
    b.box(0, h - 0.307, 1.273, span + 0.64, 0.18, 0.102, accent);
    for (const s of sides) {
      b.box(
        s * (half + 0.143),
        h - 0.665,
        0.612,
        0.092,
        0.1,
        1.232,
        iron,
        metal,
        0,
        -0.576,
      );
      b.box(s * (half + 0.166), h - 0.796, 0.14, 0.192, 1.111, 0.198, iron);
    }
    b.box(0, h - 0.462, 0.073, door, 0.525, 0.114, 0x293f4d, glass);
    for (let i = -3; i <= 3; i++)
      b.box(i * 0.131 * door, h - 0.454, 0.134, 0.061, 0.477, 0.059, linen);
    b.box(0, h - 0.734, 0.063, door, 0.089, 0.222, iron);
    if (role === "workshop") {
      guildSign(b, role, h - 0.281, 1.365, iron);
      return;
    }
    b.drum(
      0,
      h - 0.446,
      1.212,
      0.201,
      0.233,
      moon ? 0x37bafe : 0xff5124,
      light,
    );
  }
  b.silhouette = false;
}

// Street-facing cues distinguish a mountain rescue hut, the station
// and a guesthouse even before the upper storeys come into view.
export function bayDetails(
  b: Structure,
  kind: number,
  x: number,
  y: number,
  span: number,
  accent: number,
  moon: boolean,
) {
  if (kind === 1 || moon) {
    // A row of wedge-shaped voussoirs with a proud keystone.
    const r = span * 0.486,
      step = PI / 12;
    // Only the fanlight sits on the masonry, leaving the casement clear.
    for (let i = 0; i < 12; i++) {
      const a = i * step;
      b.panel(
        x - r * Math.cos(a),
        x - r * Math.cos(a + step),
        y + 0.57,
        y + 0.57 + r * Math.sin(a),
        y + 0.57 + r * Math.sin(a + step),
        0.162,
        0x374b56,
        glass,
      );
    }
    for (let i = -6; i <= 6; i++) {
      const a = i * step;
      b.box(
        x + sin(a) * r,
        y + 0.57 + cos(a) * r,
        0.217,
        r * step * 0.978,
        i === 0 ? 0.241 : 0.159,
        i === 0 ? 0.171 : 0.127,
        linen,
        plaster,
        -a,
      );
    }
    b.detail = true;
    for (let i = -2; i <= 2; i++) {
      const a = (PI * i) / 6;
      b.box(
        x + sin(a) * r * 0.47,
        y + 0.57 + cos(a) * r * 0.47,
        0.221,
        0.032,
        r * 0.91,
        0.035,
        iron,
        paint,
        -a,
      );
    }
    b.detail = false;
  } else if (kind === 2) {
    b.box(x, y + 0.898, 0.266, span + 0.916, 0.109, 0.381, accent);
    for (const s of sides)
      b.box(
        x + s * (span * 0.5 + 0.231),
        y + 0.765,
        0.276,
        0.106,
        0.207,
        0.167,
        accent,
      );
  } else {
    b.box(x, y - 0.819, 0.226, span + 0.582, 0.236, 0.251, oak);
    b.detail = true;
    for (let i = -5; i <= 5; i++) {
      const at = x + (i * (span + 0.431)) / 11;
      b.oval(
        at,
        y - 0.643,
        0.289,
        0.218,
        0.193,
        0.163,
        i % 2 ? 0x3c5a27 : 0x627130,
        0.42 * sin(i),
      );
      b.oval(
        at + 0.026,
        y - 0.626,
        0.348,
        0.112,
        0.127,
        0.089,
        i % 2 ? 0xae2544 : 0xf4c66b,
      );
    }
    b.detail = false;
  }
}
