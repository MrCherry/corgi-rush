import { contains, surface, type Solid } from "./lofts";
import {
  houseLocal,
  houseWorld,
  insideShelter,
  type Shelter,
  type Wall,
} from "./shelters";
import type { Gift } from "./loot";

type Point = { x: number; z: number };
export type Place = Point & { y: number };
type Stop = Place & { lane?: Solid };
const gap = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (x: number, limit: number) =>
  Math.min(limit, Math.max(-limit, x));
const expand = (w: Wall, r: number): Wall => ({
  x: w.x,
  z: w.z,
  w: w.w + 2 * r,
  d: w.d + 2 * r,
});

// Separating axes of the floor rectangle and a segment in house coordinates.
function crosses(a: Point, b: Point, wall: Wall) {
  const x = a.x - wall.x,
    z = a.z - wall.z;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  return (
    Math.abs(x * 2 + dx) <= wall.w + Math.abs(dx) &&
    Math.abs(z * 2 + dz) <= wall.d + Math.abs(dz) &&
    Math.abs(x * dz - z * dx) * 2 <=
      wall.w * Math.abs(dz) + wall.d * Math.abs(dx)
  );
}

const apron = 0.86;
const thresholdInset = 0.86;
export class CatPaths {
  private readonly ground: Wall[] = [];
  private readonly upper: Wall[] = [];
  private readonly stops: Stop[] = [];
  private readonly cost: number[][];
  private readonly box?: Wall;
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly door: number;
  constructor(
    private readonly h: Shelter,
    private readonly chest: Gift | undefined,
  ) {
    this.halfWidth = h.width / 2 - 1.1;
    this.halfDepth = h.depth / 2 - 1.1;
    const panel = h.walls.find((w) => w.z !== 0)!;
    this.door = Math.abs(panel.x) - panel.w / 2;
    const loft = h.loft;
    for (const wall of h.walls)
      if (wall.z) this.ground.push(expand(wall, 0.66));
    if (chest) {
      this.box = { ...houseLocal(h, chest), w: 1.04, d: 0.9 };
      (loft ? this.upper : this.ground).push(
        expand(this.box, loft ? 0.36 : 0.62),
      );
    }
    if (loft) {
      const end = Math.sign(loft.landing);
      for (const s of loft.solids) {
        if (s.kind === "counter" || s.kind === "stair")
          this.ground.push(expand(s, 0.64));
      }
      // The unwalkable opening is one rectangle: a full-width gap in
      // twin-stair halls, a side gallery in inns, a U-shaped deck in villas.
      const stair = loft.stairs[0],
        side = Math.sign(stair.x);
      const near = stair.d / 2 + 0.48;
      const far = h.style === 2 ? near : h.depth;
      const left =
        loft.stairs.length === 2 ? -h.width : -Math.abs(stair.x) + 0.99;
      this.upper.push({
        x: (side * (h.width + left)) / 2,
        z: (end * (near - far)) / 2,
        w: h.width - left,
        d: near + far,
      });
      for (const lane of loft.stairs) {
        const run = end * (lane.d / 2 + apron);
        this.stops.push(
          { x: lane.x, z: -run, y: 0, lane },
          { x: lane.x, z: run, y: loft.height, lane },
        );
      }
    }
    for (const side of [-1, 1]) {
      this.stops.push({ x: 0, z: side * this.halfDepth, y: 0 });
      if (loft)
        this.stops.push({
          x: side * (this.halfWidth - 0.2),
          z: loft.landing,
          y: loft.height,
        });
    }
    for (const [y, walls] of [
      [0, this.ground],
      [loft?.height ?? 0, this.upper],
    ] as const) {
      for (const w of walls)
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const p = {
              x: w.x + sx * (w.w / 2 + 0.022),
              z: w.z + sz * (w.d / 2 + 0.022),
              y,
            };
            if (this.free(p)) this.stops.push(p);
          }
    }
    // Static visibility graph. Only the cat and dog move, so compute the
    // cost between turns once, not every physics step of the chase.
    this.cost = this.stops.map((a) =>
      this.stops.map((b) => (this.clear(a, b) ? gap(a, b) : Infinity)),
    );
    for (const via of this.cost.keys())
      for (const row of this.cost)
        for (const j of row.keys())
          row[j] = Math.min(row[j], row[via] + this.cost[via][j]);
  }

  private clear(a: Stop, b: Stop) {
    if (a.lane && a.lane === b.lane) return true;
    return (
      a.y === b.y &&
      !(a.y ? this.upper : this.ground).some((w) => crosses(a, b, w))
    );
  }

  free(p: Place) {
    return (
      Math.abs(p.x) <= this.halfWidth &&
      Math.abs(p.z) <= this.halfDepth &&
      this.clear(p, p)
    );
  }

  canReach(a: Place, b: Place) {
    if (!this.box || this.chest?.wait) return true;
    const y = this.h.y + (this.h.loft?.height ?? 0);
    return (
      Math.abs(a.y - y) > 0.8 ||
      !crosses(houseLocal(this.h, a), houseLocal(this.h, b), this.box)
    );
  }

  canPounce(from: Place, target: Place) {
    // Keep both the takeoff and the landing on one flat floor. A dog's
    // centre can sit closer to the wall than the cat can safely land.
    if (
      !insideShelter(this.h, target, -0.28) ||
      Math.abs(target.y - 0.52 - from.y) > 0.68
    )
      return false;
    const a = this.local(from, false);
    const b = this.local(target, true);
    return (
      !a.lane && !b.lane && this.clear(a, b) && this.canReach(from, target)
    );
  }

  // Feet follow the actual gradient, including the flat approaches on
  // both ends. Never pick the gallery just because it is overhead.
  height(p: Place) {
    const h = this.h,
      at = houseLocal(h, p);
    const loft = h.loft;
    if (loft) {
      const lane = loft.stairs.find((s) => contains(s, at));
      if (lane) return h.y + surface(lane, at.z);
      if (p.y - h.y > loft.height / 2) return h.y + loft.height;
    }
    return h.y;
  }

  private local(p: Place, dog: boolean): Stop {
    const h = this.h,
      loft = h.loft,
      at = houseLocal(h, p);
    const level = p.y - h.y - (dog ? 0.52 : 0);
    if (loft)
      for (const lane of loft.stairs) {
        if (dog && contains(lane, at) && level > surface(lane, at.z) - 0.58)
          return { x: lane.x, z: at.z, y: surface(lane, at.z), lane };
        // A ground-floor cat can walk below the landing on its way
        // around the stairs. Only attach it to the lane at matching height.
        const y = Math.max(0, Math.min(loft.height, surface(lane, at.z)));
        if (
          !dog &&
          Math.abs(level - y) < 0.002 &&
          Math.abs(at.x - lane.x) < 0.002 &&
          Math.abs(at.z) <= lane.d / 2 + apron + 0.002
        )
          return { x: lane.x, z: at.z, y, lane };
      }
    const y =
      loft && level > loft.height - 0.7 && Math.abs(at.z) < h.depth / 2
        ? loft.height
        : 0;
    if (!dog) return { ...at, y };
    if (
      !y &&
      (Math.abs(at.z) > h.depth / 2 ||
        (Math.abs(at.z) > this.halfDepth && Math.abs(at.x) < this.door))
    )
      return {
        x: clamp(at.x, this.door - 0.7),
        z: clamp(at.z, h.depth / 2 - thresholdInset),
        y,
      };
    const b = {
      x: clamp(at.x, this.halfWidth),
      z: clamp(at.z, this.halfDepth),
      y,
    };
    if (this.free(b)) return b;
    // Dogs can get closer to a solid than a cat's turning circle allows.
    // Aim for the nearest face, never a point inside the bar or handrail.
    const options = this.stops.filter((s) => s.y === y);
    for (const w of y ? this.upper : this.ground)
      if (contains(w, b))
        for (const sign of [-1, 1]) {
          const x = w.x + sign * (w.w / 2 + 0.02),
            z = w.z + sign * (w.d / 2 + 0.02);
          for (const q of [
            { ...b, x },
            { ...b, z },
          ])
            if (this.free(q)) options.push(q);
        }
    return options.reduce((best, q) => (gap(q, b) < gap(best, b) ? q : best));
  }

  next(from: Place, target: Place, dog: boolean) {
    const a = this.local(from, false),
      b = this.local(target, dog);
    let next = b;
    if (!this.clear(a, b)) {
      const ends = this.stops.map((p) =>
        this.clear(p, b) ? gap(p, b) : Infinity,
      );
      let best = Infinity;
      next = a;
      this.stops.forEach((p, i) => {
        const d = gap(a, p);
        if (d < 0.001 || !this.clear(a, p)) return;
        for (let j = 0; j < ends.length; j++) {
          const cost = d + this.cost[i][j] + ends[j];
          if (cost < best) {
            best = cost;
            next = p;
          }
        }
      });
    }
    return {
      ...houseWorld(this.h, next.x, next.z),
      y: this.h.y + next.y,
    };
  }
}
