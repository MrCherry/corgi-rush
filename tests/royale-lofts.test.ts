import { beforeAll, afterEach, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import {
  shelters,
  houseLocal,
  houseWorld,
  obstructed,
  type Shelter,
} from "../src/royale/shelters";
import { below } from "../src/royale/ground";
import { cutLoft, landingSection } from "../src/royale/lodges/gallery";
import { yaw } from "../src/royale/physics";
let m: Match;
beforeAll(async () => {
  await R.init();
});
afterEach(() => m.dispose());
function start() {
  m = new Match(92, 0);
  // Test stair geometry and pickups in an empty building.
  m.cats.residents.length = 0;
  for (const p of m.pups) p.brain = 1000;
}
function place(h: Shelter, x: number, z: number, dir: number, level = 0) {
  m.time = 0; // Run each route before the storm reaches the village.
  const p = m.player;
  p.hp = 50; // Any upper chest, including first aid, must be collectible.
  p.facing = h.yaw + (dir === 1 ? 0 : Math.PI);
  p.body.setRotation(yaw(p.facing), true);
  p.body.setTranslation(
    { ...houseWorld(h, x, z), y: h.y + 0.52 + level },
    true,
  );
  p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
}
const homes = shelters(0).filter((h) => h.loft);
it("keeps the ground passage, upper supply and roof on separate levels", () => {
  start();
  expect(homes).toHaveLength(20);
  for (const h of homes) {
    const l = h.loft!;
    const spot = houseWorld(h, l.prize.x, l.prize.z);
    const gift = m.terrain.gifts.find((g) => g.house === h)!;
    expect(below(0, spot.x, spot.z, h.y + 0.5)).toBeCloseTo(h.y);
    expect(below(0, spot.x, spot.z, h.y + l.height + 0.5)).toBeCloseTo(
      h.y + l.height,
    );
    expect(below(0, spot.x, spot.z, 99)).toBeGreaterThan(h.y + h.height);
    expect(
      obstructed(
        0,
        { ...spot, y: h.y + 0.5 },
        { ...spot, y: h.y + l.height + 0.5 },
      ),
    ).toBe(true);
    const eye = { x: 0, y: 9, z: 0 };
    expect(
      cutLoft(l, { ...l.prize, y: 0 }, eye) & (1 << landingSection),
    ).toBeTruthy();
    expect(
      cutLoft(l, { ...l.prize, y: l.height }, eye) & (1 << landingSection),
    ).toBeFalsy();
    place(h, l.prize.x, l.prize.z, 1);
    m.advance(still);
    expect(gift.wait).toBe(0);
    place(h, l.prize.x, l.prize.z, 1, l.height);
    m.advance(still);
    expect(gift.wait).toBeGreaterThan(0);
  }
});
it("climbs every staircase without jumping or teleporting through the landing", () => {
  start();
  for (const [i, h] of homes.entries()) {
    const l = h.loft!;
    for (const s of l.stairs) {
      const dir = Math.sign(s.slope);
      place(h, s.x, -dir * (s.d / 2 + 1.23), dir);
      let count = 0,
        y = h.y + 0.52;
      while (
        dir * houseLocal(h, m.player.pos).z < Math.abs(l.landing) - 0.05 &&
        count++ < 160
      ) {
        m.advance({ x: dir * h.sin * 0.82, z: dir * h.cos * 0.82 });
        expect(Math.abs(m.player.pos.y - y)).toBeLessThan(0.18);
        y = m.player.pos.y;
      }
      expect(count, "stair " + i).toBeLessThan(160);
      expect(y - h.y, "landing " + i).toBeCloseTo(l.height + 0.52, 1);
    }
  }
});
it("navigates from the doorway to the upper supply in all three plans", () => {
  start();
  for (const p of m.pups.slice(1)) p.body.setEnabled(false);
  for (const style of [0, 1, 2]) {
    const h = homes.find(
      (h) =>
        h.style === style && !m.cats.residents.some((cat) => cat.house === h),
    )!;
    const gift = m.terrain.gifts.find((g) => g.house === h)!;
    const sign = Math.sign(h.loft!.landing);
    place(h, 0, sign * (h.depth / 2 + 1.12), -sign);
    m.player.brain = 0;
    for (let i = 0; i < 60 * 12 && !gift.wait; i++) m.advance();
    expect(
      gift.wait,
      "house " + style + " " + JSON.stringify(houseLocal(h, m.player.pos)),
    ).toBeGreaterThan(0);
  }
});

it("drops from the gallery through the rail gap and runs out the far door", () => {
  start();
  for (const style of [0, 1, 2]) {
    const h = homes.find((h) => h.style === style)!;
    const l = h.loft!;
    const sign = -Math.sign(l.landing);
    place(h, 0, l.landing, sign, l.height);
    for (let i = 0; i < 153; i++)
      m.advance({ x: sign * h.sin, z: sign * h.cos });
    expect(sign * houseLocal(h, m.player.pos).z).toBeGreaterThan(
      h.depth / 2 + 0.5,
    );
  }
});
