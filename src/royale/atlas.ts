import { getDistricts, districtNames } from "./districts";
import { axes } from "./terrain";
import { groves } from "./groves";
import { elevationAt } from "./ground";
import { regions } from "./regions";
import { footpaths } from "./valley/paths";

// One static relief chart, sampled from the actual height field, trees and
// road mask. Dynamic symbols draw on top in the same coordinates as the HUD.
const charts = new Map<number, HTMLCanvasElement>();
export function getArenaChart(region: number) {
  const cached = charts.get(region);
  if (cached) return cached;
  const paper = document.createElement("canvas");
  charts.set(region, paper);
  const width = (paper.width = paper.height = 512);
  const ctx = paper.getContext("2d")!;
  const unit = (regions[region].size * 2) / width;
  drawRelief(ctx, width, unit, region);
  ctx.translate(width / 2, width / 2);
  ctx.scale(1 / unit, 1 / unit);
  drawCover(ctx, region);
  ctx.rotate(-axes[region]);
  ctx.fillStyle = "#ffc781";
  ctx.fillRect(-13.6, -2.16, 27.2, 4.32);
  return paper;
}
function drawRelief(
  ctx: CanvasRenderingContext2D,
  width: number,
  unit: number,
  region: number,
) {
  const [red, green, blue] = [
    [31, 101, 92],
    [113, 119, 78],
    [72, 113, 139],
    [133, 72, 48],
    [55, 94, 83],
    [71, 74, 89],
  ][region];
  const image = ctx.createImageData(width, width);
  const road = footpaths(region).at;
  const heights = new Float32Array(width * width);
  for (let j = 0; j < width; j++)
    for (let i = 0; i < width; i++) {
      const x = (i - width / 2) * unit,
        z = (j - width / 2) * unit;
      if (x * x + z * z > regions[region].size ** 2) continue;
      const slot = j * width + i,
        k = slot * 4;
      const h = (heights[slot] = elevationAt(region, x, z));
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
      image.data[k] = red + 3.1 * h + light + path * 136;
      image.data[k + 1] = green + 3 * h + light + path * 51;
      image.data[k + 2] = blue + 1.6 * h + light + path * 28;
      image.data[k + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
}
function drawCover(ctx: CanvasRenderingContext2D, region: number) {
  for (const tree of groves(region)) {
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
}
export function landmarks(
  ctx: CanvasRenderingContext2D,
  scale: number,
  region: number,
) {
  ctx.textAlign = "center";
  ctx.font = "700 5px Barlow, sans-serif";
  ctx.lineWidth = 1.35;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#10263bbb";
  ctx.fillStyle = "#fff6d8";
  for (const [i, name] of districtNames[region].entries()) {
    const [x, mid] = getDistricts(region)[i];
    const z = mid + (mid > 90 ? -28 : 28);
    ctx.strokeText(name, x * scale, z * scale);
    ctx.fillText(name, x * scale, z * scale);
  }
}
