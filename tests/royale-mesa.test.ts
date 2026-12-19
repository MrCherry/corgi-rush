import { expect, it, vi } from "vitest";
import * as T from "three";
import { makeMesa } from "../src/royale/mesa";
import { decorateLodge } from "../src/royale/mesa/architecture";
import { plantDesert } from "../src/royale/mesa/vegetation";
import { Structure, roof } from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";
import { elevationAt } from "../src/royale/ground";
import { regions } from "../src/royale/regions";

function getPlants(scene: T.Scene, name: string) {
  const mesh = scene.getObjectByName(name);
  if (!(mesh instanceof T.InstancedMesh)) throw Error("Missing " + name);
  return mesh;
}

function createRedrock() {
  const scene = new T.Scene();
  const loader = vi
    .spyOn(T.TextureLoader.prototype, "load")
    .mockImplementation(() => new T.Texture());
  const renderer = { shadowMap: {} } as T.WebGLRenderer;
  try {
    const landscape = makeMesa(scene, renderer, regions[3].size);
    return { scene, ...landscape };
  } finally {
    loader.mockRestore();
  }
}

it("runs the ore tram outside the landing zone and leaves scrub behind on the climb", () => {
  const { scene, update } = createRedrock();
  const cart = scene.getObjectByName("Ore bucket");
  if (!cart) throw Error("Missing ore bucket");
  const scrub = getPlants(scene, "Desert grass");
  const eye = new T.Vector3(25, 2, 18);
  update(0, 0, eye);
  expect(scrub.count).toBeGreaterThan(0);
  const from = cart.getWorldPosition(new T.Vector3());
  eye.y = 96;
  update(2, 2, eye);
  const to = cart.getWorldPosition(new T.Vector3());
  expect(to.distanceTo(from)).toBeGreaterThan(1);
  expect(Math.hypot(to.x, to.z)).toBeGreaterThan(regions[3].size);
  expect(scrub.count).toBe(0);
});

it("keeps every frontier storefront above the doorway and off the walkable roof", () => {
  const heights = new Set<number>();
  for (const [index, home] of shelters(3).entries()) {
    const b = new Structure(home.width, home.depth, home.height);
    decorateLodge(b, home, index, 0x86503b);
    const { geo, cut } = b.build();
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    expect(box.min.y).toBeGreaterThan(2.6);
    heights.add(Math.round((box.max.y - home.height) * 10));
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > home.height && Math.abs(pos.getZ(i)) < home.depth / 2)
        throw new Error("Storefront covers the walkable roof");
    }

    const skyline = geo.drawRange.count;
    expect(skyline).toBeGreaterThan(0);
    cut(0, 2);
    expect(geo.drawRange.count).toBeGreaterThan(skyline);
    cut(1 << roof, 2);
    expect(geo.drawRange.count).toBe(0);
  }
  expect(heights.size).toBeGreaterThanOrEqual(3);
});

it("anchors both kinds of desert tree and sandstone to their solid cover", () => {
  const scene = new T.Scene();
  const trees = [
    { kind: "pine", x: 40, z: 72, r: 0.31, height: 8 },
    { kind: "birch", x: 38, z: 95, r: 0.37, height: 11 },
    { kind: "rock", x: 42, z: 86, r: 1.75, height: 2.5 },
  ] as const;
  plantDesert(scene, trees, () => new T.Texture());

  const plants = ["Saguaro", "Joshua tree"].map((name) =>
    getPlants(scene, name),
  );
  for (const [index, obj] of plants.entries()) {
    const { x, z } = trees[index];
    expect(obj.castShadow).toBe(true);
    const matrix = obj.instanceMatrix.array;
    expect(matrix[12]).toBeCloseTo(x);
    expect(matrix[13]).toBeCloseTo(elevationAt(3, x, z));
    expect(matrix[14]).toBeCloseTo(z);
  }

  const stone = scene.getObjectByName("Sandstone");
  if (!(stone instanceof T.Mesh)) throw Error("Missing sandstone");
  stone.geometry.computeBoundingBox();
  const { x, z } = trees[2];
  const base = new T.Vector3(x, elevationAt(3, x, z), z);
  expect(stone.geometry.boundingBox!.containsPoint(base)).toBe(true);
});

it("keeps the high canyon walls visible on the wider horizon", () => {
  const { scene } = createRedrock();
  const cliffs = scene.getObjectByName("Redrock cliffs");
  if (!(cliffs instanceof T.Mesh)) throw Error("Missing canyon cliffs");
  cliffs.geometry.computeBoundingBox();
  expect(cliffs.geometry.boundingBox!.max.y).toBeGreaterThan(35);
});
