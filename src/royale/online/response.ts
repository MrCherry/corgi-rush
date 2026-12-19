import { biteDuration } from "../fangs";
import { steeringStep } from "../locomotion";
import type { Command, Match, Notice } from "../match";
import type { Motion } from "../motion";
import { step } from "../physics";

const biteFlag = 0x40000000;
const biteBytes = 12;
const probeInterval = 60;
const barkWindowMs = 300;
const windup = 0.043;

export function encodeBite(tick: number, bite: number, cooldown: number) {
  const view = new DataView(new ArrayBuffer(biteBytes));
  view.setUint32(0, tick | biteFlag);
  view.setFloat32(4, bite);
  view.setFloat32(8, cooldown);
  return view.buffer;
}

export function isProbe(sequence: number) {
  return sequence % probeInterval === 0;
}

export class GuestResponse {
  private sentAt = 0;
  private pendingSequence = 0;
  private latestReply = -Infinity;
  private latency?: number;
  private confirmedTick = 0;
  private cooldown = 0;
  private bite = 0;
  private predictedAt = -Infinity;
  private startWindow = 0;
  private steering = 0;
  private stride = 0;

  constructor(private match: Match) {}

  record(sequence: number) {
    if (!isProbe(sequence)) return;
    this.sentAt = performance.now();
    this.pendingSequence = sequence;
  }

  ping() {
    if (performance.now() - this.latestReply < 3500) return this.latency;
  }

  receive(data: ArrayBuffer, tick: number) {
    if (data.byteLength !== 4 && data.byteLength !== biteBytes) return false;
    const view = new DataView(data);
    const id = view.getUint32(0);
    if (data.byteLength === 4) {
      if (id && id === this.pendingSequence) {
        this.latestReply = performance.now();
        this.latency = this.latestReply - this.sentAt;
        this.pendingSequence = 0;
      }
      return true;
    }

    if (id >>> 30 !== 1) return false;
    if (this.match.done) return true;
    const confirmed = id ^ biteFlag;
    if (confirmed <= Math.max(tick, this.confirmedTick)) return true;
    const bite = view.getFloat32(4);
    const cooldown = view.getFloat32(8);
    if (!(bite > 0 && bite <= Math.fround(biteDuration))) return true;
    if (!(cooldown > 0 && cooldown <= Math.fround(0.54))) return true;

    this.confirmedTick = confirmed;
    this.cooldown = cooldown;
    this.bite = bite;
    this.reconcile(tick);
    return true;
  }

  reconcile(tick: number) {
    const player = this.match.player;
    if (!player.alive || player.tumble || tick >= this.confirmedTick) return;
    player.bite = this.bite;
    player.cooldown = this.cooldown;
    player.connected = false;
  }

  private canAct() {
    const p = this.match.player;
    if (this.match.done || !p.alive) return false;
    return !p.descending && !p.tumble;
  }

  predict(command: Command, bark: () => void) {
    const p = this.match.player;
    if (!this.canAct()) return;
    if (!p.input.x && !p.input.z) this.startWindow = 0.1;
    p.input = command;
    if (!command.bite || p.cooldown || p.bite) return;

    const now = performance.now();
    if (now - this.predictedAt < barkWindowMs) return;
    this.predictedAt = now;
    bark();
  }

  accept(event: Notice) {
    if (event.kind !== "bite" || event.id !== 0) return true;
    return performance.now() - this.predictedAt >= barkWindowMs;
  }

  preview(motion: Motion, dt: number) {
    if (!this.canAct()) {
      this.startWindow = this.steering = this.stride = 0;
      return;
    }
    const dog = motion.dogs[0];
    const pose = dog.pose;
    const p = this.match.player;
    const age = (performance.now() - this.predictedAt) / 1000;
    if (!pose.bite && p.bite) pose.bite = Math.min(1, p.bite / biteDuration);
    if (age < 0.15) {
      const windupPose = 1 - Math.min(age + step / 2, windup) / biteDuration;
      pose.bite = Math.min(pose.bite || 1, windupPose);
    }
    if (pose.bite) pose.angry = true;

    this.previewStep(dog, dt);
  }

  private previewStep(dog: Motion["dogs"][number], dt: number) {
    const { pose } = dog;
    const p = this.match.player;
    const command = p.input;
    const strength = Math.min(1, Math.hypot(command.x, command.z));
    const grounded = !pose.airborne && !p.bump;
    const walking = grounded && strength > 0.1 && !pose.bite;
    const delta = Math.atan2(command.x, command.z) - dog.heading;
    const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
    const turn = walking ? steeringStep(arc, p.spin, step * 2, strength) : 0;
    const blend = 1 - Math.exp(-dt * 38);
    this.steering += (turn - this.steering) * blend;
    dog.heading += this.steering;

    const starting =
      walking && this.startWindow > 0 && Math.abs(arc) < Math.PI * 0.55;
    this.startWindow = Math.max(0, this.startWindow - dt);
    const lead = starting
      ? Math.min(2.4 * strength, Math.max(0, 3 - pose.speed))
      : 0;
    this.stride += (lead - this.stride) * blend;
    pose.speed += this.stride;
    const advance = this.stride * step;
    dog.at.x += Math.sin(dog.heading) * advance;
    dog.at.z += Math.cos(dog.heading) * advance;
  }
}
