import { boardingSpot, firstRow, readyLine } from "./air/layout";
import { below } from "./ground";
import { step, yaw } from "./physics";
import { groves } from "./groves";
import { contains } from "./lofts";
import { ceiling, houseLocal, roofFinish, covers, shelters } from "./shelters";
import type { Command, Match, Pup } from "./match";

type Point = { x: number; z: number };
const clip = (x: number) => Math.max(-1, Math.min(1, x));
export const doorsOpen = 5.6,
  lastExit = 29;
// A fast dive under a fully inflated canopy settles at 10.1 m/s.
// Compare the real vertical speed with a little room for imperfect flares.
export const safeImpactSpeed = 13;
export const unfold = (t: number) => {
  const f = Math.min(1, Math.max(0, t));
  return f * f * (3 - 2 * f);
};

export class Jumper {
  // Exit is the command time. The hind feet remain on the sill until lift.
  exited = -1;
  lifted = -1;
  readonly station;
  readonly windup: number;
  readonly approach: number;
  readonly spring: number;
  deployed = -1;
  landed = -1;
  crashed = false;
  clearance = Infinity;
  bank = 0;
  walk = 0;
  row = 0;
  inward = false;
  // Ease the view back toward the island after a late departure. Applying
  // only the delta preserves manual mouse input and camera-relative steering.
  turnAt(time: number) {
    return this.inward
      ? Math.PI * unfold((time - this.exited - 0.54) / 1.47)
      : 0;
  }
  canopy = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  constructor(
    readonly departure: number,
    readonly target: Point,
    readonly id: number,
  ) {
    this.station = boardingSpot(id);
    this.windup = (13 + ((id * 3) % 5)) * step;
    this.approach = 4.8 + 0.88 * Math.sin(id * 1.83);
    this.spring = 5.96 + 0.61 * Math.sin(id * 3.8);
  }
  get onDeck() {
    return this.lifted < 0;
  }
  get aboard() {
    return this.exited < 0;
  }
  get flying() {
    return this.landed < 0;
  }
  get canDeploy() {
    return this.flying && !this.onDeck && this.deployed < 0;
  }
  get danger() {
    return this.canDeploy && this.clearance < 45;
  }
}

// The rear ramp is the plane's origin. It travels north along the map's
// centreline. Exits, canopy inflation and touchdown all use match ticks.
export class Airlift {
  time = 0;
  readonly deadline: number;
  readonly midpoint: number;
  readonly altitude: number;
  readonly speed: number;
  readonly seats: Jumper[];
  private passengers = 0;
  grounded = 0;
  lastLanding = -1;
  get active() {
    return (
      this.grounded < this.passengers || this.time - this.lastLanding < 0.62
    );
  }
  get z() {
    return (this.midpoint - this.time) * this.speed;
  }
  get player() {
    return this.seats[0];
  }
  constructor(match: Match) {
    this.passengers = match.pups.length;
    const valley = match.region === 0;
    this.altitude = valley ? 96 : 49 + match.size * 0.24;
    this.deadline = valley ? lastExit : 13.9 + match.size * 0.041;
    this.midpoint = (doorsOpen + this.deadline) / 2;
    this.speed =
      (match.size * (valley ? 1.66 : 1.42)) / (this.deadline - doorsOpen);
    const homes = shelters(match.region);
    const trees = groves(match.region);
    const goals: Point[] = [];
    // Vary the spacing, but keep a clear interval between consecutive exits.
    const spacing = (this.deadline - doorsOpen - 0.9) / 15;
    const exits = match.pups.map((p) =>
      p.human
        ? this.deadline
        : doorsOpen + 0.48 + (p.id - 1 + match.random() * 0.37) * spacing,
    );
    this.seats = match.pups.map((p, i) => {
      const start = (this.midpoint - exits[i]) * this.speed;
      // Alternate sides of the plane. Keep distinct touchdown areas and
      // reserve some quieter approaches to the outlying houses.
      let best = -Infinity,
        goal: Point = { x: 0, z: start };
      for (let j = 0; j < 128; j++) {
        const side = i % 2 ? 1 : -1;
        const x = side * match.size * (0.09 + 0.73 * match.random());
        const z = start + match.size * (match.random() - 0.5) * 0.51;
        const r = Math.hypot(x, z);
        const point = { x, z };
        if (
          r > match.size * 0.89 ||
          r < (valley ? 34 : 10) ||
          (valley && (Math.abs(x) < 29 || Math.hypot(x, z - start) > 131)) ||
          trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 16) ||
          homes.some((h) => covers(h, point, 1.35))
        )
          continue;
        if (
          [...match.terrain.posts, ...match.terrain.pads].some(
            (o) => Math.hypot(o.x - x, o.z - z) < o.r + 2,
          )
        )
          continue;
        const nearest = Math.min(
          ...goals.map((q) => Math.hypot(q.x - x, q.z - z)),
        );
        const score =
          Math.min(nearest, match.size * 0.44) -
          Math.abs(z - start) * 0.19 -
          (valley
            ? Math.min(...homes.map((h) => Math.hypot(h.x - x, h.z - z))) * 0.32
            : 0);
        if (score > best) {
          best = score;
          goal = point;
        }
      }
      if (i) goals.push(goal);
      p.body.setEnabled(false);
      const station = i === 0 ? match.localSlot : i === match.localSlot ? 0 : i;
      const seat = new Jumper(exits[i], goal, station);
      this.board(p, seat);
      return seat;
    });
    for (const p of match.pups) if (p.absent) this.removeSeat(p.id);
  }

  removeSeat(id: number) {
    const seat = this.seats[id];
    this.passengers--;
    if (!seat.flying) this.grounded--;
    seat.exited = seat.lifted = seat.landed = 0;
    seat.canopy = 0;
  }

  private board(p: Pup, jumper: Jumper) {
    const { x: lane, z: seat } = jumper.station;
    const remaining = Math.max(0, jumper.departure - this.time);
    // Let the ramp clear the deck first. The player runs forward, stops and
    // waits. The others bunch loosely in four files then break into a run
    // only as their own departure approaches.
    const arrival = unfold((this.time - 2.94) / (doorsOpen - 2.94));
    let row = firstRow + (readyLine - firstRow) * arrival;
    if (p.human && jumper.id) {
      const file = Math.floor((jumper.id - 1) / 4);
      row += (seat - firstRow) * (1 - arrival) + file * 1.94 * arrival;
    }
    if (!p.human) {
      const stack = Math.floor((p.id - 1) / 4);
      const start = 3.04 + 0.175 * (p.id % 4) + 0.21 * stack;
      const queue = 4.14 + 3.53 * stack + 0.55 * Math.sin(p.id * 4.4);
      const ease = unfold((this.time - start) / (3.18 + 0.41 * Math.cos(p.id)));
      const waiting = seat + (queue - seat) * ease;
      const approach = readyLine + remaining * jumper.approach;
      // Smooth minimum, so a change of pace never causes a hard stop.
      const k = Math.max(0, 1 - Math.abs(waiting - approach) / 1.52);
      row = Math.max(
        firstRow * (1 - arrival),
        Math.min(waiting, approach) - 0.38 * k * k,
      );
    }
    if (!jumper.aboard) {
      const f = Math.min(1, (this.time - jumper.exited) / jumper.windup);
      // One last stride. Trot through for the pack, load from rest for the player.
      const start = p.human ? row : readyLine;
      row = start - (start - 0.025) * (p.human ? f * f : f);
    }
    jumper.walk = Math.max(0, (jumper.row - row) / step);
    jumper.row = row;
    p.facing = 0;
    p.body.setRotation(yaw(0), false);
    p.body.setTranslation(
      {
        x: lane,
        y: this.altitude + 0.52,
        z: this.z - row,
      },
      false,
    );
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
  }
  update(match: Match, local?: Command, commands?: readonly Command[]) {
    this.time += step;
    for (const p of match.pups) {
      const s = this.seats[p.id];
      if (match.done) return;
      if (!s.flying) continue;
      const pilot = p.human;
      const input = p.id === 0 ? local : commands?.[p.id];
      const pull = s.canDeploy && input?.deploy;
      if (s.onDeck) {
        if (
          s.aboard &&
          (this.time >= s.departure ||
            (pilot && input?.jump && this.time >= doorsOpen))
        ) {
          s.exited = this.time;
          s.inward = this.z < 1;
        }
        this.board(p, s);
        if (s.aboard || this.time - s.exited + 1e-8 < s.windup) continue;
        s.lifted = this.time;
        // The impulse is relative to the moving floor. World velocity still
        // includes the transport's forward speed until drag carries it away.
        s.vz = 6.85 + 0.65 * Math.sin(p.id * 2.31) - this.speed;
        s.vx = !pilot
          ? Math.sign(s.target.x) * (1.55 + 0.67 * Math.cos(p.id))
          : 0;
        s.vy = s.spring;
      }
      const leap = this.time - s.lifted;
      const elapsed = this.time - s.exited;
      const at = p.pos,
        clearance = at.y - 0.52 - below(match.region, at.x, at.z, at.y);
      const deploy = pilot
        ? pull
        : elapsed >= (match.region === 0 ? 1.79 : 1.43) + 0.06 * (p.id % 4) ||
          clearance < 23;
      if (s.canDeploy && deploy) s.deployed = this.time;
      s.canopy = s.deployed < 0 ? 0 : unfold((this.time - s.deployed) / 0.56);
      const open = s.canopy,
        brake = pilot && input?.sprint;
      const sink = brake ? 10.1 : 5.35;
      s.vy += step * (-14.8 + open * (14.8 + (-sink - s.vy) * 4.2));
      if (clearance < 2.1 && open > 0.9) s.vy += (-2.95 - s.vy) * 0.11;
      let tx: number, tz: number;
      if (pilot) {
        const x = input?.x ?? 0,
          z = input?.z ?? 0;
        const magnitude = Math.hypot(x, z);
        const speed = (brake ? 17 : 13.5) / Math.max(1, magnitude);
        tx = x * speed;
        tz = z * speed + (magnitude < 0.1 ? (s.inward ? 2.72 : -2.12) : 0);
      } else {
        const remaining = Math.max(0.6, (clearance - 7 * (1 - open)) / 5.35);
        const dx = s.target.x - at.x,
          dz = s.target.z - at.z;
        const pace = Math.min(
          14.5 / (Math.hypot(dx, dz) || 1),
          1.25 / remaining,
        );
        tx = dx * pace;
        tz = dz * pace;
      }
      const k =
        step * (1.55 + open * 2.85) * (0.12 + 0.88 * unfold(leap / 0.55));
      s.vx += (tx - s.vx) * k;
      s.vz += (tz - s.vz) * k;
      const dx = at.x + s.vx * step,
        dz = at.z + s.vz * step;
      const scale = Math.min(1, (match.size - 1.6) / (Math.hypot(dx, dz) || 1));
      let x = dx * scale,
        z = dz * scale;
      // The runner is disabled during the glide. Keep low approaches
      // outside the walls and allow a landing on top of a roof fixture
      // only when the paws clear it from above.
      if (
        shelters(match.region).some((h) => {
          if (!covers(h, { x, z }, 1.7)) return false;
          const to = houseLocal(h, { x, z });
          const feet = at.y - h.y - 0.52;
          if (
            feet < h.height + ceiling + roofFinish(match.region, h, to.z) &&
            covers(h, { x, z }, 0.76) &&
            !covers(h, at)
          )
            return true;
          return h.rooftop.some(
            (s) =>
              feet < s.top &&
              contains(s, to, 0.65) &&
              !contains(s, houseLocal(h, at), 0.65),
          );
        })
      ) {
        x = at.x;
        z = at.z;
        s.vx = s.vz = 0;
      }
      if (at.y < 22)
        for (const tree of groves(match.region)) {
          const gap = (tree.x - x) ** 2 + (tree.z - z) ** 2;
          if (gap >= (tree.r + 1.12) ** 2) continue;
          const radius = (tree.r + 1.12) / Math.sqrt(gap || 1);
          x = tree.x + (x - tree.x) * radius;
          z = tree.z + (z - tree.z) * radius;
        }
      const base = below(match.region, x, z, at.y) + 0.52;
      const y = Math.max(base, at.y + s.vy * step);
      s.clearance = y - base;
      const angle = Math.atan2(s.vx, s.vz) - p.facing;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      const rate = clip(turn * 1.8) * 4.9 * unfold((leap - 0.42) / 0.56);
      if (Math.hypot(s.vx, s.vz) > 0.4) p.facing += rate * step;
      s.bank += (clip(rate * 0.32) - s.bank) * step * 4;
      p.body.setTranslation({ x, y, z }, false);
      p.body.setRotation(yaw(p.facing), false);
      p.body.setLinvel({ x: s.vx, y: s.vy, z: s.vz }, false);
      if (s.clearance <= 0.001) {
        s.landed = this.lastLanding = this.time;
        this.grounded++;
        s.canopy = 0;
        p.descending = false;
        p.body.setEnabled(true);
        if (s.deployed < 0 || s.vy < -safeImpactSpeed) {
          s.crashed = true;
          p.body.setLinvel({ x: s.vx, y: -9, z: s.vz }, true);
          match.crash(p);
          continue;
        }
        p.body.setLinvel({ x: s.vx * 0.48, y: -1.2, z: s.vz * 0.48 }, true);
        p.invulnerable = 1.75;
        p.brain = 0.33;
        p.input = { x: 0, z: 0 };
      }
    }
  }
}
