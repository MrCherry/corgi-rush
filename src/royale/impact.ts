import * as T from "three";
import { below, incline } from "./ground";
import {
  biteDuration,
  biteRecovery,
  contactClose,
  teeth,
  type Contact,
} from "./fangs";
import type { Motion } from "./motion";
import type { Match, Notice } from "./match";
import { inside } from "./regions";

const up = new T.Vector3(0, 1, 0);
const maxDrops = 460;
const sphere = new T.SphereGeometry(1, 8, 5);
const drop = new T.Object3D();
type Spray = "blood" | "water" | "saliva";

export class Impact extends T.Group {
  private drops = new T.InstancedMesh(
    sphere,
    new T.MeshStandardMaterial({ roughness: 0.27 }),
    maxDrops,
  );
  private spray = Array.from({ length: maxDrops }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    n: new T.Vector3(),
    life: 0,
    r: 0,
    rest: false,
    kind: "blood" as Spray,
    delay: 0,
  }));
  private next = 0;
  private red = new T.Color(0x9a0412);
  private wine = new T.Color(0x650512);
  private waterTint = new T.Color(0xbddefb);
  private glintTint = new T.Color(1.34, 1.55, 1.68);
  private lastSplash = 0;
  constructor() {
    super();
    this.drops.frustumCulled = false;
    this.add(this.drops);
    this.reset();
  }
  reset() {
    this.drops.count = 0;
    this.spray.forEach((s) => (s.life = 0));
  }
  // The closing jaws throw two small fans of droplets sideways. They
  // catch the light beyond the ears even with the chase camera locked.
  snap(e: Notice, heading: number) {
    const dx = Math.sin(heading),
      dz = Math.cos(heading);
    let at: Pick<Contact, "x" | "y" | "z"> | undefined = e.contact;
    if (!at) {
      const [left, right] = teeth(e, heading, biteRecovery / biteDuration);
      at = left.lerp(right, 0.5);
    }
    for (let i = 0; i < (e.contact ? 16 : 10); i++) {
      const s = this.spray[this.next++ % maxDrops];
      const side = i % 2 ? 1 : -1;
      const across = side * (1.7 + Math.random() * 2.9);
      const along = Math.random() * 2.6 - 0.45;
      s.p.set(at.x + side * dz * 0.095, at.y, at.z - side * dx * 0.095);
      s.v.set(
        dx * along + dz * across,
        0.9 + Math.random() * (e.contact ? 3.5 : 2.7),
        dz * along - dx * across,
      );
      s.kind = "saliva";
      s.delay = Math.random() * 0.022 + (e.contact ? contactClose - 0.022 : 0);
      s.life = 0.164 + Math.random() * 0.113;
      s.r = 0.003 + Math.random() * 0.007;
      s.rest = false;
    }
  }
  emit(at: Contact, water = false) {
    for (let i = 0; i < (water ? 6 : 15); i++) {
      const s = this.spray[this.next++ % maxDrops];
      const a = Math.random() * Math.PI * 2,
        k = 0.3 + Math.random() * (water ? 1.8 : 1.55);
      s.p.set(at.x, at.y, at.z);
      s.v.set(
        Math.sin(a) * k + at.dx * 1.65,
        0.21 + Math.random() * (water ? 2.45 : 2.17),
        Math.cos(a) * k + at.dz * 1.65,
      );
      s.life = water ? 0.43 : 2 + Math.random() * 1.7;
      s.rest = false;
      s.delay = 0;
      s.kind = water ? "water" : "blood";
      s.r = (water ? 0.007 : 0.009) + Math.random() * 0.018;
    }
  }
  update(
    match: Match,
    motion: Motion,
    time: number,
    dt: number,
    blood: boolean,
    low: boolean,
  ) {
    if (!low && time - this.lastSplash > 0.057) {
      this.lastSplash = time;
      this.splash(match, motion);
    }
    this.updateDrops(match, dt, blood);
  }
  private splash(match: Match, motion: Motion) {
    for (const [id, dog] of motion.dogs.entries()) {
      const { at, heading, pose } = dog;
      if (
        match.pups[id].alive &&
        !pose.airborne &&
        pose.speed > 1.3 &&
        ((match.region === 4 && at.y < 0.62) ||
          (match.region === 1 &&
            at.y < 2.8 &&
            match.terrain.pools.some((p) => inside(at, p))))
      ) {
        const x = Math.sin(heading),
          z = Math.cos(heading),
          side = Math.random() > 0.5 ? 0.24 : -0.24;
        this.emit(
          {
            x: at.x + side * z,
            y: at.y - 0.41,
            z: at.z - side * x,
            dx: -x * 0.28,
            dz: -z * 0.28,
          },
          true,
        );
      }
    }
  }
  private updateDrops(match: Match, dt: number, blood: boolean) {
    let visible = 0;
    for (const s of this.spray) {
      if (s.life <= 0) continue;
      if (!blood && s.kind === "blood") {
        s.life = 0;
        continue;
      }
      if (s.delay > 0) {
        s.delay -= dt;
        if (s.delay > 0) continue;
      }
      s.life -= dt;
      const p = s.p;
      if (!s.rest) {
        s.v.y -= 13.2 * dt;
        p.addScaledVector(s.v, dt);
        const height = below(match.region, p.x, p.z, p.y + 0.13);
        const wet = match.region === 4 && height < 0.085;
        if (p.y < height + 0.018 || (wet && p.y < 0.09)) {
          if (
            wet ||
            s.kind !== "blood" ||
            (match.region === 1 &&
              match.terrain.pools.some((pool) => inside(p, pool)))
          ) {
            s.life = 0;
            continue;
          }
          s.rest = true;
          const { dx, dz } = incline(match.region, p.x, p.z, p.y + 0.13);
          s.n.set(-dx, 1, -dz).normalize();
          p.y = height + 0.013;
        }
      }

      drop.position.copy(p);
      if (s.rest) {
        drop.quaternion.setFromUnitVectors(up, s.n);
        drop.scale
          .set(2.4, 0.15, 1.8)
          .multiplyScalar(s.r * T.MathUtils.smoothstep(s.life, 0, 1.1));
      } else {
        drop.quaternion.setFromUnitVectors(up, s.n.copy(s.v).normalize());
        drop.scale.set(0.74, 1 + s.v.length() * 0.57, 0.74).multiplyScalar(s.r);
        if (s.kind === "saliva")
          drop.scale.multiplyScalar(T.MathUtils.smoothstep(s.life, 0, 0.145));
      }
      drop.updateMatrix();
      this.drops.setMatrixAt(visible, drop.matrix);
      this.drops.setColorAt(
        visible++,
        s.kind === "saliva"
          ? this.glintTint
          : s.kind === "water"
            ? this.waterTint
            : s.rest
              ? this.wine
              : this.red,
      );
    }

    this.drops.count = visible;
    if (visible) {
      this.drops.instanceMatrix.needsUpdate = true;
      this.drops.instanceColor!.needsUpdate = true;
    }
  }
}
