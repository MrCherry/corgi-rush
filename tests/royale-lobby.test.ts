import { afterEach, expect, it, vi } from "vitest";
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

function openPage(search = "", saved = "Scout") {
  vi.useFakeTimers();
  const body = new ElementStub();
  vi.stubGlobal("document", { body, createElement: () => new ElementStub() });
  vi.stubGlobal("location", { href: "https://game.test/" + search });
  vi.stubGlobal("history", { replaceState: vi.fn() });
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: vi.fn() });
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });

  const link = {
    join: vi.fn(),
    routes: vi.fn(),
    create: vi.fn(),
    close: vi.fn(),
    leave: vi.fn(),
    list: vi.fn(),
    send: vi.fn(),
    broadcast: vi.fn(),
  };
  const connect = vi.fn((_: Profile, _callbacks: Callbacks) => ({ ...link }));

  const launch = vi.fn();
  const lobby = openLobby(profile, connect, launch, vi.fn());
  const find = (label: string) =>
    body.listVisible().find((node) => node.textContent === label)!;
  return {
    body,
    link,
    connect,
    launch,
    lobby,
    find,
    writeText,
    callbacks: connect.mock.calls[0][1],
  };
}

afterEach(() => {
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
  expect(link.create).toHaveBeenCalledWith(-1, false, 15);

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
