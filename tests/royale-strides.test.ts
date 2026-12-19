import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, expect, it, vi } from "bun:test";
import { loadDogs } from "../src/royale/dog";

let createDog: Awaited<ReturnType<typeof loadDogs>>;
beforeAll(async () => {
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

const ids = Array.from({ length: 16 }, (_, i) => i);
const spread = (a: number[]) => Math.max(...a) - Math.min(...a);
const hz = 60,
  dt = 1 / hz;
function sample(id: number, speed: number) {
  const { root, pose } = createDog(id, 0x444444, 0);
  const feet = ["FL", "FR", "BL", "BR"].map(
    (k) => root.getObjectByName("paw" + k)!,
  );
  const body = root.getObjectByName("body")!;
  const head = root.getObjectByName("head")!;
  const ear = root.getObjectByName("earL")!;
  const previous = feet.map(() => new Vector3());
  const paw = new Vector3();
  const pad = new Vector3();
  let lowest = Infinity;
  const landings: number[] = [];
  let contacts = 0,
    slip = 0,
    highest = 0,
    reach = 0,
    width = 0,
    stance = 0;
  let headTilt = 0,
    bodyTilt = 0,
    earTilt = 0;
  for (let i = 0; i < 6 * hz; i++) {
    const time = i * dt;
    root.position.z = speed ? time * speed : 142 - time * 12;
    pose({
      time,
      dt,
      bite: 0,
      dance: 0,
      speed,
      turn: 0,
      angry: false,
      limp: 0,
      airborne: false,
      rampDistance: speed ? undefined : 1.75,
    });
    if (i < hz) continue;
    root.updateMatrixWorld(true);
    for (const [j, foot] of feet.entries()) {
      paw.setFromMatrixPosition(foot.matrixWorld);
      // The forward pad sweeps below its pivot as the wrist folds.
      pad.set(0.023, -0.097, 0.162).applyMatrix4(foot.matrixWorld);
      lowest = Math.min(lowest, pad.y);
      const relative = paw.z - root.position.z;
      // Waiting passengers travel with the aircraft, running feet
      // should remain fixed in world coordinates during stance.
      if (!speed) paw.z = relative;
      const last = previous[j];
      if (paw.y <= 0.09400001 && i > hz) {
        if (last.y <= 0.09400001) {
          contacts++;
          slip = Math.max(slip, paw.distanceTo(last));
        } else if (j === 0) landings.push(time);
      }
      last.copy(paw);
      if (j === 0) {
        highest = Math.max(highest, paw.y);
        reach = Math.max(reach, relative);
      }
    }
    width = previous[0].x - previous[1].x;
    stance = previous[0].z - previous[1].z;
    headTilt = Math.max(headTilt, Math.abs(head.rotation.z));
    bodyTilt = Math.max(bodyTilt, Math.abs(body.rotation.z));
    earTilt = Math.max(earTilt, Math.abs(ear.rotation.x));
  }
  // Estimate cadence from whole cycles. A different starting frame
  // of the very same animation would have essentially the same rate.
  const cadence = speed
    ? (landings.length - 1) / (landings.at(-1)! - landings[0])
    : 0;
  return {
    cadence,
    highest,
    reach,
    lowest,
    contacts,
    slip,
    width,
    stance,
    headTilt,
    bodyTilt,
    earTilt,
  };
}

it.each([1.1, 3.8, 7.1])(
  "varies the gait under identical input without skating at %f units/s",
  (speed) => {
    const pack = ids.map((id) => sample(id, speed));
    expect(spread(pack.map((p) => p.cadence))).toBeGreaterThan(0.21);
    expect(spread(pack.map((p) => p.highest))).toBeGreaterThan(0.026);
    expect(spread(pack.map((p) => p.reach))).toBeGreaterThan(0.024);
    expect(spread(pack.map((p) => p.headTilt))).toBeGreaterThan(0.015);
    expect(spread(pack.map((p) => p.bodyTilt))).toBeGreaterThan(0.015);
    expect(spread(pack.map((p) => p.earTilt))).toBeGreaterThan(0.065);
    for (const dog of pack) {
      expect(dog.lowest).toBeGreaterThan(-0.01);
      expect(dog.contacts).toBeGreaterThan(hz * 2);
      expect(dog.slip).toBeLessThan(0.0001);
    }
  },
);
it("rests on different diagonals and shifts weight without sliding on the moving deck", () => {
  const pack = ids.map((id) => sample(id, 0));
  expect(spread(pack.map((p) => p.width))).toBeGreaterThan(0.07);
  expect(spread(pack.map((p) => p.stance))).toBeGreaterThan(0.14);
  expect(spread(pack.map((p) => p.headTilt))).toBeGreaterThan(0.06);
  expect(spread(pack.map((p) => p.bodyTilt))).toBeGreaterThan(0.015);
  expect(spread(pack.map((p) => p.earTilt))).toBeGreaterThan(0.03);
  for (const dog of pack) {
    expect(dog.contacts).toBe(4 * (5 * hz - 1));
    expect(dog.slip).toBeLessThan(0.0001);
  }
});
it("repeats a corgi's gait across fresh instances", () => {
  expect(sample(9, 4)).toEqual(sample(9, 4));
});
