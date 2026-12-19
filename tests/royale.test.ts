import { beforeAll, describe, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, ring, still } from "../src/royale/match";
import { step } from "../src/royale/physics";
beforeAll(async () => {
  await R.init();
});

describe("Pinepeak battle royale", () => {
  it("lets a stationary bite turn, connect once, tumble and recover", () => {
    const match = new Match(2);
    const target = match.pups[1];
    match.pups.forEach((p) => (p.brain = 100));
    match.player.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
    target.body.setTranslation({ x: 1.55, y: 0.52, z: 20 }, true);
    const bodies = match.world.bodies.len();
    match.advance({ ...still, bite: true });
    for (let i = 0; i < 12; i++) match.advance(still);
    expect(target.hp).toBe(75);
    expect(target.tumble?.pose()).toHaveLength(6);
    expect(match.world.impulseJoints.len()).toBe(5);
    expect(match.player.charge).toBeGreaterThan(0);
    expect(match.world.bodies.len()).toBe(bodies + 6);
    for (let i = 0; i < 70; i++) match.advance(still);
    expect(target.tumble).toBeUndefined();
    expect(match.world.impulseJoints.len()).toBe(0);
    expect(match.world.bodies.len()).toBe(bodies);
    expect(target.pos.y).toBeCloseTo(target.floor + 0.52, 1);
    match.dispose();
  });
  it("rewards uninterrupted dancing, consumes the full meter, and ends fury", () => {
    const match = new Match(3);
    match.pups.forEach((p) => (p.brain = 100));
    match.advance({ ...still, dance: true });
    for (let i = 0; i < 365; i++) match.advance(still);
    expect(match.player.charge).toBe(100);
    expect(
      match.events.filter((e) => e.id === 0 && e.kind === "pulse"),
    ).toHaveLength(3);
    match.advance({ ...still, rage: true });
    expect(match.player.fury).toBeGreaterThan(6);
    expect(match.player.charge).toBe(0);
    expect(match.player.dancing).toBe(0);
    for (let i = 0; i < 430; i++) match.advance(still);
    expect(match.player.fury).toBe(0);
    match.dispose();
  });
  it("keeps the first 12 seconds safe, then contracts to sudden death", () => {
    expect(ring(12)).toBe(22);
    expect(ring(60)).toBeLessThan(12);
    expect(ring(105)).toBe(0);
  });
  it("finishes complete seeded matches with one winner and no orphan joints", () => {
    for (const seed of [42, 88, 781]) {
      const match = new Match(seed);
      for (let i = 0; i < 110 / step && !match.done; i++) {
        match.advance();
      }
      expect(match.done).toBe(true);
      expect(match.alive).toBe(1);
      expect(match.pups.filter((p) => p.hp > 0)).toHaveLength(1);
      expect(new Set(match.pups.map((p) => p.place)).size).toBe(16);
      expect(match.events.filter((e) => e.kind === "out")).toHaveLength(15);
      for (let i = 0; i < 160; i++) match.settle();
      expect(match.world.impulseJoints.len()).toBe(0);
      for (const p of match.pups)
        expect(Number.isFinite(p.pos.x + p.pos.y + p.pos.z)).toBe(true);
      match.dispose();
    }
  });
});
