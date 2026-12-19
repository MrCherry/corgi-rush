import type { Match, Notice, Pup, Signal } from "../match";
import { packSize } from "../match";
import type { Jumper } from "../drop";
import type R from "@dimforge/rapier3d-compat";

const leanScale = 256;
const separateEffects = 8;
const signals: Signal[] = [
  "jump",
  "bite",
  "snap",
  "sprint",
  "catHit",
  "fall",
  "swipe",
  "hiss",
  "crash",
  "rage",
  "dance",
  "pulse",
  "ready",
  "snack",
  "hit",
  "bonk",
  "out",
  "storm",
  "final",
  "kick",
  "bonus",
  "spring",
  "bump",
  "event",
];
const effects = [
  "fury",
  "cooldown",
  "endless",
  "sore",
  "jumpTimer",
  "invulnerable",
  "dancing",
  "zoom",
  "bubble",
  "magnet",
  "power",
  "bounce",
  "broth",
  "spring",
  "bump",
  "spin",
  "bite",
  "feather",
  "death",
  "lastHurt",
  "lastHit",
] as const;
const flags = [
  "sprinting",
  "sprintBite",
  "exhausted",
  "launching",
  "connected",
  "descending",
  "human",
] as const;
const flightFields = [
  "exited",
  "lifted",
  "deployed",
  "landed",
  "clearance",
  "bank",
  "walk",
  "row",
  "canopy",
] as const;
const catFields = [
  "yaw",
  "anger",
  "swipe",
  "side",
  "stride",
  "crouch",
  "travel",
  "lowTarget",
  "leap",
  "lift",
] as const;
function effectDefault(key: (typeof effects)[number]) {
  return key === "lastHurt" || key === "lastHit" ? -10 : 0;
}

type Point = { x: number; y: number; z: number };

export class SnapshotWriter {
  private view = new DataView(new ArrayBuffer(65536));
  private offset = 0;
  private extras?: SnapshotWriter;

  constructor(split = false) {
    if (split) this.extras = new SnapshotWriter();
  }

  private byte(n: number) {
    this.view.setUint8(this.offset++, n);
  }
  private word(n: number) {
    this.view.setUint16(this.offset, n);
    this.offset += 2;
  }
  private uint(n: number) {
    this.view.setUint32(this.offset, n);
    this.offset += 4;
  }
  private float(n: number) {
    this.view.setFloat32(this.offset, n);
    this.offset += 4;
  }
  private writeTime(seconds: number) {
    this.view.setFloat64(this.offset, seconds);
    this.offset += 8;
  }
  private writePoint(p: Point) {
    this.word(Math.round(p.x * 64));
    this.word(Math.round(p.y * 64));
    this.word(Math.round(p.z * 64));
  }
  private writeBody(body: R.RigidBody) {
    this.writePoint(body.translation());
    const q = body.rotation();
    for (const n of [q.x, q.y, q.z, q.w]) this.byte(Math.round(n * 127));
  }
  private writeSeat(s: Jumper) {
    this.byte(+s.inward + 2 * +s.crashed);
    for (const key of flightFields)
      this.word(Math.round(Math.min(327, s[key]) * 100));
  }
  private writePup(p: Pup, seat?: Jumper) {
    this.byte(+!p.absent);
    if (p.absent) return;
    this.writePoint(p.pos);
    this.writePoint(p.velocity);
    this.float(p.facing);
    this.byte(Math.round(p.balance.lean * leanScale));
    this.byte(flags.reduce((mask, k, i) => mask | (+p[k] << i), 0));
    this.byte(p.place);
    this.byte(p.kos);
    this.byte(p.lastAttacker + 1);
    this.byte(p.lockedTarget + 1);
    this.byte(p.combo);
    this.byte(Math.ceil(p.hp));
    this.byte(Math.ceil(p.stamina));
    this.byte(Math.round(p.charge));

    const active = effects.reduce(
      (mask, k, i) => (p[k] !== effectDefault(k) ? mask | (1 << i) : mask),
      0,
    );
    this.uint(active);
    const details = this.extras ?? this;
    for (const key of effects)
      if (p[key] !== effectDefault(key)) details.float(p[key]);
    if (seat) this.writeSeat(seat);

    details.writeTumble(p);
  }
  private writeTumble(p: Pup) {
    this.byte(p.tumble?.links.length ?? 0);
    if (!p.tumble) return;
    this.float(p.tumble.duration);
    this.float(p.tumble.remaining);
    for (const link of p.tumble.links) this.writeBody(link);
  }
  private writeAvailability(sites: { wait: number }[]) {
    for (let i = 0; i < sites.length; i += 8) {
      let mask = 0;
      for (let j = 0; j < 8; j++) if (sites[i + j]?.wait) mask |= 1 << j;
      this.byte(mask);
    }
  }
  private writeLoot(m: Match) {
    this.writeAvailability(m.snacks);
    this.writeAvailability(m.terrain.gifts);
    m.snacks.forEach(({ pulled, wait }, i) => {
      if (!wait || !pulled || m.time - pulled.time >= 0.27) return;
      this.word(i);
      this.byte(pulled.by);
      this.float(pulled.time);
    });
    this.word(65535);
  }
  private writeNotice(e: Notice) {
    this.byte(signals.indexOf(e.kind));
    this.byte(e.id);
    this.writePoint(e);
    this.byte((e.source ?? -5) + 5);
    for (const n of [e.value, e.stamina, e.fuel])
      this.byte(n === undefined ? 255 : Math.round(n));
    this.byte(+!!e.golden);
    this.byte(+!!e.contact);
    if (e.contact) {
      this.writePoint(e.contact);
      this.float(e.contact.dx);
      this.float(e.contact.dz);
    }
  }
  private writeNotices(events: Notice[]) {
    this.word(events.length);
    for (const e of events) this.writeNotice(e);
  }
  encode(
    m: Match,
    tick: number,
    events: Notice[],
    previousTick: number,
    previous: Notice[],
  ) {
    this.offset = 0;
    this.uint(tick);
    this.writeTime(m.time);
    this.byte(m.alive);
    const flags = +m.done + 2 * +m.storm + 4 * +m.final;
    this.byte(flags | (this.extras ? separateEffects : 0));
    const boundary = this.offset;
    if (this.extras) {
      this.word(0);
      this.extras.offset = 0;
    }

    this.byte(m.event + 1);
    this.float(m.eventLeft);
    if (m.flight) {
      this.float(m.flight.time);
      this.float(m.flight.lastLanding);
      this.byte(m.flight.grounded);
    }

    for (const p of m.pups) this.writePup(p, m.flight?.seats[p.id]);
    this.writeWorld(m);
    this.uint(previousTick);
    this.writeNotices(previous);
    this.writeNotices(events);
    if (!this.extras) return this.view.buffer.slice(0, this.offset);

    // Keep variable-length timers and ragdolls from shifting every dog and prop in a delta.
    this.view.setUint16(boundary, this.offset);
    const frame = new Uint8Array(this.offset + this.extras.offset);
    frame.set(new Uint8Array(this.view.buffer, 0, this.offset));
    frame.set(
      new Uint8Array(this.extras.view.buffer, 0, this.extras.offset),
      this.offset,
    );
    return frame.buffer;
  }

  private writeWorld(m: Match) {
    for (const b of m.balls) {
      this.writeBody(b.body);
      this.byte(b.kicker + 1);
      this.byte(Math.ceil(b.flight * 60));
    }
    for (const c of m.cats.residents) {
      this.writePoint(c);
      for (const k of catFields) this.word(Math.round(c[k] * 100));
    }
    this.writeLoot(m);
  }
}

function readFields<K extends string, V extends number | boolean>(
  keys: readonly K[],
  read: (i: number) => V,
) {
  const values = {} as Record<K, V>;
  keys.forEach((key, i) => (values[key] = read(i)));
  return values;
}

export class SnapshotReader {
  private offset = 0;
  private view: DataView<ArrayBuffer>;
  constructor(
    data: ArrayBuffer,
    private slot: number,
    start = 0,
  ) {
    this.view = new DataView(data, start);
  }
  private byte() {
    return this.view.getUint8(this.offset++);
  }
  private signed() {
    return this.view.getInt8(this.offset++);
  }
  private word() {
    this.offset += 2;
    return this.view.getUint16(this.offset - 2);
  }
  private short() {
    this.offset += 2;
    return this.view.getInt16(this.offset - 2);
  }
  private uint() {
    this.offset += 4;
    return this.view.getUint32(this.offset - 4);
  }
  private float() {
    this.offset += 4;
    const n = this.view.getFloat32(this.offset - 4);
    if (!Number.isFinite(n)) throw new RangeError("Invalid snapshot number");
    return n;
  }
  private readTime() {
    this.offset += 8;
    const time = this.view.getFloat64(this.offset - 8);
    if (!Number.isFinite(time)) throw new RangeError("Invalid match time");
    return time;
  }
  private remap(id: number) {
    if (id >= packSize) throw new RangeError("Invalid seat");
    if (id === this.slot) return 0;
    return id === 0 ? this.slot : id;
  }
  private readPoint() {
    return { x: this.short() / 64, y: this.short() / 64, z: this.short() / 64 };
  }
  private readBody() {
    const pos = this.readPoint();
    const rotation = {
      x: this.signed() / 127,
      y: this.signed() / 127,
      z: this.signed() / 127,
      w: this.signed() / 127,
    };
    return { pos, rotation };
  }
  private readSeat() {
    const bits = this.byte();
    const fields = readFields(flightFields, () => this.short() / 100);
    return { ...fields, inward: !!(bits & 1), crashed: !!(bits & 2) };
  }
  private readTumble() {
    const count = this.byte();
    if (!count) return;
    const duration = this.float(),
      remaining = this.float();
    const links = Array.from({ length: count }, () => this.readBody());
    return { duration, remaining, links };
  }
  private readPup(flying: boolean, details: SnapshotReader) {
    if (!this.byte()) return;
    const pos = this.readPoint(),
      velocity = this.readPoint(),
      facing = this.float(),
      lean = this.signed() / leanScale;
    const fields = this.readStats(details);
    const seat = flying ? this.readSeat() : undefined;
    return {
      pos,
      velocity,
      facing,
      lean,
      fields,
      seat,
      tumble: details.readTumble(),
    };
  }

  private readStats(details: SnapshotReader) {
    const bits = this.byte();
    const state = readFields(flags, (i) => !!(bits & (1 << i)));
    const place = this.byte(),
      kos = this.byte(),
      lastAttacker = this.remap(this.byte() - 1),
      lockedTarget = this.remap(this.byte() - 1);
    const combo = this.byte(),
      hp = this.byte(),
      stamina = this.byte(),
      charge = this.byte();

    const mask = this.uint();
    const timers = readFields(effects, (i) =>
      mask & (1 << i) ? details.float() : effectDefault(effects[i]),
    );
    return {
      ...state,
      ...timers,
      place,
      kos,
      lastAttacker,
      lockedTarget,
      combo,
      hp,
      stamina,
      charge,
    };
  }
  private readLoot(m: Match) {
    const [snacks, gifts] = [m.snacks, m.terrain.gifts].map((sites) => {
      let bits = 0;
      return sites.map((_, i) => {
        if (i % 8 === 0) bits = this.byte();
        return (bits >> i % 8) & 1;
      });
    });
    const pulls = new Map<number, { by: number; time: number }>();
    for (let i = this.word(); i !== 65535; i = this.word())
      pulls.set(i, { by: this.remap(this.byte()), time: this.float() });
    return { snacks, gifts, pulls };
  }
  private readOptional() {
    const n = this.byte();
    return n === 255 ? undefined : n;
  }
  private readNotice(): Notice {
    const kind = signals[this.byte()],
      id = this.remap(this.byte()),
      pos = this.readPoint();
    const source = this.remap(this.byte() - 5);
    const value = this.readOptional(),
      stamina = this.readOptional(),
      fuel = this.readOptional();

    const golden = !!this.byte();
    const contact = this.byte()
      ? { ...this.readPoint(), dx: this.float(), dz: this.float() }
      : undefined;
    if (!kind) throw new RangeError("Invalid signal");
    return {
      kind,
      id,
      ...pos,
      source: source === -5 ? undefined : source,
      value,
      stamina,
      fuel,
      golden,
      contact,
    };
  }
  decode(m: Match) {
    const tick = this.uint(),
      time = this.readTime(),
      alive = this.byte(),
      bits = this.byte();
    const split = !!(bits & separateEffects);
    const boundary = split ? this.word() : this.view.byteLength;
    const details = split
      ? new SnapshotReader(this.view.buffer, this.slot, boundary)
      : this;
    const event = this.byte() - 1,
      eventLeft = this.float();
    const fields = {
      alive,
      event,
      eventLeft,
      done: !!(bits & 1),
      storm: !!(bits & 2),
      final: !!(bits & 4),
    };

    const flight = m.flight
      ? { time: this.float(), lastLanding: this.float(), grounded: this.byte() }
      : undefined;
    const pups = m.pups.map(() => this.readPup(!!flight, details));
    [pups[this.slot], pups[0]] = [pups[0], pups[this.slot]];
    const { balls, cats } = this.readWorld(m);
    const loot = this.readLoot(m);

    const previousTick = this.uint();
    const previous = this.readNotices();
    const events = this.readNotices();
    if (this.offset !== boundary || details.offset !== details.view.byteLength)
      throw new RangeError("Invalid snapshot size");
    return {
      tick,
      time,
      fields,
      flight,
      pups,
      balls,
      cats,
      loot,
      events,
      previousTick,
      previous,
    };
  }
  private readNotices() {
    return Array.from({ length: this.word() }, () => this.readNotice());
  }
  private readWorld(m: Match) {
    const balls = m.balls.map(() => ({
      ...this.readBody(),
      kicker: this.remap(this.byte() - 1),
      flight: this.byte() / 60,
    }));
    const cats = m.cats.residents.map(() => ({
      ...this.readPoint(),
      ...readFields(catFields, () => this.short() / 100),
    }));
    return { balls, cats };
  }
}
export type Snapshot = ReturnType<SnapshotReader["decode"]>;
