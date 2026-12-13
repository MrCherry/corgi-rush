import {
  type InterleavedBufferAttribute,
  type BufferAttribute,
  DataTexture,
  LinearFilter,
  MathUtils,
  RedFormat,
  RGBAFormat,
} from "three";
import { groves } from "../groves";
import { fromLocal } from "../terrain";
import { regions } from "../regions";
import { shelters, houseWorld } from "../shelters";
import { ceiling, roofFinish } from "../roof";

type Point = { x: number; z: number };
const paths = new Map<number, ReturnType<typeof bake>>();

// Trace a worn loop through the inner courtyards, then fan out to individual
// doorways. A single mask controls ground colour and clears vegetation.
function bake(region: number) {
  const radius = regions[region].size;
  const span = 2 * (radius + 3),
    resolution = 3,
    width = span * resolution;
  // Alpine ground also records fallen needles and a broad shadow for the
  // trees and lodges outside the high resolution shadow camera.
  const channels = region === 0 ? 4 : 1;
  const wear = new Uint8Array(width * width * channels);
  const homes = shelters(region);
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
  const inside = homes.filter((h) => Math.hypot(h.x, h.z) < 0.64 * radius);
  const gate = inside.map((h) => houseWorld(h, 0, h.depth * 0.5 + 3));
  function brush(p: Point, r: number, amount: number, layer = 0) {
    const u = p.x * resolution + width * 0.5 - 0.5,
      v = p.z * resolution + width * 0.5 - 0.5;
    const reach = resolution * r;
    for (
      let i = Math.max(0, Math.floor(v - reach));
      i < Math.min(width, v + reach);
      i++
    ) {
      for (
        let j = Math.max(0, Math.floor(u - reach));
        j < Math.min(width, u + reach);
        j++
      ) {
        const d = ((j - u) ** 2 + (i - v) ** 2) / (reach * reach);
        const a = amount * (1 - MathUtils.smoothstep(d, 0.12, 1));
        const idx = channels * (i * width + j) + layer;
        wear[idx] = Math.max(wear[idx], Math.round(a * 255));
      }
    }
  }
  function bend(a: Point, b: Point, t: number, curve: number, length: number) {
    const offset =
      (curve * Math.sin(Math.PI * t) * (0.92 + 0.32 * Math.sin(t * 7))) /
      Math.max(length, 0.1);
    return {
      x: MathUtils.lerp(a.x, b.x, t) + (b.z - a.z) * offset,
      z: MathUtils.lerp(a.z, b.z, t) - (b.x - a.x) * offset,
    };
  }
  function trail(a: Point, b: Point, curve: number, scale = 1) {
    const length = dist(a, b);
    const count = Math.max(1, Math.ceil(length * resolution));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const { x, z } = bend(a, b, t, curve, length);
      brush(
        { x, z },
        scale *
          (1.42 +
            0.18 * Math.sin(0.71 * x + 0.19 * z) +
            0.08 * Math.sin(2.3 * z)),
        0.93,
      );
    }
  }
  if (region !== 0)
    for (const [i, p] of gate.entries())
      trail(p, gate[(i + 1) % gate.length], (i % 2 === 0 ? 1 : -1) * 1.8);
  for (const h of homes) {
    // Brush overlapping strokes inside the footprint to suppress both
    // grass blades and small scatter props below floors.
    for (let z = -h.depth / 2; z <= h.depth / 2 + 0.5; z += 0.5) {
      for (let x = -h.width / 2; x <= h.width / 2 + 0.5; x += 0.5)
        brush(houseWorld(h, x, z), 1.01, 1);
    }
    const a = houseWorld(h, 0, h.depth / 2);
    const b = houseWorld(h, 0, h.depth / 2 + (region === 0 ? 4.6 : 3));
    trail(a, b, 0);
    if (region === 0) {
      trail(
        houseWorld(h, 0, -h.depth / 2),
        houseWorld(h, 0, -h.depth / 2 - 2.1),
        0,
        0.87,
      );
      continue;
    }
    if (!inside.includes(h)) {
      const nearest = inside
        .map((k) => houseWorld(k, 0, -k.depth / 2 - 1.6))
        .reduce((c, p) => (dist(c, b) < dist(p, b) ? c : p));
      trail(b, nearest, 2.4 * Math.sin(h.yaw * 7));
    } else
      trail(
        houseWorld(h, 0, -h.depth / 2),
        houseWorld(h, 0, -h.depth / 2 - 2.2),
        0,
      );
  }
  if (region === 0) {
    // Project the walls and roof profiles opposite the Pinepeak sun.
    // Store soft silhouettes in the same blue channel as tree shadows.
    // The local shadow map takes over before individual windows resolve.
    for (const h of homes) {
      const wall = (x: number, z: number) => {
        const corner = houseWorld(h, x, z);
        const height = h.height + ceiling + roofFinish(0, h, z);
        for (let y = 0; y <= height; y += 0.25)
          brush(
            { x: corner.x + (y * 32) / 28, z: corner.z + (y * 23) / 28 },
            0.65,
            0.93,
            2,
          );
      };
      for (const sign of [-1, 1]) {
        for (let x = -h.width / 2; x <= h.width / 2; x += 0.35)
          wall(x, (sign * h.depth) / 2);
        for (let z = -h.depth / 2; z <= h.depth / 2; z += 0.35)
          wall((sign * h.width) / 2, z);
      }
    }
    for (const tree of groves(region)) {
      const { x, z, height } = tree;
      if (tree.kind === "rock") {
        brush(tree, tree.r * 1.72, 0.84, 1);
        for (let j = 0; j <= 4; j++) {
          const reach = (height * j) / 5;
          brush(
            { x: x + (reach * 32) / 28, z: z + (reach * 23) / 28 },
            tree.r * 1.24,
            0.92,
            2,
          );
        }
        continue;
      }
      brush(tree, height * 0.38, tree.kind === "birch" ? 0.58 : 0.76, 1);
      brush(tree, tree.r * 3.4, 1, 1);
      // Direction is opposite Pinepeak's afternoon sun (-32,28,-23).
      for (let j = 0; j <= 10; j++) {
        const reach = (height * j) / 10;
        brush(
          { x: x + (reach * 32) / 28, z: z + (reach * 23) / 28 },
          height * (0.07 + 0.28 * Math.sin(j * 0.314)),
          0.47 + 0.38 * Math.sin(j * 0.314),
          2,
        );
      }
    }
    // A relative neighbourhood graph keeps every front door connected and
    // produces a few loops without crossing the valley with long spokes.
    const hubs = homes.map((h) => houseWorld(h, 0, h.depth / 2 + 4.6));
    hubs.push(fromLocal(0, -14, 0), fromLocal(0, 14, 0));
    for (const [i, a] of hubs.entries()) {
      for (const [j, b] of hubs.entries()) {
        if (i >= j) continue;
        const length = dist(a, b);
        if (
          hubs.some(
            (p) => dist(a, p) < length * 0.987 && dist(b, p) < length * 0.987,
          )
        )
          continue;
        // Score several natural bends against the tree and cabin footprints.
        // Favour a slightly winding track as it leaves the village.
        let best = Infinity,
          curve = 0;
        const dir = (i + j) % 2 ? 1 : -1;
        for (const m of [0.08, -0.08, 0.16, -0.16, 0.27, -0.27, 0]) {
          const c = length * m * dir;
          let cost = Math.abs(m - 0.055);
          for (let d = 2; d < length - 2; d += 0.95) {
            const { x, z } = bend(a, b, d / length, c, length);
            const k =
              4 *
              (Math.floor(x * resolution + width / 2) +
                width * Math.floor(z * resolution + width / 2));
            if (wear[k] > 249) cost += 4;
            cost += Math.max(0, wear[k + 1] / 255 - 0.19);
          }
          if (cost < best) {
            best = cost;
            curve = c;
          }
        }
        const bridge = i >= homes.length && j >= homes.length;
        const scale = bridge ? 1.56 : 1.04 + Math.min(0.5, length * 0.005);
        // Keep the centreline clear even when there is a small tree in the
        // middle of the best bend. Relax the neighbouring samples together
        // rather than drawing a circle of bare soil around the trunk.
        const n = Math.max(2, Math.ceil(length / 0.78));
        const line = Array.from({ length: n + 1 }, (_, k) =>
          bend(a, b, k / n, bridge ? 0 : curve, length),
        );
        const near = groves(region).filter((tree) =>
          line.some((p) => (tree.x - p.x) ** 2 + (tree.z - p.z) ** 2 < 49),
        );
        for (let pass = 0; pass < 20 && near.length; pass++) {
          for (let k = 1; k < n; k++) {
            const p = line[k];
            p.x += 0.36 * (line[k - 1].x + line[k + 1].x - 2 * p.x);
            p.z += 0.36 * (line[k - 1].z + line[k + 1].z - 2 * p.z);
            for (const tree of near) {
              const d = dist(p, tree),
                clearance =
                  scale * (1.51 - 0.66 * MathUtils.smoothstep(pass, 10, 19)) +
                  tree.r;
              if (d >= clearance) continue;
              const push = clearance / Math.max(0.001, d) - 1;
              p.x += (p.x - tree.x) * push;
              p.z += (p.z - tree.z) * push;
            }
          }
        }
        // Taper into a footpath between close trunks. Keep a continuous
        // worn strip through the gap without painting across the tree base.
        for (let k = 0; k < n; k++) {
          const p = line[k];
          let narrow = scale;
          for (const tree of near)
            narrow = Math.min(
              narrow,
              (Math.min(dist(tree, p), dist(tree, line[k + 1])) - tree.r) *
                0.59,
            );
          trail(p, line[k + 1], 0, Math.max(0.5, narrow));
        }
      }
    }
  }
  const map = new DataTexture(
    wear,
    width,
    width,
    region === 0 ? RGBAFormat : RedFormat,
  );
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const at = (x: number, z: number) => {
    const u = Math.floor(x * resolution + width / 2),
      v = Math.floor(z * resolution + width / 2);
    return u < 0 || u >= width || v < 0 || v >= width
      ? 0
      : wear[(u + width * v) * channels] / 255;
  };
  return { map, at, span };
}
export function footpaths(region: number) {
  let map = paths.get(region);
  if (!map) paths.set(region, (map = bake(region)));
  return map;
}

export function paintPaths(
  region: number,
  pos: BufferAttribute | InterleavedBufferAttribute,
  colors: BufferAttribute | InterleavedBufferAttribute,
) {
  const { at } = footpaths(region);
  const [red, green, blue] = [
    [1.73, 0.77, 0.57],
    [0.77, 0.71, 0.67],
    [0.65, 0.78, 0.86],
    [0.71, 0.63, 0.54],
    [1.32, 0.68, 0.59],
    [0.62, 0.65, 0.76],
  ][region];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const mask = at(x, z);
    if (!mask) continue;
    const a =
      mask *
      (0.82 +
        0.096 * Math.sin(2.91 * x + 1.43 * z) +
        0.062 * Math.cos(4.93 * z - 1.21 * x));
    colors.setXYZ(
      i,
      colors.getX(i) * (1 + a * (red - 1)),
      colors.getY(i) * (1 + a * (green - 1)),
      colors.getZ(i) * (1 + a * (blue - 1)),
    );
  }
}
