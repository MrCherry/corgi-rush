import {
  cedar,
  light,
  metal,
  paint,
  plank,
  roof,
  sheet,
  Structure,
} from "../lodges/structure";
import { roofLayout } from "../roof";
import type { Shelter } from "../shelters";

const walnut = 0x502e20;
const cotton = 0xffe6ae;
const bronze = 0xb77839;
const iron = 0x453731;
const sides = [-1, 1];
const shops = [
  "SALOON",
  "BANK",
  "RANCH",
  "HOTEL",
  "ASSAY",
  "POST",
  "MINE",
  "JAIL",
];

const letters: Record<string, number[][]> = {
  A: [
    [0, 0, 2, 6, 4, 0],
    [1, 2, 3, 2],
  ],
  B: [
    [0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3],
    [3, 3, 4, 2, 4, 1, 3, 0, 0, 0],
  ],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]],
  E: [
    [4, 0, 0, 0, 0, 6, 4, 6],
    [0, 3, 3, 3],
  ],
  H: [
    [0, 0, 0, 6],
    [0, 3, 4, 3],
    [4, 0, 4, 6],
  ],
  I: [
    [0, 0, 4, 0],
    [2, 0, 2, 6],
    [0, 6, 4, 6],
  ],
  J: [[0, 1, 1, 0, 3, 0, 4, 1, 4, 6, 1, 6]],
  K: [
    [0, 0, 0, 6],
    [0, 2, 4, 6],
    [1, 3, 4, 0],
  ],
  L: [[0, 6, 0, 0, 4, 0]],
  M: [[0, 0, 0, 6, 2, 3, 4, 6, 4, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0, 0, 1]],
  P: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3]],
  R: [
    [0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3],
    [1, 3, 4, 0],
  ],
  S: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3, 3, 3, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]],
  T: [
    [0, 6, 4, 6],
    [2, 0, 2, 6],
  ],
  Y: [
    [0, 6, 2, 3, 4, 6],
    [2, 3, 2, 0],
  ],
};

function drawLetter(
  b: Structure,
  strokes: number[][],
  x: number,
  y: number,
  unit: number,
) {
  for (const stroke of strokes) {
    for (let k = 2; k < stroke.length; k += 2) {
      const dx = stroke[k] - stroke[k - 2];
      const dy = stroke[k + 1] - stroke[k - 1];
      const left = stroke[k] - dx / 2 - 2;
      const up = stroke[k + 1] - dy / 2 - 3;
      b.box(
        x + left * unit,
        y + up * unit,
        0.172 + k * 0.0006,
        unit * (Math.hypot(dx, dy) + 0.6),
        unit * 0.91,
        0.032,
        cotton,
        paint,
        Math.atan2(dy, dx),
      );
    }
  }
}

function paintSign(
  b: Structure,
  word: string,
  width: number,
  y: number,
  color: number,
) {
  const scale = Math.min(0.103, (width - 0.62) / (6.2 * word.length));
  b.box(0, y, 0.104, width, 0.97, 0.105, color);
  for (const s of sides) {
    b.box(0, y + s * 0.457, 0.162, width, 0.042, 0.054, bronze, metal);
    b.box(s * (width / 2 - 0.03), y, 0.165, 0.046, 0.95, 0.056, bronze, metal);
  }
  for (const [i, glyph] of [...word].entries()) {
    const x = (i - (word.length - 1) / 2) * 6.2 * scale;
    drawLetter(b, letters[glyph], x, y, scale);
  }
}

function buildGable(b: Structure, width: number, y: number, accent: number) {
  const rise = 0.88;
  const run = width / 2;
  for (const s of sides) {
    b.panel(
      Math.min(0, s * run),
      Math.max(0, s * run),
      y,
      y + (s > 0 ? rise : 0),
      y + (s < 0 ? rise : 0),
      0.066,
      accent,
      cedar,
    );
    b.box(
      (s * run) / 2,
      y + rise / 2,
      0,
      Math.hypot(run, rise) + 0.28,
      0.18,
      0.47,
      walnut,
      plank,
      -s * Math.atan2(rise, run),
    );
  }
  b.ring(0, y + 0.423, 0.113, 0.446, bronze);
}

function buildCornice(
  b: Structure,
  width: number,
  y: number,
  accent: number,
  style: number,
) {
  b.box(0, y, 0, width + 0.28, 0.16, 0.38, walnut, cedar);
  b.box(0, y + 0.103, 0, width + 0.36, 0.067, 0.43, cotton);
  if (style === 0) {
    b.box(0, y + 0.294, 0, width * 0.73, 0.31, 0.16, accent, plank);
    b.box(0, y + 0.47, 0, width * 0.76, 0.097, 0.28, cotton);
    for (const s of sides)
      b.cone(s * width * 0.46, y + 0.338, 0, 0.235, 0.49, bronze);
    return;
  }

  if (style === 1) return buildGable(b, width, y, accent);

  b.box(0, y + 0.192, 0, width + 0.59, 0.063, 0.66, 0xb47c59, sheet);
  for (const s of sides) {
    b.drum(s * width * 0.425, y + 0.288, 0, 0.175, 0.14, iron);
    b.oval(s * width * 0.425, y + 0.42, 0, 0.223, 0.284, 0.223, bronze);
  }
}

function braceFront(b: Structure, span: number, y: number, overhang: number) {
  for (const s of sides) {
    const x = s * (span / 2 - 0.074);
    b.box(x, y, -overhang / 2, 0.21, 0.159, overhang, walnut, cedar);
    b.box(x, y - 0.364, -overhang + 0.034, 0.22, 0.84, 0.152, walnut, cedar);
    b.box(x, y + 0.768, 0, 0.167, 1.67, 0.211, walnut, cedar);
    b.box(
      x,
      y + 0.411,
      -overhang / 2,
      0.094,
      0.101,
      Math.hypot(overhang, 0.83),
      iron,
      metal,
      0,
      -Math.atan2(0.83, overhang),
    );
    b.box(x, y + 0.775, 0.127, 0.076, 1.528, 0.076, cotton);
  }
}

function addMarqueeLights(b: Structure, span: number, y: number) {
  b.detail = true;
  const count = Math.ceil(span / 0.35);
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * span;
    b.box(x, y, 0.129, 0.076, 0.1, 0.115, iron, metal);
    b.drum(x, y - 0.045, 0.214, 0.065, 0.069, 0xffb05c, light, Math.PI / 2);
  }
  b.detail = false;
}

function shadeWindows(b: Structure, h: Shelter, accent: number) {
  const panel = h.depth * 0.302;
  const span = Math.min(2.42, h.depth * 0.354);
  for (const side of sides) {
    b.face((side * h.width) / 2, 0, (side * Math.PI) / 2);
    for (const s of sides) {
      const x = s * panel;
      b.box(x, 3.126, 0.546, span, 0.102, 1.198, accent, sheet, 0, 0.274);
      b.box(x, 2.973, 1.089, span + 0.082, 0.151, 0.121, walnut, cedar);
      for (const edge of sides) {
        const at = x + edge * (span / 2 - 0.108);
        b.box(at, 2.881, 0.481, 0.083, 0.093, 1.15, walnut, cedar, 0, 0.212);
        b.box(at, 2.797, 0.4, 0.057, 0.065, 0.853, bronze, metal, 0, -0.302);
      }
    }
  }
}

export function decorateLodge(
  b: Structure,
  h: Shelter,
  index: number,
  accent: number,
) {
  const { dormers, half } = roofLayout(3, h, index);
  const end = dormers.some((d) => d.x === 0) ? -1 : 1;
  const paired = dormers.some((d) => d.side === end);
  const width = paired ? h.width * 0.566 - 1.65 : Math.min(7, h.width * 0.76);
  const z = h.style === 0 ? 1.81 : 1.61;
  const y = h.height + (h.style === 0 ? 0.38 : 0.028);
  const word = shops[index % shops.length];
  const color = [0x6a231c, 0x293d39, 0x412a22, 0x263e50][index % 4];

  b.section = roof;
  b.face(0, end * (half + z), end > 0 ? 0 : Math.PI);
  b.silhouette = true;
  b.box(0, y + 0.718, 0, width, 1.56, 0.153, accent, plank);
  b.box(0, y + 0.029, 0, width + 0.16, 0.162, 0.44, walnut, cedar);
  braceFront(b, width, y, z - 0.058);
  buildCornice(b, width, y + 1.49, accent, (index + Math.floor(index / 3)) % 3);
  b.silhouette = false;

  paintSign(b, word, width - 0.47, y + 0.745, color);
  addMarqueeLights(b, width - 0.42, y + 1.326);
  if (h.style !== 1) shadeWindows(b, h, accent);
}
