import { paintPaths } from "./valley/paths";
import { panoramaGLSL } from "./panorama";
import * as T from "three";
import { elevationAt } from "./ground";
import { Batch, point, TAU } from "./valley/geometry";
import {
  tiledFloor,
  terrainGrid,
  landscapeLight,
  ranges,
} from "./valley/terrain";
import { grass } from "./valley/meadow";
import { lake } from "./lake";

const V = T.Vector3;
function sunset(scene: T.Scene, loader: T.TextureLoader, radius: number) {
  const sky = loader.load("/royale/sakura/fuji.webp");
  sky.colorSpace = T.SRGBColorSpace;
  sky.wrapS = T.RepeatWrapping;
  sky.mapping = T.EquirectangularReflectionMapping;
  scene.environment = sky;
  scene.environmentIntensity = 0.66;
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 28, 16),
    new T.ShaderMaterial({
      uniforms: { sky: { value: sky } },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
    varying vec3 ray;
    void main(){
      ray=position;
      gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*ray,1.)).xyww;
    }`,
      fragmentShader: `
    ${panoramaGLSL}
    varying vec3 ray;
    uniform sampler2D sky;
    void main(){
      vec3 d=normalize(ray);
      float a=atan(d.x,-d.z);
      vec2 uv=vec2(.5+(a+.72*sin(a))*.15915494,.465+atan(d.y*2.7,length(d.xz))*.31830989);
      vec3 rgb=samplePanorama(sky,uv,0.);
      float hot=smoothstep(.71,.99,rgb.r);
      rgb*=1.17+hot*.8;
      rgb+=vec3(3.,1.7,.58)*exp(-length((uv-vec2(.145,.535))*vec2(2.,1.))*52.);
      rgb=mix(vec3(.595,.274,.296),rgb,smoothstep(-.062,.018,d.y));
      gl_FragColor=vec4(rgb,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -50;
  scene.add(dome);
  const key = new T.DirectionalLight(0xffce93, 3.98);
  key.position.set(-61, 24, -6);
  key.castShadow = true;
  key.shadow.mapSize.set(3072, 3072);
  const rim = new T.DirectionalLight(0xffc3ad, 0.89);
  rim.position.set(1, 1, -2);
  scene.add(
    key,
    key.target,
    rim,
    new T.HemisphereLight(0xb2c5ff, 0xd59884, 1.13),
  );
  scene.fog = new T.FogExp2(0xcc8e93, 0.0055);
  return landscapeLight(key, radius, scene.fog);
}

function islands(scene: T.Scene, loader: T.TextureLoader, radius: number) {
  const geo = terrainGrid(radius, radius + 42);
  const pos = geo.attributes.position;
  const grass = loader.load("/royale/valley/grass.webp");
  grass.colorSpace = T.SRGBColorSpace;
  grass.wrapS = grass.wrapT = T.RepeatWrapping;
  grass.anisotropy = 8;
  grass.repeat.setScalar((radius + 42) / 2.31);
  const color = new T.Color(),
    grassland = new T.Color(0xd9e8ba),
    colors = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      d = Math.hypot(x, z) - radius;
    const shoals = T.MathUtils.smoothstep(d, 4, 22);
    const islets = ranges(x, z, radius + 21);
    const h = elevationAt(4, x, z) + shoals * (22 * islets - 4.1);
    pos.setY(i, h);
    color
      .set(0x58414a)
      .lerp(grassland, T.MathUtils.smoothstep(h, 0.03, 0.44))
      .multiplyScalar(1 - 0.54 * shoals);
    colors.push(color.r, color.g, color.b);
  }
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  paintPaths(4, pos, geo.attributes.color);
  geo.computeVertexNormals();
  const bank = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      map: grass,
      roughness: 0.89,
      vertexColors: true,
      bumpMap: grass,
      bumpScale: 0.21,
    }),
  );
  bank.receiveShadow = true;
  scene.add(tiledFloor(bank, 6));
}

function shrine(scene: T.Scene, r: number) {
  const wood = new Batch(),
    lit = new Batch();
  const red = 0xa12612,
    shade = 0x301c27,
    brass = 0xc7904a;
  for (const bearing of [-0.54, 1.26, 2.38, -1.7, 0.34]) {
    const p = point(bearing, r + 8);
    wood.at(p, -bearing, bearing === -0.54 ? 1.35 : 1);
    for (const s of [-1, 1]) {
      const pillar = (a: number, b: number, w: number, c: number) =>
        wood.beam(new V(s * 3, a, 0), new V(s * 3, b, 0), w, c);
      pillar(-0.18, 7.1, 0.29, red);
      pillar(0, 1.46, 0.38, shade);
      pillar(1.46, 1.51, 0.39, brass);
      for (const z of [-1, 1]) {
        wood.beam(
          new V(s * 3, 0, z * 1.12),
          new V(s * 3, 3, z * 1.12),
          0.18,
          red,
        );
        wood.beam(
          new V(s * 3, 0, z * 1.12),
          new V(s * 3, 0.74, z * 1.12),
          0.23,
          shade,
        );
      }
      wood.box(s * 3, 2.8, 0, 0.24, 0.25, 3, red);
      wood.box(s * 3, 6.69, 0, 0.94, 0.18, 0.94, shade);
      wood.box(s * 3, 6.8, 0, 1.16, 0.11, 1.16, brass);
    }
    wood.box(0, 5.48, 0, 8.52, 0.38, 0.28, red);
    wood.box(0, 6.14, 0, 0.87, 1.28, 0.17, brass);
    wood.box(0, 6.14, 0.12, 0.74, 1.13, 0.14, shade);
    for (let i = -14; i <= 14; i++) {
      const bend = (i / 14) ** 4;
      const roll = 0.35 * (i / 14) ** 3;
      wood.box(i * 0.36, 7.02 + bend * 0.42, 0, 0.391, 0.36, 0.78, red, roll);
      wood.box(i * 0.36, 7.37 + bend * 0.42, 0, 0.4, 0.42, 1.02, shade, roll);
    }
  }
  const lights = Math.ceil((TAU * r) / 3.6);
  for (let i = 0; i < lights; i++) {
    const a = (TAU * i) / lights,
      p = point(a, r + 4.1 + Math.sin(i * 173) * 0.68);
    wood.at(p, -a);
    lit.at(p, -a);
    wood.box(0, 0.64, 0, 0.19, 1.51, 0.19, shade);
    wood.box(0, 1.19, 0, 0.7, 0.13, 0.7, shade);
    wood.box(0, 2, 0, 0.86, 0.12, 0.86, shade);
    wood.box(0, 2.09, 0, 0.58, 0.1, 0.58, shade);
    for (const x of [-0.28, 0.28])
      for (const z of [-0.28, 0.28])
        wood.box(x, 1.6, z, 0.055, 0.73, 0.055, shade);
    lit.box(0, 1.59, 0, 0.53, 0.68, 0.53, 0xff9638);
  }
  const temple = wood.mesh();
  temple.castShadow = temple.receiveShadow = true;
  const lamps = new T.Mesh(
    lit.geometry(),
    new T.MeshBasicMaterial({
      vertexColors: true,
      color: new T.Color(5, 3.8, 2),
    }),
  );
  scene.add(temple, lamps);
}

function grove(scene: T.Scene, loader: T.TextureLoader, r: number) {
  let seed = 47124;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const blooms = loader.load("/royale/sakura/blossoms.webp");
  blooms.colorSpace = T.SRGBColorSpace;
  const treesCount = 64;
  const clusters = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshLambertMaterial({
      emissive: 0x55212e,
      map: blooms,
      alphaTest: 0.42,
      alphaToCoverage: true,
      side: T.DoubleSide,
    }),
    treesCount * 7 * 3 * 4,
  );
  const trunks = new Batch(),
    tmp = new T.Object3D();
  let count = 0;
  const boulder = new T.DodecahedronGeometry(1, 1);
  for (let i = 0; i < treesCount; i++) {
    const a = (TAU * (i + rand())) / treesCount;
    if (
      Math.cos(a) > 0.95 ||
      Math.abs(a - 5.73) < 0.13 ||
      Math.abs(a - 1.26) < 0.12
    )
      continue;
    const base = point(a, r + 10 + rand() * 6, -0.15);
    const scale = 0.65 + rand() * 0.98;
    for (let n = 0; n < 8; n++) {
      const origin = base.clone().add(point(rand() * TAU, rand() * 3.5));
      trunks.piece(
        boulder,
        origin,
        new V(0.37 + rand() * 1.8, 0.4 + rand() * 1.6, 0.6 + rand()),
        rand() < 0.52 ? 0x66505a : 0x433645,
      );
    }
    const root = base
      .clone()
      .add(point(rand() * TAU, scale * 0.46, scale * 1.35));
    const elbow = root
      .clone()
      .add(point(rand() * TAU, scale * 0.89, scale * 1.36));
    trunks.beam(base, root, 0.39 * scale, 0x312128);
    trunks.beam(root, elbow, 0.34 * scale, 0x342226);
    for (let j = 0; j < 7; j++) {
      const theta = (j + rand()) * 0.9;
      const limb = elbow
        .clone()
        .add(
          point(
            theta,
            scale * (0.44 + rand() * 2.2),
            scale * (1 + rand() * 1.8),
          ),
        );
      trunks.beam(elbow, limb, 0.19 * scale, 0x492833);
      for (let k = 0; k < 3; k++) {
        const end = limb
          .clone()
          .add(
            point(
              theta + rand() * 2 - 1,
              scale * (rand() + 0.54),
              scale * (rand() + 0.31),
            ),
          );
        trunks.beam(limb, end, 0.075 * scale, 0x3c1b22);
        for (let l = 0; l < 4; l++) {
          const tint = 0.52 + rand() * 0.72;
          tmp.position
            .copy(end)
            .add(
              point(
                rand() * TAU,
                rand() * 1.15 * scale,
                scale * (rand() - 0.36),
              ),
            );
          tmp.rotation.set(rand() * 1.75 - 0.8, rand() * TAU, rand() - 0.5);
          tmp.scale.set(3.9 * scale, 2.4 * scale, 1);
          tmp.updateMatrix();
          clusters.setMatrixAt(count, tmp.matrix);
          clusters.setColorAt(
            count++,
            new T.Color(tint * 1.4, tint * 0.74, tint * (0.81 + rand() * 0.23)),
          );
        }
      }
    }
  }
  clusters.count = count;
  const trees = trunks.mesh();
  trees.castShadow = trees.receiveShadow = true;
  scene.add(trees, clusters);
  const petals = new T.InstancedMesh(
    new T.CircleGeometry(0.039, 6),
    new T.MeshStandardMaterial({
      color: 0xffbfd1,
      emissive: 0x6d293d,
      side: T.DoubleSide,
    }),
    800,
  );
  // Petals are fixed in the world. The shader wraps the cloud around the
  // camera beyond the fade radius instead of rewriting 800 matrices a frame.
  const wind = { value: 0 };
  for (let i = 0; i < petals.count; i++) {
    tmp.position.set(rand() * 56, rand() * 8, rand() * 56);
    tmp.rotation.set(i, i * 0.93, i * 0.7);
    tmp.scale.set(0.73, 1.3, 1);
    tmp.updateMatrix();
    petals.setMatrixAt(i, tmp.matrix);
  }
  petals.material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader =
      "uniform float wind;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
        vec3 center=instanceMatrix[3].xyz;
        float id=float(gl_InstanceID);
        float h=mod(center.y-wind*(.5+.35*fract(id*.16)),8.);
        center.xz+=56.*floor((cameraPosition.xz-center.xz+28.)/56.);
        center.y=h;
        center.xz+=vec2(sin(wind+id)*.36-h*.33,cos(id+.7*wind)*.57);
        float a=wind*2.7+id;
        float fade=1.-smoothstep(15.,25.,length(center-cameraPosition));
        transformed.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*transformed.xz;
        vec4 mvPosition=modelViewMatrix*vec4(center+mat3(instanceMatrix)*transformed*fade,1.);
        gl_Position=projectionMatrix*mvPosition;`,
      );
  };
  petals.frustumCulled = false;
  scene.add(petals);
  return (time: number) => {
    wind.value = time;
  };
}

export function makeSakura(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  radius: number,
) {
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const loader = new T.TextureLoader();
  const follow = sunset(scene, loader, radius);
  islands(scene, loader, radius);
  shrine(scene, radius);
  const wind = { value: 0 },
    turf = grass(Math.random, wind, 4);
  turf.mesh.frustumCulled = false;
  scene.add(turf.mesh);
  const flutter = grove(scene, loader, radius);
  const water = lake(scene, loader, radius);
  return {
    update(time: number, _dt: number, focus: T.Vector3) {
      follow(focus);
      wind.value = time;
      turf.mesh.visible = focus.y < 18;
      turf.player.value.set(focus.x, focus.z);
      flutter(time);
      water(time, focus);
    },
  };
}
