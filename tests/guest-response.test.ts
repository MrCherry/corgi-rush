import { afterEach, beforeAll, expect, it, vi } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { Motion } from "../src/royale/motion";
import { createSession } from "../src/royale/online/sync";
import { Controls } from "../src/royale/input";

beforeAll(async () => {
  await R.init();
});

const matches: Match[] = [];
afterEach(() => {
  for (const match of matches.splice(0)) match.dispose();
  vi.unstubAllGlobals();
});

function openRoom() {
  const match = new Match(246, 1);
  const replica = new Match(246, 1);
  matches.push(match, replica);
  const frames: ArrayBuffer[] = [];
  const replies: ArrayBuffer[] = [];
  const inputs: ArrayBuffer[] = [];

  const host = createSession(
    match,
    0,
    2,
    false,
    (_, data) => replies.push(data),
    (data) => frames.push(data),
  );
  const guest = createSession(
    replica,
    1,
    2,
    false,
    (_, data) => inputs.push(data),
    () => {},
  );

  function tick() {
    match.events.length = 0;
    for (const data of inputs.splice(0)) host.receive(1, data);
    host.advance(still);
  }
  for (let i = 0; i < 3; i++) tick();
  guest.receive(0, frames.shift()!);
  guest.advance(still);
  return { match, replica, host, guest, frames, replies, inputs, tick };
}

it("sends a mouse press before the next physics step and starts a single visible bite without awarding damage", () => {
  const { guest, replica, inputs, tick, match } = openRoom();

  const surface = new EventTarget();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      getElementById: () => surface,
      querySelector: () => surface,
    }),
  );
  const controls = new Controls(
    document.querySelector("canvas")!,
    () => true,
    () => false,
    () => {},
    () => false,
  );

  const bark = vi.fn();
  const motion = new Motion();
  motion.capture(replica, true);
  controls.onChange = () => guest.submit?.(controls.peek(), bark);

  surface.dispatchEvent(Object.assign(new Event("mousedown"), { button: 0 }));
  expect(inputs).toHaveLength(1);
  expect(bark).toHaveBeenCalledOnce();
  motion.sample(replica, 1);
  guest.preview?.(motion, 1 / 120);
  expect(motion.dogs[0].pose.bite).toBeGreaterThan(0);
  expect(replica.player.bite).toBe(0);
  expect(replica.pups[1].hp).toBe(100);

  guest.advance(controls.read());
  expect(inputs).toHaveLength(1);
  tick();
  expect(match.pups[1].bite).toBeGreaterThan(0);
});

it("confirms a guest bite immediately after the host step and ignores delayed acknowledgements", () => {
  const { match, replica, guest, frames, replies, tick } = openRoom();
  guest.advance({ ...still, bite: true });
  tick();
  expect(frames).toHaveLength(0);
  expect(replies).toHaveLength(1);
  const confirmation = replies[0];
  guest.receive(0, confirmation);
  expect(replica.player.bite).toBeCloseTo(match.pups[1].bite);
  guest.advance(still);
  expect(replica.player.bite).toBeGreaterThan(0);
  for (let i = 0; i < 29; i++) tick();
  guest.receive(0, frames.at(-1)!);
  guest.advance(still);
  guest.receive(0, confirmation);
  expect(replica.player.bite).toBe(0);
});

it("plays a predicted bark only once even if the early confirmation is lost", () => {
  const { replica, guest, frames, tick } = openRoom();

  const bark = vi.fn();
  guest.submit?.({ ...still, bite: true }, bark);
  for (let i = 0; i < 3; i++) tick();
  guest.receive(0, frames[0]);
  guest.advance(still);
  expect(replica.player.bite).toBeGreaterThan(0);
  expect(bark).toHaveBeenCalledOnce();
  expect(replica.events.filter((e) => e.kind === "bite")).toHaveLength(0);
  guest.submit?.({ ...still, bite: true }, bark);
  expect(bark).toHaveBeenCalledOnce();
});

it("starts turning and stepping on the first guest frame, but never moves a fallen dog", () => {
  const { replica, guest } = openRoom();
  const motion = new Motion();
  motion.capture(replica, true);
  motion.sample(replica, 1);
  const self = motion.dogs[0];
  const initial = self.heading;
  const speed = self.pose.speed;
  guest.submit?.({ x: Math.cos(initial), z: -Math.sin(initial) }, vi.fn());
  guest.preview?.(motion, 1 / 60);
  expect(self.heading).toBeGreaterThan(initial);
  expect(self.pose.speed).toBeGreaterThan(speed);
  expect(self.at.distanceTo(replica.player.pos)).toBeGreaterThan(0);
  expect(self.at.distanceTo(replica.player.pos)).toBeLessThan(0.1);
  replica.player.place = 2;
  motion.sample(replica, 1);
  guest.preview?.(motion, 1 / 60);
  expect(self.heading).toBe(initial);
  expect(self.pose.speed).toBe(speed);
});

it("settles on the last known position after a tap and never runs on stale controls", () => {
  const { replica, guest } = openRoom();
  const motion = new Motion();
  motion.capture(replica, true);
  const ahead = {
    x: Math.sin(replica.player.facing),
    z: Math.cos(replica.player.facing),
  };
  guest.submit?.(ahead, vi.fn());
  for (let i = 0; i < 24; i++) {
    guest.advance(i === 0 ? ahead : still);
    motion.sample(replica, 1);
    guest.preview?.(motion, 1 / 60);
  }
  expect(motion.dogs[0].pose.speed).toBeCloseTo(0, 3);
  expect(motion.dogs[0].at.distanceTo(replica.player.pos)).toBeLessThan(0.001);
});

it("limits previews and host commands during repeated presses between frames", () => {
  const { guest, inputs } = openRoom();
  const bark = vi.fn();
  for (let i = 0; i < 60; i++) {
    guest.submit?.({ x: 1, z: 0 }, bark);
    guest.submit?.({ x: -1, z: 0, bite: true }, bark);
    guest.advance({ x: -1, z: 0, bite: true });
  }
  expect(inputs.length).toBeLessThanOrEqual(90);
});

it("does not rewind the jaw on confirmation or replay a late bark after a turn", () => {
  const { match, replica, guest, frames, replies, tick } = openRoom();
  const motion = new Motion();
  motion.capture(replica, true);
  const aim = match.pups[1].facing + Math.PI;
  guest.submit?.({ ...still, bite: true, aim }, vi.fn());
  motion.sample(replica, 1);
  guest.preview?.(motion, 1 / 120);
  const initial = motion.dogs[0].pose.bite;
  expect(initial).toBeLessThan(1);
  for (let i = 0; i < 3; i++) tick();
  guest.receive(0, replies[0]);
  guest.receive(0, frames[0]);
  guest.advance(still);
  motion.capture(replica);
  motion.sample(replica, 1);
  guest.preview?.(motion, 1 / 120);
  expect(motion.dogs[0].pose.bite).toBeLessThanOrEqual(initial);
  expect(replica.events.filter((e) => e.kind === "bite")).toHaveLength(0);
});
