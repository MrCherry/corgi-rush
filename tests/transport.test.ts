import { afterEach, expect, test, vi } from "bun:test";
import { createGameServer } from "../scripts/serve";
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

async function listen(stunUrl?: string, countdown = 600) {
  vi.stubEnv("STUN_URL", stunUrl);
  const server = createLobby(countdown);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => server.close());
  const host = "127.0.0.1:" + server.address().port;
  vi.stubGlobal("location", { protocol: "http:", host });
  vi.stubGlobal("WebSocket", WebSocket);
  return "ws://" + host + "/lobby";
}

function openPlayer() {
  const events = {
    latency: vi.fn(),
    onIntermission: vi.fn(),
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
  const sockets = captureSockets();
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

  expect(host.state.round!.version).toBe(2);
  expect(others.every((p) => p.state.round!.version === 2)).toBe(true);
  const upload = vi.spyOn(sockets[0], "send");
  await exchangeBurst(host, others);

  const frames = upload.mock.calls.map(([frame]) => frame.byteLength);
  expect(frames.slice(0, -1)).toEqual(Array(20).fill(3003));
  expect(frames.at(-1)).toBe(65537);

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
    for (let i = 0; i < 60; i++) p.link.send(0, command);
  }
  await vi.waitFor(
    () => {
      expect(host.state.packet).toHaveBeenCalledTimes(900);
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

function capturePeers() {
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
  return channels;
}

test.each([undefined, "", "stun:relay.example.org:3478"])(
  "negotiates with server STUN setting %s and relays failed channels and the final snapshot",
  async (stunUrl) => {
    await listen(stunUrl);
    const channels = capturePeers();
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

    expect(guest.state.round).toBeUndefined();
    await vi.waitFor(() => expect(guest.state.round).toBeDefined());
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
    queued = 0;
    get bufferedAmount() {
      return this.queued || super.bufferedAmount;
    }
    constructor(url: string) {
      super(url);
      sockets.push(this);
    }
  }
  vi.stubGlobal("WebSocket", CapturedSocket);
  return sockets;
}

async function startRoom(guests: number, host = openPlayer()) {
  const others = Array.from({ length: guests }, openPlayer);
  host.link.create(0, false);
  await vi.waitFor(() => expect(host.state.room).toBeTruthy());
  for (const guest of others) guest.link.join(host.state.room!.id);
  await vi.waitFor(
    () => expect(others.every((p) => p.state.round)).toBe(true),
    {
      timeout: 2500,
    },
  );
  others.sort((a, b) => a.state.round!.slot - b.state.round!.slot);
  return [host, ...others];
}

test("sends individual snapshots when the lobby omits support for a shared upload", async () => {
  await listen();
  const sockets = captureSockets();
  const host = openPlayer();
  const socket = sockets[0];
  const receive = socket.onmessage!;
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    delete message.relayMask;
    delete message.version;
    receive({ data: JSON.stringify(message) });
  };
  const [, ...guests] = await startRoom(15, host);
  expect(host.state.round!.version).toBeUndefined();

  const send = socket.send.bind(socket);
  const upload = vi.spyOn(socket, "send").mockImplementation((frame) => {
    socket.queued += frame.byteLength;
    send(frame);
  });
  const data = new Uint8Array(3000).buffer;
  host.link.broadcast(data);
  expect(upload).toHaveBeenCalledTimes(15);
  await vi.waitFor(() => {
    for (const guest of guests)
      expect(guest.state.packet).toHaveBeenCalledExactlyOnceWith(0, data);
  });
});

test("shares one snapshot upload between failed and congested channels without duplicating direct delivery", async () => {
  await listen();
  const sockets = captureSockets();
  const peers = capturePeers();
  const [host, first, second, third] = await startRoom(3);
  await vi.waitFor(() => expect(host.link.routes().direct).toBe(3));
  const [direct, failed, slow] = peers.filter(
    (p) => p.localDescription?.sdp === "offer",
  );
  failed.channel.send.mockImplementationOnce(() => {
    throw Error("Channel closed");
  });
  slow.channel.bufferedAmount = 32768;

  const upload = vi.spyOn(sockets[0], "send");
  const data = new Uint8Array(65536).fill(35).buffer;
  host.link.broadcast(data);
  const result = new Uint8Array([9]).buffer;
  host.link.broadcast(result, true);
  await vi.waitFor(() => {
    for (const guest of [first, second, third])
      expect(guest.state.packet).toHaveBeenLastCalledWith(0, result);
  });

  expect(upload).toHaveBeenCalledTimes(2);
  expect(direct.channel.send).toHaveBeenCalledWith(data);
  expect(first.state.packet).toHaveBeenCalledTimes(1);
  for (const guest of [second, third]) {
    expect(guest.state.packet).toHaveBeenCalledTimes(2);
    expect(guest.state.packet).toHaveBeenNthCalledWith(1, 0, data);
  }
});

test("rejects forged or invalid recipient lists and skips stale frames while the host queue drains", async () => {
  await listen();
  const sockets = captureSockets();
  const [host, first, second] = await startRoom(2);
  const received = vi.fn();
  for (const socket of sockets.slice(1)) {
    socket.on("message", (_, binary) => {
      if (binary) received();
    });
  }
  sockets[1].send(new Uint8Array([254, 0, 4, 33]));
  sockets[1].send(new Uint8Array([0, 8]));
  await vi.waitFor(() => expect(host.state.packet).toHaveBeenCalled());

  for (const bytes of [
    [254, 0, 6],
    [254, 0, 7, 44],
    [254, 0, 12, 55],
  ])
    sockets[0].send(new Uint8Array(bytes));

  sockets[0].queued = 32768;
  host.link.broadcast(new Uint8Array([3]).buffer);
  sockets[0].queued = 0;
  sockets[0].send(new Uint8Array([254, 0, 4, 77]));
  const result = new Uint8Array([5]).buffer;
  host.link.broadcast(result, true);
  await vi.waitFor(() => {
    for (const guest of [first, second])
      expect(guest.state.packet).toHaveBeenLastCalledWith(0, result);
  });
  expect(first.state.packet).toHaveBeenCalledTimes(1);
  expect(received).toHaveBeenCalledTimes(3);
  expect(second.state.packet).toHaveBeenNthCalledWith(
    1,
    0,
    new Uint8Array([77]).buffer,
  );
});

test("counts every relayed copy against the host's traffic limit", async () => {
  await listen();
  const sockets = captureSockets();
  const [host] = await startRoom(2);
  vi.useFakeTimers({ toFake: ["Date"] });
  cleanup.push(() => vi.useRealTimers());
  for (let i = 0; i < 376; i++) sockets[0].send(new Uint8Array([254, 0, 6, 3]));
  await vi.waitFor(() => expect(host.state.closed).toHaveBeenCalled());
});

test("asks an unversioned guest to reload before joining an updated host", async () => {
  await listen();
  const guest = await openSocket(location.host);
  await register(guest);
  const host = openPlayer();
  host.link.create(0, false);
  await vi.waitFor(() => expect(host.state.room).toBeTruthy());

  const response = vi.fn();
  guest.on("message", (data) => response(JSON.parse(data.toString())));
  guest.send(JSON.stringify({ type: "join", id: host.state.room!.id }));
  await vi.waitFor(() =>
    expect(response).toHaveBeenCalledWith({
      type: "error",
      message: "Game updated. Reload this tab.",
    }),
  );
  expect(host.state.room!.players).toHaveLength(1);
});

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

  sockets[0].queued = 2 ** 21;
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

async function openSocket(host: string) {
  const socket = new WebSocket("ws://" + host + "/lobby", {
    origin: "http://" + host,
    family: 4,
    handshakeTimeout: 2500,
  });
  cleanup.push(() => socket.terminate());
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return socket;
}

async function register(socket: WebSocket) {
  const receive = vi.fn();
  socket.on("message", (data) => receive(JSON.parse(data.toString())));
  const id = crypto.randomUUID().replaceAll("-", "");
  socket.send(JSON.stringify({ type: "hello", id, profile }));
  await vi.waitFor(() =>
    expect(receive).toHaveBeenCalledWith({ type: "rooms", rooms: [] }),
  );
}

test("allows a player connecting just before a heartbeat to finish registration", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  cleanup.push(() => vi.useRealTimers());
  await listen();
  vi.advanceTimersByTime(14999);
  const socket = await openSocket(location.host);

  vi.advanceTimersByTime(1);
  await register(socket);
});

test.each(["dev", "preview"] as const)(
  "%s accepts local players on the game's own port",
  async (mode) => {
    const server = await createGameServer(mode);
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    cleanup.push(() => server.close());

    const socket = await openSocket("localhost:" + server.address().port);
    await register(socket);
  },
);

test("shares the delta between direct and relayed guests while recovering one direct guest", async () => {
  await listen();
  const sockets = captureSockets();
  const peers = capturePeers();
  const [host, first, second, third, fourth] = await startRoom(4);
  await vi.waitFor(() => expect(host.link.routes().direct).toBe(4));
  const [direct, slow, ...others] = peers.filter(
    (p) => p.localDescription?.sdp === "offer",
  );
  for (const peer of others) peer.close();
  expect(host.link.getDirectMask!()).toBe(6);
  slow.channel.bufferedAmount = 32768;
  expect(host.link.getDirectMask!()).toBe(2);
  slow.channel.bufferedAmount = 0;

  const upload = vi.spyOn(sockets[0], "send");
  const delta = new Uint8Array([5]).buffer;
  const full = new Uint8Array([8]).buffer;
  host.link.broadcast(delta, false, 26);
  host.link.broadcast(full, false, 4);
  await vi.waitFor(() =>
    expect(fourth.state.packet).toHaveBeenCalledWith(0, delta),
  );

  expect(upload).toHaveBeenCalledTimes(1);
  expect(direct.channel.send).toHaveBeenCalledExactlyOnceWith(delta);
  expect(slow.channel.send).toHaveBeenCalledExactlyOnceWith(full);
  expect(first.state.packet).not.toHaveBeenCalled();
  expect(second.state.packet).not.toHaveBeenCalled();
  expect(third.state.packet).toHaveBeenCalledExactlyOnceWith(0, delta);
});

test("shows host round trips to both players before the countdown ends", async () => {
  await listen(undefined, 10000);
  const host = openPlayer(),
    guest = openPlayer();
  host.link.create(0, false);
  await vi.waitFor(() => expect(host.state.room).toBeTruthy());
  guest.link.join(host.state.room!.id);
  await vi.waitFor(
    () =>
      expect(guest.state.latency).toHaveBeenCalledWith([
        null,
        { direct: false, ms: expect.any(Number) },
      ]),
    { timeout: 3500 },
  );
  expect(host.state.latency).toHaveBeenCalledWith(
    guest.state.latency.mock.calls.at(-1)![0],
  );
  expect(guest.state.round).toBeUndefined();
  expect(host.state.packet).not.toHaveBeenCalled();
});

test("only the host can skip the rematch countdown", async () => {
  await listen();
  const sockets = captureSockets();
  const [host, guest] = await startRoom(1);
  const old = host.state.round!;
  host.link.broadcast(new Uint8Array([9]).buffer, true);
  await vi.waitFor(() => expect(guest.state.onIntermission).toHaveBeenCalled());

  sockets[1].send(JSON.stringify({ type: "restart", seed: old.seed }));
  guest.link.send(0, new Uint8Array([1]).buffer);
  await vi.waitFor(() => expect(host.state.packet).toHaveBeenCalled());
  expect(host.state.round).toBe(old);

  host.link.restart();
  await vi.waitFor(() => expect(guest.state.round!.seed).not.toBe(old.seed));
  expect(host.state.round!.room.id).toBe(old.room.id);
});

test("reassigns seats after a departure and drops packets from the previous round", async () => {
  await listen();
  const sockets = captureSockets();
  const [host, first, second] = await startRoom(2);
  const old = host.state.round!;
  host.link.broadcast(new Uint8Array([9]).buffer, true);
  await vi.waitFor(() =>
    expect(second.state.onIntermission).toHaveBeenCalled(),
  );
  first.link.close();
  await vi.waitFor(() => expect(host.state.departed).toHaveBeenCalled());

  host.link.restart();
  await vi.waitFor(() => expect(second.state.round!.seed).not.toBe(old.seed));
  expect(second.state.round!.slot).toBe(1);
  expect(host.state.round!.room.players).toHaveLength(2);

  sockets[0].send(new Uint8Array([1, 1, 2, 3, 4, 5]));
  const data = new Uint8Array([3]).buffer;
  host.link.broadcast(data);
  await vi.waitFor(() =>
    expect(second.state.packet).toHaveBeenLastCalledWith(0, data),
  );
  expect(second.state.packet).toHaveBeenCalledTimes(2);
});

test("cancels the rematch if the last opponent leaves a room without bots", async () => {
  await listen();
  const [host, guest] = await startRoom(1);
  host.link.broadcast(new Uint8Array([9]).buffer, true);
  await vi.waitFor(() =>
    expect(host.state.onIntermission).toHaveBeenCalledWith(
      600,
      expect.any(Number),
    ),
  );
  guest.link.close();
  await vi.waitFor(() =>
    expect(host.state.onIntermission).toHaveBeenLastCalledWith(
      null,
      expect.any(Number),
    ),
  );
});

test("a host with bots can replay alone", async () => {
  await listen();
  const host = openPlayer();
  host.link.create(4, true);
  await vi.waitFor(() => expect(host.state.round).toBeTruthy(), {
    timeout: 2500,
  });
  const old = host.state.round!;
  host.link.broadcast(new Uint8Array([9]).buffer, true);
  await vi.waitFor(() => expect(host.state.onIntermission).toHaveBeenCalled());
  host.link.restart();
  await vi.waitFor(() => expect(host.state.round!.seed).not.toBe(old.seed));
  expect(host.state.round!.room).toMatchObject({ bots: true, region: 4 });
});
