import { Vector3, Quaternion, MathUtils } from "three";
import { biteDuration } from "./fangs";
import { step } from "./physics";
import type { Airlift } from "./drop";
import type { Match, Pup } from "./match";
import type { Tumble } from "./physics";
import type { DogPose } from "./dog";

type Parts = ReturnType<Tumble["pose"]>;
const { lerp } = MathUtils;
const q = new Quaternion(),
  end = new Quaternion();
const shortest = (a: number, b: number) =>
  Math.atan2(Math.sin(b - a), Math.cos(b - a));
export function steer(a: number, b: number, dt: number) {
  const turn = shortest(a, b);
  return (
    a +
    Math.sign(turn) *
      Math.min(14 * dt, Math.abs(turn) * (1 - Math.exp(-dt * 20)))
  );
}

class Snapshot {
  at = new Vector3();
  row = 0;
  heading = 0;
  speed = 0;
  verticalSpeed = 0;
  clearance = 0;
  bite = 0;
  sore = 0;
  brace = 0;
  turn = 0;
  dance = 0;
  limp = 0;
  parts?: Parts;
  read(p: Pup, flight?: Airlift) {
    const seat = flight?.seats[p.id];
    this.row = seat?.row ?? 0;
    this.at.copy(flight && seat?.onDeck ? flight.getDeckPosition(seat) : p.pos);

    const v = p.velocity;
    this.heading = p.facing;
    this.verticalSpeed = v.y;
    this.clearance = this.at.y - p.floor - 0.52;
    this.limp = p.tumble?.blend ?? 0;
    this.speed =
      Math.min(12, Math.hypot(v.x, v.z)) *
      (1 - MathUtils.smoothstep(this.limp, 0, 1));
    this.bite = p.bite / biteDuration;
    this.sore = p.sore;
    this.brace = p.balance.lean;
    this.turn = p.spin;
    this.dance = p.dancing;
    this.parts = p.tumble?.pose();
  }
}
class DogMotion {
  private before = new Snapshot();
  private after = new Snapshot();
  private joints: Parts = [];
  private contact?: number;
  private hurtStamp = -10;
  private hurtTicks = Infinity;
  private impulse = { x: 0, z: 0, age: 0 };
  at = new Vector3();
  heading = 0;
  pose: DogPose = {
    time: 0,
    dt: 0,
    bite: 0,
    turn: 0,
    limp: 0,
    dance: 0,
    angry: false,
    speed: 0,
    airborne: false,
  };
  capture(p: Pup, reset: boolean, flight?: Airlift, attacker?: Pup) {
    const prev = this.before;
    this.before = this.after;
    this.after = prev;
    this.after.read(p, flight);
    if (reset) this.before.read(p, flight);

    // A hit cancels the gameplay timer instantly. Hand the actual pose
    // to the ragdoll instead of fast-forwarding a whole bite in one tick.
    if (!reset && p.tumble && this.after.limp < 1 && !p.bite)
      this.after.bite = this.before.bite;
    // Sample the first connection even at low frame rates and during the
    // slow-motion finish, when physics still advances but match.time stops.
    if (reset || !p.connected || !p.bite) this.contact = undefined;
    if (p.connected && p.bite) this.contact ??= this.after.bite;

    // A hard landing also updates lastHurt, but has no sideways impulse.
    if (reset || p.sore > 0) this.hurtTicks = Infinity;
    else if (p.lastHurt > this.hurtStamp) {
      this.hurtTicks = 0;
      // Remember the launch direction in the victim's local frame once.
      // A cat has no pup ID, so use its knockback velocity instead.
      const source = attacker?.pos;
      const x = source ? this.after.at.x - source.x : p.velocity.x;
      const z = source ? this.after.at.z - source.z : p.velocity.z;
      const angle = x || z ? Math.atan2(x, z) - p.facing : Math.PI;
      this.impulse.x = Math.sin(angle);
      this.impulse.z = Math.cos(angle);
    } else this.hurtTicks++;
    this.hurtStamp = p.lastHurt;
  }
  sample(p: Pup, t: number, deckSpeed?: number) {
    const a = this.before,
      b = this.after,
      pose = this.pose;
    this.at.lerpVectors(a.at, b.at, t);
    this.heading = a.heading + shortest(a.heading, b.heading) * t;
    pose.verticalSpeed = lerp(a.verticalSpeed, b.verticalSpeed, t);
    pose.clearance = lerp(a.clearance, b.clearance, t);
    pose.activeRecovery = !!(a.parts || b.parts);
    pose.speed = lerp(a.speed, b.speed, t);
    pose.brace = lerp(a.brace, b.brace, t);
    pose.turn = lerp(a.turn, b.turn, t);
    // Start at the loaded pose. Interpolating up from zero would play
    // the whole recovery backwards on the first frame after impact.
    pose.sore = !b.sore || b.sore > a.sore ? b.sore : lerp(a.sore, b.sore, t);
    // The top of the bite counter is the resting pose, never lerp through a full bite on its first tick.
    pose.bite =
      b.bite > a.bite || (!b.bite && a.bite > step / biteDuration)
        ? b.bite
        : lerp(a.bite, b.bite, t);
    pose.biteContact =
      this.contact === undefined
        ? undefined
        : Math.max(0, (this.contact - pose.bite) * biteDuration);
    const age = (this.hurtTicks - 1 + t) * step;
    this.impulse.age = age;
    pose.hit = age >= 0 && age < 0.32 ? this.impulse : undefined;
    pose.dance = b.dance ? lerp(a.dance, b.dance, t) : 0;
    pose.angry = p.fury > 0 || p.bite > 0;
    pose.limp = lerp(a.limp, b.limp, t);
    // Keep the landing cue on the same interpolated tick as the feet.
    // Climbing a steep ramp can be as fast vertically as taking off.
    pose.airborne =
      pose.limp < 0.5 &&
      (pose.clearance > 0.115 || p.launching || p.descending);
    pose.rampDistance =
      deckSpeed === undefined ? undefined : lerp(a.row, b.row, t);
    if (deckSpeed !== undefined) {
      pose.airborne = false;
      pose.speed = deckSpeed;
      pose.clearance = pose.verticalSpeed = 0;
    }
    pose.parts = a.parts ?? b.parts;
    if (!a.parts || !b.parts) return;
    if (!this.joints.length) this.joints = b.parts.map((part) => ({ ...part }));
    for (let i = 0; i < this.joints.length; i++) {
      const left = a.parts[i],
        right = b.parts[i],
        out = this.joints[i];
      q.set(left.qx, left.qy, left.qz, left.qw);
      end.set(right.qx, right.qy, right.qz, right.qw);
      q.slerp(end, t);
      out.x = lerp(left.x, right.x, t);
      out.y = lerp(left.y, right.y, t);
      out.z = lerp(left.z, right.z, t);
      out.qx = q.x;
      out.qy = q.y;
      out.qz = q.z;
      out.qw = q.w;
    }
    pose.parts = this.joints;
  }
}

// Keep exactly one tick of history. Camera, nametags, shadows and meshes all
// sample the same simulation instant even when display and physics rates differ.
export class Motion {
  private previousFlightTime = 0;
  private flightTime = 0;
  dogs: DogMotion[] = [];
  balls: {
    from: Vector3;
    to: Vector3;
    start: Quaternion;
    end: Quaternion;
    at: Vector3;
    q: Quaternion;
  }[] = [];
  capture(m: Match, reset = false) {
    const time = m.flight?.time ?? 0;
    this.previousFlightTime = reset ? time : this.flightTime;
    this.flightTime = time;

    for (const p of m.pups) {
      const dog = (this.dogs[p.id] ??= new DogMotion());
      dog.capture(p, reset, m.flight, m.pups[p.lastAttacker]);
    }
    m.balls.forEach(({ body }, i) => {
      const ball = (this.balls[i] ??= {
        from: new Vector3(),
        to: new Vector3(),
        at: new Vector3(),
        start: new Quaternion(),
        end: new Quaternion(),
        q: new Quaternion(),
      });
      ball.from.copy(ball.to);
      ball.start.copy(ball.end);
      ball.to.copy(body.translation());
      ball.end.copy(body.rotation());
      if (reset) {
        ball.from.copy(ball.to);
        ball.start.copy(ball.end);
      }
    });
  }
  getFlightTime(t: number) {
    return lerp(this.previousFlightTime, this.flightTime, t);
  }
  sample(m: Match, t: number) {
    const clock = this.getFlightTime(t);
    for (const p of m.pups) {
      const seat = m.flight?.seats[p.id];
      const dog = this.dogs[p.id];
      dog.sample(p, t, seat?.onDeck ? seat.walk : undefined);
      dog.pose.pushOff =
        seat?.onDeck && !seat.aboard
          ? Math.max(0, (clock - seat.exited) / seat.windup)
          : 0;
      dog.pose.leapTime =
        seat?.flying && !seat.onDeck
          ? Math.max(0, clock - seat.lifted)
          : undefined;
    }
    for (const b of this.balls) {
      b.at.lerpVectors(b.from, b.to, t);
      b.q.slerpQuaternions(b.start, b.end, t);
    }
  }
}
