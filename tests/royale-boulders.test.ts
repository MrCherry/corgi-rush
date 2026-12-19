import { expect, it, vi } from "bun:test";
import { TextureLoader, Texture, Scene, Raycaster, Vector3 } from "three";
import { boulders } from "../src/royale/valley/boulders";
import { groves } from "../src/royale/groves";
import { elevationAt } from "../src/royale/ground";

it("draws the Sakura granite on the local rock colliders at ground level", () => {
  const loader = new TextureLoader();
  vi.spyOn(loader, "load").mockImplementation(() => new Texture());
  const scene = new Scene();
  boulders(scene, loader, () => 0.5, 4);

  const ray = new Raycaster();
  const rocks = groves(4).filter((entry) => entry.kind === "rock");
  expect(rocks.length).toBeGreaterThan(5);
  for (const rock of rocks.slice(0, 5)) {
    const { x, z, height } = rock;
    const ground = elevationAt(4, x, z);
    ray.set(new Vector3(x, ground + height + 1, z), new Vector3(0, -1, 0));
    const [hit] = ray.intersectObjects(scene.children);
    expect(hit?.point.y).toBeCloseTo(ground + height, 1);
  }
});
