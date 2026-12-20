import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { isIPv6 } from "node:net";
import { randomBytes, randomInt } from "node:crypto";
import { pathToFileURL } from "node:url";
import sirv from "sirv";
import { WebSocketServer, WebSocket } from "ws";
import countdowns from "./countdowns.json" with { type: "json" };
import { getResults, readReport } from "./standings.mjs";

const capacity = 16,
  heartbeatMs = 15000,
  resultAnimationMs = 1800,
  maskedSnapshot = 254,
  finalSnapshot = 255,
  maxPacket = 65536,
  tagBytes = 4,
  maxGameQueue = 16 * 1024,
  maxControlQueue = 1024 * 1024,
  reloadMessage = "Game updated. Reload this tab.";
function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}
function readProfile(value) {
  const { name, coat, bandana, sex, ears } = value ?? {};
  if (typeof name !== "string") return;
  if (!name.trim() || name.length > 40 || /\p{Cc}/u.test(name)) return;
  if (!inRange(coat, 0, 5) || !inRange(bandana, 0, 8)) return;
  if (
    !["male", "female"].includes(sex) ||
    !["up", "left", "right"].includes(ears)
  )
    return;
  return { name: name.trim(), coat, bandana, sex, ears };
}
function send(client, message) {
  if (client.socket.readyState !== WebSocket.OPEN) return;
  const binary = Buffer.isBuffer(message);
  const limit = binary ? maxGameQueue : maxControlQueue;
  if (client.socket.bufferedAmount > limit) {
    if (!binary) client.socket.terminate();
    return;
  }
  client.socket.send(binary ? message : JSON.stringify(message));
}
function reject(client, message = "Invalid request.") {
  send(client, { type: "error", message });
}
function findPeer(client, to, waiting = false) {
  const game = client.game;
  if (!game || (!waiting && !game.started)) return;
  if (!inRange(to, 0, capacity - 1)) return;
  if ((client.slot === 0) === (to === 0)) return;
  return game.members[to];
}
function broadcastResult(client, data, rooms) {
  const { game, slot } = client;
  if (!game?.started || slot !== 0 || game.resultSent) return;
  game.resultSent = true;
  if (game.report) {
    for (const member of game.members) {
      if (member) send(member, getResults(game, member));
    }
  }
  data[0] = slot;
  for (const guest of game.members.slice(1)) {
    if (guest?.socket.readyState === WebSocket.OPEN) guest.socket.send(data);
  }
  rooms.finish(game);
}
function relaySnapshot(client, data) {
  const { game, slot } = client;
  if (!game?.started || slot !== 0 || data.length < 4) return;
  const mask = data.readUInt16BE(1);
  const guestSlots = (1 << game.members.length) - 2;
  if (!mask || (mask & guestSlots) !== mask) return;

  const guests = game.members.filter(
    (guest, id) => guest && (mask & (1 << id)) !== 0,
  );
  if (!guests.length) return;
  const frame = data.subarray(2);
  const extra = guests.length - 1;
  if (!allowTraffic(client, frame.length * extra, extra)) return;

  frame[0] = slot;
  for (const guest of guests) send(guest, frame);
}
function relay(client, data, rooms) {
  if (data.length < 2) return;
  const header = data[0] === maskedSnapshot ? 3 : 1;
  const limit = client.game?.round > 1 ? maxPacket + tagBytes : maxPacket;
  if (data.length > limit + header) return client.socket.terminate();
  if (data[0] === maskedSnapshot) return relaySnapshot(client, data);
  if (data[0] === finalSnapshot) return broadcastResult(client, data, rooms);
  const peer = findPeer(client, data[0]);
  if (!peer) return;
  data[0] = client.slot;
  send(peer, data);
}
function signal(client, { to, sdp, key }) {
  if (key !== undefined && client.slot === 0 && client.game)
    to = client.game.members.findIndex((member) => member?.key === key);
  const peer = findPeer(client, to, key !== undefined);
  if (!peer || (key !== undefined && key !== peer.key)) return;
  if (typeof sdp !== "string" || client.signalled.has(peer.key)) return;
  if (!sdp || Buffer.byteLength(sdp) > 12000) return;
  client.signalled.add(peer.key);
  send(peer, { type: "signal", from: client.slot, sdp });
}

function probe(client, { seq, stats }) {
  const game = client.game;
  if (!game || !inRange(seq, 1, 0x7fffffff)) return;
  if (client.slot) {
    send(game.members[0], { type: "echo", from: client.slot, seq });
    return;
  }
  if (!Array.isArray(stats) || stats.length > capacity) return;
  if (Date.now() < game.nextProbe) return;
  game.nextProbe = Date.now() + 500;
  const rows = game.members.map((member, slot) => {
    const row = stats[slot];
    if (!member || !slot || row?.key !== member.key) return null;
    if (!inRange(row.ms, 0, 60000)) return null;
    return { direct: row.direct === true, ms: row.ms };
  });
  for (const guest of game.members.slice(1))
    if (guest) send(guest, { type: "probe", seq, rows });
}

function createRooms(clients, countdown, stunUrl) {
  const waiting = new Map();
  let refresh;

  function list(client) {
    send(client, {
      type: "rooms",
      rooms: Array.from(waiting.values(), (game) => game.room),
    });
  }

  function publish() {
    if (refresh) return;
    refresh = setTimeout(() => {
      refresh = undefined;
      for (const client of clients)
        if (client.profile && !client.game) list(client);
    }, 50);
  }

  function sendRoster({ room, members }, message) {
    room.players = members.map((member) => member.profile);
    const keys = members.map((member) => member.key);
    members.forEach((client, slot) => {
      client.slot = slot;
      send(client, { ...message, room, slot, keys, stunUrl });
    });
    publish();
  }

  function start(game) {
    clearTimeout(game.timer);
    waiting.delete(game.room.id);
    game.started = true;
    game.resultSent = false;
    game.report = undefined;
    game.seed = randomInt(1, 2 ** 31);
    game.round++;
    game.members = game.members.filter(Boolean);
    game.capacity = game.room.bots ? capacity : game.members.length;
    game.seats = game.members.map(({ id, key }) => ({ id, key }));

    sendRoster(game, {
      type: "start",
      seed: game.seed,
      roundNumber: game.round,
      relayMask: true,
      version: game.members[0].version,
    });
  }

  function hasOpponents(game) {
    return game.room.bots || game.members.slice(1).some(Boolean);
  }

  function report(client, msg) {
    const game = client.game;
    if (client.slot !== 0 || !game?.started || game.resultSent) return;
    if (msg.seed !== game.seed || game.report) return;
    game.report = readReport(game, msg.rows);
  }

  function finish(game) {
    const delay = hasOpponents(game) ? game.delay : null;
    clearTimeout(game.timer);
    if (delay !== null) {
      const wait = resultAnimationMs + delay;
      game.room.startsAt = Date.now() + wait;
      game.timer = setTimeout(() => start(game), wait);
    }
    const message = {
      type: "intermission",
      delay,
      animationMs: resultAnimationMs,
    };
    for (const member of game.members) {
      if (member) send(member, message);
    }
  }

  function restart(client, seed) {
    const game = client.game;
    if (client.slot !== 0 || !game?.resultSent || seed !== game.seed) return;
    if (hasOpponents(game)) start(game);
  }

  function update(game) {
    const { room, members } = game;
    if (!room.bots && members.length === 1) {
      clearTimeout(game.timer);
      room.startsAt = 0;
    } else if (!room.startsAt) {
      room.startsAt = Date.now() + game.delay;
      game.timer = setTimeout(() => start(game), game.delay);
    }
    sendRoster(game, { type: "room" });
  }

  function enter(client, game) {
    if (!game || game.members.length >= capacity)
      return reject(client, "Room full or no longer available.");
    if (game.members.length && client.version !== game.members[0].version)
      return reject(client, reloadMessage);

    client.key = ++game.lastKey;
    game.members.push(client);
    client.game = game;
    client.signalled.clear();
    update(game);
  }

  function create(client, { region, bots, seconds }) {
    if (seconds !== undefined && !countdowns.includes(seconds))
      return reject(client);
    if (!inRange(region, -1, 5) || typeof bots !== "boolean")
      return reject(client);
    const delay = seconds === undefined ? countdown : seconds * 1000;
    const game = createRoom(region, bots, delay);
    waiting.set(game.room.id, game);
    enter(client, game);
  }

  function createRoom(region, bots, delay) {
    const id = randomBytes(9).toString("base64url");
    const room = {
      id,
      region: region === -1 ? randomInt(6) : region,
      bots,
      players: [],
      startsAt: 0,
    };
    return {
      room,
      delay,
      members: [],
      started: false,
      round: 0,
      lastKey: 0,
      nextProbe: 0,
    };
  }

  function reset(client) {
    client.game = null;
    send(client, { type: "room", room: null, slot: -1 });
    list(client);
  }

  function dissolve(game) {
    clearTimeout(game.timer);
    waiting.delete(game.room.id);
    for (const guest of game.members.slice(1)) {
      if (!guest) continue;
      if (game.started) {
        guest.game = null;
        guest.socket.close(1000, "Host left");
      } else reset(guest);
    }
    publish();
  }

  function leave(client) {
    const { game, slot } = client;
    if (!game) return;
    if (!slot) dissolve(game);
    else if (game.started) {
      game.members[slot] = null;
      for (const peer of game.members)
        if (peer) send(peer, { type: "departed", slot });
      if (game.resultSent && !hasOpponents(game)) finish(game);
    } else {
      game.members.splice(slot, 1);
      game.members[0].signalled.delete(client.key);
      update(game);
    }
    reset(client);
  }

  function register(client, msg) {
    if (msg?.type !== "hello") return reject(client);

    const profile = readProfile(msg.profile);
    if (!profile)
      return reject(
        client,
        "Check your display name and corgi, then reconnect.",
      );
    if (typeof msg.id !== "string" || !/^[a-f0-9]{32}$/.test(msg.id))
      return reject(client);

    if (msg.version !== undefined && msg.version !== 2)
      return reject(client, reloadMessage);

    client.version = msg.version;
    client.profile = profile;
    client.id = msg.id;
    return list(client);
  }

  function handle(client, msg) {
    if (!client.profile) return register(client, msg);
    if (msg?.type === "leave") return leave(client);
    if (msg?.type === "report") return report(client, msg);
    if (msg?.type === "restart") return restart(client, msg.seed);
    if (msg?.type === "probe") return probe(client, msg);
    if (msg?.type === "signal") return signal(client, msg);
    if (client.game) return reject(client, "Leave your room first.");
    switch (msg?.type) {
      case "list":
        return list(client);
      case "create":
        return create(client, msg);
      case "join":
        return enter(client, waiting.get(msg.id));
      default:
        return reject(client);
    }
  }
  return { handle, leave, finish };
}

function allowTraffic(client, bytes, frames) {
  const host = client.game?.started && client.slot === 0;
  client.bytes += bytes;
  client.frames += frames;

  const maxBytes = host ? 32 * 1024 * 1024 : 256 * 1024;
  if (client.bytes <= maxBytes && client.frames <= (host ? 750 : 100))
    return true;
  client.socket.terminate();
  return false;
}

function receive(client, rooms, data, binary) {
  if (Date.now() >= client.resetAt) {
    client.resetAt = Date.now() + 1000;
    client.controls = client.frames = client.bytes = 0;
  }

  if (!allowTraffic(client, data.length, binary ? 1 : 0)) return;
  if (binary) return relay(client, data, rooms);
  if (++client.controls > 40 || data.length > 16384)
    return client.socket.terminate();

  let message;
  try {
    message = JSON.parse(data.toString());
  } catch {
    return reject(client);
  }
  rooms.handle(client, message);
}

function readStunUrl() {
  const url = process.env.STUN_URL?.trim();
  if (!url) return;
  const endpoint =
    /^stun:(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[([a-f0-9:]+)\])(?::([1-9]\d{0,4}))?$/i.exec(
      url,
    );
  const ipv6 = endpoint?.[1];
  const invalidAddress = ipv6 && !isIPv6(ipv6);
  if (!endpoint || invalidAddress || Number(endpoint[2]) > 65535)
    throw Error("STUN_URL must be a single stun:host or stun:host:port URL.");
  return url;
}

export function setTextHeaders(response, path) {
  if (path.endsWith(".txt") || path.endsWith(".md"))
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
}

export function createLobby(countdown, directory = "dist") {
  const server = createServer(
    existsSync(directory)
      ? sirv(directory, {
          gzip: true,
          etag: true,
          maxAge: 0,
          setHeaders(response, path) {
            setTextHeaders(response, path);
            if (path.startsWith("/assets/"))
              response.setHeader(
                "Cache-Control",
                "public,max-age=31536000,immutable",
              );
          },
        })
      : (_, res) => res.writeHead(503).end("Build the game first."),
  );

  attachLobby(server, countdown);
  return server;
}

export function attachLobby(server, countdown = countdowns[0] * 1000) {
  const clients = new Set();
  const rooms = createRooms(clients, countdown, readStunUrl());
  const sockets = new WebSocketServer({
    noServer: true,
    path: "/lobby",
    maxPayload: maxPacket + tagBytes + 3,
    verifyClient({ origin, req }) {
      if (clients.size >= 256) return false;
      if (!origin) return true;
      return (
        origin === "https://" + req.headers.host ||
        origin === "http://" + req.headers.host
      );
    },
  });

  server.on("upgrade", (request, socket, head) => {
    if (request.url !== "/lobby") return;
    sockets.handleUpgrade(request, socket, head, (client) => {
      sockets.emit("connection", client, request);
    });
  });
  sockets.on("connection", (socket) => {
    const client = {
      socket,
      alive: true,
      registerBy: Date.now() + heartbeatMs,
      resetAt: 0,
      signalled: new Set(),
    };
    clients.add(client);
    socket.on("pong", () => (client.alive = true));
    socket.on("message", (data, binary) =>
      receive(client, rooms, data, binary),
    );
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      clients.delete(client);
      rooms.leave(client);
    });
  });

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const client of clients) {
      if (!client.profile && now < client.registerBy) continue;
      if (!client.alive || !client.profile) client.socket.terminate();
      else {
        client.alive = false;
        client.socket.ping();
      }
    }
  }, heartbeatMs);
  server.on("close", () => clearInterval(heartbeat));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  createLobby().listen(
    Number(process.env.PORT ?? 8080),
    process.env.HOST ?? "127.0.0.1",
  );
}
