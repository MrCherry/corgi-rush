import {
  Euler,
  MathUtils,
  Quaternion,
  Vector3,
  type Bone,
  type Group,
} from "three";
import type { DogPose } from "./dog.ts";

const { sin, cos, min, max, PI } = Math;
const { damp, lerp, clamp, smoothstep } = MathUtils;

interface Movement {
  run: number;
  fast: number;
  gait: number;
  bank: number;
  groove: number;
  beat: number;
  shimmy: number;
  upright: number;
  flying: number;
  launch: number;
  landing: number;
  snarl: number;
  limp: number;
}

// Radius of the groom below each link, including the longer underside fringe.
const plume = [0.105, 0.135, 0.16, 0.164, 0.146, 0.095, 0.064];

export function tailMotion(
  root: Group,
  bones: Record<string, Bone>,
  id: number,
) {
  const links = plume.map((radius, i) => ({
    joint: bones["tail" + i],
    radius,
    yaw: 0,
    pitch: 0,
    yawRate: 0,
    pitchRate: 0,
    curl: 0,
  }));
  const length = links[1].joint.position.length();
  const seed = id * 2.39996;
  const tempo = 1 + 0.147 * sin(seed * 0.61);
  const carriage = 0.132 * sin(seed * 1.23);
  const sweep = 1 + 0.17 * cos(seed * 1.73);
  const offset = sin(seed) * 0.12;
  const pelvis = new Quaternion(),
    parent = new Quaternion();
  const rotation = new Quaternion(),
    correct = new Quaternion();
  const angles = new Euler(0, 0, 0, "YXZ");
  const point = new Vector3(),
    direction = new Vector3(),
    slide = new Vector3();
  let phase = seed,
    interest = 0,
    ready = false;
  return (state: DogPose, m: Movement) => {
    const { dt, time, groundHeight, suspension = 0 } = state;
    const {
      run,
      fast,
      gait,
      bank,
      groove,
      beat,
      shimmy,
      upright,
      flying,
      launch,
      landing,
      snarl,
      limp,
    } = m;
    const clock = time * tempo + seed;
    const burst = smoothstep(
      sin(1.38 * clock) + 0.36 * cos(3.13 * clock),
      -0.5,
      0.83,
    );
    const alert = state.attentive ? 0.81 + 0.19 * burst : 0.12 + 0.71 * burst;
    interest = damp(interest, max(groove, alert, 0.57 * run), 5, dt);
    const sprint = fast * run;
    const eager = interest * (1 - 0.72 * sprint) * (1 - flying) * (1 - limp);
    const wag = (0.092 + 0.49 * eager) * (1 - 0.83 * snarl) * (1 - limp);
    const hz = tempo * (0.83 + 1.24 * eager + 0.13 * sin(2.07 * clock));
    const flap = sin(clock * 21) * (0.048 + 0.077 * suspension);
    const wind = flying * (0.65 - 0.97 * suspension + flap);
    const tilt =
      -0.38 +
      0.72 * eager +
      carriage +
      0.31 * sprint +
      0.11 * run +
      0.29 * snarl +
      0.64 * upright +
      wind -
      0.24 * launch -
      0.31 * landing;
    const curled = 0.86 * eager + 0.18 * sprint + 0.19 * snarl;
    // The muscles drive the base. Each successive link follows the motion
    // of the previous one with less stiffness, carrying the wave to the tip.
    for (let i = 0; i < links.length; i++) {
      const t = i / (links.length - 1);
      links[i].curl =
        (1 - limp) *
        (tilt +
          (-0.44 + 1.08 * curled + 0.22 * sprint) * smoothstep(t, 0, 0.88) +
          (0.57 + 0.22 * eager) * t ** 3 +
          flying * t * (0.22 + 1.9 * flap));
    }
    const duration = clamp(dt, 0, 0.1);
    const steps = max(1, Math.ceil(duration * 240)),
      h = duration / steps;
    for (let k = 0; k < steps; k++) {
      phase = (phase + h * 2 * PI * hz) % (2 * PI);
      const rhythm = lerp(
        sin(phase) + 0.064 * sin(2 * phase + seed),
        sin(PI * (beat - 2 * (duration - h * k)) + 0.78) - 0.44 * shimmy,
        groove,
      );
      const drive =
        sweep * wag * rhythm +
        offset * (1 - sprint) -
        0.34 * bank +
        0.11 * gait * run +
        0.11 * flying * sin(11 * clock);
      const bob =
        wag * 0.11 * cos(2 * phase) + groove * 0.1 * cos(2 * PI * beat);
      for (let i = 0; i < links.length; i++) {
        const link = links[i],
          prev = links[i - 1];
        const omega = (69 - 4.9 * i) * (1 - 0.33 * limp);
        const yaw = prev
          ? prev.yaw * (1.072 - 0.07 * limp)
          : drive * (1 - limp);
        const pitch = prev
          ? prev.pitch + (link.curl - prev.curl)
          : link.curl + bob;
        if (!ready) {
          link.yaw = yaw;
          link.pitch = pitch;
        }
        link.yawRate +=
          h * omega * (omega * (yaw - link.yaw) - 1.53 * link.yawRate);
        link.pitchRate +=
          h * omega * (omega * (pitch - link.pitch) - 1.57 * link.pitchRate);
        link.yaw = clamp(link.yaw + h * link.yawRate, -1.42, 1.42);
        link.pitch = clamp(link.pitch + h * link.pitchRate, -1.12, 1.94);
      }
      ready = true;
    }

    // Work in the pelvis frame even during spins and physics-driven rolls.
    // Reconstruct local joint rotations from the final tangents so no link
    // can stretch. Contact redirects the chain along the ground.
    pelvis.copy(root.quaternion).multiply(bones.body.quaternion);
    point
      .copy(bones.hip.position)
      .applyQuaternion(pelvis)
      .add(direction.copy(bones.body.position).applyQuaternion(root.quaternion))
      .add(root.position);
    pelvis.multiply(bones.hip.quaternion);
    point.add(direction.copy(links[0].joint.position).applyQuaternion(pelvis));
    parent.copy(pelvis);
    const floor =
      root.position.y - (state.clearance ?? (state.airborne ? 1 : 0));
    for (let i = 0; i < links.length; i++) {
      const { joint, yaw, pitch, radius } = links[i];
      rotation
        .copy(pelvis)
        .multiply(correct.setFromEuler(angles.set(pitch, yaw, -yaw * 0.13)));
      direction.set(0, 0, -1).applyQuaternion(rotation);
      if (limp) {
        slide.copy(direction);
        slide.y -= limp * (0.09 + 0.088 * i);
        slide.normalize();
        rotation.premultiply(correct.setFromUnitVectors(direction, slide));
        direction.copy(slide);
      }
      const dx = point.x + length * direction.x,
        dz = point.z + length * direction.z;
      const ground = groundHeight
        ? groundHeight(dx, dz, root.position.y + 0.36)
        : floor;
      const low = (ground + radius - point.y) / length;
      if (direction.y < low) {
        const y = min(0.94, low);
        slide.set(direction.x, 0, direction.z);
        if (slide.lengthSq() < 0.000001) slide.z = -1;
        slide.setLength(Math.sqrt(1 - y * y)).y = y;
        rotation.premultiply(correct.setFromUnitVectors(direction, slide));
        direction.copy(slide);
      }
      point.addScaledVector(direction, length);
      joint.quaternion.copy(parent).invert().multiply(rotation);
      parent.copy(rotation);
    }
  };
}
