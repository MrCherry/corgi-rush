import { footpaths } from "../valley/paths";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { terrainBlendEnd, terrainGrid, tiledFloor } from "../valley/terrain";
import { seaAndSky } from "./ocean";

function shapeShore(radius: number, width: number) {
  const geo = terrainGrid(radius, width, false);
  const pos = geo.getAttribute("position");
  const color = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const outer = Math.max(0, Math.hypot(x, z) - radius - 5);
    const ripple =
      0.53 * Math.sin(0.63 * x + 0.26 * z) +
      0.27 * Math.cos(0.21 * x - 0.33 * z) +
      0.18 * Math.cos(2.1 * x - 0.41 * z);
    const elevation = elevationAt(1, x, z);
    pos.setXYZ(i, x, elevation - outer * (0.122 + 0.024 * ripple), z);
    const grain =
      0.863 + 0.066 * ripple + 0.049 * Math.sin(0.47 * z - 0.13 * x);
    const dry = grain * (1 - 0.39 * THREE.MathUtils.smoothstep(outer, 0, 2.1));
    color.setXYZ(i, dry, dry * 1.025, dry * 1.13);
  }

  geo.setAttribute("color", color);
  geo.computeVertexNormals();
  return geo;
}

function blendSand(
  shader: THREE.WebGLProgramParametersWithUniforms,
  width: number,
) {
  shader.vertexShader =
    `varying vec3 shorePosition;
     uniform vec3 viewer;
     attribute vec3 far_position,far_normal,far_color;
    ` +
    shader.vertexShader
      .replace(
        "#include <uv_vertex>",
        `float morph=smoothstep(42.,${terrainBlendEnd}.,distance(viewer,far_position));
         shorePosition=mix(position,far_position,morph);
         vec2 terrainUV=.5+shorePosition.xz*vec2(1.,-1.)/${width * 2}.;
         vMapUv=(mapTransform*vec3(terrainUV,1.)).xy;
         vNormalMapUv=(normalMapTransform*vec3(terrainUV,1.)).xy;`,
      )
      .replace(
        "#include <color_vertex>",
        "vColor.xyz=mix(color,far_color,morph);",
      )
      .replace(
        "#include <beginnormal_vertex>",
        "vec3 objectNormal=mix(normal,far_normal,morph);",
      )
      .replace("#include <begin_vertex>", "vec3 transformed=shorePosition;");
}

function shadeDunes(
  shader: THREE.WebGLProgramParametersWithUniforms,
  radius: number,
) {
  const paths = footpaths(1);
  shader.uniforms.trails = { value: paths.map };
  shader.fragmentShader =
    "uniform sampler2D shingle, grass, trails; varying vec3 shorePosition;\n" +
    shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         vec2 p=shorePosition.xz;
         float edge=smoothstep(${radius - 30}.,${radius - 6}.,length(p));
         vec3 gravel=texture2D(shingle,mat2(.31,-.24,.24,.31)*p).rgb;
         float scatter=.24+.16*sin(.49*p.x+.37*p.y)*cos(.72*p.y)+.22*edge;
         diffuseColor.rgb=mix(diffuseColor.rgb,gravel*vec3(1.86,1.94,1.95),scatter);
         float shade=sin(.22*p.x+.05*p.y)+.72*sin(.18*p.y-.14*p.x);
         vec3 blades=texture2D(grass,mat2(.15,-.21,.21,.15)*p).rgb;
         float dune=.61*sin(.064*p.x+.09*p.y)+.31*cos(.187*p.y-.048*p.x)+.33*shade;
         vec3 path=texture2D(trails,.5+(p+blades.rb-.12)/${paths.span}.).rgb;
         float track=smoothstep(.04,.77,path.r);
         float growth=smoothstep(.63,1.56,shorePosition.y*.35+dune+blades.g-.48*gravel.g);
         vec3 turf=blades*mix(vec3(1.32,1.07,.75),vec3(.85,.93,.87),growth);
         diffuseColor.rgb=mix(diffuseColor.rgb,turf,growth*(1.-edge)*(1.-track));
         diffuseColor.rgb*=mix(vec3(.79,.85,.96),vec3(1.06,1.03,1.),smoothstep(-1.6,.73,shade));
         diffuseColor.rgb*=1.-.153*track;
         #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
           vec2 shadowEdge=abs(vDirectionalShadowCoord[0].xy-.5);
           diffuseColor.rgb*=1.-.48*path.b*smoothstep(.34,.495,max(shadowEdge.x,shadowEdge.y));
         #endif
        `,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
         roughnessFactor=mix(roughnessFactor,.24,smoothstep(.04,.21,-shorePosition.y));`,
      );
}

function makeSand(
  loader: THREE.TextureLoader,
  radius: number,
  viewer: THREE.Vector3,
) {
  const width = radius + 13;
  const map = loader.load("sand.webp");
  const normalMap = loader.load("grain.webp");
  const shingle = loader.load("coast_sand_04.webp");
  const grass = new THREE.TextureLoader().load("/royale/valley/grass.webp");
  for (const texture of [map, normalMap, shingle, grass]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar(width / 1.76);
    texture.anisotropy = 4;
    if (texture !== normalMap) texture.colorSpace = THREE.SRGBColorSpace;
  }

  const sand = new THREE.Mesh(
    shapeShore(radius, width),
    new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.39, 0.39),
      vertexColors: true,
      roughness: 0.94,
    }),
  );
  sand.material.onBeforeCompile = (shader) => {
    shader.uniforms.shingle = { value: shingle };
    shader.uniforms.grass = { value: grass };
    shader.uniforms.viewer = { value: viewer };
    blendSand(shader, width);
    shadeDunes(shader, radius);
  };
  sand.receiveShadow = true;
  return sand;
}

export function makeCoast(
  scene: THREE.Scene,
  radius: number,
  boats: THREE.Vector3[],
  sun: THREE.Vector3,
) {
  const loader = new THREE.TextureLoader().setPath("/royale/beach/");
  const levels: ((focus: THREE.Vector3) => void)[] = [];
  const viewer = new THREE.Vector3();
  const terrain = tiledFloor(makeSand(loader, radius, viewer), 8, levels);
  terrain.name = "Bay shore";
  scene.add(terrain);
  const sea = seaAndSky(scene, loader, radius, boats, sun);
  return (time: number, focus: THREE.Vector3) => {
    sea.value = time;
    viewer.copy(focus);
    for (const update of levels) update(focus);
  };
}
