import { afterAll, beforeAll, expect, it, vi } from "bun:test";
import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { makeSakura } from "../src/royale/sakura";
import { getDistricts } from "../src/royale/districts";
import { regions } from "../src/royale/regions";
import { plantGardens } from "../src/royale/sakura/gardens";
import { decorateLodge } from "../src/royale/sakura/architecture";
import { firstSign, getShopSign } from "../src/royale/lodges/prints";
import { Structure, roof } from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";
import { groves } from "../src/royale/groves";
import { elevationAt } from "../src/royale/ground";

let sound: ReturnType<typeof makeSakura>;
const scene = new T.Scene();

beforeAll(() => {
  vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation((name) => {
    const map = new T.Texture();
    map.name = name;
    return map;
  });
  sound = makeSakura(
    scene,
    { shadowMap: {} } as T.WebGLRenderer,
    regions[4].size,
  );
});

afterAll(() => vi.restoreAllMocks());

it("keeps the pagoda across the water and its spire visible above the treeline", () => {
  const temple = scene.getObjectByName("Sound pagoda");
  expect(temple).toBeDefined();
  const bounds = new T.Box3().setFromObject(temple!);
  expect(bounds.distanceToPoint(new T.Vector3())).toBeGreaterThan(
    regions[4].size,
  );
  expect(bounds.max.y).toBeGreaterThan(20);
});

it("keeps textured, shadow-casting blossom branches visible from the aircraft", () => {
  sound.update(1, 0, new T.Vector3());
  const flowers = scene.children.filter(
    (m): m is T.Mesh =>
      m instanceof T.Mesh && m.material.map?.name.endsWith("blossoms.webp"),
  );
  expect(flowers.length).toBeGreaterThan(0);
  const count = () =>
    flowers.reduce((sum, mesh) => {
      const { geometry } = mesh;
      const drawn = Math.min(geometry.drawRange.count, geometry.index!.count);
      return sum + (mesh.visible ? drawn : 0);
    }, 0);

  const close = count();
  sound.update(2, 0, new T.Vector3(0, 130, 0));
  expect(count()).toBeGreaterThan(0);
  expect(count()).toBeLessThan(close);
  for (const mesh of flowers) {
    if (!mesh.visible) continue;
    const { position, uv } = mesh.geometry.attributes;
    expect(uv?.count).toBe(position.count);
    const bounds = new T.Box2();
    const texel = new T.Vector2();
    for (let i = 0; i < uv.count; i++)
      bounds.expandByPoint(texel.fromBufferAttribute(uv, i));
    expect(bounds.getSize(new T.Vector2()).toArray()).toEqual([1, 1]);
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
  }
});

it("keeps water lilies floating over the shallows", () => {
  const pads = scene.getObjectByName("Water lilies");
  if (!(pads instanceof T.InstancedMesh)) throw Error("No lily pads");
  const matrix = new T.Matrix4();
  expect(pads.count).toBeGreaterThan(0);
  for (let i = 0; i < pads.count; i++) {
    pads.getMatrixAt(i, matrix);
    const { x, y, z } = new T.Vector3().setFromMatrixPosition(matrix);
    expect(y).toBeCloseTo(0.085, 1);
    expect(elevationAt(4, x, z)).toBeLessThan(0.085);
  }
});

it("lights the village streets without blocking doorways or runners", () => {
  const lights = scene.getObjectByName("Festival lights");
  if (!(lights instanceof T.Mesh)) throw Error("No street lanterns");
  const vertices = lights.geometry.attributes.position;
  const streets = getDistricts(4).filter(([, , , count]) => count > 1);
  const closest = streets.map(() => Infinity);
  let lowest = Infinity;
  for (let i = 0; i < vertices.count; i++) {
    const { x, y, z } = new T.Vector3().fromBufferAttribute(vertices, i);
    lowest = Math.min(lowest, y - elevationAt(4, x, z));
    for (const [j, [u, v]] of streets.entries())
      closest[j] = Math.min(closest[j], Math.hypot(u - x, v - z));
  }
  expect(lowest).toBeGreaterThan(3);
  expect(Math.max(...closest)).toBeLessThan(20);
});

it("filters reflected branches smaller than a pixel during the drop", () => {
  sound.update(2, 0, new T.Vector3(0, 96, 0));
  const lake = scene.children.find((m) => m instanceof Reflector)!;
  const reflection = lake.getRenderTarget().texture;

  expect(lake.material.uniforms.tDiffuse.value).toBe(reflection);
  expect(reflection.generateMipmaps).toBe(true);
  expect(reflection.minFilter).toBe(T.LinearMipmapLinearFilter);
});

it("reflects the far shore across open water beyond the pagoda", () => {
  const lake = scene.children.find((m) => m instanceof Reflector)!;
  const dome = scene.children.find(
    (m): m is T.Mesh =>
      m instanceof T.Mesh && m.material.uniforms?.sky && m !== lake,
  )!;
  expect(lake.material.uniforms.sky?.value).toBe(
    dome.material.uniforms.sky.value,
  );
  const shore = scene.getObjectByName("Sound gardens")!;
  const tile = shore.children[0];
  if (!(tile instanceof T.Mesh)) throw Error("No shoreline");
  const vertices = tile.geometry.attributes.position;
  let peak = -Infinity;
  for (let i = 0; i < vertices.count; i++) {
    const { x, y, z } = new T.Vector3().fromBufferAttribute(vertices, i);
    if (Math.hypot(x, z) > regions[4].size + 8) peak = Math.max(y, peak);
  }
  expect(peak).toBeLessThan(lake.position.y);
});

it("shows irises at the village doors and skips the flower beds above the treeline", () => {
  const beds = scene.getObjectByName("Iris beds");
  if (!(beds instanceof T.InstancedMesh)) throw Error("No irises");
  const { x, y, z } = shelters(4)[0];
  sound.update(2, 0, new T.Vector3(x, y, z));
  expect(beds.count).toBeGreaterThan(0);
  sound.update(2, 0, new T.Vector3(x, 130, z));
  expect(beds.count).toBe(0);
});

it("keeps tree cover when distant blossom sprays disappear", () => {
  const scene = new T.Scene();
  const trees = groves(4);
  const map = new T.Texture();
  const update = plantGardens(scene, trees, map, () => 0.5, new T.Texture());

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

it("identifies each shop from either approach with a unique sign above the doorway", () => {
  const signs = new Set<number>();
  const homes = shelters(4);
  for (const [index, h] of homes.entries()) {
    const b = new Structure(h.width, h.depth, h.height);
    decorateLodge(b, h, index, 0x762125);
    const { geo } = b.build();
    const { position, uv, finish } = geo.attributes;
    const facades = new Map<number, number>();
    for (let i = 0; i < position.count; i++) {
      const sign = finish.getX(i);
      if (sign > firstSign) continue;
      facades.set(Math.sign(position.getZ(i)), sign);
      if (position.getY(i) < 2.7) throw Error("Sign obstructs the doorway");
      if (uv.getY(i) < 0 || uv.getY(i) > 1) throw Error("Missing artwork");
    }
    expect(facades.size).toBe(2);
    expect(facades.get(1)).toEqual(facades.get(-1));
    signs.add(facades.get(1)!);
  }

  expect(signs.size).toBe(homes.length);
  for (const index of shelters(1).keys())
    expect(signs.has(getShopSign(index))).toBe(false);
});
