import { afterEach, beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { createSession } from "../src/royale/online/sync";

beforeAll(async () => {
  await R.init();
});

const matches: Match[] = [];
afterEach(() => {
  for (const match of matches.splice(0)) match.dispose();
});

function startPair() {
  const host = new Match(246, 1);
  const guest = new Match(246, 1);
  matches.push(host, guest);

  const packets: ArrayBuffer[] = [];
  const sender = createSession(
    guest,
    1,
    2,
    false,
    (_, data) => packets.push(data),
    () => {},
  );
  const receiver = createSession(
    host,
    0,
    2,
    false,
    () => {},
    (data) => sender.receive(0, data),
  );

  function advanceHost() {
    for (const packet of packets.splice(0)) receiver.receive(1, packet);
    host.events.length = 0;
    receiver.advance(still);
    return host.pups[1].input;
  }
  return { send: sender.advance, advanceHost, packets };
}

it("starts, turns, sprints and stops on the next host step", () => {
  const { send, advanceHost } = startPair();
  for (const command of [
    { x: 1, z: 0 },
    { x: 0, z: -1 },
    { x: 0, z: -1, sprint: true },
    still,
  ]) {
    send(command);
    expect(advanceHost()).toMatchObject(command);
  }
});

it("applies a movement tap once when both edges reach the host together", () => {
  const { send, advanceHost } = startPair();
  const tap = { x: 1, z: 0 };
  send(tap);
  send(still);
  expect(advanceHost()).toMatchObject(tap);
  expect(advanceHost()).toMatchObject(still);
});

it.each([
  [Math.SQRT2, 0],
  [0, -Math.SQRT2],
  [1.2, -0.5],
  [0.2, 0.1],
])(
  "preserves the direction and strength of guest movement (%s, %s)",
  (x, z) => {
    const { send, advanceHost } = startPair();
    send({ x, z });
    send({ x, z });
    const input = advanceHost();
    const length = Math.max(1, Math.hypot(x, z));
    expect(input.x).toBeCloseTo(x / length, 2);
    expect(input.z).toBeCloseTo(z / length, 2);
  },
);

it.each(["bite", "jump", "deploy", "dance", "rage"] as const)(
  "delivers a %s tap immediately and ignores duplicate packets",
  (action) => {
    const { send, advanceHost, packets } = startPair();
    send({ ...still, [action]: true });
    const copy = packets[0];
    expect(advanceHost()[action]).toBe(true);
    packets.push(copy);
    expect(advanceHost()[action]).toBeFalsy();
  },
);

it("recovers a lost action after rapid turns without replaying older taps", () => {
  const { send, advanceHost, packets } = startPair();
  send({ ...still, dance: true });
  expect(advanceHost().dance).toBe(true);

  send({ x: 1, z: 0, jump: true });
  send({ x: -1, z: 0 });
  packets.reverse();
  const input = advanceHost();
  expect(input).toMatchObject({ x: -1, jump: true, dance: false });
  expect(advanceHost().jump).toBeFalsy();
});

it("refreshes idle controls without sending on every simulation step", () => {
  const { send, packets } = startPair();
  for (let tick = 0; tick < 60; tick++) send(still);
  expect(packets.length).toBeGreaterThan(0);
  expect(packets.length).toBeLessThanOrEqual(30);
});

it("coalesces slight aim adjustments but sends a sudden reversal on the same step", () => {
  const { send, packets, advanceHost } = startPair();
  for (let i = 0; i < 60; i++) {
    const aim = i * 0.006;
    send({ x: Math.cos(aim), z: Math.sin(aim), aim });
  }
  expect(packets.length).toBeLessThanOrEqual(31);
  advanceHost();
  send({ x: -1, z: 0 });
  expect(advanceHost().x).toBe(-1);
});
