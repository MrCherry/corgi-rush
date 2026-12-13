import { local, cosines, sines, elevationAt as naturalHeight } from "./terrain";
import { contains, surface } from "./lofts";
import { houseLocal, roofAt, shelters } from "./shelters";
import { regions } from "./regions";
export * from "./terrain";

function smooth(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

// The terrain mesh and Rapier sample this same continuous surface. A level
// apron wider than a grid diagonal supports every wall, even at rotated
// corners. Extend it in front of both doorways for a flush run-in.
export function elevationAt(region: number, x: number, z: number) {
  if (region === 0 && x * x + z * z <= 23 ** 2) return 0;
  const reach = region === 0 ? 30 : 17;
  let weight = 1,
    height = 0;
  for (const h of shelters(region)) {
    const dx = x - h.x,
      dz = z - h.z;
    const range = h.reach + reach + 2.1;
    if (dx * dx + dz * dz > range * range) continue;
    const u = Math.abs(dx * h.cos - dz * h.sin);
    const v = Math.abs(dx * h.sin + dz * h.cos);
    const a = Math.max(0, u - h.width / 2);
    const b = Math.max(0, v - h.depth / 2);
    const apron = 2.1 - 0.6 * smooth((u - 1.6) / 2);
    const distance = Math.sqrt(a * a + b * b) - apron;
    if (distance <= 0) return h.y;
    if (distance >= reach) continue;
    // This gives a smoothstep towards the hills for a single site.
    // Where sites overlap, normalise all contributions together so
    // crossing the halfway point between houses never creates a step.
    const t = smooth(distance / reach);
    const w = (1 - t) / t;
    height += h.y * w;
    weight += w;
  }
  const natural = naturalHeight(region, x, z);
  if (weight === 1) return natural;
  // The valley has a 23 m clearing. On smaller maps follow the shape
  // of the bridge instead so the underpass and both ramp ends stay flat.
  const size = regions[region].size;
  const radius = Math.sqrt(x * x + z * z);
  let center = (radius - 23) / 9;
  if (region !== 0) {
    const p = local(region, x, z);
    const bridge = Math.sqrt(
      Math.max(0, Math.abs(p.x) - approach) ** 2 +
        Math.max(0, Math.abs(p.z) - halfWidth) ** 2,
    );
    center = (bridge - 0.6) / 3.5;
  }
  // The natural terrain already falls to zero at the shore. Taper only
  // the added house levels there to avoid doubling the coastal gradient.
  const shore = smooth((size + 1 - radius) / Math.min(15, 0.2 * size - 7));
  const graded = (natural + height * shore) / weight;
  return natural + (graded - natural) * smooth(center);
}

// All rounds share the same landscape. Store rows along z (Rapier's
// column-major layout) so the renderer can use the same samples directly.
export const resolution = regions.map((_, region) =>
  region === 0 ? 1 : region === 5 ? 3 : 2,
);
const fields: { count: number; heights: Float32Array; span: number }[] = [];
export function heightField(region: number) {
  if (fields[region]) return fields[region];
  const density = resolution[region];
  const span = 2 * (regions[region].size + 12);
  const count = span * density;
  const heights = new Float32Array((count + 1) ** 2);
  for (let i = 0; i <= count; i++)
    for (let j = 0; j <= count; j++)
      heights[i * (count + 1) + j] = elevationAt(
        region,
        (i - count / 2) / density,
        (j - count / 2) / density,
      );
  return (fields[region] = { count, heights, span });
}

export const halfWidth = 2.16;
export const deckHeight = 3.1;
export const crest = 5;
export const approach = 13.6;
export const deckY = (along: number) =>
  deckHeight *
  Math.min(1, Math.max(0, (approach - Math.abs(along)) / (approach - crest)));
function indoorFloor(region: number, x: number, z: number, y: number) {
  if (region !== 0) return;
  for (const h of shelters(region)) {
    if (!h.loft || Math.abs(h.x - x) > h.reach || Math.abs(h.z - z) > h.reach)
      continue;
    const p = houseLocal(h, { x, z });
    if (Math.abs(p.x) > h.width / 2 || Math.abs(p.z) > h.depth / 2) continue;
    let top = h.y,
      slope = 0;
    for (const s of h.loft.solids) {
      if (s.kind === "lintel" || !contains(s, p)) continue;
      const t = h.y + surface(s, p.z);
      if (t > top && y >= t - 0.09) {
        top = t;
        slope = s.slope;
      }
    }
    return { top, dx: h.sin * slope, dz: h.cos * slope };
  }
}
export function below(region: number, x: number, z: number, y: number) {
  const roof = roofAt(region, x, z, y);
  if (roof) return roof;
  const room = indoorFloor(region, x, z, y);
  if (room) return room.top;
  const p = local(region, x, z);
  const top = deckY(p.x);
  return top > 0 && Math.abs(p.z) < halfWidth && y > top - 0.09
    ? top
    : elevationAt(region, x, z);
}

export function incline(region: number, x: number, z: number, y: number) {
  const roof = roofAt(region, x, z, y);
  if (roof) {
    const sample = (a: number, b: number) => {
      const top = roofAt(region, a, b, y);
      // The vertical side of a skylight is not a slope under the paws.
      return Math.abs(top - roof) <= 0.2 ? top : roof;
    };
    return {
      dx: (sample(x + 0.2, z) - sample(x - 0.2, z)) / 0.4,
      dz: (sample(x, z + 0.2) - sample(x, z - 0.2)) / 0.4,
    };
  }
  const room = indoorFloor(region, x, z, y);
  if (room) return room;
  const at = local(region, x, z);
  const deck = deckY(at.x);
  if (Math.abs(at.z) < halfWidth && deck > 0 && y >= deck - 0.09) {
    const slope = (deckY(at.x + 0.32) - deckY(at.x - 0.32)) / 0.64;
    return { dx: slope * cosines[region], dz: -slope * sines[region] };
  }
  return {
    dx:
      (elevationAt(region, x + 0.32, z) - elevationAt(region, x - 0.32, z)) /
      0.64,
    dz:
      (elevationAt(region, x, z + 0.32) - elevationAt(region, x, z - 0.32)) /
      0.64,
  };
}
