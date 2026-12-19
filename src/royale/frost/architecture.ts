import {
  cedar,
  light,
  metal,
  paint,
  roof,
  type Structure,
} from "../lodges/structure";
import { roofLayout } from "../roof";
import type { Shelter } from "../shelters";

const pine = 0x653824;
const iron = 0x252c39;
const brass = 0xc98b44;
const snow = 0xeff8ff;
const amber = 0xffb352;
const sides = [-1, 1];

function frameCorners(b: Structure, h: Shelter, accent: number) {
  const corner = h.width / 2 - 0.116;
  const mid = h.height / 2;
  for (const sign of sides) {
    const x = corner * sign;
    b.silhouette = true;
    b.box(x, mid, 0.123, 0.294, h.height, 0.297, accent, cedar);
    b.box(x, mid, 0.283, 0.116, h.height, 0.074, snow);
    b.silhouette = false;

    if (h.style === 0) {
      for (let i = 0; i < h.height - 0.83; i += 0.39)
        b.drum(x, i + 0.79, 0.246, 0.278, 0.268, pine, cedar, Math.PI / 2);
    } else {
      for (const y of [0.63, h.height - 0.29]) {
        b.box(x, y, 0.144, 0.364, 0.16, 0.41, iron, metal);
        b.box(x, y + 0.096, 0.144, 0.39, 0.062, 0.449, snow);
      }
    }
  }
}

function trimBay(b: Structure, h: Shelter, index: number, accent: number) {
  const level = h.loft?.height ?? h.height - 0.18;
  const width = h.width * 0.5;
  b.silhouette = true;
  b.box(0, level - 0.145, 0.225, h.width + 0.49, 0.34, 0.23, accent, cedar);
  b.box(0, level + 0.038, 0.247, h.width + 0.57, 0.084, 0.292, snow);
  b.silhouette = false;

  for (let i = -3; i <= 3; i++) {
    const x = (width * i) / 3.5;
    const glow = (i + index) % 2 === 0 ? amber : 0xffe6af;
    b.box(x, level - 0.129, 0.352, 0.15, 0.15, 0.052, glow, light, Math.PI / 4);
    b.detail = true;
    for (const s of sides)
      b.box(
        x + s * 0.193,
        level - 0.121,
        0.354,
        0.056,
        0.235,
        0.047,
        snow,
        paint,
        -s * 0.731,
      );
    b.detail = false;
  }
}

function carveSkis(b: Structure, height: number, front: number) {
  for (const s of sides) {
    b.box(
      0,
      height,
      front + s * 0.018,
      0.082,
      0.685,
      0.04,
      amber,
      light,
      -s * 0.64,
    );
    b.box(
      0.172 * s,
      height + 0.261,
      front + 0.036,
      0.132,
      0.096,
      0.041,
      snow,
      light,
      -s * 0.64,
    );
  }
}

function hangCrest(
  b: Structure,
  style: number,
  height: number,
  accent: number,
) {
  const z = [1.73, 1.46, 1.54][style];
  b.silhouette = true;
  b.drum(0, height, z, 0.984, 0.115, brass, metal, Math.PI / 2);
  b.drum(
    0,
    height,
    z + 0.071,
    0.877,
    0.047,
    style === 1 ? 0xa8212a : accent,
    paint,
    Math.PI / 2,
  );
  b.silhouette = false;

  const front = z + 0.103;
  if (style === 1) {
    b.box(0, height, front, 0.19, 0.64, 0.041, snow, light);
    b.box(0, height, front + 0.004, 0.64, 0.19, 0.041, snow, light);
    return;
  }
  if (style === 0) return carveSkis(b, height, front);

  for (let i = 0; i < 4; i++)
    b.box(
      0,
      height,
      front + i * 0.003,
      0.065,
      i % 2 ? 0.486 : 0.673,
      0.04,
      amber,
      light,
      (i * Math.PI) / 4,
    );
}

function coverPorch(b: Structure, h: Shelter, door: number, accent: number) {
  const span = door + 0.73;
  const y = h.height;
  b.silhouette = true;
  if (h.style === 0) {
    for (const s of sides)
      b.box(
        s * span * 0.25,
        y - 0.34 + span * 0.1145 + 0.106,
        0.666,
        span * 0.599,
        0.112,
        1.753,
        snow,
        paint,
        -s * 0.43,
      );
    b.box(0, y - 0.126, 1.542, 0.155, 0.171, 0.375, pine, cedar);
    hangCrest(b, 0, y - 0.124, accent);
    return;
  }

  const station = h.style === 1;
  const edge = station ? y - 0.283 : y - 0.771;
  const width = span + (station ? 0.65 : 0.082);
  b.box(
    0,
    station ? y - 0.089 : y - 0.515,
    0.667,
    width,
    0.129,
    station ? 1.416 : 1.55,
    snow,
    paint,
    0,
    station ? 0.135 : 0.269,
  );
  b.box(0, edge, 1.408, width, 0.112, 0.128, pine, cedar);
  hangCrest(b, h.style, Math.max(3.15, edge - 0.092), accent);
}

function drapeSnow(b: Structure, h: Shelter, index: number, side: number) {
  const { height, half, peak } = roofLayout(2, h, index);
  const flat = height(half) === height(-half) && peak === height(half);
  const over = flat ? 0.18 : h.style === 0 ? 0.735 : 0.492;
  const y = height(side * (half + over));
  const lip = flat ? y + 0.91 : y + 0.003;
  const z = flat ? 0.116 : over;
  const span = h.width + 2 * over;
  b.silhouette = true;
  b.box(0, lip, z, span + 0.16, 0.118, 0.24, snow);
  b.silhouette = false;

  for (const sign of sides) {
    const count = Math.floor(span * 0.97);
    for (let i = 0; i < count; i++) {
      const x = sign * (span * 0.49 - i * 0.218);
      const drop = 0.15 + 0.47 * Math.sin(index * 19 + i * 2.82 + sign) ** 4;
      b.oval(
        x,
        lip - 0.035,
        z + 0.042,
        0.398,
        0.156 + drop * 0.187,
        0.243,
        snow,
      );

      b.detail = true;
      b.box(
        x,
        lip - drop * 0.46,
        z + 0.077,
        0.045,
        drop,
        0.055,
        0xb7e2fc,
        paint,
        sign * 0.028,
      );
      b.detail = false;
    }
  }
}

export function decorateLodge(
  b: Structure,
  h: Shelter,
  index: number,
  accent: number,
) {
  const door = h.width - 2 * h.walls[1].w;
  const timber = [0x944033, 0x23505b, 0xc08648, 0x505675][index % 4];
  for (const side of sides) {
    b.face(0, (side * h.depth) / 2, side > 0 ? 0 : Math.PI);
    b.section = side > 0 ? 3 : 4;
    frameCorners(b, h, timber);
    trimBay(b, h, index, timber);
    b.section = roof;
    coverPorch(b, h, door, accent);
    drapeSnow(b, h, index, side);
  }
  b.face(0, 0, 0);
}
