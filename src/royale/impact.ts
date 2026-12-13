import * as T from "three";
import { below, incline } from "./ground";
import { teeth, type Contact, type Jaw } from "./fangs";
import type { Motion } from "./motion";
import type { Match } from "./match";
import { inside } from "./regions";

const up = new T.Vector3(0, 1, 0);
const maxDrops = 460,
  segments = 8;
const sphere = new T.SphereGeometry(1, 8, 5);
const drop = new T.Object3D();
type Sample = { jaw: Jaw; time: number };

// Short, tapered glints follow the two canine tips. Ribbon history is
// measured in seconds to keep the length consistent across frame rates.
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
    water: false,
  }));
  private next = 0;
  private red = new T.Color(0x9a0412);
  private wine = new T.Color(0x650512);
  private waterTint = new T.Color(0xbddefb);
  private previous: Sample[][] = [];
  private line = new T.BufferGeometry();
  private strip = new T.BufferAttribute(
    new Float32Array(16 * segments * 2 * 6 * 3),
    3,
  );
  private lastSplash = 0;
  constructor() {
    super();
    this.line.setAttribute("position", this.strip);
    const glint = new T.Mesh(
      this.line,
      new T.MeshBasicMaterial({
        color: 0xfff0d7,
        transparent: true,
        opacity: 0.66,
        side: T.DoubleSide,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    glint.frustumCulled = this.drops.frustumCulled = false;
    this.add(glint, this.drops);
    this.reset();
  }
  reset() {
    this.previous = [];
    this.line.setDrawRange(0, 0);
    this.drops.count = 0;
    this.spray.forEach((s) => (s.life = 0));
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
      s.water = water;
      s.r = (water ? 0.007 : 0.009) + Math.random() * 0.018;
    }
  }
  update(
    match: Match,
    motion: Motion,
    time: number,
    dt: number,
    blood: boolean,
  ) {
    let vertex = 0,
      visible = 0;
    const toStrip = (p: T.Vector3, w: number) =>
      this.strip.setXYZ(vertex++, p.x, p.y + w, p.z);
    const splash = time - this.lastSplash > 0.057;
    if (splash) this.lastSplash = time;
    for (const [id, dog] of motion.dogs.entries()) {
      const { at, heading, pose } = dog;
      const samples = (this.previous[id] ??= []);
      if (
        splash &&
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
      while (
        samples.length &&
        (time - samples[0].time > 0.091 || samples.length > segments)
      )
        samples.shift();
      if (pose.bite > 0.16 && pose.bite < 0.85)
        samples.push({ jaw: teeth(at, heading, pose.bite), time });
      for (let j = 1; j < samples.length; j++) {
        const a = samples[j - 1],
          b = samples[j];
        const aw = 0.016 * (1 - (time - a.time) / 0.092),
          bw = 0.016 * (1 - (time - b.time) / 0.092);
        for (let i = 0; i < 2; i++) {
          const first = a.jaw[i],
            next = b.jaw[i];
          toStrip(first, -aw);
          toStrip(next, bw);
          toStrip(first, aw);
          toStrip(first, -aw);
          toStrip(next, -bw);
          toStrip(next, bw);
        }
      }
    }
    this.line.setDrawRange(0, vertex);
    if (vertex) this.strip.needsUpdate = true;
    for (const s of this.spray) {
      if (s.life <= 0) continue;
      if (!blood && !s.water) {
        s.life = 0;
        continue;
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
            s.water ||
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
      }
      drop.updateMatrix();
      this.drops.setMatrixAt(visible, drop.matrix);
      this.drops.setColorAt(
        visible++,
        s.water ? this.waterTint : s.rest ? this.wine : this.red,
      );
    }
    this.drops.count = visible;
    if (visible) {
      this.drops.instanceMatrix.needsUpdate = true;
      this.drops.instanceColor!.needsUpdate = true;
    }
  }
}
