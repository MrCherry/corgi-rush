import {
  type Structure,
  metal,
  paint,
  plaster,
  cedar,
} from "../lodges/structure";
import { getShopSign } from "../lodges/prints";
import type { Shelter } from "../shelters";

const linen = 0xfff2d5;
const iron = 0x254652;
const brass = 0xc98e45;
const coral = 0xd94e34;
const sides = [-1, 1];

function hangSunshade(
  b: Structure,
  x: number,
  width: number,
  tint: number,
  y = 3.08,
) {
  const panel = width / 9;
  b.silhouette = true;
  for (let i = -4; i <= 4; i++) {
    const center = x + panel * i;
    const stripe = i % 2 ? linen : tint;
    b.box(center, y, 0.68, panel, 0.052, 1.49, stripe, paint, 0, 0.35);
    b.box(center, y - 0.33, 1.367, panel, 0.186, 0.049, stripe);

    b.detail = true;
    for (let j = -2; j <= 2; j++) {
      const drop = 0.132 - 0.024 * j * j;
      b.box(
        center + j * panel * 0.2,
        y - 0.421 - drop * 0.5,
        1.367,
        panel * 0.2,
        drop,
        0.049,
        stripe,
      );
    }
    b.detail = false;
  }

  b.silhouette = false;
  for (const sign of sides) {
    const edge = x + sign * (width / 2 - 0.09);
    b.box(edge, y - 0.394, 0.702, 0.043, 0.048, 1.351, iron, metal, 0, -0.147);
  }
}

function hangBuoy(b: Structure, x: number, y: number, z: number) {
  b.ring(x, y, z, 0.886, coral);
  for (const side of sides) {
    b.box(x + side * 0.39, y, z, 0.115, 0.149, 0.115, linen);
    b.box(x, y + side * 0.39, z, 0.15, 0.117, 0.115, linen);
  }
}

function plantBougainvillea(
  b: Structure,
  x: number,
  y: number,
  accent: number,
) {
  b.box(x, y, 1.286, 1.36, 0.29, 0.272, accent, cedar);
  b.box(x, y + 0.14, 1.289, 1.391, 0.052, 0.302, linen);
  b.detail = true;
  for (let i = -4; i <= 4; i++) {
    const at = x + i * 0.145;
    const rise = 0.18 + 0.071 * Math.cos(i * 3.7);
    b.oval(at, y + rise, 1.419, 0.352, 0.286, 0.3, i % 2 ? 0x5c7624 : 0x38734a);
    b.oval(
      at,
      y + rise - 0.021,
      1.552,
      0.177,
      0.208,
      0.151,
      i % 3 ? 0xde4778 : 0xa62b64,
      i * 1.7,
    );
  }
  b.detail = false;
}

function buildTerrace(b: Structure, h: Shelter, accent: number, floor: number) {
  const span = h.width - 1.38;
  const rail = h.style === 0 ? accent : iron;
  b.silhouette = true;
  b.box(0, floor, 0.568, span, 0.195, 1.278, linen, plaster);
  b.box(0, floor - 0.087, 1.158, span + 0.12, 0.14, 0.21, accent);
  b.box(0, floor + 0.987, 1.091, span + 0.055, 0.106, 0.12, rail, metal);
  b.silhouette = false;
  b.box(0, floor + 0.245, 1.091, span, 0.078, 0.074, rail, metal);

  const sections = Math.ceil(span / 0.27);
  for (let i = 0; i <= sections; i++) {
    const x = (span - 0.137) * (i / sections - 0.5);
    const thick = i === 0 || i === sections || i % 5 === 0;
    const size = thick ? 0.112 : 0.046;
    b.box(x, floor + 0.54, 1.091, size, 0.885, size, rail, metal);
    if (thick) b.drum(x, floor + 1.055, 1.091, 0.124, 0.071, brass);
  }

  for (const sign of sides) {
    b.box(
      sign * (span / 2 - 0.065),
      floor + 0.984,
      0.574,
      0.117,
      0.103,
      1.024,
      rail,
      metal,
    );
    b.box(
      sign * (span / 2 - 0.243),
      floor - 0.423,
      0.549,
      0.146,
      0.124,
      1.122,
      accent,
      cedar,
      0,
      -0.676,
    );
    plantBougainvillea(b, sign * span * 0.32, floor + 0.48, accent);
  }
  if (h.style === 1) hangBuoy(b, 0, floor + 0.552, 1.222);
}

function buildLoggia(b: Structure, span: number, y: number, accent: number) {
  b.silhouette = true;
  b.box(0, y, 0.824, span, 0.2, 1.735, linen, plaster);
  b.box(0, y - 0.103, 1.625, span + 0.15, 0.156, 0.175, accent);
  b.silhouette = false;
  const posts = span >= 9 ? 4 : 2;
  for (let i = 0; i <= posts; i++) {
    const x = (i / posts - 0.5) * (span - 0.296);
    b.box(x, y - 0.355, 0.661, 0.092, 0.106, 1.446, iron, metal, 0, -0.411);
    b.box(x, y - 0.187, 0.094, 0.145, 0.945, 0.186, accent);
  }
  hangBuoy(b, 0, y - 0.527, 1.758);
  for (const sign of sides)
    b.box(sign * 0.244, y - 0.239, 1.702, 0.045, 0.28, 0.038, brass, metal);
}

function hangShopSign(b: Structure, h: Shelter, index: number) {
  const y = 2.83;
  const z = h.loft ? 1.334 : h.style === 0 ? 0.298 : 1.518;
  b.box(0, y, z, 2.38, 0.568, 0.091, iron, metal);
  b.box(0, y, z + 0.055, 2.31, 0.506, 0.031, 0xffffff, getShopSign(index));
  b.detail = true;
  for (const sign of sides) {
    b.box(sign * 0.96, y + 0.148, z * 0.5, 0.056, 0.073, z, brass, metal);
    b.drum(sign * 1.065, y, z + 0.074, 0.046, 0.026, brass, metal, Math.PI / 2);
  }
  b.detail = false;
}

function trimFront(b: Structure, h: Shelter, index: number, accent: number) {
  const tint = index % 4 === 1 ? coral : accent;
  hangShopSign(b, h, index);
  if (h.loft) {
    if (index % 3 !== 2)
      for (const side of sides)
        hangSunshade(
          b,
          side * h.width * 0.25,
          h.width * 0.44,
          tint,
          h.height - 0.49,
        );
    buildTerrace(b, h, accent, h.loft.height + 0.076);
    return;
  }

  const front = h.walls.find((w) => w.z > 0)!;
  for (const sign of sides) {
    const x = sign * Math.abs(front.x);
    if (h.style === 1) hangBuoy(b, x, 0.67, 0.334);
    else hangSunshade(b, x, front.w - 0.34, tint);
  }
}

export function decorateLodge(
  b: Structure,
  h: Shelter,
  index: number,
  accent: number,
) {
  b.detail = false;
  b.silhouette = false;
  for (const sign of sides) {
    b.section = sign > 0 ? 3 : 4;
    b.face(0, (sign * h.depth) / 2, sign > 0 ? 0 : Math.PI);
    trimFront(b, h, index, accent);
    b.section = sign > 0 ? 1 : 2;
    b.face((sign * h.width) / 2, 0, (sign * Math.PI) / 2);
    if (h.style === 1)
      buildLoggia(b, h.depth - 0.314, h.height - 0.303, accent);
    else if (h.loft) {
      for (const side of sides)
        hangSunshade(b, side * h.depth * 0.284, 2.72, accent);
    }
    b.box(0, 0.587, 0.067, h.depth - 0.47, 0.116, 0.186, accent);
  }
}
