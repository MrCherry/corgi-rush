import { decide } from "../src/royale/brain";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "bun:test";
import { Match, still, stormRadius } from "../src/royale/match";
import { regions } from "../src/royale/regions";
import { elevationAt } from "../src/royale/ground";
import { covers, shelters } from "../src/royale/shelters";
import { groves } from "../src/royale/groves";

beforeAll(async () => {
  await R.init();
});

const arenas = regions.map((_, i) => i);

it.each(arenas)("uses four contractions on a 192 m arena %i", (region) => {
  expect(stormRadius(62, 192, region)).toBe(192);
  expect(stormRadius(216, 192, region)).toBeCloseTo(192 * 0.17);
  expect(stormRadius(257, 192, region)).toBe(0);
});

it.each(arenas)(
  "moves each ring to its announced position on arena %i",
  (region) => {
    const m = new Match(289, region);
    try {
      m.time = 55;
      expect(m.center).toEqual({ x: 0, z: 0 });

      m.time = 0;
      m.flyIn();
      while (m.nextCircle) {
        const next = m.nextCircle;
        const start = m.center;
        m.time = next.start;
        expect(m.center).toEqual(start);
        const travel = Math.hypot(next.x - start.x, next.z - start.z);
        expect(travel).toBeGreaterThan(0);
        expect(travel + next.radius).toBeLessThan(m.radius);

        m.time = (next.start + next.end) / 2;
        expect(m.center.x).toBeCloseTo((start.x + next.x) / 2);
        expect(m.center.z).toBeCloseTo((start.z + next.z) / 2);

        m.time = next.end;
        expect(m.center.x).toBeCloseTo(next.x);
        expect(m.center.z).toBeCloseTo(next.z);
        expect(m.radius).toBeCloseTo(next.radius);
      }
      expect(m.radius).toBe(0);
    } finally {
      m.dispose();
    }
  },
);

function findFinish(seed: number) {
  const m = new Match(seed);
  try {
    m.flyIn();
    m.time = 257;
    const end = m.center;
    expect(shelters(0).some((h) => covers(h, end, 2))).toBe(false);
    for (const obstacle of [...groves(0), ...m.terrain.posts])
      expect(
        Math.hypot(end.x - obstacle.x, end.z - obstacle.z),
      ).toBeGreaterThan(obstacle.r + 2);
    return end;
  } finally {
    m.dispose();
  }
}

it("repeats an open finish for one seed and spreads nearby seeds across districts", () => {
  expect(findFinish(42)).toEqual(findFinish(42));
  const sectors = [41, 42, 43, 44, 45, 46].map((seed) => {
    const { x, z } = findFinish(seed);
    return Math.floor((Math.atan2(x, z) * 4) / Math.PI);
  });
  expect(new Set(sectors).size).toBeGreaterThanOrEqual(3);
});

it("heals inside the moving ring and damages the dog at the old origin", () => {
  const m = new Match(77);
  try {
    m.flyIn();
    while (m.flight!.active && !m.done)
      m.advance({ ...still, deploy: m.flight!.player.canDeploy });

    m.time = 255;
    const { x, z } = m.center;
    const rival = m.pups[1];
    rival.body.setTranslation({ x: 0, z: 0, y: 0.52 }, true);
    m.player.body.setTranslation(
      { x, z, y: elevationAt(0, x, z) + 0.52 },
      true,
    );
    m.player.hp = 50;
    m.player.broth = 1;
    const hp = rival.hp;

    expectScoutToReturn(m);
    m.advance(still);
    expect(m.player.hp).toBeGreaterThan(50);
    expect(rival.hp).toBeLessThan(hp);
  } finally {
    m.dispose();
  }
});

function expectScoutToReturn(m: Match) {
  const { x, z } = m.center;
  const scout = m.pups[2];
  const scale = 1 - 2.8 / Math.hypot(x, z);
  scout.body.setTranslation(
    {
      x: x * scale,
      z: z * scale,
      y: elevationAt(0, x * scale, z * scale) + 0.52,
    },
    true,
  );
  const move = decide(m, scout);
  expect(move.x * x + move.z * z).toBeGreaterThan(0);
}
