import { SkinnedMesh, Vector3 } from "three";
import { describe, expect, it } from "bun:test";
import { makeCat } from "../src/royale/cat-model";
import { swat } from "../src/royale/cat-swat";

describe("house cat animation", () => {
  it("fits each rigged cat vertex in 50 bytes without changing the fur and joint identifiers", () => {
    const mesh = makeCat(0).root.children[0];
    if (!(mesh instanceof SkinnedMesh)) throw new Error("Missing cat skin");
    const attributes = mesh.geometry.attributes;
    const bytes = Object.values(attributes).reduce(
      (total, attribute) => total + attribute.array.byteLength,
      0,
    );
    expect(bytes / attributes.position.count).toBeLessThanOrEqual(50);
    expect(new Set(attributes.feature.array).size).toBe(8);
    expect(new Set(attributes.region.array).size).toBe(6);
    expect(new Set(attributes.skinIndex.array).size).toBe(
      mesh.skeleton.bones.length,
    );
  });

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
    "loads the hind legs, strikes down and across with paw %i, then recovers",
    (side) => {
      const { root, pose } = makeCat(3);
      const paw = root.getObjectByName("paw" + side)!;
      const at = (name: string) =>
        root.getObjectByName(name)!.getWorldPosition(new Vector3());
      const start = [at("hind1"), at("hind-1"), at("paw1"), at("paw-1")];
      let prev = start[side === 1 ? 2 : 3];
      for (let frame = 0; frame <= 100; frame++) {
        const phase = frame / 100;
        pose(1 + phase * swat.duration, 1, phase, side);
        const wrist = at("paw" + side);
        expect(at("hind1").distanceTo(start[0])).toBeLessThan(1e-5);
        expect(at("hind-1").distanceTo(start[1])).toBeLessThan(1e-5);
        expect(wrist.distanceTo(prev)).toBeLessThan(0.08);
        if (phase === swat.apex) {
          expect(wrist.y).toBeGreaterThan(at("eye" + side).y + 0.1);
          expect(wrist.x * side).toBeGreaterThan(0.25);
        }
        if (phase > swat.apex && phase <= swat.follow) {
          expect(wrist.y).toBeLessThan(prev.y);
          expect(wrist.x * side).toBeLessThan(prev.x * side);
        }
        if (phase === swat.contact) {
          const pad = paw.localToWorld(new Vector3(0, -0.06, 0.09));
          expect(pad.z).toBeGreaterThan(0.81);
          expect(pad.y).toBeGreaterThan(0.91);
          expect(Math.abs(pad.x)).toBeLessThan(0.08);
          expect(prev.y - wrist.y).toBeGreaterThan(0.02);
        }
        if (phase === swat.follow) expect(wrist.x * side).toBeLessThan(-0.12);
        prev = wrist;
      }
      expect(at("paw1").distanceTo(start[2])).toBeLessThan(1e-5);
      expect(at("paw-1").distanceTo(start[3])).toBeLessThan(1e-5);
    },
  );

  it.each([0, 1])(
    "springs off planted feet, stretches and absorbs the landing with lead %i",
    (id) => {
      const { root, pose, paws } = makeCat(id);
      const at = (name: string) =>
        root.getObjectByName(name)!.getWorldPosition(new Vector3());
      const feet = () => paws.map((p) => p.getWorldPosition(new Vector3()));
      const planted = feet();
      const limbs = ["elbow", "paw", "knee", "hock"].flatMap((name) =>
        [-1, 1].map((s) => root.getObjectByName(name + s)!),
      );
      const lengths = limbs.map((b) => b.position.length());
      let previous = planted,
        drift = 0,
        stretch = 0,
        maxStep = 0;
      for (let i = 0; i <= 100; i++) {
        const leap = i / 100;
        pose(leap * 0.26, 1, 0, 1, 0, 0, 0, 0, leap);
        const now = feet();
        now.forEach((v, j) => {
          if (leap <= 0.12 || leap >= 0.89)
            drift = Math.max(drift, v.distanceTo(planted[j]));
          maxStep = Math.max(maxStep, v.distanceTo(previous[j]));
        });
        limbs.forEach(
          (b, j) =>
            (stretch = Math.max(
              stretch,
              Math.abs(b.position.length() - lengths[j]),
            )),
        );
        if (i === 7) expect(at("pelvis").y).toBeLessThan(0.42);
        if (i === 26) {
          expect(at("chest").y).toBeGreaterThan(at("pelvis").y + 0.07);
          for (const s of [-1, 1]) {
            expect(at("paw" + s).y).toBeGreaterThan(0.35);
            expect(at("paw" + s).z).toBeLessThan(0.26);
          }
        }
        if (i === 51) {
          expect(at("chest").z - at("pelvis").z).toBeGreaterThan(0.57);
          for (const s of [-1, 1]) {
            expect(at("paw" + s).z).toBeGreaterThan(0.7);
            expect(at("hind" + s).z).toBeLessThan(-0.65);
          }
        }
        if (i === 72) expect(at("chest").y).toBeLessThan(at("pelvis").y - 0.1);
        if (i === 92) expect(at("chest").y).toBeLessThan(0.4);
        previous = now;
      }
      expect(drift).toBeLessThan(1e-5);
      expect(stretch).toBeLessThan(1e-5);
      expect(maxStep).toBeLessThan(0.042);
    },
  );

  it.each(["swipe", "gallop"])(
    "hands the landing off to a %s without a pose jump",
    (action) => {
      const { root, pose } = makeCat(2);
      const mesh = root.children[0] as SkinnedMesh;
      const sample = (leap: number) => {
        pose(
          1,
          1,
          action === "swipe" ? 0.077 : 0,
          -1,
          action === "gallop" ? 2 : 0,
          0,
          3.2,
          0,
          leap,
        );
        root.updateMatrixWorld(true);
        return mesh.skeleton.bones.map((b) => b.matrixWorld.clone());
      };
      const finish = sample(1);
      const next = sample(0);
      expect(finish.every((m, i) => m.equals(next[i]))).toBe(true);
    },
  );

  it.each([1.75, 2, 2.45, 3.05])(
    "keeps diagonal support paws planted at %f m/s",
    (speed) => {
      const { root, pose } = makeCat(0);
      const foot = (name: string) =>
        root.getObjectByName(name)!.getWorldPosition(new Vector3());
      pose(0, 0, 0, 1, 1);
      const fore = foot("paw1"),
        rear = foot("hind-1");
      const time = 0.08;
      root.position.z = speed * time;
      pose(time, 0, 0, 1, 1, 0, root.position.z);
      expect(foot("paw1").distanceTo(fore)).toBeLessThan(1e-5);
      expect(foot("hind-1").distanceTo(rear)).toBeLessThan(1e-5);
      expect(foot("paw-1").y).toBeGreaterThan(0.1);
      expect(foot("hind1").y).toBeGreaterThan(0.1);
    },
  );

  it("keeps all bind-space positions, normals and weights finite", () => {
    const mesh = makeCat(0).root.children[0] as SkinnedMesh;
    const { position, normal, skinWeight } = mesh.geometry.attributes;
    for (const attribute of [position, normal, skinWeight]) {
      expect(attribute.array.every(Number.isFinite)).toBe(true);
    }
    const n = new Vector3();
    let worstNormal = 0,
      worstWeight = 0;
    for (let i = 0; i < position.count; i++) {
      worstNormal = Math.max(
        worstNormal,
        Math.abs(1 - n.fromBufferAttribute(normal, i).lengthSq()),
      );
      const weight =
        skinWeight.getX(i) +
        skinWeight.getY(i) +
        skinWeight.getZ(i) +
        skinWeight.getW(i);
      worstWeight = Math.max(worstWeight, Math.abs(1 - weight));
    }
    expect(worstNormal).toBeLessThan(1e-5);
    expect(worstWeight).toBeLessThan(1e-5);
  });

  it("folds into cover and uncoils on alert for every coat", () => {
    const widths = new Set<number>();
    for (let id = 0; id < 8; id++) {
      const { root, pose } = makeCat(id);
      const bone = (name: string) => root.getObjectByName(name)!;
      const at = (name: string) => bone(name).getWorldPosition(new Vector3());
      widths.add(bone("head").scale.x);
      pose(1.43, 0, 0, 1, 0, 1);
      const head = at("head");
      expect(head.y).toBeLessThan(0.4);
      expect(at("tail8").y).toBeLessThan(0.2);
      for (let i = 0; i < 9; i++) {
        const tip = bone("tail" + i).localToWorld(new Vector3(0, 0, -0.092));
        expect(tip.z).toBeGreaterThan(-0.7);
        expect(tip.y).toBeGreaterThan(0.1);
        if (i !== 8)
          expect(tip.distanceTo(at("tail" + (i + 1)))).toBeLessThan(1e-5);
      }
      for (const foot of ["paw1", "paw-1", "hind1", "hind-1"]) {
        expect(at(foot).y).toBeCloseTo(0.078, 5);
      }
      pose(1.43, 1, 0, 1, 0, 1);
      expect(at("head").y - head.y).toBeGreaterThan(0.25);
      expect(at("spine").y).toBeGreaterThan(0.6);
    }
    expect(widths.size).toBe(8);
  });
});
