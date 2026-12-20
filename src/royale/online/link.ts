import { openHistory } from "./standings";
import { Route } from "./route";
import type {
  Latency,
  Callbacks,
  Link,
  Profile,
  Round,
  Room,
  RoundSummary,
} from "./protocol";

const maskedSnapshot = 254,
  finalSnapshot = 255,
  maxPacket = 65536,
  tagBytes = 4,
  maxQueue = 16 * 1024;
function getId() {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  try {
    const key = "rush.player";
    const saved = localStorage.getItem(key);
    if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved;
    localStorage.setItem(key, id);
  } catch {
    return id;
  }
  return id;
}
type EventMessage =
  | { type: "rooms"; rooms: Room[] }
  | {
      type: "room";
      room: Room | null;
      slot: number;
      keys?: number[];
      stunUrl?: string;
    }
  | { type: "probe"; seq: number; rows: Latency[] }
  | { type: "echo"; from: number; seq: number }
  | ({
      type: "start";
      roundNumber?: number;
      keys?: number[];
      stunUrl?: string;
      relayMask?: boolean;
    } & Round)
  | { type: "intermission"; delay: number | null; animationMs: number }
  | ({ type: "scores" } & RoundSummary)
  | { type: "signal"; from: number; sdp: string }
  | { type: "departed"; slot: number }
  | { type: "error"; message: string };

function createPeer(
  offer: boolean,
  stunUrl: string | undefined,
  signal: (sdp: string) => void,
  receive: (data: ArrayBuffer) => void,
  echo: (seq: number) => void,
) {
  const iceServers = stunUrl ? [{ urls: stunUrl }] : [];
  const pc = new RTCPeerConnection({ iceServers });
  const channel = pc.createDataChannel("game", {
    negotiated: true,
    id: 0,
    ordered: false,
    maxRetransmits: 0,
  });

  channel.binaryType = "arraybuffer";
  channel.onmessage = ({ data }) => {
    if (typeof data === "string" && /^\d{1,10}$/.test(data)) {
      if (offer) echo(Number(data));
      else if (canSend()) channel.send(data);
      return;
    }
    if (
      data instanceof ArrayBuffer &&
      data.byteLength &&
      data.byteLength <= maxPacket + tagBytes
    )
      receive(data);
  };

  function close() {
    channel.onmessage = null;
    pc.onicecandidate = null;
    pc.close();
  }

  channel.onerror = channel.onclose = close;
  pc.onconnectionstatechange = () => {
    if (["failed", "disconnected"].includes(pc.connectionState)) close();
  };
  pc.onicecandidate = ({ candidate }) => {
    if (!candidate && pc.localDescription) signal(pc.localDescription.sdp);
  };

  async function negotiate(sdp?: string) {
    if (sdp !== undefined)
      await pc.setRemoteDescription({ type: offer ? "answer" : "offer", sdp });
    if (sdp === undefined || !offer) await pc.setLocalDescription();
  }

  function canSend() {
    return channel.readyState === "open" && channel.bufferedAmount <= maxQueue;
  }

  if (offer) negotiate().catch(close);
  return {
    close,
    canSend,
    isOpen: () => channel.readyState === "open",
    accept(sdp: string) {
      negotiate(sdp).catch(close);
    },
    send(data: ArrayBuffer | string) {
      if (!canSend()) return false;
      try {
        if (typeof data === "string") channel.send(data);
        else channel.send(data);
        return true;
      } catch {
        close();
        return false;
      }
    },
  };
}

interface Path {
  key: number;
  slot: number;
  peer?: ReturnType<typeof createPeer>;
  route: Route;
}

function useDirect(path: Path) {
  return path.route.direct && path.peer?.canSend();
}

export function connect(
  profile: Profile,
  callbacks: Callbacks,
  history = openHistory(),
): Link {
  const id = getId();
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(scheme + "://" + location.host + "/lobby");
  socket.binaryType = "arraybuffer";
  let useRelayMask = false;
  const pending: string[] = [];
  const peers = new Map<number, Path>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let slot = -1;
  let seq = 0;
  let sentAt = 0;
  let playing = false;
  let seed = 0;
  let roundTag = 0;

  // A delayed packet from an earlier flight can have a higher tick than a fresh one.
  function tagPacket(data: ArrayBuffer) {
    if (!roundTag) return data;
    const frame = new Uint8Array(data.byteLength + tagBytes);
    new DataView(frame.buffer).setUint32(0, roundTag);
    frame.set(new Uint8Array(data), tagBytes);
    return frame.buffer;
  }

  function receive(from: number, data: ArrayBuffer) {
    if (!playing || !peers.has(from)) return;
    if (!roundTag) {
      if (data.byteLength <= maxPacket) callbacks.packet(from, data);
      return;
    }
    if (
      data.byteLength <= tagBytes ||
      new DataView(data).getUint32(0) !== roundTag
    )
      return;
    callbacks.packet(from, data.slice(tagBytes));
  }

  function control(message: object) {
    const json = JSON.stringify(message);
    if (socket.readyState === WebSocket.CONNECTING && pending.length < 16)
      pending.push(json);
    else if (socket.readyState === WebSocket.OPEN) socket.send(json);
  }

  function clear() {
    clearInterval(timer);
    timer = undefined;
    playing = false;
    for (const path of peers.values()) path.peer?.close();
    peers.clear();
  }

  function measure() {
    const rows: Latency[] = [null];
    for (const path of peers.values()) {
      rows[path.slot] = path.route.choose(seq, !!path.peer?.isOpen());
    }
    const stats = rows.map(
      (row, index) => row && { ...row, key: peers.get(index)?.key },
    );
    seq++;
    sentAt = performance.now();
    control({ type: "probe", seq, stats });
    for (const path of peers.values()) path.peer?.send(String(seq));
    if (!playing) callbacks.latency?.(rows);
  }

  function sendSignal(path: Path, early: boolean, sdp: string) {
    queueMicrotask(() => {
      if (peers.get(path.slot) !== path) return;
      control({
        type: "signal",
        to: path.slot,
        key: early ? path.key : undefined,
        sdp,
      });
    });
  }

  function openPath(to: number, key: number, stunUrl?: string, early = false) {
    const path: Path = { slot: to, key, route: new Route() };
    if (typeof RTCPeerConnection === "undefined") return path;
    try {
      path.peer = createPeer(
        slot === 0,
        stunUrl,
        (sdp) => sendSignal(path, early, sdp),
        (data) => {
          if (peers.get(path.slot) === path) receive(path.slot, data);
        },
        (id) => {
          if (id === seq) path.route.rtc.record(id, performance.now() - sentAt);
        },
      );
    } catch {
      path.route.direct = false;
    }
    return path;
  }

  function prepare(keys: number[], stunUrl?: string, early = true) {
    const previous = new Map(
      Array.from(peers.values(), (path) => [path.key, path]),
    );
    peers.clear();
    keys.forEach((key, to) => {
      if ((slot === 0) === (to === 0)) return;
      const path = previous.get(key) ?? openPath(to, key, stunUrl, early);
      path.slot = to;
      peers.set(to, path);
      previous.delete(key);
    });
    for (const path of previous.values()) path.peer?.close();
    if (early && slot === 0 && !timer) timer = setInterval(measure, 1000);
  }

  function onControl(msg: EventMessage) {
    switch (msg.type) {
      case "rooms":
        return callbacks.rooms(msg.rooms);
      case "echo":
        if (slot === 0 && msg.seq === seq)
          peers.get(msg.from)?.route.ws.record(seq, performance.now() - sentAt);
        return;
      case "probe": {
        const host = peers.get(0);
        if (!host) return;
        control({ type: "probe", seq: msg.seq });
        const row = msg.rows[slot];
        if (row) host.route.direct = row.direct;
        if (!playing) callbacks.latency?.(msg.rows);
        return;
      }
      case "room":
        slot = msg.slot;
        if (!msg.room) clear();
        else if (msg.keys) prepare(msg.keys, msg.stunUrl);
        return callbacks.room(msg.room, msg.slot);
      case "start": {
        const { room, version } = msg;
        seed = msg.seed;
        roundTag =
          msg.roundNumber && msg.roundNumber > 1
            ? 0xc0000000 + msg.roundNumber
            : 0;
        slot = msg.slot;
        useRelayMask = slot === 0 && msg.relayMask === true;
        const round = { room, slot, seed, version };
        if (msg.keys) prepare(msg.keys, msg.stunUrl);
        else if (!peers.size)
          prepare(
            room.players.map((_, i) => i),
            msg.stunUrl,
            false,
          );
        playing = true;
        return callbacks.start(round);
      }
      case "intermission":
        return callbacks.onIntermission?.(msg.delay, msg.animationMs);
      case "scores":
        return callbacks.onScores?.(history.record(msg));
      case "signal":
        return peers.get(msg.from)?.peer?.accept(msg.sdp);
      case "departed":
        peers.get(msg.slot)?.peer?.close();
        peers.delete(msg.slot);
        return callbacks.departed(msg.slot);
      case "error":
        return callbacks.error(msg.message);
    }
  }

  function relay(to: number, data: ArrayBuffer, mask = 0) {
    if (socket.readyState !== WebSocket.OPEN) return;
    const offset = mask ? 3 : 1;
    const frame = new Uint8Array(data.byteLength + offset);
    frame[0] = to;
    if (mask) new DataView(frame.buffer).setUint16(1, mask);
    frame.set(new Uint8Array(data), offset);
    socket.send(frame);
  }

  function send(to: number, data: ArrayBuffer) {
    const path = peers.get(to);
    if (!path || !data.byteLength || data.byteLength > maxPacket) return;
    data = tagPacket(data);
    if (useDirect(path) && path.peer?.send(data)) return;
    if (socket.bufferedAmount <= maxQueue) relay(to, data);
  }

  socket.onopen = () => {
    control({ type: "hello", id, profile, version: 2 });
    for (const json of pending.splice(0)) socket.send(json);
  };
  socket.onmessage = ({ data }) => {
    if (typeof data === "string") return onControl(JSON.parse(data));
    const from = new Uint8Array(data)[0];
    receive(from, data.slice(1));
  };
  socket.onerror = () => socket.close();
  socket.onclose = () => {
    clear();
    callbacks.closed();
  };

  return {
    list: () => control({ type: "list" }),
    create: (region, bots, seconds) =>
      control({ type: "create", region, bots, seconds }),
    join: (id) => control({ type: "join", id }),
    restart: () => control({ type: "restart", seed }),
    report: (rows) => control({ type: "report", rows, seed }),
    leave() {
      clear();
      control({ type: "leave" });
    },
    close() {
      socket.onmessage = null;
      clear();
      socket.close();
    },
    send,
    routes() {
      let direct = 0;
      for (const peer of peers.values()) if (useDirect(peer)) direct++;
      return { direct, relay: peers.size - direct };
    },
    getDirectMask() {
      if (!useRelayMask) return 0;
      let mask = 0;
      for (const [to, peer] of peers) if (useDirect(peer)) mask |= 1 << to;
      return mask;
    },
    broadcast(data, reliable = false, recipients) {
      if (!data.byteLength || data.byteLength > maxPacket) return;
      data = tagPacket(data);
      if (reliable && slot === 0) return relay(finalSnapshot, data);
      if (!peers.size) return;

      const congested = socket.bufferedAmount > maxQueue;
      let mask = 0;
      for (const [to, path] of peers) {
        if (recipients !== undefined && !(recipients & (1 << to))) continue;
        if (!reliable && useDirect(path) && path.peer?.send(data)) continue;
        if (congested) continue;
        if (useRelayMask) mask |= 1 << to;
        else relay(to, data);
      }
      if (mask) relay(maskedSnapshot, data, mask);
    },
  };
}
