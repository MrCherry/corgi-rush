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

function makeTrunk() {
  const sides = 10;
  const shape = new T.CylinderGeometry(1, 1, 1, sides, 3, true);
  const { position, uv } = shape.attributes;
  const rings = [
    [1, 0.036],
    [0.28, 0.85],
    [0.07, 1],
    [0, 1.58],
  ];
  for (let i = 0; i < position.count; i++) {
    const [y, extent] = rings[Math.floor(i / (sides + 1))];
    const root = y === 0 ? 0.23 * Math.cos(uv.getX(i) * TAU * 5) : 0;
    const r = extent + root;
    position.setXYZ(i, r * position.getX(i), y, r * position.getZ(i));
    uv.setY(i, y);
  }
  shape.computeVertexNormals();
  return shape;
}

function addTrunks(scene: T.Scene, trees: Tree[], loader: T.TextureLoader) {
  const map = loadColor(loader, "pine_bark-diff.webp");
  const normalMap = loader.load("pine_bark-nor_gl.webp");
  for (const texture of [map, normalMap]) {
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(1, 5);
    texture.anisotropy = 4;
  }
  const wood = new T.MeshStandardMaterial({
    map,
    normalMap,
    roughness: 0.96,
    normalScale: new T.Vector2(0.79, 0.79),
  });
  const mesh = new T.InstancedMesh(makeTrunk(), wood, trees.length);
  const pose = new T.Object3D();

  for (const [i, t] of trees.entries()) {
    pose.position.set(t.x, elevationAt(2, t.x, t.z) - 0.43, t.z);
    pose.scale.set(t.r, t.height * 0.95 + 0.43, t.r);
    pose.rotation.y = t.x;
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, new T.Color(t.kind === "pine" ? 0xe1e7ef : 0xfff6d5));
  }

  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

const branchReach = 66;

class Needles {
  private positions: number[] = [];
  private normals: number[] = [];
  private uv: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  private addNeedles(
    p: T.Vector3,
    n: T.Vector3,
    u: number,
    v: number,
    shade: number,
    snow: number,
    detail = false,
  ) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.colors.push(shade, snow, Number(detail));
  }

  private fanBranches(frosted: boolean, distant: boolean, sapling: boolean) {
    const count = distant ? 4 : 6;
    const sections = distant ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const dense = i % 2 === 0;
      const u = dense ? 0.934 : frosted ? 0.383 : 0.072;
      const top = !dense && frosted ? 0.812 : 0.987;
      const a = (i * TAU) / count;
      const length = 1.02 + 0.23 * Math.cos(i * 13.4);
      const n = point(a, 0.78, 0.65).normalize();

      for (let j = 0; j <= sections; j++) {
        const t = j / sections;
        const skirt = (0.07 + 0.055 * Math.sin(i * 8.74)) * (1 - t);
        const outer = point(a + 0.32 * t, length, t + skirt);
        const v = 0.012 + t * (top - 0.012);
        const k = this.positions.length / 3;
        this.addNeedles(new V(0, t, 0), n, u, v, 0.53 + 0.4 * t, 0.04, sapling);
        const edge = u + (dense ? 0.062 : 0.075);
        this.addNeedles(outer, n, edge, v, 0.91 + 0.38 * t, 0.147, sapling);
        if (j) this.indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }

  private addFringe(
    mid: T.Vector3,
    angle: number,
    width: number,
    phase: number,
    detail: boolean,
  ) {
    for (const sign of [-1, 1]) {
      const spread = angle + sign * (0.73 + 0.16 * Math.cos(phase));
      const tip = mid.clone().add(point(spread, width, -0.14 * width));
      const cross = point(spread + TAU / 4, 0.34 * width);
      const n = point(spread, 0.7, 0.91).normalize();
      const v = 0.12 + 0.043 * (phase % 7);
      const start = this.positions.length / 3;
      for (const side of [-1, 1]) {
        const root = mid.clone().addScaledVector(cross, side);
        this.addNeedles(root, n, 0.073, v + 0.046 * side, 0.71, 0.24, detail);
      }
      for (const side of [-1, 1]) {
        const edge = tip.clone().addScaledVector(cross, side);
        this.addNeedles(edge, n, 0.146, v + 0.046 * side, 1.19, 0.11, detail);
      }
      this.indices.push(
        start,
        start + 1,
        start + 2,
        start + 2,
        start + 1,
        start + 3,
      );
    }
  }

  private spreadBough(index: number, detail: boolean) {
    const t = index / 29;
    const a = 2.4 * index;
    const length = (1 + 0.17 * Math.sin(index * 48.1)) * (1 - 0.83 * t);
    const origin = new V(0, 0.036 + 0.93 * t, 0);
    const count = detail ? 4 : 2;
    const v = 0.12 + 0.055 * (index % 5);
    const u = index % 3 === 0 ? 0.072 : 0.383;

    const along = (reach: number) => {
      const bend = Math.sin(reach * Math.PI);
      const tilt = (0.038 * t - 0.054) * reach + 0.031 * bend;
      return origin
        .clone()
        .add(point(a + 0.083 * bend, length * reach, tilt * length));
    };
    for (let i = 0; i <= count; i++) {
      const reach = i / count;
      const mid = along(reach);
      const bend = Math.sin(reach * Math.PI);
      const span = (0.061 + 0.086 * bend + 0.011 * reach) * length;
      const start = this.positions.length / 3;

      for (const side of [-1, 0, 1]) {
        const tip = mid
          .clone()
          .add(point(a + TAU / 4, span * side, -0.16 * span * Math.abs(side)));
        const normal = point(
          a + 0.91 * side,
          0.49,
          0.98 - 0.54 * Math.abs(side),
        ).normalize();
        const shade =
          (0.53 + 0.68 * reach + 0.18 * t) * (1 - 0.24 * Math.abs(side));
        const frost =
          (1 - 0.92 * Math.abs(side)) * (0.47 + 0.13 * Math.cos(index));
        const uTip = u + 0.074 * reach,
          vTip = v + 0.081 * side;
        this.addNeedles(tip, normal, uTip, vTip, shade, frost, detail);

        if (!i || side < 0) continue;
        const k = start + side + 1;
        this.indices.push(k - 4, k - 3, k - 1, k - 1, k - 3, k);
      }
    }
    for (let i = 1; i <= count; i++) {
      const reach = i / (count + 1);
      const mid = along(reach);
      this.addFringe(mid, a, (0.41 - 0.19 * reach) * length, index + i, detail);
    }
  }

  growSpruce(
    frosted: boolean,
    layer: "crown" | "detail" | "distant" | "sapling",
  ) {
    if (layer !== "detail")
      this.fanBranches(frosted, layer === "distant", layer === "sapling");
    if (layer === "crown" || layer === "detail") {
      const detail = layer === "detail";
      for (let i = 0; i < 28; i++) {
        const primary = i % 4 === 0;
        if (primary === detail) continue;
        this.spreadBough(i, detail);
      }
    }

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
}

function makeNeedles(loader: T.TextureLoader, focus: T.Vector3, clock: Clock) {
  const material = new T.MeshLambertMaterial({
    map: loadColor(loader, "spruces.webp"),
    vertexColors: true,
    alphaTest: 0.34,
    side: T.DoubleSide,
  });

  material.onBeforeCompile = (shader) => {
    const varying =
      "varying vec3 branchPoint; varying float snowPack; uniform vec3 pet;\n";
    shader.uniforms.pet = { value: focus };
    shader.uniforms.polarTime = clock;
    shader.vertexShader =
      varying +
      "uniform float polarTime;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       vec3 root=instanceMatrix[3].xyz;
       transformed.xz*=1.-color.b*smoothstep(41.,${branchReach}.,distance(root,pet));
       float gust=sin(.28*root.x+.35*root.z-1.42*polarTime);
       transformed.x+=.018*gust*(position.y+.54*length(transformed.xz));
       branchPoint=(instanceMatrix*vec4(transformed,1.)).xyz;
       snowPack=color.g;
       vColor=vec3(vColor.r);`,
      );
    shader.fragmentShader =
      varying +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
        #include <map_fragment>
        vec3 axis=cameraPosition-pet;
        vec3 ray=branchPoint-pet;
        float t=clamp(dot(axis,ray)/max(.01,dot(axis,axis)),0.,1.);
        diffuseColor.a*=smoothstep(.68,1.69,length(ray-axis*t));
        diffuseColor.a*=smoothstep(.012,.068,vMapUv.y);
        float rime=smoothstep(.047,.214,diffuseColor.g*(1.+3.*snowPack)+.24*snowPack);
        vec3 pine=vec3(.006,.021,.027)+diffuseColor.rgb*vec3(.59,1.81,1.39);
        vec3 frost=vec3(.76,.882,1.)*(.46+.48*vColor.r);
        diffuseColor.rgb=mix(pine,frost,rime);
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
  branches: T.Matrix4[],
) {
  if (!trees.length) return;
  const fir = trees[0].kind === "pine";
  const mesh = new T.InstancedMesh(
    new Needles().growSpruce(fir, "crown"),
    material,
    trees.length,
  );
  const pose = new T.Object3D();

  for (const [i, t] of trees.entries()) {
    const base = Math.max(
      2.12,
      t.height * ((fir ? 0.17 : 0.25) + 0.06 * random()),
    );
    const spread = t.height * ((fir ? 0.197 : 0.156) + random() * 0.076);
    pose.position.set(t.x, elevationAt(2, t.x, t.z) + base, t.z);
    pose.rotation.y = random() * TAU;
    pose.scale.set(spread, t.height - base, spread * (0.79 + 0.33 * random()));
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, new T.Color().setScalar(0.74 + 0.31 * random()));
    branches.push(pose.matrix.clone());
  }

  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

interface Hillside {
  radius: number;
  surface: T.BufferGeometry;
}

function plantHillside(
  scene: T.Scene,
  hills: Hillside,
  needles: T.MeshLambertMaterial,
  random: Random,
) {
  const { radius, surface } = hills;
  const { position, far_position } = surface.attributes;
  const sites: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    if (far_position.getX(i) !== x || far_position.getZ(i) !== z) continue;
    const edge = Math.hypot(x, z) - radius;
    if (edge < 19 || edge > 117) continue;
    const jump = z > 0 && Math.abs(x) < 47 && edge < 35;
    if (jump) continue;
    const fold =
      Math.sin(0.067 * x + 0.143 * z) + Math.cos(0.113 * x - 0.032 * z);
    const gap = T.MathUtils.smoothstep(fold, -1.3, 1.3);
    if (random() < 0.84 - 0.68 * gap) continue;
    sites.push(i);
  }

  const mesh = new T.InstancedMesh(
    new Needles().growSpruce(true, "distant"),
    needles,
    sites.length,
  );
  const pose = new T.Object3D();
  for (const [index, i] of sites.entries()) {
    const edge = Math.hypot(position.getX(i), position.getZ(i)) - radius;
    const height =
      (5 + random() * 10) * (1 - 0.34 * T.MathUtils.smoothstep(edge, 54, 112));
    const spread = height * (0.22 + 0.1 * random());

    pose.position.fromBufferAttribute(position, i);
    pose.position.y -= height * 0.105;
    pose.rotation.y = random() * TAU;
    pose.scale.set(spread, height, spread);
    pose.updateMatrix();
    mesh.setMatrixAt(index, pose.matrix);
    mesh.setColorAt(index, new T.Color().setScalar(0.69 + 0.37 * random()));
  }
  mesh.name = "Hillside firs";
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
  const relief = loader.load("rock_boulder_cracked-n.webp");
  relief.wrapS = relief.wrapT = T.RepeatWrapping;
  relief.anisotropy = 4;
  const material = new T.MeshStandardMaterial({ map: stone, roughness: 0.9 });
  material.addEventListener("dispose", () => relief.dispose());

  material.onBeforeCompile = (shader) => {
    shader.uniforms.relief = { value: relief };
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
      "uniform sampler2D relief;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      vec3 n=normalize(stoneNormal);
      vec3 blend=n*n;
      vec3 p=stonePoint*.46;
      vec3 bed=texture2D(map,p.zy).rgb*blend.x + texture2D(map,p.xz).rgb*blend.y + texture2D(map,p.xy).rgb*blend.z;
      vec2 nx=texture2D(relief,p.zy).xy-.5;
      vec2 ny=texture2D(relief,p.xz).xy-.5;
      vec2 nz=texture2D(relief,p.xy).xy-.5;
      vec3 grain=vec3(0.,nx.yx)*blend.x+vec3(ny.x,0.,ny.y)*blend.y+vec3(nz,0.)*blend.z;
      float dust=smoothstep(.24,.57,n.y+1.24*grain.y+1.12*(bed.g-.18));
      vec3 frost=vec3(.69,.78,.92)*(.94+.26*bed.g);
      vec3 granite=mix(bed,vec3(bed.g),.64)*vec3(.49,.61,.77);
      diffuseColor.rgb=mix(granite,frost,dust);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
        normal=normalize(normal+mat3(viewMatrix)*grain*mix(1.38,.29,dust));
      `,
        );
  };

  const outcropping = new T.Mesh(batch.geometry(), material);
  outcropping.castShadow = outcropping.receiveShadow = true;
  scene.add(outcropping);
}

function makeHeath() {
  const blades = new Batch();
  const uv: number[] = [];
  for (let i = 0; i < 11; i++) {
    const a = 2.4 * i;
    const leaf = i < 5;
    const offset = point(a, 0.019 * i, -0.073);
    const across = point(a + TAU / 4, leaf ? 0.29 : 0.21);
    const height = leaf
      ? 0.43 + 0.13 * Math.sin(i * 3.86)
      : 0.39 + 0.22 * Math.cos(7 * i);
    const top = offset.clone().add(point(a, leaf ? 0.17 : 0.09, height));
    const bottom = across.clone().multiplyScalar(0.82);
    blades.panel(
      leaf ? 0x789688 : 0xd9ba97,
      1.55,
      offset.clone().add(bottom),
      offset.clone().sub(bottom),
      top.clone().sub(across),
      top.clone().add(across),
    );
    const v = leaf ? 0.503 : 0.003;
    uv.push(0.003, v, 0.497, v, 0.497, v + 0.494, 0.003, v + 0.494);
  }
  const geometry = blades.geometry();
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  return geometry;
}

function placeHeath(trees: Tree[], random: Random) {
  const paths = footpaths(2);
  const pose = new T.Object3D();
  const bushes: T.Matrix4[] = [];
  const saplings: T.Matrix4[] = [];
  for (const tree of trees) {
    const start = random() * TAU;
    const count = Math.floor(2 + random() * 8);
    for (let i = 0; i < count; i++) {
      const p = point(
        start + random() * 3.8,
        tree.r + 0.33 + random() ** 1.5 * 2.9,
      );
      p.x += tree.x;
      p.z += tree.z;
      if (paths.at(p.x, p.z) > 0.12) continue;

      p.y = elevationAt(2, p.x, p.z) - 0.078;
      pose.position.copy(p);
      pose.rotation.y = random() * TAU;
      const smallFir = i === 0 && tree.kind !== "rock" && random() < 0.63;
      const size = 0.53 + random() ** 1.8 * 1.04;
      pose.scale.set(size, 0.74 * size + random() * 0.42, size);
      if (smallFir) pose.scale.set(size * 0.39, size * 0.99, size * 0.36);
      pose.updateMatrix();
      if (smallFir) saplings.push(pose.matrix.clone());
      else bushes.push(pose.matrix.clone());
    }
  }
  return { bushes, saplings };
}

function addHeath(
  scene: T.Scene,
  bushes: T.Matrix4[],
  clock: Clock,
  focus: T.Vector3,
  loader: T.TextureLoader,
) {
  const mat = new T.MeshLambertMaterial({
    map: loadColor(loader, "botanic.webp"),
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.35,
  });
  const scrub = new T.InstancedMesh(makeHeath(), mat, bushes.length);
  scrub.name = "Winter heath";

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
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `
      vec4 leaf=texture2D(map,vMapUv);
      float tip=fract(vMapUv.y*2.);
      float frost=smoothstep(.6,1.05,tip+.48*leaf.g);
      vec3 twig=vec3(.121,.15,.17)+leaf.g*vec3(.84,.72,.68);
      diffuseColor=vec4(mix(twig,vec3(1.51,1.55,1.87),frost),leaf.a);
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
  return drawNearby(scene, scrub, bushes, focus, 33);
}

function drawNearby(
  scene: T.Scene,
  mesh: T.InstancedMesh,
  placements: T.Matrix4[],
  focus: T.Vector3,
  reach: number,
) {
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.receiveShadow = true;
  scene.add(mesh);

  const previous = new V(Infinity, 0, 0);
  const p = new V();
  return () => {
    if (previous.distanceToSquared(focus) < 4) return;
    previous.copy(focus);
    mesh.count = 0;
    for (const matrix of placements) {
      p.setFromMatrixPosition(matrix);
      if (p.distanceToSquared(focus) < (reach + 3) ** 2)
        mesh.setMatrixAt(mesh.count++, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export function growForest(
  scene: T.Scene,
  grove: Tree[],
  loader: T.TextureLoader,
  random: Random,
  clock: Clock,
  hills?: Hillside,
) {
  const focus = new V();
  const trees = grove.filter((t) => t.kind !== "rock");
  const needles = makeNeedles(loader, focus, clock);
  const branches: T.Matrix4[] = [];
  addTrunks(scene, trees, loader);
  for (const kind of ["pine", "birch"]) {
    const species = trees.filter((t) => t.kind === kind);
    addCanopy(scene, species, needles, random, branches);
  }
  addOutcrops(
    scene,
    grove.filter((t) => t.kind === "rock"),
    loader,
  );

  if (hills) plantHillside(scene, hills, needles, random);
  const boughs = new T.InstancedMesh(
    new Needles().growSpruce(true, "detail"),
    needles,
    branches.length,
  );
  const updateSprays = drawNearby(scene, boughs, branches, focus, branchReach);

  const { bushes, saplings } = placeHeath(grove, random);
  const young = new T.InstancedMesh(
    new Needles().growSpruce(true, "sapling"),
    needles,
    saplings.length,
  );
  const updateYoung = drawNearby(scene, young, saplings, focus, branchReach);
  const updateBrush = addHeath(scene, bushes, clock, focus, loader);
  return (position: T.Vector3) => {
    focus.copy(position);
    updateBrush();
    updateSprays();
    updateYoung();
  };
}
