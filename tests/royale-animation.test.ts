import { readFileSync } from "node:fs";
import { Quaternion, Vector3, SkinnedMesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it, vi } from "bun:test";
import { loadDogs, type DogPose } from "../src/royale/dog";
import type { Appearance } from "../src/royale/appearance";
import { teeth } from "../src/royale/fangs";

let createDog: Awaited<ReturnType<typeof loadDogs>>;

beforeAll(async () => {
  // Parse the shipped GLB so the tests also exercise the authored joint offsets.
  const bytes = readFileSync("public/royale/dog/shortstack.glb");
  const model = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    "",
  );
  const loader = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockResolvedValue(model);
  try {
    createDog = await loadDogs();
  } finally {
    loader.mockRestore();
  }
});

function rig(hz = 120, id = 0, look?: Appearance) {
  const dog = createDog(id, 0xff1525, id % 4, look);
  const dt = 1 / hz;
  const joint = (name: string) => dog.root.getObjectByName(name)!;
  const position = (name: string) =>
    joint(name).getWorldPosition(new Vector3());
  let time = 0;
  function pose(input: Partial<DogPose>) {
    time += dt;
    dog.pose({
      time,
      dt,
      bite: 0,
      dance: 0,
      speed: 0,
      turn: 0,
      angry: false,
      limp: 0,
      airborne: false,
      ...input,
    });
    dog.root.updateMatrixWorld(true);
  }
  return { dt, joint, position, pose, root: dog.root, dog };
}

function getSkin(dog: ReturnType<typeof rig>) {
  const mesh = dog.joint("Shortstack");
  if (!(mesh instanceof SkinnedMesh)) throw new Error("Missing dog skin");
  return mesh;
}

function findEarTip(mesh: SkinnedMesh, side: number) {
  const points = mesh.geometry.getAttribute("position");
  let top = -1;
  for (let i = 0; i < points.count; i++) {
    if (side * points.getX(i) <= 0) continue;
    if (top < 0 || points.getY(i) > points.getY(top)) top = i;
  }
  return top;
}

function findFlank(mesh: SkinnedMesh, z: number) {
  const points = mesh.geometry.getAttribute("position");
  let widest = -1;
  for (let i = 0; i < points.count; i++) {
    if (Math.abs(points.getZ(i) - z) >= 0.03 || points.getY(i) >= 1.1) continue;
    if (widest < 0 || points.getX(i) > points.getX(widest)) widest = i;
  }
  return widest;
}

function rolledParts(rotation: Quaternion) {
  return [
    [0, 0.52, 0],
    [0, 0.87, 0.65],
    [0.24, 0.26, 0.44],
    [-0.24, 0.26, 0.44],
    [0.24, 0.26, -0.44],
    [-0.24, 0.26, -0.44],
  ].map(([x, y, z]) => {
    const point = new Vector3(x, y - 0.52, z).applyQuaternion(rotation);
    return {
      x: point.x,
      y: point.y + 0.52,
      z: point.z,
      qx: rotation.x,
      qy: rotation.y,
      qz: rotation.z,
      qw: rotation.w,
    };
  });
}

describe("Pembroke animation", () => {
  it.each(["left", "right"] as const)(
    "folds only the %s ear and lets the tip swing during a run",
    (ears) => {
      const upright = rig();
      const folded = rig(120, 0, { sex: "male", ears });
      upright.pose({});
      folded.pose({});
      const mesh = getSkin(folded);
      const baseline = getSkin(upright);

      const side = ears === "left" ? 1 : -1;
      for (const sign of [side, -side]) {
        const top = findEarTip(mesh, sign);
        const delta = mesh
          .getVertexPosition(top, new Vector3())
          .sub(baseline.getVertexPosition(top, new Vector3()));
        if (sign === side) expect(delta.y).toBeLessThan(-0.09);
        else expect(delta.length()).toBeLessThan(0.001);
      }

      const tip = folded.joint(side === 1 ? "tuftL" : "tuftR");
      const angles = Array.from({ length: 120 }, () => {
        folded.pose({ speed: 6 });
        return tip.rotation.x;
      });
      expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(0.12);
    },
  );

  it.each(["left", "right"] as const)(
    "hangs the %s ear forward and below the fold on the skinned dog",
    (ears) => {
      const dog = rig(60, 0, { sex: "female", ears });
      const mesh = getSkin(dog);
      const side = ears === "left" ? 1 : -1;
      const apex = findEarTip(mesh, side);
      const head = dog.joint("head");
      const hinge = side === 1 ? "tuftL" : "tuftR";
      const tip = new Vector3();
      for (let frame = 0; frame < 180; frame++) {
        const running = frame >= 60;
        dog.pose({ speed: running ? 6 : 0, attentive: !running });
        mesh.getVertexPosition(apex, tip);
        head.worldToLocal(mesh.localToWorld(tip));
        const fold = head.worldToLocal(dog.position(hinge));
        expect(tip.y).toBeLessThan(fold.y - (running ? 0.06 : 0.105));
        expect(tip.z).toBeGreaterThan(fold.z + 0.025);
        expect(side * tip.x).toBeGreaterThan(0.18);
      }
    },
  );

  it("narrows the female chest and cheeks without moving the paws", () => {
    const female = rig(60, 2, { sex: "female", ears: "up" });
    const male = rig(60, 2, { sex: "male", ears: "up" });
    female.pose({});
    male.pose({});
    const mesh = getSkin(female);
    const baseline = getSkin(male);

    for (const z of [0.32, 0.8]) {
      const widest = findFlank(mesh, z);
      expect(mesh.getVertexPosition(widest, new Vector3()).x).toBeLessThan(
        baseline.getVertexPosition(widest, new Vector3()).x - 0.01,
      );
    }
    for (const paw of ["pawFL", "pawFR", "pawBL", "pawBR"])
      expect(female.position(paw).distanceTo(male.position(paw))).toBeLessThan(
        0.001,
      );
  });

  it.each([30, 60, 120])(
    "plants paws on a translating aircraft at %i Hz",
    (hz) => {
      const { pose, position, root, dt } = rig(hz);
      const paws = ["pawFL", "pawFR", "pawBL", "pawBR"];
      const reference = rig(hz);
      let drift = 0;
      for (let i = 0; i < hz * 2; i++) {
        root.position.set(1.02, 96, 130 - 13.62 * dt * i);
        pose({ rampDistance: 0.77 });
        reference.pose({});
        for (const paw of paws)
          drift = Math.max(
            drift,
            position(paw)
              .sub(root.position)
              .distanceTo(reference.position(paw)),
          );
      }
      expect(drift).toBeLessThan(0.001);
    },
  );
  it.each([30, 60, 120])(
    "keeps both hind feet planted while dancing at %i Hz",
    (hz) => {
      const { pose, position, dt } = rig(hz);
      let drift = 0,
        highestWave = 0;
      for (let i = 0; i < hz * 6; i++) {
        pose({ dance: i < hz * 5 ? i * dt : 0 });
        for (const [key, side] of [
          ["pawBL", 1],
          ["pawBR", -1],
        ] as const) {
          const anchor = new Vector3(0.235 * side, 0.094, -0.463);
          drift = Math.max(drift, position(key).distanceTo(anchor));
        }
        highestWave = Math.max(highestWave, position("pawFL").y);
      }
      expect(drift).toBeLessThan(0.001);
      expect(highestWave).toBeGreaterThan(1.1);
    },
  );

  it.each([30, 60, 120])(
    "plants each step of the turn, springs up once and loops smoothly at %i Hz",
    (hz) => {
      const { pose, dt, position, joint } = rig(hz);
      const previous = new Map<string, Vector3>();
      const feet = ["pawFL", "pawFR", "pawBL", "pawBR"];
      let groundFrames = 0,
        airFrames = 0,
        slip = 0,
        largestStep = 0;
      let backView = 0;
      const body = joint("body");
      for (let i = 1; i <= 9 * hz; i++) {
        const t = i * dt;
        const before = body.quaternion.clone();
        pose({ dance: t });
        largestStep = Math.max(largestStep, before.angleTo(body.quaternion));
        if (t > 5 && t < 7)
          backView = Math.max(
            backView,
            body.quaternion.angleTo(new Quaternion()),
          );
        let support = 0;
        for (const foot of feet) {
          const p = position(foot),
            last = previous.get(foot);
          if (p.y < 0.0940001) {
            support++;
            if (t > 5 && t < 7 && last && last.y < 0.0940001)
              slip = Math.max(slip, p.distanceTo(last));
          }
          previous.set(foot, p);
        }
        if (t > 5 && t < 7 && support > 0) groundFrames++;
        if (t > 7 && t < 7.5 && !support) airFrames++;
      }
      expect(backView).toBeGreaterThan(3);
      expect(groundFrames).toBe(2 * hz - 1);
      expect(slip).toBeLessThan(0.0001);
      expect(airFrames).toBeGreaterThan(hz * 0.2);
      expect(largestStep).toBeLessThan(6.5 * dt);
    },
  );

  it.each([0.52, 2.1, 3.8, 5.87, 6.11, 7.23])(
    "returns to standing when interrupted at %is",
    (stop) => {
      const { pose, dt, joint, position } = rig(120);
      const body = joint("body");
      let step = 0;
      for (let i = 1; i < (stop + 1.25) * 120; i++) {
        const before = body.quaternion.clone();
        pose({ dance: i * dt < stop ? i * dt : 0 });
        step = Math.max(step, before.angleTo(body.quaternion));
      }
      expect(step).toBeLessThan(0.09);
      expect(body.quaternion.angleTo(new Quaternion())).toBeLessThan(0.001);
      for (const key of ["pawFL", "pawFR", "pawBL", "pawBR"])
        expect(position(key).y).toBeCloseTo(0.094, 4);
    },
  );

  it.each([1.5, 4, 6.7, 8.7])(
    "matches stance travel to ground speed at %i units/s",
    (speed) => {
      const { pose, position, dt } = rig();
      const previous = new Map<string, Vector3>();
      let contacts = 0,
        slip = 0;
      for (let i = 0; i < 360; i++) {
        pose({ speed });
        if (i < 120) continue;
        for (const key of ["pawFL", "pawFR", "pawBL", "pawBR"]) {
          const foot = position(key),
            last = previous.get(key);
          foot.z += i * dt * speed;
          if (last && foot.y <= 0.09400001 && last.y <= 0.09400001) {
            contacts++;
            slip = Math.max(slip, foot.distanceTo(last));
          }
          previous.set(key, foot);
        }
      }
      expect(contacts).toBeGreaterThan(100);
      expect(slip).toBeLessThan(0.0001);
    },
  );

  it.each([
    { speed: 1, sequence: ["BR", "FR", "BL", "FL"] },
    { speed: 3, sequence: ["BL/FR", "BR/FL"] },
    { speed: 7, sequence: ["BR", "BL", "FL", "FR"] },
  ])(
    "touches down in the correct gait sequence at $speed units/s",
    ({ speed, sequence }) => {
      const { pose, position, dog } = rig();
      const stance = new Set<string>();
      const steps: string[] = [];
      for (let i = 0; i < 620; i++) {
        pose({ speed });
        const landed: string[] = [];
        for (const key of ["BL", "BR", "FL", "FR"]) {
          const y = position("paw" + key).y;
          if (y > 0.09400001) stance.delete(key);
          else if (!stance.has(key)) {
            landed.push(key);
            stance.add(key);
          }
        }
        if (i <= 180) continue;
        const strikes = dog.paws
          .filter((_, bit) => dog.pawStrikes & (1 << bit))
          .map((paw) => paw.name.slice(3))
          .sort();
        expect(strikes).toEqual(landed);
        if (landed.length) steps.push(landed.join("/"));
      }
      const start = steps.indexOf(sequence[0]);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(steps.slice(start, start + 2 * sequence.length)).toEqual([
        ...sequence,
        ...sequence,
      ]);
    },
  );

  it.each([
    { speed: 1, total: 36 },
    { speed: 3, total: 50 },
    { speed: 6.7, total: 76 },
    { speed: 11, total: 89 },
  ])(
    "counts each paw at $speed m/s even when a frame spans the full stance",
    ({ speed, total }) => {
      for (const hz of [8, 30, 120]) {
        const { pose, dog, dt, root } = rig(hz);
        const contacts = [0, 0, 0, 0];
        for (let frame = 0; frame < 7 * hz; frame++) {
          root.position.z += speed * dt;
          pose({ speed });
          if (frame === 0) expect(dog.pawStrikes).toBe(0);
          // Allow one second for a complete transition to the new gait.
          if (frame < hz) continue;
          for (let bit = 0; bit < 4; bit++)
            if (dog.pawStrikes & (1 << bit)) contacts[bit]++;
        }
        expect(
          Math.max(...contacts) - Math.min(...contacts),
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(contacts.reduce((a, b) => a + b) - total),
        ).toBeLessThanOrEqual(2);
      }
    },
  );

  it("clears footsteps when stopped, falling, landing, rolling or resetting the clock", () => {
    const { pose, dog } = rig(60);
    const silent = (state: Partial<DogPose>, frames: number) => {
      for (let i = 0; i < frames; i++) {
        pose(state);
        expect(dog.pawStrikes).toBe(0);
      }
    };
    for (let i = 0; i < 120; i++) pose({ speed: 9 });
    silent({ speed: 0, turn: 5 }, 60);
    silent({ speed: 8, airborne: true, verticalSpeed: -6 }, 60);
    silent({ speed: 8 }, 7);
    silent({ speed: 0 }, 60);
    silent({ speed: 8, limp: 0.6, parts: rolledParts(new Quaternion()) }, 60);
    silent({ speed: 6, dance: 1 }, 60);
    for (let i = 0; i < 80; i++) pose({ speed: 8 });
    silent({ speed: 8, time: 0 }, 6);
    silent({ speed: 8, dt: 0 }, 6);
    silent({ speed: 8, dt: 0.5 }, 3);
  });

  it("never retriggers a planted paw while slowing into a walk", () => {
    const { pose, dog, dt } = rig(120);
    const last = [-1, -1, -1, -1];
    let shortest = Infinity;
    for (let i = 0; i < 480; i++) {
      const time = i * dt;
      pose({ speed: Math.max(0, 12 - 3.5 * time) });
      for (let bit = 0; bit < 4; bit++)
        if (dog.pawStrikes & (1 << bit)) {
          shortest = Math.min(shortest, time - last[bit]);
          last[bit] = time;
        }
    }
    expect(shortest).toBeGreaterThan(0.19);
    expect(last.every((time) => time > 2.6 && time < 3.43)).toBe(true);
  });

  it.each([30, 60, 120])(
    "steps through a tight pivot with the head leading the chest and hips at %i Hz",
    (hz) => {
      const { pose, dt, root, joint, position } = rig(hz);
      root.rotation.order = "YXZ";
      const feet = ["pawFL", "pawFR", "pawBL", "pawBR"].map(joint);
      for (let i = 0; i < hz; i++) pose({});
      const prev = feet.map((foot) => foot.getWorldPosition(new Vector3()));
      const rotations = feet.map((foot) =>
        foot.getWorldQuaternion(new Quaternion()),
      );
      const steps = [0, 0, 0, 0];
      let slip = 0,
        twist = 0,
        supported = 0,
        chest = 0,
        head = 0,
        hips = 0,
        closest = Infinity;
      for (let i = 0; i < 2 * hz; i++) {
        const turn = Math.min(7, 80 * (i + 1) * dt);
        root.rotation.y += turn * dt;
        pose({ speed: 0, turn });
        let contact = false;
        feet.forEach((foot, index) => {
          const point = foot.getWorldPosition(new Vector3());
          const q = foot.getWorldQuaternion(new Quaternion());
          if (point.y <= 0.09400001) {
            contact = true;
            if (prev[index].y <= 0.09400001) {
              slip = Math.max(slip, point.distanceTo(prev[index]));
              twist = Math.max(twist, q.angleTo(rotations[index]));
            } else steps[index]++;
          }
          prev[index].copy(point);
          rotations[index].copy(q);
        });
        closest = Math.min(
          closest,
          prev[0].distanceTo(prev[1]),
          prev[2].distanceTo(prev[3]),
        );
        if (i >= hz) {
          if (contact) supported++;
          const yaw = joint("body").rotation.y;
          chest += yaw * dt;
          hips += (yaw + joint("hip").rotation.y) * dt;
          head += (yaw + joint("head").rotation.y) * dt;
        }
      }
      expect(supported).toBe(hz);
      expect(Math.min(...steps)).toBeGreaterThan(5);
      expect(closest).toBeGreaterThan(0.16);
      expect(slip).toBeLessThan(0.0001);
      expect(twist).toBeLessThan(0.0001);
      expect(chest).toBeGreaterThan(0.07);
      expect(head).toBeGreaterThan(chest + 0.18);
      expect(hips).toBeLessThan(-0.07);
      for (let i = 0; i < hz; i++) pose({});
      for (const foot of feet)
        expect(position(foot.name).y).toBeCloseTo(0.094, 4);
    },
  );

  it.each([-2, 2])(
    "lengthens the outer steps on a %i radian per second curve",
    (turn) => {
      const { pose, root, dog, dt, position } = rig(60);
      const lengths = [0, 0, 0, 0],
        counts = [0, 0, 0, 0];
      const previous: (Vector3 | undefined)[] = [];
      for (let i = 0; i < 240; i++) {
        root.rotation.y += turn * dt;
        root.position.x += Math.sin(root.rotation.y) * dt;
        root.position.z += Math.cos(root.rotation.y) * dt;
        pose({ speed: 1, turn });
        if (i < 60) continue;
        dog.paws.forEach((paw, k) => {
          if (!(dog.pawStrikes & (1 << k))) return;
          const point = position(paw.name);
          const last = previous[k];
          if (last) {
            lengths[k] += point.distanceTo(last);
            counts[k]++;
          }
          previous[k] = point;
        });
      }
      expect(Math.min(...counts)).toBeGreaterThan(3);
      for (const pair of [0, 2]) {
        const outer = pair + (turn > 0 ? 1 : 0),
          inner = pair + (turn > 0 ? 0 : 1);
        expect(lengths[outer] / counts[outer]).toBeGreaterThan(
          (lengths[inner] / counts[inner]) * 1.3,
        );
      }
    },
  );

  it.each([30, 60, 120])(
    "holds the contact point and orientation through a curved run at %i Hz",
    (hz) => {
      const { pose, position, joint, dt, root } = rig(hz);
      const previous = new Map<
        string,
        { foot: Vector3; rotation: Quaternion }
      >();
      let slip = 0,
        twist = 0,
        samples = 0;
      for (let i = 0; i < hz * 5; i++) {
        const turn = 1.2 * Math.sin(i * dt * 2);
        const speed = 6.9 + 0.35 * Math.sin(i * dt * 3);
        root.rotation.y += turn * dt;
        root.position.x += speed * dt * Math.sin(root.rotation.y);
        root.position.z += speed * dt * Math.cos(root.rotation.y);
        pose({ turn, speed });
        if (i < hz) continue;
        for (const key of ["pawFL", "pawFR", "pawBL", "pawBR"]) {
          const foot = position(key),
            rotation = joint(key).getWorldQuaternion(new Quaternion()),
            last = previous.get(key);
          if (last && foot.y <= 0.09400001 && last.foot.y <= 0.09400001) {
            samples++;
            slip = Math.max(slip, foot.distanceTo(last.foot));
            twist = Math.max(twist, rotation.angleTo(last.rotation));
          }
          previous.set(key, { foot, rotation });
        }
      }
      expect(samples).toBeGreaterThan(hz * 2);
      expect(slip).toBeLessThan(0.0001);
      expect(twist).toBeLessThan(0.0001);
    },
  );

  it.each([30, 60, 120])(
    "plants paws on uneven ground and locks under load on a ramp at %i Hz",
    (hz) => {
      const { pose, dt, root, position } = rig(hz);
      const keys = ["pawFL", "pawFR", "pawBL", "pawBR"];
      const groundHeight = (x: number, z: number) =>
        0.067 * Math.sin(x * 5) * Math.cos(2 * z);
      for (let i = 0; i < hz; i++) pose({ groundHeight });
      for (const key of keys) {
        const paw = position(key);
        expect(paw.y - groundHeight(paw.x, paw.z)).toBeCloseTo(0.094, 4);
      }
      const slope = 0.31;
      const floor = (_: number, z: number) => slope * z;
      root.rotation.x = -Math.atan(slope);
      const previous = new Map<string, Vector3>();
      const normal = new Vector3(0, 1, -slope).normalize();
      let planted = 0,
        slip = 0;
      for (let i = 0; i < hz * 4; i++) {
        root.position.z += dt * 4;
        root.position.y = floor(0, root.position.z);
        pose({ speed: 4, groundHeight: floor });
        if (i < hz) continue;
        for (const key of keys) {
          const paw = position(key),
            last = previous.get(key);
          if (
            last &&
            paw.dot(normal) <= 0.09400001 &&
            last.dot(normal) <= 0.09400001
          ) {
            planted++;
            slip = Math.max(slip, paw.distanceTo(last));
          }
          previous.set(key, paw);
        }
      }
      expect(planted).toBeGreaterThan(hz * 2);
      expect(slip).toBeLessThan(0.0001);
    },
  );

  it.each([30, 60, 120])(
    "changes from takeoff to landing and transfers the load from chest to hips at %i Hz",
    (hz) => {
      const { pose, dt, position } = rig(hz);
      let risePitch = 0,
        fallPitch = 0,
        tuck = 0,
        reach = 0,
        frontLow = 1,
        rearLow = 1,
        frontTime = 0,
        rearTime = 0;
      for (let i = 0; i < 2 * hz; i++) {
        const t = i * dt,
          airborne = t < 0.6;
        pose({
          airborne,
          verticalSpeed: airborne ? 6.6 - 22 * t : 0,
          clearance: Math.max(0, 6.6 * t - 11 * t * t),
        });
        const fore = position("legFL"),
          hind = position("legBL"),
          paw = position("pawFL");
        if (t < 0.25) {
          risePitch = Math.max(risePitch, fore.y - hind.y);
          tuck = Math.max(tuck, paw.y);
        } else if (t < 0.6) {
          fallPitch = Math.max(fallPitch, hind.y - fore.y);
          reach = Math.max(reach, paw.z);
        } else {
          if (fore.y < frontLow) {
            frontLow = fore.y;
            frontTime = t;
          }
          if (hind.y < rearLow) {
            rearLow = hind.y;
            rearTime = t;
          }
        }
      }
      expect(risePitch).toBeGreaterThan(0.1);
      expect(fallPitch).toBeGreaterThan(0.08);
      expect(tuck).toBeGreaterThan(0.23);
      expect(reach).toBeGreaterThan(0.6);
      expect(frontLow).toBeLessThan(0.46);
      expect(rearTime).toBeGreaterThan(frontTime);
      expect(position("body").y).toBeCloseTo(0.52, 1);
      for (const key of ["pawFL", "pawFR", "pawBL", "pawBR"])
        expect(position(key).y).toBeCloseTo(0.094, 4);
    },
  );

  it.each([
    { hz: 30, id: 0, foot: "L", side: 1 },
    { hz: 60, id: 2, foot: "R", side: -1 },
    { hz: 120, id: 0, foot: "L", side: 1 },
  ])(
    "guards the $foot forepaw after a damaging fall at $hz Hz",
    ({ hz, id, foot, side }) => {
      const hurt = rig(hz, id),
        normal = rig(hz, id);
      const lifted = "pawF" + foot;
      const others = ["pawFL", "pawFR", "pawBL", "pawBR"].filter(
        (k) => k !== lifted,
      );
      let dip = 0,
        turn = 0,
        shift = 0,
        top = 0;
      for (let i = -hz; i <= hz; i++) {
        const t = i / hz;
        const state = {
          airborne: t < 0,
          clearance: Math.max(0, -t * 11),
          verticalSpeed: t < 0 ? -11 : 0,
        };
        hurt.pose({ ...state, sore: t < 0 ? 0 : Math.max(0, 0.9 - t) });
        normal.pose(state);
        if (t < 0) continue;
        dip = Math.max(
          dip,
          normal.position("body").y - hurt.position("body").y,
        );
        turn = Math.max(
          turn,
          side *
            (hurt.joint("head").rotation.y - normal.joint("head").rotation.y),
        );
        shift = Math.max(
          shift,
          side * (normal.position("body").x - hurt.position("body").x),
        );
        top = Math.max(top, hurt.position(lifted).y);
        expect(hurt.dog.pawStrikes).toBe(0);
        if (t > 0.22 && t < 0.6) {
          expect(hurt.position(lifted).y).toBeGreaterThan(0.2);
          for (const name of others)
            expect(hurt.position(name).y).toBeCloseTo(0.094, 4);
        }
        if (t >= 0.9) {
          for (const name of [...others, lifted, "head", "body", "tail6"])
            expect(
              hurt.position(name).distanceTo(normal.position(name)),
            ).toBeLessThan(1e-6);
        }
      }
      expect(dip).toBeGreaterThan(0.04);
      expect(shift).toBeGreaterThan(0.06);
      expect(turn).toBeGreaterThan(0.24);
      expect(top).toBeGreaterThan(0.25);
    },
  );

  it.each([1, 3, 8])(
    "protects the wrist during swing but keeps ground contacts at %i m/s",
    (speed) => {
      const hurt = rig(),
        normal = rig();
      let lift = 0,
        strikes = 0;
      for (let i = -120; i <= 120; i++) {
        const sore = i < 0 ? 0 : Math.max(0, 0.9 - i / 120);
        hurt.pose({ speed, sore });
        normal.pose({ speed });
        if (i < 0) continue;
        expect(hurt.dog.pawStrikes).toBe(normal.dog.pawStrikes);
        const baseline = normal.position("pawFL");
        const foot = hurt.position("pawFL");
        if (normal.dog.pawStrikes & 1) {
          strikes++;
          expect(foot.distanceTo(baseline)).toBeLessThan(1e-5);
        }
        lift = Math.max(lift, foot.y - baseline.y);
      }
      expect(strikes).toBeGreaterThan(0);
      expect(lift).toBeGreaterThan(0.025);
    },
  );

  it("follows the physical get-up when the motor changes the torso angle", () => {
    const { pose, joint } = rig(60);
    const angles = [1, 0.72, 0.28, 0.16];
    const weights = [1, 0.98, 0.89, 0.75];
    for (const [i, angle] of angles.entries()) {
      const part = {
        x: 0,
        y: 0.52,
        z: 0,
        qx: Math.sin(angle / 2),
        qy: 0,
        qz: 0,
        qw: Math.cos(angle / 2),
      };
      const limp = weights[i];
      pose({ activeRecovery: true, limp, parts: Array(6).fill(part) });
      expect(joint("body").rotation.x).toBeCloseTo(
        angle * limp * limp * (3 - 2 * limp),
        5,
      );
    }
  });

  it("eases through takeoff, gait changes, braking and a bite", () => {
    const { pose, joint, dt } = rig();
    const head = joint("head"),
      eye = joint("eyeL"),
      upper = joint("upperL"),
      jaw = joint("jaw");
    let largestTurn = 0,
      eyeStep = 0,
      mouthStep = 0,
      narrowest = 1,
      widest = 0;
    for (let i = 0; i < 720; i++) {
      const before = head.quaternion.clone(),
        lid = upper.rotation.x / 0.94,
        open = jaw.rotation.x;
      const time = i * dt;
      const bite = time >= 3 ? Math.max(0, 1 - (time - 3) / 0.34) : 0;
      pose({
        speed: time > 0.4 && time < 4.2 ? 8.7 : 0,
        airborne: time > 1.5 && time < 2,
        bite,
        angry: bite > 0,
      });
      if (i > 0) {
        largestTurn = Math.max(largestTurn, before.angleTo(head.quaternion));
        eyeStep = Math.max(eyeStep, Math.abs(upper.rotation.x / 0.94 - lid));
        mouthStep = Math.max(mouthStep, Math.abs(jaw.rotation.x - open));
      }
      narrowest = Math.min(narrowest, 1 - upper.rotation.x / 0.94);
      widest = Math.max(widest, jaw.rotation.x);
    }
    expect(largestTurn).toBeLessThan(0.09);
    expect(eye.scale.y).toBe(1);
    expect(narrowest).toBeLessThan(0.2);
    expect(eyeStep).toBeLessThan(0.25);
    expect(widest).toBeGreaterThan(0.44);
    expect(mouthStep).toBeLessThan(0.09);
  });

  it.each([-1.63, -1.32, 1.32, 1.63])(
    "keeps the skinned ears and toe pads at floor level in a %f radian roll",
    (angle) => {
      const { root, pose, joint } = rig(60);
      root.position.y = -0.16;
      const rotation = new Quaternion().setFromAxisAngle(
        new Vector3(0, 0, 1),
        angle,
      );
      pose({
        parts: rolledParts(rotation),
        activeRecovery: true,
        limp: 1,
        groundHeight: () => 0,
      });
      // Exercise the GLB's weighted vertices rather than just the bone pivots.
      const mesh = joint("Shortstack") as SkinnedMesh;
      const { skinIndex } = mesh.geometry.attributes;
      const contact = mesh.skeleton.bones.map((b) =>
        /^(ear|tuft|paw)/.test(b.name),
      );
      const point = new Vector3();
      let lowest = Infinity;
      for (let i = 0; i < skinIndex.count; i++) {
        if (!contact[skinIndex.getX(i)]) continue;
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        lowest = Math.min(lowest, point.y);
      }
      // A millimetric allowance for soft pad compression, also present at rest.
      expect(lowest).toBeGreaterThan(-0.015);
      expect(lowest).toBeLessThan(0.035);
    },
  );

  it("returns from a tumble without flipping across a half turn between simulation ticks", () => {
    const { pose, joint } = rig();
    const torso = joint("body");
    const axis = new Vector3(1, 0, 0);
    let step = 0;
    for (let i = 0; i <= 36; i++) {
      // Render two frames per physics step as a tumbling dog starts to recover.
      const tick = Math.floor(i / 2);
      const rotation = new Quaternion().setFromAxisAngle(
        axis,
        2.52 + tick * 0.082,
      );
      const parts = rolledParts(rotation);
      const before = torso.quaternion.clone();
      pose({ limp: Math.min(1, (18 - tick) / 14), parts });
      if (i) step = Math.max(step, before.angleTo(torso.quaternion));
    }
    expect(step).toBeLessThan(0.4);
    expect(torso.quaternion.angleTo(new Quaternion())).toBeLessThan(0.01);
  });
});

describe("Pembroke face and coat", () => {
  it.each([30, 60, 120])(
    "turns the eyes before the head and releases focus at %i Hz",
    (hz) => {
      const looking = rig(hz),
        neutral = rig(hz);
      const diff = (name: string) =>
        looking.joint(name).rotation.y - neutral.joint(name).rotation.y;
      for (let i = 0; i < hz * 2; i++) {
        looking.pose({ attentive: i < hz, gazeYaw: 0.79, gazePitch: 0.12 });
        neutral.pose({});
        if (i === 0) {
          expect(diff("eyeL")).toBeGreaterThan(diff("head"));
          expect(diff("head")).toBeLessThan(0.065);
        }
        if (i === hz - 1) {
          expect(diff("head")).toBeGreaterThan(0.215);
          expect(diff("eyeR")).toBeGreaterThan(0.075);
          expect(looking.joint("earL").rotation.y).not.toBeCloseTo(
            neutral.joint("earL").rotation.y,
          );
        }
      }
      expect(diff("head")).toBeCloseTo(0, 2);
      expect(diff("eyeL")).toBeCloseTo(0, 2);
    },
  );

  it("blinks with the upper and lower lids without deforming either eyeball", () => {
    const { joint, pose } = rig(60);
    for (let i = 0; i < 105; i++) pose({ speed: 4.5 });
    for (const side of ["L", "R"]) {
      expect(joint("upper" + side).rotation.x).toBeCloseTo(0.94, 3);
      expect(joint("lower" + side).rotation.x).toBeCloseTo(-0.31, 3);
      expect(joint("eye" + side).scale.toArray()).toEqual([1, 1, 1]);
    }
    for (let i = 0; i < 14; i++) pose({ speed: 4.5 });
    expect(joint("upperL").rotation.x).toBeLessThan(0.02);
  });

  it("reveals the canines by curling the lips and retracting the tongue", () => {
    const { joint, pose } = rig(60);
    const relaxed = joint("lipL").position.clone();
    const tooth = joint("toothL").position.clone();
    for (let i = 0; i < 60; i++) pose({ angry: true });
    expect(joint("lipL").position.y - relaxed.y).toBeGreaterThan(0.045);
    expect(joint("lipL").position.z).toBeLessThan(relaxed.z);
    expect(joint("toothL").scale.toArray()).toEqual([1, 1, 1]);
    expect(joint("toothL").position.equals(tooth)).toBe(true);
    expect(joint("tongue").scale.z).toBeLessThan(0.35);
    expect(joint("tip").rotation.x).toBeLessThan(-0.2);
  });

  it.each([30, 60, 120])(
    "holds a low growl between breaths and keeps tracking the rival at %i Hz",
    (hz) => {
      const { pose, joint } = rig(hz);
      const jaw = joint("jaw");
      const tongue = joint("tongue");
      const lip = joint("lipL");
      const neutral = lip.position.y;
      let widest = -Infinity;
      let narrowest = Infinity;
      let asymmetry = 0;
      // Enter a growl while still panting from the chase.
      for (let i = 0; i < hz; i++) pose({ speed: 8 });
      for (let i = 0; i < 2 * hz; i++) {
        pose({ angry: true, attentive: true, gazeYaw: 0.6 });
        if (jaw.rotation.x < -0.12) expect(tongue.scale.z).toBeLessThan(0.36);
        if (i < 0.4 * hz) continue;
        widest = Math.max(widest, jaw.rotation.x);
        narrowest = Math.min(narrowest, jaw.rotation.x);
        asymmetry = Math.max(
          asymmetry,
          Math.abs(joint("earL").rotation.x - joint("earR").rotation.x),
        );
        expect(lip.position.y - neutral).toBeGreaterThan(0.04);
        expect(joint("head").rotation.y).toBeGreaterThan(0.08);
      }
      expect(widest).toBeLessThan(-0.27);
      expect(narrowest).toBeGreaterThan(-0.31);
      expect(widest - narrowest).toBeGreaterThan(0.02);
      expect(asymmetry).toBeGreaterThan(0.045);
    },
  );

  it.each([30, 60, 120])(
    "opens before full extension and closes on the canine downstroke at %i Hz",
    (hz) => {
      const { pose, position, joint, dt } = rig(hz);
      const jaw = joint("jaw");
      let high = -Infinity;
      let low = Infinity;
      let widest = -Infinity;
      let peak = 0;
      let speed = 0;
      for (let i = 0; i < hz; i++) pose({ angry: true });
      for (let i = 0; i * dt < 0.34; i++) {
        const opening = jaw.rotation.x;
        const elapsed = (i * dt) / 0.34;
        pose({ bite: 1 - elapsed, angry: true });
        speed = Math.max(speed, Math.abs(jaw.rotation.x - opening) / dt);
        if (jaw.rotation.x > widest) {
          widest = jaw.rotation.x;
          peak = elapsed;
        }
        const canine = position("toothL").y;
        if (elapsed < 0.5) high = Math.max(high, canine);
        else low = Math.min(low, canine);
        if (elapsed > 0.85) expect(jaw.rotation.x).toBeLessThan(-0.12);
      }
      expect(peak).toBeGreaterThan(0.34);
      expect(peak).toBeLessThan(0.5);
      expect(widest).toBeGreaterThan(0.44);
      expect(high - low).toBeGreaterThan(0.06);
      expect(speed).toBeLessThan(9);
    },
  );

  it.each([30, 60, 120])(
    "loads the shoulders and keeps the skinned fangs on the contact arc in a gallop at %i Hz",
    (hz) => {
      const { pose, joint, dt } = rig(hz, 4);
      const mesh = joint("Shortstack") as SkinnedMesh;
      const { skinIndex, position } = mesh.geometry.attributes;
      const enamel = ["toothL", "toothR"].map((name) => {
        let tip = -1;
        const owner = mesh.skeleton.bones.findIndex((b) => b.name === name);
        for (let i = 0; i < position.count; i++) {
          if (
            skinIndex.getX(i) === owner &&
            (tip < 0 || position.getY(i) < position.getY(tip))
          )
            tip = i;
        }
        expect(tip).toBeGreaterThan(-1);
        return tip;
      });
      const centre = () =>
        enamel
          .reduce(
            (p, i) => p.add(mesh.getVertexPosition(i, new Vector3())),
            new Vector3(),
          )
          .multiplyScalar(0.5);
      for (let i = 0; i < hz; i++)
        pose({ speed: 8, turn: 2, attentive: true, gazeYaw: 0.67 });
      const restLip = joint("lipL").position.y;
      const restHead = joint("head").position.clone();
      let closest = Infinity,
        furthest = 0;
      for (let frame = 0; frame * dt < 0.34; frame++) {
        const time = frame * dt,
          bite = 1 - time / 0.34;
        pose({ speed: 8, turn: 2, angry: true, bite });
        const point = centre();
        if (time < 0.065) closest = Math.min(closest, point.z);
        if (time < 0.1 || time > 0.26) continue;
        const [left, right] = teeth({ x: 0, y: 0.52, z: 0 }, 0, bite);
        expect(point.distanceTo(left.lerp(right, 0.5))).toBeLessThan(0.015);
        expect(joint("lipL").position.y - restLip).toBeGreaterThan(0.046);
        expect(joint("tongue").scale.z).toBeLessThan(0.32);
        expect(joint("head").position.distanceTo(restHead)).toBeLessThan(0.23);
        furthest = Math.max(furthest, point.z);
      }
      expect(furthest - closest).toBeGreaterThan(0.18);
    },
  );

  it.each([0, 2])(
    "crouches, bounds on both forelegs and snaps shut on a miss with lead %i",
    (id) => {
      const { pose, position, joint, dt } = rig(120, id);
      for (let i = 0; i < 120; i++) pose({});
      const limbs = ["FL", "FR", "BL", "BR"].flatMap((s) =>
        ["bend", "hock", "paw"].map((name) => joint(name + s)),
      );
      const lengths = limbs.map((l) => l.position.length());
      const hip = position("hip");
      const start = position("head");
      const forefeet = ["pawFL", "pawFR"].map(position);
      const ears = ["earL", "earR"].map(joint);
      let stretch = 0,
        deepest = 1,
        open = -1,
        shut = 1;
      for (let i = 0; i <= 41; i++) {
        const time = i * dt;
        pose({ bite: Math.max(0, 1 - time / 0.34), angry: true });
        const jaw = joint("jaw").rotation.x;
        limbs.forEach(
          (l, k) =>
            (stretch = Math.max(
              stretch,
              Math.abs(l.position.length() - lengths[k]),
            )),
        );
        if (time < 0.064) deepest = Math.min(deepest, position("hip").y);
        if (time < 0.16) open = Math.max(open, jaw);
        if (i === 18) {
          expect(position("head").z - start.z).toBeGreaterThan(0.13);
          for (const ear of ears) expect(ear.rotation.x).toBeLessThan(-0.55);
          for (const [k, s] of ["L", "R"].entries()) {
            expect(position("pawF" + s).z - forefeet[k].z).toBeGreaterThan(0.3);
            expect(position("pawF" + s).y).toBeGreaterThan(0.19);
            expect(position("pawB" + s).y).toBeCloseTo(0.094, 4);
          }
        }
        if (time >= 0.26 && time < 0.287) shut = Math.min(shut, jaw);
        if (i === 35) {
          const lead = id === 0 ? 1 : -1;
          expect(joint("head").rotation.y * lead).toBeGreaterThan(0.16);
          expect(joint("body").rotation.z * lead).toBeLessThan(-0.06);
          expect(jaw).toBeLessThan(-0.3);
        }
      }
      expect(hip.y - deepest).toBeGreaterThan(0.1);
      expect(open - shut).toBeGreaterThan(0.86);
      expect(stretch).toBeLessThan(1e-6);
    },
  );

  it.each([0.1, 0.15, 0.2])(
    "clamps the jaws as soon as the bite connects at %f s",
    (contact) => {
      const hit = rig(),
        miss = rig();
      for (let frame = 0; frame < 40; frame++) {
        const elapsed = frame / 120,
          age = elapsed - contact;
        const state = { bite: 1 - elapsed / 0.34, angry: true };
        hit.pose({ ...state, biteContact: age >= 0 ? age : undefined });
        miss.pose(state);
        const jaw = hit.joint("jaw").rotation.x;
        if (age <= 0) expect(jaw).toBeCloseTo(miss.joint("jaw").rotation.x, 5);
        if (age > 0.025 && age < 0.045)
          expect(jaw).toBeLessThan(miss.joint("jaw").rotation.x - 0.05);
        if (age >= 0.054 && elapsed < 0.29) expect(jaw).toBeLessThan(-0.25);
      }
    },
  );

  it.each([-1, 1])(
    "recoils from the incoming direction %i, then yields to the physics pose",
    (x) => {
      const hit = rig(),
        neutral = rig();
      const parts = rolledParts(new Quaternion());
      const state = { limp: 0.3, parts };
      hit.pose({ ...state, hit: { x, z: 0, age: 0.032 } });
      neutral.pose(state);
      expect(
        x * (hit.position("head").x - neutral.position("head").x),
      ).toBeGreaterThan(0.06);
      expect(hit.joint("upperL").rotation.x).toBeGreaterThan(0.9);
      expect(hit.joint("jaw").rotation.x).toBeGreaterThan(0.22);
      hit.pose({ limp: 1, parts, hit: { x, z: 0, age: 0.1 } });
      neutral.pose({ limp: 1, parts });
      for (const name of ["body", "head", "pawFL", "pawBR"]) {
        expect(
          hit.position(name).distanceTo(neutral.position(name)),
        ).toBeLessThan(0.001);
      }
    },
  );

  it("continues panting briefly after a sprint and settles back to rest", () => {
    const { joint, pose } = rig(60);
    for (let i = 0; i < 180; i++) pose({ speed: 9.1 });
    let peak = -Infinity,
      resting = -Infinity;
    for (let i = 0; i < 600; i++) {
      pose({});
      if (i < 45) peak = Math.max(peak, joint("jaw").rotation.x);
      if (i > 480) resting = Math.max(resting, joint("jaw").rotation.x);
    }
    expect(peak).toBeGreaterThan(0.07);
    expect(resting).toBeLessThan(0.01);
  });

  it("keeps projected hair off the eyes and nose, including the moving nostrils", () => {
    const { joint } = rig();
    const mesh = joint("Shortstack") as SkinnedMesh;
    const { _look, _coatmask, skinIndex } = mesh.geometry.attributes;
    const optics = new Set<string>();
    let contamination = 0;
    for (let i = 0; i < _look.count; i++) {
      if (_look.getW(i) < 0.45) continue;
      const jointName = mesh.skeleton.bones[skinIndex.getX(i)].name;
      const region = _look.getW(i) > 0.67 ? "nose" : "cornea";
      optics.add(region + "/" + jointName);
      contamination = Math.max(
        contamination,
        _coatmask.getX(i) + _coatmask.getY(i) + _coatmask.getZ(i),
      );
    }
    expect(optics).toEqual(
      new Set([
        "nose/head",
        "nose/nostrilL",
        "nose/nostrilR",
        "cornea/eyeL",
        "cornea/eyeR",
      ]),
    );
    expect(contamination).toBe(0);
  });

  it("withdraws the tongue inside the muzzle before the jaw closes", () => {
    const { pose, joint } = rig(60);
    const mesh = joint("Shortstack") as SkinnedMesh;
    const head = joint("head");
    const { skinIndex, position } = mesh.geometry.attributes;
    const tip = mesh.skeleton.bones.indexOf(
      mesh.skeleton.getBoneByName("tip")!,
    );
    const lips = mesh.skeleton.bones.map(
      (b) => b.name === "lipL" || b.name === "lipR",
    );
    let front = -1,
      lip = -1;
    for (let i = 0; i < skinIndex.count; i++) {
      if (
        lips[skinIndex.getX(i)] &&
        (lip < 0 || position.getZ(i) > position.getZ(lip))
      )
        lip = i;
      if (skinIndex.getX(i) !== tip) continue;
      if (front < 0 || position.getZ(i) > position.getZ(front)) front = i;
    }
    expect(front).toBeGreaterThan(-1);
    expect(lip).toBeGreaterThan(-1);
    const point = new Vector3();
    const forward = (index: number) => {
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
      return head.worldToLocal(point).z;
    };
    let extension = 0;
    let closed = 0;
    for (let tick = 0; tick < 360; tick++) {
      pose({});
      const reach = forward(front) - forward(lip);
      extension = Math.max(extension, reach);
      if (joint("jaw").rotation.x < -0.21) {
        closed++;
        expect(reach).toBeLessThan(-0.015);
      }
    }
    expect(closed).toBeGreaterThan(10);
    expect(extension).toBeGreaterThan(0.035);
  });

  it("keeps the whole tongue tip behind the upper incisors during a growl", () => {
    const { pose, joint } = rig(60);
    const mesh = joint("Shortstack") as SkinnedMesh;
    const { position, skinIndex, _look, color } = mesh.geometry.attributes;
    const tip: number[] = [];
    const teeth: number[] = [];
    // Isolate the enamel near the centreline of the upper jaw, excluding
    // the canines and the cheeks. Both lists refer to the shipped mesh.
    for (let i = 0; i < skinIndex.count; i++) {
      const owner = mesh.skeleton.bones[skinIndex.getX(i)].name;
      if (owner === "tip") tip.push(i);
      if (
        owner === "head" &&
        position.getZ(i) > 0.92 &&
        Math.abs(position.getX(i)) < 0.055 &&
        Math.abs(_look.getX(i) - 0.36) < 0.002 &&
        color.getX(i) > 0.37
      )
        teeth.push(i);
    }
    expect(tip.length).toBeGreaterThan(0);
    expect(teeth.length).toBeGreaterThan(0);
    const head = joint("head");
    const point = new Vector3();
    const local = head.matrixWorld.clone();
    const forward = (i: number) =>
      mesh.getVertexPosition(i, point).applyMatrix4(local).z;
    for (let tick = 0; tick < 120; tick++) {
      pose({ angry: true, speed: tick < 60 ? 0 : 8 });
      if (tick < 12 || tick % 4) continue;
      local.copy(head.matrixWorld).invert().multiply(mesh.matrixWorld);
      const margin =
        Math.min(...teeth.map(forward)) - Math.max(...tip.map(forward));
      expect(margin).toBeGreaterThan(0.02);
    }
  });

  it("tracks a moving target without crossing the eyes at rest", () => {
    const { pose, joint } = rig(60);
    const left = joint("eyeL").rotation;
    const right = joint("eyeR").rotation;
    for (let i = 0; i < 180; i++) {
      pose({ attentive: true, gazeYaw: i < 60 ? 0 : Math.sin(i / 10) });
      if (i < 60) {
        expect(Math.max(Math.abs(left.y), Math.abs(right.y))).toBeLessThan(
          0.03,
        );
      }
      expect(Math.abs(left.y - right.y)).toBeLessThan(0.05);
      expect(Math.abs(left.x - right.x)).toBeLessThan(0.01);
    }
  });

  it("keeps the neckband against the ruff during turns, gallops and dancing", () => {
    const { joint, pose } = rig(60);
    const mesh = joint("Shortstack") as SkinnedMesh;
    const { position, _look, _coatmask } = mesh.geometry.attributes;
    // Sample the clearance at each section of fabric. Long hairs can slide
    // along the weave in a bow, so consider the nearest local tuft per pose.
    const cloth: number[] = [];
    const coat: number[] = [];
    for (let i = 0; i < position.count; i++) {
      if (_coatmask.getW(i) === 0) {
        if (_look.getZ(i) > 0.9) cloth.push(i);
      } else if (
        _look.getX(i) > 0.87 &&
        position.getY(i) > 0.55 &&
        position.getY(i) < 0.93 &&
        position.getZ(i) > 0.12
      ) {
        coat.push(i);
      }
    }
    expect(cloth.length).toBeGreaterThan(0);
    const a = new Vector3();
    const b = new Vector3();
    const pairs = cloth
      .filter((_, i) => i % 107 === 0)
      .map((fabric) => {
        a.fromBufferAttribute(position, fabric);
        const tuft = [];
        for (const i of coat) {
          const d = a.distanceToSquared(b.fromBufferAttribute(position, i));
          if (d < 0.035 ** 2) tuft.push(i);
        }
        return { fabric, tuft };
      });
    let separation = 0;
    for (let frame = 0; frame < 600; frame++) {
      pose({
        dance: frame < 480 ? (frame + 1) / 60 : 0,
        speed: frame < 480 ? 0 : 8,
        turn: frame < 480 ? 0 : 3.2 * Math.sin(frame / 10),
        attentive: frame >= 480,
        gazeYaw: Math.cos(frame / 11),
      });
      if (frame % 3) continue;
      for (const { fabric, tuft } of pairs) {
        mesh.getVertexPosition(fabric, a);
        let closest = Infinity;
        for (const hair of tuft) {
          mesh.getVertexPosition(hair, b);
          closest = Math.min(closest, a.distanceToSquared(b));
        }
        separation = Math.max(separation, Math.sqrt(closest));
      }
    }
    expect(separation).toBeLessThan(0.024);
  });

  it("uses the registered coat maps with or without the neckwear", () => {
    const get = (color: number) =>
      createDog(0, color, 0).root.getObjectByName("Shortstack") as SkinnedMesh;
    const natural = get(-1),
      dressed = get(0xff0000);
    const g = natural.geometry,
      mask = g.getAttribute("_coatmask"),
      uv = g.getAttribute("_projection");
    const count = g.drawRange.count;
    expect(g.index).toBe(dressed.geometry.index);
    expect(count).toBeLessThan(g.index!.count);
    expect(count).toBeGreaterThan(g.index!.count * 0.92);
    expect(mask.count).toBe(g.getAttribute("position").count);
    expect(uv.count).toBe(mask.count);
    let misplaced = 0;
    for (let i = 0; i < g.index!.count; i++) {
      if (mask.getW(g.index!.getX(i)) !== (i < count ? 1 : 0)) misplaced++;
    }
    expect(misplaced).toBe(0);
  });

  it.each(["ruff", "coat"])(
    "keeps the original resolution of the %s map in game",
    async (name) => {
      const source = new Bun.Image(`assets/royale/dog/${name}.png`);
      const coat = new Bun.Image(`public/royale/dog/${name}.webp`);
      const { width, height } = await source.metadata();
      expect(width).toBeGreaterThan(1500);
      expect(height).toBeGreaterThan(800);
      expect(await coat.metadata()).toEqual({ width, height, format: "webp" });
    },
  );
});

describe("undocked tail", () => {
  it("binds the groom to the full chain and leaves the white flag outside the saddle", () => {
    const { joint } = rig();
    const mesh = joint("Shortstack") as SkinnedMesh;
    const { position, color, skinIndex, _look, _coatmask } =
      mesh.geometry.attributes;
    const links = Array.from({ length: 7 }, (_, i) => joint("tail" + i));
    const owners = new Set();
    for (const [i, link] of links.entries()) {
      expect(link.parent).toBe(links[i - 1] ?? joint("hip"));
      if (i) expect(link.position.length()).toBeCloseTo(0.108, 6);
    }
    let white = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) > -0.745) continue;
      owners.add(mesh.skeleton.bones[skinIndex.getX(i)]);
      if (
        position.getZ(i) < -1.43 &&
        color.getZ(i) > 0.62 &&
        _look.getY(i) < 0.01 &&
        _coatmask.getZ(i) < 0.01
      )
        white++;
    }
    expect(links.every((link) => owners.has(link))).toBe(true);
    expect(white).toBeGreaterThan(150);
  });

  it.each([30, 60, 120])(
    "transmits a wag from the base to the tip at %i Hz",
    (hz) => {
      const { pose, position, joint } = rig(hz);
      const tip = () => joint("tail6").localToWorld(new Vector3(0, 0, -0.108));
      let minX = 0,
        maxX = 0,
        lag = 0,
        fastest = 0;
      let before = tip();
      for (let i = 0; i < 3 * hz; i++) {
        pose({ attentive: true });
        const end = tip();
        if (i > hz) {
          const x = end.x - position("tail0").x;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          fastest = Math.max(fastest, end.distanceTo(before) * hz);
          const base = position("tail1").x - position("tail0").x;
          if (base * x < 0 && Math.abs(x) > 0.035) lag++;
        }
        before = end;
      }
      expect(maxX - minX).toBeGreaterThan(0.53);
      expect(fastest).toBeLessThan(8);
      expect(lag).toBeGreaterThan(hz * 0.15);
    },
  );

  it("keeps the white tip clear of the floor through the complete dance and an interrupted spin", () => {
    const { pose, joint, dt } = rig(60);
    const tip = () => joint("tail6").localToWorld(new Vector3(0, 0, -0.108));
    let before = tip(),
      fastest = 0,
      clearance = Infinity;
    for (let i = 1; i <= 925; i++) {
      pose({ dance: i < 836 ? i * dt : 0 });
      const end = tip();
      if (i > 1) fastest = Math.max(fastest, end.distanceTo(before) / dt);
      clearance = Math.min(clearance, end.y);
      before = end;
    }
    expect(fastest).toBeLessThan(17);
    expect(clearance).toBeGreaterThan(0.06);
  });

  it("varies the cadence across the pack and balances against a turn", () => {
    const count = (id: number, turn: number) => {
      const { pose, position } = rig(60, id);
      let crossings = 0,
        prior = 0,
        mean = 0;
      for (let i = 0; i < 240; i++) {
        pose({ speed: turn ? 8 : 0, turn, attentive: true });
        const dx = position("tail6").x - position("tail0").x;
        if (prior * dx < 0) crossings++;
        prior = dx;
        mean += dx / 240;
      }
      return { crossings, mean };
    };
    expect(count(1, 0).crossings).toBeGreaterThan(count(3, 0).crossings);
    expect(count(0, 4).mean - count(0, -4).mean).toBeGreaterThan(0.32);
  });

  it("lets the brush drop under the canopy and slide over the floor during a roll", () => {
    const { pose, joint, position } = rig(60);
    const mesh = joint("Shortstack") as SkinnedMesh;
    const vertices = mesh.geometry.attributes.position;
    const brush = [];
    for (let i = 0; i < vertices.count; i += 19)
      if (vertices.getZ(i) < -0.88) brush.push(i);
    const p = new Vector3();
    const end = () => position("tail6").y;
    for (let i = 0; i < 60; i++)
      pose({ airborne: true, verticalSpeed: -10, clearance: 30 });
    const free = end();
    for (let i = 0; i < 60; i++)
      pose({ airborne: true, verticalSpeed: -3, clearance: 22, suspension: 1 });
    expect(free - end()).toBeGreaterThan(0.28);
    let minimum = 1;
    const axis = new Vector3(0, 0, 1);
    for (let i = 0; i <= 120; i++) {
      const parts = rolledParts(
        new Quaternion().setFromAxisAngle(axis, (i * Math.PI) / 60),
      );
      pose({ limp: 1, parts, groundHeight: () => 0 });
      for (const v of brush)
        minimum = Math.min(minimum, mesh.getVertexPosition(v, p).y);
    }
    expect(minimum).toBeGreaterThan(-0.02);
  });
});
