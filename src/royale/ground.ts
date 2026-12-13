import { local, cosines, sines, elevationAt as naturalHeight } from "./terrain";
import { contains, surface } from "./lofts";
import { houseLocal, roofAt, shelters } from "./shelters";
export * from "./terrain";

// Grade the sites before sampling both the terrain mesh and Rapier. Keep
// entrances flush, then ease the threshold back into the natural slope.
export function elevationAt(region: number, x: number, z: number) {
  const natural = naturalHeight(region, x, z);
  let nearest = 3.2;
  let height = natural;
  for (const h of shelters(region)) {
    if (
      Math.abs(x - h.x) > h.reach + 4.53 ||
      Math.abs(z - h.z) > h.reach + 4.53
    )
      continue;
    const at = houseLocal(h, { x, z });
    const edge = Math.max(
      Math.abs(at.x) - h.width / 2,
      Math.abs(at.z) - h.depth / 2,
    );
    if (edge >= nearest) continue;
    if (edge <= 0.72) return h.y;
    nearest = edge;
    const t = (edge - 0.72) / 2.48;
    height = h.y + (natural - h.y) * t * t * (3 - 2 * t);
  }
  return height;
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
