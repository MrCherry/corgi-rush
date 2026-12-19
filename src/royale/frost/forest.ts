import * as T from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { elevationAt } from "../ground";
import { rockHull, type Tree } from "../groves";
import { Batch, point, TAU } from "../valley/geometry";
import { footpaths } from "../valley/paths";

const V = T.Vector3;
type Random = () => number;
type Clock = { value: number };

function loadColor(loader: T.TextureLoader, file: string) {
  const map = loader.load(file);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function addTrunks(scene: T.Scene, trees: Tree[], loader: T.TextureLoader) {
  const map = loadColor(loader, "pine_bark-diff.webp");
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(1, 4);
  const wood = new T.MeshStandardMaterial({ map, roughness: 0.96 });
  const trunk = new T.CylinderGeometry(0.094, 1.15, 1, 10, 1, true);
  const mesh = new T.InstancedMesh(trunk, wood, trees.length);
  const pose = new T.Object3D();

  for (const [i, t] of trees.entries()) {
    const height = t.height * 0.9 + 0.36;
    pose.position.set(t.x, elevationAt(2, t.x, t.z) + height * 0.5 - 0.36, t.z);
    pose.scale.set(t.r, height, t.r);
    pose.rotation.y = t.x;
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  }

  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

class Needles {
  private positions: number[] = [];
  private normals: number[] = [];
  private uv: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private addPair(
    p: T.Vector3,
    q: T.Vector3,
    n: T.Vector3,
    u: number,
    v: number,
    shade: number,
    first: boolean,
  ) {
    const i = this.positions.length / 3;
    this.positions.push(p.x, p.y, p.z, q.x, q.y, q.z);
    this.normals.push(n.x, n.y, n.z, n.x, n.y, n.z);
    this.uv.push(u, v, u + 0.076, v);
    this.colors.push(
      0.36 * shade,
      0.44 * shade,
      0.5 * shade,
      shade,
      shade,
      shade,
    );
    if (!first) this.indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
  }
  private fanBranches(frosted: boolean) {
    const u = frosted ? 0.383 : 0.072;
    const top = frosted ? 0.812 : 0.987;
    for (let i = 0; i < 7; i++) {
      const a = (i * TAU) / 7;
      const length = 0.96 + 0.14 * Math.cos(i * 13.4);
      for (let j = 0; j <= 3; j++) {
        const t = j / 3;
        const root = new V(0, t, 0);
        const outer = point(a + 0.32 * t, length, t);
        const n = point(a, 0.87, 0.49).normalize();
        this.addPair(
          root,
          outer,
          n,
          u,
          0.012 + t * (top - 0.012),
          0.65 + 0.46 * t,
          j === 0,
        );
      }
    }
    for (let i = 0; i < 25; i++) this.spreadBough(i);
  }

  growSpruce(frosted: boolean) {
    this.fanBranches(frosted);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      "normal",
      new T.Float32BufferAttribute(this.normals, 3),
    );
    geometry.setAttribute(
      "color",
      new T.Float32BufferAttribute(this.colors, 3),
    );
    geometry.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.indices);
    return geometry;
  }
  private spreadBough(index: number) {
    const t = index / 26;
    const a = 2.4 * index;
    const length = (1 + 0.21 * Math.sin(index * 48.1)) * (1 - 0.82 * t);
    const origin = new V(0, 0.067 + 0.89 * t, 0);
    const bough = point(a, length, -0.1 * length);
    for (const side of [-1, 0, 1]) {
      const across = point(
        a + TAU * 0.25,
        side * 0.42 * length,
        -0.062 * Math.abs(side) * length,
      );
      const n = point(a + side * 0.92, 0.66, 0.82).normalize();
      const p = origin.clone().addScaledVector(across, 0.27);
      const q = origin.clone().add(bough).add(across);
      const v = 0.102 + 0.077 * side + (index % 4) * 0.06;
      this.addPair(p, q, n, 0.383, v, 0.92 + 0.23 * t, side === -1);
    }
  }
}

function makeNeedles(loader: T.TextureLoader, focus: T.Vector3) {
  const material = new T.MeshLambertMaterial({
    map: loadColor(loader, "spruces.webp"),
    vertexColors: true,
    alphaTest: 0.34,
    side: T.DoubleSide,
  });

  material.onBeforeCompile = (shader) => {
    const varying = "varying vec3 branchPoint;\n";
    shader.uniforms.pet = { value: focus };
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       branchPoint=(instanceMatrix*vec4(position,1.)).xyz;`,
      );
    shader.fragmentShader =
      varying +
      "uniform vec3 pet;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
        #include <map_fragment>
        vec3 axis=cameraPosition-pet;
        vec3 ray=branchPoint-pet;
        float t=clamp(dot(axis,ray)/max(.01,dot(axis,axis)),0.,1.);
        diffuseColor.a*=smoothstep(.68,1.69,length(ray-axis*t));
        float rime=smoothstep(.047,.23,diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.62,1.47,1.43),vec3(.82,.93,1.),rime);
      `,
        )
        .replace(
          "#include <normal_fragment_begin>",
          `
        #include <normal_fragment_begin>
        normal*=faceDirection;
      `,
        );
  };
  return material;
}

function addCanopy(
  scene: T.Scene,
  trees: Tree[],
  material: T.MeshLambertMaterial,
  random: Random,
) {
  if (!trees.length) return;
  const fir = trees[0].kind === "pine";
  const mesh = new T.InstancedMesh(
    new Needles().growSpruce(fir),
    material,
    trees.length,
  );
  const pose = new T.Object3D();

  for (const [i, t] of trees.entries()) {
    const base = Math.max(1.99, t.height * (fir ? 0.19 : 0.33));
    const spread = t.height * ((fir ? 0.207 : 0.156) + random() * 0.085);
    pose.position.set(t.x, elevationAt(2, t.x, t.z) + base, t.z);
    pose.rotation.y = random() * TAU;
    pose.scale.set(spread, t.height - base, spread * (0.79 + 0.33 * random()));
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, new T.Color().setScalar(0.74 + 0.31 * random()));
  }

  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

function addRock(batch: Batch, rock: Tree) {
  const points = rockHull(rock);
  const stone = new ConvexGeometry(
    Array.from({ length: points.length / 3 }, (_, i) =>
      new V().fromArray(points, 3 * i),
    ),
  );
  const { position, normal } = stone.attributes;
  const n = new V();
  const v = new V();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    v.y = (v.y / rock.height - 0.42) * rock.r * 1.52;
    n.fromBufferAttribute(normal, i).lerp(v.normalize(), 0.53).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  const base = new V(rock.x, elevationAt(2, rock.x, rock.z), rock.z);
  batch.piece(stone, base, new V(1, 1, 1), 0xffffff);
  stone.dispose();
}

function addOutcrops(scene: T.Scene, rocks: Tree[], loader: T.TextureLoader) {
  if (!rocks.length) return;
  const batch = new Batch();
  for (const rock of rocks) addRock(batch, rock);
  const stone = loadColor(loader, "rock_boulder_cracked.webp");
  stone.wrapS = stone.wrapT = T.RepeatWrapping;
  const material = new T.MeshStandardMaterial({ map: stone, roughness: 0.83 });

  material.onBeforeCompile = (shader) => {
    const varying = "varying vec3 stonePoint,stoneNormal;\n";
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      stonePoint=position;
      stoneNormal=normal;`,
      );
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      vec3 n=normalize(stoneNormal);
      vec3 blend=n*n;
      vec3 p=stonePoint*.46;
      vec3 bed=texture2D(map,p.zy).rgb*blend.x + texture2D(map,p.xz).rgb*blend.y + texture2D(map,p.xy).rgb*blend.z;
      float dust=smoothstep(.32,.68,n.y+.84*(bed.g-.18));
      vec3 frost=vec3(.83,.914,1.)*(.92+.19*bed.g);
      diffuseColor.rgb=mix(bed*vec3(.72,.81,.97),frost,dust);
    `,
      );
  };

  const outcropping = new T.Mesh(batch.geometry(), material);
  outcropping.castShadow = outcropping.receiveShadow = true;
  scene.add(outcropping);
}

function makeHeath() {
  const b = new Batch();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const tip = point(a, 0.25 + 0.14 * Math.sin(i), 0.31 + 0.156 * Math.cos(i));
    const mid = tip.clone().multiplyScalar(0.58);
    mid.y *= 1.24;
    b.beam(new V(), tip, 0.017, 0x795141);
    b.beam(mid, tip.clone().add(point(a + 1.57, 0.14, 0.017)), 0.011, 0xb5b7a3);
    b.ball(tip, 0.073, i % 2 ? 0xb32620 : 0xeff8ff);
  }
  return b.geometry();
}

function placeHeath(trees: Tree[], random: Random) {
  const paths = footpaths(2);
  const pose = new T.Object3D();
  const bushes: T.Matrix4[] = [];
  for (const tree of trees) {
    const start = random() * TAU;
    for (let i = 0; i < 4; i++) {
      const p = point(start + i * 1.5, tree.r + 0.47 + random() * 1.23);
      p.x += tree.x;
      p.z += tree.z;
      if (paths.at(p.x, p.z) > 0.19) continue;
      p.y = elevationAt(2, p.x, p.z) - 0.075;
      pose.position.copy(p);
      pose.rotation.y = random() * TAU;
      pose.scale.setScalar(0.68 + random() * 0.61);
      pose.updateMatrix();
      bushes.push(pose.matrix.clone());
    }
  }
  return bushes;
}

function addHeath(
  scene: T.Scene,
  bushes: T.Matrix4[],
  clock: Clock,
  focus: T.Vector3,
) {
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const scrub = new T.InstancedMesh(makeHeath(), mat, bushes.length);
  scrub.name = "Winter heath";
  scrub.frustumCulled = false;
  scrub.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scrub.receiveShadow = true;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.time = clock;
    shader.uniforms.pet = { value: focus };
    shader.vertexShader =
      "uniform float time;uniform vec3 pet;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `vec3 root=instanceMatrix[3].xyz;
       vec3 transformed=position;
       transformed.x+=.12*position.y*position.y*sin(time*1.3+root.x+root.z);
       transformed*=1.-smoothstep(19.,33.,distance(root,pet));`,
      );
  };
  scene.add(scrub);

  const previous = new V(Infinity, 0, 0);
  const p = new V();
  return () => {
    if (previous.distanceToSquared(focus) < 4) return;
    previous.copy(focus);
    scrub.count = 0;
    for (const matrix of bushes) {
      p.setFromMatrixPosition(matrix);
      if (p.distanceToSquared(focus) < 36 ** 2)
        scrub.setMatrixAt(scrub.count++, matrix);
    }
    scrub.instanceMatrix.needsUpdate = true;
  };
}

export function growForest(
  scene: T.Scene,
  grove: Tree[],
  loader: T.TextureLoader,
  random: Random,
  clock: Clock,
) {
  const focus = new V();
  const trees = grove.filter((t) => t.kind !== "rock");
  const needles = makeNeedles(loader, focus);
  addTrunks(scene, trees, loader);
  for (const kind of ["pine", "birch"]) {
    const species = trees.filter((t) => t.kind === kind);
    addCanopy(scene, species, needles, random);
  }
  addOutcrops(
    scene,
    grove.filter((t) => t.kind === "rock"),
    loader,
  );

  const updateBrush = addHeath(scene, placeHeath(grove, random), clock, focus);
  return (position: T.Vector3) => {
    focus.copy(position);
    updateBrush();
  };
}
