import * as T from "three";
import { type Tree, rockHull } from "../groves";
import { elevationAt } from "../ground";
import { shelters, houseWorld } from "../shelters";
import { Batch, point, TAU } from "../valley/geometry";

const V = T.Vector3;
const cushion = new T.SphereGeometry(1, 5, 3);
const spray = new T.PlaneGeometry();
type Random = () => number;

function addStone(batch: Batch, tree: Tree) {
  const hull = rockHull(tree);
  const vertex = (row: number, i: number) =>
    new V().fromArray(hull, 3 * (9 * row + (i % 9)));
  for (let i = 0; i < 9; i++) {
    for (let row = 0; row < 3; row++) {
      batch.face(
        [0x443746, 0x6a5962, 0x84737a][row],
        vertex(row, i),
        vertex(row + 1, i),
        vertex(row + 1, i + 1),
        vertex(row, i + 1),
      );
    }
    batch.face(
      0x697245,
      vertex(3, i + 1),
      vertex(3, i),
      new V(0, tree.height * 1.03, 0),
    );
  }
}

function addCrown(
  wood: Batch,
  flowers: Batch,
  end: T.Vector3,
  size: number,
  cherry: boolean,
  random: Random,
) {
  const shade = cherry ? 0xdf7796 : 0x214735;
  const sun = cherry ? 0xffb7c8 : 0x508355;
  wood.piece(cushion, end, new V(size, 0.43 * size, 0.84 * size), shade);
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3 + random();
    const tip = end.clone().add(point(a, 0.65 * size, random() * 0.31 * size));
    wood.piece(cushion, tip, new V(0.72, 0.37, 0.71).multiplyScalar(size), sun);
    if (!cherry) continue;
    const tilt = new T.Quaternion().setFromEuler(
      new T.Euler(random() - 0.65, a, random() - 0.5, "YXZ"),
    );
    flowers.piece(
      spray,
      tip,
      new V(2.4 * size, 1.5 * size, 1),
      new T.Color(1.33, 0.68 + random() * 0.32, 0.9),
      tilt,
    );
  }
}

function plantTree(wood: Batch, flowers: Batch, tree: Tree, random: Random) {
  const { r, height: h } = tree;
  const cherry = tree.kind === "pine";
  const fork = new V(0, h * 0.36, 0);
  wood.beam(new V(0, -0.55, 0), fork, r * 1.09, 0x38212b);
  const top = new V(r, h * 0.86, -r);
  wood.beam(fork, top, r * 0.69, 0x472934);
  const size = h * (cherry ? 0.144 : 0.108);
  addCrown(wood, flowers, top, size, cherry, random);

  for (let j = 0; j < 6; j++) {
    const a = j * 2.4 + random() * 0.57;
    const base = fork.clone().lerp(top, j * 0.105);
    const elbow = base.clone().add(point(a, size * 0.98, size * 0.37));

    const end = elbow
      .clone()
      .add(
        point(
          a + random() - 0.5,
          size * (0.71 + random() * 0.52),
          size * (0.52 + random() * 0.79),
        ),
      );

    wood.beam(base, elbow, r * 0.49, 0x40252d);
    wood.beam(elbow, end, r * 0.26, 0x4b2b35);
    addCrown(
      wood,
      flowers,
      end,
      size * (0.69 + random() * 0.31),
      cherry,
      random,
    );
  }
}

function addIris(batch: Batch, color: number) {
  for (const s of [-1, 1]) {
    batch.box(s * 0.068, 0.135, 0, 0.048, 0.39, 0.021, 0x507036, -s * 0.45);
    batch.piece(
      cushion,
      new V(s * 0.05, 0.316, 0.01),
      new V(0.067, 0.041, 0.08),
      color,
    );
  }
  batch.box(0, 0.15, 0, 0.019, 0.353, 0.018, 0x668d37);
  batch.ball(new V(0, 0.35, 0), 0.067, 0xffcb49);
}

function addIrises(batch: Batch, random: Random) {
  for (const h of shelters(4)) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 18; i++) {
        const { x, z } = houseWorld(
          h,
          side * (h.width * 0.31 + random() * 1.14),
          h.depth / 2 + 0.55 + random() * 0.74,
        );
        batch.at(
          new V(x, elevationAt(4, x, z), z),
          random() * TAU,
          0.6 + random() * 0.53,
        );
        addIris(batch, i % 3 ? 0x9762da : 0xffe6ec);
      }
    }
  }
}

export function plantGardens(
  scene: T.Scene,
  trees: Tree[],
  blooms: T.Texture,
  random: Random,
) {
  const cells = new Map<string, { wood: Batch; flowers: Batch }>();
  for (const tree of trees) {
    const { x, z } = tree;
    const key = Math.floor(x / 64) + "," + Math.floor(z / 64);
    const cell = cells.get(key) ?? { wood: new Batch(), flowers: new Batch() };
    cells.set(key, cell);
    const ground = new V(x, elevationAt(4, x, z), z);
    cell.wood.at(ground);
    cell.flowers.at(ground);
    if (tree.kind === "rock") addStone(cell.wood, tree);
    else plantTree(cell.wood, cell.flowers, tree, random);
  }

  const petals = new T.MeshLambertMaterial({
    map: blooms,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.42,
    alphaToCoverage: true,
    emissive: 0x55212e,
  });

  const close: T.Mesh[] = [];
  for (const cell of cells.values()) {
    const wood = cell.wood.mesh();
    wood.castShadow = wood.receiveShadow = true;
    scene.add(wood);
    const flowers = cell.flowers.mesh(petals);
    if (!flowers.geometry.attributes.position.count) continue;
    flowers.geometry.computeBoundingSphere();
    close.push(flowers);
    scene.add(flowers);
  }

  const beds = new Batch();
  addIrises(beds, random);
  const irises = beds.mesh();
  scene.add(irises);

  return (focus: T.Vector3) => {
    irises.visible = focus.y < 35;
    for (const mesh of close)
      mesh.visible = mesh.geometry.boundingSphere!.distanceToPoint(focus) < 65;
  };
}
