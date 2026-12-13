import { SkinnedMesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { makeCat } from "../src/royale/cat-model";

describe("house cat animation", () => {
  it("shares the coat geometry but poses each cat independently", () => {
    const a = makeCat(0),
      b = makeCat(1);
    const first = a.root.children[0] as SkinnedMesh,
      other = b.root.children[0] as SkinnedMesh;
    expect(first.geometry).toBe(other.geometry);
    expect(first.skeleton).not.toBe(other.skeleton);
    expect(first.material).not.toBe(other.material);
    a.pose(1, 1, 0, 1);
    expect(a.root.getObjectByName("jaw")!.rotation.x).toBeGreaterThan(0.5);
    expect(b.root.getObjectByName("jaw")!.rotation.x).toBeLessThan(0);
  });

  it.each([-1, 1])(
    "reaches the target with paw %i and keeps its support paw planted",
    (side) => {
      const { root, pose } = makeCat(3);
      const paw = root.getObjectByName("paw" + side)!;
      const support = root.getObjectByName("paw" + -side)!;
      const start = support.getWorldPosition(new Vector3());
      for (let frame = 0; frame <= 100; frame++) {
        pose(1 + frame / 150, 1, frame / 100, side);
        expect(
          support.getWorldPosition(new Vector3()).distanceTo(start),
        ).toBeLessThan(1e-5);
        if (frame === 42) {
          const toe = paw.localToWorld(new Vector3(0, 0, 0.13));
          expect(toe.z).toBeGreaterThan(0.96);
          expect(toe.y).toBeGreaterThan(0.43);
          expect(Math.abs(toe.x)).toBeLessThan(0.16);
        }
      }
    },
  );

  it("uses diagonal steps and keeps planted feet still at 2 m/s", () => {
    const { root, pose } = makeCat(0);
    const foot = (name: string) =>
      root.getObjectByName(name)!.getWorldPosition(new Vector3());
    pose(0, 0, 0, 1, 1);
    const fore = foot("paw1"),
      rear = foot("hind-1");
    const time = 0.08;
    root.position.z = 2 * time;
    pose(time, 0, 0, 1, 1);
    expect(foot("paw1").distanceTo(fore)).toBeLessThan(1e-5);
    expect(foot("hind-1").distanceTo(rear)).toBeLessThan(1e-5);
    expect(foot("paw-1").y).toBeGreaterThan(0.15);
    expect(foot("hind1").y).toBeGreaterThan(0.15);
  });
});
