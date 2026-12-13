import { groves } from "./groves";
import { elevationAt } from "./ground";
import { regions } from "./regions";
import { footpaths } from "./valley/paths";

// One static relief chart, sampled from the actual height field, trees and
// road mask. Dynamic symbols draw on top in the same coordinates as the HUD.
let chart: HTMLCanvasElement | undefined;
export function valleyChart() {
  if (chart) return chart;
  const paper = (chart = document.createElement("canvas"));
  const width = (paper.width = paper.height = 512);
  const ctx = paper.getContext("2d")!;
  const image = ctx.createImageData(width, width);
  const road = footpaths(0).at;
  const unit = (regions[0].size * 2) / width;
  const heights = new Float32Array(width * width);
  for (let j = 0; j < width; j++)
    for (let i = 0; i < width; i++) {
      const x = (i - width / 2) * unit,
        z = (j - width / 2) * unit;
      if (x * x + z * z > regions[0].size ** 2) continue;
      const slot = j * width + i,
        k = slot * 4;
      const h = (heights[slot] = elevationAt(0, x, z));
      const relief = Math.min(
        42,
        Math.max(
          -27,
          (h - (heights[slot - 1] ?? h) + (h - (heights[slot - width] ?? h))) *
            82,
        ),
      );
      const contour = h > 1 && h % 2.25 < 0.095 ? 14 : 0;
      const light = relief + contour;
      const path = road(x, z);
      image.data[k] = 31 + 3.1 * h + light + path * 136;
      image.data[k + 1] = 101 + 3 * h + light + path * 51;
      image.data[k + 2] = 92 + 1.6 * h + light + path * 28;
      image.data[k + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  ctx.translate(width / 2, width / 2);
  ctx.scale(1 / unit, 1 / unit);
  for (const tree of groves(0)) {
    ctx.beginPath();
    ctx.fillStyle =
      tree.kind === "rock"
        ? "#a4a493"
        : tree.kind === "birch"
          ? "#496d39de"
          : "#0e3c3ecc";
    ctx.arc(
      tree.x,
      tree.z,
      tree.kind === "rock"
        ? tree.r
        : tree.height * (tree.kind === "birch" ? 0.29 : 0.22),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.rotate(-0.18);
  ctx.fillStyle = "#ffc781";
  ctx.fillRect(-13.6, -2.16, 27.2, 4.32);
  return paper;
}
const names: [string, number, number][] = [
  ["West Ridge", -116, -58],
  ["Pine Pass", 23, -111],
  ["East Mill", 120, -21],
  ["High Farm", -61, -5],
  ["Bell Hill", 55, 51],
  ["The Pines", -57, 119],
  ["South End", 90, 91],
];
export function landmarks(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.textAlign = "center";
  ctx.font = "700 5px Barlow, sans-serif";
  ctx.lineWidth = 1.35;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#10263bbb";
  ctx.fillStyle = "#fff6d8";
  for (const [name, x, z] of names) {
    ctx.strokeText(name, x * scale, z * scale);
    ctx.fillText(name, x * scale, z * scale);
  }
}
