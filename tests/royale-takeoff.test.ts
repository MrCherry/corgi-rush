import { beforeAll, afterEach, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { Motion } from "../src/royale/motion";
import { step } from "../src/royale/physics";
import {
  readyLine,
  rampDepth,
  rampWidth,
  transportScale,
} from "../src/royale/air/layout";
import { doorsOpen } from "../src/royale/drop";
import { FlightView } from "../src/royale/flight-view";
import { PerspectiveCamera, Vector3 } from "three";

let m: Match;
beforeAll(async () => {
  await R.init();
});
afterEach(() => m.dispose());
function start() {
  m = new Match(92, 0);
  for (const p of m.pups) p.brain = 1000;
}

it.each([16 / 9, 9 / 16])(
  "cuts from the high rear quarter to the wing, then holds the ramp before the green light at aspect %f",
  (aspect) => {
    start();
    m.flyIn();
    const flight = m.flight!;
    const motion = new Motion();
    const view = new FlightView();
    const camera = new PerspectiveCamera(55, aspect);
    const aim = new Vector3();
    motion.capture(m, true);
    function shot(t: number, cinematic = true) {
      while (flight.time + 1e-8 < t) {
        m.advance({ ...still, jump: true, deploy: true });
        motion.capture(m);
      }
      const alpha = 1 - (flight.time - t) / step;
      motion.sample(m, alpha);
      const origin = new Vector3(
        0,
        flight.altitude,
        flight.z + flight.speed * (flight.time - t),
      );
      camera.up.set(1, 0, 0);
      view.update(m, motion, alpha, camera, aim, -3, 5, 1.8, cinematic);
      return {
        eye: camera.position.clone().sub(origin),
        target: aim.clone().sub(origin),
        up: camera.up.clone(),
        fov: camera.fov,
      };
    }

    const staticView = shot(0, false);
    const startView = shot(0);
    const tail = shot(1.949);
    expect(startView.eye.z).toBeGreaterThan(60);
    expect(startView.target.z).toBeCloseTo(-7.11 * transportScale);
    expect(startView.fov).toBeCloseTo(aspect > 1 ? 44.5 : 50.42, 1);
    expect(tail.eye.x).toBeGreaterThan(startView.eye.x);
    expect(tail.eye.y).toBeLessThan(startView.eye.y);
    expect(tail.eye.z).toBeGreaterThan(0);
    const wing = shot(1.951);
    const pass = shot(3.059);
    expect(wing.eye.z).toBeCloseTo(-9.37 * transportScale);
    expect(wing.target.z).toBeCloseTo(-14.08 * transportScale);
    expect(wing.fov).toBeGreaterThan(tail.fov);
    expect(pass.eye.x).toBeLessThan(wing.eye.x);
    expect(pass.eye.y).toBeLessThan(wing.eye.y);
    expect(pass.up.toArray()).toEqual([0, 1, 0]);

    for (const t of [3.061, doorsOpen - 0.06]) {
      const deck = shot(t);
      expect(deck.eye.distanceTo(staticView.eye)).toBeLessThan(1e-6);
      expect(deck.target.distanceTo(staticView.target)).toBeLessThan(1e-6);
      expect(deck.fov).toBe(staticView.fov);
      expect(flight.player.aboard).toBe(true);
      expect(flight.player.deployed).toBe(-1);
    }
  },
);

it.each([16 / 9, 4 / 3, 9 / 16])(
  "locks the entire ramp in frame through approach, waiting and push-off at aspect %f",
  (aspect) => {
    start();
    m.flyIn();
    const flight = m.flight!;
    const motion = new Motion();
    const view = new FlightView();
    const camera = new PerspectiveCamera(55, aspect);
    const aim = new Vector3();
    const origin = new Vector3();
    motion.capture(m, true);
    let framing: number[] | undefined;
    while (flight.player.onDeck) {
      m.advance({ ...still, jump: flight.time > 14 });
      motion.capture(m);
      if (!flight.player.onDeck) break;
      const t = flight.time;
      const alpha = (1 + Math.cos(t * 3)) / 2;
      motion.sample(m, alpha);
      // Simulate fresh movement, zoom, shake and a changing cinematic preset.
      camera.position.set(t, -3, 40);
      camera.up.set(0, 0, 1);
      camera.fov = 70;
      view.update(
        m,
        motion,
        alpha,
        camera,
        aim,
        t * 7,
        t,
        1 + 0.4 * Math.sin(t),
        t >= 4 && t < 8,
      );
      origin.set(
        0,
        flight.altitude,
        flight.z + flight.speed * (1 - alpha) * step,
      );
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const shot = [
        ...camera.position.clone().sub(origin).toArray(),
        ...aim.clone().sub(origin).toArray(),
        ...camera.up.toArray(),
        camera.fov,
      ];
      if (!framing) {
        framing = shot;
        for (const x of [-rampWidth / 2, rampWidth / 2]) {
          const at = origin
            .clone()
            .add(new Vector3(x, 0, 0))
            .project(camera);
          expect(Math.abs(at.x)).toBeLessThan(0.96);
          expect(Math.abs(at.y)).toBeLessThan(0.96);
        }
      }
      const locked = framing;
      expect(shot.every((v, i) => Math.abs(v - locked[i]) < 1e-6)).toBe(true);
      const dog = motion.dogs[0].at.clone().project(camera);
      expect(Math.abs(dog.x)).toBeLessThan(0.84);
      expect(Math.abs(dog.y)).toBeLessThan(0.62);
    }
    expect(flight.player.lifted).toBeGreaterThan(14);
  },
);

it.each([6, 20])(
  "tracks a jump at %is continuously and hands the orbit back to the player",
  (jumpAt) => {
    start();
    m.flyIn();
    const flight = m.flight!;
    const motion = new Motion();
    const view = new FlightView();
    const camera = new PerspectiveCamera(55, 16 / 9);
    const aim = new Vector3();
    while (flight.time < jumpAt) m.advance(still);
    motion.capture(m, true);
    let largestStep = 0;
    let largestFov = 0;
    for (let frame = 0; frame < 135; frame++) {
      m.advance({ ...still, jump: frame === 1 });
      motion.capture(m);
      motion.sample(m, 1);
      const eye = camera.position.clone();
      const lens = camera.fov;
      const angle = flight.player.turnAt(flight.time);
      view.update(m, motion, 1, camera, aim, angle, 0, 1, true);
      if (frame) {
        largestStep = Math.max(largestStep, eye.distanceTo(camera.position));
        largestFov = Math.max(largestFov, Math.abs(lens - camera.fov));
      }
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const dog = motion.dogs[0].at.clone().project(camera);
      expect(Math.abs(dog.x)).toBeLessThan(0.47);
      expect(Math.abs(dog.y)).toBeLessThan(0.52);
    }
    expect(largestStep).toBeLessThan(0.95);
    expect(largestFov).toBeLessThan(0.32);
    for (const angle of [7 * Math.PI, -8 * Math.PI]) {
      view.update(m, motion, 1, camera, aim, angle, 4 * Math.PI, 1, true);
      expect((camera.position.z - aim.z) * Math.cos(angle)).toBeGreaterThan(5);
      expect(camera.up.y).toBeGreaterThan(0.7);
    }
  },
);

it("keeps a close freefall shot and eases back to frame the inflating canopy", () => {
  start();
  m.flyIn();
  const flight = m.flight!;
  const motion = new Motion();
  const view = new FlightView();
  const camera = new PerspectiveCamera(55, 16 / 9);
  const aim = new Vector3();
  while (flight.time < 6) m.advance(still);
  motion.capture(m, true);
  let previous = 0;
  for (let frame = 0; frame < 165; frame++) {
    m.advance({ ...still, jump: frame === 1, deploy: frame === 105 });
    motion.capture(m);
    motion.sample(m, 1);
    if (frame < 100) {
      view.update(m, motion, 1, camera, aim, 7 * Math.PI, 0, 1, true);
      expect(camera.position.distanceTo(aim)).toBeGreaterThan(1.7);
      continue;
    }
    view.update(m, motion, 1, camera, aim, 0, 0, 1, true);
    const distance = camera.position.distanceTo(aim);
    if (frame < 105) expect(distance).toBeLessThan(8);
    if (previous) {
      expect(distance - previous).toBeGreaterThan(-1e-6);
      expect(distance - previous).toBeLessThan(0.15);
    }
    previous = distance;
  }
  expect(flight.player.canopy).toBe(1);
  expect(previous).toBeGreaterThan(12);
});

it("holds still at the open ramp until the player actually exits", () => {
  start();
  m.flyIn();
  const motion = new Motion();
  motion.capture(m, true);
  let progress = 0;
  expect(rampWidth).toBeGreaterThan(10);
  expect(rampDepth).toBeGreaterThan(8);
  const plane = m.flight!;
  for (const s of plane.seats) expect(s.row).toBeGreaterThan(rampDepth + 1);

  for (let i = 0; i < 600; i++) {
    m.advance(still);
    motion.capture(m);
    motion.sample(m, 0.5);
    const pose = motion.dogs[0].pose;
    expect(pose.airborne).toBe(false);
    if (pose.speed > 0) progress++;
    if (i > 60 * (doorsOpen + 0.1)) {
      expect(pose.speed).toBe(0);
      expect(pose.rampDistance).toBeCloseTo(readyLine, 5);
    }
  }
  expect(progress).toBeGreaterThan(100);
  m.advance({ ...still, jump: true });
  for (let i = 0; i < 6; i++) m.advance(still);
  motion.capture(m);
  motion.sample(m, 1);
  expect(motion.dogs[0].pose.pushOff).toBeGreaterThan(0.4);
  expect(motion.dogs[0].pose.airborne).toBe(false);
  for (let i = 0; i < 8; i++) m.advance(still);

  motion.capture(m);
  motion.sample(m, 1);
  expect(motion.dogs[0].pose.rampDistance).toBeUndefined();
  expect(motion.dogs[0].pose.airborne).toBe(true);
  for (let i = 0; i < 20; i++) m.advance(still);
  expect(m.player.pos.y - plane.altitude - 0.52).toBeGreaterThan(0.9);
  expect(m.player.pos.z - plane.z).toBeGreaterThan(2);
  expect(m.player.facing).toBeCloseTo(0);
});
it.each([0, 1, 2, 3, 4, 5])(
  "keeps all 16 takeoffs clear of the sill and other lanes in region %i",
  (region) => {
    let min = Infinity,
      peak = 0;
    const heights = new Array(16).fill(0);
    m = new Match(92, region);
    m.flyIn();
    const flight = m.flight!;
    for (
      let i = 0;
      i < 1900 &&
      (flight.player.lifted < 0 || flight.time - flight.player.lifted < 0.53);
      i++
    ) {
      m.advance(still);
      for (const p of m.pups) {
        const seat = flight.seats[p.id];
        if (!seat.onDeck && flight.time - seat.lifted < 0.7) {
          heights[p.id] = Math.max(
            heights[p.id],
            p.pos.y - flight.altitude - 0.52,
          );
        }
      }
      const dogs = flight.seats.filter((s) => s.onDeck);
      for (const [j, s] of dogs.entries()) {
        peak = Math.max(peak, s.walk);
        for (const other of dogs.slice(j + 1)) {
          // Approximate a 1 m wide, 2.08 m long corgi and pack.
          const d = Math.hypot(
            s.station.x - other.station.x,
            (s.row - other.row) * 0.48,
          );
          min = Math.min(d, min);
        }
      }
    }
    expect(peak).toBeLessThan(9);
    expect(Math.min(...heights)).toBeGreaterThan(0.78);
    expect(min).toBeGreaterThan(1);
  },
);
