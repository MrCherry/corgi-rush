import { light, metal, type Structure } from "../lodges/structure";
import type { Shelter } from "../shelters";

const ceramic = 0xeaf0f6,
  seal = 0x293449;

function fitJamb(b: Structure, x: number, height: number, accent: number) {
  b.silhouette = true;
  b.drum(x, height / 2, 0.218, 0.32, height, ceramic);
  for (const y of [0.41, height - 0.42]) {
    b.drum(x, y, 0.218, 0.38, 0.48, accent);
    b.drum(x, y, 0.218, 0.392, 0.12, seal);
  }
  b.silhouette = false;
  b.box(x, 1.66, 0.384, 0.16, 0.87, 0.072, seal, metal);
  b.box(x, 1.73, 0.429, 0.08, 0.59, 0.024, 0x68ecff, light);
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
    b.face(
      wall.x,
      wall.z,
      front ? (sign > 0 ? 0 : Math.PI) : (sign * Math.PI) / 2,
    );
    if (front) {
      const inward = -sign * Math.sign(wall.x);
      fitJamb(b, inward * (wall.w / 2 - 0.22), h.height, accent);
    } else {
      fitCoolingBank(b, index % 3, accent);
      for (const s of [-1, 1])
        fitJamb(b, s * (wall.d / 2 - 0.23), h.height, accent);
    }
  }
}
