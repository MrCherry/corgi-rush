import { CatRoom } from "./cat-hideouts";
import { swat } from "./cat-swat";
import type { Match, Notice, Pup } from "./match";
import { step } from "./physics";
import {
  covers,
  insideShelter,
  obstructed,
  shelters,
  type Shelter,
} from "./shelters";

type Point = { x: number; z: number };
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
  constructor(
    readonly house: Shelter,
    private room: CatRoom,
    readonly appearance: number,
  ) {
    this.x = room.home.x;
    this.z = room.home.z;
    this.y = house.y;
    this.yaw = room.yaw;
  }

  update(m: Match, dogs: { p: Pup; pos: Pup["pos"] }[]) {
    const h = this.house;
    this.stride = Math.max(0, this.stride - 9 * step);
    this.cooldown = Math.max(0, this.cooldown - step);
    this.hiss = Math.max(0, this.hiss - step);
    const eye = { x: this.x, y: this.y + 0.63, z: this.z };
    const signal = (kind: "hiss" | "swipe", id: number) =>
      m.events.push({ kind, id, ...eye });
    let target: (typeof dogs)[number] | undefined;
    let nearest = this.room.hearing;
    let reach = 0;
    for (const dog of dogs) {
      const { p, pos } = dog;
      if (!p.alive || p.tumble || Math.abs(pos.y - eye.y) > 1.15) continue;
      const d = distance(this, pos);
      if (d >= this.room.hearing || !entered(h, pos)) continue;
      const visible =
        d < 2 &&
        this.room.canReach(this, pos) &&
        !obstructed(m.region, eye, pos);
      // Remove only inward velocity on contact. A bite cannot carry a dog
      // through the cat, but tangential movement and jumping still work.
      if (visible && pos.y < this.y + 1.2) {
        const v = p.velocity;
        const nx = d ? (pos.x - this.x) / d : Math.sin(this.yaw);
        const nz = d ? (pos.z - this.z) / d : Math.cos(this.yaw);
        // The corgi is much longer nose-to-tail than across the shoulders.
        const alignment = Math.abs(
          Math.sin(p.facing) * nx + Math.cos(p.facing) * nz,
        );
        const separation = 1.1 + 0.63 * alignment ** 2;
        const minSpeed = Math.min(3, (separation - d) / step);
        const correction = minSpeed - v.x * nx - v.z * nz;
        if (correction > 0)
          p.body.setLinvel(
            { x: v.x + nx * correction, y: v.y, z: v.z + nz * correction },
            true,
          );
      }
      if (d >= nearest || (this.swipe && p.id !== this.victim)) continue;
      nearest = d;
      // Take the target's orientation into account through the entire swipe.
      const along =
        Math.sin(p.facing) * (this.x - pos.x) +
        Math.cos(p.facing) * (this.z - pos.z);
      reach = visible ? 1.48 + 0.5 * (along / (d || 1)) ** 2 : 0;
      target = dog;
    }
    // A swat commits to one dog and one direction. Check visibility and
    // reach again on the contact frame so a sidestep or jump really works.
    if (this.swipe) {
      const previous = this.swipe;
      this.swipe += step / swat.duration;
      if (previous < swat.apex && this.swipe >= swat.apex)
        signal("swipe", this.victim);
      if (
        previous < swat.contact &&
        this.swipe >= swat.contact &&
        target &&
        nearest <= reach &&
        target.pos.y < this.y + 1.22
      ) {
        const { p, pos } = target;
        const forward =
          Math.sin(this.yaw) * (pos.x - this.x) +
          Math.cos(this.yaw) * (pos.z - this.z);
        if (forward > nearest * 0.55 || nearest < 0.58)
          m.hurtByCat(p, this.x, this.z);
      }
      if (this.swipe >= 1) this.swipe = 0;
      return;
    }
    if (target && this.hiss === 0) {
      signal("hiss", target.p.id);
      this.hiss = 3.8;
    }
    this.anger = Math.max(
      0,
      Math.min(1, this.anger + step * (target ? 1.85 : -0.85)),
    );
    const home = this.room.home;
    const atHome = !target && distance(this, home) < 0.001;
    const strike = nearest <= reach - 0.12 ? target : undefined;
    const dest = strike
      ? strike.pos
      : atHome
        ? home
        : this.room.next(this, target?.pos ?? home);
    const dx = dest.x - this.x,
      dz = dest.z - this.z;
    const angle = (atHome ? this.room.yaw : Math.atan2(dx, dz)) - this.yaw;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    this.yaw += clamp(turn, step * 9);
    this.crouch =
      atHome && Math.abs(turn) < 0.4
        ? Math.min(1, this.crouch + step * 1.9)
        : Math.max(0, this.crouch - step * 5);
    if (atHome || Math.abs(turn) > 0.35 || (target && this.anger < 1)) return;
    if (strike) {
      if (this.cooldown === 0) {
        this.victim = strike.p.id;
        // The back and flank are lower than a corgi's lifted muzzle. Lock
        // the intended height here so a dodge won't drag the wrist along.
        const facing =
          (dx * Math.sin(strike.p.facing) + dz * Math.cos(strike.p.facing)) /
          (nearest || 1);
        this.lowTarget = 1 - Math.max(0, -facing) ** 2;
        this.side *= -1;
        this.swipe = step / swat.duration;
        this.cooldown = 0.78;
      }
      return;
    }

    const d = distance(this, dest);
    if (d < 0.001) return;
    const speed = target ? (nearest > 3.5 ? 3.05 : 2.45) : 1.75;
    const moved = Math.min(d, speed * step);
    this.x += (dx * moved) / d;
    this.z += (dz * moved) / d;
    this.travel += moved;
    this.stride = Math.min(1, this.stride + 20 * step);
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

  // Use the dog's position, not the orbit camera. Looking through a window
  // or pushing the camera past a door cannot reveal an occupied house.
  residentFor(player: Pup) {
    if (player.descending) return;
    const pos = player.pos;
    return this.residents.find((cat) => entered(cat.house, pos));
  }

  audible(player: Pup, e: Notice) {
    if (e.kind !== "hiss" && e.kind !== "swipe" && e.kind !== "catHit")
      return true;
    const cat = this.residentFor(player);
    return !!cat && covers(cat.house, e);
  }

  step(m: Match) {
    const dogs = m.pups
      .filter((p) => p.alive && !p.descending)
      .map((p) => ({ p, pos: p.pos }));
    for (const cat of this.residents) cat.update(m, dogs);
  }
}
