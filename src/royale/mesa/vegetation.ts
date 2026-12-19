import * as T from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { elevationAt } from "../ground";
import { type Tree, rockHull } from "../groves";
import { distanceToWash } from "./wash";
import { footpaths } from "../valley/paths";
import { Batch, point, TAU } from "../valley/geometry";

const V = T.Vector3;
const treeHeight = 8;
const trunkRadius = 0.3;
const up = new V(0, 1, 0);

type Section = [along: number, y: number, radius: number];

function growStem(
  b: Batch,
  uv: number[],
  angle: number,
  sides: number,
  path: Section[],
) {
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

    const ring = Array.from({ length: sides }, (_, j) => {
      const theta = (j * TAU) / sides;
      const radius = r * (j % 2 ? 0.939 : 1);
      return point(angle, distance, y)
        .addScaledVector(normal, radius * Math.cos(theta))
        .addScaledVector(across, radius * Math.sin(theta));
    });

    if (i > 0) {
      const shade = 0x618459;
      for (let j = 0; j < ring.length; j++) {
        const next = (j + 1) % ring.length;
        b.face(shade, lower[next], lower[j], ring[j], ring[next]);
        uv.push(j + 1, base, j, base, j, y, j + 1, y);
      }
    }
    lower = ring;
  }
}

function growSaguaro(variant: number) {
  const b = new Batch();
  const uv: number[] = [];
  const lean = [0.24, -0.34, 0.12][variant];
  growStem(b, uv, 0, 16, [
    [0, -0.62, 0.377],
    [0, 1.14, 0.292],
    [lean * 0.16, 3.8, trunkRadius],
    [lean * 0.65, 6.4, 0.359],
    [lean, 7.69, 0.279],
    [lean, 7.9, 0.205],
    [lean, treeHeight, 0],
  ]);

  const crown = new V();
  for (let i = 0; i < variant + 1; i++) {
    const angle = i * 2.83 + 0.74 * Math.sin(variant + i);
    const y = 3.96 + 0.93 * Math.cos(variant * 5 + i * 2.21);
    const reach = 1.09 + 0.31 * Math.sin(i + variant * 3.1);
    const x = reach + 0.31 * Math.sin(variant * 2.3 + i * 1.93);
    const top = Math.max(
      y + 1.24,
      5.83 + 1.31 * Math.sin(i * 2.76 + variant * 1.6),
    );
    growStem(b, uv, angle, 12, [
      [0.09, y, 0.247],
      [reach * 0.58, y + 0.03, 0.225],
      [reach * 0.85, y + 0.23, 0.196],
      [reach, y + 0.63, 0.182],
      [x, top - 0.24, 0.211],
      [x, top - 0.059, 0.149],
      [x, top, 0],
    ]);

    if (i === variant % 2) crown.copy(point(angle, x, top));
  }
  for (let k = 0; k < 4; k++)
    b.ball(
      crown.clone().add(point(k * 1.57, 0.097, -0.012)),
      0.114,
      k % 2 ? 0xd83920 : 0xffce65,
    );

  const plant = b.geometry();
  const ribs = new T.BufferAttribute(
    new Float32Array(plant.attributes.position.count * 2),
    2,
  );
  ribs.array.set(uv);
  plant.setAttribute("uv", ribs);
  return plant;
}

function shadeSaguaro(material: T.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec2 rib;\n" +
      shader.vertexShader.replace("#include <uv_vertex>", "rib=uv;");
    shader.fragmentShader =
      "varying vec2 rib;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
       float nearStem=1.-smoothstep(.15,.83,fwidth(rib.y)*10.);
       float ridge=cos(rib.x*6.283+.15*sin(rib.y*11.));
       diffuseColor.rgb*=mix(vec3(.74,.67,.56),vec3(1.21,1.16,.94),smoothstep(.13,7.8,rib.y));
       float spots=length(fract(vec2(rib.x,rib.y*10.))-.5);
       diffuseColor.rgb*=1.-nearStem*(.12+.19*ridge);
       diffuseColor.rgb+=vec3(.39,.32,.23)*nearStem*(1.-smoothstep(.02,.104,spots));`,
      );
  };
}

function growYucca(b: Batch, base: T.Vector3, angle: number) {
  const palette = [0x89995b, 0xc3ac59, 0x7f9b68, 0x647d51];
  b.ball(base, 0.581, 0x655034);
  for (let i = 0; i < 39; i++) {
    const a = angle + i * 2.4;
    const elevation = (i / 38) * 2.72 - 1.22;
    const reach = 1.06 + Math.cos(1.71 * a) * 0.31;
    const tip = point(
      a,
      reach * Math.cos(elevation),
      reach * Math.sin(elevation),
    ).add(base);
    const side = point(a + TAU / 4, 0.145);
    const shade = i < 7 ? 0x825637 : palette[i % 4];
    b.face(shade, base.clone().sub(side), base.clone().add(side), tip);
  }
}

function growJoshua(variant: number) {
  const b = new Batch();
  const shoulder = point(variant, 0.18, 3.68);
  b.beam(new V(0, -0.65, 0), shoulder, trunkRadius, 0x735039);
  b.beam(shoulder, new V(0.034, 5.41, -0.123), 0.265, 0x5e3a23);

  for (let i = 0; i < 5; i++) {
    const a = variant + i * 2.4;
    const start = point(variant, 0.089, 3.24 + i * 0.492);
    const reach = 1.72 + 0.83 * Math.cos(2.26 * variant + i * 3.47);
    const elbow = point(a, reach, start.y + 0.627);
    const tip = point(
      a + 0.139,
      reach + 0.161,
      elbow.y + 1.19 + 0.51 * Math.sin(i + variant),
    );
    b.beam(start, elbow, 0.215, 0x765035);
    b.beam(elbow, tip, 0.165, 0x59402b);
    growYucca(b, tip, a);
    if ((i + variant) % 2 === 0) {
      const fork = tip.clone().add(point(a + 1.5, 0.924, -0.22));
      b.beam(elbow, fork, 0.097, 0x80613d);
      growYucca(b, fork, a + 0.22);
    }
  }
  return b.geometry();
}

function addSpray(
  b: Batch,
  uv: number[],
  start: T.Vector3,
  angle: number,
  size: number,
  lift: number,
  shade: number,
  grass = false,
) {
  const edge = point(angle + TAU / 4, size * 0.59);
  const end = start.clone().add(point(angle, size * 0.85, size * lift));
  b.face(
    shade,
    start.clone().sub(edge),
    start.clone().add(edge),
    end.clone().add(edge),
    end.clone().sub(edge),
  );

  const u = grass && Math.sin(angle) > 0 ? 0.5 : 0;
  const v = grass ? 0 : 0.5;
  uv.push(
    u + 0.003,
    v + 0.003,
    u + 0.497,
    v + 0.003,
    u + 0.497,
    v + 0.497,
    u + 0.003,
    v + 0.497,
  );
}

function finishLeaves(b: Batch, uv: number[]) {
  const leaves = b.geometry();
  leaves.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const normal = leaves.getAttribute("normal");
  const color = leaves.getAttribute("color");
  for (let i = 0; i < normal.count; i++) {
    normal.setY(i, Math.abs(normal.getY(i)) + 0.78);
    const sunlight = i % 4 < 2 ? 0.62 : 1.55;
    color.setXYZ(
      i,
      color.getX(i) * sunlight,
      color.getY(i) * sunlight,
      color.getZ(i) * sunlight,
    );
  }
  return leaves;
}

function growMesquite() {
  const trunk = new Batch();
  const leaves = new Batch();
  const uv: number[] = [];
  const fork = new V(0.14, 4.2, -0.12);
  trunk.beam(new V(0, -0.7, 0), fork, trunkRadius, 0x714834);

  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const elbow = point(angle, 1.71 + Math.cos(i * 3.1) * 0.52, 4 + 0.21 * i);
    const tip = point(
      angle + 0.23,
      2.52 + 0.91 * Math.sin(1.91 * i),
      elbow.y + 0.68,
    );
    trunk.beam(fork, elbow, 0.19, 0x6a4834);
    trunk.beam(elbow, tip, 0.097, 0x5b4632);

    for (let j = 0; j < 7; j++) {
      const origin = j % 2 ? elbow : tip;
      const tint = [0xe9b878, 0xccb597, 0xffd49f][(i + j) % 3];
      addSpray(
        leaves,
        uv,
        origin,
        angle + j * 2.4,
        1.92 + 0.25 * Math.sin(i + j),
        0.54 + 0.33 * Math.cos(j),
        tint,
      );
    }
  }
  return { wood: trunk.geometry(), crown: finishLeaves(leaves, uv) };
}

function growScrub(grass: boolean) {
  const b = new Batch();
  const uv: number[] = [];
  const shades = grass
    ? [0xffc777, 0xffb564, 0xe89c68]
    : [0xe9c1a8, 0xcac6ce, 0xe9debf];
  const count = grass ? 4 : 7;

  for (let i = 0; i < count; i++) {
    const angle = i * 2.4;
    const size = (grass ? 0.39 : 0.58) * (0.91 + 0.25 * Math.cos(i));
    const base = point(angle, 0.04, -0.035);
    addSpray(
      b,
      uv,
      base,
      angle,
      size,
      0.91 + 0.34 * Math.sin(i),
      shades[i % 3],
      grass,
    );
  }
  return finishLeaves(b, uv);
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
    tint.setRGB(1 + 0.26 * warmth, 0.97 + 0.18 * warmth, 1 - 0.17 * warmth);
    planting.setColorAt(i, tint);
  }
}

function plantTrees(
  scene: T.Scene,
  trees: readonly Tree[],
  kind: "pine" | "birch",
  botanic: T.Texture,
) {
  const species = trees.filter((t) => t.kind === kind);
  const cactus = kind === "pine";
  const finish = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.87,
  });

  if (cactus) shadeSaguaro(finish);
  function add(
    name: string,
    geometry: T.BufferGeometry,
    material: T.Material,
    variant: number,
  ) {
    const planting = new T.InstancedMesh(
      geometry,
      material,
      Math.ceil((species.length - variant) / 3),
    );
    planting.name = name;
    planting.castShadow = planting.receiveShadow = true;
    positionTrees(planting, species, variant);
    scene.add(planting);
  }
  for (let variant = 0; variant < 3 && variant < species.length; variant++) {
    if (cactus) add("Saguaro", growSaguaro(variant), finish, variant);
    else if (variant < 2)
      add("Joshua tree", growJoshua(variant), finish, variant);
    else {
      const mesquite = growMesquite();
      const leaves = new T.MeshLambertMaterial({
        map: botanic,
        alphaTest: 0.39,
        vertexColors: true,
        side: T.DoubleSide,
      });
      add("Mesquite", mesquite.wood, finish, variant);
      add("Mesquite leaves", mesquite.crown, leaves, variant);
    }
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
  const color = new T.Color(tint * 1.34, tint * 0.92, tint * 0.89);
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
  const botanic = load("../valley/botanic");
  botanic.anisotropy = 4;
  plantTrees(scene, trees, "pine", botanic);
  plantTrees(scene, trees, "birch", botanic);
  laySandstone(scene, trees, load);
}

type Random = () => number;
function growBunchgrass(random: Random) {
  const b = new Batch();
  for (let i = 0; i < 11; i++) {
    const a = TAU * random();
    const root = point(a, 0.07 * random(), -0.037);
    const bend = point(a, 0.081 + random() * 0.03, 0.145);
    const tip = point(
      a + 0.14,
      0.19 + random() * 0.231,
      0.21 + random() * 0.242,
    );
    const edge = point(a + TAU / 4, 0.013);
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
  for (let i = 0; i < 3; i++) {
    const r = 0.034 + 0.127 * random() ** 2;
    const origin = point(random() * TAU, 0.35 * random());
    b.piece(
      stone,
      origin,
      new V(r * 1.11, r * 0.62, r),
      [0x925434, 0xba7448, 0xd19361][i],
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
    const bank = 1 - T.MathUtils.smoothstep(distanceToWash(p.x, p.z), 5, 22);
    const stand =
      0.5 +
      0.3 * Math.sin(p.x * 0.174 + p.z * 0.192) +
      0.2 * Math.cos(p.z * 0.13 - p.x * 0.21);
    const scale = (0.42 + random() * 0.73) * (0.52 + 0.9 * stand + 0.4 * bank);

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

function createWindMaterial(wind: number, map?: T.Texture) {
  const finish = new T.MeshLambertMaterial({
    map: map ?? null,
    alphaTest: map ? 0.42 : 0,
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
       float nearEye=smoothstep(.6,1.52,distance(root,cameraPosition));
       vec3 transformed=position*fade*nearEye;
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
  map?: T.Texture,
) {
  const { finish, viewer, breeze } = createWindMaterial(wind, map);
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

export function scatterDesert(
  scene: T.Scene,
  radius: number,
  random: Random,
  botanic: T.Texture,
) {
  const grow = (
    name: string,
    geometry: T.BufferGeometry,
    density: number,
    wind: number,
    map?: T.Texture,
  ) =>
    plantGroundCover(
      scene,
      name,
      geometry,
      growPatches(radius, Math.round(radius * radius * density), random),
      wind,
      map,
    );

  const sage = grow("Sagebrush", growScrub(false), 0.52, 0.083, botanic);
  const flowers = grow("Desert blooms", growScrub(true), 2.88, 0.37, botanic);
  const grasses = grow("Desert grass", growBunchgrass(random), 1.2, 0.31);
  const pricklyPears = grow("Prickly pear", growPear(), 0.096, 0.014);
  const gravel = grow("Loose sandstone", scatterGrit(random), 0.72, 0);
  return (focus: T.Vector3, time: number) => {
    sage(focus, time);
    flowers(focus, time);
    grasses(focus, time);
    pricklyPears(focus, time);
    gravel(focus, time);
  };
}
