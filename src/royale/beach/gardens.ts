import * as T from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { rockHull, type Tree } from "../groves";
import { elevationAt } from "../ground";
import { Batch, point, TAU } from "../valley/geometry";
import { footpaths } from "../valley/paths";

const V = T.Vector3;
type Random = () => number;
const detailRange = 56;
const updateDistance = 4;
const detailMargin = detailRange + updateDistance + 1;

function makePalm(random: Random) {
  const leaves = new Batch();
  const leaflets = new Batch();
  for (let i = 0; i < 5; i++)
    leaves.ball(point(i * 1.25, 0.25, -0.2), 0.36, i % 2 ? 0x9f7b26 : 0x737424);

  for (let i = 0; i < 14; i++) {
    const angle = 2.4 * i + random() * 0.27;
    const rise = i / 13;
    const green = new T.Color(0x285b23).lerp(new T.Color(0x98b73c), rise);
    const reach = 3.23 + random() * 0.71 - rise * 1.14;
    const blade = (t: number) =>
      point(angle, t * reach, t * (1.71 + rise * 2.7 - t * (3.74 - rise * 2)));

    for (const sign of [-1, 1]) {
      const across = point(angle + (sign * Math.PI) / 2, 1, -0.28);
      const edge = (t: number) =>
        blade(t).addScaledVector(across, 0.016 + 0.314 * Math.sin(t * Math.PI));
      for (let j = 0; j < 6; j++) {
        const a = j / 6,
          b = (j + 1) / 6;
        leaves.face(green, blade(a), blade(b), edge(b), edge(a));
      }
      addLeaflets(leaflets, blade, angle, sign, green, random);
    }
  }
  return { leaves, leaflets };
}

function addLeaflets(
  batch: Batch,
  blade: (t: number) => T.Vector3,
  angle: number,
  sign: number,
  green: T.Color,
  random: Random,
) {
  for (let i = 1; i < 17; i++) {
    const t = i / 18;
    const width =
      (0.17 + 0.527 * Math.sin(t * Math.PI)) * (0.84 + 0.32 * random());
    const reach = point(angle, 0.25 + 0.33 * t, 0.02);
    const side = point(
      angle + sign * 1.29,
      width,
      -width * (0.31 + 0.46 * random()),
    ).add(reach);

    const a = blade(t),
      b = blade(t + 0.047);
    const tip = a.clone().add(side);
    const mid = a.clone().lerp(tip, 0.57);
    mid.y += 0.083;
    const heel = b.clone().addScaledVector(side, 0.54);
    heel.y += 0.064;
    const color = green
      .clone()
      .multiplyScalar(0.73 + 0.34 * t + random() * 0.33);
    batch.face(color, a, b, heel, mid);
    batch.face(color.multiplyScalar(0.87), mid, heel, tip);
  }
}

function makeCypress(random: Random) {
  const crown = new Batch();
  const count = 11;
  const levels = 9;
  const sample = (i: number, j: number) => {
    const h = i / levels;
    const radius =
      (0.17 + Math.sin(Math.PI * h ** 0.67)) * (0.81 + 0.29 * random());
    return point((TAU * j) / count + h * 0.62, radius, h + random() * 0.032);
  };

  let row = Array.from({ length: count }, (_, j) => sample(0, j));
  for (let i = 1; i <= levels; i++) {
    const next = Array.from({ length: count }, (_, j) => sample(i, j));
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count;
      const tint = new T.Color(0x224b2e).lerp(
        new T.Color(0x74913a),
        (0.4 * i) / levels + 0.23 * random(),
      );
      crown.face(tint, row[j], next[j], next[k], row[k]);
      const tip = row[j]
        .clone()
        .lerp(next[j], 0.82)
        .multiply(new V(1.23, 1, 1.23));
      crown.face(tint.multiplyScalar(1.21), row[j], tip, row[k]);
    }
    row = next;
  }
  return crown;
}

function makeLavender(random: Random) {
  const sprig = new Batch();
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4;
    const width = 0.08 + 0.21 * random();
    const high = 0.18 + 0.24 * random();
    const edge = point(a + 1.57, 0.026);
    const tip = point(a, width, high);
    const middle = point(a, width * 0.4, high * 0.72);
    sprig.face(
      i % 2 ? 0xa2af66 : 0x547344,
      new V(0, -0.076, 0),
      middle.clone().add(edge),
      tip,
      middle.sub(edge),
    );

    if (i % 4 === 0)
      sprig.face(
        i % 3 ? 0x7854ac : 0xa383cb,
        tip.clone().add(edge),
        tip.clone().sub(edge),
        point(a, width * 1.09, high + 0.114),
      );
  }
  return sprig;
}

function loadCoastalMap(name: string) {
  const texture = new T.TextureLoader().load("/royale/beach/" + name + ".webp");
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

function placeBoulders(scene: T.Scene, rocks: Tree[], random: Random) {
  if (!rocks.length) return;
  const outcrops = new Batch();
  for (const rock of rocks) {
    const { x, z } = rock;
    const points = rockHull(rock);
    const geometry = new ConvexGeometry(
      Array.from({ length: points.length / 3 }, (_, i) =>
        new V().fromArray(points, 3 * i),
      ),
    );
    const tint = new T.Color(0xffeed9).multiplyScalar(1.42 + 0.57 * random());
    outcrops.piece(
      geometry,
      new V(x, elevationAt(1, x, z), z),
      new V(1, 1, 1),
      tint,
    );
    geometry.dispose();
  }
  mountLimestone(scene, outcrops.geometry());
}

function mountLimestone(scene: T.Scene, geo: T.BufferGeometry) {
  const pos = geo.attributes.position;
  const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++)
    uv.setXY(
      i,
      0.39 * pos.getX(i) + 0.12 * pos.getY(i),
      0.48 * pos.getZ(i) + 0.37 * pos.getY(i),
    );
  geo.setAttribute("uv", uv);

  const surface = new T.MeshStandardMaterial({
    map: loadCoastalMap("coast_land_rocks_01"),
    roughness: 0.91,
    vertexColors: true,
  });
  const shelf = new T.Mesh(geo, surface);
  shelf.name = "Limestone";
  shelf.castShadow = shelf.receiveShadow = true;
  scene.add(shelf);
}

function buildTrunks(scene: T.Scene, trees: Tree[]) {
  const trunk = new T.CylinderGeometry(0.63, 1, 1.055, 9, 3, true).translate(
    0,
    0.4725,
    0,
  );
  const bark = loadCoastalMap("palm_tree_bark");
  bark.repeat.set(0.84, 3.8);
  const wood = new T.MeshStandardMaterial({
    map: bark,
    color: new T.Color(1.45, 1.25, 1.11),
  });

  const stems = new T.InstancedMesh(trunk, wood, trees.length);
  const pose = new T.Object3D();
  for (const [i, t] of trees.entries()) {
    pose.position.set(t.x, elevationAt(1, t.x, t.z), t.z);
    const top = t.kind === "pine" ? t.height : t.height * 0.74;
    pose.scale.set(t.r, top, t.r);
    pose.rotation.y = t.x;
    pose.updateMatrix();
    stems.setMatrixAt(i, pose.matrix);
  }
  stems.name = "Coastal trunks";
  stems.castShadow = stems.receiveShadow = true;
  scene.add(stems);
}

function plantBorder(tree: Tree, random: Random, plants: T.Matrix4[]) {
  const paths = footpaths(1);
  const plant = new T.Object3D();
  const angle = random() * TAU;
  for (let i = 0; i < 11; i++) {
    const a = angle + random() * 2.9;
    const radius = tree.r + 0.19 + random() ** 2 * 2.4;
    const x = tree.x + Math.sin(a) * radius;
    const z = tree.z + Math.cos(a) * radius;
    if (paths.at(x, z) > 0.26) continue;
    plant.position.set(x, elevationAt(1, x, z), z);
    plant.rotation.y = a;
    plant.scale.setScalar(0.43 + random() * 0.95);
    plant.updateMatrix();
    plants.push(plant.matrix.clone());
  }
}

function scatterPlants(trees: Tree[], random: Random) {
  const palms: T.Matrix4[] = [],
    cypresses: T.Matrix4[] = [],
    flowers: T.Matrix4[] = [];
  const pose = new T.Object3D();
  for (const tree of trees) {
    plantBorder(tree, random, flowers);
    if (tree.kind === "rock") continue;

    const { x, z, height } = tree;
    const width = 0.68 + random() * 0.33 + height * 0.019;
    const palm = tree.kind === "pine";
    const bottom = palm ? height : height * 0.169;
    pose.position.set(x, elevationAt(1, x, z) + bottom, z);
    pose.rotation.y = random() * TAU;
    pose.scale.set(width, palm ? width : height - bottom, width);
    pose.updateMatrix();
    const crowns = palm ? palms : cypresses;
    crowns.push(pose.matrix.clone());
  }
  return { palms, cypresses, flowers };
}

function swayFoliage(
  time: T.IUniform<number>,
  eye: T.IUniform<T.Vector3>,
  detail: boolean,
) {
  return (shader: T.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.seconds = time;
    shader.uniforms.viewer = eye;
    shader.vertexShader =
      "uniform float seconds; uniform vec3 viewer;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      vec3 anchor=instanceMatrix[3].xyz;
      float rustle=sin(seconds*2.17+anchor.x*.31+anchor.z*.28)+.32*sin(position.x*1.41+position.z+seconds*4.);
      transformed.xz+=vec2(.031,.017)*rustle*min(length(position),3.);
      ${detail ? "vGrowth=1.-smoothstep(36.," + detailRange + ".,distance(anchor,viewer));" : ""}`,
      );
    if (!detail) return;
    shader.vertexShader = "varying float vGrowth;\n" + shader.vertexShader;
    shader.fragmentShader =
      "varying float vGrowth;\n" +
      shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
       float mask=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
       if(mask>=vGrowth) discard;`,
      );
  };
}

function addCanopy(
  scene: T.Scene,
  batch: Batch,
  matrices: T.Matrix4[],
  name: string,
  wind: ReturnType<typeof swayFoliage>,
  detail: boolean,
) {
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  mat.onBeforeCompile = depth.onBeforeCompile = wind;
  mat.customProgramCacheKey = depth.customProgramCacheKey = () =>
    detail ? "beach-detail" : "beach-canopy";
  const mesh = new T.InstancedMesh(batch.geometry(), mat, matrices.length);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.customDepthMaterial = depth;
  scene.add(mesh);
  if (!detail) matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  return mesh;
}

function trackDetails(mesh: T.InstancedMesh, matrices: T.Matrix4[]) {
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const position = new V();
  return (focus: T.Vector3) => {
    mesh.count = 0;
    for (const matrix of matrices) {
      if (
        position.setFromMatrixPosition(matrix).distanceToSquared(focus) >
        detailMargin ** 2
      )
        continue;
      mesh.setMatrixAt(mesh.count++, matrix);
    }
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export function plantCoast(scene: T.Scene, trees: Tree[], random: Random) {
  const { palms, cypresses, flowers } = scatterPlants(trees, random);
  const { leaves, leaflets } = makePalm(random);
  const eye = { value: new V() };
  const time = { value: 0 };
  const canopy = swayFoliage(time, eye, false);
  const fine = swayFoliage(time, eye, true);

  buildTrunks(
    scene,
    trees.filter((t) => t.kind !== "rock"),
  );
  placeBoulders(
    scene,
    trees.filter((t) => t.kind === "rock"),
    random,
  );
  addCanopy(scene, leaves, palms, "Date palms", canopy, false);
  addCanopy(scene, makeCypress(random), cypresses, "Cypresses", canopy, false);

  const fronds = trackDetails(
    addCanopy(scene, leaflets, palms, "Palm leaflets", fine, true),
    palms,
  );
  const border = trackDetails(
    addCanopy(scene, makeLavender(random), flowers, "Sea lavender", fine, true),
    flowers,
  );

  const last = new V(Infinity, 0, 0);
  return (elapsed: number, focus: T.Vector3) => {
    eye.value.copy(focus);
    time.value = elapsed;
    if (last.distanceToSquared(focus) < updateDistance ** 2) return;
    last.copy(focus);
    fronds(focus);
    border(focus);
  };
}
