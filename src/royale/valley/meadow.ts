import { skyGLSL } from "./sky";
import { footpaths } from "./paths";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { elevationGLSL, groundMap } from "../height-map";
import { regions } from "../regions";
import { terrainBlendEnd, terrainGrid, tiledFloor } from "./terrain";
import { woodland } from "./woodland";
import {
  Batch,
  TAU,
  chaletAngles,
  meadowRadius,
  tentAngles,
  elevation,
  point,
} from "./geometry";

type Random = () => number;
const horizonFog = `#include <fog_fragment>
#ifdef USE_FOG
  vec3 viewingRay=pasture-cameraPosition;
  float fade = smoothstep(288.,478.,length(viewingRay));
  if (fade>0.) {
    vec4 horizon=linearToOutputTexel(vec4(ridgeLight(viewingRay),1.));
    gl_FragColor.rgb=mix(gl_FragColor.rgb,horizon.rgb,fade);
  }
#endif`;

// Broad, slow cloud shadows in world space. Apply the same tint to the grass
// texture and the instanced blades without another render pass or light.
const sunshine = `
  uniform float breeze;
  vec3 sunshine(vec2 at) {
    float cover = sin(dot(at,vec2(.21,.17))-breeze*.23)
                + .64*sin(dot(at,vec2(.19,-.32))-breeze*.18);
    return mix(vec3(1.075,1.045,1.),vec3(.75,.82,.92),smoothstep(.19,1.56,cover));
  }
`;

// A smooth seeded field for the broad, irregular patches of fresh pasture,
// straw and heather visible from the aircraft. It is baked once per vertex.
function mottling(x: number, z: number) {
  const u = Math.floor(x),
    v = Math.floor(z);
  const hash = (a: number, b: number) => {
    let n = Math.imul(a, 16777619) ^ Math.imul(b, 73856093);
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
  };
  const t = THREE.MathUtils.smoothstep(x - u, 0, 1);
  const lerp = THREE.MathUtils.lerp;
  return lerp(
    lerp(hash(u, v), hash(u + 1, v), t),
    lerp(hash(u, v + 1), hash(u + 1, v + 1), t),
    THREE.MathUtils.smoothstep(z - v, 0, 1),
  );
}

function terrain(
  sky: Record<string, THREE.IUniform>,
  loader: THREE.TextureLoader,
  random: Random,
  breeze: { value: number },
) {
  const half = meadowRadius + 51;
  // Two metres per grid unit doubles the shared near lattice interval to
  // one metre. The 1:1 portion below is also the grass displacement map.
  const land = terrainGrid(meadowRadius / 2 - 0.5, half / 2, true, 2);
  const position = land.getAttribute("position");
  const colors = new THREE.BufferAttribute(
    new Float32Array(position.count * 3),
    3,
  );
  const width = meadowRadius * 2 + 3;
  const samples = new Uint16Array(width * width * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * 2,
      z = position.getZ(i) * 2;
    const r = Math.hypot(x, z);
    // Outside the forest the sample spacing widens rapidly. Low-frequency
    // ridges keep the silhouette smooth at the edge of the viewing range.
    const foothills =
      THREE.MathUtils.smoothstep(r, half, half + 94) *
      (8 +
        14 * mottling(0.012 * x, 0.01 * z) +
        4 * Math.sin(0.042 * x + 0.018 * z));
    const y =
      r <= meadowRadius + 1
        ? elevationAt(0, x, z)
        : elevation(x, z) + foothills;
    position.setXYZ(i, x, y, z);
    if (Math.max(Math.abs(x), Math.abs(z)) <= meadowRadius + 1) {
      const slot = 2 * ((z + meadowRadius + 1) * width + x + meadowRadius + 1);
      const growth =
        0.67 * mottling(0.088 * x + 0.031 * z, 0.06 * z - 0.032 * x) +
        0.33 * mottling(0.24 * x, 0.15 * z);
      samples[slot] = THREE.DataUtils.toHalfFloat(y);
      samples[slot + 1] = THREE.DataUtils.toHalfFloat(growth);
    }
    const patch =
      0.51 * mottling(0.031 * x + 0.013 * z, 0.025 * z - 0.009 * x) +
      0.32 * mottling(x * 0.064, z * 0.075) +
      0.17 * mottling(0.193 * x, 0.149 * z);
    const dry = THREE.MathUtils.smoothstep(
      patch + 0.015 * Math.min(y, 10),
      0.31,
      0.8,
    );
    const shade =
      (0.73 +
        0.36 * mottling(0.12 * x + 0.053 * z, 0.11 * z - 0.077 * x) +
        random() * 0.048) *
      (1 -
        0.31 *
          THREE.MathUtils.smoothstep(r, meadowRadius + 6, meadowRadius + 44));
    colors.setXYZ(
      i,
      shade * (0.55 + 1.04 * dry),
      shade * (0.85 + 0.22 * dry),
      shade * (1.46 - 0.61 * dry),
    );
  }
  land.setAttribute("color", colors);
  land.computeVertexNormals();
  const heights = new THREE.DataTexture(
    samples,
    width,
    width,
    THREE.RGFormat,
    THREE.HalfFloatType,
  );
  heights.minFilter = heights.magFilter = THREE.LinearFilter;
  heights.needsUpdate = true;
  const map = loader.load("grass.webp");
  const normalMap = loader.load("blades.webp");
  const soil = loader.load("forest_ground_05-diff.webp");
  const relief = loader.load("forest_ground_05-nor_gl.webp");
  soil.colorSpace = map.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [map, normalMap, soil, relief]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar(half / 1.7);
    texture.anisotropy = 4;
  }
  const mesh = new THREE.Mesh(
    land,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.29, 0.29),
      roughness: 0.96,
    }),
  );
  const trails = footpaths(0);
  const viewer = { value: new THREE.Vector3() };
  mesh.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sky);
    shader.uniforms.breeze = breeze;
    shader.uniforms.viewer = viewer;
    shader.uniforms.trails = { value: trails.map };
    shader.uniforms.soilMap = { value: soil };
    shader.uniforms.soilNormals = { value: relief };
    shader.vertexShader =
      sunshine +
      `varying vec3 pasture;
       uniform vec3 viewer;
       attribute vec3 far_position,far_normal,far_color;
      ` +
      shader.vertexShader
        .replace(
          "#include <uv_vertex>",
          `float morph=smoothstep(42.,${terrainBlendEnd}.,distance(viewer,far_position));
           pasture=mix(position,far_position,morph);
           vec2 terrainUV=.5+pasture.xz*vec2(1.,-1.)/${2 * half}.;
           vMapUv=(mapTransform*vec3(terrainUV,1.)).xy;
           vNormalMapUv=(normalMapTransform*vec3(terrainUV,1.)).xy;`,
        )
        .replace(
          "#include <color_vertex>",
          "vColor.xyz=mix(color,far_color,morph)*sunshine(pasture.xz);",
        )
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal=mix(normal,far_normal,morph);",
        )
        .replace("#include <begin_vertex>", "vec3 transformed=pasture;");
    shader.fragmentShader =
      skyGLSL +
      "varying vec3 pasture;\nuniform sampler2D trails,soilMap,soilNormals;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      vec2 patchUV=pasture.xz;
      vec3 grassScan=texture2D(map,vMapUv).rgb;
      vec3 hay=texture2D(map,mat2(.31,-.77,.77,.31)*vMapUv).rgb;
      vec2 dustUV=vMapUv*1.21;
      vec3 dust=texture2D(soilMap,dustUV).rgb;
      vec2 noise=grassScan.rg-hay.rg;
      vec3 landMask=texture2D(trails,(patchUV+noise*1.14)/${trails.span}.+.5).rgb;
      float needleFall=landMask.g;
      float edge=(grassScan.g-.23)*1.32+(dust.r-.094)*1.98;
      float worn=smoothstep(.04,.79,landMask.r-edge*(1.-landMask.r)*.88);
      float exposed=max(worn,smoothstep(.13,.96,needleFall-.68*edge)*.87);
      vec3 meadow=mix(grassScan,hay,.34);
      vec3 mineral=dust*mix(vec3(1.11,1.22,1.07),vec3(2.93,2.88,2.47),worn);
      vec3 surface=mix(meadow,mineral,exposed);
      surface*=1.-.25*needleFall;
      float distant=smoothstep(21.,43.,length(cameraPosition-pasture));
      // Hand off to the baked ground shade in light space. While gliding
      // the moving atlas covers the whole valley, so avoid double shadows.
      float baked=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vec2 edgeUV=abs(vDirectionalShadowCoord[0].xy-.5);
        baked=smoothstep(.34,.495,max(edgeUV.x,edgeUV.y));
      #endif
      surface*=1.-landMask.b*.54*baked;
      // Finer blades disappear into the grass mipmaps at altitude. Mix
      // larger scans across the pasture to keep patches of clover and
      // exposed soil legible at the scale of the whole valley.
      vec2 swathUV=mat2(.017,-.011,.011,.017)*patchUV;
      float variation=texture2D(map,swathUV).g;
      float fleck=texture2D(soilMap,swathUV*.46).r;
      float growth=clamp(.65+1.18*variation+1.04*fleck,.68,1.44);
      surface*=mix(1.,growth,distant*(1.-.7*exposed));
      float slope=smoothstep(238.,311.,length(patchUV));
      surface=mix(surface,vec3(.039,.071,.084)*growth,slope);
      diffuseColor.rgb*=surface;`,
        )
        .replace("#include <fog_fragment>", horizonFog)
        .replace(
          "#include <normal_fragment_maps>",
          THREE.ShaderChunk.normal_fragment_maps.replace(
            "texture2D( normalMap, vNormalMapUv ).xyz",
            "mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(soilNormals,dustUV).xyz,exposed)",
          ),
        );
  };
  mesh.material.addEventListener("dispose", () => {
    soil.dispose();
    relief.dispose();
    heights.dispose();
  });
  mesh.receiveShadow = true;
  const levels: ((focus: THREE.Vector3) => void)[] = [
    (focus) => viewer.value.copy(focus),
  ];
  return { mesh: tiledFloor(mesh, 8, levels), heights, levels };
}

export function grass(
  random: Random,
  breeze: { value: number },
  region = 0,
  heights?: THREE.DataTexture,
) {
  // Repeat a single tile around the camera. Each blade keeps its world
  // position until it's small enough to wrap to the opposite edge unseen.
  const edge = regions[region].size;
  const count = heights ? 64500 : 104000;
  const span = heights ? 24 : 28;
  const surface = new THREE.InstancedBufferGeometry();
  surface.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0.28], 3),
  );
  surface.setAttribute(
    "color",
    new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3),
  );
  surface.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3),
  );
  const blades = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 4),
    4,
  );
  const sizes = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 2),
    2,
  );
  for (let i = 0; i < count; i++) {
    const x = random() * span,
      z = random() * span;
    const twist = random() * TAU;
    const clusters =
      0.5 + 0.5 * Math.sin(1.65 * x + 0.84 * z) * Math.cos(1.44 * z + 1.1 * x);
    const height = (0.036 + random() ** 2 * 0.083) * (0.6 + clusters);
    blades.setXYZW(i, x, z, Math.sin(twist), Math.cos(twist));
    sizes.setXY(i, height, 0.012 + random() * 0.021);
  }
  surface.setAttribute("blade", blades);
  surface.setAttribute("sizeBlade", sizes);
  surface.instanceCount = count;
  surface.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 29);
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const player = { value: new THREE.Vector2() };
  material.customProgramCacheKey = () => "grass" + region;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.uniforms.player = player;
    if (heights) shader.uniforms.heightField = { value: heights };
    else shader.uniforms.terrainHeights = { value: groundMap(region) };
    const trails = footpaths(region);
    shader.uniforms.trails = { value: trails.map };
    shader.vertexShader =
      `
      attribute vec4 blade;
      attribute vec2 sizeBlade;
      ${sunshine}
      ${heights ? "uniform sampler2D heightField;" : elevationGLSL}
      uniform vec2 player;
      uniform sampler2D trails;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      vec2 p = blade.xy+${span}.*floor((cameraPosition.xz-blade.xy+${span / 2}.)/${span}.);
      float taper = 1.-smoothstep(7.,${span / 2 - 0.1},distance(p,cameraPosition.xz));
      float radius = length(p);
      vec2 groundCover=texture2D(trails,p/${trails.span}.+.5).rg;
      taper*=1.-smoothstep(.06,.68,groundCover.r);
      vec2 surface=${heights ? "texture2D(heightField,p/" + (2 * edge + 3) + ".+.5).rg" : "vec2(elevationAt(" + region + ",p),.5)"};
      float soil=surface.x;
      ${region === 1 ? "taper*=smoothstep(.2,.72,surface.y);" : ""}
      taper*=1.-smoothstep(8.,16.,cameraPosition.y-soil);
      // Keep ground-level orbits clear of blades crossing the near plane.
      taper*=smoothstep(.42,1.12,distance(cameraPosition,vec3(p.x,soil+.19,p.y)));
      taper*=1.-.78*groundCover.g;
      taper *= ${region === 4 ? "smoothstep(.085,.15,soil)" : "1.-smoothstep(" + (edge + 5) + ".," + (edge + 7) + ".,radius)"};
      vec2 delta = p-player;
      float paw = 1.-smoothstep(.0,.68,length(delta));
      float gust = .16 + .26*sin(p.x*1.7 + p.y*.9 - 3.2*breeze);
      float h = (sizeBlade.x * ${heights ? "(.88+1.46*surface.y)" : "1."} + max(radius-${edge + 1}.,0.)*abs(blade.z)*.044)*taper;
      vec2 bend = vec2(gust, gust*.35)+vec2(-blade.w,blade.z)*position.z+delta*(paw*2.);
      vec2 xz = p + blade.zw*sizeBlade.y*position.x + h*position.y*bend;
      h=min(${heights ? ".32" : ".26"},h);
      vec3 transformed = vec3(xz.x,soil-.008+h*position.y*(1.-paw*.62),xz.y);
      vec3 tip = mix(vec3(.18,.42,.028),vec3(.48,.62,.094),blade.z*.5+.5);
      tip*=mix(vec3(.67,.89,1.23),vec3(1.33,1.11,.77),surface.y);
      vColor.xyz = mix(vec3(.041,.125,.02),tip,position.y)*sunshine(p);
    `,
      );
    // Backlit blades scatter sunlight on both sides.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      `
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `,
    );
  };
  const mesh = new THREE.Mesh(surface, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, player };
}

// Beyond the individually bending blades a second, wider skirt carries the
// heads of taller grasses and wildflowers. Both read the same growth field.
// One draw for the whole ring, with continuous fade before wrapping a clump.
export function sedges(
  random: Random,
  atlas: THREE.Texture,
  heights: THREE.DataTexture,
  breeze: { value: number },
  player: { value: THREE.Vector2 },
  region = 0,
) {
  const paths = footpaths(region);
  const edge = regions[region].size;
  const g = new THREE.InstancedBufferGeometry();
  const vertices: number[] = [],
    normals: number[] = [],
    indices: number[] = [],
    uv: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 4; j++) {
      const side = (j % 2) - 0.5;
      const rise = j >> 1;
      vertices.push(i === 0 ? side : 0, rise, i === 0 ? 0 : side);
      normals.push((j % 2) - 0.5, 1, i - 0.5);
      uv.push(0.004 + 0.492 * (j % 2), 0.004 + 0.492 * rise);
      colors.push(1, 1, 1);
    }
    const a = 4 * i;
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  const count = 11900;
  const seeds = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 4),
    4,
  );
  const plants = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 3),
    3,
  );
  let u = 0,
    v = 0,
    tint = 0;
  for (let i = 0; i < count; i++) {
    if (i % 5 === 0) {
      u = random() * 80;
      v = random() * 80;
      tint = random();
    }
    const a = random() * TAU;
    seeds.setXYZW(
      i,
      u + random() * 1.7,
      v + random() * 1.7,
      Math.sin(a),
      Math.cos(a),
    );
    plants.setXYZ(
      i,
      0.19 + random() ** 1.5 * 0.3,
      0.42 + random() * 0.48,
      tint,
    );
  }
  g.setAttribute("seed", seeds);
  g.setAttribute("plant", plants);
  g.instanceCount = count;
  const material = new THREE.MeshLambertMaterial({
    map: atlas,
    alphaTest: 0.4,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => "sedges" + region;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.uniforms.heightField = { value: heights };
    shader.uniforms.trails = { value: paths.map };
    shader.uniforms.player = player;
    shader.vertexShader =
      sunshine +
      `
      attribute vec4 seed;
      attribute vec3 plant;
      uniform sampler2D heightField,trails;
      uniform vec2 player;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      vec2 p=seed.xy+80.*floor((cameraPosition.xz-seed.xy+40.)/80.);
      vec2 soil=texture2D(heightField,p/${2 * edge + 3}.+.5).rg;
      vec3 mask=texture2D(trails,p/${paths.span}.+.5).rgb;
      float d=distance(cameraPosition,vec3(p.x,soil.x,p.y));
      float taper=(1.-smoothstep(27.,39.8,d))*(1.-smoothstep(.06,.41,mask.r+.74*mask.g));
      taper*=1.-smoothstep(${edge}.,${edge + 2}.,length(p));
      ${region === 1 ? "taper*=smoothstep(.22,.74,soil.y);" : ""}
      float meadow=smoothstep(.15,.83,soil.y);
      float tall=taper*(.27+meadow);
      float h=plant.x*tall;
      vec2 delta=p-player;
      float paw=1.-smoothstep(.02,.84,length(delta));
      vec2 side=mat2(seed.z,seed.w,-seed.w,seed.z)*position.xz;
      float bend=sin(p.x+1.6*p.y-2.14*breeze);
      vec2 gust=vec2(.13+.22*bend,.09+.06*bend)+delta*(paw*2.);
      vec2 xz=p+side*plant.y*min(1.,tall)+gust*(h*position.y);
      vec3 transformed=vec3(xz.x,soil.x-.042+h*position.y*(1.-.63*paw),xz.y);
      float flower=step(plant.z, .34*meadow*meadow);
      vMapUv.x+=.5*flower;
      vec3 colour=mix(vec3(.58,.87,.61),vec3(1.48,1.08,.72),plant.z*meadow);
      vColor.xyz=mix(colour,vec3(1.19),flower)*(.44+.73*position.y)
        *sunshine(p)*(1.-.5*mask.b*smoothstep(21.,43.,d));
    `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      `
      #include <normal_fragment_begin>
      normal*=faceDirection;
    `,
    );
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function forest(
  sky: Record<string, THREE.IUniform>,
  atlas: THREE.Texture,
  random: Random,
  breeze: { value: number },
) {
  const trees = new Batch();
  const uv: number[] = [];
  const light: number[] = [];
  const species = [
    [0.5, 121],
    [622, 686],
    [692, 797],
    [375, 501],
  ];
  const tint = new THREE.Color();
  for (let i = 0; i < 2570; i++) {
    const angle = random() * TAU;
    const grove =
      0.5 + 0.27 * Math.sin(angle * 7) + 0.23 * Math.sin(angle * 18);
    // Keep tree cards clear of the buildings and the gap between peaks.
    const nearHouse = chaletAngles.some((a) => Math.abs(a - angle) < 0.047);
    const nearTent = tentAngles.some(
      (a) => Math.cos(a - angle) > Math.cos(0.026),
    );
    const edge = meadowRadius + (nearHouse ? 23 : nearTent ? 14 : 10);
    const r = edge + random() * (meadowRadius + 43 - edge) + 8 * (1 - grove);
    const p = point(angle, r);
    p.y = elevation(p.x, p.z) + elevationAt(0, p.x, p.z) - 0.23;
    const height =
      (4.1 + (random() * 9.4 + 0.9) * grove) *
      (1 - 0.71 * THREE.MathUtils.smoothstep(Math.cos(angle), 0.936, 1));
    const [u0, u1] = species[Math.floor(random() * species.length)];
    const width = ((height * (u1 - u0)) / 258) * (0.86 + 0.25 * random());
    const half = point(angle + TAU * 0.25 + (random() - 0.5) * 0.8, width / 2);
    tint.setRGB(
      0.63 + random() * 0.27,
      1.14 + random() * 0.73,
      0.82 + random() * 0.4,
    );
    const rim = Math.max(0, Math.cos(angle + 0.95)) ** 4;
    for (let j = 0; j < (r < meadowRadius + 36 ? 2 : 1); j++) {
      const left = p.clone().sub(half);
      const right = p.clone().add(half);
      trees.face(
        tint,
        left,
        right,
        right.clone().setY(p.y + height),
        left.clone().setY(p.y + height),
      );
      uv.push(u0 / 800, 0, u1 / 800, 0, u1 / 800, 1, u0 / 800, 1);
      // Occlusion at the base, cool green middle tones, gold on crowns that
      // sit between the player and the afternoon sun.
      light.push(
        0.48,
        0.52,
        0.7,
        0.39,
        0.45,
        0.6,
        1.24 + 0.84 * rim,
        1.27 + 0.38 * rim,
        1.11,
        1.56 + rim,
        1.43 + 0.58 * rim,
        1.17,
      );
      half.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5);
    }
  }
  const g = trees.geometry();
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const color = g.getAttribute("color");
  for (let i = 0; i < light.length; i++) color.array[i] *= light[i];
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({
      map: atlas,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
  );
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader =
      "varying vec3 pasture;\nuniform float breeze;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        transformed.x+=.094*uv.y*sin(position.z*.16+position.x*.23-breeze*1.35);
        pasture=transformed;`,
      );
    Object.assign(shader.uniforms, sky);
    shader.fragmentShader =
      skyGLSL +
      "varying vec3 pasture;\n" +
      shader.fragmentShader.replace("#include <fog_fragment>", horizonFog);
  };
  mesh.castShadow = true;
  return mesh;
}

function wildflowers(
  scene: THREE.Scene,
  random: Random,
  breeze: { value: number },
  heights: THREE.DataTexture,
) {
  const trails = footpaths(0);
  const patches = new THREE.Group();
  const V = THREE.Vector3;
  const head = new V(0.024, 0.146, 0.014);
  const white = 0xfff0cc;
  const transform = new THREE.Object3D();
  for (const [color, petals] of [
    [white, 8],
    [0xffb302, 5],
    [0xfe5d46, 4],
    [0xbd91ed, 5],
  ]) {
    const batch = new Batch();
    for (const width of [new V(0.002, 0, 0), new V(0, 0, 0.002)]) {
      batch.face(
        0x679136,
        width,
        width.clone().negate(),
        head.clone().sub(width),
        head.clone().add(width),
      );
    }
    for (let k = 0; k < 2; k++) {
      const origin = head.clone().multiplyScalar(0.25 + 0.23 * k);
      const far = point(k * 3, 0.062, 0.025).add(origin);
      const side = point(k * 3 + Math.PI * 0.5, 0.014).add(
        origin.clone().lerp(far, 0.45),
      );
      batch.face(0x7fa423, origin, side, far);
    }
    for (let k = 0; k < petals; k++) {
      const a = (k * TAU) / petals;
      const petal = (angle: number, r: number, y: number) =>
        point(a + (angle * TAU) / petals, r, y + 0.008 * Math.cos(a)).add(head);
      batch.face(
        color,
        head,
        petal(0.49, 0.026, 0.008),
        petal(0, 0.039, 0.013),
        petal(-0.49, 0.026, 0.008),
      );
    }
    const center = Array.from({ length: 6 }, (_, k) =>
      point((-k * TAU) / 6, 0.011, 0.009).add(head),
    );
    batch.face(color === white ? 0xffb800 : 0x9c5e1d, ...center);
    const count = color === white ? 735 : 292;
    const blooms = new THREE.InstancedMesh(
      batch.geometry(),
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
      count,
    );
    blooms.frustumCulled = false;
    blooms.material.onBeforeCompile = (shader) => {
      shader.uniforms.breeze = breeze;
      shader.uniforms.heightField = { value: heights };
      shader.uniforms.trails = { value: trails.map };
      shader.vertexShader =
        "uniform float breeze;\nuniform sampler2D heightField,trails;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
        vec2 patchAt=instanceMatrix[3].xz;
        patchAt+=42.*floor((cameraPosition.xz-patchAt+21.)/42.);
        vec2 field=texture2D(heightField,patchAt/${2 * meadowRadius + 3}.+.5).rg;
        float soil=field.r;
        vec2 mask=texture2D(trails,patchAt/${trails.span}.+.5).rg;
        float fade=1.-smoothstep(14.,20.95,distance(cameraPosition,vec3(patchAt.x,soil,patchAt.y)));
        fade*=1.-smoothstep(.06,.27,mask.r+mask.g*.5);
        fade*=1.-smoothstep(${meadowRadius + 3}.,${meadowRadius + 6}.,length(patchAt));
        vec3 bloom=mat3(instanceMatrix)*transformed;
        bloom.y*=.87+field.g*1.14;
        float push=.074+.15*sin(patchAt.x*1.7+patchAt.y*.9-3.2*breeze);
        bloom.xz+=vec2(1.,.31)*push*position.y*position.y*6.;
        vec4 mvPosition=modelViewMatrix*vec4(vec3(patchAt.x,soil-.008,patchAt.y)+bloom*fade,1.);
        gl_Position=projectionMatrix*mvPosition;
      `,
        );
    };
    let p = new V();
    for (let i = 0; i < count; i++) {
      if (i % 8 === 0) p.set((random() - 0.5) * 42, 0, (random() - 0.5) * 42);
      transform.position.copy(p).add(point(random() * TAU, random() * 0.91));
      transform.rotation.set(
        random() * 0.4 - 0.2,
        random() * TAU,
        random() * 0.44 - 0.22,
      );
      transform.scale.setScalar(0.92 + random() * 0.72);
      transform.updateMatrix();
      blooms.setMatrixAt(i, transform.matrix);
    }
    patches.add(blooms);
  }
  scene.add(patches);
  return patches;
}

function drift(scene: THREE.Scene, random: Random) {
  const seeds = new THREE.BufferGeometry();
  const positions = new Float32Array(360 * 3);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = random() * 56 - 28;
    positions[i + 1] = 0.42 + random() * 3.8;
    positions[i + 2] = random() * 56 - 28;
  }
  seeds.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const clock = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { clock, terrainHeights: { value: groundMap(0) } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      ${elevationGLSL}
      uniform float clock;
      varying float glint;
      void main() {
        vec3 p = position;
        p.x += clock*(.4+p.y*.1);
        p.xz += 56.*floor((cameraPosition.xz-p.xz+28.)/56.);
        p.y += .31*sin(clock*1.17+p.z);
        p.z += .63*cos(clock+p.x);
        p.y += elevationAt(0,p.xz);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * mv;
        float distanceFade = smoothstep(1.,2.,-mv.z)*(1.-smoothstep(8.,16.,-mv.z));
        gl_PointSize = clamp(28./-mv.z,2.,7.);
        glint = (.43 + .26*sin(clock*2.+position.x))*distanceFade;
      }`,
    fragmentShader: `
      varying float glint;
      void main() {
        float alpha = 1.-smoothstep(.07,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(1.,.89,.5,glint*alpha);
        #include <colorspace_fragment>
      }`,
  });
  const pollen = new THREE.Points(seeds, material);
  pollen.frustumCulled = false;
  scene.add(pollen);
  return clock;
}

export function makeMeadow(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  random: Random,
  sky: Record<string, THREE.IUniform>,
) {
  const breeze = { value: 0 };
  const ground = terrain(sky, loader, random, breeze);
  const field = grass(random, breeze, 0, ground.heights);
  const atlas = loader.load("spruces.webp");
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  const botanic = loader.load("botanic.webp");
  botanic.colorSpace = THREE.SRGBColorSpace;
  botanic.anisotropy = 4;
  const clearSight = woodland(scene, loader, atlas, botanic, random, breeze);
  const tall = sedges(random, botanic, ground.heights, breeze, field.player);
  scene.add(tall);
  scene.add(ground.mesh, field.mesh, forest(sky, atlas, random, breeze));
  const blooms = wildflowers(scene, random, breeze, ground.heights);
  const seeds = drift(scene, random);
  return (time: number, focus: THREE.Vector3) => {
    seeds.value = time;
    clearSight(focus);
    for (const adjust of ground.levels) adjust(focus);
    blooms.visible = field.mesh.visible = focus.y < 34;
    tall.visible = focus.y < 58;
    field.player.value.set(focus.x, focus.z);
    breeze.value = time;
  };
}
