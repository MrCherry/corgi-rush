import { axes, fromLocal } from "../src/royale/ground";
import { createWorld, runner, Tumble } from "../src/royale/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "bun:test";
import { Match } from "../src/royale/match";
import { Motion } from "../src/royale/motion";

beforeAll(async () => {
  await R.init();
});

it.each([-1, 1])(
  "catches a side bite from %i with the outside paws before rolling over",
  (side) => {
    const match = new Match(77);
    try {
      const [attacker, victim] = match.pups;
      for (const p of match.pups) p.brain = 100;
      attacker.body.setTranslation({ x: -side * 1.6, y: 0.52, z: 20 }, true);
      attacker.facing = (side * Math.PI) / 2;
      victim.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      victim.facing = 0;
      for (let i = 0; i < 18 && !victim.tumble; i++)
        match.advance({ x: 0, z: 0, bite: i === 0 });
      expect(victim.hp).toBe(75);

      let roll = 0,
        support = 0;
      for (let i = 0; i < 20; i++) {
        const [chest, , ...legs] = victim.tumble!.pose();
        roll = Math.max(roll, -side * chest.qz * 2);
        const near = legs[side === 1 ? 0 : 1];
        if (near.y + victim.pos.y - victim.floor < 0.84) support++;
        match.advance({ x: 0, z: 0 });
      }
      expect(roll).toBeGreaterThan(0.18);
      expect(roll).toBeLessThan(0.78);
      expect(support).toBeGreaterThan(6);
      expect(victim.pos.x * side).toBeGreaterThan(0.3);
    } finally {
      match.dispose();
    }
  },
);

it("braces against a sideways shove and settles while still controllable", () => {
  const match = new Match(77);
  try {
    const p = match.player;
    p.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
    p.facing = 0;
    const motion = new Motion();
    match.advance({ x: 0, z: 0 });
    motion.capture(match, true);
    p.body.applyImpulse({ x: 36, y: 0, z: 0 }, true);
    for (let i = 0; i < 6; i++) match.advance({ x: 0, z: 1 });
    motion.capture(match);
    motion.sample(match, 1);
    const pose = motion.dogs[0].pose;
    expect(pose.brace).toBeGreaterThan(0.1);
    expect(p.velocity.z).toBeGreaterThan(1);
    for (let i = 0; i < 60; i++) match.advance({ x: 0, z: 0 });
    motion.capture(match);
    motion.sample(match, 1);
    expect(Math.abs(pose.brace!)).toBeLessThan(0.01);
  } finally {
    match.dispose();
  }
});

it("loads both sides of the stance on a bridge incline and regains footing", () => {
  const world = createWorld(0);
  try {
    const { x, z } = fromLocal(0, 9, 0);
    const body = runner(world, x, z, axes[0], 0);
    const groups = body.collider(0).collisionGroups();
    const hit = new Tumble(world, body, axes[0], 1, 0, 4, 0.7, 0);
    const [, , downhill, uphill] = hit.pose();
    expect(uphill.y - downhill.y).toBeGreaterThan(0.08);
    for (let i = 0; i < 41; i++) {
      world.step();
      hit.update();
    }
    expect(hit.pose()[0].qz).toBeLessThan(-0.06);
    expect(hit.update()).toBe(true);
    expect(body.collider(0).collisionGroups()).toBe(groups);
  } finally {
    world.free();
  }
});
