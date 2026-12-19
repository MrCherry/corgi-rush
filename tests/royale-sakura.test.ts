import { expect, it, vi } from "vitest";
import * as T from "three";
import { makeSakura } from "../src/royale/sakura";
import { regions } from "../src/royale/regions";
import { plantGardens } from "../src/royale/sakura/gardens";
import { decorateLodge } from "../src/royale/sakura/architecture";
import { Structure, roof } from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";
import { groves } from "../src/royale/groves";
import { elevationAt } from "../src/royale/ground";

it("keeps the pagoda across the water and its spire visible above the treeline", () => {
  const scene = new T.Scene();
  const textures = vi
    .spyOn(T.TextureLoader.prototype, "load")
    .mockImplementation(() => new T.Texture());
  const radius = regions[4].size;
  try {
    const sky = makeSakura(scene, { shadowMap: {} } as T.WebGLRenderer, radius);
    sky.update(1, 0, new T.Vector3());
    const temple = scene.getObjectByName("Sound pagoda");
    expect(temple).toBeDefined();
    const bounds = new T.Box3().setFromObject(temple!);
    expect(bounds.distanceToPoint(new T.Vector3())).toBeGreaterThan(radius);
    expect(bounds.max.y).toBeGreaterThan(20);
  } finally {
    textures.mockRestore();
  }
});

it("keeps tree cover when distant blossom sprays disappear", () => {
  const scene = new T.Scene();
  const trees = groves(0);
  const map = new T.Texture();
  const update = plantGardens(scene, trees, map, () => 0.5);
  const cherry = trees.find((t) => t.kind === "pine")!;
  const base = new T.Vector3(
    cherry.x,
    elevationAt(4, cherry.x, cherry.z),
    cherry.z,
  );
  const sprays = scene.children.filter(
    (m) => m instanceof T.Mesh && m.material.map === map,
  );
  update(base);
  expect(sprays.some((m) => m.visible)).toBe(true);
  update(new T.Vector3(800, 0, 800));
  expect(sprays.some((m) => m.visible)).toBe(false);
  const ray = new T.Raycaster(
    base.clone().add(new T.Vector3(0, 1, 1)),
    new T.Vector3(0, 0, -1),
    0,
    1,
  );
  expect(
    ray.intersectObjects(scene.children.filter((m) => m.visible)).length,
  ).toBeGreaterThan(0);
});

it("leaves the shop entrances open and cuts away both facades and eaves indoors", () => {
  const homes = shelters(4);
  expect(homes.length).toBeGreaterThan(0);
  homes.forEach((h, index) => {
    const b = new Structure(h.width, h.depth, h.height);
    decorateLodge(b, h, index, 0x762125);
    const { geo, cut } = b.build();
    cut(0, 2);
    expect(geo.drawRange.count).toBeGreaterThan(0);
    const p = geo.attributes.position;
    const jamb = h.width / 2 - h.walls[1].w;
    let clearance = Infinity;
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) < 2.7) clearance = Math.min(clearance, Math.abs(p.getX(i)));
    expect(clearance).toBeGreaterThanOrEqual(jamb - 0.001);
    cut((1 << roof) | (1 << 3) | (1 << 4), 2);
    expect(geo.drawRange.count).toBe(0);
  });
});
