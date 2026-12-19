import { light, metal, type Structure } from "../lodges/structure";
import type { Shelter } from "../shelters";

const ceramic = 0xeaf0f6,
  seal = 0x293449,
  guide = 0x68ecff;

function fitJamb(b: Structure, x: number, height: number, accent: number) {
  b.silhouette = true;
  b.drum(x, height / 2, 0.218, 0.32, height, ceramic);
  for (const y of [0.41, height - 0.42]) {
    b.drum(x, y, 0.218, 0.38, 0.48, accent);
    b.drum(x, y, 0.218, 0.392, 0.12, seal);
  }
  b.silhouette = false;
  b.box(x, 1.66, 0.384, 0.16, 0.87, 0.072, seal, metal);
  b.box(x, 1.73, 0.429, 0.08, 0.59, 0.024, guide, light);
}

function fitLockPanel(b: Structure, x: number, side: number) {
  b.box(x, 0.53, 0.518, 0.37, 0.84, 0.09, seal, metal);
  b.box(x, 1.86, 0.522, 0.19, 1.38, 0.08, seal, metal);
  b.box(x, 1.86, 0.569, 0.083, 1.18, 0.03, guide, light);

  b.detail = true;
  for (let i = 0; i < 4; i++)
    b.box(
      x,
      0.265 + 0.172 * i,
      0.573,
      0.355,
      0.09,
      0.024,
      0xffb324,
      metal,
      side * 0.46,
    );
  b.detail = false;
}

function fitLockFrame(b: Structure, half: number, accent: number, h: Shelter) {
  b.silhouette = true;
  if (!h.loft) {
    const gap = h.height - 3.42;
    b.box(0, 3.42 + gap / 2, -0.14, 2 * half, gap, 0.28, ceramic, metal);
    b.box(0, h.height - 0.15, 0.04, 2 * half, 0.3, 0.12, accent, metal);
  }

  b.box(0, 3.2, 0.19, 2 * half + 0.88, 0.44, 0.45, seal, metal);
  b.box(0, 3.23, 0.441, 2 * half - 0.49, 0.32, 0.18, ceramic, metal);
  for (const side of [-1, 1]) {
    const x = side * (half + 0.22);
    b.box(x, 1.48, 0.19, 0.44, 3, 0.45, seal, metal);
    b.box(x, 1.33, 0.435, 0.34, 2.62, 0.13, ceramic, metal);
    b.box(x, 1.04, 0.465, 0.42, 0.15, 0.18, accent, metal);

    const bevel = side * (half - 0.07);
    const roll = (-side * Math.PI) / 4;
    b.box(bevel, 2.9, 0.255, 0.94, 0.39, 0.48, seal, metal, roll);
    b.box(bevel, 2.9, 0.498, 0.88, 0.3, 0.09, accent, metal, roll);
  }
  b.silhouette = false;
}

const digits = [
  "abcdef",
  "bc",
  "abged",
  "abgcd",
  "fgbc",
  "afgcd",
  "afgecd",
  "abc",
  "abcdefg",
  "abcdfg",
];
const segments = [
  ["a", 0, 0.155],
  ["b", 0.084, 0.078],
  ["c", 0.084, -0.078],
  ["d", 0, -0.155],
  ["e", -0.084, -0.078],
  ["f", -0.084, 0.078],
  ["g", 0, 0],
] as const;

function lightModuleNumber(b: Structure, number: number) {
  b.box(0, 3.225, 0.57, 1.336, 0.477, 0.136, seal, metal);
  for (const s of [-1, 1]) {
    b.box(s * 0.458, 3.224, 0.647, 0.261, 0.048, 0.03, guide, light);
    const digit = digits[s < 0 ? Math.floor(number / 10) : number % 10];
    for (const [name, x, y] of segments) {
      if (!digit.includes(name)) continue;
      b.box(
        s * 0.142 + x,
        3.224 + y,
        0.647,
        x ? 0.034 : 0.144,
        x ? 0.123 : 0.032,
        0.031,
        0xd8f7ff,
        light,
      );
    }
  }
}

function fitShutters(
  b: Structure,
  center: number,
  width: number,
  accent: number,
) {
  const panel = Math.min(width - 0.88, 2.52);
  b.silhouette = true;
  b.box(center, 0.845, 0.084, panel, 0.425, 0.153, 0x8999ab, metal);
  b.box(
    center,
    2.84,
    0.222,
    panel + 0.25,
    0.173,
    0.518,
    ceramic,
    metal,
    0,
    0.24,
  );
  b.silhouette = false;
  b.box(center, 2.76, 0.483, panel + 0.25, 0.094, 0.069, accent, metal);
  b.box(center, 2.739, 0.501, panel * 0.59, 0.043, 0.058, 0xffbb60, light);

  b.detail = true;
  for (let i = 0; i < 3; i++) {
    b.box(
      center,
      0.74 + 0.097 * i,
      0.179,
      panel - 0.22,
      0.049,
      0.043,
      seal,
      metal,
    );
  }
  for (const s of [-1, 1]) {
    const x = center + s * (panel / 2 - 0.078);
    b.box(x, 0.83, 0.174, 0.078, 0.316, 0.057, accent, metal);
    b.box(x, 2.873, 0.204, 0.097, 0.23, 0.391, accent, metal, 0, 0.24);
  }
  b.detail = false;
}

function fitAirlock(
  b: Structure,
  half: number,
  accent: number,
  h: Shelter,
  index: number,
) {
  fitLockFrame(b, half, accent, h);
  lightModuleNumber(b, index + 1);
  b.box(0, 0.017, 0.25, 2 * half, 0.052, 0.59, seal, metal);

  for (const side of [-1, 1]) {
    fitLockPanel(b, side * (half + 0.22), side);
    b.box(side * (half - 0.38), 0.05, 0.43, 0.57, 0.019, 0.06, guide, light);
    b.detail = true;
    for (let i = 0; i < 4; i++)
      b.box(
        side * (0.734 + 0.09 * i),
        3.23,
        0.536,
        0.046,
        0.195,
        0.02,
        seal,
        metal,
        side * 0.33,
      );
    b.detail = false;
  }
}

function fitCoolingBank(b: Structure, variant: number, accent: number) {
  b.silhouette = true;
  b.box(0, 1.91, 0.23, 1.42, 2.38, 0.21, seal, metal);
  if (variant === 0) {
    for (const s of [-1, 1]) {
      b.drum(s * 0.32, 1.91, 0.37, 0.46, 1.67, ceramic);
      for (const y of [1.32, 2.48])
        b.drum(s * 0.32, y, 0.37, 0.48, 0.13, accent);
    }
  } else if (variant === 1) {
    for (const y of [1.4, 2.43]) {
      b.drum(0, y, 0.34, 0.93, 0.19, accent, metal, Math.PI / 2);
      b.ring(0, y, 0.45, 0.8, ceramic);
      b.drum(0, y, 0.45, 0.56, 0.08, seal, metal, Math.PI / 2);
    }
  } else {
    for (let i = 0; i < 8; i++)
      b.box(
        0,
        1.07 + i * 0.24,
        0.41,
        1.21,
        0.12,
        0.27,
        ceramic,
        metal,
        0,
        0.39,
      );
  }
  b.silhouette = false;
  b.detail = true;
  for (let i = 0; i < 5; i++)
    b.box(
      i * 0.14 - 0.28,
      0.83,
      0.35,
      0.09,
      0.07,
      0.04,
      i === variant ? 0xff8226 : 0x72ffff,
      light,
    );
  b.detail = false;
}

export function decorateLodge(
  b: Structure,
  h: Shelter,
  index: number,
  accent: number,
) {
  b.detail = false;
  for (const wall of h.walls) {
    const front = wall.w > wall.d;
    const sign = Math.sign(front ? wall.z : wall.x);
    b.section = front ? (sign > 0 ? 3 : 4) : sign > 0 ? 1 : 2;
    if (front) {
      if (wall.x < 0) continue;
      b.face(0, (sign * h.depth) / 2, sign > 0 ? 0 : Math.PI);
      fitAirlock(b, wall.x - wall.w / 2, accent, h, index);
      for (const side of [-1, 1]) fitShutters(b, side * wall.x, wall.w, accent);
      continue;
    }

    b.face(wall.x, wall.z, (sign * Math.PI) / 2);
    fitCoolingBank(b, index % 3, accent);
    for (const s of [-1, 1])
      fitJamb(b, s * (wall.d / 2 - 0.23), h.height, accent);
  }
}
