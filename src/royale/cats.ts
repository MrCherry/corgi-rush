import { CatRoom } from "./cat-hideouts";
import { recoilFromCat } from "./brain";
import { swat } from "./cat-swat";
import type { Match, Pup } from "./match";
import { step } from "./physics";
import { insideShelter, obstructed, shelters, type Shelter } from "./shelters";

type Point = { x: number; z: number };
const chaseSpeed = 13.8;
const acceleration = 94;
const leapDuration = 0.26;
const takeoff = 0.12;
const flightFraction = 0.77;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (x: number, limit: number) =>
  Math.max(-limit, Math.min(limit, x));
const entered = (h: Shelter, pos: Pup["pos"]) =>
  pos.y >= h.y && insideShelter(h, pos, -0.28);

class Resident {
  x: number;
  z: number;
  y: number;
  yaw: number;
  crouch = 1;
  anger = 0;
  swipe = 0;
  lowTarget = 0;
  side = 1;
  travel = 0;
  stride = 0;
  private cooldown = 0;
  private victim = -1;
  private hiss = 0;
  leap = 0;
  private launchDelay = 0;
  private landing?: { x: number; y: number; z: number };
  private launchSpeed = 0;
  private progress = 0;
  private speed = 0;
  private followSpeed = 0;
  private lead = 0;

  constructor(
    readonly house: Shelter,
    private room: CatRoom,
    readonly appearance: number,
  ) {
    this.x = room.home.x;
    this.z = room.home.z;
    this.y = room.home.y;
    this.yaw = room.yaw;
  }

  get lift() {
    return 0.43 * 4 * this.progress * (1 - this.progress);
  }

  private advance(
    dest: Point & { y: number },
    speed: number,
    clearance = Infinity,
  ) {
    const dx = dest.x - this.x,
      dz = dest.z - this.z,
      dy = dest.y - this.y;
    const length = Math.hypot(dx, dy, dz);
    if (length < 0.001) return;
    const limit = Math.abs(dy) > 0.05 ? Math.min(speed, 7.8) : speed;
    // The safe stand-off distance applies to the dog, never to the next
    // navigation corner (which can be only a few centimetres away).
    const moved = Math.min(length, limit * step, clearance);
    if (moved <= 0) return;
    const k = moved / length;
    this.x += dx * k;
    this.z += dz * k;
    this.y += dy * k;
    this.y = this.room.height(this);
    this.travel += moved;
    // Above a trot the renderer stretches the gait into a gallop.
    this.stride = Math.min(
      2,
      Math.max(
        Math.min(1, this.stride + 22 * step),
        1 + (moved / step - 3.05) / 5.5,
      ),
    );
  }

  update(m: Match, dogs: { p: Pup; pos: Pup["pos"] }[]) {
    const h = this.house;
    this.stride = Math.max(0, this.stride - 14 * step);
    this.cooldown = Math.max(0, this.cooldown - step);
    this.launchDelay = Math.max(0, this.launchDelay - step);
    this.hiss = Math.max(0, this.hiss - step);
    const eye = { x: this.x, y: this.y + 0.63, z: this.z };
    const signal = (kind: "hiss" | "swipe", id: number) =>
      m.events.push({ kind, id, ...eye });
    let target: (typeof dogs)[number] | undefined;
    let nearest = Infinity,
      best = Infinity,
      reach = 0,
      separation = 0;
    for (const dog of dogs) {
      const { p, pos } = dog;
      if (!p.alive || p.descending || p.tumble) continue;
      if (!entered(h, pos)) continue;
      const d = distance(this, pos);
      const vertical = Math.abs(pos.y - eye.y);
      const visible =
        d < 2.35 &&
        vertical <= 1.15 &&
        this.room.canReach(this, pos) &&
        !obstructed(m.region, eye, pos);
      const nx = d ? (pos.x - this.x) / d : Math.sin(this.yaw);
      const nz = d ? (pos.z - this.z) / d : Math.cos(this.yaw);
      const alignment =
        (Math.sin(p.facing) * nx + Math.cos(p.facing) * nz) ** 2;
      const gap = 1.1 + 0.63 * alignment;
      if (visible && pos.y < this.y + 1.2) {
        // Block only inward velocity. The dog can still jump or dodge.
        const v = p.velocity;
        const correction = Math.min(3, (gap - d) / step) - v.x * nx - v.z * nz;
        if (correction > 0)
          p.body.setLinvel(
            { x: v.x + nx * correction, y: v.y, z: v.z + nz * correction },
            true,
          );
      }
      // Footsteps on either floor wake the resident. Prefer a nearby
      // reachable dog over a shorter projected distance through a floor.
      const cost = d + Math.max(0, vertical - 1.15) * 4 + (visible ? 0 : 1);
      if (cost >= best || (this.swipe && p.id !== this.victim)) continue;
      best = cost;
      nearest = d;
      reach = visible ? 1.48 + 0.5 * alignment : 0;
      separation = gap;
      target = dog;
    }
    this.anger = Math.max(
      0,
      Math.min(1, this.anger + step * (target ? 6.9 : -1.6)),
    );
    if (this.landing) {
      // Commit to an unobstructed landing inside the room. Losing sight of
      // the dog midair cannot redirect the jump through a doorway or wall.
      this.crouch = Math.max(0, this.crouch - step * 7);
      this.leap = Math.min(1, this.leap + step / leapDuration);
      const previous = this.progress;
      this.progress = Math.min(
        1,
        Math.max(0, (this.leap - takeoff) / flightFraction),
      );
      const flight = (this.progress - previous) * leapDuration * flightFraction;
      this.advance(
        this.landing,
        (this.launchSpeed * flight) / step,
        reach ? nearest - separation : Infinity,
      );
      if (this.progress < 1) return;
      if (this.leap >= 1) {
        this.landing = undefined;
        this.leap = this.progress = 0;
      }
    }
    if (this.swipe) {
      const previous = this.swipe;
      this.swipe += step / swat.duration;
      // Anticipate a crossing runner during the wind-up. This turn was
      // chosen before the swipe, so a last-second change of direction wins.
      this.yaw +=
        (this.lead * (Math.min(this.swipe, 0.25) - Math.min(previous, 0.25))) /
        (0.25 - step / swat.duration);
      if (previous < swat.apex && this.swipe >= swat.apex)
        signal("swipe", this.victim);
      if (target) {
        const { p, pos } = target;
        const forward =
          Math.sin(this.yaw) * (pos.x - this.x) +
          Math.cos(this.yaw) * (pos.z - this.z);
        // Keep the momentum of a running intercept until contact, but do
        // not steer into a dodge after the attacking paw has been lifted.
        if (
          this.swipe < swat.contact &&
          this.followSpeed &&
          forward > 0.88 * nearest
        ) {
          this.advance(
            this.room.next(this, pos),
            this.followSpeed,
            nearest - separation + this.followSpeed * step,
          );
        }
        if (
          previous < swat.contact &&
          this.swipe >= swat.contact &&
          reach > 0 &&
          nearest <= reach &&
          pos.y < this.y + 1.22 &&
          (forward > nearest * 0.8 || nearest < 0.58)
        )
          m.hurtByCat(p, this.x, this.z);
        // As soon as the paw comes down, spring after a fleeing dog.
        if (this.swipe >= 0.68 && (!reach || nearest > separation + 0.12)) {
          const dest = this.room.next(this, pos);
          const turn = Math.atan2(dest.x - this.x, dest.z - this.z) - this.yaw;
          const delta = Math.atan2(Math.sin(turn), Math.cos(turn));
          this.yaw += clamp(delta, step * 21);
          if (Math.abs(delta) < 0.6) {
            this.speed = Math.min(chaseSpeed, this.speed + step * acceleration);
            this.advance(
              dest,
              this.speed,
              reach ? nearest - separation : Infinity,
            );
          }
        }
      }
      if (this.swipe >= 1) this.swipe = 0;
      return;
    }
    if (target && this.hiss === 0) {
      signal("hiss", target.p.id);
      if (target.p.id && !target.p.bubble)
        recoilFromCat(m, target.p, this.x, this.z, true);
      this.hiss = 3.8;
    }
    const home = this.room.home;
    const atHome =
      !target &&
      distance(this, home) < 0.001 &&
      Math.abs(this.y - home.y) < 0.05;
    const strike = nearest <= reach - 0.085 ? target : undefined;
    const dest = strike
      ? strike.pos
      : atHome
        ? home
        : this.room.next(this, target?.pos ?? home);
    const dx = dest.x - this.x,
      dz = dest.z - this.z;
    const angle = (atHome ? this.room.yaw : Math.atan2(dx, dz)) - this.yaw;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    this.yaw += clamp(turn, step * (target ? 21 : 10));
    this.crouch =
      atHome && Math.abs(turn) < 0.4
        ? Math.min(1, this.crouch + step * 1.9)
        : Math.max(0, this.crouch - step * 7);
    if (atHome || Math.abs(turn) > 0.58 || (target && this.anger < 0.4)) {
      this.speed = 0;
      return;
    }
    if (strike) {
      if (this.cooldown <= 1e-6 && this.anger === 1) {
        this.victim = strike.p.id;
        const facing =
          (dx * Math.sin(strike.p.facing) + dz * Math.cos(strike.p.facing)) /
          (nearest || 1);
        this.lowTarget = 1 - Math.max(0, -facing) ** 2;
        const v = strike.p.velocity;
        const fleeing = (dx * v.x + dz * v.z) / (nearest || 1);
        this.followSpeed = Math.max(0, Math.min(chaseSpeed, 1.21 * fleeing));
        const crossing = (dz * v.x - dx * v.z) / (nearest || 1);
        this.lead = clamp(
          Math.atan2(
            crossing * 0.117,
            Math.max(0.45, nearest + fleeing * 0.117),
          ),
          0.81,
        );
        if (this.followSpeed > 0) {
          this.advance(
            this.room.next(this, strike.pos),
            this.followSpeed,
            nearest - separation + this.followSpeed * step,
          );
        }
        this.side *= -1;
        this.swipe = step / swat.duration;
        this.cooldown = 0.4;
      }
      this.speed = 0;
      return;
    }
    if (
      target &&
      !this.launchDelay &&
      nearest > 3.9 &&
      this.room.canPounce(this, target.pos)
    ) {
      const { pos, p } = target;
      const v = p.velocity;
      const lead = { x: pos.x + v.x * 0.17, y: pos.y, z: pos.z + v.z * 0.17 };
      const aim = this.room.canPounce(this, lead) ? lead : pos;
      this.landing = this.room.next(this, aim);
      const length = distance(this, this.landing);
      this.launchSpeed = Math.min(
        17.5,
        Math.max(10, (length - 1.42) / (leapDuration * flightFraction)),
      );
      this.yaw = Math.atan2(this.landing.x - this.x, this.landing.z - this.z);
      this.leap = step / leapDuration;
      this.launchDelay = 0.78;
      this.speed = chaseSpeed;
      return;
    }
    this.speed = target
      ? Math.min(chaseSpeed, this.speed + step * acceleration)
      : 3.05;
    this.advance(dest, this.speed, reach ? nearest - separation : Infinity);
  }
}

// Residents are hazards, never entrants in the pack or bite targets.
export class Cats {
  readonly residents: Resident[] = [];
  constructor(m: Match, random: () => number) {
    const houses = [...shelters(m.region)];
    const count = Math.round(houses.length * 0.3);
    const coats: number[] = [];
    for (let i = 0; i < count; i++) {
      const [h] = houses.splice(Math.floor(random() * houses.length), 1);
      if (!coats.length) coats.push(0, 1, 2, 3, 4, 5, 6, 7);
      const [appearance] = coats.splice(Math.floor(random() * coats.length), 1);
      this.residents.push(
        new Resident(
          h,
          new CatRoom(h, m.snacks, m.terrain.gifts, random),
          appearance,
        ),
      );
    }
  }

  step(m: Match) {
    const dogs = m.pups
      .filter((p) => p.alive && !p.descending)
      .map((p) => ({ p, pos: p.pos }));
    for (const cat of this.residents) cat.update(m, dogs);
  }
}
