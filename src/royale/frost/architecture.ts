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

function rackSkis(b: Structure, h: Shelter, index: number) {
  const x = (index % 2 ? 1 : -1) * (h.width * 0.5 - 0.72);
  const enamel = [0xba2531, 0x208fa1, 0xea7430, 0x36538a][index % 4];
  const height = 1.74 + 0.19 * Math.cos(index * 1.72) ** 2;
  b.box(x, 0.076, 0.25, 0.72, 0.155, 0.42, pine, cedar);
  b.box(x, 1.31, 0.164, 0.69, 0.14, 0.313, pine, cedar);
  for (const sign of sides) {
    const u = x + sign * 0.116;
    b.box(u, height * 0.5, 0.373, 0.148, height, 0.048, enamel);
    b.box(u, height + 0.029, 0.407, 0.148, 0.154, 0.04, enamel, paint, 0, 0.62);
    b.oval(u, height + 0.106, 0.462, 0.146, 0.138, 0.049, enamel);

    b.detail = true;
    for (const side of sides) {
      b.box(u + side * 0.067, height * 0.5, 0.399, 0.012, height, 0.01, snow);
      const binding = height * 0.45 + side * 0.166;
      b.box(u, binding, 0.433, 0.12, 0.143, 0.097, iron, metal);
      b.box(u, binding, 0.489, 0.086, 0.084, 0.022, brass, metal);
    }
    const label = height - 0.207;
    b.box(u, label, 0.404, 0.131, 0.17, 0.011, snow, paint, sign * 0.204);
    b.box(u, label, 0.411, 0.13, 0.085, 0.011, enamel, paint, sign * 0.204);
    b.box(x + sign * 0.216, 1.31, 0.37, 0.056, 0.072, 0.195, iron, metal);
    b.detail = false;
  }
}

function settleDrifts(b: Structure, h: Shelter, index: number, side: number) {
  const length = h.walls[1].w;
  const edge = h.width / 2;
  for (const sign of sides) {
    for (let i = 0; i < 4; i++) {
      const x = sign * (edge - 0.198 - (i * (length - 0.96)) / 4);
      const depth =
        0.47 + 0.17 * Math.sin(1.71 * index + i * 2.83 + sign + side);
      b.oval(x, -0.047, 0.064, length * 0.49, depth, 0.89, snow);
    }
  }
}

function dressUpperWindows(
  b: Structure,
  h: Shelter,
  index: number,
  side: number,
  span: number,
) {
  if (!h.loft) return;
  const wide = h.style === 1;
  const width = wide ? 1.76 : 1.26;
  const high = wide ? 1.38 : 1.26;
  const y = (h.height + h.loft.height) * 0.5;
  for (let i = 0; i < 4; i++) {
    const x = ((i - 1.5) * span) / 4;
    b.box(x, y - high * 0.5 - 0.017, 0.267, width + 0.32, 0.105, 0.253, snow);
    if ((index + side + i) % 3 !== 0) continue;
    b.silhouette = true;
    const tint = i % 2 ? 0xef9961 : 0xffba70;
    b.box(x, y + 0.153, 0.092, width, high - 0.306, 0.024, tint, light);
    b.silhouette = false;
    b.box(x, y - high * 0.5 + 0.306, 0.098, width, 0.042, 0.053, pine, cedar);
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
    settleDrifts(b, h, index, side);
    if (side > 0) rackSkis(b, h, index);
    dressUpperWindows(b, h, index, side, h.width);
    b.section = roof;
    coverPorch(b, h, door, accent);
    drapeSnow(b, h, index, side);

    b.face(side * h.width * 0.5, 0, (side * Math.PI) / 2);
    b.section = side > 0 ? 1 : 2;
    dressUpperWindows(b, h, index + 1, side, h.depth);
    if (!h.loft) continue;
    const y = h.loft.height;
    b.box(0, y, 0.177, h.depth + 0.29, 0.261, 0.24, timber, cedar);
    b.box(0, y + 0.158, 0.198, h.depth + 0.39, 0.079, 0.335, snow);
  }
  b.face(0, 0, 0);
}
