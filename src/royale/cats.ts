import type { Match, Pup } from "./match";
import { step } from "./physics";
import {
  covers,
  houseLocal,
  houseWorld,
  obstructed,
  shelters,
  type Shelter,
} from "./shelters";

type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (x: number, limit: number) =>
  Math.max(-limit, Math.min(limit, x));

class Resident {
  x: number;
  z: number;
  y: number;
  yaw: number;
  anger = 0;
  swipe = 0;
  side = 1;
  speed = 0;
  private cooldown = 0;
  private victim = -1;
  private hiss = 0;
  constructor(
    readonly house: Shelter,
    private home: Point,
  ) {
    this.x = home.x;
    this.z = home.z;
    this.y = house.y;
    this.yaw = Math.atan2(house.x - home.x, house.z - home.z);
  }

  update(m: Match, dogs: { p: Pup; pos: Pup["pos"] }[]) {
    const h = this.house;
    this.speed = 0;
    this.cooldown = Math.max(0, this.cooldown - step);
    this.hiss = Math.max(0, this.hiss - step);
    const eye = { x: this.x, y: this.y + 0.63, z: this.z };
    const signal = (kind: "hiss" | "swipe", id: number) =>
      m.events.push({ kind, id, ...eye });
    let target: (typeof dogs)[number] | undefined;
    let nearest = 4.8;
    let reach = 0;
    for (const dog of dogs) {
      const { p, pos } = dog;
      if (!p.alive || p.tumble || Math.abs(pos.y - eye.y) > 1.15) continue;
      const d = distance(this, pos);
      if (d >= 4.8 || !covers(h, pos) || obstructed(m.region, eye, pos))
        continue;
      // Remove only inward velocity on contact. A bite cannot carry a dog
      // through the cat, but tangential movement and jumping still work.
      if (d < 2 && pos.y < this.y + 1.2) {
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
      reach = 1.48 + 0.5 * (along / (d || 1)) ** 2;
      target = dog;
    }
    // A swat commits to one dog and one direction. Check visibility and
    // reach again on the contact frame so a sidestep or jump really works.
    if (this.swipe) {
      const previous = this.swipe;
      this.swipe += step / 0.55;
      if (
        previous < 0.42 &&
        this.swipe >= 0.42 &&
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
    const aim = target?.pos ?? this.home;
    const dx = aim.x - this.x,
      dz = aim.z - this.z;
    if (Math.hypot(dx, dz) < 0.001 && !target) return;
    const angle = Math.atan2(dx, dz) - this.yaw;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    this.yaw += clamp(turn, step * 9);
    if (Math.abs(turn) > 0.35) return;
    if (target) {
      if (this.anger < 1) return;
      if (nearest <= reach - 0.12) {
        if (this.cooldown === 0) {
          this.victim = target.p.id;
          this.side *= -1;
          this.swipe = step / 0.55;
          this.cooldown = 0.78;
          signal("swipe", this.victim);
        }
        return;
      }
    }
    // Keep the cat in the open aisle, away from counters and stairs.
    const local = houseLocal(h, aim);
    const dest = houseWorld(
      h,
      clamp(local.x, h.loft ? 2 : h.width / 2 - 0.85),
      clamp(local.z, h.depth / 2 - 0.88),
    );
    const d = distance(this, dest);
    if (d < 0.001) return;
    this.speed = Math.min(d / step, target ? 2.45 : 1.45);
    this.x += ((dest.x - this.x) * step * this.speed) / d;
    this.z += ((dest.z - this.z) * step * this.speed) / d;
  }
}

// Residents are hazards, never entrants in the pack or bite targets.
export class Cats {
  readonly residents: Resident[] = [];
  constructor(m: Match, random: () => number) {
    const houses = [...shelters(m.region)];
    const count = Math.round(houses.length * 0.3);
    for (let i = 0; i < count; i++) {
      const [h] = houses.splice(Math.floor(random() * houses.length), 1);
      const loot = [
        ...m.snacks.filter((s) => s.golden && covers(h, s)),
        ...m.terrain.gifts.filter((g) => g.house === h),
      ];
      const spots = [-1, 1].flatMap((sign) =>
        [-1, 1].map((end) =>
          houseWorld(
            h,
            sign * (1.15 + 0.48 * random()),
            end * h.depth * (0.14 + random() * 0.1),
          ),
        ),
      );
      const gap = (p: Point) => Math.min(...loot.map((q) => distance(p, q)));
      const home =
        spots.find((p) => gap(p) > 1.65 && random() < 0.5) ??
        spots.sort((a, b) => gap(b) - gap(a))[0];
      this.residents.push(new Resident(h, home));
    }
  }

  step(m: Match) {
    const dogs = m.pups
      .filter((p) => p.alive && !p.descending)
      .map((p) => ({ p, pos: p.pos }));
    for (const cat of this.residents) cat.update(m, dogs);
  }
}
