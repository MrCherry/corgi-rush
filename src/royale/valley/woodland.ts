import { footpaths } from "./paths";
import { boulders } from "./boulders";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { groves, type Tree } from "../groves";
import { TAU, point } from "./geometry";

const V = THREE.Vector3;
type Random = () => number;
const detailEnd = 74;

// Wood and foliage are batched separately per copse. In particular a trunk
// behind the camera should not cost a shadow pass for every tree on the map.
export class Canopy {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  uv: number[] = [];
  indices: number[] = [];
  detail: number[] = [];
  vertex(
    p: THREE.Vector3,
    n: THREE.Vector3,
    c: THREE.Color,
    light: number,
    u: number,
    v: number,
  ) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.colors.push(c.r * light, c.g * light, c.b * light);
    this.uv.push(u, v);
  }
  quad(a: number, b: number, c: number, d: number, detail = false) {
    (detail ? this.detail : this.indices).push(a, b, d, b, c, d);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    // Secondary sprays and twigs have their own vertices. Preserve the
    // silhouette and only thin those extra surfaces as they recede.
    const fine = new Uint8Array(this.positions.length / 3);
    for (const i of this.detail) fine[i] = 1;
    g.setAttribute("fine", new THREE.BufferAttribute(fine, 1));
    g.setIndex(this.indices.concat(this.detail));
    return g;
  }
}

// Sweep a botanical spray along a bent midrib. Tilting the normals at the
// margins gives each cluster a continuous, rounded volume in sunlight.
export function spray(
  batch: Canopy,
  from: THREE.Vector3,
  tip: THREE.Vector3,
  a: number,
  width: number,
  color: THREE.Color,
  light: number,
  fern = false,
  detail = false,
) {
  const k = batch.positions.length / 3;
  const arch = width * (fern ? 0.38 : 0.23);
  const across = point(a + TAU * 0.25, width);
  for (let j = 0; j <= 2; j++) {
    const f = j * 0.5;
    const p = from.clone().lerp(tip, f);
    p.y += 4 * f * (1 - f) * arch;
    for (const s of [-1, 1]) {
      const n = point(
        a + s * 0.87,
        0.68 + 0.48 * f,
        1.14 - 0.54 * f,
      ).normalize();
      batch.vertex(
        p
          .clone()
          .addScaledVector(across, s)
          .setY(p.y - 0.05 * width),
        n,
        color,
        light * (0.33 + 0.84 * f),
        (fern ? 0.5 : 0) + (s < 0 ? 0.003 : 0.497),
        0.503 + 0.494 * f,
      );
    }
    const i = k + 2 * j;
    if (j) batch.quad(i - 2, i - 1, i + 1, i, detail);
  }
}

function birch(
  wood: Canopy,
  leaves: Canopy,
  axis: (h: number) => THREE.Vector3,
  tree: Tree,
  twist: number,
  random: Random,
) {
  const { height, r } = tree;
  const warm = random();
  const tint = new THREE.Color().setRGB(
    0.78 + 0.51 * warm,
    0.86 + 0.18 * warm,
    0.65 + 0.44 * (1 - warm),
  );
  const bark = new THREE.Color(0.94, 0.94, 0.87);
  const top = height * (0.73 + 0.047 * random());
  const crown = height * (0.19 + 0.086 * random());
  for (let j = 0; j < 12; j++) {
    const f = j / 12;
    const angle = twist + 2.4 * j + random() * 0.32;
    const rise = crown + (top - crown) * f;
    const root = axis(rise);
    const length = height * (0.115 + random() * 0.057) * (1 - 0.53 * f);
    const tip = root
      .clone()
      .add(point(angle, length, (0.081 + 0.035 * random()) * height));
    const mid = root
      .clone()
      .lerp(tip, 0.51)
      .add(point(angle + 1.57, 0.14 * length, 0.11 * length));
    const start = wood.positions.length / 3;
    for (const [k, p] of [root, mid, tip].entries()) {
      for (let q = 0; q < 4; q++) {
        const a = q * TAU * 0.25;
        const n = point(angle + TAU * 0.25, Math.cos(a), Math.sin(a));
        wood.vertex(
          p.clone().addScaledVector(n, r * (0.385 - 0.157 * k)),
          n,
          bark,
          0.71 + 0.14 * k,
          15 + q * 0.067,
          rise + k * 0.34,
        );
        const m = start + k * 4 + q,
          next = start + k * 4 + ((q + 1) % 4);
        if (k) wood.quad(m - 4, next - 4, next, m, true);
      }
    }
    // A narrow hanging fringe catches light at the outermost branch tips.
    for (let q = 0; q < 3; q++) {
      const a = angle + (q - 1) * 0.92 + random() * 0.25;
      const origin = q === 1 ? mid : tip;
      const h =
        height *
        (q === 0 ? 0.018 + 0.22 * f : 0.176 + random() * 0.12) *
        (1 - 0.4 * f);
      const distal = origin
        .clone()
        .add(point(a, height * (0.14 - 0.073 * f + random() * 0.048), h));
      const span = height * (0.102 + 0.067 * random()) * (1 - 0.22 * f);
      spray(
        leaves,
        origin,
        distal,
        a,
        span,
        tint,
        (0.58 + 0.52 * f) * (0.81 + 0.37 * random()),
        false,
        q === 1,
      );
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = twist + (i * TAU) / 5;
    spray(
      leaves,
      axis(top),
      axis(height).add(point(a, height * 0.088)),
      a,
      height * 0.105,
      tint,
      1.12,
    );
  }
}

function undergrowth(batch: Canopy, tree: Tree, random: Random) {
  const paths = footpaths(0);
  const shade = random();
  const rock = tree.kind === "rock";
  const green = new THREE.Color(
    0.58 + 0.48 * shade,
    0.81 + 0.32 * shade,
    0.75 + 0.31 * random(),
  );
  const bearing = random() * TAU;
  const count = rock ? 4 : random() < 0.64 ? 3 : 1;
  for (let j = 0; j < count; j++) {
    const origin = point(
      bearing + (random() - 0.5) * 3,
      tree.r + 0.32 + random() * (rock ? 2.1 : 4.7),
    );
    origin.x += tree.x;
    origin.z += tree.z;
    if (paths.at(origin.x, origin.z) > 0.11) continue;
    origin.y = elevationAt(0, origin.x, origin.z) - 0.047;
    const fern = j % 2 === 1;
    const scale = (fern ? 0.34 : 0.53) * (1 + random() ** 1.4 * 1.14);
    const sprays = fern ? 6 : 5;
    const twist = random() * TAU;
    for (let i = 0; i < sprays; i++) {
      const a = twist + (i * TAU) / sprays;
      const rise = (0.47 + 0.59 * random()) * scale;
      const tip = origin
        .clone()
        .add(point(a, scale * (0.44 + random() * 0.51), rise));
      spray(
        batch,
        origin,
        tip,
        a,
        scale * (fern ? 0.4 : 0.59),
        green,
        0.69 + random() * 0.42,
        fern,
        fern || i > 2,
      );
    }
  }
}

function grow(
  wood: Canopy,
  needles: Canopy,
  leaves: Canopy,
  tree: Tree,
  random: Random,
) {
  const { x, z, r, height } = tree;
  const root = new V(x, elevationAt(0, x, z), z);
  const twist = TAU * random();
  const lean = point(twist, height * 0.036 * random());
  const crown = Math.max(2.06, height * (0.18 + random() * 0.14));
  const span = height - crown;
  const axis = (h: number) =>
    root
      .clone()
      .addScaledVector(lean, Math.max(0, h / height) ** 2)
      .setY(root.y + h);
  const start = wood.positions.length / 3,
    sides = 10;
  const bark = new THREE.Color()
    .setRGB(0.96, 0.97, 0.92)
    .multiplyScalar(0.82 + random() * 0.38);
  // Flared roots, a straight collision-height bole and a taper above the
  // crown line. Shared normals at the wrap seam keep the bark continuous.
  const rings = [
    [-0.42, 1.52, 0.47],
    [0.16, 1.14, 0.86],
    [1, 1, 1.14],
    [crown + 0.1, 0.87, 0.8],
    [height * 0.61, 0.52, 0.62],
    [height * 0.96, 0.05, 0.97],
  ];
  for (const [j, [h, width, light]] of rings.entries()) {
    for (let i = 0; i <= sides; i++) {
      const a = twist + (i * TAU) / sides;
      const n = point(a, 1);
      const rib =
        Math.sin(a * 5 + 0.68) * (0.019 + 0.17 * Math.max(0, 1 - h * 1.35));
      const p = axis(h).addScaledVector(n, r * (width + rib));
      wood.vertex(
        p,
        n.setY(j < 2 ? 0.21 : 0.045).normalize(),
        bark,
        light,
        i / sides + twist + (tree.kind === "birch" ? 12 : 0),
        h * 0.56,
      );
      const k = start + j * (sides + 1) + i;
      if (j && i) wood.quad(k - sides - 2, k - 1, k, k - sides - 1);
    }
  }

  if (tree.kind === "birch")
    return birch(wood, leaves, axis, tree, twist, random);
  const width = height * (0.204 + random() * 0.084);
  const warm = random();
  const green = new THREE.Color().setRGB(
    1.48 + warm * 1.05,
    2.68 + warm * 0.92,
    1.32 + (1 - warm) * 0.56,
  );
  // Bend narrow strips from the photographic atlas away from the stem.
  // Offset each strip individually so no two share a silhouette.
  const dense = random() < 0.35;
  const u0 = dense ? 747 : 60,
    u1 = dense ? 796 : 122;
  for (let i = 0; i < 7; i++) {
    const a = twist + (i * TAU) / 7;
    const radial = point(a, 1);
    const length = width * (0.83 + random() * 0.27);
    const lift = (random() - 0.5) * span * 0.105;
    const brightness = 0.82 + random() * 0.4;
    const first = needles.positions.length / 3;
    for (let j = 0; j <= 2; j++) {
      const t = j / 2;
      const y = crown + t * span + lift * (1 - t);
      const top = axis(y);
      const side = point(a + 0.38 * (1 - t), length, (random() - 0.5) * 0.49);
      needles.vertex(
        top,
        radial.clone().setY(0.42).normalize(),
        green,
        (0.27 + 0.63 * t) * brightness,
        u0 / 800,
        0.018 + t * 0.973,
      );
      needles.vertex(
        top.clone().add(side),
        radial.clone().setY(0.83).normalize(),
        green,
        (0.94 + 0.49 * t) * brightness,
        u1 / 800,
        0.018 + t * 0.973,
      );
      const k = first + j * 2;
      if (j) needles.quad(k - 2, k - 1, k + 1, k);
    }
  }
  // Real branch volume under the skirt and from above the canopy. Each
  // spray fans out horizontally then droops away on both sides of its rib.
  const sprays = 22 + Math.round(random() * 9);
  for (let i = 0; i < sprays; i++) {
    const t = i / sprays;
    const a = twist + 2.39996 * i + random() * 0.31;
    const h = crown + 0.06 + span * t * 0.87;
    const base = axis(h);
    const length = width * (0.79 + random() * 0.44) * (1 - 0.66 * t);
    const bough = point(
      a,
      length,
      length * (0.26 * t - 0.15 + random() * 0.21),
    );
    const shade = (0.76 + 0.52 * t) * (0.77 + random() * 0.52);
    const u = (i % 2 === 0 ? 1 : 121) / 800;
    const v = 0.074 + random() * 0.32;
    const first = needles.positions.length / 3;
    for (const s of [-1, 0, 1]) {
      const normal = point(a + s * 0.93, 0.53, 1).normalize();
      const side = point(
        a + TAU * 0.25,
        s * length * 0.34,
        -Math.abs(s) * length * 0.16,
      );
      needles.vertex(
        base.clone().addScaledVector(side, 0.29),
        normal,
        green,
        0.44 * shade,
        60 / 800,
        v + s * 0.088,
      );
      needles.vertex(
        base.clone().add(bough).add(side),
        normal,
        green,
        1.54 * shade,
        u,
        v + s * 0.088,
      );
      const k = first + 2 * (s + 1);
      if (s > -1) needles.quad(k - 2, k - 1, k + 1, k, i % 2 === 1);
    }
    if (i >= 8) continue;
    const k = wood.positions.length / 3;
    const top = base.clone().addScaledVector(bough, 0.79);
    for (let j = 0; j < 4; j++) {
      const b = (j * Math.PI) / 2;
      const n = point(a + Math.PI / 2, Math.cos(b), Math.sin(b));
      wood.vertex(
        base.clone().addScaledVector(n, r * 0.24),
        n,
        bark,
        0.66,
        j * 0.05,
        0,
      );
      wood.vertex(
        top.clone().addScaledVector(n, 0.014),
        n,
        bark,
        1,
        j * 0.05,
        0.74,
      );
      const m = k + 2 * j,
        next = k + 2 * ((j + 1) % 4);
      wood.quad(m, m + 1, next + 1, next, true);
    }
  }
}

export function woodland(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  atlas: THREE.Texture,
  botanic: THREE.Texture,
  random: Random,
  breeze: { value: number },
) {
  const map = loader.load("pine_bark-diff.webp");
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = loader.load("pine_bark-nor_gl.webp");
  for (const tex of [map, normalMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
  }
  const trunk = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughness: 0.98,
    vertexColors: true,
    normalScale: new THREE.Vector2(0.79, 0.79),
    side: THREE.DoubleSide,
  });
  const foliage = new THREE.MeshLambertMaterial({
    map: atlas,
    alphaTest: 0.39,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const dog = { value: new V() };
  const broadleaf = foliage.clone();
  broadleaf.map = botanic;
  broadleaf.alphaTest = 0.42;
  const looseStones = boulders(scene, loader, random);
  const depths = [trunk, foliage, broadleaf].map((material) => {
    const leaves = material !== trunk;
    const depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    depth.customProgramCacheKey = () =>
      leaves ? "canopy-leaves" : "canopy-wood";
    material.addEventListener("dispose", () => depth.dispose());
    // Use the same wind and player-relative coverage for both passes. The
    // shadow camera's origin must never decide which branches are present.
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.pet = dog;
      shader.uniforms.breeze = breeze;
      shader.vertexShader =
        `attribute float fine;
        uniform float breeze;
        uniform vec3 pet;
        varying float branchFade;
        varying vec3 woodlandPoint;
        ` +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        ${
          leaves
            ? `float wind=sin(position.x*.27+position.z*.24-1.42*breeze);
          transformed.x+=(.024+uv.y*.062)*wind;
          transformed.z+=.017*sin(1.75*breeze+position.y*1.9);`
            : ""
        }
        branchFade=fine*smoothstep(42.,${detailEnd}.,distance(pet,position));
        woodlandPoint=transformed;`,
        );
      shader.fragmentShader =
        "varying float branchFade;\n" +
        shader.fragmentShader.replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
           if(branchFade>0. && branchFade>=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))) discard;`,
        );
    };
    material.onBeforeCompile = (shader, renderer) => {
      depth.onBeforeCompile(shader, renderer);
      // The physical boom already stops at the trunk. Only thin foliage
      // needs a window where it crosses the line to the dog.
      if (leaves)
        shader.fragmentShader =
          "varying vec3 woodlandPoint;\nuniform vec3 pet;\n" +
          shader.fragmentShader.replace(
            "#include <clipping_planes_fragment>",
            `
        #include <clipping_planes_fragment>
        vec3 axis= cameraPosition-pet;
        vec3 at=woodlandPoint-pet;
        float t=dot(axis,at)/max(.01,dot(axis,axis));
        float offAxis=length(at-axis*clamp(t,0.,1.));
        float aperture=(1.-smoothstep(.88,1.72,offAxis))*smoothstep(-.012,.12,t);
        aperture=max(aperture,1.-smoothstep(.41,1.16,distance(cameraPosition,woodlandPoint)));
        if(aperture>0. && aperture>=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))) discard;
      `,
          );
      if (!leaves)
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          `
          #include <map_fragment>
          if(vMapUv.x>10.){
            vec2 lineUV=vMapUv*vec2(.31,2.77);
            float grain=texture2D(map,lineUV).g;
            float scar=smoothstep(.02,.104,grain+.53*diffuseColor.g);
            vec3 whiteBark=vec3(.69,.66,.55)*(.59+diffuseColor.g*2.7);
            diffuseColor.rgb=mix(diffuseColor.rgb,whiteBark,scar*smoothstep(.008,.11,diffuseColor.g));
          }
        `,
        );
      if (leaves)
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <normal_fragment_begin>",
          `
        #include <normal_fragment_begin>
        normal*=faceDirection;
      `,
        );
    };
    return depth;
  });
  const sections = new Map<string, Tree[]>();
  for (const tree of groves(0)) {
    const key = Math.floor(tree.x / 96) + ":" + Math.floor(tree.z / 96);
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key)!.push(tree);
  }
  const layers: { g: THREE.BufferGeometry; base: number; near: boolean }[] = [];
  for (const section of sections.values()) {
    const wood = new Canopy(),
      needles = new Canopy(),
      leaves = new Canopy();
    for (const tree of section) {
      if (tree.kind !== "rock") grow(wood, needles, leaves, tree, random);
      undergrowth(leaves, tree, random);
    }
    for (const [layer, material, depth] of [
      [wood, trunk, depths[0]],
      [needles, foliage, depths[1]],
      [leaves, broadleaf, depths[2]],
    ] as const) {
      if (!layer.indices.length) continue;
      const g = layer.geometry();
      g.computeBoundingSphere();
      g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, material);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      layers.push({ g, base: layer.indices.length, near: true });
    }
  }
  // Draw fine twigs, lower ferns and secondary sprays at close range. They
  // occupy the end of the same index buffer, with no second draw or upload.
  return (focus: THREE.Vector3) => {
    dog.value.copy(focus);
    looseStones(focus);
    for (const layer of layers) {
      const box = layer.g.boundingBox!;
      // Drop the extra indices only once every vertex has faded out.
      const near =
        box.distanceToPoint(focus) < detailEnd + (layer.near ? 6 : 1);
      if (near === layer.near) continue;
      layer.near = near;
      layer.g.setDrawRange(0, near ? Infinity : layer.base);
    }
  };
}
