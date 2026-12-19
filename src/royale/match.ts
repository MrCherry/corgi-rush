import { chooseFinish, stormPhase, stormRadius } from "./storm";
export { dropDelay, stormPhases, stormPhase, stormRadius } from "./storm";
import {
  teeth,
  biteDuration,
  biteRecovery,
  biteContact,
  biteStride,
  type Jaw,
  type Contact,
} from "./fangs";
import { decide, recoilFromCat } from "./brain";
import { steeringStep } from "./locomotion";
import { Cats } from "./cats";
import { Airlift, safeImpactSpeed } from "./drop";
import { firstTree, groves } from "./groves";
import { covers, obstructed, shelters } from "./shelters";
import {
  canReachBone,
  collect,
  distribute,
  giftHeight,
  prizes,
  type Gift,
  type Snack,
} from "./loot";
import type R from "@dimforge/rapier3d-compat";
import { below, local, fromLocal } from "./ground";
import { regions, layout, inside } from "./regions";
import {
  bumper,
  tennisBall,
  createWorld,
  runner,
  step,
  Balance,
  Tumble,
  yaw,
} from "./physics";

export const names = [
  "You",
  "Pancake",
  "Waffles",
  "Cheddar",
  "Pogo",
  "Beans",
  "Churro",
  "Pickle",
  "Loaf",
  "Tater Tot",
  "Biscuit",
  "Sir Borks",
  "Noodle",
  "Crouton",
  "Mochi",
  "Chonk",
];
export const scarves = [
  0xe31d33, 0x1d7aff, 0xf5ba00, 0x17c795, 0xbf49ff, 0xff51a8, 0x0c2348,
  0xff7125,
];
export const packSize = names.length;
export const rageDuration = 7;
export const maxStamina = 100;
export const ringStart = 22;
export const ringDelay = 12;
export const ring = (seconds: number, size = ringStart) =>
  Math.max(0, size - Math.max(0, seconds - ringDelay) * (size / 66));
const clamp = (x: number, max: number) => Math.max(-max, Math.min(x, max));
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);
export interface Command {
  x: number;
  z: number;
  bite?: boolean;
  aim?: number;
  jump?: boolean;
  deploy?: boolean;
  sprint?: boolean;
  dance?: boolean;
  rage?: boolean;
}
export const still = { x: 0, z: 0 };
export type Signal =
  | "jump"
  | "bite"
  | "snap"
  | "sprint"
  | "catHit"
  | "fall"
  | "swipe"
  | "hiss"
  | "crash"
  | "rage"
  | "dance"
  | "pulse"
  | "ready"
  | "snack"
  | "hit"
  | "bonk"
  | "out"
  | "storm"
  | "final"
  | "kick"
  | "bonus"
  | "spring"
  | "bump"
  | "event";
export interface Notice {
  kind: Signal;
  id: number;
  x: number;
  y: number;
  z: number;
  source?: number;
  value?: number;
  fuel?: number;
  stamina?: number;
  golden?: boolean;
  contact?: Contact;
}
export class Pup {
  human: boolean;
  absent = false;
  hp = 100;
  charge = 0;
  fury = 0;
  cooldown = 0;
  stamina = maxStamina;
  sprinting = false;
  sprintBite = false;
  exhausted = false;
  private needsSprintRelease = false;
  private recoveryDelay = 0;
  endless = 0;
  sore = 0;
  fallSpeed = 0;
  private lightTime = 0;

  jumpTimer = 0;
  launching = false;
  invulnerable = 0;
  dancing = 0;
  zoom = 0;
  bubble = 0;
  magnet = 0;
  power = 0;
  bounce = 0;
  broth = 0;
  spring = 0;
  bump = 0;
  spin = 0;
  lockedHeading = 0;
  lockedTarget = -1;
  bite = 0;
  connected = false;
  jaw?: Jaw;
  combo = 0;
  lastHit = -10;
  lastAttacker = -1;
  lastHurt = -10;
  kos = 0;
  place = 0;
  death = 0;
  brain = 0;
  input: Command = still;
  descending = false;
  balance = new Balance();
  tumble?: Tumble;
  constructor(
    readonly id: number,
    readonly body: R.RigidBody,
    public facing: number,
    readonly region: number,
  ) {
    this.human = id === 0;
  }

  get feather() {
    return this.lightTime;
  }
  set feather(seconds: number) {
    if (!!seconds !== !!this.lightTime) {
      const scale = seconds ? 0.4 : 1;
      this.body.setGravityScale(scale, true);
      if (this.tumble)
        for (const link of this.tumble.links) link.setGravityScale(scale, true);
    }
    this.lightTime = seconds;
  }

  restoreStamina(amount = maxStamina) {
    this.stamina += amount;
    if (this.stamina >= maxStamina - 1e-6) this.stamina = maxStamina;
    if (this.endless || amount >= maxStamina) this.needsSprintRelease = false;
    if (!this.needsSprintRelease && this.stamina >= 30) this.exhausted = false;
  }

  recoverStamina() {
    this.endless = Math.max(0, this.endless - step);
    if (this.recoveryDelay > 0) this.recoveryDelay -= step;
    else if (!this.sprinting && this.stamina < maxStamina)
      this.restoreStamina(
        20 * step * (this.region === 3 ? 2 : 1) * (this.bounce ? 2 : 1),
      );
  }

  // Emptying the bar requires a release so holding Shift cannot cause rapid bursts.
  sprint(held: boolean, moving: boolean) {
    if (!held) this.needsSprintRelease = false;
    if (!this.needsSprintRelease && this.stamina >= 30) this.exhausted = false;
    this.sprinting = held && moving && !this.exhausted && this.stamina > 0;
    if (!this.sprinting || this.endless) return;
    this.recoveryDelay = 0.75;
    this.stamina -= 20 * step;
    if (this.stamina < 1e-6) {
      this.stamina = 0;
      this.sprinting = false;
      this.exhausted = this.needsSprintRelease = true;
    }
  }

  get pos() {
    return (this.tumble?.links[0] ?? this.body).translation();
  }
  get velocity() {
    return (this.tumble?.links[0] ?? this.body).linvel();
  }
  get floor() {
    const a = this.pos;
    return below(this.region, a.x, a.z, a.y - 0.16);
  }
  get inAir() {
    return this.descending || this.launching || this.pos.y > this.floor + 0.635;
  }
  get alive() {
    return !this.place;
  }
}

// Deterministic random stream keeps the challenge repeatable in tests.
function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export class Match {
  readonly cats: Cats;
  readonly world: R.World;
  readonly pups: Pup[] = [];
  readonly balls: ReturnType<typeof tennisBall>[] = [];
  readonly snacks: Snack[] = [];
  private readonly restocking: (Gift | Snack)[] = [];
  readonly events: Notice[] = [];
  readonly random: () => number;
  readonly terrain: ReturnType<typeof layout>;
  readonly size: number;
  private readonly finish: { x: number; z: number };
  private nextEvent = 8;
  event = -1;
  eventLeft = 0;
  private bag: number[] = [];
  time = 0;
  alive = packSize;
  done = false;
  storm = false;
  final = false;
  flight?: Airlift;
  private multiplayer = false;
  localSlot = 0;
  configureSeats(slot: number, humans: number, bots: boolean) {
    this.multiplayer = true;
    this.localSlot = slot;
    for (const p of this.pups) {
      p.human = p.id < humans;
      if (!bots && !p.human) this.removeSeat(p);
    }
    this.final = this.alive === 2;
  }

  removeSeat(p: Pup) {
    if (!p.alive || this.done) return;
    p.absent = true;
    p.human = false;
    p.place = this.alive--;
    p.death = -10;
    p.hp = 0;
    p.descending = false;
    p.body.setEnabled(false);
    this.clearTumble(p);
    this.flight?.removeSeat(p.id);
    this.final = this.alive <= 2;
    this.done = this.alive === 1;
  }

  clearTumble(p: Pup) {
    if (!p.tumble) return;
    for (const link of p.tumble.links) this.world.removeRigidBody(link);
    p.tumble = undefined;
  }

  flyIn() {
    if (this.time || this.flight) return;
    this.flight = new Airlift(this);
    for (const p of this.pups) p.descending = !p.absent;
    this.nextEvent = 38;
  }
  get delay() {
    return this.flight
      ? stormPhase(0, this.region, this.size)!.start
      : ringDelay;
  }
  private getCenterAt(radius: number) {
    const progress = 1 - radius / this.size;
    return { x: this.finish.x * progress, z: this.finish.z * progress };
  }
  get center() {
    return this.flight ? this.getCenterAt(this.radius) : { x: 0, z: 0 };
  }
  get nextCircle() {
    if (!this.flight) return;
    const phase = stormPhase(this.time, this.region, this.size);
    if (!phase) return;
    const radius = phase.to * this.size;
    return {
      ...this.getCenterAt(radius),
      radius,
      start: phase.start,
      end: phase.end,
    };
  }
  get radius() {
    return this.flight
      ? stormRadius(this.time, this.size, this.region)
      : ring(this.time, this.size);
  }
  get viewpoint() {
    if (!this.multiplayer || this.player.alive) return this.player;
    return (
      this.pups.find((p) => p.alive && !p.descending) ??
      this.pups.find((p) => p.alive) ??
      this.player
    );
  }
  get player() {
    return this.pups[0];
  }
  constructor(
    seed = Math.random() * 4294967296,
    readonly region = 0,
  ) {
    this.world = createWorld(region);
    this.random = sequence(seed);
    this.size = regions[this.region].size;
    this.terrain = layout(region, this.random);
    const placed: { x: number; z: number; r: number }[] = [];
    for (const item of [
      ...this.terrain.posts,
      ...this.terrain.pads,
      ...this.terrain.pools,
    ]) {
      const reserve = 3 + 0.9 * item.r;
      const start = Math.atan2(item.x, item.z);
      const dist = Math.max(reserve, Math.hypot(item.x, item.z));
      let best = -Infinity;
      for (let i = 0; i < 48; i++) {
        const a = start + i * 0.397;
        const at = local(region, dist * Math.sin(a), dist * Math.cos(a));
        if (Math.abs(at.x) < 14.6 && Math.abs(at.z) < reserve)
          at.z = reserve * Math.sign(at.z || 1);
        const candidate = fromLocal(region, at.x, at.z);
        if (
          groves(region).some(
            (t) => distance(t, candidate) < item.r + t.r + 1.6,
          ) ||
          shelters(region).some((h) => covers(h, candidate, item.r + 0.64))
        )
          continue;
        const gap = Math.min(
          ...placed.map((p) => distance(candidate, p) - item.r - p.r),
        );
        if (gap > best) {
          Object.assign(item, candidate);
          best = gap;
        }
        if (gap > 0.76) break;
      }
      placed.push(item);
    }
    this.finish = chooseFinish(this, sequence(Math.imul(seed, 0x9e3779b1)));
    for (const post of this.terrain.posts) bumper(this.world, region, post);
    const scale = this.size / ringStart;
    for (let i = 0; i < packSize; i++) {
      const a = i < 10 ? (i * Math.PI) / 5 : ((i - 10 + 0.25) * Math.PI) / 3;
      let r =
        (i === 0
          ? 15
          : i < 10
            ? 16 + this.random() * 2
            : 7 + this.random() * 2) * scale;
      for (let j = 0; j < 9; j++) {
        if (
          !groves(region).some(
            (t) =>
              distance(t, { x: r * Math.sin(a), z: r * Math.cos(a) }) <
              t.r + 1.16,
          ) &&
          !shelters(region).some((h) =>
            covers(h, { x: r * Math.sin(a), z: r * Math.cos(a) }, 1.12),
          ) &&
          ![...this.terrain.posts, ...this.terrain.pads].some(
            (post) =>
              Math.hypot(r * Math.sin(a) - post.x, r * Math.cos(a) - post.z) <
              post.r + 1.1,
          )
        )
          break;
        r = Math.min(this.size - 1, r + 0.91);
      }
      const pup = new Pup(
        i,
        runner(
          this.world,
          r * Math.sin(a),
          r * Math.cos(a),
          a + Math.PI,
          region,
        ),
        a + Math.PI,
        region,
      );
      pup.brain = i === 0 ? 0 : this.random() * 0.55;
      this.pups.push(pup);
    }
    for (let i = 0; i < 7; i++) {
      const a = ((i + 0.35) * Math.PI * 2) / 7,
        r = (i % 2 ? 12 : 5.4) * scale;
      const spot = this.freeSpot(a, r, 0.69);
      this.balls.push(tennisBall(this.world, spot.x, spot.z, region));
    }
    distribute(this, sequence(seed ^ 0x7d261e8d));
    this.cats = new Cats(this, sequence(seed ^ 0x9fe5ca1));
  }

  private freeSpot(a: number, r: number, padding: number) {
    const avoid = [...this.terrain.posts, ...this.terrain.pads];
    const point = { x: 0, z: 0 };
    for (let i = 0; i < 32; i++) {
      point.x = r * Math.sin(a);
      point.z = r * Math.cos(a);
      if (
        !groves(this.region).some(
          (t) => distance(t, point) < padding + t.r + 1,
        ) &&
        !shelters(this.region).some((h) => covers(h, point, padding + 0.12)) &&
        !avoid.some((p) => distance(p, point) < p.r + padding) &&
        !this.pups.some((p) => distance(p.pos, point) < 1 + padding)
      )
        break;
      a += 0.423;
    }
    return point;
  }

  private surprises() {
    this.eventLeft = Math.max(0, this.eventLeft - step);
    if (this.time >= this.nextEvent) {
      if (!this.bag.length) this.bag = [0, 1, 2, 3];
      this.event = this.bag.splice(
        Math.floor(this.random() * this.bag.length),
        1,
      )[0];
      this.nextEvent =
        this.time + (this.flight && !this.region ? 24 : 13) + this.random() * 3;
      this.eventLeft = 8;
      this.notify("event", this.player, undefined, this.event);
      if (this.event === 2) {
        const center = this.center;
        for (const [i, ball] of this.balls.entries()) {
          const a = (i / this.balls.length) * Math.PI * 2;
          const r = this.radius * (0.22 + this.random() * 0.55);
          ball.body.setTranslation(
            {
              x: center.x + r * Math.sin(a),
              z: center.z + r * Math.cos(a),
              y: 6 + i * 1.6,
            },
            true,
          );
          ball.body.setLinvel(
            { x: 2 * Math.cos(a), y: -3, z: -2 * Math.sin(a) },
            true,
          );
          ball.flight = 2.4;
          ball.kicker = -1;
        }
      }
      if (this.event === 3)
        for (const snack of this.restocking)
          if (!("kind" in snack)) snack.wait = Math.min(1, snack.wait);
    }
    if (this.eventLeft === 0) this.event = -1;
    this.world.gravity = {
      x: 0,
      y: this.event === 0 ? -10.5 : this.region === 5 ? -12.5 : -19,
      z: 0,
    };
    // A site retains its original spacing and floor after a refill. Never
    // spawn a pickup under a camper or feed the final fight indefinitely.
    const radius = this.radius,
      center = this.center;
    for (let i = this.restocking.length - 1; i >= 0; i--) {
      const site = this.restocking[i];
      site.wait -= step;
      if (site.wait > 0) continue;
      if (radius < 22 || distance(site, center) > radius - 1.6) {
        site.wait = Infinity;
      } else if (
        this.pups.some(
          (p) => p.alive && !p.descending && distance(p.pos, site) < 6,
        )
      ) {
        site.wait = 3;
        continue;
      } else site.wait = 0;
      this.restocking.splice(i, 1);
    }
  }

  private gather(p: Pup) {
    const at = p.pos;
    for (const gift of this.terrain.gifts) {
      if (
        gift.wait ||
        !inside(at, gift) ||
        Math.abs(at.y - giftHeight(this.region, gift) - 0.55) > 1.05
      )
        continue;
      const prize = prizes[gift.kind];
      if (prize.key === "aid" && p.hp >= 100) continue;
      gift.wait = prize.key === "aid" ? 68 : 48;
      this.restocking.push(gift);
      collect(p, prize);
      this.notify("bonus", p, undefined, gift.kind);
    }
    if (p.hp >= 100 && p.stamina >= maxStamina && (p.charge >= 100 || p.fury))
      return;
    const hp = p.hp,
      stamina = p.stamina,
      charge = p.charge;
    let golden = false;
    for (const snack of this.snacks) {
      if (!canReachBone(this.region, at, p.magnet > 0, snack)) continue;
      snack.pulled = p.magnet ? { by: p.id, time: this.time } : undefined;
      if (snack.golden) golden = true;
      const portions = snack.golden ? 2 : 1;
      snack.wait = snack.golden ? 40 : 26;
      this.restocking.push(snack);
      p.hp = Math.min(100, p.hp + portions * (this.event === 3 ? 24 : 12));
      this.fuel(p, 11 * portions);
      p.restoreStamina(snack.golden ? maxStamina : 25);
      if (p.hp >= 100 && p.stamina >= maxStamina && (p.charge >= 100 || p.fury))
        break;
    }
    // A magnet can collect several treats on the same tick. One combined
    // gain keeps the label legible and avoids stacking identical sounds.
    if (hp !== p.hp || charge !== p.charge || stamina !== p.stamina) {
      const notice = this.notify(
        "snack",
        p,
        undefined,
        Math.ceil(p.hp) - Math.ceil(hp),
      );
      notice.fuel = p.charge - charge;
      notice.stamina = Math.round(p.stamina - stamina);
      notice.golden = golden;
    }
  }

  private notify(
    kind: Signal,
    pup: Pup,
    source?: number,
    value?: number,
    contact?: Contact,
  ) {
    const { x, y, z } = pup.pos;
    const event: Notice = { kind, id: pup.id, x, y, z, source, value, contact };
    this.events.push(event);
    return event;
  }
  private fuel(p: Pup, n: number) {
    if (p.fury > 0 || p.charge >= 100) return;
    p.charge = Math.min(100, p.charge + n);
    if (p.charge === 100) this.notify("ready", p);
  }
  // The gold fang marker and the lunge share one target decision. Check
  // direction against the original input, not a previously considered rival.
  biteTarget(p: Pup, input: Command) {
    const at = p.pos;
    const moving = Math.hypot(input.x, input.z) > 0.1;
    const facing = moving ? Math.atan2(input.x, input.z) : input.aim;
    let best = Infinity;
    let target: Pup | undefined;
    for (const other of this.pups) {
      if (
        other === p ||
        !other.alive ||
        other.tumble ||
        other.descending ||
        other.bubble ||
        other.invulnerable > 0
      )
        continue;
      const b = other.pos;
      const d = distance(at, b);
      if (d > 2.95 || Math.abs(b.y - at.y) > 0.9) continue;
      const alignment =
        facing === undefined
          ? 1
          : Math.cos(Math.atan2(b.x - at.x, b.z - at.z) - facing);
      if (moving && alignment < -0.1) continue;
      const score = d + (input.aim === undefined ? 0 : 0.86 * (1 - alignment));
      if (
        score >= best ||
        obstructed(this.region, at, b) ||
        firstTree(this.region, at, b, 0.2)
      )
        continue;
      best = score;
      target = other;
    }
    return target;
  }
  private move(p: Pup, input: Command) {
    const v = p.velocity,
      at = p.pos;
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    const moving = strength > 0.1;
    const floor = p.floor;
    // A takeoff on rising ground can need several ticks to clear the
    // contact margin. Only a jump or spring may start this state.
    p.launching &&= v.y > 0 && at.y <= floor + 0.635;
    const grounded = !p.launching && at.y <= floor + 0.635;
    if (input.dance && grounded && !p.dancing && !p.bite) {
      p.dancing = step;
      this.notify("dance", p);
    } else if (input.dance || moving || input.bite || input.jump || input.rage)
      p.dancing = 0;
    if (input.rage && p.charge >= 100) {
      p.fury = rageDuration;
      p.charge = 0;
      this.notify("rage", p);
    }
    if (p.dancing) {
      const beat = Math.floor(p.dancing / 2);
      p.dancing += step;
      if (beat !== Math.floor(p.dancing / 2)) {
        this.notify("pulse", p);
        this.fuel(p, this.event === 1 ? 72 : 36);
        for (const dog of this.pups) {
          if (
            dog !== p &&
            dog.alive &&
            !dog.descending &&
            !obstructed(this.region, at, dog.pos) &&
            !dog.tumble &&
            distance(at, dog.pos) < 3.15 &&
            Math.abs(at.y - dog.pos.y) < 1.25
          )
            this.hit(p, dog, 8, 4);
          if (this.done) return;
        }
      }
    }
    const attack = input.bite && p.cooldown <= 0;
    let direction = moving ? Math.atan2(input.x, input.z) : p.facing;
    if (attack) {
      const target = this.biteTarget(p, input);
      p.lockedTarget = target?.id ?? -1;
      if (target) {
        const b = target.pos;
        direction = Math.atan2(b.x - at.x, b.z - at.z);
      } else if (!moving && input.aim !== undefined) direction = input.aim;
      p.lockedHeading = direction;
      p.bite = biteDuration;
      p.sprintBite = p.sprinting && Math.hypot(v.x, v.z) > 8;
      p.connected = false;
      p.jaw = undefined;
      p.cooldown =
        (p.human ? 0.54 : 0.89 + this.random() * 0.53) *
        (p.fury > 0 ? 0.69 : 1);
      this.notify("bite", p);
    }
    const lunge = p.bite > 0.16;
    const delta = (lunge ? p.lockedHeading : direction) - p.facing;
    const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
    const turn =
      lunge || p.bump
        ? clamp(arc, (lunge ? 19 : 12) * step)
        : steeringStep(arc, p.spin, step, strength);
    // Plant the paws during a turnaround. The bite window opens after the pivot.
    const pivot = p.bite > 0.29 && Math.cos(delta) < 0.6;
    if (pivot) p.bite = biteDuration;
    p.facing += turn;
    p.spin = clamp(turn / step, 12);
    p.body.setRotation(yaw(p.facing), true);
    const fx = Math.sin(p.facing),
      fz = Math.cos(p.facing);
    let vy = v.y;
    if (input.jump && grounded && p.jumpTimer <= 0) {
      p.launching = true;
      p.jumpTimer = 0.67;
      vy = p.bounce ? 8.6 : 6.7;
      this.notify("jump", p);
    }
    const wasSprinting = p.sprinting;
    p.sprint(!!input.sprint, moving && !pivot && (grounded || wasSprinting));
    if (p.sprinting && !wasSprinting) this.notify("sprint", p);
    const wet =
      grounded &&
      (this.region === 4
        ? floor < 0.085
        : this.terrain.pools.some((pool) => inside(at, pool)));
    const run =
      (moving ? strength : 0) *
      ((p.zoom ? 10 : p.fury > 0 ? 8.7 : 6.7) + (p.sprinting ? 4 : 0)) *
      (wet ? (this.region === 2 ? 1.18 : 0.78) : 1);
    let speed = pivot ? 0 : p.bite > 0.22 ? Math.max(8.6, run) : run;
    const footing = grounded && !p.launching && p.bump <= 0.25;
    const plant = footing && !p.bump && !lunge && !(wet && this.region === 2);
    // Shed forward momentum before a reversal. At ordinary steering
    // angles the stride stays full length.
    const alignment = Math.cos(arc - turn);
    if (plant) speed *= Math.max(0, Math.min(1, (alignment + 0.45) / 1.33));
    let grade = 0;
    if (footing && speed) {
      // Pace is measured along the path. On a slope, reserve part of
      // the stride for lifting the body instead of adding it on top.
      const rise =
        below(this.region, at.x + fx * 0.36, at.z + fz * 0.36, at.y) - floor;
      if (Math.abs(rise) < 0.34) {
        grade = rise / 0.36;
        speed /= Math.hypot(1, grade);
      }
    }
    let k = 0.26;
    if (pivot) k = 0.5;
    else if (p.bump > 0.25) k = 0.016;
    else if (!grounded) k = 0.096;
    else if (wet && this.region === 2) k = 0.049;
    else if (plant) {
      // Short first step from rest, firmer push uphill against gravity.
      const pace = Math.hypot(v.x, v.z);
      if (alignment < 0) k = 0.35;
      else if (speed > pace) {
        // A small stick movement must still overcome static friction.
        const push = Math.min(0.26, 0.125 + pace * 0.031);
        k = Math.max(push, 0.44 - strength * 0.54) + Math.max(0, grade) * 0.29;
      }
    }
    let vx = v.x + (fx * speed - v.x) * k,
      vz = v.z + (fz * speed - v.z) * k;
    if (plant && moving) {
      const skid = (vx * fz - vz * fx) * 0.29;
      vx -= skid * fz;
      vz += skid * fx;
    }

    const grip = p.balance.brace(v, p.facing, footing);
    if (plant && grip < 1) {
      vx = v.x + (vx - v.x) * grip;
      vz = v.z + (vz - v.z) * grip;
    }

    if (!pivot && p.bite > 0.22 && p.lockedTarget >= 0) {
      const target = this.pups[p.lockedTarget];
      if (target.alive && !target.tumble) {
        const room = biteStride(at, p.lockedHeading, target.pos, target.facing);
        const limit = room / Math.max(step, p.bite - 0.23);
        const fx = Math.sin(p.lockedHeading),
          fz = Math.cos(p.lockedHeading);
        const excess = Math.max(0, vx * fx + vz * fz - limit);
        vx -= excess * fx;
        vz -= excess * fz;
      }
    }
    if (
      grounded &&
      !p.spring &&
      this.terrain.pads.some((pad) => inside(at, pad))
    ) {
      vy = 9.6;
      p.launching = true;
      p.spring = 2.35;
      this.notify("spring", p);
    }
    if (at.y < floor + 1.6 && !p.bump) {
      for (const post of this.terrain.posts) {
        const d = distance(at, post);
        if (
          d > post.r + 0.83 ||
          vx * (at.x - post.x) + vz * (at.z - post.z) > -0.2
        )
          continue;
        vx = ((at.x - post.x) / (d || 1)) * 8;
        vz = ((at.z - post.z) / (d || 1)) * 8;
        vy = 3.55;
        p.bump = 0.48;
        p.dancing = 0;
        p.sprinting = false;
        this.notify("bump", p);
        break;
      }
    }
    // Slow the outward component before a sprint can escape the heightfield.
    const radius = Math.hypot(at.x, at.z);
    if (radius > this.size + 0.55) {
      const inward = Math.min(6, (radius - this.size - 0.55) * 3.1);
      const correction = Math.max(0, (at.x * vx + at.z * vz) / radius + inward);
      vx -= (at.x * correction) / radius;
      vz -= (at.z * correction) / radius;
    }
    if (footing && !p.launching && p.bump <= 0.25) {
      const next = below(
        this.region,
        at.x + vx * 0.048,
        at.z + vz * 0.048,
        at.y,
      );
      // Pull back onto the trail as it crests. Leave actual ledges to gravity.
      const rise = next - floor;
      if (Math.abs(rise) < 0.42)
        vy = rise / 0.048 - Math.max(0, at.y - floor - 0.545) * 9;
      else if (rise < 0) vy = Math.min(0, vy);
    }
    p.balance.predict(vx, vz);
    p.body.setLinvel({ x: vx, y: vy, z: vz }, true);
    // The contact solver removes the downward velocity on impact.
    if (!grounded && vy < 0) p.fallSpeed = -vy;
  }

  private strike(p: Pup) {
    const a = p.pos,
      fx = Math.sin(p.facing),
      fz = Math.cos(p.facing);
    const now = teeth(a, p.facing, p.bite / biteDuration);
    const previous = p.jaw ?? now;
    p.jaw = now;
    for (const dog of this.pups) {
      if (
        dog === p ||
        !dog.alive ||
        dog.descending ||
        dog.tumble ||
        dog.invulnerable > 0
      )
        continue;
      const b = dog.pos,
        dx = b.x - a.x,
        dz = b.z - a.z;
      if (
        dog.bubble ||
        Math.abs(b.y - a.y) > 0.92 ||
        dx * dx + dz * dz > 6.25 ||
        fx * dx + fz * dz < 0.17 ||
        obstructed(this.region, a, b) ||
        firstTree(this.region, a, b, 0.2)
      )
        continue;
      const contact = biteContact(previous, now, b, dog.facing, p.fury > 0);
      if (!contact) continue;
      p.connected = true;
      p.combo = this.time - p.lastHit < 3 ? p.combo + 1 : 1;
      p.lastHit = this.time;
      const heavy = p.sprintBite || p.combo % 3 === 0 || p.fury > 0;
      const base = p.human ? 25 : dog.human ? 15 : 17;
      this.hit(
        p,
        dog,
        Math.round(
          (base + (heavy ? (p.human ? 12 : 6) : 0)) * (p.power ? 1.35 : 1),
        ),
        heavy ? 10 : 4.7,
        contact,
      );
      this.fuel(p, 23);
      if (this.done || !p.fury) break;
    }
    for (const ball of this.balls) {
      const b = ball.body.translation();
      if (
        Math.abs(b.y - a.y) > 1.3 ||
        Math.hypot(b.x - a.x - fx, b.z - a.z - fz) > 1.03 ||
        obstructed(this.region, a, b)
      )
        continue;
      ball.kicker = p.id;
      ball.flight = 1.25;
      ball.body.setLinvel({ x: fx * 18, y: 3.3, z: fz * 18 }, true);
      ball.body.setAngvel({ x: fz * 12, y: 4, z: -fx * 12 }, true);
      this.notify("kick", p);
      p.connected = true;
    }
  }
  private hit(
    source: Pup,
    p: Pup,
    value: number,
    power: number,
    contact?: Contact,
  ) {
    if (p.invulnerable > 0 || p.bubble > 0) return;
    const a = source.pos,
      b = p.pos,
      d = distance(a, b) || 1;
    const damage = p.fury > 0 ? Math.round(value * 0.6) : value;
    p.hp = Math.max(0, p.hp - damage);
    p.lastAttacker = source.id;
    p.lastHurt = this.time;
    p.sore = 0;
    this.fuel(p, 12);
    p.dancing = p.bite = p.spin = 0;
    p.sprinting = false;
    const strength = p.hp === 0 ? 11 : p.fury > 0 ? power * 0.6 : power;
    p.tumble = new Tumble(
      this.world,
      p.body,
      p.facing,
      (b.x - a.x) / d,
      (b.z - a.z) / d,
      strength,
      p.hp === 0 ? 2.2 : strength > 6 ? 1.05 : 0.7,
      this.region,
      contact,
    );
    this.notify(power > 6 ? "bonk" : "hit", p, source.id, damage, contact);
    if (p.hp === 0) this.eliminate(p);
  }

  hurtByCat(p: Pup, x: number, z: number) {
    if (
      this.done ||
      !p.alive ||
      p.descending ||
      p.tumble ||
      p.bubble ||
      p.invulnerable
    )
      return false;
    const dx = p.pos.x - x,
      dz = p.pos.z - z;
    const angle = dx || dz ? Math.atan2(dx, dz) : p.facing + Math.PI;
    const damage = Math.min(55, p.hp);
    p.hp -= damage;
    p.lastAttacker = -1;
    p.lastHurt = this.time;
    p.sore = 0;
    p.bite = p.spin = p.dancing = 0;
    p.sprinting = false;
    // The paw checks forward momentum for 0.18 s. A short shove keeps
    // the second strike within reach but still allows an immediate jump.
    p.bump = 0.43;
    p.body.setLinvel(
      { x: Math.sin(angle) * 3.2, y: 0.7, z: Math.cos(angle) * 3.2 },
      true,
    );
    this.fuel(p, 12);
    this.notify("catHit", p, undefined, damage);
    if (!p.hp) this.eliminate(p, -2);
    else recoilFromCat(this, p, x, z);
    return true;
  }

  crash(p: Pup) {
    if (!p.alive || this.done) return;
    p.bite = p.spin = p.dancing = 0;
    this.notify("crash", p);
    this.eliminate(p, -3);
  }

  private land(p: Pup) {
    if (p.tumble || !p.alive || p.descending || p.bubble) return;
    const down = -p.velocity.y;
    const speed = Math.max(p.fallSpeed, down);
    if (speed <= safeImpactSpeed || (down > safeImpactSpeed && p.inAir)) return;
    // Each extra metre at normal gravity adds about eight HP of damage.
    const excess = speed ** 2 - safeImpactSpeed ** 2;
    const damage = Math.min(p.hp, Math.round(5 + excess * 0.21));
    p.hp -= damage;
    p.sore = 0.9;
    p.lastAttacker = -1;
    p.lastHurt = this.time;
    p.dancing = 0;
    this.notify("fall", p, undefined, Math.ceil(damage));
    if (!p.hp) this.eliminate(p, -4);
  }

  private eliminate(p: Pup, cause?: number) {
    p.sprinting = false;
    p.place = this.alive--;
    p.death = this.time;
    p.hp = 0;
    const source = cause ?? (this.time - p.lastHurt < 4 ? p.lastAttacker : -1);
    if (source >= 0) {
      const killer = this.pups[source];
      killer.kos++;
      if (killer.alive) {
        killer.hp = Math.min(100, killer.hp + 12);
        this.fuel(killer, 18);
      }
    }
    if (p.tumble) p.tumble.extend(1.8);
    else
      p.tumble = new Tumble(
        this.world,
        p.body,
        p.facing,
        0,
        1,
        5,
        1.8,
        this.region,
      );
    this.notify("out", p, source);
    if (this.alive === 2 && !this.final) {
      this.final = true;
      this.notify("final", this.player);
    }
    if (this.alive === 1) this.done = true;
  }

  private tickPup(p: Pup) {
    p.sore = Math.max(0, p.sore - step);
    if (p.feather > 0)
      p.feather = p.feather <= step + 1e-8 ? 0 : p.feather - step;
    p.fallSpeed = 0;
    p.zoom = Math.max(0, p.zoom - step);
    p.bubble = Math.max(0, p.bubble - step);
    p.magnet = Math.max(0, p.magnet - step);
    p.power = Math.max(0, p.power - step);
    p.bounce = Math.max(0, p.bounce - step);
    if (p.broth > 0) {
      if (
        p.alive &&
        this.time - p.lastHurt >= 2 &&
        this.time - p.lastHit >= 2 &&
        distance(p.pos, this.center) < this.radius
      )
        p.hp = Math.min(100, p.hp + 3 * step);
      p.broth = Math.max(0, p.broth - step);
    }
    p.bump = Math.max(0, p.bump - step);
    p.spring = Math.max(0, p.spring - step);
    // The animation holds its first frame during a pivot. Use the end of
    // the actual contact window so turning cannot play the miss too early.
    const bite = p.bite;
    p.bite = Math.max(0, bite - step);
    if (
      bite > biteRecovery &&
      p.bite <= biteRecovery &&
      !p.connected &&
      p.alive &&
      !p.tumble
    )
      this.notify("snap", p);
    p.cooldown = Math.max(0, p.cooldown - step);
    p.invulnerable = Math.max(0, p.invulnerable - step);
    if (p.alive && !p.descending) p.recoverStamina();
    p.jumpTimer = Math.max(0, p.jumpTimer - step);
    p.fury = Math.max(0, p.fury - step);
    if (p.tumble) {
      p.launching = false;
      if (p.tumble.update()) {
        p.tumble = undefined;
        p.balance = new Balance();
        p.invulnerable = p.human ? 0.76 : 0.48;
        if (!p.alive) p.body.setEnabled(false);
      }
    }
  }
  // On the ground, omitting input allows the AI to play every surviving dog.
  advance(input?: Command, commands?: readonly Command[]) {
    if (this.done) return;
    if (this.flight?.active) {
      this.flight.update(this, input, commands);
      if (!this.flight.grounded || this.done) return;
    }
    this.time += step;
    this.surprises();
    if (!this.storm && this.time >= this.delay) {
      this.storm = true;
      this.notify("storm", this.player);
    }
    const radius = this.radius,
      center = this.center;
    for (const p of this.pups) {
      this.tickPup(p);
      if (!p.alive || p.descending) continue;
      if (distance(p.pos, center) > radius || radius === 0) {
        p.hp -= step * (radius > 6 ? 9 : radius > 0 ? 17 : 60);
        if (p.hp <= 0) {
          this.eliminate(p);
          if (this.done) break;
          continue;
        }
      }
      if (p.tumble) continue;
      const command = p.id === 0 ? input : commands?.[p.id];
      if (p.human && command) p.input = command;
      else if ((p.brain -= step) <= 0) {
        p.input = decide(this, p);
        p.brain = 0.115 + this.random() * 0.095;
      } else if (p.input.dance) p.input = still;
      this.move(p, p.input);
      if (this.done) break;
      if (p.bite > biteRecovery && p.bite <= 0.24 && !p.connected)
        this.strike(p);
      if (this.done) break;
      this.gather(p);
    }
    for (const ball of this.balls) {
      const b = ball.body.translation(),
        v = ball.body.linvel();
      if (Math.hypot(b.x, b.z) > this.size + 2)
        ball.body.setLinvel({ x: -b.x * 0.35, y: 3, z: -b.z * 0.35 }, true);
      if (ball.flight <= 0 || this.done) continue;
      ball.flight -= step;
      for (const p of this.pups) {
        if (
          p.tumble ||
          !p.alive ||
          p.descending ||
          p.id === ball.kicker ||
          p.invulnerable > 0 ||
          obstructed(this.region, b, p.pos)
        )
          continue;
        if (ball.kicker === -1) {
          if (
            distance(p.pos, b) < 1.12 &&
            Math.abs(p.pos.y - b.y) < 1.4 &&
            v.y < -4 &&
            !p.bubble
          ) {
            p.tumble = new Tumble(
              this.world,
              p.body,
              p.facing,
              Math.sin(p.facing),
              Math.cos(p.facing),
              3.7,
              0.74,
              this.region,
            );
            p.bite = p.dancing = 0;
            p.sprinting = false;
            this.notify("bump", p);
            ball.flight = 0;
            break;
          }
          continue;
        }
        if (
          distance(p.pos, b) < 1.165 &&
          Math.abs(p.pos.y - b.y) < 0.98 &&
          Math.hypot(v.x, v.z) > 6
        ) {
          this.hit(this.pups[ball.kicker], p, 16, 7);
          ball.flight = 0;
          break;
        }
      }
    }
    if (!this.done && this.pups.some((p) => p.alive && !p.descending))
      this.cats.step(this);
    this.world.step();
    for (const p of this.pups) {
      if (this.done) break;
      if (p.fallSpeed) this.land(p);
    }
  }
  settle() {
    for (const p of this.pups) {
      this.tickPup(p);
      if (!p.alive || p.tumble) continue;
      const v = p.velocity;
      p.spin *= 0.8;
      if (p.dancing) p.dancing += step;
      p.body.setLinvel({ x: v.x * 0.8, y: v.y, z: v.z * 0.8 }, true);
    }
    this.world.step();
  }
  dispose() {
    this.world.free();
  }
}
