import { afterEach, beforeAll, expect, it, vi } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import WebSocket from "ws";
import { createLobby } from "../server/index.mjs";
import { connect } from "../src/royale/online/link";
import { createOnlineRound } from "../src/royale/online/game";
import type { Callbacks, Room } from "../src/royale/online/protocol";
import { doorsOpen } from "../src/royale/drop";
import { still } from "../src/royale/match";

beforeAll(async () => {
  await R.init();
});
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  vi.unstubAllGlobals();
});

async function hostGame() {
  const server = createLobby(340);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => server.close());
  vi.stubGlobal("location", {
    protocol: "http:",
    host: "127.0.0.1:" + server.address().port,
  });
  vi.stubGlobal("WebSocket", WebSocket);
}

function joinAs(name: string, ears: "left" | "right") {
  const state: {
    game?: ReturnType<typeof createOnlineRound>;
    room?: Room | null;
    available?: Room[];
    packets: number;
  } = { packets: 0 };
  const lost = vi.fn();
  const callbacks: Callbacks = {
    rooms(list) {
      state.available = list;
    },
    room(room) {
      state.room = room;
    },
    start(round) {
      const game = createOnlineRound(round, link, callbacks, lost);
      state.game = game;
      const receive = callbacks.packet;
      callbacks.packet = (sender, data) => {
        state.packets++;
        receive(sender, data);
      };
      cleanup.push(game.close, () => game.match.dispose());
    },
    packet: vi.fn(),
    departed: vi.fn(),
    closed: lost,
    error: lost,
  };
  const link = connect(
    { name, ears, sex: "female", bandana: 2, coat: 3 },
    callbacks,
  );
  cleanup.push(link.close);
  return { link, state, lost };
}

async function startPair() {
  await hostGame();
  const host = joinAs("Socks", "left");
  const guest = joinAs("Panda", "right");
  host.link.create(3, false);
  await vi.waitFor(() => expect(guest.state.available?.length).toBe(1));
  guest.link.join(guest.state.available![0].id);
  await vi.waitFor(
    () => expect(host.state.game && guest.state.game).toBeDefined(),
    { timeout: 5000 },
  );
  return { host, guest, a: host.state.game!, b: guest.state.game! };
}

it("starts from the room roster and relays a guest jump to the host without bots", async () => {
  const { host, guest, a, b } = await startPair();
  expect(a.match.region).toBe(3);
  expect(a.match.alive).toBe(2);
  expect(b.roster[0].name).toBe("Panda");
  expect(b.roster[1]).toMatchObject({
    name: "Socks",
    ears: "left",
    coat: 3,
    sex: "female",
  });
  expect(a.roster[1].ears).toBe("right");
  a.match.flight!.time = doorsOpen + 0.1;
  b.advance({ ...still, jump: true });
  b.advance(still);
  await vi.waitFor(() => expect(host.state.packets).toBeGreaterThan(0));
  for (let i = 0; i < 3; i++) a.advance(still);
  await vi.waitFor(() => expect(guest.state.packets).toBeGreaterThan(0));
  b.advance(still);
  expect(b.match.flight!.player.exited).toBeCloseTo(
    a.match.flight!.seats[1].exited,
  );
  expect(b.match.flight!.player.exited).toBeGreaterThan(doorsOpen);
  expect(a.match.flight!.player.aboard).toBe(true);
  expect(host.lost).not.toHaveBeenCalled();
  expect(guest.lost).not.toHaveBeenCalled();
}, 10000);

it("finishes on the guest when the host closes the tab before the next rendered frame", async () => {
  const { guest, a, b } = await startPair();
  expect(b.connection()).toMatchObject({ direct: 0, relay: 1 });
  crashHost(a);
  expect(a.match.viewpoint).toBe(a.match.pups[1]);
  a.close();
  await vi.waitFor(() => expect(b.match.done).toBe(true));
  expect(b.getCountdown()).toBe("closed");
  expect(b.match.player.alive).toBe(true);
  expect(b.match.pups[1].place).toBe(2);
  expect(guest.lost).not.toHaveBeenCalled();
}, 10000);

it("measures a round trip to the host without waiting for a simulation tick", async () => {
  const { a, b } = await startPair();
  for (let i = 0; i < 60; i++) b.advance(still);
  await vi.waitFor(() =>
    expect(b.connection().pingMs).toBeGreaterThanOrEqual(0),
  );
  expect(a.match.flight!.time).toBe(0);
  expect(a.connection().pingMs).toBeUndefined();
}, 10000);

function crashHost(game: ReturnType<typeof createOnlineRound>) {
  game.match.flight!.time = doorsOpen + 0.1;
  game.advance({ ...still, jump: true });
  for (let tick = 0; tick < 280 && !game.match.done; tick++) {
    game.match.events.length = 0;
    game.advance(still);
  }
  expect(game.match.done).toBe(true);
}

async function finishRound(
  a: ReturnType<typeof createOnlineRound>,
  b: ReturnType<typeof createOnlineRound>,
) {
  crashHost(a);
  await vi.waitFor(() => {
    b.advance(still);
    expect(b.match.done).toBe(true);
  });
}

it("ranks the surviving guest first and caps both countdowns at the room delay", async () => {
  const { a, b } = await startPair();
  await finishRound(a, b);

  const expected = [
    { name: "Panda", place: 1, kos: 0, bot: false },
    { name: "Socks", place: 2, kos: 0, bot: false },
  ];
  expect(a.getScores().last).toMatchObject(expected);
  expect(b.getScores().last).toMatchObject(expected);
  expect(b.getScores().last[1].cause).toBe(-3);
  expect(a.getScores().last[1].survived).toBeGreaterThan(3000);
  expect(a.getScores().session[0]).toMatchObject({ name: "Panda", wins: 1 });
  expect(b.getScores().last[0].you).toBe(true);
  expect(a.getScores().last[1].you).toBe(true);
  expect(a.getCountdown()).toBe(1);
  expect(b.getCountdown()).toBe(1);
});

it("automatically starts a fresh flight and delivers results in the same room", async () => {
  const { host, guest, a, b } = await startPair();
  await finishRound(a, b);

  await vi.waitFor(() => expect(host.state.game).not.toBe(a), {
    timeout: 4000,
  });
  await vi.waitFor(() => expect(guest.state.game).not.toBe(b));
  const next = host.state.game!;
  expect(next.match.region).toBe(3);
  expect(next.match.alive).toBe(2);
  expect(next.match.flight!.player.onDeck).toBe(true);
  expect(next.roster.slice(0, 2)).toEqual(a.roster.slice(0, 2));
  expect(guest.state.game!.roster[0].name).toBe("Panda");
  await finishRound(next, guest.state.game!);
  expect(guest.state.game!.getScores().session[0]).toMatchObject({
    name: "Panda",
    wins: 2,
    games: 2,
  });
}, 10000);
