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

afterEach(() => vi.restoreAllMocks());

function stubTextures() {
  vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation(
    () => new T.Texture(),
  );
}

it("sweeps the harbour light beyond the shoreline and thins distant sand from the plane", () => {
  stubTextures();
  const scene = new T.Scene();
  const renderer = { shadowMap: {} } as T.WebGLRenderer;
  const coast = makeBeach(scene, renderer, 192);

  const lens = scene.getObjectByName("Harbour lens")!;
  expect(lens).toBeDefined();
  expect(Math.hypot(lens.position.x, lens.position.z)).toBeGreaterThan(192);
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
