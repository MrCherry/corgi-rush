import type { Callbacks, Link, Profile, Round, Room } from "./protocol";

const maskedSnapshot = 254,
  finalSnapshot = 255,
  maxPacket = 65536,
  maxQueue = 16 * 1024;
let tabId: string;
function getId() {
  if (tabId) return tabId;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  try {
    const key = "rush.session";
    const saved = sessionStorage.getItem(key);
    if (saved && /^[a-f0-9]{32}$/.test(saved)) return (tabId = saved);
    sessionStorage.setItem(key, id);
  } catch {
    return (tabId = id);
  }
  return (tabId = id);
}
type EventMessage =
  | { type: "rooms"; rooms: Room[] }
  | { type: "room"; room: Room | null; slot: number }
  | ({
      type: "start";
      stunUrl?: string;
      relayMask?: boolean;
    } & Round)
  | { type: "signal"; from: number; sdp: string }
  | { type: "departed"; slot: number }
  | { type: "error"; message: string };

function createPeer(
  offer: boolean,
  stunUrl: string | undefined,
  signal: (sdp: string) => void,
  receive: (data: ArrayBuffer) => void,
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
    if (
      data instanceof ArrayBuffer &&
      data.byteLength &&
      data.byteLength <= maxPacket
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
    send(data: ArrayBuffer) {
      if (!canSend()) return false;
      try {
        channel.send(data);
        return true;
      } catch {
        close();
        return false;
      }
    },
  };
}

export function connect(profile: Profile, callbacks: Callbacks): Link {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(scheme + "://" + location.host + "/lobby");
  socket.binaryType = "arraybuffer";
  let useRelayMask = false;
  const pending: string[] = [];
  const peers = new Map<number, ReturnType<typeof createPeer> | null>();

  function control(message: object) {
    const json = JSON.stringify(message);
    if (socket.readyState === WebSocket.CONNECTING && pending.length < 16)
      pending.push(json);
    else if (socket.readyState === WebSocket.OPEN) socket.send(json);
  }

  function clear() {
    for (const peer of peers.values()) peer?.close();
    peers.clear();
  }

  function start(round: Round, stunUrl?: string) {
    clear();
    round.room.players.forEach((_, to) => {
      if ((round.slot === 0) === (to === 0)) return;
      if (typeof RTCPeerConnection === "undefined") {
        peers.set(to, null);
        return;
      }
      try {
        const peer = createPeer(
          round.slot === 0,
          stunUrl,
          (sdp) => control({ type: "signal", to, sdp }),
          (data) => callbacks.packet(to, data),
        );
        peers.set(to, peer);
      } catch {
        peers.set(to, null);
      }
    });
    callbacks.start(round);
  }

  function onControl(msg: EventMessage) {
    switch (msg.type) {
      case "rooms":
        return callbacks.rooms(msg.rooms);
      case "room":
        return callbacks.room(msg.room, msg.slot);
      case "start": {
        const { room, slot, seed, version } = msg;
        useRelayMask = slot === 0 && msg.relayMask === true;
        const round = { room, slot, seed, version };
        return start(round, msg.stunUrl);
      }
      case "signal":
        return peers.get(msg.from)?.accept(msg.sdp);
      case "departed":
        peers.get(msg.slot)?.close();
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
    if (!peers.has(to) || !data.byteLength || data.byteLength > maxPacket)
      return;
    if (peers.get(to)?.send(data)) return;
    if (socket.bufferedAmount <= maxQueue) relay(to, data);
  }

  socket.onopen = () => {
    control({ type: "hello", id: getId(), profile, version: 2 });
    for (const json of pending.splice(0)) socket.send(json);
  };
  socket.onmessage = ({ data }) => {
    if (typeof data === "string") return onControl(JSON.parse(data));
    const from = new Uint8Array(data)[0];
    if (peers.has(from)) callbacks.packet(from, data.slice(1));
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
    leave() {
      clear();
      control({ type: "leave" });
    },
    close() {
      clear();
      socket.close();
    },
    send,
    routes() {
      let direct = 0;
      for (const peer of peers.values()) if (peer?.isOpen()) direct++;
      return { direct, relay: peers.size - direct };
    },
    getDirectMask() {
      if (!useRelayMask) return 0;
      let mask = 0;
      for (const [to, peer] of peers) if (peer?.canSend()) mask |= 1 << to;
      return mask;
    },
    broadcast(data, reliable = false, recipients) {
      if (!peers.size || !data.byteLength || data.byteLength > maxPacket)
        return;
      if (reliable && !peers.has(0)) return relay(finalSnapshot, data);

      const congested = socket.bufferedAmount > maxQueue;
      let mask = 0;
      for (const [to, peer] of peers) {
        if (recipients !== undefined && !(recipients & (1 << to))) continue;
        if (!reliable && peer?.send(data)) continue;
        if (congested) continue;
        if (useRelayMask) mask |= 1 << to;
        else relay(to, data);
      }
      if (mask) relay(maskedSnapshot, data, mask);
    },
  };
}
