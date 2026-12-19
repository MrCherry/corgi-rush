import { afterEach, expect, it, vi } from "vitest";
import * as T from "three";
import { makeFrost } from "../src/royale/frost";
import { houseWorld, shelters } from "../src/royale/shelters";
import { regions } from "../src/royale/regions";
import { Structure, roof } from "../src/royale/lodges/structure";
import { elevationAt } from "../src/royale/ground";
import type { Tree } from "../src/royale/groves";
import { decorateLodge } from "../src/royale/frost/architecture";
import { growForest } from "../src/royale/frost/forest";
import { bakeWinterLight } from "../src/royale/frost/weather";
import { village } from "../src/royale/frost/village";
import { ceiling, roofFinish } from "../src/royale/roof";

afterEach(() => {
  vi.restoreAllMocks();
});

it("carries gondolas above the playable valley from one slope to the other", () => {
  vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation(
    () => new T.Texture(),
  );
  const scene = new T.Scene();
  const radius = regions[2].size;
  const renderer = { shadowMap: {} } as T.WebGLRenderer;
  const landscape = makeFrost(scene, renderer, radius);
  const lift = scene.getObjectByName("Gondolas");
  if (!(lift instanceof T.InstancedMesh)) throw Error("Missing gondolas");

  const pose = new T.Matrix4();
  const seen: number[] = [];
  for (const t of [0, 1.5, 37, 95]) {
    landscape.update(t, 0.016, new T.Vector3());
    for (let i = 0; i < lift.count; i++) {
      lift.getMatrixAt(i, pose);
      const { x, y, z } = new T.Vector3().setFromMatrixPosition(pose);
      if (Math.hypot(x, z) < radius)
        expect(y - elevationAt(2, x, z)).toBeGreaterThan(16);
      seen.push(x);
    }
  }

  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(radius * 1.35);
});

it("keeps snowy lodge trim clear of both entrances and cuts the roof away indoors", () => {
  const profiles = new Set<number>();
  for (const [i, h] of shelters(2).entries()) {
    const b = new Structure(h.width, h.depth, h.height);
    decorateLodge(b, h, i, 0x964033);
    const { geo, cut } = b.build();
    const points = geo.attributes.position;
    const halfDoor = h.width * 0.5 - h.walls[1].w;
    for (let n = 0; n < points.count; n++) {
      if (points.getY(n) > 2.6 || Math.abs(points.getX(n)) >= halfDoor)
        continue;
      expect(Math.abs(points.getZ(n))).toBeLessThan(h.depth / 2 - 0.2);
    }

    const distant = geo.drawRange.count;
    expect(distant).toBeGreaterThan(0);
    cut(0, 2);
    const close = geo.drawRange.count;
    profiles.add(close);
    expect(close).toBeGreaterThan(distant);
    cut(1 << roof, 2);
    expect(geo.drawRange.count).toBeLessThan(close);
  }
  expect(profiles.size).toBeGreaterThanOrEqual(3);
});

it("roots winter cover at playable ground height and fades nearby brush when flying", () => {
  const scene = new T.Scene();
  const loader = new T.TextureLoader();
  loader.load = () => new T.Texture();
  const trees: Tree[] = [
    { x: 23, z: -17, r: 0.32, height: 11, kind: "pine" },
    { x: -11, z: 19, r: 0.21, height: 7, kind: "birch" },
    { x: 17, z: 22, r: 1.35, height: 1.54, kind: "rock" },
  ];
  const focus = new T.Vector3(23, 0, -17);
  const update = growForest(scene, trees, loader, () => 0.46, { value: 0 });
  update(focus);

  const ray = new T.Raycaster();
  for (const tree of trees) {
    const y = elevationAt(2, tree.x, tree.z);
    const look = new T.Vector3(tree.x, y + 0.56, tree.z);
    ray.set(look.clone().add(new T.Vector3(0, 0, 3)), new T.Vector3(0, 0, -1));
    expect(
      ray
        .intersectObjects(scene.children, true)
        .some((hit) => hit.point.distanceTo(look) < 1.6 * tree.r),
    ).toBe(true);
  }

  const brush = scene.getObjectByName("Winter heath");
  if (!(brush instanceof T.InstancedMesh)) throw Error("Missing heath");
  expect(brush.count).toBeGreaterThan(0);
  update(focus.setY(180));
  expect(brush.count).toBe(0);
});

it("stops the snow at each roof and spills warm light from both doors", () => {
  const radius = regions[2].size;
  const { image } = bakeWinterLight(radius);
  const read = (point: { x: number; z: number }, channel: number) => {
    const pixel = (n: number) =>
      Math.floor((n / (radius * 2) + 0.5) * image.width);
    return image.data[
      (pixel(point.x) + pixel(point.z) * image.width) * 4 + channel
    ];
  };
  for (const h of shelters(2)) {
    const peak = h.y + h.height + ceiling + roofFinish(2, h, 0);
    expect(Math.abs((read(h, 3) / 255) * 32 - peak)).toBeLessThan(0.5);
    for (const side of [-1, 1]) {
      const outside = houseWorld(h, 0, side * (h.depth / 2 + 2));
      expect(read(outside, 1)).toBeGreaterThan(96);
      expect(read(outside, 3)).toBe(0);
    }
  }
});

it("keeps the ski jump outside the playable ground and above the treeline", () => {
  const scene = new T.Scene();
  const radius = regions[2].size;
  village(scene, radius, () => 0.5, { value: 0 });
  const jump = scene.getObjectByName("Ski jump");
  if (!(jump instanceof T.Mesh)) throw Error("Missing ski jump");
  const box = new T.Box3().setFromObject(jump);
  expect(box.min.z).toBeGreaterThan(radius);
  expect(box.max.y).toBeGreaterThan(30);
  expect(box.max.x - box.min.x).toBeGreaterThan(50);
});
