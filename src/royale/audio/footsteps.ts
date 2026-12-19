import type { Dog } from "../dog";
import type { Match } from "../match";
import type { Motion } from "../motion";
import { obstructed } from "../shelters";
import { Rotation } from "./direction";
import { paws } from "./paws";
import { pawSurface, type Surface } from "./surface";

type Group = keyof typeof paws;
type Emit = (
  take: readonly [number, number],
  gain: number,
  pan: number,
  rate: number,
  delay: number,
  muffled: boolean,
  voice: boolean,
  group: Group,
) => void;

type Listener = { elements: readonly number[] };
type Feet = Pick<Dog, "paws" | "pawStrikes">;
const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const clamp = (n: number) => Math.min(1, Math.max(0, n));

// Read the world matrices after the pose and camera have both been drawn.
// The audio clock only separates strikes that arrived on the same frame.
export class Footsteps {
  private takes = new Rotation<readonly [number, number]>();
  private wet = false;
  private splash = 0;
  private falls: { time: number; speed: number }[] = [];
  private exertion = 0;
  private breathing = 0;
  private buckle = 0;
  private skid = 0;
  private pace = 0;

  constructor(private emit: Emit) {}

  reset() {
    this.falls.length = 0;
    this.wet = false;
    this.splash = 0;
    this.exertion = this.breathing = this.buckle = this.skid = this.pace = 0;
  }

  private play(
    group: Group,
    gain: number,
    pan: number,
    rate = 1,
    delay = 0,
    muffled = false,
  ) {
    if (gain < 0.004) return;
    this.emit(
      this.takes.pick(paws[group]),
      gain,
      pan,
      rate * random(0.96, 1.04),
      delay,
      muffled,
      group === "pant" || group === "breath",
      group,
    );
  }

  push(surface: Surface, gain: number, pan: number, muffled = false) {
    if (gain < 0.03) return;
    this.play(surface, 0.22 * gain, pan - 0.04, 1.03, 0, muffled);
    this.play("push", 0.137 * gain, pan, 1.11, 0.018, muffled);
    this.play(surface, 0.145 * gain, pan + 0.04, 1.08, 0.043, muffled);
    this.play("tag", 0.041 * gain, pan, 1, 0.086, muffled);
  }

  private land(
    surface: Surface,
    speed: number,
    gain: number,
    pan: number,
    muffled: boolean,
  ) {
    // Front paws catch the chest first. The hips settle on the next beat.
    const weight = clamp((speed - 1.6) / 6.7);
    this.play(
      "land",
      gain * (0.112 + 0.207 * weight),
      pan,
      1.18 - 0.19 * weight,
      0,
      muffled,
    );
    this.play(
      surface,
      gain * (0.131 + 0.14 * weight),
      pan - 0.055,
      1,
      0.008,
      muffled,
    );
    this.play(
      surface,
      gain * (0.106 + 0.088 * weight),
      pan + 0.052,
      1.12,
      0.068,
      muffled,
    );
    if (weight > 0.42)
      this.play("tag", gain * 0.041 * weight, pan, 1.04, 0.082, muffled);
  }

  private breathe(dt: number, speed: number, quiet: boolean) {
    // Build up over several strides and let the dog catch its breath at rest.
    const load = clamp((speed - 2.8) / 8);
    this.exertion +=
      (load - this.exertion) *
      (1 - Math.exp(-dt * (load > this.exertion ? 1.18 : 0.45)));
    this.breathing -= dt;
    if (quiet || this.exertion < 0.24 || this.breathing > 0) return;
    const fast = this.exertion > 0.56;
    this.play(
      fast ? "pant" : "breath",
      0.035 + 0.085 * this.exertion,
      0,
      0.99 + 0.108 * this.exertion,
    );
    this.breathing = random(0.72, 0.86) - 0.35 * this.exertion;
  }

  update(
    m: Match,
    motion: Motion,
    rigs: readonly Feet[],
    camera: Listener,
    dt: number,
  ) {
    const listener = motion.dogs[0].at;
    const onDeck = m.flight?.player.onDeck;
    const right = camera.elements;
    this.buckle -= dt;
    this.skid -= dt;
    this.splash -= dt;
    for (const p of m.pups) {
      const i = p.id,
        { at, pose } = motion.dogs[i];
      const aboard = m.flight?.seats[i].onDeck;
      const fall = (this.falls[i] ??= { time: 0, speed: 0 });
      if (
        !p.alive ||
        p.tumble ||
        pose.activeRecovery ||
        pose.limp ||
        pose.dance
      ) {
        fall.time = fall.speed = 0;
        if (!i) {
          this.pace = 0;
          this.breathe(dt, 0, true);
        }
        continue;
      }
      const inAir = pose.airborne || (p.descending && !aboard);
      const vertical = pose.verticalSpeed ?? 0;
      if (inAir) {
        fall.time += dt;
        // Only the final descent matters after the canopy has slowed the fall.
        fall.speed = Math.max(0, -vertical);
      }
      const landing =
        !inAir && fall.time > 0.095 && fall.speed > 1.6 ? fall.speed : 0;
      if (!inAir) fall.time = fall.speed = 0;
      const speed = pose.speed;
      const mask = rigs[i].pawStrikes;
      const scuff =
        !i &&
        !inAir &&
        !aboard &&
        !pose.bite &&
        this.skid <= 0 &&
        ((speed > 4.3 && Math.abs(pose.turn) > 6.5) ||
          (this.pace > 3.7 && this.pace - speed > dt * 30));
      if (!i) {
        this.pace = inAir || pose.bite ? 0 : speed;
        this.breathe(
          dt,
          aboard || inAir ? 0 : speed,
          !!(pose.bite || aboard || p.descending),
        );
      }
      if (!landing && !scuff && (!mask || inAir)) continue;
      const dx = at.x - listener.x,
        dz = at.z - listener.z;
      const distance = Math.hypot(dx, dz, at.y - listener.y);
      if (
        i &&
        (distance > 10 || aboard !== onDeck || (m.player.descending && !onDeck))
      )
        continue;
      const muffled = !!i && !aboard && obstructed(m.region, listener, at);
      const gain = i
        ? 0.38 * (1 - distance / 10) ** 2 * (muffled ? 0.23 : 1)
        : 1;
      if (gain < 0.03) continue;
      const pan = (dx * right[0] + dz * right[2]) / Math.max(distance, 2);
      const floor = () =>
        aboard
          ? "metal"
          : pawSurface(
              m.region,
              at.x,
              at.y - 0.52 - (pose.clearance ?? 0),
              at.z,
              m.terrain.pools,
            );
      if (!i && (m.region === 1 || m.region === 4)) {
        const wet = floor() === "water";
        if (wet && (!this.wet || landing) && this.splash <= 0) {
          this.play("wade", 0.135 + 0.103 * clamp((speed + landing) / 10), pan);
          this.splash = 0.38;
        }
        this.wet = wet;
      }
      if (landing) this.land(floor(), landing, gain, pan, muffled);
      if (inAir || landing) continue;
      if (scuff) {
        this.play("push", 0.081, pan, 0.9);
        this.play(floor(), 0.122, pan, 0.93, 0.025);
        this.skid = 0.35;
      }
      if (!mask) continue;
      const effort = clamp(speed / 10);
      let gap = 0;
      for (let leg = 0; leg < 4; leg++) {
        if (!(mask & (1 << leg))) continue;
        // The paw bone origin sits 94 mm above its pad.
        const foot = rigs[i].paws[leg].matrixWorld.elements;
        const surface = aboard
          ? "metal"
          : pawSurface(
              m.region,
              foot[12],
              foot[13] - 0.094,
              foot[14],
              m.terrain.pools,
            );
        const hind = leg >= 2;
        const weight =
          (hind ? 0.71 : 1) * random(0.88, 1.1) * (aboard ? 0.69 : 1);
        const side = leg % 2 ? 1 : -1;
        this.play(
          surface,
          gain * weight * (0.106 + 0.079 * effort),
          pan + side * 0.075,
          (hind ? 1.14 : 1.04) + 0.06 * effort,
          gap,
          muffled,
        );
        gap += random(0.012, 0.024);
      }
      if (!i && this.buckle <= 0 && speed > 4 && !aboard) {
        this.play("tag", random(0.016, 0.029) * effort, 0, 1.03, 0.046);
        this.buckle = random(0.74, 1.82);
      }
    }
  }
}
