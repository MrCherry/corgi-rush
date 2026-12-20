import { Quaternion } from "three";
import {
  still,
  type Command,
  type Match,
  type Notice,
  type Pup,
} from "../match";
import { Tumble, yaw } from "../physics";
import { SnapshotReader, SnapshotWriter, type Snapshot } from "./codec";
import {
  cadence,
  readTick,
  receiptBytes,
  GuestHistory,
  HostHistory,
  type Broadcast,
} from "./delta";
import { GuestResponse, encodeBite, isProbe } from "./response";
import type R from "@dimforge/rapier3d-compat";

const actions = ["bite", "jump", "deploy", "dance", "rage"] as const;
const inputSize = 11;
const inputSequenceStep = 2;

function shouldSendImmediately(previous: Command, next: Command) {
  if (!!previous.sprint !== !!next.sprint) return true;
  const wasMoving = !!(previous.x || previous.z);
  const moving = !!(next.x || next.z);
  if (wasMoving !== moving) return true;
  if (Math.hypot(previous.x - next.x, previous.z - next.z) > 0.05) return true;
  if (Math.abs((previous.aim ?? 0) - (next.aim ?? 0)) > 0.05) return true;
  return actions.some((key) => next[key]);
}

function accumulate(previous: Command, next: Command) {
  const command = { ...next };
  for (const key of actions) if (previous[key]) command[key] = true;
  return command;
}

function encodeCommand(
  sequence: number,
  c: Command,
  previous?: DataView,
  history?: GuestHistory,
) {
  const view = new DataView(
    new ArrayBuffer(inputSize + (history ? receiptBytes : 0)),
  );
  view.setUint32(0, sequence);

  const scale = 127 / Math.max(1, Math.hypot(c.x, c.z));
  view.setInt8(4, Math.round(c.x * scale));
  view.setInt8(5, Math.round(c.z * scale));
  const aim = c.aim ?? 0;
  view.setInt16(
    6,
    Math.round(Math.atan2(Math.sin(aim), Math.cos(aim)) * 10000),
  );

  const flags = actions.reduce(
    (bits, k, i) => (c[k] ? bits | (1 << i) : bits),
    0,
  );
  view.setUint8(
    8,
    flags + (c.sprint ? 32 : 0) + (c.aim === undefined ? 0 : 64),
  );
  if (previous) {
    view.setUint8(9, previous.getUint8(8));
    view.setUint8(10, previous.getUint8(9));
  }
  history?.writeReceipt(view);
  return view;
}
function decodeCommand(view: DataView, gap: number) {
  let bits = view.getUint8(8);
  const c: Command = {
    x: Math.max(-1, view.getInt8(4) / 127),
    z: Math.max(-1, view.getInt8(5) / 127),
    sprint: !!(bits & 32),
  };
  if (bits & 64) c.aim = view.getInt16(6) / 10000;
  if (gap > inputSequenceStep) bits |= view.getUint8(9);
  if (gap > 2 * inputSequenceStep) bits |= view.getUint8(10);
  actions.forEach((key, i) => (c[key] = !!(bits & (1 << i))));
  return c;
}

function createHost(
  match: Match,
  humans: number,
  bots: boolean,
  send: (to: number, data: ArrayBuffer) => void,
  broadcast: Broadcast,
  compact: boolean,
  getDirectMask?: () => number,
) {
  const history = compact ? new HostHistory(humans) : undefined;
  const writer = new SnapshotWriter(compact);
  const commands: Command[] = Array(humans).fill(still);
  const held = commands.slice();
  const startedMoving = new Set<number>();
  const sequences = new Uint32Array(humans);
  const seen = new Uint32Array(humans);
  const nextProbe = new Uint32Array(humans);
  let events: Notice[] = [],
    previous: Notice[] = [];
  let previousTick = 0;
  const leaving = new Set<number>();
  let tick = 0;
  function isGuest(id: number) {
    return Number.isInteger(id) && id > 0 && id < humans;
  }

  function receive(from: number, data: ArrayBuffer) {
    if (
      !isGuest(from) ||
      data.byteLength !== inputSize + (history ? receiptBytes : 0)
    )
      return;
    const view = new DataView(data);
    const seq = view.getUint32(0);
    if (seq <= sequences[from]) return;
    history?.confirm(from, view);
    const command = decodeCommand(view, seq - sequences[from]);
    sequences[from] = seq;
    seen[from] = tick;
    queueCommand(from, command);

    if (compact && isProbe(seq) && tick >= nextProbe[from]) {
      nextProbe[from] = tick + 20;
      send(from, data.slice(0, 4));
    }
  }

  function queueCommand(from: number, command: Command) {
    const { x, z, aim, sprint } = command;
    held[from] = { x, z, aim, sprint };

    const previous = commands[from];
    const moving = !!(x || z);
    if (moving && !previous.x && !previous.z) startedMoving.add(from);

    const tap = !moving && startedMoving.has(from);
    commands[from] = tap
      ? accumulate(command, previous)
      : accumulate(previous, command);
  }

  function replaceGuests() {
    for (const id of leaving) {
      const p = match.pups[id];
      if (!p.alive) continue;
      if (!bots) match.removeSeat(p);
      else {
        p.human = false;
        p.input = still;
        p.brain = 0;
      }
    }
    leaving.clear();
  }

  function advance(command: Command) {
    if (match.done) return;
    replaceGuests();
    match.advance(command, commands);
    tick++;

    startedMoving.clear();
    for (let i = 1; i < humans; i++)
      commands[i] = tick - seen[i] >= 30 ? still : held[i];

    if (compact && !match.done) confirmBites();
    events.push(...match.events);
    if (tick % cadence === 0 || match.done) publish();
  }

  function confirmBites() {
    for (const event of match.events) {
      if (event.kind !== "bite" || !isGuest(event.id)) continue;
      const dog = match.pups[event.id];
      if (!dog.human || !dog.bite) continue;
      send(event.id, encodeBite(tick, dog.bite, dog.cooldown));
    }
  }

  function publish() {
    const full = writer.encode(match, tick, events, previousTick, previous);
    if (history && !match.done)
      history.publish(tick, full, broadcast, getDirectMask);
    else {
      const copies = match.done ? 3 : 1;
      for (let i = 0; i < copies; i++) broadcast(full);
    }

    previous = events;
    previousTick = tick;
    events = [];
  }

  function departed(id: number) {
    if (!isGuest(id)) return;
    history?.remove(id);
    leaving.add(id);
  }
  return {
    advance,
    receive,
    departed,
    submit: undefined,
    preview: undefined,
    ping: undefined,
  };
}

type PupFrame = NonNullable<Snapshot["pups"][number]>;
type Point = { x: number; y: number; z: number };
function interpolate(a: Point, b: Point, t: number) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}
const rotation = new Quaternion(),
  goal = new Quaternion();
function moveBody(
  body: R.RigidBody,
  target: { pos: Point; rotation: R.Rotation },
  t: number,
) {
  body.setTranslation(interpolate(body.translation(), target.pos, t), false);
  rotation
    .copy(body.rotation())
    .slerp(goal.copy(target.rotation).normalize(), t);
  body.setRotation(rotation, false);
}
function updateTumble(m: Match, p: Pup, target: PupFrame, t: number) {
  const tumble = target.tumble;
  if (!tumble) return m.clearTumble(p);

  p.tumble ??= new Tumble(
    m.world,
    p.body,
    p.facing,
    0,
    1,
    0,
    tumble.duration,
    m.region,
  );

  p.tumble.duration = tumble.duration;
  p.tumble.remaining = tumble.remaining;
  p.tumble.links.forEach((link, i) => {
    if (tumble.links[i]) moveBody(link, tumble.links[i], t);
  });
  p.tumble.links[0].setLinvel(target.velocity, false);
}

function applyPup(m: Match, p: Pup, target: PupFrame, t: number) {
  const pos = interpolate(p.pos, target.pos, t);
  p.facing += (target.facing - p.facing) * t;
  p.balance.lean += (target.lean - p.balance.lean) * t;
  p.body.setTranslation(pos, false);
  p.body.setRotation(yaw(p.facing), false);
  p.body.setLinvel(target.velocity, false);
  Object.assign(p, target.fields);
  p.body.setEnabled(p.alive && !p.descending && !target.tumble);
  updateTumble(m, p, target, t);
  if (target.seat && m.flight) {
    const seat = m.flight.seats[p.id];
    const row = seat.row + (target.seat.row - seat.row) * t;
    Object.assign(seat, target.seat, { row });
  }
}
function applyWorld(m: Match, s: Snapshot, t: number) {
  m.balls.forEach((b, i) => {
    const next = s.balls[i];
    moveBody(b.body, next, t);
    b.flight = next.flight;
    b.kicker = next.kicker;
  });
  m.cats.residents.forEach((c, i) => {
    const fields = s.cats[i];
    const pos = interpolate(c, fields, t);
    Object.assign(c, fields, pos);
  });
}
function applyLoot(m: Match, { snacks, gifts, pulls }: Snapshot["loot"]) {
  m.snacks.forEach((s, i) => {
    s.wait = snacks[i];
    s.pulled = pulls.get(i);
  });
  m.terrain.gifts.forEach((g, i) => (g.wait = gifts[i]));
}
function applySnapshot(m: Match, s: Snapshot, t: number) {
  m.time += (s.time - m.time) * t;
  m.pups.forEach((p, i) => {
    const target = s.pups[i];
    if (target) applyPup(m, p, target, t);
    else if (!p.absent) m.removeSeat(p);
  });
  Object.assign(m, s.fields);
  if (s.flight && m.flight) {
    const time = m.flight.time + (s.flight.time - m.flight.time) * t;
    Object.assign(m.flight, s.flight, { time });
  }
  applyWorld(m, s, t);
}

function createGuest(
  m: Match,
  slot: number,
  send: (to: number, data: ArrayBuffer) => void,
  compact: boolean,
) {
  const response = new GuestResponse(m);
  let submitted: Command | undefined;
  let coalesce = false;
  const history = compact ? new GuestHistory() : undefined;
  let remaining = 0;
  let sequence = 0;
  let ticksSinceSend = 0;
  let lastInput: Command = still;
  let previous: DataView<ArrayBuffer> | undefined;
  let target: Snapshot | undefined;
  const inbox: ArrayBuffer[] = [];

  // Host cats derive lift from private leap progress. Guest cats never step.
  for (const cat of m.cats.residents)
    Object.defineProperty(cat, "lift", {
      value: 0,
      writable: true,
      configurable: true,
    });

  function receive(from: number, data: ArrayBuffer) {
    if (from !== 0 || data.byteLength < 4 || data.byteLength > 65536) return;
    if (compact && response.receive(data, target?.tick ?? 0)) return;
    if (inbox.length >= 8) inbox.shift();
    inbox.push(data);
  }

  function readSnapshots() {
    for (const data of inbox) {
      const tick = readTick(data);
      if (target && tick <= target.tick) continue;
      try {
        const bytes = history ? history.decode(tick, data) : data;
        if (!bytes) continue;
        const next = new SnapshotReader(bytes, slot).decode(m);
        if (!next.fields.done) history?.remember(tick, bytes);
        remaining = !target || next.fields.done ? 1 : cadence;
        if (next.previousTick > (target?.tick ?? 0)) deliver(next.previous);
        target = next;
        deliver(next.events);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
      }
    }
    inbox.length = 0;
    if (target) applyLoot(m, target.loot);
  }

  function deliver(notices: Notice[]) {
    for (const event of notices)
      if (response.accept(event)) m.events.push(event);
  }

  function transmit(command: Command) {
    sequence += inputSequenceStep;
    previous = encodeCommand(sequence, command, previous, history);
    if (compact) response.record(sequence);
    lastInput = command;
    ticksSinceSend = 0;
    send(0, previous.buffer);
  }

  function submit(command: Command, bark: () => void) {
    if (m.done || !m.player.alive) return;
    if (coalesce || submitted) return;
    if (!shouldSendImmediately(lastInput, command)) return;
    submitted = command;
    transmit(command);
    response.predict(command, bark);
  }

  function advance(command: Command) {
    if (m.done) return;
    if (inbox.length) readSnapshots();
    m.player.input = command;
    coalesce = false;
    if (submitted) {
      const updated = { ...command };
      for (const key of actions) if (submitted[key]) updated[key] = false;
      submitted = undefined;
      if (shouldSendImmediately(lastInput, updated)) {
        coalesce = true;
        transmit(updated);
      }
    } else if (
      ++ticksSinceSend >= 2 ||
      shouldSendImmediately(lastInput, command)
    ) {
      transmit(command);
    }

    if (target && remaining > 0) {
      applySnapshot(m, target, 1 / remaining--);
      response.reconcile(target.tick);
    }
  }
  return {
    advance,
    receive,
    submit,
    preview: response.preview.bind(response),
    ping: response.ping.bind(response),
    departed(_slot: number) {},
  };
}

export function createSession(
  match: Match,
  slot: number,
  humans: number,
  bots: boolean,
  send: (to: number, data: ArrayBuffer) => void,
  broadcast: Broadcast,
  compact = true,
  getDirectMask?: () => number,
) {
  match.configureSeats(slot, humans, bots);
  return slot === 0
    ? createHost(match, humans, bots, send, broadcast, compact, getDirectMask)
    : createGuest(match, slot, send, compact);
}
