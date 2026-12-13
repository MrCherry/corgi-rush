import { beforeAll, describe, expect, it } from "vitest";
import R from "@dimforge/rapier3d-compat";
import { Match, still, stormRadius, packSize } from "../src/royale/match";
import { doorsOpen, lastExit } from "../src/royale/drop";
import { step, createWorld } from "../src/royale/physics";
import { regions } from "../src/royale/regions";
import { below, elevationAt } from "../src/royale/ground";
import { groves, firstTree } from "../src/royale/groves";
import {
  shelters,
  houseWorld,
  covers,
  obstructed,
} from "../src/royale/shelters";

beforeAll(async () => {
  await R.init();
});

for (const [region, arena] of regions.entries())
  describe(arena.name, () => {
    it("carries the full pack from the hold to independently opening wings and safe landings", () => {
      const m = new Match(289 + region, region);
      m.flyIn();
      const f = m.flight!;
      expect(f.seats).toHaveLength(16);
      for (const p of m.pups) {
        expect(f.z - p.pos.z).toBeGreaterThan(2.8);
        expect(p.pos.y).toBeGreaterThan(50);
        expect(p.body.isEnabled()).toBe(false);
      }
      let most = 0;
      for (let i = 0; i < 52 / step && f.active; i++) {
        m.advance(still);
        most = Math.max(most, f.seats.filter((s) => s.canopy > 0.95).length);
        if (f.grounded === 0) expect(m.time).toBe(0);
        for (const s of f.seats)
          if (s.landed === f.time) {
            const p = m.pups[f.seats.indexOf(s)];
            expect(p.body.isEnabled()).toBe(true);
            expect(p.hp).toBe(100);
            expect(Math.hypot(p.pos.x, p.pos.z)).toBeLessThan(m.size);
            expect(p.pos.y - p.floor).toBeCloseTo(0.52, 1);
          }
      }
      expect(f.grounded).toBe(packSize);
      expect(most).toBeGreaterThanOrEqual(4);
      expect(most).toBeLessThan(packSize);
      for (let i = 2; i < f.seats.length; i++) {
        expect(f.seats[i].exited - f.seats[i - 1].exited).toBeGreaterThan(
          region === 0 ? 0.89 : 0.36,
        );
      }
      if (!region) {
        expect(f.deadline).toBe(lastExit);
        expect(f.seats[15].exited - f.seats[1].exited).toBeGreaterThan(19);
        expect(f.seats[1].landed).toBeLessThan(f.seats[15].exited);
      }
      expect(f.player.exited).toBeCloseTo(f.deadline, 1);
      expect(f.player.turnAt(f.time)).toBeCloseTo(Math.PI);
      expect(Math.hypot(m.player.pos.x, m.player.pos.z)).toBeLessThan(
        0.78 * m.size,
      );
      for (const s of f.seats) {
        expect(s.exited).toBeGreaterThanOrEqual(doorsOpen);
        expect(s.deployed).toBeGreaterThan(s.exited);
        expect(s.landed).toBeGreaterThan(s.deployed + 1);
      }
      expect(m.radius).toBe(m.size);
      m.dispose();
    });
    it("has two passable doors, solid walls, landable roofs and a supply in each building", () => {
      const m = new Match(40, region);
      const world = createWorld(region);
      world.step();
      const homes = shelters(region);
      expect(homes.length).toBeGreaterThanOrEqual(12);
      for (const h of homes) {
        const o = { x: h.x, y: h.y + 2, z: h.z };
        expect(m.terrain.gifts.some((g) => covers(h, g, -0.8))).toBe(true);
        for (const prop of [
          ...m.terrain.posts,
          ...m.terrain.pads,
          ...m.terrain.pools,
        ])
          expect(covers(h, prop, prop.r)).toBe(false);
        for (const sign of [-1, 1]) {
          const end = { ...houseWorld(h, 0, sign * (h.depth / 2 + 1)), y: o.y };
          expect(obstructed(region, o, end)).toBe(false);
          expect(
            world.castRay(
              new R.Ray(o, { x: sign * h.sin, y: 0, z: sign * h.cos }),
              h.depth / 2 + 0.5,
              true,
            ),
          ).toBeNull();
          const wall = {
            ...houseWorld(h, sign * (h.width / 2 + 1), 0),
            y: o.y,
          };
          expect(obstructed(region, o, wall)).toBe(true);
          expect(
            world.castRay(
              new R.Ray(o, { x: sign * h.cos, y: 0, z: -sign * h.sin }),
              h.width / 2,
              true,
            ),
          ).not.toBeNull();
          const at = {
            ...houseWorld(h, 0, sign * h.depth * 0.3),
            y: h.y + h.height + 8,
          };
          const hit = world.castRay(
            new R.Ray(at, { x: 0, y: -1, z: 0 }),
            h.height + 8,
            true,
          );
          expect(at.y - hit!.timeOfImpact).toBeCloseTo(
            below(region, at.x, at.z, at.y),
            2,
          );
          expect(obstructed(region, at, o)).toBe(true);
          expect(below(region, o.x, o.z, o.y)).toBe(
            elevationAt(region, o.x, o.z),
          );
        }
      }
      world.free();
      m.dispose();
    });
    it("completes a seeded airdrop round with a single winner", () => {
      const m = new Match(187 + region, region);
      m.flyIn();
      for (let i = 0; i < 310 / step && !m.done; i++) m.advance();
      expect(m.done).toBe(true);
      expect(m.alive).toBe(1);
      for (let i = 0; i < 160; i++) m.settle();
      expect(m.world.impulseJoints.len()).toBe(0);
      m.dispose();
    }, 20000);
  });

it("accepts a manual jump, opening, steering and accelerated descent", () => {
  function land(dive: boolean) {
    const m = new Match(73, 4);
    m.flyIn();
    const f = m.flight!;
    for (let i = 0; i < 30 / step && m.player.descending; i++) {
      const t = i * step;
      m.advance({
        x: t < 8 ? 1 : 0,
        z: 0,
        jump: i === 6 || i === 360 || i === 384,
        dash: dive,
      });
    }
    const s = f.player;
    expect(s.exited).toBeCloseTo(6, 1);
    expect(s.deployed - s.exited).toBeCloseTo(0.4, 2);
    expect(s.landed).toBeGreaterThan(4);
    expect(s.turnAt(f.time)).toBe(0);
    expect(m.player.pos.x).toBeGreaterThan(15);
    m.dispose();
    return s.landed;
  }
  expect(land(true)).toBeLessThan(land(false) - 2);
});
it("holds the safe area between three contractions", () => {
  expect(stormRadius(26, 100)).toBe(100);
  expect(stormRadius(57, 100)).toBeCloseTo(66);
  expect(stormRadius(69, 100)).toBeCloseTo(66);
  expect(stormRadius(98, 100)).toBeCloseTo(32);
  expect(stormRadius(108, 100)).toBeCloseTo(32);
  expect(stormRadius(136, 100)).toBeCloseTo(0);
});

it("keeps the valley open for exploration and pauses between four contractions", () => {
  const size = regions[0].size;
  expect(size).toBe(192);
  expect(stormRadius(62, size, 0)).toBe(size);
  for (const [end, restart, fraction] of [
    [105, 125, 0.69],
    [162, 180, 0.39],
    [216, 227, 0.17],
  ]) {
    expect(stormRadius(end, size, 0)).toBeCloseTo(size * fraction);
    expect(stormRadius(restart, size, 0)).toBeCloseTo(size * fraction);
  }
  expect(stormRadius(257, size, 0)).toBe(0);
});

it("keeps woodland cover clear of valley entrances", () => {
  expect(shelters(0)).toHaveLength(32);
  expect(groves(0).length).toBeGreaterThan(300);
  for (const tree of groves(0)) {
    expect(shelters(0).some((h) => covers(h, tree, 3))).toBe(false);
    expect(
      firstTree(0, { x: tree.x - 1, z: tree.z }, { x: tree.x + 1, z: tree.z }),
    ).toBe(tree);
  }
});

it("spreads the pack out in the first minute after a manual valley jump", () => {
  const m = new Match(643, 0);
  try {
    m.flyIn();
    let firstFight = Infinity;
    for (let i = 0; i < 90 / step && m.time < 60; i++) {
      m.advance(i === 440 ? { ...still, jump: true } : still);
      if (m.events.some((e) => e.kind === "hit" || e.kind === "bonk"))
        firstFight = Math.min(firstFight, m.time);
      m.events.length = 0;
    }
    expect(m.time).toBeGreaterThanOrEqual(60);
    expect(firstFight).toBeGreaterThan(15);
    expect(firstFight).toBeLessThan(60);
    expect(m.alive).toBeGreaterThanOrEqual(12);
    expect(m.radius).toBe(m.size);
  } finally {
    m.dispose();
  }
}, 20000);
