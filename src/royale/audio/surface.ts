import { deckY, elevationAt, halfWidth, local } from "../ground";
import { inside, type Patch } from "../regions";
import { ceiling, houseLocal, shelters } from "../shelters";
import { footpaths } from "../valley/paths";

export type Surface =
  | "grass"
  | "dirt"
  | "stone"
  | "wood"
  | "snow"
  | "water"
  | "metal";

// Sample the same cached mask as the meadow shader. Red is traffic wear,
// green is exposed soil under trees and around the bases of boulders.
function meadow(region: number, x: number, y: number, z: number): Surface {
  const paths = footpaths(region);
  if (region === 0) {
    const { width, data } = paths.map.image;
    const u = Math.floor((x / paths.span + 0.5) * width);
    const v = Math.floor((z / paths.span + 0.5) * width);
    if (u >= 0 && u < width && v >= 0 && v < width) {
      const soil = data[(u + v * width) * 4 + 1] / 255;
      if (soil > 0.58)
        return y > elevationAt(0, x, z) + 0.15 ? "stone" : "dirt";
    }
  }
  return paths.at(x, z) > 0.42 ? "dirt" : "grass";
}

// y is the supporting surface at this paw, not the centre of the dog.
// Pool centres are chosen by the match after avoiding houses and the bridge.
export function pawSurface(
  region: number,
  x: number,
  y: number,
  z: number,
  pools?: readonly Patch[],
): Surface {
  const at = { x, z };
  // Sakura's lake also covers the last few centimetres of the ramps.
  if (region === 4 && y < 0.085) return "water";
  const deck = local(region, x, z);
  const across = Math.abs(deck.z);
  const top = deckY(deck.x);
  if (top > 0 && across < halfWidth && Math.abs(y - top) <= 0.09) {
    // Match the narrow rail heads and snow at the edges in overpass.ts.
    if (region === 5 || (region === 3 && Math.abs(across - 0.872) < 0.0595))
      return "metal";
    if (region === 2 && across > halfWidth - 0.182) return "snow";
    return "wood";
  }

  for (const h of shelters(region)) {
    if (
      Math.abs(x - h.x) > h.reach + 0.12 ||
      Math.abs(z - h.z) > h.reach + 0.12
    )
      continue;
    const p = houseLocal(h, at);
    const end = Math.abs(p.z) - h.depth / 2;
    if (Math.abs(p.x) > h.width / 2 || end > 0.12) continue;
    if (end > 0) {
      // Only the sill extends past the footprint.
      const panel = h.walls.find((w) => w.z !== 0)!;
      if (Math.abs(p.x) > Math.abs(panel.x) - panel.w / 2 + 0.06) continue;
    }
    // The galleries, stair treads and counter tops are timber too.
    const onTimber = h.loft && y > h.y + 0.01 && y < h.y + h.height;
    if (region === 5 && !onTimber) return "metal";
    if (y < h.y + h.height + ceiling - 0.09) return "wood";
    if (region === 2) return "snow";
    // Sheet metal on public halls, slate or tile on the pitched roofs.
    return h.style === 1 ? "metal" : "stone";
  }

  if (region === 1 || region === 2) {
    if (pools?.some((pool) => inside(at, pool)))
      return region === 1 ? "water" : "stone"; // hard ice at Frostbite Falls
    return region === 1 ? "dirt" : "snow";
  }
  if (region === 0 || region === 4) return meadow(region, x, y, z);
  // Both the canyon's red sand and lunar regolith are loose ground.
  return "dirt";
}
