import { SceneTextures } from "../scene-textures";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { grass, sedges } from "../valley/meadow";
import { footpaths } from "../valley/paths";
import { terrainBlendEnd, terrainGrid, tiledFloor } from "../valley/terrain";
import { measureBeach, seaAndSky } from "./ocean";

function sampleGarden(x: number, z: number, y: number, inland: number) {
  const dunes =
    0.51 * Math.sin(0.071 * x + 0.034 * z + Math.sin(0.09 * z)) +
    0.34 * Math.cos(0.14 * z - 0.043 * x) +
    0.15 * Math.cos(0.27 * x - 0.11 * z);
  const shore = THREE.MathUtils.smoothstep(inland + 8 * dunes, 6, 33);
  return shore * THREE.MathUtils.clamp(0.69 + dunes * 0.45 + 0.031 * y, 0, 1);
}

function shapeShore(radius: number, width: number) {
  const geo = terrainGrid(radius, width, false);
  const pos = geo.getAttribute("position");
  const color = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const side = 2 * radius + 3;
  const samples = new Uint16Array(side * side * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const inland = radius - Math.hypot(x, z);
    const outer = inland < 0 ? Math.max(0, -inland - measureBeach(x, z)) : 0;
    const ripple =
      0.53 * Math.sin(0.63 * x + 0.26 * z) +
      0.27 * Math.cos(0.21 * x - 0.33 * z) +
      0.18 * Math.cos(2.1 * x - 0.41 * z);
    const elevation = elevationAt(1, x, z);
    pos.setXYZ(i, x, elevation - outer * (0.122 + 0.024 * ripple), z);

    const growth = sampleGarden(x, z, elevation, inland);
    const light = 0.96 + 0.077 * ripple + 0.054 * Math.sin(0.47 * z - 0.13 * x);
    const dry = THREE.MathUtils.smoothstep(inland, 1, 23);
    color.setXYZ(i, light, growth, dry);
    if (Math.max(Math.abs(x), Math.abs(z)) > radius + 1) continue;
    const slot = ((z + radius + 1) * side + x + radius + 1) * 2;
    samples[slot] = THREE.DataUtils.toHalfFloat(elevation);
    samples[slot + 1] = THREE.DataUtils.toHalfFloat(growth);
  }

  geo.setAttribute("color", color);
  geo.computeVertexNormals();
  const field = new THREE.DataTexture(
    samples,
    side,
    side,
    THREE.RGFormat,
    THREE.HalfFloatType,
  );
  field.magFilter = field.minFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  return { geo, field };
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

function shadeDunes(shader: THREE.WebGLProgramParametersWithUniforms) {
  const paths = footpaths(1);
  shader.uniforms.trails = { value: paths.map };
  shader.fragmentShader =
    "uniform sampler2D shingle, lawn, trails, blades; varying vec3 shorePosition;\n" +
    shader.fragmentShader
      .replace("#include <color_fragment>", "")
      .replace(
        "#include <map_fragment>",
        `vec2 p=shorePosition.xz;
         vec3 sand=texture2D(map,vMapUv).rgb;
         vec3 gravel=texture2D(shingle,mat2(.31,-.24,.24,.31)*p).rgb;
         vec3 green=texture2D(lawn,vMapUv).rgb;
         vec3 tuft=texture2D(lawn,mat2(.13,-.17,.17,.13)*p).rgb;
         float cover=texture2D(lawn,mat2(.012,-.018,.018,.012)*p).g;
         vec3 path=texture2D(trails,.5+(p+green.rb-tuft.rb)/${paths.span}.).rgb;
         float growth=vColor.g;
         float edge=green.g+tuft.g-.32-gravel.g*.62;
         float track=smoothstep(.04,.79,path.r-(1.-path.r)*edge*.52);
         float turf=smoothstep(.17,.55,growth+edge*.38)*(1.-track);
         float shade=sin(.087*p.x+.063*p.y)+.68*sin(.12*p.y-.14*p.x);
         vec3 lawnTint=mix(vec3(1.67,1.26,.94),vec3(.69,1.04,1.23),growth);
         vec3 grass=mix(green,tuft,.34)*lawnTint*clamp(.72+cover*1.45,.78,1.33);
         float weathering=.12+.08*sin(.49*p.x+.37*p.y)*cos(.72*p.y);
         vec3 dune=mix(sand*vec3(1.29,1.37,1.52),gravel*2.7,weathering);
         vec3 paving=mix(sand*vec3(.87,.75,.66),gravel*vec3(2.24,1.62,1.29),.43);
         vec3 ground=mix(mix(dune,paving,track),grass,turf);
         float wet=smoothstep(.01,.29,-shorePosition.y);
         ground*=mix(vec3(1.),vec3(.51,.58,.68),wet);
         ground*=1.-path.g*(.22+.23*vColor.b)*(1.-.75*track);
         ground*=mix(vec3(.74,.82,.95),vec3(1.08,1.06,1.),smoothstep(-1.6,.68,shade));
         float baked=1.;
         #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
           vec2 shadowEdge=abs(vDirectionalShadowCoord[0].xy-.5);
           baked=smoothstep(.34,.495,max(shadowEdge.x,shadowEdge.y));
         #endif
         diffuseColor.rgb*=ground*vColor.r*(1.-.51*path.b*baked);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        THREE.ShaderChunk.normal_fragment_maps.replace(
          "texture2D( normalMap, vNormalMapUv ).xyz",
          "mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(blades,vNormalMapUv).xyz,turf)",
        ),
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
         roughnessFactor=mix(roughnessFactor,.24,wet);`,
      );
}

function makeSand(
  loader: THREE.TextureLoader,
  radius: number,
  viewer: THREE.Vector3,
) {
  const width = radius + 36;
  const map = loader.load("sand.webp");
  const normalMap = loader.load("grain.webp");
  const shingle = loader.load("coast_sand_04.webp");
  const fields = new SceneTextures().setPath("/royale/valley/");
  const lawn = fields.load("grass.webp");
  const blades = fields.load("blades.webp");
  for (const texture of [map, normalMap, shingle, lawn, blades]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar(width / 1.76);
    texture.anisotropy = 4;
    if (texture !== normalMap && texture !== blades)
      texture.colorSpace = THREE.SRGBColorSpace;
  }

  const { geo, field } = shapeShore(radius, width);
  const sand = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.33, 0.33),
      vertexColors: true,
      roughness: 0.94,
    }),
  );

  sand.material.onBeforeCompile = (shader) => {
    shader.uniforms.shingle = { value: shingle };
    shader.uniforms.lawn = { value: lawn };
    shader.uniforms.blades = { value: blades };
    shader.uniforms.viewer = { value: viewer };
    blendSand(shader, width);
    shadeDunes(shader);
  };
  sand.material.addEventListener("dispose", () => {
    for (const texture of [shingle, lawn, blades, field]) texture.dispose();
  });
  sand.receiveShadow = true;
  return { sand, field };
}

export function makeCoast(
  scene: THREE.Scene,
  radius: number,
  boats: THREE.Vector3[],
  sun: THREE.Vector3,
  random: () => number,
) {
  const loader = new SceneTextures().setPath("/royale/beach/");
  const levels: ((focus: THREE.Vector3) => void)[] = [];
  const viewer = new THREE.Vector3();
  const { sand, field } = makeSand(loader, radius, viewer);
  const terrain = tiledFloor(sand, 8, levels);
  terrain.name = "Bay shore";

  const sea = seaAndSky(scene, loader, radius, boats, sun);
  const clover = grass(random, sea, 1, field);
  const atlas = new SceneTextures().load("/royale/valley/botanic.webp");
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  const blooms = sedges(random, atlas, field, sea, clover.player, 1);
  scene.add(terrain, clover.mesh, blooms);

  return (time: number, focus: THREE.Vector3) => {
    sea.value = time;
    clover.mesh.visible = focus.y < 34;
    blooms.visible = focus.y < 58;
    clover.player.value.set(focus.x, focus.z);
    viewer.copy(focus);
    for (const update of levels) update(focus);
  };
}
