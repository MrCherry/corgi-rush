import { beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match } from "../src/royale/match";
import { regions } from "../src/royale/regions";
import { firstTree, groves } from "../src/royale/groves";
import { houseWorld, shelters } from "../src/royale/shelters";
import { below, elevationAt } from "../src/royale/ground";
import { lastExit } from "../src/royale/drop";

beforeAll(async () => {
  await R.init();
});

it.each(regions.map(({ name }, region) => ({ name, region })))(
  "supports a full flight, distributed villages and solid cover in $name",
  ({ region }) => {
    const match = new Match(654, region);
    try {
      match.flyIn();
      expect(match.size * 2).toBe(384);
      expect(match.flight!.deadline).toBe(lastExit);
      checkVillages(region, match.size);
      checkCover(match, region);
    } finally {
      match.dispose();
    }
  },
);

function checkCover(match: Match, region: number) {
  const trees = groves(region);
  expect(trees.length).toBeGreaterThan(240);
  const trunk = trees.find((t) => t.kind !== "rock")!;
  const start = { ...trunk, x: trunk.x - 2 };
  const end = { ...trunk, x: trunk.x + 2 };
  expect(firstTree(region, start, end)).toBe(trunk);
  match.world.step();
  const ray = new R.Ray(
    {
      x: start.x,
      z: start.z,
      y: elevationAt(region, trunk.x, trunk.z) + 1.4,
    },
    { x: 1, y: 0, z: 0 },
  );
  expect(match.world.castRay(ray, 4, true)).toBeTruthy();
}
function checkVillages(region: number, size: number) {
  const homes = shelters(region);
  expect(homes).toHaveLength(32);
  expect(homes.filter((h) => h.loft)).toHaveLength(20);
  const bands = new Set(
    homes.map((h) => Math.floor(Math.hypot(h.x, h.z) / 40)),
  );
  expect(bands.size).toBeGreaterThanOrEqual(3);
  for (const h of homes) {
    expect(Math.hypot(h.x, h.z) + h.reach).toBeLessThan(size);
    for (const other of homes) {
      if (h !== other)
        expect(Math.hypot(h.x - other.x, h.z - other.z)).toBeGreaterThan(
          h.reach + other.reach,
        );
    }
    if (!h.loft) continue;
    const p = houseWorld(h, h.loft.prize.x, h.loft.prize.z);
    const top = h.y + h.loft.height;
    expect(below(region, p.x, p.z, top + 0.5)).toBeCloseTo(top);
  }
}

it("spreads lunar equipment beyond the central compound in every direction", () => {
  const equipment = groves(5).filter((item) => item.kind !== "rock");
  const sectors = Array<number>(8).fill(0);
  let central = 0;
  for (const { x, z } of equipment) {
    const radius = Math.hypot(x, z);
    if (radius < 48) central++;
    if (radius < 96) continue;
    const bearing = Math.atan2(x, z) + Math.PI;
    sectors[Math.floor((bearing * 4) / Math.PI) % sectors.length]++;
  }

  expect(Math.min(...sectors)).toBeGreaterThanOrEqual(8);
  expect(central).toBeLessThan(equipment.length / 5);
  expect(equipment.length).toBeLessThan(groves(0).length / 3);
});
