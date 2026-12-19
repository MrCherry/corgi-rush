import type { Tower } from "../roof";
import {
  type Structure,
  glass,
  light,
  metal,
  paint,
  plank,
  plaster,
  sheet,
} from "./structure";

const wrought = 0x303743;
const brass = 0xc98b4b;
const ink = 0x293039;

function waterTank(b: Structure, { base, top, radius, rise }: Tower) {
  const diameter = radius * 2;
  const bottom = top - 1.17;
  const rim = top + rise * 0.26;
  const height = rim - bottom;
  b.box(
    0,
    bottom - 0.08,
    0,
    diameter + 0.27,
    0.16,
    diameter + 0.27,
    0x673c21,
    plank,
  );

  b.drum(0, bottom + height / 2, 0, diameter, height, 0xc58954, plank);
  b.cone(
    0,
    (top + rise + rim) / 2,
    0,
    diameter + 0.25,
    top + rise - rim,
    0x8a5e48,
    sheet,
  );
  b.drum(0, top + rise + 0.124, 0, 0.158, 0.347, wrought);

  for (const band of [0.07, 0.35, 0.65, 0.93])
    b.drum(0, bottom + band * height, 0, diameter + 0.055, 0.064, wrought);

  const post = radius * 0.82;
  const length = bottom - base + 0.65;
  const middle = bottom - length * 0.5;
  const diagonal = Math.hypot(length, 2 * post);
  const slope = Math.atan2(length, 2 * post);

  for (const side of [-1, 1]) {
    for (const end of [-1, 1])
      b.box(
        side * post,
        middle,
        end * post,
        0.14,
        length,
        0.14,
        0x633825,
        plank,
      );

    b.box(
      0,
      middle,
      side * post,
      diagonal,
      0.1,
      0.09,
      wrought,
      metal,
      side * slope,
    );

    b.box(
      side * post,
      middle,
      0,
      0.09,
      0.1,
      diagonal,
      wrought,
      metal,
      0,
      side * slope,
    );
  }
  b.drum(-post, middle, 0, 0.15, length, wrought);
}

function lantern(b: Structure, tower: Tower, coast: boolean, accent: number) {
  const { x, z, radius, base, top, rise } = tower;
  const size = radius * 2;
  const sill = top - 0.98;
  const width = size + 0.2;
  const frame = coast ? accent : 0x4a221c;
  b.box(
    0,
    (sill + base) / 2 - 0.34,
    0,
    size,
    sill - base + 0.68,
    size,
    0xfff0d7,
    plaster,
  );
  b.box(0, sill, 0, width, 0.15, width, frame);

  b.box(
    0,
    top - 0.495,
    0,
    size - 0.16,
    0.91,
    size - 0.16,
    coast ? 0x85d4d7 : 0xffbd66,
    coast ? glass : light,
  );

  for (let side = 0; side < 4; side++) {
    b.face(x, z, (side * Math.PI) / 2);
    b.box(radius - 0.076, top - 0.47, radius - 0.076, 0.14, 1, 0.14, frame);
    for (const bar of [-1, 0, 1])
      b.box(
        bar * radius * 0.46,
        top - 0.49,
        radius - 0.047,
        0.04,
        0.94,
        0.057,
        frame,
      );
    b.box(0, top - 0.34, radius - 0.05, size, 0.047, 0.055, frame);

    if (!coast) {
      for (const edge of [-1, 1])
        b.box(
          edge * radius,
          top + 0.119,
          radius + 0.28,
          0.66,
          0.148,
          0.17,
          ink,
          paint,
          edge * 0.34,
        );
    }
  }

  b.face(x, z, 0);
  const cap = size + (coast ? 0.35 : 0.79);
  b.box(0, top, 0, cap, 0.16, cap, coast ? 0xf6e6c6 : ink);
  if (coast) {
    b.oval(0, top, 0, cap, rise * 1.69, cap, 0x447e86);
  } else {
    b.cone(0, top + rise * 0.25, 0, cap * 1.29, rise * 0.54, ink);
    b.cone(0, top + rise * 0.6, 0, cap * 0.92, rise * 0.56, ink);
    b.drum(0, top + rise * 0.36, 0, cap * 0.93, 0.076, brass);
  }
  b.drum(0, top + rise, 0, 0.067, rise * 0.44 + 0.31, brass);
  b.oval(0, top + rise + 0.067, 0, 0.223, 0.249, 0.223, brass);
}

function relay(
  b: Structure,
  { x, z, top, base, radius }: Tower,
  accent: number,
) {
  const size = 2 * radius;
  b.box(
    0,
    (top + base) / 2 - 0.2,
    0,
    size,
    top - base + 0.4,
    size,
    0xb5c6cf,
    sheet,
  );
  b.box(0, top - 0.12, 0, size + 0.074, 0.24, size + 0.074, accent, metal);
  b.drum(0, top + 0.513, 0, 0.073, 1.05, wrought);
  b.drum(0, top + 1.04, 0, 0.141, 0.184, 0xff3820, light);

  for (let side = 0; side < 4; side++) {
    b.face(x, z, (side * Math.PI) / 2);
    b.box(0, top - 0.82, radius, size * 0.78, 0.94, 0.086, ink, metal);
    b.box(
      0,
      top - 0.428,
      radius + 0.055,
      size * 0.66,
      0.046,
      0.037,
      0x65dffc,
      light,
    );

    b.silhouette = false;
    for (let i = 0; i < 6; i++)
      b.box(
        0,
        top - 0.586 - i * 0.119,
        radius + 0.068,
        size * 0.71,
        0.048,
        0.16,
        0x556370,
        metal,
        0,
        0.37,
      );
    b.silhouette = true;
  }
}

export function regionalTower(
  b: Structure,
  tower: Tower,
  region: number,
  accent: number,
) {
  b.silhouette = true;
  b.face(tower.x, tower.z, 0);
  if (region === 3) waterTank(b, tower);
  else if (region === 5) relay(b, tower, accent);
  else lantern(b, tower, region === 1, accent);
  b.silhouette = false;
}
