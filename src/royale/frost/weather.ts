import { DataTexture, LinearFilter, MathUtils } from "three";
import { houseLocal, shelters, type Shelter } from "../shelters";
import { ceiling, roofFinish } from "../roof";

const density = 2;
export const weatherHeight = 32;

function bakeLodge(pixels: Uint8Array, width: number, h: Shelter) {
  const sample = (n: number) => Math.floor(n * density + width * 0.5);
  const world = (i: number) => (i + 0.5 - width * 0.5) / density;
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

export function bakeWinterLight(radius: number) {
  const width = radius * 2 * density;
  const pixels = new Uint8Array(4 * width * width);
  for (const h of shelters(2)) bakeLodge(pixels, width, h);
  const texture = new DataTexture(pixels, width, width);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
