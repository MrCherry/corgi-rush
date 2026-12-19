import { expect, it } from "bun:test";
import * as T from "three";
import { boulders } from "../src/royale/valley/boulders";
import { terrainGrid, tiledFloor } from "../src/royale/valley/terrain";
import { woodland } from "../src/royale/valley/woodland";
import { footpaths } from "../src/royale/valley/paths";
import { houseWorld, shelters } from "../src/royale/shelters";

it("keeps a distant shadow behind every Pinepeak lodge", () => {
  const { map, span } = footpaths(0);
  const { data, width } = map.image;
  for (const h of shelters(0)) {
    const east = houseWorld(h, h.width / 2, 0);
    const sign = (east.x - h.x) * 32 + (east.z - h.z) * 23 > 0 ? 1 : -1;
    const wall = houseWorld(h, (sign * h.width) / 2, 0);
    const x = Math.floor(width * (0.5 + (wall.x + (32 / 28) * 2) / span));
    const z = Math.floor(width * (0.5 + (wall.z + (23 / 28) * 2) / span));
    expect(data[4 * (z * width + x) + 2]).toBeGreaterThan(128);
  }
});

it("fades scree between instance uploads while keeping boulders fixed", () => {
  const scene = new T.Scene();
  const loader = new T.TextureLoader();
  loader.load = () => new T.Texture();
  const update = boulders(scene, loader, () => 0.43);
  const gravel = scene.children.find((m) => m instanceof T.InstancedMesh)!;
  const stone = scene.children.find((m) => m !== gravel)!;
  const shader = {
    ...T.ShaderLib.lambert,
    uniforms: {},
  } as T.WebGLProgramParametersWithUniforms;
  (gravel.material as T.Material).onBeforeCompile(
    shader,
    {} as T.WebGLRenderer,
  );
  const eye = new T.Vector3();
  update(eye);
  expect(gravel.count).toBeGreaterThan(0);
  const version = gravel.instanceMatrix.version;
  eye.x += 4;
  update(eye);
  expect(gravel.instanceMatrix.version).toBe(version);
  expect(shader.uniforms.viewer.value).toEqual(eye);
  update(new T.Vector3(0, 130, 0));
  expect(gravel.count).toBe(0);
  expect(stone.visible).toBe(true);
});

it("keeps every tile edge fixed and draws exactly the collapsed triangles at a distance", () => {
  const land = terrainGrid(9, 24, false);
  const pos = land.attributes.position;
  // Give each vertex a distinct height to identify its parent after morphing.
  for (let i = 0; i < pos.count; i++) pos.setY(i, i);
  const levels: ((focus: T.Vector3) => void)[] = [];
  const group = tiledFloor(new T.Mesh(land), 3, levels);
  for (const adjust of levels) adjust(new T.Vector3(500, 0, 0));
  for (const child of group.children) {
    const tile = (child as T.Mesh).geometry;
    const indices = tile.index!.array;
    const { start, count } = tile.drawRange;
    const target = tile.getAttribute("far_position");
    const { min, max } = tile.boundingBox!;
    const collapsed: number[] = [];
    for (let i = 0; i < start; i += 3) {
      const a = target.getY(indices[i]);
      const b = target.getY(indices[i + 1]);
      const c = target.getY(indices[i + 2]);
      if (a !== b && b !== c && a !== c) collapsed.push(a, b, c);
    }
    expect(count).toBeLessThan(start / 2);
    expect(Array.from(indices.slice(start))).toEqual(collapsed);
    for (const i of new Set(indices.slice(0, start))) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      if (x === min.x || x === max.x || z === min.z || z === max.z)
        expect(target.getY(i)).toBe(i);
    }
  }
});

it("keeps permanent branches separate from fading details in colour and shadow passes", () => {
  const scene = new T.Scene();
  const loader = new T.TextureLoader();
  loader.load = () => new T.Texture();
  const update = woodland(
    scene,
    loader,
    new T.Texture(),
    new T.Texture(),
    () => 0.43,
    { value: 1 },
  );
  const trees = scene.children.filter(
    (m) => m instanceof T.Mesh && m.geometry.hasAttribute("fine"),
  ) as T.Mesh<T.BufferGeometry, T.Material>[];
  expect(trees.length).toBeGreaterThan(0);
  update(new T.Vector3(500, 0, 0));
  for (const tree of trees) {
    const { geometry, customDepthMaterial } = tree;
    const fine = geometry.getAttribute("fine");
    const indices = geometry.index!.array;
    const base = geometry.drawRange.count;
    expect(base).toBeGreaterThan(0);
    expect(base).toBeLessThan(indices.length);
    for (let i = 0; i < indices.length; i++) {
      if (fine.getX(indices[i]) !== Number(i >= base))
        throw new Error("A branch was assigned to the wrong visibility band");
    }
    expect(customDepthMaterial).toBeDefined();
  }
  const tree = trees[0];
  const at = tree.geometry.boundingBox!.max.clone();
  at.x += 70;
  update(at);
  expect(tree.geometry.drawRange.count).toBe(Infinity);
  const passes = [tree.material, tree.customDepthMaterial!].map(
    (material, i) => {
      const shader = {
        ...(i ? T.ShaderLib.depth : T.ShaderLib.standard),
        uniforms: {},
      } as T.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as T.WebGLRenderer);
      expect(shader.vertexShader).toContain("branchFade=fine*smoothstep");
      expect(shader.fragmentShader).toContain("if(branchFade");
      return shader.uniforms;
    },
  );
  expect(passes[0].pet.value).toEqual(at);
  expect(passes[0].pet).toBe(passes[1].pet);
  expect(passes[0].breeze).toBe(passes[1].breeze);
});
