import { SceneTextures } from "../scene-textures";
import * as T from "three";
import type { Tree } from "../groves";
import { elevationAt } from "../ground";
import { point, TAU } from "../valley/geometry";
import { Canopy, spray } from "../valley/woodland";
import { footpaths } from "../valley/paths";

const V = T.Vector3;
type Random = () => number;
const detailEnd = 67;

function growLimb(
  wood: Canopy,
  knots: T.Vector3[],
  widths: number[],
  tint: T.Color,
  sides: number,
) {
  const offset = wood.positions.length / 3;
  const axis = knots.at(-1)!.clone().sub(knots[0]).normalize();
  const turn = new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis);
  let length = 0;
  for (const [j, center] of knots.entries()) {
    if (j) length += center.distanceTo(knots[j - 1]);
    const light = 0.54 + 0.53 * Math.min(1, length);
    for (let k = 0; k <= sides; k++) {
      const normal = point((TAU * k) / sides, 1).applyQuaternion(turn);
      const rib = sides > 5 && !j ? 0.23 * (k % 2) : 0;
      const pos = center.clone().addScaledVector(normal, widths[j] * (1 + rib));
      wood.vertex(pos, normal, tint, light, k / sides, length * 0.58);
      if (!j || !k) continue;
      const i = offset + j * (sides + 1) + k;
      wood.quad(i - sides - 2, i - 1, i, i - sides - 1);
    }
  }
}

function addBlossoms(
  flowers: Canopy,
  base: T.Vector3,
  angle: number,
  length: number,
  lift: number,
  tilt: number,
  tint: T.Color,
  light: number,
  detail: boolean,
) {
  const start = flowers.positions.length / 3;
  const across = point(angle + Math.PI / 2, Math.sin(tilt), Math.cos(tilt));
  for (let i = 0; i <= 2; i++) {
    const t = i / 2;
    const rise = lift * t + (i === 1 ? 0.16 : 0) * length;
    const p = base.clone().add(point(angle, length * t, rise));
    for (const side of [-1, 1]) {
      const v = p.clone().addScaledVector(across, length * side * 0.34);
      const n = point(
        angle + side * 1.03,
        0.38 + t * 0.42,
        0.93 - t * 0.36,
      ).normalize();
      flowers.vertex(v, n, tint, light * (0.52 + t * 0.87), t, (side + 1) / 2);
    }
    const k = start + i * 2;
    if (i) flowers.quad(k - 2, k - 1, k + 1, k, detail);
  }
}

function growCrown(
  foliage: Canopy,
  base: T.Vector3,
  angle: number,
  reach: number,
  cherry: boolean,
  tint: T.Color,
  light: number,
  random: Random,
) {
  for (let i = 0; i < (cherry ? 6 : 4); i++) {
    const a = angle + (random() - 0.5) * 0.52 + ((i % 3) - 1) * 0.93;
    const length = reach * (0.94 + random() * 0.46);
    const rise = length * (random() * 0.75 + (i < 3 ? 0.14 : -0.48));
    const bright = light * (0.8 + random() * 0.45);
    if (cherry) {
      const tilt = random() * Math.PI;
      addBlossoms(foliage, base, a, length, rise, tilt, tint, bright, i >= 4);
    } else {
      const tip = base.clone().add(point(a, length, rise));
      spray(foliage, base, tip, a, length * 0.65, tint, bright, false, i >= 3);
    }
  }
}

function growTree(
  wood: Canopy,
  foliage: Canopy,
  tree: Tree,
  cherry: boolean,
  random: Random,
) {
  const { x, z, r, height } = tree;
  const y = elevationAt(4, x, z);
  const twist = TAU * random();
  const fork = new V(x, y + Math.max(2.42, height * 0.29), z);
  const elbow = fork.clone().add(point(twist, height * 0.063, height * 0.26));
  const top = elbow
    .clone()
    .add(point(twist + 2.1, height * 0.088, height * 0.25));
  const bark = new T.Color(0xb3949f).multiplyScalar(0.86 + random() * 0.64);
  growLimb(
    wood,
    [new V(x, y - 0.34, z), new V(x, y + 0.46, z), fork, elbow, top],
    [1.46 * r, r, 0.96 * r, r * 0.62, r * 0.14],
    bark,
    8,
  );

  const tint = cherry
    ? new T.Color(1.69, 0.39, 0.77).lerp(
        new T.Color(1.43, 1.33, 1.61),
        random(),
      )
    : new T.Color(0.62, 1.28, 1.52).lerp(
        new T.Color(1.65, 1.59, 0.79),
        random(),
      );
  const span = height * (cherry ? 0.228 : 0.219);
  growCrown(foliage, top, twist, span, cherry, tint, 1.24, random);

  for (let i = 0; i < 10; i++) {
    const a = twist + i * 2.4 + random() * 0.49;
    const root =
      i < 6
        ? fork.clone().lerp(elbow, i / 6)
        : elbow.clone().lerp(top, (i - 6) / 4);

    const reach = span * (0.89 + random() * 0.48 - i * 0.05);
    const mid = root
      .clone()
      .add(point(a, reach * 0.52, span * (0.19 + random() * 0.5)));
    const tip = mid
      .clone()
      .add(point(a + random() - 0.5, reach * 0.48, span * random() * 0.44));

    growLimb(wood, [root, mid, tip], [r * 0.48, r * 0.28, r * 0.086], bark, 4);
    growCrown(
      foliage,
      tip,
      a,
      span * (1.14 - i * 0.032),
      cherry,
      tint,
      0.78 + i * 0.055,
      random,
    );
  }
}

function plantFerns(leaves: Canopy, tree: Tree, random: Random) {
  const trails = footpaths(4);
  const green = new T.Color(0.91, 1.32, 1.28);
  const direction = TAU * random();

  for (let j = 0; j < 3; j++) {
    const root = point(direction + random() * 2.8, tree.r + random() * 2.4);
    root.x += tree.x;
    root.z += tree.z;
    root.y = elevationAt(4, root.x, root.z) - 0.035;
    if (root.y < 0.06 || trails.at(root.x, root.z) > 0.14) continue;

    const size = 0.27 + random() * 0.57;
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + direction;
      const reach = size * (0.42 + random() * 0.52);
      const rise = size * (0.32 + random() * 0.62);
      const tip = root.clone().add(point(a, reach, rise));
      spray(leaves, root, tip, a, size * 0.46, green, 0.91, true, true);
    }
  }
}

function makeFoliage(
  map: T.Texture,
  focus: T.Vector3,
  wind: { value: number },
) {
  const material = new T.MeshLambertMaterial({
    map,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.28,
  });

  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  material.addEventListener("dispose", () => depth.dispose());
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.uniforms.focus = { value: focus };

    shader.vertexShader =
      `
      uniform vec3 focus;
      uniform float wind;
      attribute float fine;
      varying float fade;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      transformed.x += .048 * sin(.49*position.x + .79*position.z - wind*1.36) * uv.y;
      transformed.z += .026 * sin(.76*position.y + wind*1.17) * uv.x;
      fade = fine * smoothstep(41.,${detailEnd}.,distance(focus,position));`,
      );

    shader.fragmentShader =
      "varying float fade;\n" +
      shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
      diffuseColor.a *= 1.-fade;
      #include <alphatest_fragment>`,
      );
  };

  material.onBeforeCompile = (shader, renderer) => {
    depth.onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal*=faceDirection;",
    );
  };
  return { material, depth };
}

function addGrove(
  scene: T.Scene,
  trees: Tree[],
  bark: T.MeshStandardMaterial,
  green: ReturnType<typeof makeFoliage>,
  pink: ReturnType<typeof makeFoliage>,
  random: Random,
) {
  const wood = new Canopy();
  const leaves = new Canopy();
  const flowers = new Canopy();
  for (const tree of trees) {
    plantFerns(leaves, tree, random);
    if (tree.kind === "rock") continue;

    const orchard = Math.hypot(tree.x + 94, tree.z - 98) < 44;
    const wet = elevationAt(4, tree.x, tree.z) < 0.22;
    const cherry =
      tree.kind === "pine" || orchard || random() < (wet ? 0.76 : 0.29);
    growTree(wood, cherry ? flowers : leaves, tree, cherry, random);
  }
  const trunk = new T.Mesh(wood.geometry(), bark);
  trunk.castShadow = trunk.receiveShadow = true;
  scene.add(trunk);

  const tiers = [];
  for (const [layer, { material, depth }] of [
    [leaves, green],
    [flowers, pink],
  ] as const) {
    if (!layer.positions.length) continue;
    const mesh = new T.Mesh(layer.geometry(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depth;
    mesh.geometry.computeBoundingBox();
    scene.add(mesh);
    tiers.push({ mesh, base: layer.indices.length });
  }
  return tiers;
}

export function plantGardens(
  scene: T.Scene,
  trees: Tree[],
  blooms: T.Texture,
  random: Random,
  botanic: T.Texture,
) {
  const loader = new SceneTextures().setPath("/royale/valley/");
  const map = loader.load("pine_bark-diff.webp");
  const relief = loader.load("pine_bark-nor_gl.webp");
  map.colorSpace = T.SRGBColorSpace;
  for (const texture of [map, relief]) {
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 4;
  }
  const bark = new T.MeshStandardMaterial({
    map,
    normalMap: relief,
    vertexColors: true,
    roughness: 0.95,
    side: T.DoubleSide,
  });

  const focus = new V();
  const wind = { value: 0 };
  const green = makeFoliage(botanic, focus, wind);
  const pink = makeFoliage(blooms, focus, wind);

  const cells = new Map<string, Tree[]>();
  for (const tree of trees) {
    const key = Math.floor(tree.x / 96) + "," + Math.floor(tree.z / 96);
    const cell = cells.get(key) ?? [];
    cell.push(tree);
    cells.set(key, cell);
  }
  const tiers = Array.from(cells.values()).flatMap((trees) =>
    addGrove(scene, trees, bark, green, pink, random),
  );

  return (viewer: T.Vector3, time = 0) => {
    focus.copy(viewer);
    wind.value = time;
    for (const { mesh, base } of tiers) {
      const distance = mesh.geometry.boundingBox!.distanceToPoint(focus);
      const close = distance < detailEnd + 1;
      mesh.visible = distance < 430 && (close || base > 0);
      mesh.geometry.setDrawRange(0, close ? Infinity : base);
    }
  };
}
