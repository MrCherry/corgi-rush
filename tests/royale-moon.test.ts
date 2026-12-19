import { expect, it, vi } from "bun:test";
import { Box3, Mesh, Scene, Texture, TextureLoader, Vector3 } from "three";
import { makeRegolith } from "../src/royale/moon/regolith";
import { makeOutpost } from "../src/royale/moon/outpost";

import { addEquipment } from "../src/royale/moon/surface";
import { elevationAt } from "../src/royale/ground";
import { Structure } from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";
import { decorateLodge } from "../src/royale/moon/architecture";

it("keeps glazed growing pods beyond the playable lunar surface", () => {
  const scene = new Scene();
  makeOutpost(scene, 192, () => 0.5);
  const glazing = scene.children.filter(
    (part) => part instanceof Mesh && part.material.transparent,
  );
  expect(glazing.length).toBeGreaterThan(0);
  for (const pod of glazing) {
    const bounds = new Box3().setFromObject(pod);
    expect(bounds.distanceToPoint(new Vector3())).toBeGreaterThan(192);
    expect(bounds.getSize(new Vector3()).y).toBeGreaterThan(3);
  }
});

it.each(["pine", "birch", "rock"] as const)(
  "anchors %s cover to lunar terrain",
  (kind) => {
    const scene = new Scene();
    const x = 48,
      z = 33;
    addEquipment(scene, [
      {
        x,
        z,
        kind,
        height: kind === "rock" ? 2 : 8,
        r: kind === "rock" ? 1.5 : 0.31,
      },
    ]);
    const bounds = new Box3().setFromObject(scene);
    expect(bounds.containsPoint(new Vector3(x, elevationAt(5, x, z), z))).toBe(
      true,
    );
    expect(bounds.max.y - elevationAt(5, x, z)).toBeGreaterThan(
      kind === "rock" ? 1.9 : 5,
    );
  },
);

it("removes external pressure fittings with the corresponding cutaway walls", () => {
  const h = shelters(5)[0];
  const b = new Structure(h.width, h.depth, h.height);
  decorateLodge(b, h, 0, 0x48677a);
  const { geo, cut } = b.build();
  expect(geo.drawRange.count).toBeGreaterThan(0);
  cut(30, 2);
  expect(geo.drawRange.count).toBe(0);
});

it("builds a finite lunar horizon and hides distant gravel during flight", () => {
  const scene = new Scene();
  const loader = new TextureLoader();
  vi.spyOn(loader, "load").mockImplementation(() => new Texture());
  let seed = 326;
  const update = makeRegolith(
    scene,
    loader,
    192,
    () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  );
  const bounds = new Box3().setFromObject(scene);
  expect(bounds.max.y).toBeGreaterThan(30);
  expect(bounds.max.y).toBeLessThan(100);
  update(new Vector3());
  const nearby = scene.children.filter((child) => child.visible).length;
  update(new Vector3(0, 250, 0));
  expect(scene.children.filter((child) => child.visible).length).toBeLessThan(
    nearby,
  );
});
