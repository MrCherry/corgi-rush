import { readFileSync } from "node:fs";
import R from "@dimforge/rapier3d-compat";
import { Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it, vi } from "bun:test";
import { loadDogs } from "../src/royale/dog";
import { createWorld, runner, step, Tumble } from "../src/royale/physics";
import { Match } from "../src/royale/match";
import { Motion } from "../src/royale/motion";

let createDog: Awaited<ReturnType<typeof loadDogs>>;
beforeAll(async () => {
  await R.init();
  const data = readFileSync("public/royale/dog/shortstack.glb");
  const model = await new GLTFLoader().parseAsync(
    Uint8Array.from(data).buffer,
    "",
  );
  const loader = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockResolvedValue(model);
  try {
    createDog = await loadDogs();
  } finally {
    loader.mockRestore();
  }
});

describe("impact, bracing and recovery", () => {
  it("keeps paws on a steep climb until a real launch or a gap below the feet", () => {
    const match = new Match(77);
    try {
      const motion = new Motion();
      const p = match.player;
      p.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      p.body.setTranslation({ ...p.pos, y: p.floor + 0.52 }, true);
      p.body.setLinvel({ x: 0, y: 6.4, z: 9 }, true);
      motion.capture(match, true);
      motion.sample(match, 1);
      const { pose } = motion.dogs[p.id];
      expect(pose.airborne).toBe(false);
      p.launching = true;
      motion.capture(match);
      motion.sample(match, 0.5);
      expect(pose.airborne).toBe(true);
      p.launching = false;
      p.body.setLinvel({ x: 0, y: -1, z: 0 }, true);
      p.body.setTranslation({ ...p.pos, y: p.floor + 1 }, true);
      motion.capture(match);
      motion.sample(match, 1);
      expect(pose.airborne).toBe(true);
    } finally {
      match.dispose();
    }
  });
  it("starts a sore paw once and leaves the next hit to its own reaction", () => {
    const match = new Match(77);
    try {
      const motion = new Motion();
      const p = match.player;
      motion.capture(match, true);
      p.sore = 0.9;
      p.lastHurt = 1;
      motion.capture(match);
      motion.sample(match, 0.5);
      const pose = motion.dogs[p.id].pose;
      expect(pose.sore).toBe(0.9);
      p.sore -= step;
      motion.capture(match);
      motion.sample(match, 0.75);
      expect(pose.sore).toBeCloseTo(0.9 - 0.75 * step);
      expect(pose.hit).toBeUndefined();
      p.sore = 0;
      p.lastHurt = 1.1;
      motion.capture(match);
      motion.sample(match, 0.5);
      expect(pose.sore).toBe(0);
      motion.sample(match, 1);
      expect(pose.hit?.age).toBeCloseTo(0);
    } finally {
      match.dispose();
    }
  });

  it("samples both sides of a bite on the same tick through slow motion", () => {
    const match = new Match(77);
    try {
      const motion = new Motion();
      const [attacker, victim] = match.pups;
      for (const p of match.pups) p.brain = 100;
      match.snacks.length = 0;
      attacker.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      attacker.facing = Math.PI;
      victim.body.setTranslation({ x: 0, y: 0.52, z: 18.4 }, true);
      victim.facing = Math.PI / 2;
      motion.capture(match, true);
      for (let i = 0; i < 18 && !attacker.connected; i++) {
        match.advance({ x: 0, z: 0, bite: i === 0 });
        motion.capture(match);
      }
      expect(victim.tumble).toBeDefined();
      motion.sample(match, 1);
      const [source, target] = motion.dogs;
      expect(source.pose.biteContact).toBeCloseTo(0);
      expect(target.pose.hit?.age).toBeCloseTo(0);
      expect(target.pose.hit?.x).toBeGreaterThan(0.9);
      for (let tick = 1; tick <= 4; tick++) {
        match.settle();
        motion.capture(match);
        motion.sample(match, 0.5);
        const age = (tick - 0.5) * step;
        expect(source.pose.biteContact).toBeCloseTo(age, 6);
        expect(target.pose.hit?.age).toBeCloseTo(age, 6);
      }
      for (let tick = 0; tick < 18; tick++) {
        match.settle();
        motion.capture(match);
      }
      motion.sample(match, 1);
      expect(target.pose.hit).toBeUndefined();
      expect(source.pose.biteContact).toBeUndefined();
    } finally {
      match.dispose();
    }
  });

  it("uses the contact lever and carries incoming velocity without moving the chest", () => {
    const world = createWorld(0);
    try {
      for (const side of [-1, 1]) {
        const body = runner(world, side * 3, 26, 0, 0);
        const origin = body.translation();
        body.setLinvel({ x: 0, y: 0, z: 3 }, true);
        const hit = new Tumble(world, body, 0, 1, 0, 4.7, 0.7, 0, {
          x: origin.x - 0.25,
          y: origin.y + 0.2,
          z: origin.z + side * 0.4,
          dx: 1,
          dz: 0,
        });
        expect(hit.links[0].translation()).toEqual(origin);
        expect(hit.links[0].angvel().y * side).toBeGreaterThan(1);
        expect(hit.links[0].linvel().z).toBeGreaterThan(0.1);
        expect(hit.links[0].angvel().z).not.toEqual(hit.links[1].angvel().z);
      }
    } finally {
      world.free();
    }
  });

  it.each([
    [1, 0, 10],
    [0, 1, 4.7],
    [0, -1, 10],
  ])(
    "poses the shipped rig through a %i, %i impact with power %f",
    (dx, dz, power) => {
      const match = new Match(52);
      try {
        const motion = new Motion();
        const p = match.player;
        // Use the level ground past the ring to isolate the rig from other dogs.
        p.facing = 0;
        p.body.setRotation(new Quaternion(), true);
        p.body.setTranslation({ x: 0, y: 0.52, z: match.size + 6 }, true);
        p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        motion.capture(match, true);
        const dog = createDog(0, 0xab3411, 0);
        const torso = dog.root.getObjectByName("body")!;
        const pawNames = ["pawFL", "pawFR", "pawBL", "pawBR"];
        const paws = pawNames.map((name) => dog.root.getObjectByName(name)!);
        const point = new Vector3();
        const view = motion.dogs[0];
        const time = power > 6 ? 1.05 : 0.7;
        let clock = 0,
          turn = 0,
          neck = 0,
          minPaw = 1,
          largestRoll = 0;
        function render(t: number) {
          motion.sample(match, t);
          const { at, pose } = view;
          pose.time = clock += step / 2;
          pose.dt = step / 2;
          const y = at.y - 0.52;
          dog.root.position.set(
            at.x,
            Math.max(-0.25, y) * (y < 0 ? pose.limp : 1),
            at.z,
          );
          const before = torso.quaternion.clone();
          dog.pose(pose);
          dog.root.updateMatrixWorld(true);
          turn = Math.max(turn, torso.quaternion.angleTo(before));
          largestRoll = Math.max(
            largestRoll,
            torso.quaternion.angleTo(new Quaternion()),
          );
          for (const paw of paws)
            minPaw = Math.min(minPaw, paw.getWorldPosition(point).y);
          if (pose.parts) {
            const [chest, head] = pose.parts.map(
              ({ qx, qy, qz, qw }) => new Quaternion(qx, qy, qz, qw),
            );
            neck = Math.max(neck, chest.angleTo(head));
          }
        }
        for (let i = 0; i < 36; i++) render(1);
        const count = match.world.bodies.len();
        const fall = (p.tumble = new Tumble(
          match.world,
          p.body,
          0,
          dx,
          dz,
          power,
          time,
          0,
        ));
        expect(match.world.impulseJoints.len()).toBe(5);
        let steps = 0;
        while (p.tumble && steps++ < 96) {
          const position = p.pos;
          if (fall.update()) {
            p.tumble = undefined;
            expect(p.pos).toEqual(position);
            expect(match.world.bodies.len()).toBe(count);
            expect(match.world.impulseJoints.len()).toBe(0);
          }
          match.world.step();
          motion.capture(match);
          render(0.5);
          render(1);
        }
        expect(steps).toBe(Math.round(time / step));
        expect(neck).toBeGreaterThan(0.05);
        expect(neck).toBeLessThan(0.84);
        expect(largestRoll).toBeGreaterThan(power > 6 ? 1 : 0.32);
        expect(turn).toBeLessThan(0.24);
        expect(minPaw).toBeGreaterThan(0.05);
        for (let i = 0; i < 45; i++) {
          match.world.step();
          motion.capture(match);
          render(0.5);
          render(1);
        }
        expect(torso.quaternion.angleTo(new Quaternion())).toBeLessThan(0.08);
        for (const paw of paws)
          expect(paw.getWorldPosition(point).y).toBeCloseTo(0.094, 1);
      } finally {
        match.dispose();
      }
    },
  );

  it("interpolates the last airborne stride and touchdown with the rig", () => {
    const match = new Match(76);
    try {
      const motion = new Motion();
      const p = match.player;
      p.body.setTranslation({ x: 0, y: 0.76, z: match.size + 6 }, true);
      p.body.setLinvel({ x: 0, y: -4, z: 0 }, true);
      p.facing = Math.PI - 0.03;
      motion.capture(match, true);
      p.body.setTranslation({ x: 0, y: 0.52, z: match.size + 6 }, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.facing = -Math.PI + 0.03;
      motion.capture(match);
      motion.sample(match, 0.5);
      const view = motion.dogs[0];
      expect(view.heading).toBeCloseTo(Math.PI);
      expect(view.pose.clearance).toBeCloseTo(0.12);
      expect(view.pose.verticalSpeed).toBeCloseTo(-2);
      expect(view.pose.airborne).toBe(true);
      motion.sample(match, 1);
      expect(view.pose.airborne).toBe(false);
      expect(view.pose.clearance).toBeCloseTo(0);
    } finally {
      match.dispose();
    }
  });

  it("transfers a fall from the high deck without killing downward velocity", () => {
    const world = createWorld(0);
    try {
      const body = runner(world, 0, 0, 0, 0);
      const fall = new Tumble(world, body, 0, 0, 1, 9, 0.7, 0);
      for (let i = 0; i < 41; i++) {
        expect(fall.update()).toBe(false);
        world.step();
      }
      const chest = fall.links[0],
        at = chest.translation(),
        v = chest.linvel();
      expect(at.y).toBeGreaterThan(1);
      expect(v.y).toBeLessThan(-1);
      expect(fall.update()).toBe(true);
      expect(body.translation()).toEqual(at);
      expect(body.linvel()).toEqual(v);
    } finally {
      world.free();
    }
  });
});
