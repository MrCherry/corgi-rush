import { shelters, houseLocal } from "./shelters";
import { local, elevationAt } from "./terrain";
import { regions } from "./regions";

export interface Tree {
  kind: "pine" | "birch" | "rock";
  x: number;
  z: number;
  height: number;
  r: number;
}

// Visibility and steering cast many short rays per tick. Partition the
// static cover once so those queries only scan nearby trees and boulders.
const cellSize = 18;
const halfGrid = Math.ceil(regions[0].size / cellSize);
const stride = 2 * halfGrid;
const cell = (coord: number) =>
  Math.min(stride - 1, Math.max(0, Math.floor(coord / cellSize) + halfGrid));
const cover = new Map<number, ReturnType<typeof growCover>>();
export function groves(region: number): Tree[] {
  return getCover(region).forest;
}
function getCover(region: number) {
  let index = cover.get(region);
  if (!index) {
    index = growCover(region);
    cover.set(region, index);
  }
  return index;
}

function getTrunkSize(region: number, birch: boolean, growth: number) {
  if (region === 3) {
    const height = 2.76 + 3.42 * growth;
    return { height, r: (birch ? 0.071 : 0.109) + height * 0.028 };
  }
  const height = (birch ? 5.8 : 6.7) + (birch ? 6.7 : 10.1) * growth;
  return { height, r: birch ? 0.086 + 0.018 * height : 0.116 + 0.024 * height };
}

function growCover(region: number) {
  const forest: Tree[] = [];
  const nearby = Array.from({ length: stride * stride }, (): Tree[] => []);
  let widest = 0;
  let seed = 942845 + region * 65881;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const radius = regions[region].size;
  const homes = shelters(region);
  function plant(
    x: number,
    z: number,
    kind: Tree["kind"],
    height: number,
    r: number,
  ) {
    const distance = Math.hypot(x, z);
    if (distance < 9 || distance > radius - 4 || Math.abs(x) < 3.1) return;
    if (distance < 23) {
      const p = local(region, x, z);
      if (Math.abs(p.x) < 19 && Math.abs(p.z) < 6) return;
    }
    const margin = kind === "rock" ? 4.7 + r : Math.max(4.7, height * 0.32);
    for (const h of homes) {
      const offset = houseLocal(h, { x, z });
      if (Math.hypot(offset.x, offset.z - h.depth * 0.5 - 4.6) < r + 3.1)
        return;
      if (
        Math.abs(offset.x) < h.width * 0.5 + margin &&
        Math.abs(offset.z) < h.depth * 0.5 + margin
      )
        return;
    }
    for (const t of forest) {
      const gap =
        kind === "rock" || t.kind === "rock"
          ? r + t.r + 1.94
          : 2.85 + 0.066 * Math.min(height, t.height);
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < gap * gap) return;
    }
    forest.push({ kind, x, z, r, height });
  }

  // Boulders follow short bands of exposed bedrock, concentrated where
  // the terrain steepens. Keep occasional glacial erratics on level ground.
  for (let i = 0; i < 94; i++) {
    const a = 2.4 * i;
    const d = 10 + Math.sqrt((i + 0.2) / 94) * (radius - 17);
    const x = Math.sin(a) * d,
      z = Math.cos(a) * d;
    const rise = elevationAt(region, x + 3, z) - elevationAt(region, x - 3, z);
    const run = elevationAt(region, x, z + 3) - elevationAt(region, x, z - 3);
    const strike = Math.atan2(rise, -run) + (random() - 0.5) * 0.8;
    const count = Math.floor(2 + random() * 3 + 2 * Math.hypot(rise, run));
    for (let j = 0; j < count; j++) {
      const along = (j % 2 ? 1 : -1) * j * (1.9 + random() * 1.7);
      const r = (0.89 + random() * 1.47) * (1 - (0.4 * j) / count);
      plant(
        x + Math.cos(strike) * along + random() * 3,
        z + Math.sin(strike) * along + random() * 3,
        "rock",
        r * (0.78 + 0.68 * random()),
        r,
      );
    }
  }

  const clusters = [84, 88, 102, 72, 95, 37][region];
  const lunar = region === 5;
  const core = lunar ? 2 : 8;
  const start = lunar ? 0 : 4;

  for (let i = 0; i < clusters; i++) {
    const a = 2.39996 * i;
    const d =
      i < core
        ? 13 + i * 3.9
        : Math.sqrt((i - start) / (clusters - start)) * (radius - 11);
    const cx = Math.sin(a) * d,
      cz = Math.cos(a) * d;

    const variety = [0.62, 0.31, 0.16, 0.5, 0.69, 0.42][region];
    const deciduous =
      random() <
      variety - (region === 0 ? 0.061 * elevationAt(region, cx, cz) : 0);
    const count = Math.floor(lunar ? 4 + random() * 7 : 10 + random() * 20);
    const across = 9 + random() * 14;
    const orient = random() * Math.PI;

    for (let j = 0; j < count; j++) {
      const b = random() * Math.PI * 2;
      const offset = across * Math.sqrt(random());
      const u = Math.sin(b) * offset,
        v = Math.cos(b) * offset * 0.66;
      const x = cx + u * Math.cos(orient) - v * Math.sin(orient);
      const z = cz + u * Math.sin(orient) + v * Math.cos(orient);

      const birch = deciduous !== random() < 0.11;
      const growth = random();
      const { height, r } = getTrunkSize(region, birch, growth);
      plant(x, z, birch ? "birch" : "pine", height, r);
    }
  }

  for (const tree of forest) {
    nearby[cell(tree.x) + stride * cell(tree.z)].push(tree);
    widest = Math.max(widest, tree.r);
  }
  return { forest, nearby, widest };
}

// The same tilted ledges define both Rapier's convex hull and the drawn
// stone. Local coordinates are relative to the terrain at its centre.
export function rockHull(rock: Tree) {
  const { x, z, r, height } = rock;
  const phase = x * 3.05 - z * 0.62;
  const aspect = 0.8 + 0.15 * Math.sin(phase * 7);
  const lip = 0.67 + 0.11 * Math.cos(phase * 1.94);
  const points: number[] = [];
  for (const [w, h] of [
    [0.85, -0.68 * r],
    [1, 0.12 * height],
    [0.92, lip * height],
    [0.65, height],
  ]) {
    for (let j = 0; j < 9; j++) {
      const a = (2 * Math.PI * j) / 9;
      const reach =
        w * r * (0.94 + 0.06 * Math.sin(phase * 3 + a * 4 + h * 0.9));
      const u = Math.cos(a) * reach,
        v = Math.sin(a) * reach * aspect;
      points.push(
        u * Math.cos(phase) - v * Math.sin(phase),
        h +
          (0.13 * u * Math.sin(phase * 1.3) +
            0.09 * v * Math.cos(phase * 2.7)) +
          0.036 * r * Math.sin(a * 3 + phase),
        v * Math.cos(phase) + u * Math.sin(phase),
      );
    }
  }
  return new Float32Array(points);
}

// A trunk is solid cover. Check the short segment in front of a moving
// runner for steering too, without adding hundreds of nodes to the town graph.
export function firstTree(
  region: number,
  a: { x: number; z: number },
  b: { x: number; z: number },
  pad = 0,
) {
  const { nearby, widest } = getCover(region);
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const length = dx * dx + dz * dz || 1;
  let closest = 2,
    found: Tree | undefined;

  const reach = widest + pad;
  const left = cell(Math.min(a.x, b.x) - reach),
    right = cell(Math.max(a.x, b.x) + reach);
  const top = cell(Math.min(a.z, b.z) - reach),
    bottom = cell(Math.max(a.z, b.z) + reach);
  for (let i = top; i <= bottom; i++)
    for (let j = left; j <= right; j++)
      for (const tree of nearby[i * stride + j]) {
        const x = tree.x - a.x,
          z = tree.z - a.z;
        const t = (dx * x + dz * z) / length;
        if (t <= 0 || t > 1 || t >= closest) continue;
        if ((x - dx * t) ** 2 + (z - dz * t) ** 2 >= (tree.r + pad) ** 2)
          continue;
        closest = t;
        found = tree;
      }
  return found;
}
