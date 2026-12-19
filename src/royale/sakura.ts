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
import { groves } from "./groves";
import { plantGardens } from "./sakura/gardens";
import { lake } from "./lake";

const V = T.Vector3;
function sunset(scene: T.Scene, loader: T.TextureLoader, radius: number) {
  const sky = loader.load("/royale/sakura/fuji.webp");
  sky.colorSpace = T.SRGBColorSpace;
  sky.wrapS = T.RepeatWrapping;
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
  scene.fog = new T.FogExp2(0xcc8e93, 0.00365);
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

function addPagodaRoof(batch: Batch, y: number, r: number) {
  const edge = (u: number, t: number) =>
    new V(r * u * t, y + 1.6 * (1 - t) ** 2 + 0.38 * t * u ** 4, r * t);
  for (let i = -8; i < 8; i++) {
    const a = i / 8,
      b = (i + 1) / 8;
    for (let j = 0; j < 4; j++) {
      const t = j / 4,
        s = t + 0.25;
      batch.face(
        i % 2 ? 0x384051 : 0x434956,
        edge(a, s),
        edge(b, s),
        edge(b, t),
        edge(a, t),
      );
      if (i % 4 === 0) batch.beam(edge(a, t), edge(a, s), 0.067, 0x646470);
    }
    batch.beam(edge(a, 1), edge(b, 1), 0.18, 0x241d29, false);
    batch.beam(
      edge(a, 1).add(new V(0, -0.17, 0)),
      edge(b, 1).add(new V(0, -0.17, 0)),
      0.15,
      0xb33c1d,
      false,
    );
  }
}

function addPagodaStorey(
  batch: Batch,
  y: number,
  r: number,
  batchSide: number,
) {
  const w = r - 1.42;
  if (batchSide === 0) {
    batch.box(0, y + 0.11, 0, 2 * r - 0.98, 0.22, 2 * r - 0.98, 0x41232a);
    batch.box(0, y + 1.88, 0, w * 2, 3.6, w * 2, 0xffddb4);
  }
  for (let i = -3; i <= 3; i++) {
    const x = (i * w) / 3;
    batch.box(x, y + 1.83, w, 0.19, 3.66, 0.25, 0xad2818);
    batch.box(x, y + 2.9, w + 0.21, 0.34, 0.34, 0.74, 0x7d231a);
    batch.box(x, y + 3.1, w + 0.36, 0.59, 0.16, 0.78, 0xcc5023);
    batch.box(x, y + 0.67, w + 0.82, 0.086, 1.05, 0.086, 0xb33923);
    if (i === 3) continue;

    const middle = x + w / 6;
    batch.box(middle, y + 1.63, w + 0.02, w * 0.24, 1.72, 0.08, 0x421f20);
    for (const s of [-1, 1])
      batch.box(
        middle + s * w * 0.053,
        y + 1.7,
        w + 0.075,
        w * 0.085,
        1.29,
        0.04,
        0xffa344,
      );
  }

  for (const level of [0.57, 1.08])
    batch.box(0, y + level, w + 0.82, 2 * w + 1.74, 0.092, 0.096, 0xa12719);
  addPagodaRoof(batch, y + 3.44, r);
}

function buildPagoda(scene: T.Scene, radius: number) {
  const batch = new Batch();
  batch.box(0, -1.7, 0, 14, 5, 14, 0x635360);
  batch.box(0, 0.84, 0, 14.4, 0.28, 14.4, 0xb09d96);
  for (let floor = 0; floor < 5; floor++) {
    for (let side = 0; side < 4; side++) {
      batch.at(new V(), (side * Math.PI) / 2);
      addPagodaStorey(batch, 1 + floor * 3.86, 6.42 - floor * 0.57, side);
    }
  }

  batch.beam(new V(0, 20, 0), new V(0, 26, 0), 0.14, 0xe9a64a);
  for (let i = 0; i < 9; i++)
    batch.box(
      0,
      21.5 + i * 0.38,
      0,
      1.54 - i * 0.128,
      0.097,
      1.54 - i * 0.128,
      0xbb8941,
    );
  batch.ball(new V(0, 25.39, 0), 0.58, 0xffc15c);

  const tower = batch.mesh();
  tower.name = "Sound pagoda";
  tower.position.copy(point(-0.54, radius + 24));
  tower.rotation.y = 0.54;
  tower.castShadow = tower.receiveShadow = true;
  scene.add(tower);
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

  const lights = Math.ceil((TAU * r) / 5.2);
  for (let i = 0; i < lights; i++) {
    const a = (TAU * i) / lights,
      p = point(a, r + 4.1 + Math.sin(i * 173) * 0.68);
    if (Math.sin(7 * a + 0.5 * Math.sin(13 * a)) < -0.21) continue;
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

function makeRandom() {
  let seed = 47124;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function plantOrchard(
  scene: T.Scene,
  loader: T.TextureLoader,
  rand: () => number,
) {
  const blooms = loader.load("/royale/sakura/blossoms.webp");
  blooms.colorSpace = T.SRGBColorSpace;
  const updateGardens = plantGardens(scene, groves(4), blooms, rand);

  const tmp = new T.Object3D();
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
        center.y=h+8.*floor((cameraPosition.y-h+5.)/8.);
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
  return (time: number, focus: T.Vector3) => {
    updateGardens(focus);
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
    rand = makeRandom(),
    turf = grass(rand, wind, 4);
  turf.mesh.frustumCulled = false;
  scene.add(turf.mesh);

  buildPagoda(scene, radius);
  const flutter = plantOrchard(scene, loader, rand);
  const water = lake(scene, loader, radius);
  return {
    update(time: number, _dt: number, focus: T.Vector3) {
      follow(focus);
      wind.value = time;
      turf.mesh.visible = focus.y < 18;
      turf.player.value.set(focus.x, focus.z);
      flutter(time, focus);
      water(time, focus);
    },
  };
}
