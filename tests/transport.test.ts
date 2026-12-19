import { afterEach, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { createLobby } from "../server/index.mjs";
import { connect } from "../src/royale/online/link";
import type { Room, Round, Profile } from "../src/royale/online/protocol";

const profile: Profile = {
  name: "Rusty",
  coat: 0,
  bandana: 8,
  ears: "up",
  sex: "male",
};
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  vi.unstubAllGlobals();
});

async function listen() {
  const server = createLobby(600);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => server.close());
  const host = "127.0.0.1:" + server.address().port;
  vi.stubGlobal("location", { protocol: "http:", host });
  vi.stubGlobal("WebSocket", WebSocket);
  return "ws://" + host + "/lobby";
}

function openPlayer() {
  const events = {
    packet: vi.fn(),
    departed: vi.fn(),
    error: vi.fn(),
    closed: vi.fn(),
  };
  const state: typeof events & {
    rooms?: Room[];
    room?: Room | null;
    round?: Round;
  } = events;
  const link = connect(profile, {
    ...events,
    rooms: (rooms) => (state.rooms = rooms),
    room: (room) => (state.room = room),
    start: (round) => (state.round = round),
  });
  cleanup.push(link.close);
  return { state, link };
}

test("sixteen players share a seed, exchange snapshots and inputs and keep their slots after a departure", async () => {
  await listen();
  const [host, ...others] = Array.from({ length: 17 }, openPlayer);
  await vi.waitFor(() => expect(others.every((p) => p.state.rooms)).toBe(true));

  host.link.create(-1, false);
  await vi.waitFor(() => expect(others[0].state.rooms).toHaveLength(1));
  const room = others[0].state.rooms![0];
  expect(room.startsAt).toBe(0);
  expect(room.region).toBeGreaterThanOrEqual(0);

  const spare = others.pop()!;
  for (const p of others) p.link.join(room.id);
  await vi.waitFor(() => expect(host.state.room?.players).toHaveLength(16));
  spare.link.join(room.id);
  await vi.waitFor(() => expect(spare.state.error).toHaveBeenCalled());

  await vi.waitFor(
    () => expect(others.every((p) => p.state.round)).toBe(true),
    { timeout: 2500 },
  );
  expect(others.map((p) => p.state.round!.slot).sort((a, b) => a - b)).toEqual(
    Array.from({ length: 15 }, (_, i) => i + 1),
  );

  const data = new Uint8Array([9, 8, 7]).buffer;
  host.link.broadcast(data);
  for (const p of others) {
    expect(p.state.round!.seed).toBe(host.state.round!.seed);
    p.link.send(0, data);
  }
  await vi.waitFor(() => expect(host.state.packet).toHaveBeenCalledTimes(15));
  for (const p of others) {
    expect(p.state.packet).toHaveBeenCalledWith(0, data);
    expect(host.state.packet).toHaveBeenCalledWith(p.state.round!.slot, data);
  }

  others[0].link.close();
  await vi.waitFor(() =>
    expect(host.state.departed).toHaveBeenCalledWith(
      others[0].state.round!.slot,
    ),
  );

  host.link.close();
  await vi.waitFor(() => expect(others[1].state.closed).toHaveBeenCalled());
});

test("rejects malformed profiles and limits lobby floods", async () => {
  const url = await listen();
  const socket = new WebSocket(url);
  cleanup.push(() => socket.terminate());
  const messages = vi.fn();
  socket.on("message", (data) => messages(JSON.parse(data.toString()).type));
  await new Promise((resolve) => socket.once("open", resolve));
  socket.send(
    JSON.stringify({
      type: "hello",
      id: crypto.randomUUID().replaceAll("-", ""),
      profile: { ...profile, coat: -1 },
    }),
  );
  await vi.waitFor(() => expect(messages).toHaveBeenCalledWith("error"));
  for (let i = 0; i < 100; i++) socket.send('{"type":"list"}');
  await vi.waitFor(() => expect(socket.readyState).toBe(WebSocket.CLOSED));
});

test("negotiates through the lobby and relays when the direct channel backs up or fails", async () => {
  await listen();
  const channels: TestPeer[] = [];

  class TestPeer {
    localDescription?: { sdp: string };
    onicecandidate?: (event: { candidate: null }) => void;
    onconnectionstatechange?: () => void;
    connectionState = "new";
    channel = { send: vi.fn(), readyState: "connecting", bufferedAmount: 0 };
    createDataChannel() {
      channels.push(this);
      return this.channel;
    }
    async setLocalDescription() {
      this.localDescription = {
        sdp: this.connectionState === "new" ? "offer" : "answer",
      };
      this.onicecandidate?.({ candidate: null });
    }
    async setRemoteDescription({ sdp, type }: { sdp: string; type: string }) {
      if (sdp !== type) throw Error("Unexpected SDP");
      this.connectionState = "connected";
      this.channel.readyState = "open";
    }
    close() {
      this.channel.readyState = "closed";
    }
  }

  vi.stubGlobal("RTCPeerConnection", TestPeer);
  const host = openPlayer(),
    guest = openPlayer();
  host.link.create(0, true);
  await vi.waitFor(() => expect(guest.state.rooms).toHaveLength(1));
  guest.link.join(host.state.room!.id);
  await vi.waitFor(
    () =>
      expect(
        channels.filter((c) => c.connectionState === "connected"),
      ).toHaveLength(2),
    { timeout: 2500 },
  );

  const direct = channels.find((c) => c.localDescription?.sdp === "offer")!;
  const data = new Uint8Array([5]).buffer;
  host.link.send(1, data);
  expect(direct.channel.send).toHaveBeenCalledWith(data);
  direct.channel.bufferedAmount = 2 ** 21;
  host.link.send(1, data);
  await vi.waitFor(() => expect(guest.state.packet).toHaveBeenCalledTimes(1));

  direct.channel.bufferedAmount = 0;
  direct.connectionState = "failed";
  direct.onconnectionstatechange!();
  host.link.send(1, data);
  await vi.waitFor(() => expect(guest.state.packet).toHaveBeenCalledTimes(2));
});

test("the server drops guest-to-guest frames even when the sender bypasses Link", async () => {
  await listen();
  const sockets: WebSocket[] = [];
  class CapturedSocket extends WebSocket {
    constructor(url: string) {
      super(url);
      sockets.push(this);
    }
  }
  vi.stubGlobal("WebSocket", CapturedSocket);
  const host = openPlayer(),
    first = openPlayer(),
    second = openPlayer();
  host.link.create(0, true);
  await vi.waitFor(() => expect(host.state.room).toBeTruthy());
  for (const guest of [first, second]) guest.link.join(host.state.room!.id);
  await vi.waitFor(() => expect(second.state.round).toBeTruthy(), {
    timeout: 2500,
  });

  const received = vi.fn();
  sockets[2].on("message", (_, binary) => {
    if (binary) received();
  });
  sockets[1].send(new Uint8Array([second.state.round!.slot, 5]));
  sockets[1].send(new Uint8Array([0, 5]));
  await vi.waitFor(() => expect(host.state.packet).toHaveBeenCalled());
  host.link.broadcast(new Uint8Array([6]).buffer);
  await vi.waitFor(() => expect(second.state.packet).toHaveBeenCalled());
  expect(received).toHaveBeenCalledTimes(1);
});
