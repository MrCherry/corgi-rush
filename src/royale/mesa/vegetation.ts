import * as T from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { elevationAt } from "../ground";
import { type Tree, rockHull } from "../groves";
import { footpaths } from "../valley/paths";
import { Batch, point, TAU } from "../valley/geometry";

const V = T.Vector3;
const treeHeight = 8;
const trunkRadius = 0.3;
const up = new V(0, 1, 0);

type Section = [along: number, y: number, radius: number];

function growStem(b: Batch, angle: number, path: Section[]) {
  const axis = point(angle, 1);
  const across = point(angle + TAU / 4, 1);
  let lower: T.Vector3[] = [];
  for (const [i, [distance, y, r]] of path.entries()) {
    const [start, base] = path[Math.max(i - 1, 0)];
    const [end, top] = path[Math.min(i + 1, path.length - 1)];
    const normal = axis
      .clone()
      .multiplyScalar(top - base)
      .addScaledVector(up, start - end)
      .normalize();

    const ring = Array.from({ length: 16 }, (_, j) => {
      const theta = (j * TAU) / 16;
      const radius = r * (j % 2 ? 0.88 : 1);
      return point(angle, distance, y)
        .addScaledVector(normal, radius * Math.cos(theta))
        .addScaledVector(across, radius * Math.sin(theta));
    });

    if (i > 0) {
      const shades = y < 1 ? [0x53673c, 0x405533] : [0x62804b, 0x467248];
      for (let j = 0; j < ring.length; j++) {
        const next = (j + 1) % ring.length;
        b.face(shades[j % 2], lower[next], lower[j], ring[j], ring[next]);
      }
    }
    lower = ring;
  }
}

function growSaguaro(variant: number) {
  const b = new Batch();
  growStem(b, 0, [
    [0, -0.36, 0.324],
    [0, 1.1, 0.313],
    [0, 5.4, trunkRadius],
    [0, 7.77, 0.256],
    [0, 7.946, 0.183],
    [0, treeHeight, 0],
  ]);

  for (let i = 0; i < 2 + (variant % 2); i++) {
    const angle = i * 2.83 + 0.74 * Math.sin(variant + i);
    const y = 2.92 + Math.cos(variant * 5 + i * 2.21);
    const x = 0.87 + 0.18 * Math.sin(i + variant * 3.1);
    const top = Math.max(
      y + 1.19,
      5.34 + 1.23 * Math.sin(i * 2.76 + variant * 1.6),
    );
    growStem(b, angle, [
      [0.09, y, 0.226],
      [x * 0.68, y + 0.05, 0.194],
      [x * 0.92, y + 0.189, 0.191],
      [x, y + 0.44, 0.187],
      [x, top - 0.18, 0.168],
      [x, top - 0.048, 0.108],
      [x, top, 0],
    ]);

    if (i === variant % 2) {
      const crown = point(angle, x, top);
      for (let k = 0; k < 4; k++)
        b.ball(
          crown.clone().add(point(k * 1.57, 0.094, -0.004)),
          0.109,
          k % 2 ? 0xce3929 : 0xffc159,
        );
    }
  }
  return b.geometry();
}

function growYucca(b: Batch, base: T.Vector3, angle: number) {
  const palette = [0x697145, 0xa18e48, 0x7f924e, 0x5c6e3e];
  b.ball(base, 0.581, 0x655034);
  for (let i = 0; i < 39; i++) {
    const a = angle + i * 2.4;
    const elevation = (i / 38) * 2.31 - 0.79;
    const reach = 0.782 + Math.cos(1.71 * a) * 0.231;
    const tip = point(
      a,
      reach * Math.cos(elevation),
      reach * Math.sin(elevation),
    ).add(base);
    const side = point(a + TAU / 4, 0.108);
    const shade = i < 7 ? 0x825637 : palette[i % 4];
    b.face(shade, base.clone().sub(side), base.clone().add(side), tip);
  }
}

function growJoshua(variant: number) {
  const b = new Batch();
  const shoulder = point(variant, 0.094, 3.98);
  b.beam(new V(0, -0.29, 0), shoulder, trunkRadius, 0x735039);
  b.beam(shoulder, new V(0.034, 5.41, -0.123), 0.265, 0x5e3a23);

  for (let i = 0; i < 5; i++) {
    const a = variant + i * 2.4;
    const start = point(variant, 0.078, 3.41 + i * 0.448);
    const reach = 1.447 + 0.543 * Math.cos(2.26 * variant + i * 3.47);
    const elbow = point(a, reach, start.y + 0.627);
    const tip = point(
      a + 0.139,
      reach + 0.161,
      elbow.y + 1.36 + 0.58 * Math.sin(i + variant),
    );
    b.beam(start, elbow, 0.17, 0x7e5436);
    b.beam(elbow, tip, 0.149, 0x59402b);
    growYucca(b, tip, a);
    if ((i + variant) % 2 === 0) {
      const fork = tip.clone().add(point(a + 1.5, 0.924, -0.22));
      b.beam(elbow, fork, 0.097, 0x80613d);
      growYucca(b, fork, a + 0.22);
    }
  }
  return b.geometry();
}

function positionTrees(
  planting: T.InstancedMesh,
  species: Tree[],
  variant: number,
) {
  const placement = new T.Object3D();
  const tint = new T.Color();
  for (let i = 0; i < planting.count; i++) {
    const { x, z, height, r } = species[i * 3 + variant];
    placement.position.set(x, elevationAt(3, x, z), z);
    placement.scale.set(r / trunkRadius, height / treeHeight, r / trunkRadius);
    placement.rotation.y = 1.9 * x + 0.65 * z;
    placement.updateMatrix();
    planting.setMatrixAt(i, placement.matrix);

    const warmth = Math.sin(x * 11 + z * 2.44);
    tint.setRGB(1 + 0.39 * warmth, 0.92 + 0.21 * warmth, 0.89 - 0.28 * warmth);
    planting.setColorAt(i, tint);
  }
}

function plantTrees(
  scene: T.Scene,
  trees: readonly Tree[],
  kind: "pine" | "birch",
) {
  const species = trees.filter((t) => t.kind === kind);
  const cactus = kind === "pine";
  const finish = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.87,
  });

  for (let variant = 0; variant < 3 && variant < species.length; variant++) {
    const plant = cactus ? growSaguaro(variant) : growJoshua(variant);
    const planting = new T.InstancedMesh(
      plant,
      finish,
      Math.ceil((species.length - variant) / 3),
    );
    planting.name = cactus ? "Saguaro" : "Joshua tree";
    planting.castShadow = planting.receiveShadow = true;
    positionTrees(planting, species, variant);
    scene.add(planting);
  }
}

function addStone(b: Batch, rock: Tree) {
  const points = rockHull(rock);
  const hull = new ConvexGeometry(
    Array.from({ length: points.length / 3 }, (_, i) =>
      new V().fromArray(points, i * 3),
    ),
  );
  const { x, z } = rock;
  const tint = 1 + 0.27 * Math.cos(5.185 * x + z * 3.06);
  const color = new T.Color(tint * 1.34, tint * 0.695, tint * 0.54);
  b.piece(hull, new V(x, elevationAt(3, x, z), z), new V(1, 1, 1), color);
  hull.dispose();
}

function shadeStrata(geometry: T.BufferGeometry) {
  const { position, normal, color } = geometry.attributes;
  const uv = new T.BufferAttribute(new Float32Array(position.count * 2), 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const top = Math.abs(normal.getY(i)) > 0.71;
    const east = Math.abs(normal.getX(i)) > Math.abs(normal.getZ(i));
    const u = top || !east ? x : z;
    const v = top ? z : y;
    uv.setXY(i, u * 0.245, v * 0.292);

    const layer = y + x * 0.089 - z * 0.056 + 0.039 * Math.sin(1.84 * x);
    const value = 1 - 0.22 * Math.pow(Math.sin(5.1 * layer), 8);
    color.setXYZ(
      i,
      color.getX(i) * value,
      color.getY(i) * value,
      color.getZ(i) * value,
    );
  }
  geometry.setAttribute("uv", uv);
}

function laySandstone(
  scene: T.Scene,
  trees: readonly Tree[],
  load: (name: string, srgb?: boolean) => T.Texture,
) {
  const stone = trees.filter((t) => t.kind === "rock");
  if (!stone.length) return;
  const pile = new Batch();
  for (const rock of stone) addStone(pile, rock);
  const geometry = pile.geometry();
  shadeStrata(geometry);

  const stoneMesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      map: load("cliff_side"),
      normalMap: load("cliff_side-n", false),
      normalScale: new T.Vector2(0.54, 0.54),
      roughness: 0.91,
      vertexColors: true,
    }),
  );
  stoneMesh.name = "Sandstone";
  stoneMesh.castShadow = stoneMesh.receiveShadow = true;
  scene.add(stoneMesh);
}

export function plantDesert(
  scene: T.Scene,
  trees: readonly Tree[],
  load: (name: string, srgb?: boolean) => T.Texture,
) {
  plantTrees(scene, trees, "pine");
  plantTrees(scene, trees, "birch");
  laySandstone(scene, trees, load);
}

type Random = () => number;
function growBunchgrass(random: Random) {
  const b = new Batch();
  for (let i = 0; i < 18; i++) {
    const a = TAU * random();
    const root = point(a, 0.07 * random(), -0.037);
    const bend = point(a, 0.081 + random() * 0.03, 0.145);
    const tip = point(
      a + 0.14,
      0.19 + random() * 0.231,
      0.21 + random() * 0.242,
    );
    const edge = point(a + TAU / 4, 0.023);
    const left = bend.clone().sub(edge),
      right = bend.clone().add(edge);
    b.face(
      0x75603c,
      root.clone().sub(edge),
      root.clone().add(edge),
      right,
      left,
    );
    b.face(i % 2 ? 0xb9a367 : 0xddd181, left, right, tip);
  }
  return b.geometry();
}

function growPear() {
  const pads = new T.IcosahedronGeometry(1);
  const b = new Batch();
  const leaf = (x: number, y: number, angle: number) => {
    const turn = new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), angle);
    b.piece(pads, new V(x, y, 0), new V(0.165, 0.203, 0.083), 0x6a8f54, turn);
  };
  leaf(0, 0.099, 0.031);
  for (const s of [-1, 1]) {
    leaf(s * 0.153, 0.317, -s * 0.624);
    leaf(s * 0.334, 0.53, -s * 0.17);
    b.ball(new V(s * 0.344, 0.722, 0), 0.112, 0xb32c37);
    b.ball(new V(s * 0.26, 0.721, 0), 0.072, 0xffbb39);
  }
  return b.geometry();
}

function scatterGrit(random: Random) {
  const b = new Batch();
  const stone = new T.IcosahedronGeometry(1);
  for (let i = 0; i < 4; i++) {
    const r = 0.034 + 0.127 * random() ** 2;
    const origin = point(random() * TAU, 0.35 * random());
    b.piece(
      stone,
      origin,
      new V(r * 1.11, r * 0.62, r),
      [0x925434, 0xba7448, 0xb86335, 0xd19361][i],
    );
  }
  return b.geometry();
}

const fadeEnd = 48;
const updateStep = 6;
const cellSize = 16;
type Patch = { x: number; z: number; instances: number[] };
function growPatches(radius: number, count: number, random: Random) {
  const paths = footpaths(3);
  const cells = new Map<number, Patch>();
  const p = new V();
  let anchor = new V();

  for (let i = 0; i < count; i++) {
    if (i % 7 === 0)
      anchor = point(random() * TAU, Math.sqrt(random()) * radius);
    p.copy(anchor).add(point(random() * TAU, random() * 2.6));
    if (paths.at(p.x, p.z) > 0.26) continue;
    p.y = elevationAt(3, p.x, p.z) - 0.011;
    const warm = 0.23 * Math.sin(p.x * 0.261 + p.z * 0.098);
    const scale = 0.36 + random() * 0.75 + warm;

    const u = Math.floor(p.x / cellSize),
      v = Math.floor(p.z / cellSize);
    const id = u + 64 * v;
    const patch = cells.get(id) ?? {
      x: (u + 0.5) * cellSize,
      z: (v + 0.5) * cellSize,
      instances: [],
    };
    patch.instances.push(p.x, p.y, p.z, scale, random() * TAU);
    cells.set(id, patch);
  }
  return [...cells.values()];
}

function createWindMaterial(wind: number) {
  const finish = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const viewer = { value: new V() };
  const breeze = { value: 0 };
  finish.onBeforeCompile = (shader) => {
    shader.uniforms.viewer = viewer;
    shader.uniforms.breeze = breeze;
    shader.vertexShader =
      "uniform vec3 viewer; uniform float breeze;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `vec3 root=instanceMatrix[3].xyz;
       float fade=1.-smoothstep(27.,${fadeEnd}.,distance(root,viewer));
       vec3 transformed=position*fade;
       transformed.x+=sin(root.x*.61+root.z*.16+breeze)*transformed.y*transformed.y*${wind.toFixed(3)};`,
      );
  };
  finish.customProgramCacheKey = () => "mesa-cover-" + wind;
  return { finish, viewer, breeze };
}

const range = fadeEnd + updateStep;
const tupleSize = 5;
function plantGroundCover(
  scene: T.Scene,
  name: string,
  geometry: T.BufferGeometry,
  patches: Patch[],
  wind: number,
) {
  const { finish, viewer, breeze } = createWindMaterial(wind);
  const maxCells = (Math.ceil((2 * range) / cellSize) + 1) ** 2;
  const capacity = patches
    .map((p) => p.instances.length / tupleSize)
    .sort((a, b) => b - a)
    .slice(0, maxCells)
    .reduce((a, b) => a + b, 0);
  const mesh = new T.InstancedMesh(geometry, finish, capacity);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const last = new V(Infinity, 0, 0);
  const plant = new T.Object3D();

  return (focus: T.Vector3, time: number) => {
    viewer.value.copy(focus);
    breeze.value = time * 1.84;
    if (last.distanceToSquared(focus) < updateStep ** 2) return;
    last.copy(focus);

    let count = 0;
    for (const patch of patches) {
      if (Math.hypot(patch.x - focus.x, patch.z - focus.z) > range + cellSize)
        continue;
      const data = patch.instances;
      for (let j = 0; j < data.length; j += tupleSize) {
        plant.position.fromArray(data, j);
        if (plant.position.distanceToSquared(focus) > range ** 2) continue;
        plant.scale.setScalar(data[j + 3]);
        plant.rotation.y = data[j + 4];
        plant.updateMatrix();
        mesh.setMatrixAt(count++, plant.matrix);
      }
    }

    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export function scatterDesert(scene: T.Scene, radius: number, random: Random) {
  const grow = (
    name: string,
    geometry: T.BufferGeometry,
    density: number,
    wind: number,
  ) =>
    plantGroundCover(
      scene,
      name,
      geometry,
      growPatches(radius, Math.round(radius * radius * density), random),
      wind,
    );

  const grasses = grow("Desert grass", growBunchgrass(random), 1.08, 0.31);
  const pricklyPears = grow("Prickly pear", growPear(), 0.096, 0.014);
  const gravel = grow("Loose sandstone", scatterGrit(random), 0.72, 0);
  return (focus: T.Vector3, time: number) => {
    grasses(focus, time);
    pricklyPears(focus, time);
    gravel(focus, time);
  };
}
