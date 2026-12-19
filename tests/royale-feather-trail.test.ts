import R from "@dimforge/rapier3d-compat";
import { Vector3 } from "three";
import { beforeAll, expect, it } from "bun:test";
import { FeatherTrail } from "../src/royale/collectibles";
import { Match, still } from "../src/royale/match";
import { Motion } from "../src/royale/motion";
import { step } from "../src/royale/physics";

beforeAll(async () => {
  await R.init();
});

it("releases a bounded feather trail in the air and lets it fade after landing", () => {
  const m = new Match(321, 0),
    motion = new Motion();
  const trail = new FeatherTrail(m.pups.length);
  const camera = new Vector3(0, 2, 15);
  const frame = (jump = false) => {
    m.advance(jump ? { ...still, jump } : still);
    motion.capture(m);
    motion.sample(m, 1);
    trail.update(m, step, motion, camera);
  };
  try {
    for (const p of m.pups) p.brain = 100;
    m.terrain.gifts.length = m.snacks.length = 0;
    m.player.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
    m.player.feather = 16;
    motion.capture(m, true);
    frame();
    expect(trail.visible).toBe(false);
    frame(true);
    expect(trail.count).toBe(1);
    const first = trail.instanceMatrix.array.slice(12, 15);
    for (let i = 0; i < 6; i++) frame();
    expect(trail.instanceMatrix.array.slice(12, 15)).not.toEqual(first);
    let peak = 0;
    for (let i = 0; i < 180; i++) {
      frame();
      peak = Math.max(peak, trail.count);
    }
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(5);
    expect(trail.visible).toBe(false);
    m.player.feather = 0;
    frame(true);
    expect(motion.dogs[0].pose.airborne).toBe(true);
    expect(trail.count).toBe(0);
    m.player.feather = 16;
    frame();
    expect(trail.visible).toBe(true);
    trail.reset();
    expect(trail.count).toBe(0);
    expect(trail.visible).toBe(false);
  } finally {
    m.dispose();
  }
});
