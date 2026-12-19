import { expect, it, vi } from "bun:test";
import * as T from "three";
import { makeMesa } from "../src/royale/mesa";
import { decorateLodge } from "../src/royale/mesa/architecture";
import { plantDesert } from "../src/royale/mesa/vegetation";
import { Structure, paint, roof } from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";
import { elevationAt } from "../src/royale/ground";
import { groves } from "../src/royale/groves";
import { footpaths } from "../src/royale/valley/paths";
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
    const halfDoor = home.width / 2 - home.walls[1].w;
    heights.add(Math.round((box.max.y - home.height) * 10));
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) <= 2.6 && Math.abs(pos.getX(i)) < halfDoor)
        throw new Error("Storefront blocks the door");
      if (pos.getY(i) > home.height && Math.abs(pos.getZ(i)) < home.depth / 2)
        throw new Error("Storefront covers the walkable roof");
    }

    const skyline = geo.drawRange.count;
    expect(skyline).toBeGreaterThan(0);
    cut(0, 2);
    expect(geo.drawRange.count).toBeGreaterThan(skyline);
    const entries = (1 << 3) | (1 << 4);
    cut(entries, 2);
    for (let i = 0; i < geo.drawRange.count; i++) {
      if (pos.getY(geo.index!.getX(i)) <= 2.6)
        throw new Error("Roof trim hangs below the doorway");
    }
    cut(entries | (1 << roof), 2);
    expect(geo.drawRange.count).toBe(0);
  }
  expect(heights.size).toBeGreaterThanOrEqual(3);
});

function checkEntry(geo: T.BufferGeometry, depth: number, side: number) {
  const pos = geo.getAttribute("position");
  const finish = geo.getAttribute("finish");
  let ink = 0,
    rails = 0;
  for (let i = 0; i < geo.drawRange.count; i++) {
    const k = geo.index!.getX(i);
    if (pos.getZ(k) * side < depth / 2) throw Error("Detail inside house");
    if (pos.getY(k) < 1) rails++;
    if (Math.abs(pos.getX(k)) > 1.4 || finish.getX(k) !== paint) continue;
    if (pos.getY(k) > 2.6 && pos.getY(k) < 3.6) ink++;
  }
  expect(ink).toBeGreaterThan(200);
  expect(rails).toBeGreaterThan(0);
}

it("shows painted lettering and hitching rails on both approaches without clipping the camera", () => {
  for (const [index, home] of shelters(3).entries()) {
    const b = new Structure(home.width, home.depth, home.height);
    decorateLodge(b, home, index, 0x86503b);
    const { geo, cut, bounds } = b.build();
    for (const side of [-1, 1]) {
      cut((1 << roof) | (1 << (side > 0 ? 4 : 3)), 2);
      checkEntry(geo, home.depth, side);

      const eye = new T.Vector3(home.x, home.y + 2.18, home.z);
      const dir = new T.Vector3(home.sin * side, 0, home.cos * side);
      expect(bounds.limit(home, eye, dir, 10)).toBe(10);
    }
  }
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

it("keeps the saguaros below two-storey eaves and rooted on their solid trunks", () => {
  const { scene } = createRedrock();
  const trees = groves(3).filter((t) => t.kind === "pine");
  const eaves = Math.min(
    ...shelters(3)
      .filter((h) => h.loft)
      .map((h) => h.height),
  );

  const transform = new T.Matrix4();
  const root = new T.Vector3();
  let checked = 0;
  scene.traverse((mesh) => {
    if (!(mesh instanceof T.InstancedMesh) || mesh.name !== "Saguaro") return;
    mesh.geometry.computeBoundingBox();
    const crown = mesh.geometry.boundingBox!.max.y;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, transform);
      root.setFromMatrixPosition(transform);
      const trunk = trees.find(
        (t) => Math.hypot(t.x - root.x, t.z - root.z) < 0.001,
      )!;
      expect(root.y).toBeCloseTo(elevationAt(3, trunk.x, trunk.z), 4);
      expect(crown * transform.elements[5]).toBeCloseTo(trunk.height, 3);
      expect(trunk.height).toBeLessThan(eaves);
      checked++;
    }
  });

  expect(checked).toBeGreaterThan(0);
  expect(checked).toBe(trees.length);
});

it.each([
  [-80, -39],
  [120, 58],
])("cuts a walkable dry wash through the plateau at %i,%i", (x, z) => {
  const bed = elevationAt(3, x, z);
  for (const side of [-1, 1]) {
    let previous = bed;
    for (let d = 1; d <= 10; d++) {
      const y = elevationAt(3, x, z + d * side);
      expect(Math.abs(y - previous)).toBeLessThan(0.44);
      previous = y;
    }
    expect(previous - bed).toBeGreaterThan(0.8);
  }
});

it("leaves a path through desert scrub even at the edge of town", () => {
  const { scene, update } = createRedrock();
  const scrub = getPlants(scene, "Sagebrush");
  const paths = footpaths(3);
  const transform = new T.Matrix4();
  for (const [x, z] of [
    [-115, -76],
    [92, 107],
    [5, 62],
  ]) {
    update(0, 0, new T.Vector3(x, elevationAt(3, x, z), z));
    expect(scrub.count).toBeGreaterThan(0);
    for (let i = 0; i < scrub.count; i++) {
      scrub.getMatrixAt(i, transform);
      const root = new T.Vector3().setFromMatrixPosition(transform);
      expect(paths.at(root.x, root.z)).toBeLessThan(0.26);
      expect(root.y).toBeCloseTo(elevationAt(3, root.x, root.z), 1);
    }
  }
});

it("frames the landing zone with high mesas without blocking the outer ranches", () => {
  const { scene } = createRedrock();
  const cliffs = scene.getObjectByName("Redrock cliffs");
  if (!(cliffs instanceof T.Mesh)) throw Error("Missing canyon cliffs");
  const pos = cliffs.geometry.getAttribute("position");
  const skyline = [0, 0, 0, 0];
  let nearest = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const quadrant = (x > 0 ? 2 : 0) + (z > 0 ? 1 : 0);
    skyline[quadrant] = Math.max(skyline[quadrant], pos.getY(i));
    nearest = Math.min(nearest, Math.hypot(x, z));
  }
  expect(nearest).toBeGreaterThan(regions[3].size + 10);
  expect(Math.min(...skyline)).toBeGreaterThan(65);
});

it("distinguishes all the frontier shops even on identical buildings", () => {
  const signs = new Set<string>();
  const homes = shelters(3);
  const home = homes[0];
  for (const index of homes.keys()) {
    const b = new Structure(home.width, home.depth, home.height);
    decorateLodge(b, home, index, 0x86503b);
    const { geo } = b.build();
    const { position, finish } = geo.attributes;
    const lettering: number[] = [];
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) - home.height;
      if (finish.getX(i) === paint && y > 0.72 && y < 1.53)
        lettering.push(position.getX(i));
    }
    expect(lettering.length).toBeGreaterThan(0);
    signs.add(lettering.join());
  }
  expect(signs.size).toBe(homes.length);
});
