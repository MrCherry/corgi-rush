import { afterEach, beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { createSession } from "../src/royale/online/sync";
import {
  HostHistory,
  GuestHistory,
  cadence,
  receiptBytes,
} from "../src/royale/online/delta";

const games: Match[] = [];
beforeAll(async () => {
  await R.init();
});
afterEach(() => {
  for (const match of games.splice(0)) match.dispose();
});

function openRoom() {
  const traces: ArrayBuffer[][] = Array.from({ length: 16 }, () => []);
  const sessions: ReturnType<typeof createSession>[] = [];
  let direct = 0xfffe;
  let stalled = 0;

  function broadcast(data: ArrayBuffer, recipients = 0xfffe) {
    for (let slot = 1; slot < games.length; slot++) {
      if (!(recipients & (1 << slot))) continue;
      traces[slot].push(data);
      if (slot !== stalled) sessions[slot].receive(0, data);
    }
  }

  for (let slot = 0; slot < 16; slot++) {
    const match = new Match(246, 1);
    games.push(match);
    const session = createSession(
      match,
      slot,
      16,
      false,
      (_, data) => {
        if (slot !== stalled) sessions[0].receive(slot, data);
      },
      broadcast,
      true,
      () => direct,
    );
    match.flyIn();
    sessions.push(session);
  }

  function run(frames: number) {
    for (const trace of traces) trace.length = 0;
    for (let i = 0; i < frames * cadence; i++)
      for (const session of sessions) session.advance(still);
  }
  return {
    traces,
    run,
    stall(slot: number) {
      stalled = slot;
    },
    relay(slot: number) {
      direct &= ~(1 << slot);
    },
    depart(slot: number) {
      sessions[0].departed(slot);
    },
  };
}

function isDelta(frame: ArrayBuffer) {
  return new DataView(frame).getInt32(0) < 0;
}

function expectSharedFrames(actual: ArrayBuffer[], expected: ArrayBuffer[]) {
  expect(actual).toHaveLength(expected.length);
  for (const [i, frame] of actual.entries()) expect(frame).toBe(expected[i]);
}

it("keeps fourteen guests on shared updates while a direct guest stops acknowledging and rejoins", () => {
  const room = openRoom();
  room.relay(2);
  room.run(20);
  expect(room.traces[15].slice(1).every(isDelta)).toBe(true);
  expectSharedFrames(room.traces[15], room.traces[2]);

  room.stall(15);
  room.run(20);
  room.run(12);
  const updates = room.traces[2];
  const recovery = room.traces[15];
  expect(updates).toHaveLength(12);
  expect(updates.every(isDelta)).toBe(true);
  for (const trace of room.traces.slice(1, 15))
    expectSharedFrames(trace, updates);
  expect(recovery).toHaveLength(6);
  expect(recovery.some(isDelta)).toBe(false);
  const bytes = updates.reduce((sum, data) => sum + data.byteLength, 0);
  expect(bytes).toBeLessThan((12 * recovery[0].byteLength) / 2);

  room.stall(0);
  room.run(6);
  expect(room.traces[15].at(-1)).toBe(room.traces[2].at(-1));
  expect(isDelta(room.traces[15].at(-1)!)).toBe(true);
  expect(games[15].flight!.time).toBeCloseTo(games[2].flight!.time, 5);
  expect(games[15].player.pos.z).toBeCloseTo(games[2].pups[15].pos.z, 5);
}, 10000);

it("uses one shared full frame when the stalled guest needs relay and resumes after departure", () => {
  const room = openRoom();
  room.stall(7);
  room.relay(7);
  room.run(22);
  expect(room.traces[7]).toHaveLength(22);
  expect(room.traces[7].some(isDelta)).toBe(false);
  expectSharedFrames(room.traces[7], room.traces[2]);

  room.depart(7);
  room.run(4);
  expect(room.traces[2].every(isDelta)).toBe(true);
  expect(games[2].pups[7].absent).toBe(true);
}, 10000);

it("sends a full update to everyone when the changes would cost more", () => {
  const host = new HostHistory(4);
  const guest = new GuestHistory();
  const receipt = new DataView(new ArrayBuffer(receiptBytes));

  for (let tick = cadence; tick <= 48; tick += cadence) {
    const data = new ArrayBuffer(100);
    host.publish(
      tick,
      data,
      () => {},
      () => 14,
    );
    guest.remember(tick, data);
    guest.writeReceipt(receipt);
    host.confirm(1, receipt);
    host.confirm(2, receipt);
  }

  const full = new Uint8Array(100).fill(255).buffer;
  const sent: unknown[] = [];
  host.publish(
    51,
    full,
    (...args) => sent.push(args),
    () => 14,
  );
  expect(sent).toEqual([[full]]);
});
