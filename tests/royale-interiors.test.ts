import { beforeAll, expect, it, vi } from "bun:test";
import * as T from "three";
import { makeLodges } from "../src/royale/lodges";
import { houseWorld, shelters, type Shelter } from "../src/royale/shelters";

const scene = new T.Scene();
const homes = shelters(0);
let village: Awaited<ReturnType<typeof makeLodges>>, meshes: T.Mesh[];

beforeAll(async () => {
  // Exercise the real procedural mesh and Three raycaster without a DOM.
  const load = vi
    .spyOn(T.TextureLoader.prototype, "load")
    .mockImplementation(() => new T.Texture());
  try {
    village = await makeLodges(scene, 0);
    scene.updateMatrixWorld(true);
    meshes = scene.children.filter((m): m is T.Mesh => m instanceof T.Mesh);
  } finally {
    load.mockRestore();
  }
});

function at(h: Shelter, x: number, y: number, z: number) {
  const pos = houseWorld(h, x, z);
  return new T.Vector3(pos.x, h.y + y, pos.z);
}

it("keeps all 32 passages open and shows the whole room through the doorway", () => {
  expect(meshes).toHaveLength(homes.length);
  expect(village.bounds).toHaveLength(homes.length);
  for (const [i, h] of homes.entries()) {
    const m = meshes[i];
    const feet = at(h, 0, 0, 0);
    village.update(feet, at(h, 0.82, 1.67, -1));
    expect(m.geometry.drawRange.count).toBe(m.geometry.index!.count);
    village.update(feet, at(h, 0, 1.78, h.depth / 2 + 1));
    expect(m.geometry.drawRange.count).toBe(m.geometry.index!.count);
    const eye = at(h, 0, 0.91, -h.depth / 2 - 1);
    const path = new T.Raycaster(
      eye,
      new T.Vector3(h.sin, 0, h.cos),
      0,
      h.depth + 2,
    );
    expect(path.intersectObject(m)).toHaveLength(0);
  }
});

it("preserves the ceiling above a ground-level camera beneath each landing", () => {
  for (const [i, h] of homes.entries()) {
    if (!h.loft) continue;
    const { x, z } = h.loft.prize;
    const eye = at(h, x, 1.43, z);
    expect(village.update(at(h, x, 0, z), eye)).toBeUndefined();
    const ray = new T.Raycaster(eye, new T.Vector3(0, 1, 0));
    const hits = ray.intersectObject(meshes[i], false);
    expect(hits[0].point.y - h.y).toBeCloseTo(h.loft.height - 0.2, 1);
    expect(
      hits.some((hit) => Math.abs(hit.point.y - h.y - h.height) < 0.08),
    ).toBe(true);
    expect(village.update(at(h, x, 0, z), at(h, 0, 9, 0))).toBe(h);
  }
});

it("sees through the lower and upper panes without opaque walls behind the glass", () => {
  for (const [i, h] of homes.entries()) {
    const mesh = meshes[i];
    village.update(at(h, 0, 0, 0), at(h, 0, 1.7, 1));
    const casements = [
      [h.walls[2].x, 1.68],
      [-h.walls[2].x, 1.68],
    ];
    if (h.loft) casements.push([(h.width - 0.23) * 0.375 + 0.17, 4.52]);
    for (const [x, y] of casements) {
      const eye = at(h, x, y, h.depth / 2 - 1.1);
      const ray = new T.Raycaster(eye, new T.Vector3(h.sin, 0, h.cos), 0, 1.4);
      const hits = ray.intersectObject(mesh);
      expect(hits.length).toBeGreaterThan(0);
      for (const hit of hits) {
        expect(hit.object.visible).toBe(true);
        const mat = (hit.object as T.Mesh<T.BufferGeometry, T.Material>)
          .material;
        expect(mat.transparent && !mat.depthWrite).toBe(true);
      }
    }
  }
});
