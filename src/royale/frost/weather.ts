import { DataTexture, LinearFilter, MathUtils } from "three";
import { houseLocal, shelters, type Shelter } from "../shelters";
import { footpaths } from "../valley/paths";
import { ceiling, roofFinish } from "../roof";

const density = 2;
export const weatherHeight = 32;

export const skiScale = 80;

function createGrid(radius: number) {
  const width = radius * 2 * density;
  const pixels = new Uint8Array(4 * width * width);
  const sample = (n: number) => Math.floor(n * density + width * 0.5);
  const world = (i: number) => (i + 0.5 - width * 0.5) / density;
  return { pixels, width, sample, world };
}

type Grid = ReturnType<typeof createGrid>;

function bakeLodge(grid: Grid, h: Shelter) {
  const { pixels, width, sample, world } = grid;
  const reach = h.reach + 5;
  const minX = Math.max(0, sample(h.x - reach));
  const maxX = Math.min(width - 1, sample(h.x + reach));
  const maxZ = Math.min(width - 1, sample(h.z + reach));
  const glow = (x: number, z: number, r: number) =>
    1 - MathUtils.smoothstep((x * x + z * z) / (r * r), 0.04, 1);

  for (let z = Math.max(0, sample(h.z - reach)); z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const local = houseLocal(h, { x: world(x), z: world(z) });
      const depth = Math.abs(local.z) - h.depth / 2;
      const side = Math.abs(local.x);
      const i = 4 * (z * width + x);
      const door = glow(side, depth - 0.76, 4.36);
      const window = glow(side - h.width * 0.36, depth, 2.6);
      pixels[i + 1] = Math.max(pixels[i + 1], 250 * door, 125 * window);

      if (side > h.width / 2 + 0.5 || depth > 0.5) continue;
      const top = h.y + h.height + ceiling + roofFinish(2, h, local.z);
      pixels[i + 3] = Math.min(255, (255 * top) / weatherHeight);
    }
  }
}

type Point = { x: number; z: number };

function pressTracks(grid: Grid, a: Point, b: Point, strength: number) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.001) return;

  const { pixels, width, sample, world } = grid;
  const x0 = Math.max(0, sample(Math.min(a.x, b.x) - 1.4));
  const x1 = Math.min(width - 1, sample(Math.max(a.x, b.x) + 1.4));
  const z0 = Math.max(0, sample(Math.min(a.z, b.z) - 1.4));
  const z1 = Math.min(width - 1, sample(Math.max(a.z, b.z) + 1.4));

  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const i = 4 * (z * width + x);
      if (pixels[i + 3]) continue;
      const u = world(x) - a.x,
        v = world(z) - a.z;
      const t = MathUtils.clamp((u * dx + v * dz) / (length * length), 0, 1);
      const distance = Math.hypot(u - t * dx, v - t * dz);
      const weight = strength * (1 - distance / 1.4);
      if (weight <= pixels[i]) continue;
      pixels[i] = weight;
      pixels[i + 2] = 128 + (skiScale * (u * dz - v * dx)) / length;
    }
  }
}

function groomRuns(grid: Grid) {
  for (const line of footpaths(2).routes) {
    if (line.length < 14) continue;
    for (let k = 1; k < line.length; k++) {
      const fade = MathUtils.smoothstep(Math.min(k, line.length - k), 1, 6);
      pressTracks(grid, line[k - 1], line[k], 255 * fade);
    }
  }
}

export function bakeWinterLight(radius: number) {
  const grid = createGrid(radius);
  for (const h of shelters(2)) bakeLodge(grid, h);
  groomRuns(grid);

  const texture = new DataTexture(grid.pixels, grid.width, grid.width);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
