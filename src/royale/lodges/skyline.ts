import { ceiling, type Shelter } from "../shelters";
import { trade, upperStorey } from "./alpine";
import { hallSpire, hayDoors, vane, workshopRoof } from "./landmarks";
import { roofFinish, roofVariant } from "../roof";
import {
  Structure,
  metal,
  paint,
  slate,
  sheet,
  tile,
  plank,
  plaster,
  brick,
  stone,
  glass,
  light,
  roof,
} from "./structure";

const dark = 0x342820,
  copper = 0xac6733,
  cream = 0xffe6bf,
  iron = 0x30373f;
const sides = [-1, 1];
const { PI, sin, cos, hypot, atan2 } = Math;

function attic(
  b: Structure,
  x: number,
  y: number,
  d: number,
  w: number,
  h: number,
  trim: number,
) {
  b.box(x, y, d, w + 0.15, h + 0.149, 0.089, dark);
  b.box(x, y, d + 0.046, w, h, 0.025, 0x354854, glass);
  b.box(x, y - 0.23 * h, d + 0.063, w - 0.04, h * 0.44, 0.018, 0xf5ae63, light);
  for (const s of sides) {
    b.box(x + (s * w) / 2, y, d + 0.083, 0.055, h + 0.107, 0.071, trim);
    b.box(x, y + (s * h) / 2, d + 0.086, w + 0.145, 0.071, 0.091, trim);
  }
  b.box(x, y, d + 0.08, w, 0.044, 0.061, trim);
  b.box(x, y, d + 0.08, 0.047, h, 0.061, trim);
}

function balcony(
  b: Structure,
  x: number,
  y: number,
  span: number,
  wood: number,
  covered: boolean,
) {
  b.box(x, y, 0.39, span, 0.17, 0.89, wood);
  b.box(x, y + 0.78, 0.797, span + 0.13, 0.088, 0.128, wood);
  b.box(x, y + 0.216, 0.791, span, 0.13, 0.093, wood);
  for (const s of sides) {
    const at = x + s * (span * 0.5 - 0.062);
    b.box(at, y + 0.398, 0.791, 0.115, 0.85, 0.132, wood);
    b.box(at, y + 0.778, 0.386, 0.092, 0.096, 0.76, wood);
    b.box(at, y - 0.291, 0.35, 0.102, 0.105, 0.836, wood, paint, 0, -0.726);
    if (covered) b.box(at, y + 1.106, 0.791, 0.097, 2.1, 0.12, wood);
  }
  const count = Math.ceil(span / 0.198);
  for (let i = 1; i < count; i++)
    b.box(
      x + span * (i / count - 0.5),
      y + 0.504,
      0.795,
      0.112,
      0.535,
      0.061,
      wood,
    );
  // Pairs of sawn hearts in negative space between the carved balusters.
  b.detail = true;
  for (let i = 1; i < count; i++) {
    const at = x + span * (i / count - 0.5);
    for (const s of sides)
      b.box(
        at,
        y + 0.504 + s * 0.165,
        0.8,
        0.148,
        0.118,
        0.074,
        wood,
        paint,
        s * 0.156,
      );
  }
  b.detail = false;
}

// Half-timbered window projecting over the eave, with a transverse gable.
function dormer(
  b: Structure,
  x: number,
  bottom: number,
  width: number,
  trim: number,
  cover: number,
  roofColor: number,
  barn = false,
) {
  const half = width * 0.5,
    apex = bottom + 1.23 + half * 0.7;
  b.silhouette = true;
  b.box(x, bottom + 0.611, -0.77, width, 1.226, 1.91, 0xf9dfc5, plaster);
  for (const s of sides) {
    const tip = x + half * s;
    const left = s < 0 ? tip : x;
    b.panel(
      left,
      left + half,
      bottom + 1.213,
      s < 0 ? bottom + 1.23 : apex,
      s < 0 ? apex : bottom + 1.23,
      0.186,
      cream,
      plaster,
    );
    b.box(
      x + s * half * 0.5,
      bottom + 1.232 + half * 0.35,
      -0.785,
      (half + 0.306) * 1.219,
      0.118,
      2.448,
      roofColor,
      cover,
      -s * 0.61,
    );
    b.box(
      x + s * half * 0.5,
      bottom + 1.183 + half * 0.35,
      0.462,
      (half + 0.294) * 1.219,
      0.117,
      0.102,
      trim,
      paint,
      -s * 0.61,
    );
    b.box(tip, bottom + 0.61, 0.214, 0.127, 1.247, 0.111, trim);
  }
  b.box(x, bottom + 0.054, 0.21, width + 0.207, 0.135, 0.186, trim);
  b.box(x, bottom + 1.161, 0.208, width, 0.093, 0.121, trim);
  b.box(
    x,
    bottom + 1.17 + 0.175 * width,
    0.206,
    0.098,
    width * 0.35,
    0.129,
    trim,
  );
  b.silhouette = false;
  if (barn) hayDoors(b, bottom, width);
  else attic(b, x, bottom + 0.628, 0.212, width * 0.627, 0.827, trim);
}

function clock(b: Structure, y: number, d: number, size: number) {
  b.drum(0, y, d, size + 0.134, 0.095, iron, metal, PI / 2);
  b.drum(0, y, d + 0.068, size, 0.059, 0xffe2ad, paint, PI / 2);
  b.detail = true;
  for (let i = 0; i < 12; i++) {
    const a = (PI * i) / 6;
    b.box(
      0.41 * size * sin(a),
      y + 0.41 * size * cos(a),
      d + 0.104,
      0.025,
      0.095 * size,
      0.036,
      iron,
      paint,
      -a,
    );
  }
  b.detail = false;
  b.box(
    -size * 0.119,
    y + size * 0.095,
    d + 0.132,
    0.049,
    size * 0.322,
    0.052,
    iron,
    paint,
    0.911,
  );
  b.box(
    size * 0.141,
    y + size * 0.124,
    d + 0.142,
    0.046,
    size * 0.405,
    0.045,
    iron,
    paint,
    -0.85,
  );
}

function tower(
  b: Structure,
  x: number,
  z: number,
  base: number,
  trim: number,
  variant: number,
  moon: boolean,
  hall = false,
) {
  const tall = hall || variant % 2 === 0;
  const radius = hall ? 1.247 : tall ? 0.79 : 0.68;
  const top = base + (hall ? 3.516 : tall ? 2.45 : 1.55);
  b.silhouette = true;
  b.face(x, z, 0);
  b.box(
    0,
    (top + base) * 0.5 - 0.25,
    0,
    2 * radius,
    top - base + 0.5,
    2 * radius,
    0xffe9cf,
    moon ? sheet : brick,
  );
  for (const level of [top - 0.123, top - (hall ? 2.289 : 1.42)]) {
    b.box(
      0,
      level,
      0,
      2 * radius + 0.25,
      0.16,
      2 * radius + 0.25,
      cream,
      plaster,
    );
  }
  for (const sx of sides)
    for (const sz of sides) {
      b.box(
        sx * (radius - 0.057),
        top - (hall ? 1.16 : 0.747),
        sz * (radius - 0.057),
        0.129,
        hall ? 2.268 : 1.395,
        0.129,
        trim,
      );
    }
  for (let side = 0; side < 4; side++) {
    b.face(x, z, (side * PI) / 2);
    b.silhouette = false;
    if (hall) {
      b.silhouette = true;
      clock(b, top - 1.189, radius + 0.035, 1.687);
    } else if (tall && !moon) clock(b, top - 0.796, radius + 0.029, 0.93);
    else
      attic(b, 0, top - 0.771, radius + 0.019, 2 * radius - 0.226, 0.888, trim);
  }
  b.face(x, z, 0);
  b.silhouette = true;
  b.box(0, top, 0, 2 * radius + 0.42, 0.141, 2 * radius + 0.42, dark);
  if (hall) hallSpire(b, top, variant % 2 === 0);
  else if (!moon) {
    const tip = top + (tall ? 1.84 : 0.894);
    b.cone(
      0,
      (top + tip) * 0.5,
      0,
      2.86 * radius,
      tip - top,
      variant === 0 ? 0x50736a : 0x575766,
    );
    b.drum(0, tip + 0.104, 0, 0.056, 0.622, copper);
    b.oval(0, tip - 0.016, 0, 0.171, 0.218, 0.171, copper);
  } else {
    b.drum(0, top + 0.513, 0, 0.073, 1.05, iron);
    b.drum(0, top + 1.04, 0, 0.141, 0.184, 0xff3820, light);
  }
  b.silhouette = false;
}

function stack(b: Structure, x: number, z: number, y: number, kind: number) {
  b.silhouette = true;
  const w = kind === 1 ? 0.892 : 0.637;
  b.box(
    x,
    y - 0.302,
    z,
    w,
    2.724,
    w * 0.85,
    0xf6d8b8,
    kind === 0 ? stone : brick,
  );
  b.box(x, y + 0.975, z, w + 0.225, 0.118, w * 0.85 + 0.238, cream, plaster);
  for (const s of sides) {
    b.drum(x + s * w * 0.245, y + 1.239, z, 0.199, 0.368, 0xad5d39, paint);
    b.drum(x + s * w * 0.245, y + 1.388, z, 0.237, 0.088, 0xb76945, paint);
  }
  b.silhouette = false;
}

export function skyline(
  b: Structure,
  h: Shelter,
  region: number,
  index: number,
  trim: number,
  accent: number,
) {
  const { width: W, depth: D, style: kind, height: H } = h;
  const role = region === 0 ? trade(h, index) : undefined;
  if (role) upperStorey(b, h, role, accent);
  const shape = roofVariant(h),
    top = H + ceiling,
    half = D / 2;
  const height = (z: number) => top + roofFinish(region, h, z);
  const peak = height(0);
  const snow = region === 2,
    moon = region === 5,
    flat = height(half) === height(-half) && peak === height(half);
  const over =
    role === "inn" ? 1.007 : kind === 0 ? 0.735 : flat ? 0.185 : 0.492;
  const tiles = kind === 2 && region !== 4;
  const cover = snow
    ? paint
    : moon || kind === 1
      ? sheet
      : tiles
        ? tile
        : slate;
  const color =
    role === "farm"
      ? 0x9ca9a2
      : role === "inn"
        ? index % 2
          ? 0x80969b
          : 0x9a8b7b
        : role === "villa"
          ? index % 2
            ? 0xc88267
            : 0xf6c999
          : snow
            ? 0xf9fcff
            : tiles
              ? 0xedcebd
              : kind === 0
                ? 0xb5c3cb
                : 0xb0bec7;
  const timber = kind === 1 ? trim : region === 1 ? 0x776b5a : dark;
  b.section = roof;
  b.silhouette = true;
  b.face(0, 0, 0);
  b.box(
    0,
    H + ceiling * 0.5,
    0,
    W + 0.194,
    ceiling,
    D + 0.19,
    moon ? iron : timber,
  );
  if (flat) {
    b.box(
      0,
      top + 0.04,
      0,
      W + 0.2,
      0.08,
      D + 0.2,
      snow ? 0xffffff : 0xb9c2c7,
      snow ? paint : sheet,
    );
    for (const s of sides) {
      b.box(
        s * (W / 2 + 0.1),
        peak + 0.14,
        0,
        0.196,
        0.35,
        D + 0.34,
        cream,
        plaster,
      );
      b.box(
        0,
        peak + 0.14,
        s * (half + 0.094),
        W + 0.24,
        0.35,
        0.177,
        cream,
        plaster,
      );
      for (const row of [0.51, 0.87]) {
        b.box(
          s * (W / 2 + 0.134),
          peak + row,
          0,
          0.062,
          0.054,
          D + 0.373,
          iron,
          metal,
        );
        b.box(
          0,
          peak + row,
          s * (half + 0.125),
          W + 0.291,
          0.053,
          0.065,
          iron,
          metal,
        );
      }
      b.silhouette = false;
      for (let j = 0; j <= 10; j++) {
        b.box(
          s * (W / 2 + 0.129),
          peak + 0.531,
          (j / 10 - 0.5) * (D + 0.23),
          0.062,
          0.689,
          0.063,
          iron,
        );
        b.box(
          (j / 10 - 0.5) * (W + 0.226),
          peak + 0.53,
          s * (half + 0.133),
          0.062,
          0.69,
          0.061,
          iron,
        );
      }
      b.silhouette = true;
    }
  } else {
    for (const s of sides) {
      const run = half + over;
      const fall = peak - height(s * run),
        length = hypot(run, fall),
        angle = s * atan2(fall, run);
      // Translate along the normal so the outer skin hits the collision
      // plane exactly, including where both leaves meet at the ridge.
      b.box(
        0,
        peak - fall * 0.5 - 0.071 * cos(angle),
        s * run * 0.5 - 0.071 * sin(angle),
        W + over * 2,
        0.142,
        length + 0.006,
        color,
        cover,
        0,
        angle,
      );
      b.box(
        0,
        height(s * run) - 0.097,
        s * run,
        W + over * 2 + 0.075,
        0.174,
        0.149,
        timber,
      );
      for (const edge of sides) {
        b.box(
          edge * (W / 2 + over),
          peak - fall * 0.5 - 0.106,
          (s * run) / 2,
          0.13,
          0.243,
          length + 0.287,
          timber,
          paint,
          0,
          angle,
        );
        b.box(
          edge * (W / 2 + over + 0.063),
          peak - fall * 0.5 - 0.067,
          (s * run) / 2,
          0.04,
          0.056,
          length + 0.241,
          cream,
          paint,
          0,
          angle,
        );
      }
      b.silhouette = false;
      if (role === "hall" || role === "workshop") {
        // Standing seams follow the same plane on both leaves, including
        // the workshop's long single-pitch roof.
        const seams = Math.ceil(W / 0.742);
        for (let i = 1; i < seams; i++)
          b.box(
            (i / seams - 0.5) * (W + over * 2),
            peak - fall * 0.5 + 0.017,
            s * run * 0.5,
            0.038,
            0.056,
            length,
            0x596566,
            metal,
            0,
            angle,
          );
      } else if (role === "inn" || role === "villa") {
        // Iron snow guards run just below the projecting attic windows.
        const z = s * (run - over * 0.29);
        for (const y of [0.115, 0.253])
          b.box(
            0,
            height(z) + y,
            z,
            W + over * 1.637,
            0.043,
            0.055,
            iron,
            metal,
          );
        b.detail = true;
        for (let i = -6; i <= 6; i++)
          b.box(
            (i * (W + over * 1.378)) / 12,
            height(z) + 0.124,
            z,
            0.058,
            0.306,
            0.072,
            iron,
            metal,
          );
        b.detail = false;
      }
      for (let i = -5; i <= 5; i++) {
        b.box(
          i * W * 0.095,
          height(s * run) + fall * 0.209 - 0.195,
          s * run * 0.79,
          0.101,
          0.144,
          length * 0.434,
          timber,
          paint,
          0,
          angle,
        );
      }
      b.silhouette = true;
      const eave = height(s * half) - (role ? 0.074 : 0);
      if (eave > top + 0.13)
        b.box(
          0,
          (eave + top - 0.06) / 2,
          s * half,
          W,
          eave - top + 0.06,
          0.106,
          kind === 1 ? 0xffe8c9 : 0xcfa287,
          kind === 1 ? brick : plank,
        );
    }
    b.box(
      0,
      peak + 0.013,
      0,
      W + over * 2 + 0.28,
      0.069,
      0.154,
      snow ? 0xffffff : tiles ? 0x954230 : iron,
    );
    for (const s of sides) {
      b.face((s * W) / 2, 0, (s * PI) / 2);
      for (const edge of sides) {
        const eave = height(-edge * s * half);
        b.panel(
          edge < 0 ? -half : 0,
          edge < 0 ? 0 : half,
          top - 0.124,
          edge < 0 ? eave : peak,
          edge < 0 ? peak : eave,
          0.061,
          role === "farm" ? 0xbd6650 : kind === 0 ? 0xc68a5b : cream,
          kind === 0 ? plank : plaster,
        );
      }
      b.box(0, top + 0.073, 0.078, D + 0.19, 0.208, 0.186, timber);
      b.silhouette = false;
      if (peak > top + 1.41) {
        const rise = peak - top;
        for (let i = -3; i <= 3; i++) {
          const length = rise * (1 - Math.abs(i) * 0.228);
          b.box(
            i * D * 0.114,
            top + length * 0.5,
            0.144,
            0.123,
            length,
            0.141,
            timber,
          );
        }
        if (role === "farm") {
          for (const j of sides) {
            b.box(
              j * D * 0.162,
              top + rise * 0.296,
              0.204,
              Math.hypot(D * 0.303, rise * 0.523),
              0.118,
              0.094,
              cream,
              paint,
              -j * atan2(rise * 0.523, D * 0.303),
            );
          }
          attic(b, 0, top + rise * 0.477, 0.224, 1.146, 0.763, cream);
        } else if (kind === 0 && region !== 5) {
          attic(b, 0, top + 0.767, 0.217, 1.185, 1.042, cream);
          balcony(b, 0, top + 0.026, Math.min(3.41, D * 0.58), timber, false);
        } else if (kind === 2)
          clock(b, top + rise * 0.472, 0.231, Math.min(1.19, rise * 0.55));
      }
      b.silhouette = true;
    }
    if (!moon && kind !== 1) {
      for (const s of sides) {
        b.face(0, s * half, s > 0 ? 0 : PI);
        if (role === "farm") {
          if (s > 0)
            dormer(b, 0, top + 0.152, 3.713, timber, cover, color, true);
          continue;
        }
        if (role === "inn" || role === "villa") {
          const triple = index % 2 === 0;
          for (const j of sides)
            dormer(
              b,
              j * W * (triple ? 0.31 : 0.244),
              top + 0.246,
              triple ? 2.119 : 3.219,
              timber,
              cover,
              color,
            );
          if (triple) dormer(b, 0, top + 0.237, 3.349, timber, cover, color);
          continue;
        }
        if (s < 0 && shape % 2 === 0) continue;
        if (shape === 1 || shape === 3) {
          for (const j of sides)
            dormer(b, j * W * 0.283, top + 0.148, 1.635, timber, cover, color);
        } else
          dormer(
            b,
            0,
            top + 0.154,
            Math.min(W * 0.414, 3.54),
            timber,
            cover,
            color,
          );
      }
      b.face(0, 0, 0);
      if (role === "farm")
        vane(b, index % 2 ? W * 0.351 : -W * 0.351, peak, accent);
      else if (role === "inn" || role === "villa") {
        stack(b, (index % 2 ? 1 : -1) * W * 0.374, -0.416, peak + 0.155, kind);
        if (index % 2 === 0) stack(b, W * 0.379, -0.531, peak - 0.109, kind);
      } else if (shape !== 3)
        stack(
          b,
          index % 2 ? W * 0.409 : -W * 0.409,
          -half * 0.287,
          height(-half * 0.287),
          kind,
        );
    }
  }
  if (role === "workshop") {
    workshopRoof(b, h, height, index);
  } else if (role === "hall") {
    const x = shape % 2 === 0 ? 0 : (W / 2 - 1.125) * (index % 2 ? 1 : -1);
    tower(b, x, half - 0.636, height(half - 0.636), accent, shape, false, true);
    if (shape % 2 === 0) {
      b.face(0, 0, 0);
      for (const s of sides)
        stack(b, s * (W / 2 - 0.709), -half * 0.79, height(-half * 0.79), 1);
    }
  } else if (kind === 1 || moon) {
    const side = index % 2 ? -1 : 1;
    tower(
      b,
      side * (W * 0.5 - 0.51),
      -half * 0.716,
      height(-half * 0.716),
      accent,
      shape,
      moon,
    );
    if (kind === 1 && shape === 2 && !moon) {
      b.face(0, 0, 0);
      stack(b, -side * (W / 2 - 0.478), -half * 0.678, peak + 0.316, 1);
    }
  }
  b.silhouette = false;
}
