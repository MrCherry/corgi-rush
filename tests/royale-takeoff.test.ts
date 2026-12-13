import { beforeAll, afterEach, expect, it } from "vitest";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { Motion } from "../src/royale/motion";
import { readyLine, rampDepth, rampWidth } from "../src/royale/air/layout";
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
it("keeps the selected mouse orbit on the same side of the dog during takeoff", () => {
  start();
  m.flyIn();
  const motion = new Motion();
  const view = new FlightView();
  const camera = new PerspectiveCamera(55, 16 / 9);
  const aim = new Vector3();
  while (m.flight!.time < doorsOpen + 1) m.advance(still);
  const angle = 7 * Math.PI - 0.59;
  for (let frame = 0; frame < 135; frame++) {
    m.advance({ ...still, jump: frame === 1 });
    motion.capture(m, true);
    motion.sample(m, 1);
    view.update(m, motion, 1, camera, aim, angle, 4 * Math.PI, 1, true);
    expect(camera.position.z).toBeLessThan(aim.z - 5);
    expect(camera.up.y).toBeGreaterThan(0.9);
  }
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
