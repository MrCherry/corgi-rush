import { createServer } from "node:http";
import { afterEach, expect, it, vi } from "bun:test";
import WebSocket from "ws";
import { attachLobby, createLobby } from "../server/index.mjs";
import { connect as connectSocket } from "../src/royale/online/link";
import { openLobby } from "../src/royale/online/lobby";
import type { Callbacks, Profile, Room } from "../src/royale/online/protocol";

class ElementStub {
  children: ElementStub[] = [];
  style = {};
  value = "";
  textContent = "";
  hidden = false;
  disabled = false;
  checked = false;
  onclick?: () => void;
  oninput?: () => void;
  showModal = vi.fn();
  remove = vi.fn();
  setAttribute = vi.fn();
  append(...nodes: ElementStub[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: ElementStub[]) {
    this.children = nodes;
  }
  listVisible(): ElementStub[] {
    if (this.hidden) return [];
    return [this, ...this.children.flatMap((child) => child.listVisible())];
  }
}

const profile: Profile = {
  name: "Pip",
  coat: 1,
  bandana: 2,
  sex: "male",
  ears: "up",
};
const room: Room = {
  id: "abc",
  region: 1,
  bots: false,
  players: [profile],
  startsAt: 0,
};

function mountPage(url: string, saved: string) {
  const body = new ElementStub();
  vi.stubGlobal("document", { body, createElement: () => new ElementStub() });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("location", new URL(url));
  vi.stubGlobal("history", { replaceState: vi.fn() });
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: vi.fn() });
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });

  const find = (label: string) =>
    body.listVisible().find((node) => node.textContent === label)!;
  return { body, find, writeText };
}

function openPage(search = "", saved = "Scout") {
  vi.useFakeTimers();
  const page = mountPage("https://game.test/" + search, saved);
  const link = {
    join: vi.fn(),
    routes: vi.fn(),
    create: vi.fn(),
    restart: vi.fn(),
    report: vi.fn(),
    close: vi.fn(),
    leave: vi.fn(),
    list: vi.fn(),
    send: vi.fn(),
    broadcast: vi.fn(),
  };
  const connect = vi.fn((_: Profile, _callbacks: Callbacks) => ({ ...link }));

  const launch = vi.fn();
  const prepare = vi.fn();
  const lobby = openLobby(
    profile,
    connect,
    launch,
    vi.fn(),
    undefined,
    prepare,
  );
  return {
    ...page,
    prepare,
    link,
    connect,
    launch,
    lobby,
    callbacks: connect.mock.calls[0][1],
  };
}

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("joins an invitation once and hands the live connection to the match", () => {
  const { callbacks, link, launch, connect, find } = openPage("?room=abc");
  expect(connect.mock.calls[0][0]).toEqual({ ...profile, name: "Scout" });
  callbacks.rooms([room]);
  callbacks.rooms([room]);
  expect(link.join).toHaveBeenCalledExactlyOnceWith("abc");

  const ready = {
    ...room,
    players: [profile, { ...profile, name: "Scout" }],
    startsAt: Date.now() + 2500,
  };
  callbacks.room(ready, 1);
  vi.advanceTimersByTime(1000);
  expect(find("Starting in 2s")).toBeDefined();
  const round = { room: ready, slot: 1, seed: 42 };
  callbacks.start(round);
  expect(launch).toHaveBeenCalledWith(round, link);
  window.dispatchEvent(new Event("offline"));
  window.dispatchEvent(new Event("online"));
  expect(connect).toHaveBeenCalledTimes(1);
  expect(link.close).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it("recovers from a disconnect and shares a newly created room", () => {
  const { callbacks, link, connect, find, writeText, lobby } = openPage();
  callbacks.closed();
  find("Reconnect").onclick!();
  callbacks.rooms([room]);
  callbacks.closed();
  const current = connect.mock.calls[1][1];
  current.rooms([]);
  find("Create room").onclick!();
  expect(link.create).toHaveBeenCalledWith(-1, false, 10);

  current.room(room, 0);
  find("Copy invite").onclick!();
  expect(writeText).toHaveBeenCalledWith("https://game.test/?room=abc");
  find("Leave room").onclick!();
  expect(link.leave).toHaveBeenCalledOnce();
  current.room(null, -1);
  lobby.close();
  expect(vi.getTimerCount()).toBe(0);
});

it("uses the edited name to join a listed room and ignores the old socket closing", () => {
  const { body, callbacks, connect, find, link, lobby } = openPage();
  callbacks.rooms([room]);
  const input = body.listVisible().find((node) => node.value === "Scout")!;
  input.value = "Milo";
  input.oninput!();
  expect(localStorage.setItem).toHaveBeenCalledWith(expect.any(String), "Milo");
  find("Join").onclick!();
  expect(connect.mock.calls[1][0]).toEqual({ ...profile, name: "Milo" });
  expect(link.join).not.toHaveBeenCalled();
  callbacks.closed();
  const current = connect.mock.calls[1][1];
  current.rooms([room]);
  expect(link.join).toHaveBeenCalledExactlyOnceWith(room.id);
  current.error("Room full");
  expect(find("Room full")).toBeDefined();
  lobby.close();
});

it("lets a first-time invitee name their corgi before joining the highlighted room", () => {
  const { callbacks, link, connect, find, body, lobby } = openPage(
    "?room=abc",
    "",
  );
  callbacks.rooms([{ ...room, id: "another" }, room]);
  expect(link.join).not.toHaveBeenCalled();
  const field = body.listVisible().find((n) => n.value === profile.name)!;
  field.value = "New friend";
  field.oninput!();
  find("Join invite").onclick!();
  expect(connect.mock.calls[1][0].name).toBe("New friend");
  connect.mock.calls[1][1].rooms([room]);
  expect(link.join).toHaveBeenCalledExactlyOnceWith(room.id);
  lobby.close();
});

async function openLocalLobby(
  server: ReturnType<typeof createServer>,
  name: string,
) {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => server.close());
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Missing lobby port");
  const page = mountPage("http://127.0.0.1:" + address.port, name);

  class BrowserSocket extends WebSocket {
    constructor(url: string) {
      super(url, { origin: location.origin });
    }
  }

  vi.stubGlobal("WebSocket", BrowserSocket);
  const lobby = openLobby(profile, connectSocket, vi.fn(), vi.fn());
  cleanup.push(lobby.close);
  return page;
}

it.each([10, 15])(
  "starts a bot room with a %i-second countdown",
  async (seconds) => {
    const { body, find } = await openLocalLobby(createLobby(), "Scout");
    await vi.waitFor(() => expect(find("● Online")).toBeDefined());

    const controls = body.listVisible();
    const countdown = controls.find((node) =>
      node.children.includes(find("Countdown · 15 sec")),
    )!;
    expect(countdown.children.map((option) => option.textContent)).toEqual([
      "Countdown · 10 sec",
      "Countdown · 15 sec",
      "Countdown · 1 min",
      "Countdown · 3 min",
    ]);
    expect(countdown.value).toBe("10");
    if (seconds !== 10) countdown.value = String(seconds);

    const fill = controls.find((node) =>
      node.children.includes(find("Fill empty slots with bots")),
    )!;
    fill.children[0].checked = true;
    find("Create room").onclick!();
    await vi.waitFor(() =>
      expect(find(`Starting in ${seconds}s`)).toBeDefined(),
    );
  },
);

it("recovers on the same origin when a static preview is replaced by the game server", async () => {
  const preview = createServer((_, response) =>
    response.writeHead(200).end("Game"),
  );
  const { find } = await openLocalLobby(preview, "Corgi2");
  await vi.waitFor(() => expect(find("Reconnect")).toBeDefined());
  expect(
    find("Can't reach the lobby. Check that the game server is running."),
  ).toBeDefined();
  expect(find("Create room").disabled).toBe(true);

  attachLobby(preview);
  await vi.waitFor(() => expect(find("● Online")).toBeDefined(), {
    timeout: 3000,
  });
  find("Create room").onclick!();
  await vi.waitFor(() => expect(find("Corgi2")).toBeDefined());
  expect(find("Waiting for a second player")).toBeDefined();
});

it("keeps a rejected registration editable and reconnects with the corrected profile", async () => {
  const saved = "x".repeat(41);
  const { find, body } = await openLocalLobby(createLobby(), saved);
  await vi.waitFor(() => expect(find("Reconnect")).toBeDefined());
  expect(
    find("Check your display name and corgi, then reconnect."),
  ).toBeDefined();

  const name = body.listVisible().find((node) => node.value === saved)!;
  expect(name.disabled).toBe(false);
  name.value = "Panda";
  find("Reconnect").onclick!();
  await vi.waitFor(() => expect(find("● Online")).toBeDefined());
  expect(find("Reconnect")).toBeUndefined();
});

it("recovers after going offline without repeating a room action or reconnecting after exit", () => {
  const { callbacks, connect, link, lobby, find, body } = openPage();
  callbacks.rooms([]);
  body.listVisible().find((node) => node.value === "Scout")!.value = "Milo";
  find("Create room").onclick!();
  const renamed = connect.mock.calls[1][1];

  window.dispatchEvent(new Event("offline"));
  expect(
    find("You're offline. We'll reconnect when you're back."),
  ).toBeDefined();
  vi.advanceTimersByTime(60000);
  expect(connect).toHaveBeenCalledTimes(2);

  window.dispatchEvent(new Event("online"));
  renamed.rooms([]);
  renamed.closed();
  connect.mock.calls[2][1].rooms([]);
  expect(find("● Online")).toBeDefined();
  expect(link.create).not.toHaveBeenCalled();

  connect.mock.calls[2][1].closed();
  expect(find("Lost connection to the lobby.")).toBeDefined();
  lobby.close();
  window.dispatchEvent(new Event("online"));
  vi.advanceTimersByTime(60000);
  expect(connect).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it("cancels the scheduled retry when a player reconnects manually after a timeout", () => {
  const { connect, find, lobby } = openPage();
  vi.advanceTimersByTime(15000);
  expect(find("The lobby took too long to respond.")).toBeDefined();
  find("Reconnect").onclick!();
  connect.mock.calls[1][1].rooms([]);

  vi.advanceTimersByTime(60000);
  expect(connect).toHaveBeenCalledTimes(2);
  expect(find("● Online")).toBeDefined();
  lobby.close();
});

it("returns the host to live rooms after losing the connection in a waiting room", async () => {
  const server = createLobby();
  let disconnect: () => void;
  server.once("upgrade", (_, socket) => {
    disconnect = () => socket.destroy();
  });
  const { find } = await openLocalLobby(server, "Rudy");
  await vi.waitFor(() => expect(find("● Online")).toBeDefined());
  find("Create room").onclick!();
  await vi.waitFor(() => expect(find("Copy invite")).toBeDefined());

  disconnect!();
  await vi.waitFor(() =>
    expect(find("Lost connection to the lobby.")).toBeDefined(),
  );
  expect(find("Copy invite")).toBeUndefined();
  await vi.waitFor(() => expect(find("● Online")).toBeDefined(), {
    timeout: 3000,
  });
  expect(find("Create room").disabled).toBe(false);
  expect(find("Join")).toBeUndefined();
});

it("keeps an invitation through failed handshakes and attempts to join only once", () => {
  const { callbacks, connect, link, lobby } = openPage("?room=abc");
  callbacks.closed();
  vi.advanceTimersByTime(1000);
  const retry = connect.mock.calls[1][1];
  retry.closed();
  vi.advanceTimersByTime(1000);
  expect(connect).toHaveBeenCalledTimes(2);

  vi.advanceTimersByTime(1000);
  const registered = connect.mock.calls[2][1];
  registered.rooms([room]);
  registered.closed();
  vi.advanceTimersByTime(1000);
  connect.mock.calls[3][1].rooms([room]);
  expect(link.join).toHaveBeenCalledExactlyOnceWith(room.id);
  lobby.close();
});

it("prepares only the joined arena during the countdown, once across roster changes", () => {
  const { callbacks, prepare, lobby } = openPage();
  cleanup.push(lobby.close);
  callbacks.rooms([room, { ...room, id: "def", region: 2 }]);
  callbacks.room(room, 0);
  expect(prepare).not.toHaveBeenCalled();

  const startsAt = Date.now() + 10000;
  callbacks.room({ ...room, startsAt }, 0);
  callbacks.room({ ...room, startsAt, players: [profile, profile] }, 0);
  expect(prepare).toHaveBeenCalledExactlyOnceWith(room.region);
});

it("updates each guest route and ping while waiting", () => {
  const { callbacks, find } = openPage();
  callbacks.room({ ...room, players: [profile, profile] }, 1);
  callbacks.latency!([null, { direct: true, ms: 17 }]);
  expect(find("Local · 0 ms")).toBeDefined();
  expect(find("WebRTC · 17 ms")).toBeDefined();
  callbacks.latency!([null, { direct: false, ms: 32 }]);
  expect(find("WebSocket · 32 ms")).toBeDefined();
  expect(find("WebRTC · 17 ms")).toBeUndefined();
});
