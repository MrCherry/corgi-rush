import { Quaternion, Vector3, MathUtils } from "three";
import type { Contact } from "./fangs";
import R from "@dimforge/rapier3d-compat";
import { groves, rockHull } from "./groves";
import { shelters, ceiling, roofFinish } from "./shelters";
import {
  elevationAt,
  heightField,
  incline,
  below,
  axes,
  deckHeight,
  crest,
  approach,
  halfWidth,
} from "./ground";

export const step = 1 / 60;
export const yaw = (a: number) => ({
  x: 0,
  y: Math.sin(a / 2),
  z: 0,
  w: Math.cos(a / 2),
});
const across = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
const right = { x: 1, y: 0, z: 0 };
const rest = [
  [0, 0.52, 0],
  [0, 0.87, 0.65],
  [0.24, 0.26, 0.44],
  [-0.24, 0.26, 0.44],
  [0.24, 0.26, -0.44],
  [-0.24, 0.26, -0.44],
];
const capsule = (half: number, r: number) =>
  R.ColliderDesc.capsule(half, r).setRotation(across);

export function createWorld(region: number) {
  const world = new R.World({ x: 0, y: -19, z: 0 });
  world.timestep = step;
  world.numSolverIterations = 6;
  const { count, heights, span } = heightField(region);
  world.createCollider(
    R.ColliderDesc.heightfield(
      count,
      count,
      heights,
      { x: span, y: 1, z: span },
      R.HeightFieldFlags.FIX_INTERNAL_EDGES,
    ).setFriction(0.68),
  );
  for (const h of shelters(region)) {
    const house = world.createRigidBody(
      R.RigidBodyDesc.fixed()
        .setTranslation(h.x, h.y, h.z)
        .setRotation(yaw(h.yaw)),
    );
    for (const wall of h.walls) {
      world.createCollider(
        R.ColliderDesc.cuboid(wall.w / 2, (h.height + 1.6) / 2, wall.d / 2)
          .setTranslation(wall.x, (h.height - 1.6) / 2, wall.z)
          .setFriction(0.18),
        house,
      );
    }
    for (const s of [...(h.loft?.solids ?? []), ...h.rooftop]) {
      // A single continuous plane beneath the timber noses avoids tripping
      // the running capsule or ragdoll at each individual riser.
      let shape: R.ColliderDesc;
      if (s.slope) {
        const points: number[] = [];
        for (const x of [-s.w / 2, s.w / 2])
          for (const z of [-s.d / 2, s.d / 2])
            for (const y of [-s.thickness, 0])
              points.push(x, y + z * s.slope, z);
        shape = R.ColliderDesc.convexHull(new Float32Array(points))!;
      } else shape = R.ColliderDesc.cuboid(s.w / 2, s.thickness / 2, s.d / 2);
      world.createCollider(
        shape
          .setTranslation(s.x, s.top - (s.slope ? 0 : s.thickness / 2), s.z)
          .setFriction(
            s.kind === "gallery" || s.kind === "stair" ? 0.63 : 0.16,
          ),
        house,
      );
    }
    const cover = [];
    for (const x of [-h.width / 2, h.width / 2]) {
      for (const z of [-h.depth / 2, 0, h.depth / 2]) {
        cover.push(
          x,
          h.height,
          z,
          x,
          h.height + ceiling + roofFinish(region, h, z),
          z,
        );
      }
    }
    world.createCollider(
      R.ColliderDesc.convexHull(new Float32Array(cover))!.setFriction(0.72),
      house,
    );
  }
  for (const tree of groves(region)) {
    const { x, z, r, height } = tree;
    if (tree.kind === "rock") {
      world.createCollider(
        R.ColliderDesc.convexHull(rockHull(tree))!
          .setTranslation(x, elevationAt(region, x, z), z)
          .setFriction(0.76),
      );
      continue;
    }
    world.createCollider(
      R.ColliderDesc.cylinder(height * 0.34, r)
        .setTranslation(x, elevationAt(region, x, z) + height * 0.34 - 0.25, z)
        .setFriction(0.26),
    );
  }
  const bridge = world.createRigidBody(
    R.RigidBodyDesc.fixed().setRotation(yaw(axes[region])),
  );
  world.createCollider(
    R.ColliderDesc.cuboid(crest, 0.12, halfWidth).setTranslation(
      0,
      deckHeight - 0.12,
      0,
    ),
    bridge,
  );
  const run = approach - crest;
  for (const s of [-1, 1]) {
    const tilt = -s * Math.atan2(deckHeight, run);
    world.createCollider(
      R.ColliderDesc.cuboid(Math.hypot(run, deckHeight) * 0.5, 0.12, halfWidth)
        .setRotation({
          x: 0,
          y: 0,
          z: Math.sin(tilt / 2),
          w: Math.cos(tilt / 2),
        })
        .setTranslation(
          s * (crest + run / 2) + 0.12 * Math.sin(tilt),
          deckHeight / 2 - 0.12 * Math.cos(tilt),
          0,
        ),
      bridge,
    );
    for (const z of [-1.86, 1.86])
      world.createCollider(
        R.ColliderDesc.cylinder(1.48, 0.2).setTranslation(s * 4, 1.48, z),
        bridge,
      );
    const wedge = [];
    for (const z of [-halfWidth + 0.025, halfWidth - 0.025])
      wedge.push(s * 7, 0, z, s * 7, 2.18, z, s * 13.4, 0, z);
    world.createCollider(
      R.ColliderDesc.convexHull(new Float32Array(wedge))!,
      bridge,
    );
  }
  // Populate Rapier's scene queries before adding any dynamic bodies. A
  // first jumper can reach trees before a single simulation tick on land.
  world.step();
  return world;
}

export function runner(
  world: R.World,
  x: number,
  z: number,
  facing: number,
  region: number,
) {
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(x, 0.52 + below(region, x, z, 99), z)
      .setRotation(yaw(facing))
      .lockRotations()
      .setCcdEnabled(true),
  );
  world.createCollider(
    R.ColliderDesc.ball(0.37)
      .setTranslation(0, -0.15, 0)
      .setMass(4)
      .setFriction(0.16),
    body,
  );
  world.createCollider(
    capsule(0.36, 0.38).setTranslation(0, 0.1, 0).setMass(4).setFriction(0.08),
    body,
  );
  return body;
}

export function tennisBall(
  world: R.World,
  x: number,
  z: number,
  region: number,
) {
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(x, 0.43 + below(region, x, z, 99), z)
      .setAngularDamping(0.55)
      .setLinearDamping(0.28)
      .setCcdEnabled(true),
  );
  world.createCollider(
    R.ColliderDesc.ball(0.411)
      .setMass(1.07)
      .setFriction(0.6)
      .setRestitution(0.82),
    body,
  );
  return { body, kicker: -1, flight: 0 };
}

// The chest, skull and upper limbs are separate bodies. Every frame is
// expressed relative to the same shoulder/hip pivots used by the skin.
const { clamp, smoothstep } = MathUtils;
const centerY = 0.52;
const neckPivot = new Vector3(0, 0.18, 0.44);
const skullOffset = new Vector3(0, 0.17, 0.21);
const upAxis = new Vector3(0, 1, 0);

export class Balance {
  private expectedX = 0;
  private expectedZ = 0;
  private rate = 0;
  private planted = false;
  lean = 0;

  brace(v: R.Vector, facing: number, grounded: boolean) {
    if (grounded && this.planted) {
      const sideways =
        (v.x - this.expectedX) * Math.cos(facing) -
        (v.z - this.expectedZ) * Math.sin(facing);
      const shove =
        Math.sign(sideways) * Math.max(0, Math.abs(sideways) - 0.45);
      this.rate += clamp(shove * 1.15, -6, 6);
    }
    this.planted = grounded;

    this.rate = (this.rate - 155 * this.lean * step) / (1 + 16 * step);
    this.lean = clamp(this.lean + this.rate * step, -0.32, 0.32);
    return 1 - Math.abs(this.lean) * 1.6;
  }

  predict(vx: number, vz: number) {
    this.expectedX = vx;
    this.expectedZ = vz;
  }
}

export class Tumble {
  private groups: number[] = [];
  private stagger: boolean;
  private lateral: number;
  links: R.RigidBody[] = [];
  remaining: number;
  private legs: R.RevoluteImpulseJoint[] = [];
  private rightingTime: number;
  private heading: Quaternion;
  private axis = new Vector3();
  private recoveryArc?: Quaternion;
  private twist = new Vector3();
  private turn = new Quaternion();
  private relative = new Quaternion();
  private normal = new Vector3();
  private rotation = new Quaternion();
  private lever = new Vector3();
  private velocity = new Vector3();
  private correction = new Vector3();

  constructor(
    private world: R.World,
    private body: R.RigidBody,
    facing: number,
    dx: number,
    dz: number,
    power: number,
    public duration: number,
    private region: number,
    contact?: Contact,
  ) {
    this.remaining = duration;
    this.rightingTime = Math.min(duration * 0.59, 0.49);
    this.heading = new Quaternion().setFromAxisAngle(upAxis, facing);
    const origin = body.translation(),
      incoming = body.linvel();
    // A glancing bite transfers less energy down the attacking dog's axis.
    // The contact lever determines pitch, side roll and yaw independently.
    const impulse = new Vector3(dx, 0, dz);
    if (contact) impulse.lerp(this.normal.set(contact.dx, 0, contact.dz), 0.26);
    impulse.normalize().multiplyScalar(power);
    this.stagger =
      power <= 6 &&
      origin.y - below(region, origin.x, origin.z, origin.y) < 0.64;
    impulse.y = this.stagger
      ? 0.21 * power +
        0.23 *
          Math.abs(impulse.z * Math.cos(facing) + impulse.x * Math.sin(facing))
      : 2.04 + power * 0.32;
    const arm = contact
      ? new Vector3().subVectors(contact, origin)
      : new Vector3(-dx * 0.32, 0.19, -dz * 0.32);
    arm.y = clamp(arm.y, 0.08, 0.42);
    const spin = new Vector3()
      .crossVectors(arm, impulse)
      .applyQuaternion(this.turn.copy(this.heading).invert());
    const strength = impulse.clone().applyQuaternion(this.turn);
    this.lateral = strength.x;
    spin.x = clamp(
      spin.x * 0.85 + strength.z * (this.stagger ? 0.61 : 0.31),
      -7.2,
      7.2,
    );
    spin.y = clamp(spin.y * 0.95, -4.2, 4.2);
    spin.z = clamp(spin.z * 1.5 - strength.x * 0.46, -12, 12);
    spin.applyQuaternion(this.heading);
    impulse.x += clamp(incoming.x * 0.23, -1.7, 1.7);
    impulse.y += clamp(incoming.y * 0.31, -1.65, 1.4);
    impulse.z += clamp(incoming.z * 0.23, -1.7, 1.7);
    // Rapier can still pair a disabled runner with its own limbs on the impact tick.
    for (let i = 0; i < body.numColliders(); i++) {
      const collider = body.collider(i);
      this.groups.push(collider.collisionGroups());
      collider.setCollisionGroups(0);
    }
    body.setEnabled(false);
    const gravity = body.gravityScale();
    const orientation = this.heading.clone();
    if (this.stagger) {
      const { dx, dz } = incline(region, origin.x, origin.z, origin.y - 0.16);
      this.normal.set(-dx, 1, -dz).normalize();
      orientation.premultiply(
        this.turn.setFromUnitVectors(upAxis, this.normal),
      );
    }
    for (const [i, [x, y, z]] of rest.entries()) {
      const offset = new Vector3(x, y - centerY, z).applyQuaternion(
        orientation,
      );
      // Initial velocities follow the instantaneous rotation at each joint.
      // The heavy skull trails the chest for the first few frames.
      const angular = spin
        .clone()
        .multiplyScalar(i === 1 ? 0.71 : i === 0 ? 1 : 0.86);
      const linear = new Vector3()
        .crossVectors(angular, offset)
        .multiplyScalar(0.69)
        .add(impulse);
      const part = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(
            origin.x + offset.x,
            origin.y + offset.y,
            origin.z + offset.z,
          )
          .setRotation(orientation)
          .setLinvel(linear.x, linear.y, linear.z)
          .setGravityScale(gravity)
          .setAngvel(angular)
          .setLinearDamping(0.72)
          .setAngularDamping(i === 0 ? 1.32 : 1.75)
          .setCcdEnabled(true),
      );
      const shape =
        i === 0
          ? capsule(0.343, 0.326)
          : i === 1
            ? R.ColliderDesc.ball(0.366).setTranslation(0, 0.089, 0.059)
            : this.lowerLeg(i < 4);
      world.createCollider(
        shape
          .setMass(i === 0 ? 5 : i === 1 ? 1.86 : 0.39)
          .setFriction(i >= 2 ? 0.8 : 0.59)
          .setRestitution(i === 0 ? 0.12 : 0.055),
        part,
      );
      this.links.push(part);
      if (!i) continue;
      const joint =
        i === 1
          ? R.JointData.spherical(neckPivot, skullOffset.clone().negate())
          : R.JointData.revolute(
              { x, y: -0.01, z },
              { x: 0, y: 0.25, z: 0 },
              right,
            );
      const constraint = world.createImpulseJoint(
        joint,
        this.links[0],
        part,
        true,
      );
      constraint.setContactsEnabled(false);
      if (i >= 2) {
        const limb = constraint as R.RevoluteImpulseJoint;
        if (i < 4) limb.setLimits(-0.87, 0.69);
        else limb.setLimits(-0.69, 0.87);
        this.legs.push(limb);
      }
    }
  }

  // The paws curl forward at the wrist but back at the hock. Keep the
  // capsule's lower pole under the rendered paw as a dog rolls sideways.
  private lowerLeg(front: boolean) {
    const z = front ? 0.026 : -0.048,
      half = 0.14;
    const angle = Math.atan2(-z, half) * 0.5;
    return R.ColliderDesc.capsule(Math.hypot(half, z), 0.12)
      .setTranslation(0, 0, z)
      .setRotation({ x: Math.sin(angle), y: 0, z: 0, w: Math.cos(angle) });
  }

  extend(seconds: number) {
    const extra = Math.max(0, seconds - this.remaining);
    this.duration += extra;
    this.remaining += extra;
  }
  get blend() {
    return clamp(
      Math.min(
        (this.duration - this.remaining) / 0.093,
        this.remaining / 0.172,
      ),
      0,
      1,
    );
  }
  pose() {
    const origin = this.links[0].translation();
    const inverse = this.turn.copy(this.heading).invert();
    const chest = this.relative
      .copy(this.links[0].rotation())
      .premultiply(inverse)
      .normalize();
    return this.links.map((link, index) => {
      const q = this.rotation
        .copy(link.rotation())
        .premultiply(inverse)
        .normalize();
      const p = this.lever
        .subVectors(link.translation(), origin)
        .applyQuaternion(inverse);
      if (index === 1) {
        // A hard collision may exceed the muscle limit for one solver tick.
        // Project the head onto the same neck pivot, preserving attachment.
        const angle = chest.angleTo(q);
        if (angle > 0.71) {
          const limit = 0.71 + 0.12 * Math.tanh((angle - 0.71) / 0.12);
          q.slerp(chest, 1 - limit / angle);
          p.copy(neckPivot)
            .applyQuaternion(chest)
            .add(this.velocity.copy(skullOffset).applyQuaternion(q));
        }
      } else if (index >= 2) {
        // At high angular speed a contact can compress a pad for one tick.
        // Retract at the shoulder/hip without lifting the whole dog or
        // modifying any solver position. Sample each paw on its own level.
        const front = index < 4;
        const pad = this.velocity
          .set(
            index % 2 ? 0.005 : -0.005,
            front ? -0.139 : -0.122,
            front ? 0.051 : -0.097,
          )
          .applyQuaternion(q)
          .add(p)
          .applyQuaternion(this.heading)
          .add(origin);
        const floor = below(this.region, pad.x, pad.z, pad.y);
        p.y += clamp(floor + 0.085 - pad.y, 0, 0.098);
      }
      return {
        x: p.x,
        y: p.y + centerY,
        z: p.z,
        qx: q.x,
        qy: q.y,
        qz: q.z,
        qw: q.w,
      };
    });
  }

  // A damped cone lets the neck yaw more freely than it twists. Apply
  // angular correction in chest space so these limits rotate with the dog.
  private braceNeck(rise: number) {
    const [chest, head] = this.links;
    const torso = this.rotation.copy(chest.rotation()).normalize();
    const inverse = this.turn.copy(torso).invert();
    const delta = this.relative.copy(head.rotation()).premultiply(inverse);
    const omega = this.twist.subVectors(head.angvel(), chest.angvel());
    omega.applyQuaternion(inverse);
    const angle = this.axis.set(delta.x, delta.y, delta.z);
    const distance = angle.length();
    angle.multiplyScalar(
      distance > 1e-6
        ? (2 *
            Math.atan2(distance, Math.abs(delta.w)) *
            (delta.w < 0 ? -1 : 1)) /
            distance
        : 2,
    );
    const cone = Math.hypot(angle.x / 0.52, angle.y / 0.72, angle.z / 0.39);
    const stop = smoothstep(cone, 0.64, 1.07);
    const spring = 172 + stop * 1320 + rise * 145;
    const damping = 15 + stop * 30 + rise * 11;
    omega
      .addScaledVector(angle, -spring * step)
      .multiplyScalar(1 / (1 + damping * step))
      .clampLength(0, 12);
    head.setAngvel(omega.applyQuaternion(torso).add(chest.angvel()), true);
  }

  private right(rise: number) {
    const chest = this.links[0],
      p = chest.translation(),
      v = chest.linvel();
    const floor = below(this.region, p.x, p.z, p.y - 0.16);
    const { dx, dz } = incline(this.region, p.x, p.z, p.y - 0.16);
    const clear = p.y - floor;
    const supported = 1 - smoothstep(clear, 0.53, 0.85);
    this.normal.set(-dx * supported, 1, -dz * supported).normalize();
    // A stable spring seeks the slope-aligned standing pose. Distribute
    // changes in angular velocity around the chest instead of rotating the
    // torso through its legs and relying on joint correction to catch up.
    const delta = this.turn
      .setFromUnitVectors(upAxis, this.normal)
      .multiply(this.heading)
      .multiply(this.rotation.copy(chest.rotation()).normalize().invert());
    // If already rolling over the back, carry angular momentum around
    // the same arc instead of reversing as the quaternion crosses 180°.
    const axis = this.axis.set(delta.x, delta.y, delta.z);
    const reverse = this.recoveryArc
      ? this.recoveryArc.dot(delta) < 0
      : Math.abs(delta.w) < 0.133 && Math.abs(axis.dot(chest.angvel())) > 2
        ? axis.dot(chest.angvel()) < 0
        : delta.w < 0;
    if (reverse) {
      delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
      axis.negate();
    }
    (this.recoveryArc ??= new Quaternion()).copy(delta);
    const length = axis.length();
    axis.multiplyScalar(
      length > 1e-6 ? (2 * Math.atan2(length, delta.w)) / length : 2,
    );
    const desired = axis.multiplyScalar(15).clampLength(0, 11.8);
    const change = desired
      .sub(chest.angvel())
      .multiplyScalar(rise * 0.54)
      .clampLength(0, 3.8);
    const traction = this.stagger ? this.measureSupport() : supported;
    const brake = traction * rise * 0.108;
    const lift =
      supported * rise * clamp((0.518 - clear) * 12 - v.y + 0.28, -0.43, 0.88);
    this.correction.set(-v.x * brake, lift, -v.z * brake);
    for (const link of this.links) {
      const offset = this.lever.subVectors(link.translation(), p);
      const velocity = this.velocity
        .crossVectors(change, offset)
        .add(link.linvel())
        .add(this.correction);
      link.setLinvel(velocity, true);
      link.setAngvel(this.twist.copy(link.angvel()).add(change), true);
    }
  }

  private measureSupport() {
    let load = 0;
    for (let i = 2; i < this.links.length; i++) {
      const leg = this.links[i];
      const pad = this.lever
        .set(0, -0.14, i < 4 ? 0.052 : -0.096)
        .applyQuaternion(leg.rotation())
        .add(leg.translation());
      const gap = pad.y - 0.12 - below(this.region, pad.x, pad.z, pad.y);
      load += 1 - smoothstep(gap, 0.012, 0.07);
    }
    return Math.min(1, load / 2);
  }

  private projectStride() {
    const v = this.links[0].linvel();
    const forward = this.velocity
      .copy(v)
      .applyQuaternion(this.turn.copy(this.heading).invert()).z;
    return clamp(forward * 0.09, -0.36, 0.36);
  }

  private catchStep(front: number, side: number, time: number, stride: number) {
    const lead = side * Math.sign(this.lateral || 1);
    const phase = clamp((time - (front === lead ? 0 : 0.13)) / 0.26, 0, 1);
    const swing = Math.sin(Math.PI * phase);
    return swing * front * 0.38 - stride;
  }

  update() {
    this.remaining = Math.max(0, this.remaining - step);
    const time = this.duration - this.remaining;
    const rise = this.stagger
      ? smoothstep(
          time,
          0.105 - 0.055 * smoothstep(Math.abs(this.lateral), 0, 4),
          0.25,
        )
      : smoothstep(this.rightingTime - this.remaining, 0, 0.135);
    if (rise) this.right(rise);
    else this.recoveryArc = undefined;
    this.braceNeck(rise);

    const stride = this.stagger ? this.projectStride() : 0;
    for (const [i, joint] of this.legs.entries()) {
      const front = i < 2 ? 1 : -1,
        side = i % 2 === 0 ? 1 : -1;
      const tuck = front * 0.37 + side * 0.145 * Math.exp(-4 * time);
      const reach = -front * 0.24 * smoothstep(rise, 0, 1);
      const plant = smoothstep(this.remaining, 0.025, front > 0 ? 0.21 : 0.27);
      joint.configureMotorPosition(
        (this.stagger
          ? this.catchStep(front, side, time, stride)
          : (1 - rise) * tuck + rise * reach) * plant,
        66 + rise * 425,
        7 + rise * 25,
      );
    }

    if (this.remaining > 1e-8) return false;
    const p = this.links[0].translation();
    const v = this.links[0].linvel();
    this.dispose();
    this.body.setEnabled(true);
    this.body.setTranslation(p, true);
    this.body.setLinvel(v, true);
    this.body.setRotation(this.heading, true);
    return true;
  }

  dispose() {
    for (const link of this.links) this.world.removeRigidBody(link);
    this.groups.forEach((group, i) =>
      this.body.collider(i).setCollisionGroups(group),
    );
  }
}
export function bumper(
  world: R.World,
  region: number,
  { x, z, r }: { x: number; z: number; r: number },
) {
  world.createCollider(
    R.ColliderDesc.cylinder(0.68, r)
      .setTranslation(x, 0.68 + elevationAt(region, x, z), z)
      .setRestitution(0.92)
      .setFriction(0.14),
  );
}
