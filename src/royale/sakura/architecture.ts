import {
  Structure,
  light,
  metal,
  paint,
  roof,
  slate,
} from "../lodges/structure";
import { getSoundSign } from "../lodges/prints";
import { roofLayout } from "../roof";
import type { Shelter } from "../shelters";

const ink = 0x262233,
  cedar = 0x56291f,
  gold = 0xe6ac54;

function hangLantern(b: Structure, x: number, y: number, paper: number) {
  b.drum(x, y + 0.42, 0.71, 0.034, 0.42, ink);
  b.drum(x, y, 0.71, 0.39, 0.56, paper, light);

  b.detail = true;
  for (const s of [-1, 1]) {
    b.drum(x, y + s * 0.298, 0.71, 0.29, 0.068, ink);
    b.drum(x, y + s * 0.24, 0.71, 0.405, 0.029, gold);
    b.drum(x, y + s * 0.115, 0.71, 0.397, 0.014, cedar);
  }
  b.detail = false;
}

function addShopBay(
  b: Structure,
  width: number,
  accent: number,
  variant: number,
) {
  b.silhouette = true;
  b.box(0, 3.32, 0.42, width, 0.135, 1.08, 0x69717d, slate, 0, 0.26);
  b.box(0, 3.14, 0.92, width, 0.136, 0.105, cedar);
  b.silhouette = false;

  const panel = (width - 0.94) / 4;
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * panel;
    b.box(x, 2.966, 0.88, panel - 0.019, 0.31, 0.03, accent);
    b.box(x, 2.854, 0.901, panel - 0.033, 0.019, 0.016, gold);
  }

  hangLantern(
    b,
    (variant === 1 ? -1 : 1) * (width / 2 - 0.31),
    2.57,
    variant === 2 ? 0xffdda2 : 0xff4b22,
  );

  b.detail = true;
  for (let i = -6; i <= 6; i++) {
    const x = (i * width) / 14;
    b.box(x, 3.397, 0.42, 0.068, 0.071, 1.1, ink, paint, 0, 0.26);
    b.box(x, 0.93, 0.205, 0.048, 0.54, 0.088, cedar);
  }
  b.detail = false;
}

function hangShopSign(b: Structure, index: number) {
  b.box(0, 3.26, 0.37, 2.86, 0.13, 1.02, ink, slate, 0, 0.24);
  b.box(0, 3.026, 0.918, 2.44, 0.59, 0.096, cedar);
  b.box(0, 3.025, 0.978, 2.33, 0.514, 0.037, 0xffffff, getSoundSign(index));

  b.detail = true;
  for (const side of [-1, 1]) {
    b.box(side * 1.04, 3.09, 0.49, 0.056, 0.104, 0.85, cedar);
    b.drum(side * 1.074, 3.025, 1.004, 0.044, 0.024, gold, metal, Math.PI / 2);
  }
  b.detail = false;
}

function addEaves(b: Structure, width: number, y: number, variant: number) {
  const half = width / 2 + 0.63;
  b.silhouette = true;
  b.box(0, y - 0.09, 0.52, half * 2, 0.18, 0.39, ink);
  for (const side of [-1, 1]) {
    const rise = 0.22 + variant * 0.08;
    b.box(
      side * (half - 0.48),
      y - 0.09 + rise * 0.5,
      0.535,
      1.23,
      0.205,
      0.41,
      ink,
      paint,
      side * rise,
    );

    b.box(
      side * (half - 0.48),
      y - 0.17 + rise * 0.5,
      0.754,
      1.23,
      0.042,
      0.041,
      gold,
      metal,
      side * rise,
    );
    b.drum(side * (half + 0.07), y + rise, 0.56, 0.163, 0.215, gold);
  }

  b.silhouette = false;
  for (let i = -9; i <= 9; i++)
    b.box((i * (half - 1)) / 9, y - 0.207, 0.51, 0.092, 0.102, 0.382, cedar);
}

export function decorateLodge(
  b: Structure,
  h: Shelter,
  index: number,
  accent: number,
) {
  const layout = roofLayout(4, h, index);
  const variant = index % 3;
  b.detail = false;
  for (const side of [-1, 1]) {
    const yaw = side > 0 ? 0 : Math.PI;
    b.section = roof;
    b.face(0, side * layout.half, yaw);
    addEaves(b, h.width, layout.height(side * (layout.half + 0.5)), variant);

    b.section = side > 0 ? 3 : 4;
    hangShopSign(b, index);
    for (const wall of h.walls) {
      if (side * wall.z <= 0) continue;
      b.face(wall.x, wall.z, yaw);
      addShopBay(b, wall.w, accent, variant);
    }
  }
  b.section = roof;
  b.face(0, 0, 0);
}
