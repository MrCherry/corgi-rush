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
  vi.unstubAllEnvs();
});

async function listen(stunUrl?: string) {
  vi.stubEnv("STUN_URL", stunUrl);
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

  await exchangeBurst(host, others);

  others[0].link.close();
  await vi.waitFor(() =>
    expect(host.state.departed).toHaveBeenCalledWith(
      others[0].state.round!.slot,
    ),
  );

  host.link.close();
  await vi.waitFor(() => expect(others[1].state.closed).toHaveBeenCalled());
});

type Player = ReturnType<typeof openPlayer>;

async function exchangeBurst(host: Player, others: Player[]) {
  const snapshot = new Uint8Array(3000).buffer;
  const command = new Uint8Array(11).buffer;
  const result = new Uint8Array(65536).fill(42).buffer;
  for (let i = 0; i < 20; i++) host.link.broadcast(snapshot);
  host.link.broadcast(result, true);
  for (const p of others) {
    expect(p.state.round!.seed).toBe(host.state.round!.seed);
    for (let i = 0; i < 30; i++) p.link.send(0, command);
  }
  await vi.waitFor(
    () => {
      expect(host.state.packet).toHaveBeenCalledTimes(450);
      for (const p of others) expect(p.state.packet).toHaveBeenCalledTimes(21);
    },
    { timeout: 2500 },
  );

  for (const p of others) {
    expect(p.state.packet).toHaveBeenNthCalledWith(1, 0, snapshot);
    expect(p.state.packet).toHaveBeenLastCalledWith(0, result);
    expect(host.state.packet).toHaveBeenCalledWith(
      p.state.round!.slot,
      command,
    );
  }
}

test.each([
  "turn:demo:secret@relay.invalid",
  "stun:bad/route",
  "stun:[bad]:3478",
  "stun:host:65536",
])("rejects an invalid STUN endpoint before listening (%s)", async (url) => {
  await expect(listen(url)).rejects.toThrow("STUN_URL");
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

test.each([undefined, "stun:relay.example.org:3478"])(
  "negotiates with server STUN setting %s and relays failed channels and the final snapshot",
  async (stunUrl) => {
    await listen(stunUrl);
    const channels: TestPeer[] = [];

    class TestPeer {
      constructor(readonly config: RTCConfiguration) {}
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

    for (const peer of channels) {
      expect(peer.config.iceServers).toEqual(
        stunUrl ? [{ urls: stunUrl }] : [],
      );
    }

    const direct = channels.find((c) => c.localDescription?.sdp === "offer")!;
    const data = new Uint8Array([5]).buffer;
    expect(host.link.routes()).toEqual({ direct: 1, relay: 0 });
    host.link.broadcast(data);
    expect(direct.channel.send).toHaveBeenCalledWith(data);
    direct.channel.bufferedAmount = 2 ** 21;
    host.link.send(1, data);
    await vi.waitFor(() => expect(guest.state.packet).toHaveBeenCalledTimes(1));

    direct.channel.bufferedAmount = 0;
    const result = new Uint8Array([7]).buffer;
    host.link.broadcast(result, true);
    expect(direct.channel.send).toHaveBeenCalledTimes(1);
    await vi.waitFor(() =>
      expect(guest.state.packet).toHaveBeenLastCalledWith(0, result),
    );

    direct.connectionState = "failed";
    direct.onconnectionstatechange!();
    expect(host.link.routes()).toEqual({ direct: 0, relay: 1 });
    host.link.send(1, data);
    await vi.waitFor(() => expect(guest.state.packet).toHaveBeenCalledTimes(3));
  },
);

function captureSockets() {
  const sockets: CapturedSocket[] = [];
  class CapturedSocket extends WebSocket {
    congested = false;
    get bufferedAmount() {
      return this.congested ? 2 ** 21 : super.bufferedAmount;
    }
    constructor(url: string) {
      super(url);
      sockets.push(this);
    }
  }
  vi.stubGlobal("WebSocket", CapturedSocket);
  return sockets;
}

test("only the host can send one result, even if its ordinary queue is full", async () => {
  await listen();
  const sockets = captureSockets();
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
  sockets[1].send(new Uint8Array([255, 7]));
  sockets[1].send(new Uint8Array([0, 5]));
  await vi.waitFor(() => expect(host.state.packet).toHaveBeenCalled());
  host.link.broadcast(new Uint8Array([6]).buffer);
  await vi.waitFor(() => expect(second.state.packet).toHaveBeenCalled());
  expect(received).toHaveBeenCalledTimes(1);

  sockets[0].congested = true;
  const result = new Uint8Array([8]).buffer;
  host.link.broadcast(result, true);
  sockets[0].send(new Uint8Array([255, 9]));
  host.link.leave();
  await vi.waitFor(() => expect(second.state.closed).toHaveBeenCalled());
  expect(received).toHaveBeenCalledTimes(2);
  expect(second.state.packet).toHaveBeenLastCalledWith(0, result);
});

test("allows a longer gathering window and refuses unbounded timers", async () => {
  await listen();
  const host = openPlayer();
  host.link.create(2, true, 9000);
  await vi.waitFor(() => expect(host.state.error).toHaveBeenCalled());
  const earliest = Date.now();
  host.link.create(2, true, 180);
  await vi.waitFor(() => expect(host.state.room).toBeTruthy());
  expect(host.state.room!.startsAt).toBeGreaterThanOrEqual(earliest + 180000);
  expect(host.state.room!.startsAt).toBeLessThanOrEqual(Date.now() + 180000);
});
