import { beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { regions } from "../src/royale/regions";
import { covers, houseWorld, shelters } from "../src/royale/shelters";
import {
  canReachBone,
  giftHeight,
  prizes,
  roofChests,
  streetBones,
  streetChests,
} from "../src/royale/loot";
import { step } from "../src/royale/physics";
import { Vector3 } from "three";
import { biscuit, pickupScale } from "../src/royale/collectibles";

beforeAll(async () => {
  await R.init();
});

it("scatters supplies on reachable floors in all six arenas", () => {
  for (const [region, { size }] of regions.entries()) {
    const m = new Match(28184 + region, region);
    try {
      const homes = shelters(region);
      const { gifts } = m.terrain;
      expect(m.snacks).toHaveLength(streetBones(size) + homes.length);
      expect(gifts.filter((g) => !g.roof)).toHaveLength(
        streetChests(size) + homes.length,
      );
      const roofs = gifts.filter((g) => g.roof);
      expect(roofs).toHaveLength(roofChests(region));
      expect(new Set(roofs.map((g) => g.house)).size).toBe(roofs.length);
      expect(new Set(roofs.map((g) => g.kind)).size).toBe(roofs.length);
      if (!region)
        expect(roofs.some((g) => prizes[g.kind].key === "feather")).toBe(true);
      expect(new Set(gifts.map((g) => g.kind)).size).toBe(prizes.length);
      expect(
        gifts.filter((g) => prizes[g.kind].key === "aid").length,
      ).toBeGreaterThanOrEqual(3);
      const street = gifts.filter((g) => !g.house);
      for (const g of street) {
        expect(homes.some((h) => covers(h, g, 3))).toBe(false);
        expect(
          gifts.some((o) => o !== g && Math.hypot(o.x - g.x, o.z - g.z) < 8),
        ).toBe(false);
        expect(prizes[g.kind].key).not.toBe("broth");
      }
      for (const h of homes) {
        expect(m.snacks.some((s) => s.golden && covers(h, s, -1))).toBe(true);
        expect(
          gifts.some((g) => !g.roof && g.house === h && covers(h, g, -1)),
        ).toBe(true);
      }
      m.world.step();
      for (const item of [...m.snacks, ...gifts]) {
        const { x, z } = item;
        const floor = "kind" in item ? giftHeight(region, item) : item.y!;
        const ray = new R.Ray({ x, z, y: floor + 1.55 }, { x: 0, y: -1, z: 0 });
        const hit = m.world.castRay(
          ray,
          3,
          true,
          R.QueryFilterFlags.ONLY_FIXED,
        );
        expect(hit?.timeOfImpact).toBeCloseTo(1.55, 1);
        expect(Math.hypot(x, z)).toBeLessThan(size);
      }
    } finally {
      m.dispose();
    }
  }
});
it("repeats a seed but changes loot across rematches", () => {
  const sample = (seed: number) => {
    const m = new Match(seed, 1);
    try {
      return [
        m.terrain.gifts.map((g) => [g.kind, g.x, g.z]),
        m.snacks.map((s) => [s.x, s.z]),
        m.terrain.gifts
          .filter((g) => g.roof)
          .map((g) => shelters(1).indexOf(g.house!))
          .sort(),
      ];
    } finally {
      m.dispose();
    }
  };
  const a = sample(173),
    b = sample(174);
  expect(a).toEqual(sample(173));
  expect(a[0]).not.toEqual(b[0]);
  expect(a[1]).not.toEqual(b[1]);
  expect(a[2]).not.toEqual(b[2]);
});
it("keeps magnet pickups on the same level and blocks them through walls", () => {
  const h = shelters(0).find((h) => h.loft)!;
  const at = { ...houseWorld(h, h.width / 2 - 1.6, 0), y: h.y + 0.52 };
  const inside = { ...houseWorld(h, h.width / 2 - 1.6, 3), y: h.y, wait: 0 };
  expect(canReachBone(0, at, false, inside)).toBe(false);
  expect(canReachBone(0, at, true, inside)).toBe(true);
  expect(canReachBone(0, at, true, { ...inside, y: h.y + 3.08 })).toBe(false);
  expect(
    canReachBone(0, at, true, {
      ...houseWorld(h, h.width / 2 + 1, 0),
      wait: 0,
      y: h.y,
    }),
  ).toBe(false);
});
function fixture() {
  const m = new Match(321, 0);
  for (const p of m.pups) p.brain = 100;
  m.terrain.gifts.length = m.snacks.length = 0;
  m.player.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
  return m;
}
it("leaves first aid for an injured dog", () => {
  const m = fixture();
  try {
    const kind = prizes.findIndex((p) => p.key === "aid");
    const gift = { x: 0, z: 20, r: 1, kind, wait: 0 };
    m.terrain.gifts.push(gift);
    m.advance(still);
    expect(gift.wait).toBe(0);
    m.player.hp = 5;
    m.advance(still);
    expect(m.player.hp).toBe(100);
    expect(gift.wait).toBe(68);
  } finally {
    m.dispose();
  }
});
it("grants distinct timed effects and reserves full healing for first aid", () => {
  const m = fixture(),
    p = m.player;
  try {
    for (const [kind, prize] of prizes.entries()) {
      p.hp = 11;
      m.terrain.gifts.push({ x: 0, z: 20, r: 1, kind, wait: 0 });
      m.advance(still);
      expect(m.terrain.gifts.at(-1)!.wait).toBeGreaterThan(30);
      expect(p.hp).toBeCloseTo(prize.key === "aid" ? 100 : 19, 0);
      if (prize.key === "charge") expect(p.charge).toBe(100);
      else if (prize.key !== "aid") expect(p[prize.key]).toBe(prize.seconds);
    }
    expect(p.bubble).toBeGreaterThan(13);
    p.hp = 64;
    p.lastHurt = m.time;
    p.endless = 0;
    p.stamina = 30;
    m.advance({ ...still, jump: true });
    expect(p.velocity.y).toBeGreaterThan(7.7);
    expect(p.stamina).toBeCloseTo(30 + 40 * step);
    for (let i = 0; i < 60; i++) m.advance(still);
    expect(p.hp).toBe(64);
    for (let i = 0; i < 120; i++) m.advance(still);
    expect(p.hp).toBeCloseTo(67, 0);
    m.time = 75;
    m.advance(still);
    expect(p.hp).toBeLessThan(67);
  } finally {
    m.dispose();
  }
});
it("rewards ordinary and golden biscuits and keeps campers from farming the same chest", () => {
  const m = fixture(),
    p = m.player;
  try {
    p.hp = 18;
    for (const golden of [false, true]) {
      m.snacks.push({ x: 0, z: 20, golden, wait: 0 });
      m.advance(still);
      expect(p.hp).toBe(golden ? 54 : 30);
      expect(p.charge).toBe(golden ? 33 : 11);
    }
    const box = { x: 0, z: 20, kind: 0, r: 1, wait: 0 };
    m.terrain.gifts.push(box);
    m.advance(still);
    box.wait = step / 2;
    m.advance(still);
    expect(box.wait).toBeGreaterThan(0);
    p.body.setTranslation({ x: 10, y: 0.52, z: 20 }, true);
    box.wait = step / 2;
    m.advance(still);
    expect(box).toMatchObject({ wait: 0, x: 0, z: 20 });
  } finally {
    m.dispose();
  }
});
it("uses the empowered bite when the teeth make contact", () => {
  const m = fixture();
  try {
    m.player.power = 4;
    m.pups[1].body.setTranslation({ x: 1.55, y: 0.52, z: 20 }, true);
    m.advance({ ...still, bite: true });
    for (let i = 0; i < 14; i++) m.advance(still);
    expect(m.pups[1].hp).toBe(66);
  } finally {
    m.dispose();
  }
});
it("builds a finite, embossed biscuit mesh for instancing", () => {
  const mesh = biscuit();
  mesh.computeBoundingSphere();
  expect(mesh.boundingSphere!.radius).toBeGreaterThan(0.44);
  expect(mesh.boundingSphere!.radius).toBeLessThan(0.56);
  expect(mesh.attributes.color.count).toBe(mesh.attributes.position.count);
  mesh.dispose();
});

it("pulls nearby bones into a single pickup without consuming distant ones", () => {
  const m = fixture();
  try {
    const p = m.player;
    p.hp = 45;
    p.magnet = 3;
    for (const x of [-4, 3, 7]) m.snacks.push({ x, z: 20, wait: 0 });
    m.advance(still);
    expect(m.snacks.map((s) => s.pulled?.by)).toEqual([0, 0, undefined]);
    expect(m.events.filter((e) => e.kind === "snack")).toMatchObject([
      { value: 24, fuel: 22 },
    ]);
    expect(p.hp).toBe(69);
  } finally {
    m.dispose();
  }
});

it("keeps loot models away from the near plane of the chase camera", () => {
  const camera = new Vector3(3, 5, 6);
  expect(pickupScale(camera, 3, 5, 6)).toBe(0);
  expect(pickupScale(camera, 3, 5, 4.5)).toBe(0);
  for (let d = 1.6; d < 6; d += 0.1)
    expect(pickupScale(camera, 3, 5, 6 - d) / d).toBeLessThan(0.236);
  expect(pickupScale(camera, 3, 5, 0)).toBe(1);
});

it("fades distant treats and cases without hiding rooftop loot during the drop", () => {
  const eye = new Vector3(0, 92, 0);
  for (const reach of [56, 65, 140]) {
    expect(pickupScale(eye, 0, 0, 0, reach)).toBe(1);
    expect(pickupScale(eye, reach * 0.89, 0, 0, reach)).toBeCloseTo(0.5);
    expect(pickupScale(eye, reach, 0, 0, reach)).toBe(0);
  }
});
