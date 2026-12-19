import { readFileSync } from "node:fs";
import { Vector3, SkinnedMesh } from "three";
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

it.each([0, 1.1, 7.1])(
  "supports each paw on the actual pad mesh at %f units/s",
  (speed) => {
    const { root, pose } = createDog(0, -1, 0);
    const mesh = root.getObjectByName("Shortstack") as SkinnedMesh;
    const { position, skinIndex, _look } = mesh.geometry.attributes;
    const paws = mesh.skeleton.bones
      .filter((b) => b.name.startsWith("paw"))
      .map((bone) => ({
        bone,
        origin: bone.getWorldPosition(new Vector3()),
        sole: [] as { index: number; pad: number }[],
        heights: new Float64Array(5),
        contacts: 0,
        lowest: Infinity,
        gap: 0,
        clearance: 0,
      }));
    expect(paws).toHaveLength(4);
    // Measure the heel and four toe pads independently in the bind pose.
    // Coat and claws count for penetration but cannot substitute for a pad.
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) > 0.055) continue;
      const owner = mesh.skeleton.bones[skinIndex.getX(i)];
      const paw = paws.find((p) => p.bone === owner);
      if (!paw) continue;
      let pad = -1;
      if (Math.abs(_look.getW(i) - 0.375) < 0.025 && position.getY(i) < 0.012) {
        const x = position.getX(i) - paw.origin.x,
          z = position.getZ(i) - paw.origin.z;
        pad = z < 0.05 ? 0 : x < -0.042 ? 1 : x < 0 ? 2 : x < 0.042 ? 3 : 4;
      }
      paw.sole.push({ index: i, pad });
    }
    const point = new Vector3();
    const dt = 1 / 60;
    for (let frame = 0; frame < 144; frame++) {
      root.position.z = speed * dt * frame;
      pose({
        time: frame * dt,
        dt,
        speed,
        turn: 0,
        bite: 0,
        dance: 0,
        limp: 0,
        angry: false,
        airborne: false,
      });
      if (frame < 48) continue;
      root.updateMatrixWorld(true);
      for (const paw of paws) {
        paw.heights.fill(Infinity);
        for (const { index, pad } of paw.sole) {
          const y = mesh
            .getVertexPosition(index, point)
            .applyMatrix4(mesh.matrixWorld).y;
          paw.lowest = Math.min(paw.lowest, y);
          if (pad >= 0) paw.heights[pad] = Math.min(paw.heights[pad], y);
        }
        paw.clearance = Math.max(paw.clearance, Math.min(...paw.heights));
        if (point.setFromMatrixPosition(paw.bone.matrixWorld).y <= 0.09400001) {
          paw.contacts++;
          paw.gap = Math.max(paw.gap, ...paw.heights.map(Math.abs));
        }
      }
    }
    for (const paw of paws) {
      expect(paw.contacts, paw.bone.name).toBeGreaterThan(8);
      expect(paw.gap, paw.bone.name).toBeLessThan(0.0001);
      expect(paw.lowest, paw.bone.name).toBeGreaterThan(-0.0001);
      if (speed) expect(paw.clearance, paw.bone.name).toBeGreaterThan(0.02);
    }
  },
);

it("varies rival fur strand by strand without changing the hero or neighbouring dogs", () => {
  const hero = createDog(0, 0xbb0000, 0);
  const a = createDog(1, 0xaa00ff, 0),
    b = createDog(2, 0xbbffaa, 1);
  const mesh = (dog: typeof hero) =>
    (dog.root.getObjectByName("Shortstack") as SkinnedMesh).geometry;
  const full = mesh(hero).index!.count;
  const ga = mesh(a),
    gb = mesh(b);
  expect(ga.index).toBe(gb.index);
  expect(ga.attributes.position).toBe(mesh(hero).attributes.position);
  const low = gb.drawRange.count;
  expect(low).toBeLessThan(full);
  let last = low;
  for (let n = 0; n <= 100; n++) {
    a.updateCoat(0.17 + 0.004 * n, 0);
    const count = ga.drawRange.count;
    expect(count % 3).toBe(0);
    expect(count).toBeGreaterThanOrEqual(last);
    expect(count - last).toBeLessThan(0.016 * (full - low));
    last = count;
  }
  expect(last).toBe(full);
  expect(gb.drawRange.count).toBe(low);
  a.updateCoat(0, 1);
  expect(ga.drawRange.count).toBe(low);
});

it.each([-1, 0xee3366])(
  "keeps the neckwear choice %i on simplified distant rivals and restores the close model",
  (color) => {
    const dog = createDog(1, color, 0);
    const mesh = dog.root.getObjectByName("Shortstack");
    if (!(mesh instanceof SkinnedMesh)) throw new Error("Missing dog skin");
    const full = mesh.geometry;
    dog.updateCoat(0.06, 0, true);
    const reduced = mesh.geometry;
    const drawn = Math.min(reduced.drawRange.count, reduced.index!.count);
    expect(drawn).toBeLessThan(full.index!.count / 5);
    expect(drawn).toBeGreaterThan(0);
    expect(reduced.attributes.position).toBe(full.attributes.position);
    const mask = reduced.getAttribute("_coatmask");
    const hasScarf = reduced
      .index!.array.subarray(0, drawn)
      .some((i) => !mask.getW(i));
    expect(hasScarf).toBe(color >= 0);

    dog.updateCoat(0.6, 0, true);
    expect(mesh.geometry).toBe(full);
    dog.updateCoat(0.04, 0, true);
    expect(mesh.geometry).toBe(reduced);
    dog.updateCoat(0.04, 0, false);
    expect(mesh.geometry).toBe(full);
  },
);
