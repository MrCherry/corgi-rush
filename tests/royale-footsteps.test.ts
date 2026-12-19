import { beforeAll, afterEach, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Bone, Matrix4 } from "three";
import { Match, still } from "../src/royale/match";
import { deckY } from "../src/royale/ground";
import { Motion } from "../src/royale/motion";
import { Footsteps } from "../src/royale/audio/footsteps";
import { paws } from "../src/royale/audio/paws";
import { step } from "../src/royale/physics";

let m: Match;
beforeAll(async () => {
  await R.init();
});
afterEach(() => m.dispose());

function setup(region = 0) {
  m = new Match(77, region);
  const motion = new Motion();
  const camera = new Matrix4();
  const rigs = m.pups.map((p) => {
    p.brain = 100;
    return { pawStrikes: 0, paws: Array.from({ length: 4 }, () => new Bone()) };
  });
  const calls: {
    group: string;
    take: number;
    gain: number;
    pan: number;
    delay: number;
    voice: boolean;
  }[] = [];
  const audio = new Footsteps(
    ([take], gain, pan, _rate, delay, _muffled, voice) => {
      const group = Object.keys(paws).find((k) =>
        paws[k as keyof typeof paws].some(([start]) => start === take),
      )!;
      calls.push({ group, take, gain, pan, delay, voice });
    },
  );
  motion.capture(m, true);
  motion.sample(m, 1);
  const tick = () => audio.update(m, motion, rigs, camera, step);
  return {
    calls,
    rigs,
    camera,
    audio,
    motion,
    tick,
    pose: motion.dogs[0].pose,
  };
}

it("plays each planted paw on its own surface and offsets diagonal pairs", () => {
  const { rigs, pose, tick, calls } = setup();
  rigs[0].paws[0].matrixWorld.makeTranslation(0, deckY(0) + 0.094, 0);
  rigs[0].paws[3].matrixWorld.makeTranslation(0, 0.094, 0);
  pose.speed = 3;
  for (let i = 0; i < 9; i++) {
    rigs[0].pawStrikes = 9;
    tick();
    rigs[0].pawStrikes = 0;
    tick();
  }
  expect(calls).toHaveLength(18);
  const [front, hind] = calls;
  expect(front.group).toBe("wood");
  expect(hind.group).toBe("dirt");
  expect(hind.delay).toBeGreaterThan(front.delay);
  expect(hind.gain).toBeLessThan(front.gain);
  const dirt = calls.filter((c) => c.group === "dirt");
  expect(new Set(dirt.slice(0, 8).map((c) => c.take)).size).toBe(8);
  expect(dirt[7].take).not.toBe(dirt[8].take);
});

it("plays one landing after an actual jump, with no footfalls during flight", () => {
  const { motion, rigs, tick, calls } = setup();
  m.player.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
  motion.capture(m, true);
  for (let i = 0; i < 60; i++) {
    m.advance({ ...still, jump: i === 0 });
    motion.capture(m);
    motion.sample(m, 1);
    const air = motion.dogs[0].pose.airborne;
    rigs[0].pawStrikes = air ? 15 : 0;
    tick();
    if (air) expect(calls).toHaveLength(0);
  }
  expect(calls.filter((c) => c.group === "land")).toHaveLength(1);
  expect(calls.filter((c) => !["tag", "land"].includes(c.group))).toHaveLength(
    2,
  );
});

it("uses the last descent speed and cancels pending falls on reset or ragdoll", () => {
  const { pose, tick, calls, audio } = setup();
  function descend(speed: number) {
    pose.airborne = true;
    pose.verticalSpeed = -26;
    tick();
    pose.verticalSpeed = -speed;
    for (let i = 0; i < 10; i++) tick();
    pose.airborne = false;
  }
  descend(3);
  tick();
  descend(9);
  tick();
  const impacts = calls.filter((c) => c.group === "land");
  expect(impacts).toHaveLength(2);
  expect(impacts[0].gain).toBeLessThan(impacts[1].gain);
  calls.length = 0;
  descend(6);
  audio.reset();
  tick();
  descend(6);
  pose.limp = 1;
  tick();
  pose.limp = 0;
  tick();
  expect(calls).toHaveLength(0);
});

it("pans nearby steps relative to the camera and culls distant runners", () => {
  const { motion, camera, rigs, tick, calls } = setup();
  motion.dogs[0].at.set(0, 0.52, 20);
  motion.dogs[1].at.set(1, 0.52, 20);
  rigs[1].pawStrikes = 1;
  tick();
  camera.makeRotationY(Math.PI);
  tick();
  motion.dogs[1].at.x = 14;
  tick();
  expect(calls).toHaveLength(2);
  expect(calls[0].pan).toBeGreaterThan(0);
  expect(calls[1].pan).toBeLessThan(0);
});

it("breathes after a sustained sprint, recovers at rest and does not invent steps", () => {
  const { pose, tick, calls } = setup();
  pose.speed = 11;
  for (let i = 0; i < 150; i++) tick();
  expect(calls.some((c) => c.group === "pant")).toBe(true);
  expect(calls.every((c) => c.voice)).toBe(true);
  pose.speed = 0;
  tick();
  calls.length = 0;
  for (let i = 0; i < 240; i++) tick();
  expect(calls.some((c) => c.group === "breath")).toBe(true);
  calls.length = 0;
  for (let i = 0; i < 120; i++) tick();
  expect(calls).toHaveLength(0);
});

it("layers a single entry splash over repeated paw strikes in shallow water", () => {
  const { motion, rigs, calls, tick } = setup(4);
  motion.dogs[0].at.set(0, 0.52, 0);
  motion.dogs[0].pose.clearance = 0;
  rigs[0].pawStrikes = 1;
  for (let i = 0; i < 32; i++) tick();
  expect(calls.filter((c) => c.group === "wade")).toHaveLength(1);
  expect(calls.filter((c) => c.group === "water")).toHaveLength(32);
});
