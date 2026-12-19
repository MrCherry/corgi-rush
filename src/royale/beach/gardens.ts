import { SceneTextures } from "../scene-textures";
import * as T from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { rockHull, type Tree } from "../groves";
import { elevationAt } from "../ground";
import { Batch, point, TAU } from "../valley/geometry";
import { footpaths } from "../valley/paths";
import { Canopy, spray } from "../valley/woodland";

const V = T.Vector3;
type Random = () => number;
const detailRange = 40;
const updateDistance = 4;
const detailMargin = detailRange + updateDistance + 1;

function makePalm(random: Random) {
  const leaves = new Canopy();
  const leaflets = new Batch();
  for (let i = 0; i < 5; i++)
    leaflets.ball(
      point(i * 1.25, 0.25, -0.2),
      0.36,
      i % 2 ? 0x9f7b26 : 0x737424,
    );

  for (let i = 0; i < 14; i++) {
    const angle = 2.4 * i + random() * 0.27;
    const rise = i / 13;
    const green = new T.Color(0x325d26).lerp(new T.Color(0xa6c747), rise);
    const reach = 3.23 + random() * 0.71 - rise * 1.14;
    const blade = (t: number) =>
      point(angle, t * reach, t * (1.71 + rise * 2.7 - t * (3.74 - rise * 2)));

    const light = new T.Color(0.77 + 0.63 * rise, 1.14 + 0.24 * rise, 0.75);
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      const p = blade(t);
      const width = 0.54 + 0.33 * Math.sin(t * Math.PI) - 0.27 * t;
      for (const sign of [-1, 1]) {
        const side = point(angle + sign * Math.PI * 0.5, width, -0.14 * width);
        const normal = point(angle + sign * 0.64, 0.52, 1).normalize();
        leaves.vertex(
          p.clone().add(side),
          normal,
          light,
          0.58 + 0.64 * t,
          sign === 1 ? 0.997 : 0.503,
          0.503 + 0.494 * t,
        );
      }
      const k = leaves.positions.length / 3;
      if (j) leaves.quad(k - 4, k - 3, k - 1, k - 2);
    }
    for (const sign of [-1, 1])
      addLeaflets(leaflets, blade, angle, sign, green, random);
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

const cypressHeight = 7.6;
const oliveHeight = 4.8;

function makeCypress(random: Random) {
  const crown = new Canopy();
  const tint = new T.Color(0.48, 0.74, 0.72);

  for (let i = 0; i < 58; i++) {
    const t = i / 58,
      angle = 2.4 * i;
    const spread =
      0.23 + Math.sin(Math.PI * t ** 0.64) * (0.93 + 0.48 * random());
    const height = cypressHeight * t * 0.84;
    const from = new V(0, height, 0);
    const tip = point(angle, spread, height + 1.31 + random() * 0.47);
    spray(
      crown,
      from,
      tip,
      angle,
      0.47 + spread * 0.37,
      tint,
      0.64 + 0.34 * t + random() * 0.28,
    );
  }
  return crown;
}

function makeOlive(random: Random) {
  const leaves = new Canopy();
  const limbs = new Batch();
  const green = new T.Color(0.72, 0.93, 0.91);
  for (let i = 0; i < 16; i++) {
    const t = i / 16,
      angle = i * 2.39;
    const height = oliveHeight * t * 0.52;
    const width = (1.51 + random() * 0.84) * (1 - 0.73 * t * t);
    const base = new V(0, height, 0);
    const fork = point(angle, width * 0.61, height + 0.55);
    const tip = point(angle, width, height + 1.19);

    limbs.beam(base, fork, 0.093, 0x684d34);
    limbs.beam(fork, tip, 0.059, 0x805a3b);

    for (let j = -1; j <= 1; j++) {
      const side = angle + j * 0.97;
      const end = tip
        .clone()
        .add(point(side, 0.68 + random() * 0.79, 0.42 + random() * 0.84));
      spray(
        leaves,
        fork,
        end,
        side,
        0.88 + random() * 0.46,
        green,
        0.78 + 0.33 * t + random() * 0.35,
      );
    }
  }
  return { leaves, limbs };
}

function makeFerns(random: Random) {
  const fern = new Canopy();
  const tint = new T.Color(0.63, 1.09, 0.77);
  for (let i = 0; i < 10; i++) {
    const angle = i * 2.4;
    const height = 0.18 + random() * 0.64;
    const tip = point(angle, 0.49 + random() * 0.49, height);
    spray(
      fern,
      new V(0, -0.08, 0),
      tip,
      angle,
      0.31,
      tint,
      0.7 + random() * 0.45,
      i % 3 !== 0,
    );
  }
  return fern;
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
  const texture = new SceneTextures().load("/royale/beach/" + name + ".webp");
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
  const map = new SceneTextures().load(
    "/royale/valley/rock_boulder_cracked.webp",
  );
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;

  const surface = new T.MeshStandardMaterial({
    map,
    roughness: 0.91,
    vertexColors: true,
  });
  const coast = loadCoastalMap("coast_land_rocks_01");
  const varying = "varying vec3 rockPosition,rockNormal;\n";
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.coast = { value: coast };
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       rockPosition=position;
       rockNormal=normal;`,
      );
    shader.fragmentShader =
      varying +
      "uniform sampler2D coast;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `vec3 st=rockPosition*.47;
       vec3 w=rockNormal*rockNormal;
       vec3 stone=texture2D(map,st.zy).rgb*w.x+texture2D(map,st.xz).rgb*w.y+texture2D(map,st.xy).rgb*w.z;
       vec3 salt=texture2D(coast,st.xz+st.y*vec2(.31,.43)).rgb;
       float tone=dot(stone,vec3(.31,.57,.12));
       diffuseColor.rgb*=mix(stone,vec3(tone),.79)*vec3(.83,.82,.86)*(.37+salt*2.61);`,
      );
  };
  surface.addEventListener("dispose", () => coast.dispose());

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
  bark.repeat.set(0.91, 4.8);
  const pos = trunk.attributes.position;
  const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const light = 0.46 + 0.64 * T.MathUtils.smoothstep(y, -0.08, 0.32);
    tint.setXYZ(i, light, light, light);
  }
  trunk.setAttribute("color", tint);
  const wood = new T.MeshStandardMaterial({
    map: bark,
    color: new T.Color(0.94, 0.74, 0.57),
    vertexColors: true,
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

function plantBorder(
  tree: Tree,
  random: Random,
  plants: T.Matrix4[],
  ferns: T.Matrix4[],
) {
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
    plant.scale.setScalar(0.51 + random() * 0.91);
    plant.updateMatrix();
    const border = i % 3 === 0 ? ferns : plants;
    border.push(plant.matrix.clone());
  }
}

function scatterPlants(trees: Tree[], random: Random) {
  const palms: T.Matrix4[] = [],
    cypresses: T.Matrix4[] = [],
    olives: T.Matrix4[] = [],
    ferns: T.Matrix4[] = [],
    flowers: T.Matrix4[] = [];
  const pose = new T.Object3D();

  for (const tree of trees) {
    plantBorder(tree, random, flowers, ferns);
    if (tree.kind === "rock") continue;

    const { x, z, height } = tree;
    const palm = tree.kind === "pine";
    const olive = !palm && Math.sin(0.104 * x + 0.073 * z) + random() > 0.62;
    const bottom = height * (palm ? 1 : olive ? 0.42 : 0.147);
    const width = 0.61 + random() * 0.37 + height * (palm ? 0.036 : 0.019);
    pose.position.set(x, elevationAt(1, x, z) + bottom, z);
    pose.rotation.y = random() * TAU;
    const scale = (height - bottom) / (olive ? oliveHeight : cypressHeight);
    pose.scale.set(width, palm ? width : scale, width);
    pose.updateMatrix();
    const crowns = palm ? palms : olive ? olives : cypresses;
    crowns.push(pose.matrix.clone());
  }
  return { palms, cypresses, olives, flowers, ferns };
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
      ${detail ? "vGrowth=1.-smoothstep(23.," + detailRange + ".,distance(anchor,viewer));" : ""}`,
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

function makeCanopy(
  scene: T.Scene,
  batch: Batch | Canopy,
  name: string,
  wind: ReturnType<typeof swayFoliage>,
  detail: boolean,
  botanic: T.Texture,
) {
  const atlas = batch instanceof Canopy ? botanic : undefined;
  const geo = batch.geometry();
  const mat = new T.MeshLambertMaterial({
    map: atlas ?? null,
    alphaTest: atlas ? 0.29 : 0,
    vertexColors: true,
    side: T.DoubleSide,
  });

  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  depth.onBeforeCompile = wind;
  mat.onBeforeCompile = (shader) => {
    wind(shader);
    if (!atlas) return;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      `#include <normal_fragment_begin>
       normal*=faceDirection;`,
    );
  };
  mat.customProgramCacheKey = depth.customProgramCacheKey = () =>
    detail ? "beach-detail" : "beach-canopy";

  return (count: number) => {
    const mesh = new T.InstancedMesh(geo, mat, count);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depth;
    scene.add(mesh);
    return mesh;
  };
}

function groupCrowns(matrices: T.Matrix4[]) {
  const cells = new Map<string, T.Matrix4[]>();
  for (const pose of matrices) {
    const x = Math.round(pose.elements[12] / 132);
    const z = Math.round(pose.elements[14] / 132);
    const key = x + "," + z;
    const block = cells.get(key);
    if (block) block.push(pose);
    else cells.set(key, [pose]);
  }
  return cells.values();
}

function trackDetails(mesh: T.InstancedMesh, matrices: T.Matrix4[]) {
  mesh.count = 0;
  mesh.visible = false;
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
  const { palms, cypresses, olives, flowers, ferns } = scatterPlants(
    trees,
    random,
  );
  const atlas = new SceneTextures().load("/royale/valley/botanic.webp");
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 4;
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

  const plant = (name: string, batch: Batch | Canopy, poses: T.Matrix4[]) => {
    const create = makeCanopy(scene, batch, name, canopy, false, atlas);
    for (const block of groupCrowns(poses)) {
      const mesh = create(block.length);
      block.forEach((m, i) => mesh.setMatrixAt(i, m));
    }
  };
  plant("Date palms", leaves, palms);
  plant("Cypresses", makeCypress(random), cypresses);
  const olive = makeOlive(random);
  plant("Olive branches", olive.limbs, olives);
  plant("Olives", olive.leaves, olives);

  const track = (name: string, batch: Batch | Canopy, poses: T.Matrix4[]) => {
    const create = makeCanopy(scene, batch, name, fine, true, atlas);
    return trackDetails(create(poses.length), poses);
  };
  const fronds = track("Palm leaflets", leaflets, palms);
  const border = track("Sea lavender", makeLavender(random), flowers);
  const shrubs = track("Dune ferns", makeFerns(random), ferns);

  const last = new V(Infinity, 0, 0);
  return (elapsed: number, focus: T.Vector3) => {
    eye.value.copy(focus);
    time.value = elapsed;
    if (last.distanceToSquared(focus) < updateDistance ** 2) return;
    last.copy(focus);
    fronds(focus);
    border(focus);
    shrubs(focus);
  };
}
