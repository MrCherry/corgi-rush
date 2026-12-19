import { SceneTextures } from "../scene-textures";
import * as T from "three";
import { elevationAt } from "../ground";
import { footpaths } from "../valley/paths";
import { terrainGrid, terrainBlendEnd, tiledFloor } from "../valley/terrain";
import { grass, sedges } from "../valley/meadow";

const { smoothstep } = T.MathUtils;

function shapeBanks(radius: number) {
  const land = terrainGrid(radius, radius + 12, false);
  const pos = land.attributes.position;
  const colors = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);

  const width = 2 * radius + 3;
  const samples = new Uint16Array(width * width * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const d = Math.hypot(x, z) - radius;
    const y = elevationAt(4, x, z) - smoothstep(d, 4, 20) * 4;
    pos.setY(i, y);

    const growth =
      0.5 +
      0.26 * Math.sin(x * 0.34 + z * 0.21 + Math.cos(z * 0.38)) +
      0.18 * Math.sin(x * 0.54 - z * 0.62) +
      0.06 * Math.cos(z * 1.36);
    if (Math.max(Math.abs(x), Math.abs(z)) <= radius + 1) {
      const slot = 2 * ((z + radius + 1) * width + x + radius + 1);
      samples[slot] = T.DataUtils.toHalfFloat(y);
      samples[slot + 1] = T.DataUtils.toHalfFloat(
        growth * smoothstep(y, 0.12, 0.27),
      );
    }

    const field =
      0.48 +
      0.24 * Math.sin(x * 0.13 + Math.cos(z * 0.16)) +
      0.19 * Math.cos(x * 0.072 + z * 0.084);
    const dry = smoothstep(field + 0.46 * growth + 0.018 * y, 0.4, 1.16);
    colors.setXYZ(
      i,
      0.62 + 1.03 * dry,
      1.08 + 0.33 * growth,
      2.43 - 1.56 * dry,
    );
  }

  land.setAttribute("color", colors);
  land.computeVertexNormals();

  const heights = new T.DataTexture(
    samples,
    width,
    width,
    T.RGFormat,
    T.HalfFloatType,
  );
  heights.minFilter = heights.magFilter = T.LinearFilter;
  heights.needsUpdate = true;
  return { land, heights };
}

function makeBankMaterial(loader: T.TextureLoader, viewer: T.Vector3) {
  const ground = loader.load("grass.webp");
  const blades = loader.load("blades.webp");
  const soil = loader.load("forest_ground_05-diff.webp");
  const stone = loader.load("rock_boulder_cracked.webp");
  ground.colorSpace = soil.colorSpace = stone.colorSpace = T.SRGBColorSpace;
  for (const map of [ground, blades, soil, stone]) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
  }

  const material = new T.MeshStandardMaterial({
    map: ground,
    normalMap: blades,
    normalScale: new T.Vector2(0.39, 0.39),
    vertexColors: true,
    roughness: 0.89,
  });

  const trails = footpaths(4);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      trails: { value: trails.map },
      soil: { value: soil },
      granite: { value: stone },
      viewer: { value: viewer },
    });

    shader.vertexShader =
      `
      varying vec3 bank;
      uniform vec3 viewer;
      attribute vec3 far_position,far_normal,far_color;
    ` +
      shader.vertexShader
        .replace(
          "#include <uv_vertex>",
          `
        float morph=smoothstep(42.,${terrainBlendEnd}.,distance(viewer,far_position));
        bank=mix(position,far_position,morph);
        vMapUv=vNormalMapUv=bank.xz*vec2(.31,-.31);`,
        )
        .replace(
          "#include <color_vertex>",
          "vColor=mix(color,far_color,morph);",
        )
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal=mix(normal,far_normal,morph);",
        )
        .replace("#include <begin_vertex>", "vec3 transformed=bank;");

    shader.fragmentShader =
      `
      varying vec3 bank;
      uniform sampler2D trails,soil,granite;
    ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
        vec3 meadow=texture2D(map,vMapUv).rgb;
        vec3 dirt=texture2D(soil,vMapUv*1.41).rgb;
        vec3 rock=texture2D(granite,vMapUv*1.23).rgb;

        vec3 wear=texture2D(trails,(bank.xz+meadow.rg-dirt.rg)/${trails.span}.+.5).rgb;
        float grassEdge=(meadow.g-.19)*.92+(dirt.r-.1)*1.24;
        float path=smoothstep(.04,.71,wear.r-grassEdge*(1.-wear.r));
        float dry=smoothstep(.087,.21,bank.y-.04*grassEdge);
        float shade=smoothstep(.12,.93,wear.g-.63*grassEdge);
        vec3 pebbles=mix(rock*vec3(.69,.75,.86),dirt*2.08,.46);
        vec3 gravel=mix(pebbles*.61,vec3(3.75,3.54,3.02)*dirt,path);
        float growth=texture2D(map,bank.xz*.019).g;
        vec3 pasture=meadow*vColor*(.71+growth*1.67);
        vec3 garden=mix(pasture,dirt*vec3(1.04,1.42,1.18),shade*.91);
        vec3 surface=mix(gravel,garden,dry*(1.-path));

        float baked=1.;
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          vec2 off=abs(vDirectionalShadowCoord[0].xy-.5);
          baked=smoothstep(.34,.495,max(off.x,off.y));
        #endif
        surface*=1.-wear.b*.51*baked;
        diffuseColor.rgb*=surface;
      `,
        )
        .replace("#include <color_fragment>", "")
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor=mix(.69,.89,dry);",
        );
  };

  material.addEventListener("dispose", () => {
    stone.dispose();
    soil.dispose();
  });
  return material;
}

export function buildBanks(
  scene: T.Scene,
  radius: number,
  botanic: T.Texture,
  random: () => number,
) {
  const loader = new SceneTextures().setPath("/royale/valley/");
  const { land, heights } = shapeBanks(radius);
  const viewer = new T.Vector3();
  const material = makeBankMaterial(loader, viewer);
  material.addEventListener("dispose", () => heights.dispose());
  const bank = new T.Mesh(land, material);
  bank.receiveShadow = true;
  const levels: ((focus: T.Vector3) => void)[] = [];
  const shore = tiledFloor(bank, 8, levels);
  shore.name = "Sound gardens";

  const wind = { value: 0 };
  const field = grass(random, wind, 4, heights);
  const reeds = sedges(random, botanic, heights, wind, field.player, 4);
  field.mesh.frustumCulled = false;
  scene.add(shore, field.mesh, reeds);
  return (time: number, focus: T.Vector3) => {
    wind.value = time;
    viewer.copy(focus);
    for (const level of levels) level(focus);
    field.player.value.set(focus.x, focus.z);
    field.mesh.visible = focus.y < 34;
    reeds.visible = focus.y < 58;
  };
}
