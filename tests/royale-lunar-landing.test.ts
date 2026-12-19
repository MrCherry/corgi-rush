import { beforeAll, expect, it, vi } from "bun:test";
import * as T from "three";
import { makeMoon } from "../src/royale/moon";
import { heightField } from "../src/royale/ground";
import { footpaths } from "../src/royale/valley/paths";
import { houseWorld, shelters } from "../src/royale/shelters";

const scene = new T.Scene();
let landscape: ReturnType<typeof makeMoon>;
let floor: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[];

beforeAll(() => {
  const loader = vi
    .spyOn(T.TextureLoader.prototype, "load")
    .mockImplementation(() => new T.Texture());
  try {
    landscape = makeMoon(scene, { shadowMap: {} } as T.WebGLRenderer, 192);
    floor = scene.children.find((c) => c instanceof T.Group)!
      .children as typeof floor;
  } finally {
    loader.mockRestore();
  }
});

it("carries the eastern impact basin through the visible surface and physical heightfield", () => {
  const { count, heights } = heightField(5);
  const position = floor[0].geometry.attributes.position;
  const sample = (x: number, z: number) => {
    const n = Math.sqrt(position.count);
    const vertex = (z + (n - 1) / 2) * n + x + (n - 1) / 2;
    const contact = heights[(x + count / 2) * (count + 1) + z + count / 2];
    expect(position.getY(vertex)).toBeCloseTo(contact, 5);
    return contact;
  };
  const bottom = sample(99, -17);
  for (const [x, z] of [
    [99, -44],
    [99, 10],
    [126, -17],
    [72, -17],
  ]) {
    expect(sample(x, z) - bottom).toBeGreaterThan(2);
  }
});

it("keeps the airlock routes visible at altitude while reducing distant terrain detail", () => {
  const triangles = () =>
    floor.reduce(
      (total, tile) =>
        total +
        Math.min(tile.geometry.drawRange.count, tile.geometry.index!.count) / 3,
      0,
    );
  landscape.update(1, 0, new T.Vector3());
  const near = triangles();
  const shader = {
    ...T.ShaderLib.standard,
    uniforms: {},
  } as T.WebGLProgramParametersWithUniforms;
  floor[0].material.onBeforeCompile(shader, {} as T.WebGLRenderer);
  landscape.update(2, 0, new T.Vector3(0, 96, 0));
  expect(triangles()).toBeLessThan(near);
  expect(
    Object.values(shader.uniforms).some((u) => u.value === footpaths(5).map),
  ).toBe(true);
});

function findBeacons() {
  const beacons: T.Vector3[] = [];
  for (const mesh of scene.children) {
    if (
      !(mesh instanceof T.Mesh && mesh.material instanceof T.MeshBasicMaterial)
    )
      continue;
    const points = mesh.geometry.attributes.position;
    for (let i = 0; i < points.count; i++)
      beacons.push(new T.Vector3().fromBufferAttribute(points, i));
  }
  return beacons;
}

it("lights the approach outside every habitat on both sides", () => {
  const beacons = findBeacons();
  for (const h of shelters(5)) {
    for (const side of [-1, 1]) {
      const door = houseWorld(h, 0, side * (h.depth / 2 + 1.6));
      const target = new T.Vector3(door.x, h.y + 0.12, door.z);
      expect(beacons.some((p) => p.distanceToSquared(target) < 1.9 ** 2)).toBe(
        true,
      );
    }
  }
});

it("shows a lit launch complex above the ridges on both approaches from orbit", () => {
  const towers = new Set<number>();
  for (const p of findBeacons()) {
    if (p.y < 27) continue;
    if (Math.hypot(p.x, p.z) > 192) towers.add(Math.sign(p.z));
  }
  expect(towers).toEqual(new Set([-1, 1]));
});

it("scatters gravel along crater rims and leaves the airlock trails clear", () => {
  landscape.update(1, 0, new T.Vector3(99, 0, -17));
  const stone = new T.Matrix4(),
    paths = footpaths(5);
  let onRim = 0,
    wear = 0;
  for (const mesh of scene.children) {
    if (!(mesh instanceof T.InstancedMesh && mesh.visible)) continue;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, stone);
      const x = stone.elements[12],
        z = stone.elements[14];
      if (Math.abs(Math.hypot(x - 99, z + 17) - 27) < 3) onRim++;
      wear = Math.max(wear, paths.at(x, z));
    }
  }
  expect(onRim).toBeGreaterThan(300);
  expect(wear).toBeLessThan(0.31);
});
