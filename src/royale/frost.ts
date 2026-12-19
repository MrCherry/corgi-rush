import { SceneTextures } from "./scene-textures";
import { footpaths } from "./valley/paths";
import { groves } from "./groves";
import { growForest } from "./frost/forest";
import { bakeWinterLight, skiScale } from "./frost/weather";
import * as T from "three";
import { elevationAt } from "./ground";
import {
  tiledFloor,
  terrainBlendEnd,
  terrainGrid,
  landscapeLight,
} from "./valley/terrain";
import { Batch, TAU } from "./valley/geometry";
import { cableway } from "./frost/lift";
import { winterSky, winterSkyGLSL } from "./frost/night";
import { bank, village, lampCount } from "./frost/village";

function buildSlopes(radius: number) {
  const size = 2 * (radius + 40);
  const surface = terrainGrid(radius, size / 2);
  const pos = surface.attributes.position;
  const colors = new T.BufferAttribute(new Float32Array(3 * pos.count), 3);
  const lampRadius = radius + 5.9;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const y = r <= radius + 1 ? elevationAt(2, x, z) : bank(radius, x, z);
    pos.setY(i, y);

    const section = TAU / lampCount;
    const delta = ((Math.atan2(x, -z) + TAU) % section) - 0.5 * section;
    const falloff = (r - lampRadius) ** 2 + (delta * lampRadius) ** 2;
    const glow = Math.exp(-0.068 * falloff);
    const ripple =
      0.69 +
      0.048 * Math.sin(0.15 * x + 0.062 * z) +
      0.04 * Math.sin(0.24 * z - 0.18 * x) +
      0.021 * Math.sin(x * 0.63 - 0.39 * z);
    const light =
      ripple * (1 - 0.56 * T.MathUtils.smoothstep(r, radius + 4, radius + 78));
    colors.setXYZ(
      i,
      light * 0.87 + glow * 1.6,
      light + 0.44 * glow,
      light * 1.16 - glow * 0.16,
    );
  }

  surface.setAttribute("color", colors);
  surface.computeVertexNormals();
  return surface;
}

function buildSnowMaterial(radius: number, loader: T.TextureLoader) {
  const size = 2 * (radius + 40);
  const map = loader.load("snow.webp");
  map.colorSpace = T.SRGBColorSpace;
  const normalMap = loader.load("snow-n.webp");
  for (const texture of [map, normalMap]) {
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(size / 5.2, size / 5.2);
    texture.anisotropy = 4;
  }
  return new T.MeshStandardMaterial({
    vertexColors: true,
    map,
    normalMap,
    normalScale: new T.Vector2(0.47, 0.47),
    roughness: 0.72,
  });
}

function addSnowfield(
  scene: T.Scene,
  radius: number,
  loader: T.TextureLoader,
  sky: ReturnType<typeof winterSky>,
  weather: T.DataTexture,
) {
  const paths = footpaths(2);
  const viewer = { value: new T.Vector3() };
  const levels: ((p: T.Vector3) => void)[] = [];
  const floor = new T.Mesh(
    buildSlopes(radius),
    buildSnowMaterial(radius, loader),
  );
  floor.receiveShadow = true;

  floor.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sky);
    shader.uniforms.viewer = viewer;
    shader.uniforms.weather = { value: weather };
    shader.uniforms.trails = { value: paths.map };
    shader.uniforms.trailSpan = { value: paths.span };
    shader.uniforms.groundSpan = { value: 2 * (radius + 40) };
    shader.uniforms.valleySpan = { value: 2 * radius };

    const vertex = "varying vec3 slopePoint; uniform vec3 viewer;\n";
    shader.vertexShader =
      vertex +
      `uniform float polarTime,groundSpan;
       attribute vec3 far_position,far_normal,far_color;
       ` +
      shader.vertexShader
        .replace(
          "#include <uv_vertex>",
          `float morph=smoothstep(42.,${terrainBlendEnd}.,distance(viewer,far_position));
         slopePoint=mix(position,far_position,morph);
         vec2 st=.5+slopePoint.xz*vec2(1.,-1.)/groundSpan;
         vMapUv=(mapTransform*vec3(st,1.)).xy;
         vNormalMapUv=(normalMapTransform*vec3(st,1.)).xy;`,
        )
        .replace(
          "#include <color_vertex>",
          `float ribbon=.5+.5*sin(slopePoint.z*.067+slopePoint.x*.043+polarTime*.124);
         vColor.xyz=mix(color,far_color,morph)*mix(vec3(.94,.91,1.08),vec3(.89,1.09,1.),ribbon);`,
        )
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal=mix(normal,far_normal,morph);",
        )
        .replace("#include <begin_vertex>", "vec3 transformed=slopePoint;");

    shader.fragmentShader =
      vertex +
      winterSkyGLSL +
      `uniform sampler2D trails,weather;
       uniform float valleySpan,trailSpan;
       ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        vec2 crystals=texture2D(normalMap,vNormalMapUv*.41).rg-.5;
        vec2 looseSnow=slopePoint.xz+crystals*.44;
        vec3 path=texture2D(trails,looseSnow/trailSpan+.5).rgb;
        float falloff=smoothstep(23.,44.,length(slopePoint-viewer));
        vec3 cover=texture2D(weather,slopePoint.xz/valleySpan+.5).rgb;
        float hearth=cover.g;
        float packedSnow=smoothstep(.03,.93,path.r+.29*crystals.y);
        float offset=abs((cover.b*255.-128.)/${skiScale}.+.027*crystals.x);
        float width=.033+min(.08,.51*fwidth(offset));
        float runner=abs(offset-.226);
        float lane=smoothstep(.31,.67,cover.r)*packedSnow*(1.-falloff);
        float groove=(1.-smoothstep(.028,.028+width,runner))*lane;
        float rim=(1.-smoothstep(.08,.165,runner))*lane;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.55,.69,.79),packedSnow);
        diffuseColor.rgb*=1.+.21*rim-.61*groove;
        diffuseColor.rgb*=(1.-.33*path.g)*(1.-.5*path.b*falloff);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
          #include <normal_fragment_maps>
          float impression=(1.-smoothstep(.028,.1,runner))*lane;
          normal=normalize(normal+vec3(-dFdx(impression),-dFdy(impression),0.)*.29);
        `,
        )
        .replace(
          "#include <opaque_fragment>",
          `float flake=crystals.r+.5;
        float glint=smoothstep(.727,.91,flake)*smoothstep(.15,.43,normal.x);
        outgoingLight+=glint*vec3(.47,.89,1.12)*(1.-smoothstep(4.,10.,length(vViewPosition)));
        outgoingLight+=hearth*hearth*vec3(.69,.245,.048);
        #include <opaque_fragment>`,
        )
        .replace(
          "#include <fog_fragment>",
          `#include <fog_fragment>
         vec3 ray=slopePoint-cameraPosition;
         float fade=smoothstep(275.,478.,length(ray));
         if(fade>0.){
           vec4 skyline=linearToOutputTexel(vec4(sampleWinterSky(ray),1.));
           gl_FragColor.rgb=mix(gl_FragColor.rgb,skyline.rgb,fade);
         }`,
        );
  };

  scene.add(tiledFloor(floor, 8, levels));
  return {
    radius,
    surface: floor.geometry,
    update(focus: T.Vector3) {
      viewer.value.copy(focus);
      for (const update of levels) update(focus);
    },
  };
}

function tracks(scene: T.Scene) {
  const imprint = new Batch();
  const circle = new T.CircleGeometry(1, 9).rotateX(-Math.PI * 0.5);
  const patch = (x: number, z: number, r: number) => {
    const at = new T.Vector3(x, 0, z);
    imprint.piece(circle, at, new T.Vector3(r * 1.21, 1, r * 1.33), 0x92afd9);
    at.y = 0.001;
    at.z += 0.006;
    imprint.piece(circle, at, new T.Vector3(r, 1, r * 1.15), 0x334876);
  };
  patch(0, -0.034, 0.058);
  for (let j = 0; j < 4; j++)
    patch(0.046 * (j - 1.5), j === 0 || j === 3 ? 0.036 : 0.067, 0.0195);
  const limit = 128;
  const trail = new T.InstancedMesh(
    imprint.geometry(),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      opacity: 0.59,
      vertexColors: true,
    }),
    limit,
  );
  trail.frustumCulled = false;
  trail.instanceMatrix.setUsage(T.DynamicDrawUsage);
  trail.count = 0;
  scene.add(trail);
  const born = new Float64Array(limit).fill(-Infinity);
  const stamps = Array.from({ length: limit }, () => new T.Matrix4());
  const previous = new T.Vector3();
  const scale = new T.Vector3();
  const normal = new T.Vector3();
  const forward = new T.Vector3();
  const right = new T.Vector3();
  const scratch = new T.Matrix4();
  let next = 0,
    started = false;
  return (time: number, focus: T.Vector3) => {
    const dx = focus.x - previous.x,
      dz = focus.z - previous.z;
    const distance = Math.hypot(dx, dz);
    if (!started || distance > 3) {
      previous.copy(focus);
      started = true;
      born.fill(-Infinity);
    } else if (distance > 0.34) {
      if (focus.y < elevationAt(2, focus.x, focus.z) + 0.105) {
        const offset = (next % 2 === 0 ? 0.192 : -0.192) / distance;
        const x = focus.x + dz * offset,
          z = focus.z - dx * offset;
        // Tangent-plane basis keeps all four toes on the snow on a slope.
        const gx =
          (elevationAt(2, x + 0.08, z) - elevationAt(2, x - 0.08, z)) / 0.16;
        const gz =
          (elevationAt(2, x, z + 0.08) - elevationAt(2, x, z - 0.08)) / 0.16;
        normal.set(-gx, 1, -gz).normalize();
        forward.set(dx, gx * dx + gz * dz, dz).normalize();
        right.crossVectors(normal, forward).normalize();
        stamps[next]
          .makeBasis(right, normal, forward)
          .setPosition(x, elevationAt(2, x, z) + 0.014, z);
        born[next] = time;
        next = (next + 1) % limit;
      }
      previous.copy(focus);
    }
    trail.count = 0;
    for (let i = 0; i < limit; i++) {
      const age = time - born[i];
      if (age >= 6 || age < 0) continue;
      scale.setScalar(1 - T.MathUtils.smoothstep(age, 3.8, 6));
      trail.setMatrixAt(trail.count++, scratch.copy(stamps[i]).scale(scale));
    }
    trail.instanceMatrix.needsUpdate = true;
  };
}

export function makeFrost(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  radius: number,
) {
  let seed = 0x94acb1;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const moon = new T.DirectionalLight(0xb9d8ff, 2.96);
  moon.position.set(-32, 39, -44);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const fill = new T.DirectionalLight(0xffc798, 1.04);
  fill.position.set(1, 1, 1);

  scene.fog = new T.FogExp2(0x354e81, 0.0048);
  const fog = scene.fog;
  const dusk = fog.color.clone();
  const mist = new T.Color().setRGB(0.099, 0.17, 0.286);
  const follow = landscapeLight(moon, radius, fog, 0.34);
  scene.add(
    moon,
    moon.target,
    fill,
    new T.HemisphereLight(0xabceff, 0xd4e1ff, 1.21),
  );

  const loader = new SceneTextures().setPath("/royale/frost/");
  const weather = bakeWinterLight(radius);
  const valley = new SceneTextures().setPath("/royale/valley/");
  const sky = winterSky(scene, loader, valley, random, weather, radius);
  const clock = sky.polarTime;
  const ground = addSnowfield(scene, radius, loader, sky, weather);
  const forest = growForest(scene, groves(2), valley, random, clock, ground);
  village(scene, radius, random, clock);
  const lift = cableway(scene, radius);
  const step = tracks(scene);

  return {
    update(time: number, _dt: number, focus: T.Vector3) {
      follow(focus);
      fog.color.lerpColors(dusk, mist, T.MathUtils.smoothstep(focus.y, 6, 72));
      clock.value = time;
      ground.update(focus);
      forest(focus);
      lift(time);
      step(time, focus);
    },
  };
}
