import { expect, it } from "bun:test";
import { gallery } from "../src/royale/lodges/gallery";
import { fittings } from "../src/royale/lodges/fittings";
import { windowFrame } from "../src/royale/lodges/rooms";
import {
  Structure,
  plank,
  cedar,
  brick,
  light,
  glass,
  sheet,
  metal,
  paint,
} from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";

function buildGallery(lunar?: boolean) {
  const h = shelters(5).find((h) =>
    h.loft?.solids.some((s) => s.kind === "counter"),
  );
  if (!h?.loft) throw Error("No two-storey habitat");
  const b = new Structure(h.width, h.depth, h.height, lunar);
  gallery(b, h.loft, 0x48677a, 0xd7dbe0, sheet);
  fittings(b, h, 5, 0, 0x48677a, h.height - 1.12);
  windowFrame(b, 0, 0, 1.9, 1.47, 0x9ba5ae, 0x48677a, true);
  b.panel(-1, 1, 1, 1, 2, 0, 0xffe8c9, brick);
  return b.build().geo.attributes;
}

it("replaces timber stairs, oak counters and masonry with cold steel and white trim only on the Moon", () => {
  const earth = buildGallery();
  const moon = buildGallery(true);
  expect(moon.position.array).toEqual(earth.position.array);
  const finishes = new Set(moon.finish.array);
  for (const material of [plank, cedar, brick]) {
    expect(earth.finish.array).toContain(material);
    expect(finishes.has(material)).toBe(false);
  }
  for (const material of [sheet, metal, paint, light, glass])
    expect(finishes.has(material)).toBe(true);
  let warm = 0;
  for (let i = 0; i < moon.finish.count; i++) {
    if (moon.finish.getX(i) === light) continue;
    if (moon.color.getX(i) > moon.color.getZ(i)) warm++;
  }
  expect(warm).toBe(0);
});

it("keeps orange pressure markings, lamps and glazing in their original colors", () => {
  function buildDetails(lunar: boolean) {
    const b = new Structure(8, 9, 6, lunar);
    b.box(0, 0, 0, 1, 1, 1, 0xb16334, plank);
    b.drum(1, 1, 1, 1, 1, 0xffe6b9, light);
    b.box(1, 1, 1, 1, 1, 1, 0xc28b52, glass);
    return b.build().geo.attributes;
  }
  expect(buildDetails(true).color.array).toEqual(
    buildDetails(false).color.array,
  );
});
