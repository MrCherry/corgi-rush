import { afterEach, expect, it, vi } from "bun:test";
import WebSocket from "ws";
import { openHistory } from "../src/royale/online/standings";
import { createLobby } from "../server/index.mjs";
import { connect } from "../src/royale/online/link";
import type { Round, Scores } from "../src/royale/online/protocol";

const browsers = new Map<number, Map<string, string>>();
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.reverse()) close();
  cleanup.length = 0;
  browsers.clear();
  vi.unstubAllGlobals();
});

async function listen() {
  const server = createLobby(400);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  cleanup.push(() => {
    if (server.listening) server.close();
  });
  vi.stubGlobal("location", {
    protocol: "http:",
    host: "127.0.0.1:" + server.address().port,
  });
  vi.stubGlobal("WebSocket", WebSocket);
  return server;
}

function useBrowser(index: number) {
  const values = browsers.get(index) ?? new Map<string, string>();
  browsers.set(index, values);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
}

type PlayerState = {
  id?: string;
  round?: Round;
  scores?: Scores;
  received?: boolean;
};

function joinAs(index: number, name: string) {
  useBrowser(index);
  const state: PlayerState = {};

  const link = connect(
    { name, coat: 1, ears: "up", sex: "male", bandana: 1 },
    {
      rooms() {},
      room(room) {
        state.id = room?.id;
      },
      start(round) {
        state.round = round;
      },
      onScores(scores) {
        state.scores = scores;
      },
      closed() {},
      error() {},
      packet() {
        state.received = true;
      },
      departed() {},
    },
  );
  cleanup.push(link.close);
  return { link, state };
}

async function startRoom(count: number) {
  const players = Array.from({ length: count }, (_, i) =>
    joinAs(i + 1, i < 2 ? "Pepper" : "Dog " + i),
  );
  const [host, ...guests] = players;
  host.link.create(0, false);
  await vi.waitFor(() => expect(host.state.id).toBeTruthy());
  for (const guest of guests) guest.link.join(host.state.id!);
  await vi.waitFor(
    () => expect(players.every((p) => p.state.round)).toBe(true),
    { timeout: 3000 },
  );
  return players.sort((a, b) => a.state.round!.slot - b.state.round!.slot);
}

function makeResults(count: number) {
  return Array.from({ length: count }, (_, slot) => ({
    slot,
    damage: slot === 0 ? 50 : 0,
    kos: slot === 0 ? 1 : 0,
    survived: 60000 - slot * 1000,
    cause: slot === 0 ? null : slot === 1 ? 0 : -2,
    bot: false,
  }));
}

const final = new Uint8Array([9]).buffer;

it("delivers the same 16 places, credits one game and tracks each returning player across seats", async () => {
  await listen();
  const players = await startRoom(16);
  const [host, first, second] = players;
  const rows = makeResults(16);
  const forged = makeResults(16);
  forged[0].damage = 999;
  first.link.report(forged);
  first.link.send(0, final);
  await vi.waitFor(() => expect(host.state.received).toBe(true));
  host.link.report(rows);
  host.link.report(forged);
  host.link.broadcast(final, true);
  host.link.broadcast(final, true);
  await vi.waitFor(() =>
    expect(players.every((p) => p.state.scores)).toBe(true),
  );

  for (const [slot, p] of players.entries()) {
    const { last, session, allTime } = p.state.scores!;
    expect(last).toHaveLength(16);
    expect(last.find((r) => r.you)?.place).toBe(slot + 1);
    expect(last[1].killer).toBe("Pepper");
    expect(session).toHaveLength(16);
    expect(allTime).toHaveLength(16);
    expect(allTime[0]).toMatchObject({
      name: "Pepper",
      wins: 1,
      games: 1,
      kos: 1,
      damage: 50,
    });
    for (const browser of browsers.values())
      expect(JSON.stringify(p.state.scores)).not.toContain(
        browser.get("rush.player")!,
      );
  }

  first.link.close();
  await vi.waitFor(() => expect(host.link.routes().relay).toBe(14));
  host.link.restart();
  await vi.waitFor(() => expect(second.state.round!.slot).toBe(1));
  host.link.report(makeResults(15));
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(second.state.scores!.session[0].games).toBe(2));
  expect(second.state.scores!.session.find((r) => r.you)).toMatchObject({
    games: 2,
    average: 2.5,
  });
  expect(host.state.scores!.session[0]).toMatchObject({
    wins: 2,
    kos: 2,
    damage: 100,
  });
  expect(host.state.scores!.session).toHaveLength(16);
});

it("keeps history in this browser and only counts rounds that it joined", async () => {
  const server = await listen();
  const [host, guest] = await startRoom(2);
  host.link.report(makeResults(2));
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(guest.state.scores?.last).toHaveLength(2));
  host.link.close();
  guest.link.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));

  useBrowser(1);
  const saved = openHistory().read();
  expect(saved.last[0]).toMatchObject({ you: true, name: "Pepper" });
  expect(saved.allTime).toHaveLength(2);
  useBrowser(3);
  expect(openHistory().read()).toEqual({ last: [], session: [], allTime: [] });

  await listen();
  const returning = joinAs(1, "New name");
  const stranger = joinAs(3, "Pepper");
  returning.link.create(0, false);
  await vi.waitFor(() => expect(returning.state.id).toBeTruthy());
  stranger.link.join(returning.state.id!);
  await vi.waitFor(() => expect(stranger.state.round).toBeDefined());
  returning.link.report(makeResults(2));
  returning.link.broadcast(final, true);
  await vi.waitFor(() => expect(stranger.state.scores).toBeDefined());

  expect(stranger.state.scores!.allTime).toHaveLength(2);
  expect(stranger.state.scores!.allTime[0].wins).toBe(1);
  expect(returning.state.scores!.allTime).toHaveLength(3);
  expect(returning.state.scores!.allTime[0]).toMatchObject({
    name: "New name",
    wins: 2,
    you: true,
  });
  expect(returning.state.scores!.session[0].wins).toBe(1);
  useBrowser(2);
  expect(openHistory().read().allTime[0].wins).toBe(1);
});

it("ranks wins first, then KOs, average finish and damage in both leaderboards", async () => {
  await listen();
  const [host] = await startRoom(6);
  const firstSeed = host.state.round!.seed;
  const rows = makeResults(6);
  rows[0].kos = 0;
  rows[1].cause = 4;
  rows[3].cause = 2;
  rows[5].cause = 4;
  rows[2].kos = 1;
  rows[4].kos = 2;

  host.link.report(rows);
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(host.state.scores).toBeDefined());
  for (const period of ["session", "allTime"] as const) {
    expect(host.state.scores![period].map((row) => row.name)).toEqual([
      "Pepper",
      "Dog 4",
      "Dog 2",
      "Pepper",
      "Dog 3",
      "Dog 5",
    ]);
  }

  host.link.restart();
  await vi.waitFor(() => expect(host.state.round?.seed).not.toBe(firstSeed));
  const next = makeResults(6);
  next[3].slot = 5;
  next[5].slot = 3;
  next[3].damage = 25;
  host.link.report(next);
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(host.state.scores!.session[0].games).toBe(2));
  for (const period of ["session", "allTime"] as const) {
    const standings = host.state.scores![period];
    expect(standings.slice(-2).map((row) => row.name)).toEqual([
      "Dog 5",
      "Dog 3",
    ]);
  }
});

it("counts a browser only once if two tabs are in the same round", async () => {
  await listen();
  const host = joinAs(1, "Scout");
  const guest = joinAs(1, "Scout");
  host.link.create(0, false);
  await vi.waitFor(() => expect(host.state.id).toBeTruthy());
  guest.link.join(host.state.id!);
  await vi.waitFor(() => expect(guest.state.round).toBeDefined(), {
    timeout: 3000,
  });

  host.link.report(makeResults(2));
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(guest.state.scores).toBeDefined());
  expect(guest.state.scores!.last[1].you).toBe(true);
  expect(guest.state.scores!.session).toHaveLength(2);
  expect(guest.state.scores!.session[1].you).toBe(true);
  expect(guest.state.scores!.allTime[0].you).toBe(true);
  expect(host.state.scores!.allTime).toMatchObject([{ games: 1, wins: 1 }]);
});

it("keeps bots in the last match and never awards them permanent wins", async () => {
  await listen();
  const host = joinAs(1, "Waffles");
  host.link.create(0, true);
  await vi.waitFor(() => expect(host.state.round).toBeDefined(), {
    timeout: 3000,
  });
  const rows = makeResults(16);
  rows.forEach((r, i) => {
    r.slot = 15 - i;
    r.bot = r.slot !== 0;
  });
  rows[1].cause = 15;
  host.link.report(rows);
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(host.state.scores).toBeDefined());
  expect(host.state.scores!.last[0]).toMatchObject({ place: 1, bot: true });
  expect(host.state.scores!.session).toMatchObject([{ wins: 0, average: 16 }]);
  expect(host.state.scores!.allTime).toMatchObject([{ wins: 0, average: 16 }]);
});

it("recovers from unreadable local scores and saves the next result", async () => {
  await listen();
  const [host] = await startRoom(2);
  const local = browsers.get(1)!;
  local.set("rush.standings.v1", "{");
  host.link.report(makeResults(2));
  host.link.broadcast(final, true);
  await vi.waitFor(() => expect(host.state.scores?.last).toHaveLength(2));
  useBrowser(1);
  expect(openHistory().read().allTime).toHaveLength(2);
});
