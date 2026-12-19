import * as T from "three";
import { footpaths } from "../valley/paths";
import { terrainBlendEnd } from "../valley/terrain";

export function shadeDust(
  map: T.Texture,
  normalMap: T.Texture,
  rocks: T.Texture,
  focus: T.Vector3,
) {
  const paths = footpaths(5);
  const material = new T.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new T.Vector2(0.74, 0.74),
    vertexColors: true,
    roughness: 0.94,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.trails = { value: paths.map };
    shader.uniforms.basalt = { value: rocks };
    shader.uniforms.viewer = { value: focus };

    shader.vertexShader =
      `
      varying vec3 lunarPosition;
      uniform vec3 viewer;
      attribute vec3 far_position,far_normal,far_color;
    ` +
      shader.vertexShader
        .replace(
          "#include <uv_vertex>",
          `
        float morph=smoothstep(42.,${terrainBlendEnd}.,distance(viewer,far_position));
        lunarPosition=mix(position,far_position,morph);
        vMapUv=lunarPosition.xz*vec2(.242,-.242);
        vNormalMapUv=vMapUv;`,
        )
        .replace(
          "#include <color_vertex>",
          "vColor.xyz=mix(color,far_color,morph);",
        )
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal=mix(normal,far_normal,morph);",
        )
        .replace("#include <begin_vertex>", "vec3 transformed=lunarPosition;");

    shader.fragmentShader =
      `
      varying vec3 lunarPosition;
      uniform sampler2D trails,basalt;
    ` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      vec2 p=lunarPosition.xz;
      vec3 routes=texture2D(trails,p/${paths.span}.+.5).rgb;
      float dust=texture2D(map,vMapUv).g;
      float grain=texture2D(map,mat2(.8,.96,-.96,.8)*vMapUv).g;
      vec2 warp=vec2(sin(.23*p.x+.42*p.y),cos(.36*p.y-.27*p.x));
      vec2 st=p+.63*warp;
      float fragments=texture2D(basalt,st*.28).g;
      float field=texture2D(basalt,mat2(.015,-.008,.008,.015)*st).g;
      float ridge=texture2D(basalt,mat2(.039,.071,-.071,.039)*p).g;
      float worn=smoothstep(.04,.69,routes.r+.28*(dust-grain));
      float tread=1.-smoothstep(.038,.186,abs(routes.r-.71));
      float grit=smoothstep(.07,.37,field*.7+.38*ridge+routes.g*.16-.007*lunarPosition.y);

      float soil=mix(.52*dust+.48*grain,.04+fragments*.52+.21*ridge,.29+.3*grit);
      vec3 regolith=vec3(soil)*mix(vec3(1.16,1.1,1.),vec3(.75,.82,.97),grit);
      vec3 track=vec3(.54,.57,.65)*(.04+.36*dust+.51*grain)*(1.-.38*tread);
      vec3 floorColor=mix(regolith,track,worn);
      float baked=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vec2 edgeUV=abs(vDirectionalShadowCoord[0].xy-.5);
        baked=smoothstep(.34,.495,max(edgeUV.x,edgeUV.y));
      #endif
      diffuseColor.rgb*=floorColor*(1.-routes.g*.28)*(1.-routes.b*.49*baked);
    `,
      );
  };
  return material;
}
