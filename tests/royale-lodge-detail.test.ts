import { beforeAll, expect, it, vi } from "bun:test";
import * as T from "three";
import { shelters } from "../src/royale/shelters";
import { makeLodges } from "../src/royale/lodges";
import {
  brick,
  cedar,
  plank,
  plaster,
  sheet,
} from "../src/royale/lodges/structure";
import { lodgeEye } from "../src/royale/lodges/detail";

const scene = new T.Scene();
let village: Awaited<ReturnType<typeof makeLodges>>;
let house: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;

beforeAll(async () => {
  const load = vi
    .spyOn(T.TextureLoader.prototype, "load")
    .mockImplementation(() => new T.Texture());
  try {
    village = await makeLodges(scene, 0);
    house = scene.children.find((m) => m instanceof T.Mesh) as typeof house;
  } finally {
    load.mockRestore();
  }
});

it("keeps each tier in the draw until fully faded, without reuploading indices", () => {
  const geometry = house.geometry;
  const index = geometry.index!;
  const version = index.version;
  const at = (distance: number) => {
    const eye = house.position.clone();
    eye.z += distance;
    village.update(eye, eye);
    expect(lodgeEye.value).toEqual(eye);
    return geometry.drawRange.count;
  };
  const full = at(12);
  expect(full).toBe(index.count);
  expect(at(27)).toBe(full);
  expect(at(43.99)).toBe(full);
  const mid = at(44.01);
  expect(at(64)).toBe(mid);
  expect(at(95.99)).toBe(mid);
  expect(house.children[0].visible).toBe(true);
  const shell = at(96.01);
  expect(house.children[0].visible).toBe(false);
  expect(shell).toBeGreaterThan(0);
  expect(shell).toBeLessThan(mid);
  expect(mid).toBeLessThan(full);
  expect(at(70)).toBe(mid);
  expect(at(36)).toBe(full);
  expect(index.version).toBe(version);
  const room = geometry.getAttribute("room");
  for (let i = 0; i < full; i++) {
    const tier = i < shell ? 0 : i < mid ? 1 : 2;
    if (room.getW(index.getX(i)) !== tier)
      throw new Error(`Wrong detail tier at lodge index ${i}`);
  }
});

it("uses the same viewer and coverage for cladding, shadows and glazing", () => {
  const glass = (house.children[0] as T.Mesh).material as T.Material;
  for (const material of [house.material, house.customDepthMaterial!, glass]) {
    const lib =
      material === house.customDepthMaterial
        ? T.ShaderLib.depth
        : T.ShaderLib.standard;
    const shader = {
      ...lib,
      uniforms: {},
    } as T.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as T.WebGLRenderer);
    expect(shader.uniforms.lodgeEye).toBe(lodgeEye);
    expect(shader.vertexShader).toContain(
      "distance(lodgeEye, modelMatrix[3].xyz)",
    );
    expect(shader.fragmentShader).toContain(
      material === glass ? "*vLodgeCoverage" : "threshold >= vLodgeCoverage",
    );
  }
});

it.each(["beach", "frost", "mesa", "sakura", "moon"])(
  "builds every %s house with its local architecture",
  async (key) => {
    const region = ["", "beach", "frost", "mesa", "sakura", "moon"].indexOf(
      key,
    );
    const local = await import(`../src/royale/${key}/architecture.ts`);
    const decorate = vi.spyOn(local, "decorateLodge");
    const town = new T.Scene();
    await makeLodges(town, region);
    expect(decorate).toHaveBeenCalledTimes(32);
    expect(new Set(decorate.mock.calls.map((args) => args[2])).size).toBe(32);
    decorate.mockRestore();
  },
);

it("keeps wooden chalet finishes off lunar stairs, walls and doors", async () => {
  const town = new T.Scene();
  await makeLodges(town, 5);
  const finishes = new Set<number>();
  for (const building of town.children) {
    if (!(building instanceof T.Mesh)) continue;
    const materials = building.geometry.getAttribute("finish");
    if (materials) for (const finish of materials.array) finishes.add(finish);
  }
  expect(finishes.size).toBeGreaterThan(3);
  expect(finishes).not.toContain(plank);
  expect(finishes).not.toContain(cedar);
});

it.each([1, 2, 3, 4, 5])(
  "varies the street-facing cladding throughout arena %i",
  async (region) => {
    const town = new T.Scene();
    await makeLodges(town, region);

    const walls = new Set<number>();
    const tints = new Set<string>();
    const homes = shelters(region);
    let home = 0;

    for (const building of town.children) {
      if (!(building instanceof T.Mesh)) continue;
      const facade = homes[home++].depth / 2;
      const { position, normal, color, finish } = building.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        if (
          Math.abs(position.getZ(i) - facade) > 0.001 ||
          normal.getZ(i) < 0.99 ||
          Math.abs(position.getY(i) - 0.65) > 0.001
        )
          continue;
        walls.add(finish.getX(i));
        tints.add([color.getX(i), color.getY(i), color.getZ(i)].join(","));
        break;
      }
    }

    expect(tints.size).toBeGreaterThanOrEqual(8);
    if (region === 4 || region === 1) expect(walls.has(brick)).toBe(false);
    if (region === 1) expect(walls.has(plaster)).toBe(true);
    if (region === 5) expect(walls.has(sheet)).toBe(true);
  },
);
