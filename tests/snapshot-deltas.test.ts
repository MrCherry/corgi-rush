import { beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still, type Command } from "../src/royale/match";
import { createSession } from "../src/royale/online/sync";
import { SnapshotWriter } from "../src/royale/online/codec";

beforeAll(async () => {
  await R.init();
});

function openRoom(compact = true) {
  const games = Array.from({ length: 3 }, () => new Match(246, 1));
  const packets: ArrayBuffer[] = [];
  const controls: ArrayBuffer[][] = [[], [], []];
  const sessions = games.map((game, slot) =>
    createSession(
      game,
      slot,
      3,
      true,
      (_, bytes) => controls[slot].push(bytes),
      (bytes) => packets.push(bytes),
      compact,
    ),
  );
  for (const game of games) game.flyIn();

  function publish() {
    for (let i = 0; i < 3; i++) {
      games[0].events.length = 0;
      sessions[0].advance(still);
    }
    return packets.at(-1)!;
  }

  function deliver(
    slot: number,
    packet: ArrayBuffer,
    command: Command = still,
  ) {
    sessions[slot].receive(0, packet);
    for (let i = 0; i < 3; i++) sessions[slot].advance(command);
    for (const input of controls[slot].splice(0))
      sessions[0].receive(slot, input);
  }
  return {
    games,
    sessions,
    controls,
    publish,
    deliver,
    close: () => games.forEach((game) => game.dispose()),
  };
}

it("sends a short shared update only after every guest has confirmed the same state", () => {
  const room = openRoom();
  try {
    const first = room.publish();
    room.deliver(1, first);
    const second = room.publish();
    expect(second.byteLength).toBe(first.byteLength);
    room.deliver(2, second);
    const third = room.publish();
    expect(third.byteLength).toBe(first.byteLength);
    room.deliver(1, third);
    room.deliver(2, third);
    const update = room.publish();
    expect(update.byteLength).toBeLessThan(first.byteLength / 3);
    room.deliver(1, update);
    room.deliver(2, update);
    for (const guest of room.games.slice(1)) {
      expect(guest.time).toBe(room.games[0].time);
      expect(guest.flight!.time).toBeCloseTo(room.games[0].flight!.time, 5);
    }
  } finally {
    room.close();
  }
});

it("keeps the previous wire format when the lobby cannot negotiate a new one", () => {
  const room = openRoom(false);
  try {
    const initial = room.publish();
    for (const id of [1, 2]) room.deliver(id, initial);
    const full = room.publish();
    expect(full).toEqual(
      new SnapshotWriter().encode(room.games[0], 6, [], 3, []),
    );
    room.deliver(2, full);
    expect(room.games[2].time).toBe(room.games[0].time);
    room.sessions[2].advance({ ...still, jump: true });
    room.sessions[2].advance(still);
    expect(room.controls[2][0].byteLength).toBe(11);
  } finally {
    room.close();
  }
});

function deliverWithLoss(
  room: ReturnType<typeof openRoom>,
  packet: ArrayBuffer,
  previous: ArrayBuffer | undefined,
  i: number,
) {
  const host = room.games[0];
  for (const slot of [1, 2]) {
    if (i % 11 === slot) continue;
    if (previous && i % 4 === 0) room.sessions[slot].receive(0, previous);
    room.deliver(slot, packet, {
      x: Math.sin(i / 90),
      z: 0.4,
      jump: i === 137,
      deploy: i === 177,
    });
    const guest = room.games[slot];
    expect(guest.time).toBe(host.time);
    expect(guest.player.pos.z).toBeCloseTo(host.pups[slot].pos.z, 1);
    expect(guest.player.hp).toBe(Math.ceil(host.pups[slot].hp));
    expect(guest.flight!.player.landed).toBeCloseTo(
      host.flight!.seats[slot].landed,
      1,
    );
  }
}

it("handles asymmetric losses, delayed copies and corrupt packets without drifting through takeoff and landing", () => {
  const room = openRoom();
  const [host, first, second] = room.games;
  let previous: ArrayBuffer | undefined;
  let bytes = 0;
  let fullBytes = 0;
  const writer = new SnapshotWriter();

  try {
    for (let i = 1; i <= 540; i++) {
      const packet = room.publish();
      bytes += packet.byteLength;
      fullBytes += writer.encode(host, i * 3, [], 0, []).byteLength;
      if (i === 90) {
        const before = first.time;
        room.deliver(1, packet.slice(0, packet.byteLength - 1));
        expect(first.time).toBe(before);
      }
      deliverWithLoss(room, packet, previous, i);
      previous = packet;
    }
    expect(first.player.descending || second.player.descending).toBe(false);
    expect(bytes).toBeLessThan(fullBytes * 0.45);
  } finally {
    room.close();
  }
});

it("resumes full snapshots for a stalled guest and compresses again after departure", () => {
  const room = openRoom();
  try {
    const first = room.publish();
    room.deliver(1, first);
    room.deliver(2, first);
    for (let i = 0; i < 20; i++) room.deliver(1, room.publish());
    const full = room.publish();
    expect(full.byteLength).toBe(first.byteLength);
    room.deliver(2, full);
    expect(room.games[2].time).toBe(room.games[0].time);
    room.sessions[0].departed(2);
    for (let i = 0; i < 3; i++) room.deliver(1, room.publish());
    expect(room.publish().byteLength).toBeLessThan(first.byteLength / 3);
  } finally {
    room.close();
  }
});

it("keeps an effect on one dog from resending the rest of the pack and arena", () => {
  const room = openRoom();
  try {
    const first = room.publish();
    for (const slot of [1, 2]) room.deliver(slot, first);
    room.games[0].player.bubble = 5;
    const update = room.publish();
    expect(update.byteLength).toBeLessThan(first.byteLength / 3);
    room.deliver(1, update);
    const guest = room.games[1];
    expect(guest.pups[1].bubble).toBeCloseTo(room.games[0].player.bubble, 4);
    expect(guest.player.bubble).toBe(0);
    expect(guest.pups[15].pos.z).toBeCloseTo(room.games[0].pups[15].pos.z, 1);
  } finally {
    room.close();
  }
});
