import { approach, deckY, fromLocal, halfWidth, local, axes } from "./ground";
import {
  covers,
  roofAt,
  shelters,
  houseWorld,
  houseLocal,
  obstructed,
  crossesWall,
  type Shelter,
} from "./shelters";
import { firstTree } from "./groves";
import { prizes } from "./loot";
import type { Command, Match, Pup } from "./match";

type Point = { x: number; z: number };
type Circle = Point & { r: number };
const center = { x: 0, z: 0 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const limit = (x: number, max: number) => Math.max(-max, Math.min(x, max));
const worldToTrack = (m: Match, p: Point) => local(m.region, p.x, p.z);
const onDeck = (p: Point, y: number) =>
  Math.abs(p.z) < halfWidth &&
  Math.abs(p.x) < approach &&
  y > deckY(p.x) + 0.05;
const wallEdge = halfWidth + 0.7;
const wallStart = 6.29;
const wallEnd = approach + 0.5;
const entrance = approach + 1.38;

// Two inflated ramp footprints leave the underpass open. A low dog can use
// either lane alongside the flyover but cannot cut through a ramp's side.
function wallCross(a: Point, b: Point) {
  const dz = b.z - a.z;
  let lo = 0,
    hi = 1;
  if (Math.abs(dz) < 1e-6) {
    if (Math.abs(a.z) > wallEdge) return false;
  } else {
    const first = (-wallEdge - a.z) / dz,
      last = (wallEdge - a.z) / dz;
    lo = Math.max(0, Math.min(first, last));
    hi = Math.min(1, Math.max(first, last));
    if (lo > hi) return false;
  }
  const x = a.x + (b.x - a.x) * lo,
    y = a.x + (b.x - a.x) * hi;
  return (
    (Math.min(x, y) < wallEnd && Math.max(x, y) > wallStart) ||
    (Math.max(x, y) > -wallEnd && Math.min(x, y) < -wallStart)
  );
}

// Build a small visibility graph once per arena. The only moving endpoints
// are the dog and its chosen destination, so all interior paths can be shared.
class Routes {
  circles: Circle[];
  houses: Shelter[];
  points: Point[] = [];
  lengths: number[][];
  constructor(m: Match) {
    // The visibility graph uses bridge coordinates, including its rotated
    // obstacles. Add one waypoint on either side of every open doorway.
    this.houses = shelters(m.region).map((h) => {
      const yaw = h.yaw - axes[m.region];
      return {
        ...h,
        ...worldToTrack(m, h),
        yaw,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
      };
    });
    for (const h of this.houses) {
      for (const sign of [-1, 1]) {
        const z = sign * (h.depth / 2 + 1.23);
        for (const x of [-h.width / 2 - 1.23, 0, h.width / 2 + 1.23])
          this.points.push(houseWorld(h, x, z));
        this.points.push(houseWorld(h, 0, sign * (h.depth / 2 - 1.37)));
      }
    }
    this.circles = m.terrain.posts.map((p) => ({
      ...worldToTrack(m, p),
      r: p.r + 1.03,
    }));
    for (const post of this.circles) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        this.points.push({
          x: post.x + Math.sin(a) * (post.r + 0.53),
          z: post.z + Math.cos(a) * (post.r + 0.53),
        });
      }
    }
    for (const side of [-1, 1]) {
      this.points.push({ x: side * entrance, z: 0 }, { x: side * 5.36, z: 0 });
      for (const sign of [-1, 1]) {
        this.circles.push({ x: side * 4, z: sign * 1.86, r: 1.04 });
        for (const x of [1.76, 5.55, entrance]) {
          this.points.push({ x: side * x, z: sign * 3.57 });
        }
      }
    }
    this.points.push(center);
    this.points = this.points.filter((p) => this.clear(p, p));
    this.lengths = this.points.map((a) =>
      this.points.map((b) => (this.clear(a, b) ? distance(a, b) : Infinity)),
    );
    const d = this.lengths;
    for (let k = 0; k < d.length; k++)
      for (let i = 0; i < d.length; i++) {
        if (!Number.isFinite(d[i][k])) continue;
        for (let j = 0; j < d.length; j++)
          d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
      }
  }

  clear(a: Point, b: Point) {
    if (wallCross(a, b)) return false;
    for (const h of this.houses) if (crossesWall(h, a, b, 0.69)) return false;
    const x = b.x - a.x,
      z = b.z - a.z;
    const d2 = x * x + z * z || 1;
    for (const o of this.circles) {
      const dx = o.x - a.x,
        dz = o.z - a.z;
      const t = Math.max(0, Math.min(1, (dx * x + dz * z) / d2));
      if ((dx - t * x) ** 2 + (dz - t * z) ** 2 < o.r * o.r) return false;
    }
    return true;
  }

  // Bumps and the player's movement can leave a start or goal inside a
  // clearance margin. Snap it outward so it can still see the graph.
  outside(p: Point) {
    let { x, z } = p;
    for (const h of this.houses) {
      if (
        Math.abs(x - h.x) > h.reach + 1.1 ||
        Math.abs(z - h.z) > h.reach + 1.1
      )
        continue;
      const q = houseLocal(h, { x, z });
      for (const w of h.walls) {
        const dx = q.x - w.x,
          dz = q.z - w.z;
        const wx = w.w / 2 + 0.72 - Math.abs(dx),
          wz = w.d / 2 + 0.72 - Math.abs(dz);
        if (wx <= 0 || wz <= 0) continue;
        if (wx < wz) q.x += Math.sign(dx || 1) * (wx + 0.04);
        else q.z += Math.sign(dz || 1) * (wz + 0.04);
      }
      ({ x, z } = houseWorld(h, q.x, q.z));
    }
    for (const o of this.circles) {
      const d = Math.hypot(x - o.x, z - o.z);
      if (d < o.r) {
        const scale = (o.r + 0.32) / (d || 1);
        x = o.x + (d ? x - o.x : 1) * scale;
        z = o.z + (z - o.z) * scale;
      }
    }
    const ax = Math.abs(x);
    if (ax > wallStart && ax < wallEnd && Math.abs(z) < wallEdge) {
      if (ax > approach - 0.4 && Math.abs(z) < 1.9) x = Math.sign(x) * entrance;
      else if (ax < 7.1 && Math.abs(z) < 2.2) x = Math.sign(x) * 5.76;
      else z = (Math.sign(z) || 1) * (wallEdge + 0.49);
    }
    return { x, z };
  }

  route(a: Point, b: Point) {
    const from = this.outside(a),
      to = this.outside(b);
    if (distance(from, a) > 0.08)
      return { point: from, cost: distance(from, to) };
    if (this.clear(a, to)) return { point: to, cost: distance(a, to) };
    const ends = this.points.map((p) =>
      this.clear(p, to) ? distance(p, to) : Infinity,
    );
    let cost = Infinity,
      point = to;
    for (let i = 0; i < this.points.length; i++) {
      const candidate = this.points[i],
        d = distance(a, candidate);
      if (d < 0.09 || d >= cost || !this.clear(a, candidate)) continue;
      for (let j = 0; j < ends.length; j++) {
        const total = d + this.lengths[i][j] + ends[j];
        if (total < cost) {
          point = candidate;
          cost = total;
        }
      }
    }
    return { point, cost };
  }
}

const maps = new WeakMap<Match, Routes>();
interface Memory {
  cat?: { house: Shelter; sign: number; hit: number };
  hideout?: Point;
  restUntil?: number;
  searchUntil?: number;
  visited?: Point;
  landmark?: Shelter;
  target: number;
  side: number;
  ramp: number;
  danceAfter: number;
  dodgeUntil: number;
  dodge: Point;
}
const minds = new WeakMap<Pup, Memory>();

function waypoint(
  routes: Routes,
  mind: Memory,
  at: Point,
  deck: boolean,
  to: Point,
  upstairs: boolean,
) {
  if (deck) {
    // Stay on the crown until deliberately leaving the bridge.
    mind.ramp = 0;
    if (upstairs) return { x: to.x, z: limit(to.z, halfWidth - 0.6) };
    if (Math.abs(to.x) > approach && at.x * to.x > 0 && Math.abs(to.z) < 3)
      return { x: to.x, z: 0 };
    const side = Math.abs(to.z) > 0.2 ? Math.sign(to.z) : mind.side;
    return { x: at.x + limit(to.x - at.x, 2), z: side * (halfWidth + 2.6) };
  }
  if (!upstairs) {
    mind.ramp = 0;
    return routes.route(at, to).point;
  }
  if (Math.abs(at.x) > approach - 0.3 && Math.abs(at.z) < 1.23) {
    return { x: Math.sign(at.x) * (approach - 4), z: 0 };
  }
  let best = Infinity,
    point = to,
    side = mind.ramp;
  for (const s of [-1, 1]) {
    const entry = { x: s * entrance, z: 0 };
    const option = routes.route(at, entry);
    const cost =
      option.cost + distance(entry, to) - (mind.ramp === s ? 2.45 : 0);
    if (cost < best) {
      point = option.point;
      best = cost;
      side = s;
    }
  }
  mind.ramp = side;
  return point;
}

// Routes works in the bridge frame. Once across a threshold, steer in
// the house frame so that a dog approaches the foot of a flight head-on.
// The opening in the middle of the rail is the quick route back down.
function roomWaypoint(
  h: Shelter,
  at: Point,
  y: number,
  goal: Point,
  climb: boolean,
) {
  const loft = h.loft!;
  const local = houseLocal(h, at);
  const stair = loft.stairs.find((s) => s.x * local.x > 0) ?? loft.stairs[0];
  const dir = Math.sign(stair.slope);
  const along = local.z * dir,
    start = -stair.d / 2;
  const level = y - h.y - 0.52;
  const follow = (x: number, z: number) => houseWorld(h, x, z * dir);
  const offset = Math.abs(local.x - stair.x);
  const upper = level > loft.height - 0.25;
  if (upper && along > -start - 0.5) {
    if (climb) return goal;
    if (Math.abs(local.x) > 0.88) return follow(0, Math.abs(loft.landing));
    return follow(0, 0);
  }
  if (offset < 1.28 && (level > 0.15 || along <= start + 0.22)) {
    if (climb) return follow(stair.x, Math.abs(loft.landing));
    if (level > 0.15) return follow(stair.x, start - 1);
  }
  if (climb) {
    if (along > start - 0.48) return follow(0, start - 1.42);
    return follow(stair.x, start - 1.42);
  }
  // Recover from being pushed behind the bar, or towards the side gallery.
  if (Math.abs(local.x) > Math.abs(stair.x) && Math.abs(along) < 2.4) {
    return follow(local.x, Math.sign(along || 1) * 3);
  }
}

function mindOf(p: Pup) {
  let mind = minds.get(p);
  if (!mind) {
    mind = {
      target: -1,
      side: p.id % 2 ? 1 : -1,
      ramp: 0,
      danceAfter: 1 + p.id * 0.22,
      dodgeUntil: 0,
      dodge: center,
    };
    minds.set(p, mind);
  }
  return mind;
}

// Rivals react to the same hiss and paw strikes that the player hears.
export function recoilFromCat(
  m: Match,
  p: Pup,
  x: number,
  z: number,
  warning = false,
) {
  const pos = p.pos;
  const house = shelters(m.region).find((h) => covers(h, pos));
  if (!house) return;
  const mind = mindOf(p);
  const a = houseLocal(house, pos),
    b = houseLocal(house, { x, z });
  const sign = Math.sign(
    !warning && Math.abs(a.z - b.z) > 0.35 ? a.z - b.z : a.z || 1,
  );
  mind.cat = { house, sign, hit: m.time };
  mind.hideout = undefined;
  mind.restUntil = undefined;
  mind.visited = mind.landmark;
  if (!warning) p.brain = 0;
}

export function decide(m: Match, p: Pup): Command {
  let routes = maps.get(m);
  if (!routes) {
    routes = new Routes(m);
    maps.set(m, routes);
  }
  const mind = mindOf(p);
  if (mind.cat) {
    const { house, sign, hit } = mind.cat;
    const pos = p.pos;
    if (m.time - hit > 12 || p.bubble) mind.cat = undefined;
    else if (
      m.time - hit < 3 &&
      covers(house, pos, 1.6) &&
      pos.y < house.y + 1.9
    ) {
      // Line up with the aisle before crossing the narrow doorway.
      const offset = houseLocal(house, pos);
      const exit = houseWorld(
        house,
        0,
        sign * (house.depth / 2 + (Math.abs(offset.x) > 0.72 ? -1.35 : 3.2)),
      );
      const d = distance(exit, pos) || 1;
      const x = (exit.x - pos.x) / d,
        z = (exit.z - pos.z) / d;
      const facing = x * Math.sin(p.facing) + z * Math.cos(p.facing);
      const pace = facing > 0.4 ? 1 : 0.35;
      return {
        x: x * pace,
        z: z * pace,
        sprint: !p.exhausted && facing > 0.68,
      };
    }
  }
  const avoidedHouse =
    mind.cat && routes.houses[shelters(m.region).indexOf(mind.cat.house)];
  const pos = p.pos,
    at = worldToTrack(m, pos),
    deck = onDeck(at, pos.y),
    roof = !!roofAt(m.region, pos.x, pos.z, pos.y);
  const safe = worldToTrack(m, m.center);
  const radius = m.radius,
    edge = radius - distance(at, safe);
  const danger = edge < 1.6,
    critical = radius < 3.6;
  const style = p.id % 4;
  const hunter = style === 0,
    dancer = style === 1,
    scavenger = style === 2;
  const shielded = p.bubble > 0 || p.invulnerable > 0.2;
  let nearest = Infinity,
    best = Infinity;
  let target: Pup | undefined,
    aim = safe,
    gap = Infinity,
    upstairs = false;
  let threat: Point | undefined,
    dangerGap = Infinity;

  for (const other of m.pups) {
    if (other === p || !other.alive || other.tumble || other.descending)
      continue;
    const location = other.pos,
      q = worldToTrack(m, location);
    const d = distance(at, q),
      dy = Math.abs(pos.y - location.y);
    if (
      (m.flight && d > (m.time < m.delay ? 14 : 23)) ||
      obstructed(m.region, pos, location) ||
      (d > 1.5 && firstTree(m.region, pos, location, 0.23))
    )
      continue;
    const sameHeight = dy < 1.06;
    if (sameHeight) nearest = Math.min(nearest, d);
    const high = onDeck(q, location.y);
    const needsRamp = high && !deck;
    const blocked = other.bubble > 0.22 || other.invulnerable > 0.3;
    if (d < 4.2 && sameHeight && !shielded && d < dangerGap) {
      const lunging = other.bite > 0.11 || other.sprinting;
      const aimed =
        Math.sin(other.facing) * (pos.x - location.x) +
          Math.cos(other.facing) * (pos.z - location.z) >
        0.56 * d;
      if (
        (aimed && lunging) ||
        (d < 3.2 && (blocked || (other.fury > 0 && p.fury <= 0)))
      ) {
        threat = q;
        dangerGap = d;
      }
    }
    if (
      needsRamp &&
      Math.hypot(Math.abs(safe.x) - entrance, safe.z) + 0.65 > radius
    )
      continue;
    const finish = other.hp <= 18;
    const revenge = p.lastAttacker === other.id && m.time - p.lastHurt < 3;
    let score = d + Math.max(0, distance(q, safe) - radius + 0.42) * 2.1;
    if (needsRamp) score += 9 + Math.max(0, approach - Math.abs(at.x));
    if (blocked) score += 10;
    if (other.fury > 0 && !p.fury && !shielded) score += 4.5;
    if (!sameHeight && d < 3) score += 3;
    if (!blocked) {
      score -= finish ? 3.5 : (100 - other.hp) * 0.019;
      if (other.cooldown > 0.4 || other.dancing) score -= 1.13;
      if (revenge) score -= 1.52;
      if (d < 2.58 && sameHeight && p.cooldown < 0.18) score -= 3.9;
    }
    if (mind.target === other.id) score -= 1.42;
    if (score < best) {
      best = score;
      target = other;
      aim = q;
      gap = d;
      upstairs = high;
    }
  }
  mind.target = target?.id ?? -1;

  const rage =
    p.charge >= 100 &&
    (nearest < 5.9 || (gap < 6.2 && deck === upstairs) || critical);
  const lethal = !!target && target.hp <= 18;
  const bite =
    !!target &&
    gap < (p.fury > 0 || rage ? 2.88 : 2.55) &&
    Math.abs(target.pos.y - pos.y) < 0.96 &&
    target.invulnerable <= 0.079 &&
    target.bubble <= 0.079 &&
    p.cooldown < 0.065;
  if (
    p.dancing > 0 &&
    !danger &&
    !rage &&
    p.dancing < 1.99 &&
    (nearest > 3.32 || (p.dancing > 1.76 && nearest > 1.74))
  )
    return center;

  let upstairsGoal: Shelter | undefined;
  let to = aim,
    onTop = upstairs,
    dodging = false,
    gathering = false;
  // Don't waste a lunge on a shield. Dodge off the line of an incoming
  // attack, then commit briefly so a new steering decision can't undo it.
  if (
    threat &&
    !danger &&
    !(lethal && bite) &&
    mind.dodgeUntil < m.time &&
    m.random() < 0.78
  ) {
    const dx = (threat.x - at.x) / (dangerGap || 1),
      dz = (threat.z - at.z) / (dangerGap || 1);
    const side = (at.x - safe.x) * dz - (at.z - safe.z) * dx;
    if (Math.abs(side) > 0.84) mind.side = side > 0 ? -1 : 1;
    mind.dodge = {
      x: at.x + mind.side * dz * 3.4 - dx * 1.3,
      z: at.z - mind.side * dx * 3.4 - dz * 1.3,
    };
    mind.dodgeUntil = m.time + 0.29;
  }
  if (danger && (!bite || edge < -0.33 || critical)) {
    to = safe;
    onTop = deck && !m.flight;
  } else if (!danger && mind.dodgeUntil > m.time && !rage) {
    to = mind.dodge;
    onTop = deck;
    dodging = true;
  } else {
    if (target) {
      // Lead by a fraction of a stride. Sharp turns still beat the prediction.
      const velocity = worldToTrack(m, target.velocity);
      const lead = Math.min(0.11 + style * 0.037, gap * 0.047);
      to = {
        x: aim.x + limit(velocity.x * lead, 1.3),
        z: aim.z + limit(velocity.z * lead, 1.3),
      };
      if (
        !danger &&
        gap < 3.65 &&
        p.cooldown > 0.36 &&
        !p.bite &&
        deck === upstairs
      ) {
        const dx = (aim.x - at.x) / (gap || 1),
          dz = (aim.z - at.z) / (gap || 1);
        to = {
          x: at.x - 1.6 * dx + mind.side * dz * 1.86,
          z: at.z - 1.6 * dz - mind.side * dx * 1.86,
        };
      }
    } else {
      to = safe;
      onTop = deck && !m.flight;
    }

    if (!danger && !bite && (nearest > 2.82 || p.cooldown > 0.34)) {
      let utility = 0;
      const consider = (
        item: Point & { wait: number; house?: Shelter },
        value: number,
      ) => {
        if (
          item.wait > 0 ||
          value <= 0 ||
          (mind.cat && covers(mind.cat.house, item))
        )
          return;
        const range =
          value +
          (item.house && gap > 14
            ? covers(item.house, pos, 1.35)
              ? 14
              : 6
            : 0);
        if (
          Math.abs(item.x - pos.x) > range ||
          Math.abs(item.z - pos.z) > range
        )
          return;
        const q = worldToTrack(m, item),
          d = distance(q, at);
        if (distance(q, safe) > radius - 0.84 - d * 0.1) return;
        const high = Math.abs(q.z) < halfWidth && deckY(q.x) > 0;
        if (high !== deck) return;
        const score = range - d;
        if (score > utility) {
          utility = score;
          gathering = true;
          upstairsGoal =
            !roof && item.house?.loft
              ? routes.houses[shelters(m.region).indexOf(item.house)]
              : undefined;
          to = q;
          onTop = high;
        }
      };
      const heal = p.hp < 42 ? 10.3 : p.hp < 76 ? 6.6 : p.hp < 91 ? 3.3 : 0;
      const treat = Math.max(
        heal * (m.event === 3 ? 1.26 : 1),
        p.charge < 100 && !p.fury ? 2.8 : 0,
        p.stamina < 35 ? 4.4 : 0,
      );
      if (!roof && treat > 0)
        for (const item of m.snacks)
          consider(item, item.golden ? treat * 1.28 : treat);
      for (const item of m.terrain.gifts) {
        // Stairs only reach the gallery. A roof cache is a destination
        // exclusively for a rival already on that particular roof.
        if (roof !== !!item.roof) continue;
        if (roof && (!item.house || !covers(item.house, pos))) continue;
        const { key } = prizes[item.kind];
        const medicine = key === "aid";
        if (medicine && p.hp >= 100) continue;
        const fresh = medicine
          ? p.hp > 90
          : key === "charge"
            ? p.charge >= 100
            : p[key] > 4;
        const buff = fresh ? 1.4 : scavenger ? 8.7 : 5.7;
        consider(item, Math.max(buff, heal * (medicine ? 1.55 : 0.74)));
      }
    }

    if (
      !gathering &&
      !danger &&
      nearest > 6.25 &&
      p.charge < 100 &&
      !p.fury &&
      !p.inAir &&
      !p.bite &&
      m.time >= mind.danceAfter &&
      edge > 3.5 &&
      m.random() < (m.event === 1 ? 0.59 : dancer ? 0.19 : 0.033)
    ) {
      mind.danceAfter = m.time + 6 + (p.id % 3);
      return { x: 0, z: 0, dance: true };
    }
  }

  if (
    !danger &&
    !gathering &&
    !dodging &&
    target &&
    distance(to, safe) > radius - 0.24 &&
    !bite
  ) {
    const scale = Math.max(0, radius - 0.94) / (distance(to, safe) || 1);
    to = {
      x: safe.x + (to.x - safe.x) * scale,
      z: safe.z + (to.z - safe.z) * scale,
    };
  }
  if (
    m.region === 0 &&
    m.flight &&
    !danger &&
    !target &&
    !gathering &&
    !dodging &&
    !deck &&
    !roof &&
    radius > 34
  ) {
    // Loot in the landing sector first. Scouts change villages more often.
    // Avoid long cross-map chases when a dog disappears behind cover.
    const sector = worldToTrack(m, m.flight.seats[p.id].target);
    if (
      mind.hideout &&
      (distance(mind.hideout, safe) > radius - 6 ||
        m.time > (mind.searchUntil ?? 0) ||
        (mind.restUntil !== undefined && m.time > mind.restUntil))
    ) {
      mind.visited = mind.landmark;
      mind.hideout = undefined;
      mind.restUntil = undefined;
    }
    if (!mind.hideout) {
      let bestSite = Infinity;
      const homeTime = m.time < 46;
      for (const h of routes.houses) {
        if (
          distance(h, safe) > radius - 8 ||
          h === mind.visited ||
          h === avoidedHouse
        )
          continue;
        const prior = distance(at, h);
        const score =
          prior * (homeTime ? 0.4 : 1) +
          (homeTime ? distance(h, sector) : 0) +
          (mind.visited && distance(mind.visited, h) < 35 && !homeTime
            ? 35
            : 0) +
          m.random() * 14;
        if (score >= bestSite) continue;
        bestSite = score;
        mind.landmark = h;
        mind.hideout = h.loft
          ? houseWorld(h, h.loft.prize.x, h.loft.prize.z)
          : houseWorld(h, mind.side * h.width * 0.265, -0.06);
        mind.searchUntil = m.time + prior / 3 + 22;
      }
    }
    if (mind.hideout) {
      if (mind.landmark?.loft) upstairsGoal = mind.landmark;
      if (
        distance(mind.hideout, at) < 1.17 &&
        !mind.restUntil &&
        (!upstairsGoal || pos.y > upstairsGoal.y + upstairsGoal.loft!.height)
      ) {
        mind.restUntil =
          m.time + (style === 3 ? 19 : hunter ? 3 : 8) + m.random() * 6;
        mind.searchUntil = mind.restUntil + 1;
      }
      to = mind.hideout;
      onTop = false;
    }
  } else if (
    m.flight &&
    m.region !== 0 &&
    !danger &&
    !bite &&
    !dodging &&
    !gathering &&
    !deck &&
    !roof &&
    (gap > 9 || !target) &&
    (m.time < 11 + (p.id % 7) || (style === 3 && m.time < 62))
  ) {
    if (!mind.hideout || distance(mind.hideout, safe) > radius - 3.5) {
      let closest = Infinity;
      mind.hideout = undefined;
      for (const h of routes.houses) {
        if (h === avoidedHouse) continue;
        const spot = houseWorld(h, mind.side * h.width * 0.29, -0.68);
        const dist = distance(at, spot);
        if (distance(spot, safe) < radius - 3.5 && dist < closest) {
          mind.hideout = spot;
          closest = dist;
        }
      }
    }
    if (mind.hideout) {
      to = mind.hideout;
      onTop = false;
    }
  }
  const room =
    !roof && m.region === 0
      ? routes.houses.find((h) => h.loft && covers(h, at, -0.6))
      : undefined;
  if (
    room &&
    !gathering &&
    target &&
    !danger &&
    !dodging &&
    covers(room, aim) &&
    target.pos.y > room.y + room.loft!.height
  )
    upstairsGoal = room;
  const indoor =
    room && !bite && !dodging
      ? roomWaypoint(room, at, pos.y, to, room === upstairsGoal)
      : undefined;
  // The shared shortest path can run straight back through both doors.
  // Once outside, round the corner before resuming the original route.
  let detour: Point | undefined;
  if (avoidedHouse && !bite && !danger && !deck) {
    const here = houseLocal(avoidedHouse, at);
    const gap = Math.abs(here.z) - avoidedHouse.depth / 2;
    if (gap > 0 && gap < 5 && Math.abs(here.x) < avoidedHouse.width / 2 + 1) {
      const goal = houseLocal(avoidedHouse, to);
      if (Math.sign(here.z) * goal.z < avoidedHouse.depth / 2) {
        const side = Math.sign(Math.abs(here.x) > 1 ? here.x : goal.x || 1);
        detour = houseWorld(
          avoidedHouse,
          side * (avoidedHouse.width / 2 + 2.25),
          Math.sign(here.z) * (avoidedHouse.depth / 2 + 2.3),
        );
      }
    }
  }
  // On the roof the walls are below our paws. Walk off towards safety.
  const next = roof
    ? gathering || gap < 3
      ? to
      : safe
    : (detour ??
      indoor ??
      waypoint(
        routes,
        mind,
        at,
        deck,
        upstairsGoal && !room ? upstairsGoal : to,
        onTop,
      ));
  const dx = next.x - at.x,
    dz = next.z - at.z,
    d = Math.hypot(dx, dz);
  const line = fromLocal(m.region, dx / (d || 1), dz / (d || 1));
  if (m.region === 0 && d > 0.1) {
    const scale = Math.min(1, 4.7 / d);
    const tree = firstTree(
      m.region,
      pos,
      { x: pos.x + line.x * scale, z: pos.z + line.z * scale },
      0.9,
    );
    if (tree) {
      const vx = tree.x - pos.x,
        vz = tree.z - pos.z;
      const sign = vx * line.z - vz * line.x > 0 ? 1 : -1;
      const forwardX = line.x;
      line.x = vx - (sign * (tree.r + 1.55) * line.z) / d;
      line.z = vz + (sign * (tree.r + 1.55) * forwardX) / d;
      const k = d / Math.max(0.1, Math.hypot(line.x, line.z));
      line.x *= k;
      line.z *= k;
    }
  }
  const facing = line.x * Math.sin(p.facing) + line.z * Math.cos(p.facing);
  const pace = dodging || danger ? 0.96 : hunter ? 0.86 : dancer ? 0.73 : 0.79;
  // Brake for corners and pickups. Rapier supplies acceleration and turn limits.
  const speed =
    d < 0.16
      ? 0
      : Math.min(pace, 0.32 + d * 0.31) *
        (indoor && p.zoom ? 0.67 : 1) *
        (facing < -0.34 && !bite ? 0.56 : 1);
  const attack = bite && !dodging && (edge > -0.7 || gap < 1.84);
  const chargeLane =
    gap > 3.6 &&
    gap < 7.3 &&
    !!target &&
    target.bubble <= 0 &&
    target.invulnerable < 0.2 &&
    !gathering &&
    deck === upstairs &&
    p.cooldown < 0.3;
  const sprint =
    !attack &&
    !p.exhausted &&
    d > 3.06 &&
    facing > 0.46 &&
    ((danger && d > 4.4) ||
      (dodging && edge > 3.8) ||
      (chargeLane && (p.sprinting || m.random() < (hunter ? 0.48 : 0.29))) ||
      (!indoor &&
        !deck &&
        d > (p.sprinting ? 6 : 11) &&
        (p.endless > 0 || p.stamina > (p.sprinting ? 25 : 65))));
  const jump =
    !sprint &&
    !attack &&
    !p.jumpTimer &&
    !p.inAir &&
    !deck &&
    dodging &&
    m.random() < 0.24;
  return {
    x: line.x * speed,
    z: line.z * speed,
    bite: attack,
    rage,
    sprint,
    jump,
  };
}
