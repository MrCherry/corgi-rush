import type { Gift, Snack } from "./loot";
import {
  covers,
  houseLocal,
  houseWorld,
  type Shelter,
  type Wall,
} from "./shelters";

type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (x: number, limit: number) =>
  Math.min(limit, Math.max(-limit, x));

// Separate a segment from an axis-aligned footprint on the two wall normals
// and the normal of the segment. All coordinates here are local to the room.
function crosses(a: Point, b: Point, wall: Wall, margin: number) {
  const x = a.x - wall.x,
    z = a.z - wall.z;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const w = wall.w * 0.5 + margin,
    d = wall.d * 0.5 + margin;
  return (
    Math.abs(x + dx * 0.5) <= w + Math.abs(dx) * 0.5 &&
    Math.abs(z + dz * 0.5) <= d + Math.abs(dz) * 0.5 &&
    Math.abs(x * dz - z * dx) <= w * Math.abs(dz) + d * Math.abs(dx)
  );
}

const clearance = 0.65;
export class CatRoom {
  readonly home: Point;
  readonly yaw: number;
  readonly hearing: number;
  private readonly obstacles: Wall[];
  private readonly chest?: Gift;
  private readonly turns: Point[] = [];
  private readonly halfWidth: number;
  private readonly halfDepth: number;

  constructor(
    private readonly h: Shelter,
    snacks: Snack[],
    gifts: Gift[],
    random: () => number,
  ) {
    // Includes panelling, fireplace and shelves mounted on the inner walls.
    this.halfWidth = h.width / 2 - 1.12;
    this.halfDepth = h.depth / 2 - 1.12;
    const counter = h.loft?.solids.find((s) => s.kind === "counter");
    this.obstacles = [...(h.loft?.stairs ?? [])];
    if (counter) this.obstacles.push(counter);
    const chest = h.loft ? undefined : gifts.find((g) => g.house === h);
    this.chest = chest;
    if (chest)
      this.obstacles.push({ ...houseLocal(h, chest), w: 1.04, d: 0.9 });
    // The banisters share the staircase footprint. Keep both out of the
    // path even under high treads, where a sloping ceiling could clip ears.
    for (const obstacle of this.obstacles) {
      for (const side of [-1, 1])
        for (const end of [-1, 1]) {
          const p = {
            x: obstacle.x + side * (obstacle.w / 2 + clearance + 0.05),
            z: obstacle.z + end * (obstacle.d / 2 + clearance + 0.05),
          };
          if (this.free(p)) this.turns.push(p);
        }
    }

    const sign = random() < 0.5 ? 1 : -1;
    if (counter) {
      // The service island leaves a narrow lane against the shelving.
      // Face along it, so neither the head nor the tucked tail clips the bar.
      const x = Math.sign(counter.x) * (h.width / 2 - 1.25);
      this.home = houseWorld(h, x, sign * (0.65 + random() * 0.65));
      this.yaw = h.yaw + (sign > 0 ? 0 : Math.PI);
    } else {
      // Sit behind the solid panel beside a door, under the landing when
      // present. The two open doorways always have a clear central aisle.
      const treats: Point[] = snacks.filter((s) => s.golden && covers(h, s));
      if (chest) treats.push(chest);
      const corners: Point[] = [];
      for (const side of [-1, 1])
        for (const end of [-1, 1]) {
          if (h.loft && end !== Math.sign(h.loft.landing)) continue;
          const p = {
            x: side * (h.width / 2 - 1.25),
            z: end * (h.depth / 2 - 1.28),
          };
          if (this.free(p)) corners.push(houseWorld(h, p.x, p.z));
        }
      const gap = (p: Point) => Math.min(...treats.map((s) => distance(s, p)));
      const clear = corners.filter((p) => gap(p) >= 1.65);
      this.home = clear.length
        ? clear[Math.floor(random() * clear.length)]
        : corners.sort((a, b) => gap(b) - gap(a))[0];
      this.yaw = Math.atan2(h.x - this.home.x, h.z - this.home.z);
    }
    // In a wide hall, footsteps in the central aisle still alert a resident
    // even when a counter hides the animal from the approaching dog.
    this.hearing = Math.max(4.8, distance(this.home, h) + 0.75);
  }

  private clear(a: Point, b: Point, margin = clearance) {
    return !this.obstacles.some((w) => crosses(a, b, w, margin));
  }

  private free(p: Point) {
    return (
      Math.abs(p.x) <= this.halfWidth &&
      Math.abs(p.z) <= this.halfDepth &&
      this.clear(p, p)
    );
  }

  canReach(a: Point, b: Point) {
    // Rapier solids use a height-aware line of sight in Resident.update.
    // Chests are visual only. Reserve their refill spot for navigation, but
    // allow a swat across the empty space once a dog has grabbed the loot.
    if (!this.chest || this.chest.wait) return true;
    return this.clear(houseLocal(this.h, a), houseLocal(this.h, b), 0);
  }

  next(from: Point, target: Point) {
    const h = this.h,
      a = houseLocal(h, from),
      goal = houseLocal(h, target);
    const b = {
      x: clamp(goal.x, this.halfWidth),
      z: clamp(goal.z, this.halfDepth),
    };
    // A dog's centre may be on a stair or closer to a solid than a cat can
    // stand. Approach the nearest reachable side without entering the solid.
    for (const w of this.obstacles) {
      if (!crosses(b, b, w, clearance)) continue;
      const candidates = [-1, 1]
        .flatMap((s) => [
          { x: w.x + s * (w.w / 2 + clearance + 0.03), z: b.z },
          { x: b.x, z: w.z + s * (w.d / 2 + clearance + 0.03) },
        ])
        .filter((p) => this.free(p));
      const closest = candidates.sort(
        (p, q) => distance(p, goal) - distance(q, goal),
      )[0];
      if (closest) Object.assign(b, closest);
    }
    if (this.clear(a, b)) return houseWorld(h, b.x, b.z);
    // Opposing stairs and counters leave an open aisle. At most two
    // corners are needed to get around any island in these floor plans.
    let next = a,
      best = Infinity;
    for (const first of this.turns) {
      if (!this.clear(a, first) || distance(a, first) < 0.001) continue;
      for (const last of this.turns) {
        if (!this.clear(first, last) || !this.clear(last, b)) continue;
        const cost =
          distance(a, first) + distance(first, last) + distance(last, b);
        if (cost < best) {
          best = cost;
          next = first;
        }
      }
    }
    return houseWorld(h, next.x, next.z);
  }
}
