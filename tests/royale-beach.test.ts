import { afterEach, expect, it, vi } from "vitest";
import * as T from "three";
import { decorateLodge } from "../src/royale/beach/architecture";
import { plantCoast } from "../src/royale/beach/gardens";
import { makeBeach } from "../src/royale/beach";
import { elevationAt } from "../src/royale/ground";
import { rockHull, type Tree } from "../src/royale/groves";
import { floorPlan } from "../src/royale/lofts";
import { Structure } from "../src/royale/lodges/structure";
import { shelters } from "../src/royale/shelters";
import { footpaths } from "../src/royale/valley/paths";

afterEach(() => vi.restoreAllMocks());

function stubTextures() {
  vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation(
    () => new T.Texture(),
  );
}

function buildBeach() {
  stubTextures();
  const scene = new T.Scene();
  const renderer = { shadowMap: {} } as T.WebGLRenderer;
  const coast = makeBeach(scene, renderer, 192);
  return { scene, coast, renderer };
}

it("sweeps the harbour light beyond the shoreline and thins distant sand from the plane", () => {
  const { scene, coast } = buildBeach();

  const lens = scene.getObjectByName("Harbour lens")!;
  expect(lens).toBeDefined();
  expect(Math.hypot(lens.position.x, lens.position.z)).toBeGreaterThan(192);

  const approach = new T.Vector3(lens.position.x, 0, lens.position.z)
    .normalize()
    .multiplyScalar(194.55)
    .setY(1.2);
  const ray = new T.Raycaster(approach, new T.Vector3(0, -1, 0));
  const [step] = ray.intersectObject(scene.getObjectByName("Harbour pier")!);
  expect(step).toBeDefined();
  expect(step.point.y).toBeGreaterThan(0.04);
  expect(step.point.y).toBeLessThan(0.44);

  const sand = scene.getObjectByName("Bay shore")!;
  const count = () =>
    sand.children.reduce(
      (sum, mesh) =>
        sum + (mesh instanceof T.Mesh ? mesh.geometry.drawRange.count : 0),
      0,
    );

  coast.update(0, 0, new T.Vector3());
  const near = count();
  const initialAngle = lens.rotation.y;
  coast.update(2, 1 / 60, new T.Vector3(0, 96, 0));
  expect(lens.rotation.y).not.toEqual(initialAngle);
  expect(count()).toBeLessThan(near);
  expect(count()).toBeGreaterThan(0);
});

it("anchors palm and cypress trunks and limestone outcrops to the same ground as the colliders", () => {
  stubTextures();
  const scene = new T.Scene();
  const trees: Tree[] = [
    { kind: "pine", x: 43, z: 73, height: 9, r: 0.28 },
    { kind: "birch", x: 95, z: -67, height: 6, r: 0.32 },
    { kind: "rock", x: -98, z: -35, height: 3, r: 1.75 },
  ];
  const animate = plantCoast(scene, trees, () => 0.48);
  animate(1, new T.Vector3(43, 0, 73));

  const stems = scene.getObjectByName("Coastal trunks");
  if (!(stems instanceof T.InstancedMesh)) throw Error("No coastal trunks");
  expect(stems.count).toBe(2);
  const matrix = new T.Matrix4();
  for (const [i, tree] of trees.slice(0, 2).entries()) {
    stems.getMatrixAt(i, matrix);
    const origin = new T.Vector3().setFromMatrixPosition(matrix);
    expect(origin.x).toBeCloseTo(tree.x);
    expect(origin.z).toBeCloseTo(tree.z);
    expect(origin.y).toBeCloseTo(elevationAt(1, tree.x, tree.z));
  }
  checkRock(scene, trees[2]);

  const fronds = scene.getObjectByName("Palm leaflets");
  if (!(fronds instanceof T.InstancedMesh)) throw Error("No palm leaflets");
  expect(fronds.count).toBe(1);
  animate(2, new T.Vector3(-156, 0, 0));
  expect(fronds.count).toBe(0);
  expect(stems.count).toBe(2);
});

function checkRock(scene: T.Scene, rock: Tree) {
  const hull = rockHull(rock);
  const shore = scene.getObjectByName("Limestone");
  if (!(shore instanceof T.Mesh)) throw Error("No limestone");
  const vertices = shore.geometry.attributes.position;
  const point = new T.Vector3(rock.x, elevationAt(1, rock.x, rock.z), rock.z);
  const corners = Array.from({ length: hull.length / 3 }, (_, i) =>
    new T.Vector3().fromArray(hull, 3 * i).add(point),
  );
  for (let i = 0; i < vertices.count; i++) {
    const vertex = new T.Vector3().fromBufferAttribute(vertices, i);
    expect(corners.some((corner) => corner.distanceTo(vertex) < 0.001)).toBe(
      true,
    );
  }
}

it.each([0, 1, 2])(
  "keeps the waterfront entrances and rooftop open in style %i",
  (style) => {
    const house = shelters(1).find((h) => h.style === style)!;
    const door = house.width - 2 * house.walls[1].w;
    const loft = floorPlan(13, 12.4, door, 6.26, style, 0);

    for (const h of [
      { ...house, loft: undefined },
      { ...house, width: 13, depth: 12.4, height: 6.26, loft },
    ]) {
      const b = new Structure(h.width, h.depth, h.height);
      decorateLodge(b, h, style, 0x217277);
      const { geo, cut } = b.build();
      const silhouette = geo.drawRange.count;
      expect(silhouette).toBeGreaterThan(0);
      cut(0, 2);
      expect(geo.drawRange.count).toBeGreaterThan(silhouette);

      const pos = geo.attributes.position;
      let blocked = 0;
      for (let i = 0; i < pos.count; i++) {
        const inDoor = Math.abs(pos.getX(i)) < door / 2 && pos.getY(i) < 2.5;
        const onRoof =
          pos.getY(i) > h.height && Math.abs(pos.getZ(i)) < h.depth / 2;
        if (inDoor || onRoof) blocked++;
      }
      expect(blocked).toBe(0);
      cut(0b111110, 2);
      expect(geo.drawRange.count).toBe(0);
    }
  },
);

it("curves the surf around sandy headlands and keeps the playable ground dry", () => {
  const { scene } = buildBeach();
  const shore = scene.getObjectByName("Bay shore")!.children[0];
  if (!(shore instanceof T.Mesh)) throw Error("No shoreline");
  const vertices = shore.geometry.attributes.position;
  let dry = Infinity;
  const tide: number[] = [];
  for (let i = 0; i < vertices.count; i++) {
    const radius = Math.hypot(vertices.getX(i), vertices.getZ(i));
    const height = vertices.getY(i);
    if (radius <= 192) dry = Math.min(dry, height);
    if (Math.abs(height + 0.31) < 0.04) tide.push(radius);
  }

  expect(dry).toBeGreaterThanOrEqual(0);
  expect(Math.min(...tide)).toBeGreaterThan(192);
  expect(Math.max(...tide) - Math.min(...tide)).toBeGreaterThan(12);
});

it("grows lawns on village slopes, clears the beach and hides blades above the canopy", () => {
  const { scene, coast, renderer } = buildBeach();
  const lawn = scene.children.find(
    (part) => part instanceof T.Mesh && part.geometry.hasAttribute("blade"),
  );
  if (!(lawn instanceof T.Mesh)) throw Error("No lawn");

  coast.update(0, 0, new T.Vector3(70, 2, -54));
  expect(lawn.visible).toBe(true);
  const shader = {
    ...T.ShaderLib.lambert,
    uniforms: {},
  } as T.WebGLProgramParametersWithUniforms;
  lawn.material.onBeforeCompile(shader, renderer);
  const meadow = shader.uniforms.heightField.value;
  if (!(meadow instanceof T.DataTexture)) throw Error("No heightfield");
  expect(shader.uniforms.trails.value).toBe(footpaths(1).map);
  checkLawns(meadow);
  coast.update(1, 0, new T.Vector3(70, 100, -54));
  expect(lawn.visible).toBe(false);
});

function checkLawns(map: T.DataTexture) {
  const { data, width } = map.image;
  const center = (width - 1) / 2;
  const lawns = [0, 0, 0, 0];
  let beach = 0;
  let gap = 0;

  for (let x = -192; x <= 192; x += 6) {
    for (let z = -192; z <= 192; z += 6) {
      const i = 2 * ((z + center) * width + x + center);
      const growth = T.DataUtils.fromHalfFloat(data[i + 1]);
      const radius = Math.hypot(x, z);
      if (radius > 188) beach = Math.max(beach, growth);
      if (growth < 0.65 || radius > 170) continue;
      lawns[Number(x > 0) * 2 + Number(z > 0)]++;
      const height = T.DataUtils.fromHalfFloat(data[i]);
      gap = Math.max(gap, Math.abs(height - elevationAt(1, x, z)));
    }
  }
  expect(Math.min(...lawns)).toBeGreaterThan(240);
  expect(beach).toBeLessThan(0.2);
  expect(gap).toBeLessThan(0.01);
}

it("sets the offshore cliffs into the sea bed beyond the moorings", () => {
  const { scene } = buildBeach();
  const islands = scene.getObjectByName("Outer islands");
  expect(islands).toBeDefined();
  const bounds = new T.Box3().setFromObject(islands!);
  expect(bounds.min.y).toBeLessThan(-1);
  expect(bounds.max.y).toBeGreaterThan(35);
  expect(bounds.max.x).toBeGreaterThan(250);
  expect(bounds.min.x).toBeLessThan(-250);
});

it("roots fern clumps beside the trees while keeping the lanes open", () => {
  const { scene, coast } = buildBeach();
  const plants = scene.getObjectByName("Dune ferns");
  if (!(plants instanceof T.InstancedMesh)) throw Error("No shoreline ferns");

  const matrix = new T.Matrix4();
  const p = new T.Vector3();
  const paths = footpaths(1);
  for (const x of [-120, 0, 120]) {
    coast.update(0, 0, new T.Vector3(x, 0, 0));
    expect(plants.count).toBeGreaterThan(30);
    let error = 0;
    let wear = 0;
    for (let i = 0; i < plants.count; i++) {
      plants.getMatrixAt(i, matrix);
      p.setFromMatrixPosition(matrix);
      error = Math.max(error, Math.abs(p.y - elevationAt(1, p.x, p.z)));
      wear = Math.max(wear, paths.at(p.x, p.z));
    }
    expect(error).toBeLessThan(0.06);
    expect(wear).toBeLessThan(0.3);
  }

  coast.update(1, 0, new T.Vector3(0, 96, 0));
  expect(plants.count).toEqual(0);
});

it("hangs the same enamel shop sign over both entrances clear of the doorway", () => {
  const signs = new Set<number>();
  for (const [index, home] of shelters(1).entries()) {
    const b = new Structure(home.width, home.depth, home.height);
    decorateLodge(b, home, index, 0x217277);
    const { geo } = b.build();
    const { position, uv, finish } = geo.attributes;
    const fronts = new Map<number, number>();
    for (let i = 0; i < position.count; i++) {
      if (finish.getX(i) > -5) continue;
      fronts.set(Math.sign(position.getZ(i)), finish.getX(i));
      if (position.getY(i) < 2.5) throw Error("Sign obstructs the doorway");
      if (uv.getY(i) < 0 || uv.getY(i) > 1)
        throw Error("Sign extends outside its artwork");
    }
    expect(fronts.size).toBe(2);
    expect(fronts.get(-1)).toEqual(fronts.get(1));
    signs.add(fronts.get(1)!);
  }
  expect(signs.size).toBeGreaterThan(10);
});

it("culls palms behind the harbour while leaving the opposite shore intact", () => {
  const { scene } = buildBeach();
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 520);
  camera.position.set(0, 3, -170);
  camera.lookAt(0, 7, -192);
  camera.updateMatrixWorld();
  const frustum = new T.Frustum().setFromProjectionMatrix(
    camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse),
  );

  let visible = 0;
  let total = 0;
  for (const tree of scene.children) {
    if (!(tree instanceof T.InstancedMesh) || tree.name !== "Date palms")
      continue;
    total += tree.count;
    if (frustum.intersectsObject(tree)) visible += tree.count;
  }
  expect(visible).toBeGreaterThan(0);
  expect(visible).toBeLessThan(total * 0.5);
});
