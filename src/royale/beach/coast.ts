import { paintPaths } from "../valley/paths";
import * as THREE from "three";
import { elevationAt } from "../ground";

import { terrainGrid } from "../valley/terrain";
import { seaAndSky } from "./ocean";

function beach(loader: THREE.TextureLoader, radius: number) {
  const map = loader.load("sand.webp");
  const normalMap = loader.load("grain.webp");
  map.colorSpace = THREE.SRGBColorSpace;
  const width = radius + 13;
  for (const texture of [map, normalMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(width / 1.76, width / 1.76);
    texture.anisotropy = 8;
  }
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
  paintPaths(1, pos, color);
  geo.computeVertexNormals();
  const sand = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.39, 0.39),
      vertexColors: true,
      roughness: 0.94,
    }),
  );
  const shingle = loader.load("coast_sand_04.webp");
  shingle.wrapS = shingle.wrapT = THREE.RepeatWrapping;
  shingle.colorSpace = THREE.SRGBColorSpace;
  shingle.anisotropy = 4;
  sand.material.onBeforeCompile = (shader) => {
    shader.uniforms.shingle = { value: shingle };
    shader.vertexShader =
      "varying vec3 shorePosition;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      shorePosition=position;`,
      );
    shader.fragmentShader =
      "uniform sampler2D shingle; varying vec3 shorePosition;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
      vec2 p=shorePosition.xz;
      float scatter=.24+.16*sin(.49*p.x+.37*p.y)*cos(.72*p.y)+.22*smoothstep(${radius - 8}.,${radius + 4}.,length(p));
      vec3 gravel=texture2D(shingle,mat2(.31,-.24,.24,.31)*p).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,gravel*vec3(1.86,1.94,1.95),scatter);
      float shade=sin(.22*p.x+.05*p.y)+.72*sin(.18*p.y-.14*p.x);
      diffuseColor.rgb*=mix(vec3(.79,.85,.96),vec3(1.06,1.03,1.),smoothstep(-1.6,.73,shade));`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.24,smoothstep(.04,.21,-shorePosition.y));`,
        );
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
  scene.add(beach(loader, radius));
  return seaAndSky(scene, loader, radius, boats, sun);
}
