import { SceneTextures } from "./scene-textures";
import { distanceToWash } from "./mesa/wash";
import { footpaths } from "./valley/paths";
import { groves } from "./groves";
import { plantDesert } from "./mesa/vegetation";
import { panoramaGLSL } from "./panorama";
import * as T from "three";
import { elevationAt } from "./ground";
import { elevationGLSL, groundMap } from "./height-map";
import {
  tiledFloor,
  terrainBlendEnd,
  terrainGrid,
  landscapeLight,
} from "./valley/terrain";
import { canyon } from "./mesa/canyon";
import { ranch } from "./mesa/ranch";

function sunset(scene: T.Scene, loader: T.TextureLoader) {
  const sky = loader.load("sundown.webp");
  sky.wrapS = T.RepeatWrapping;
  sky.colorSpace = T.SRGBColorSpace;
  const clock = { value: 0 };
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 32, 14),
    new T.ShaderMaterial({
      uniforms: { sky: { value: sky }, clock },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=p.xyww;
      }
    `,
      fragmentShader: `
      ${panoramaGLSL}
      varying vec3 ray;
      uniform sampler2D sky;
      uniform float clock;
      void main(){
        vec3 d=normalize(ray);
        float az=atan(d.x,-d.z);
        float h=asin(clamp(d.y,-1.,1.));
        vec2 st=vec2(.644+.15915494*az+.003*sin(clock*.018),max(.01,atan(1.81*d.y,length(d.xz))*.63661977));
        vec3 clouds=samplePanorama(sky,st,0.);
        float falloff=1.-smoothstep(-.012,.35,h);
        vec3 color=clouds*mix(vec3(.76,.91,1.31),vec3(1.36,.71,.72),falloff);
        color+=vec3(.27,.076,.044)*falloff;
        color=mix(vec3(.89,.38,.16),color,smoothstep(-.01,.094,h));
        vec2 offset=vec2(az+.276,h-.103);
        float r=length(offset);
        float theta=atan(offset.y,offset.x);
        float spoke=pow(abs(cos(theta*4.+.31)),32.);
        color+=vec3(1.,.51,.116)*(.65*exp(-r*4.)+.91*exp(-r*23.));
        color+=vec3(1.,.79,.32)*spoke*3.4*exp(-r*19.);
        color+=vec3(5.,4.4,2.1)*(1.-smoothstep(.021,.023,r));
        color=mix(vec3(.8,.335,.245),color,smoothstep(-.064,.0,h));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 99;
  scene.add(dome);
  return clock;
}

function makeGround(radius: number, half: number) {
  const land = terrainGrid(radius, half);
  const position = land.attributes.position;
  const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3);

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i),
      r = Math.hypot(x, z);
    const dunes = T.MathUtils.smoothstep(r, radius + 6, radius + 25);
    const y =
      elevationAt(3, x, z) +
      dunes *
        (1.34 +
          0.87 * Math.sin(0.28 * x + 0.16 * z) +
          0.61 * Math.cos(0.18 * x - 0.27 * z));
    position.setY(i, y);

    const light =
      0.95 +
      0.105 * Math.sin(0.104 * x + 0.079 * z + Math.sin(0.14 * z)) +
      0.055 * Math.cos(0.27 * z - 0.113 * x) -
      0.29 * dunes;
    const wash = 1 - T.MathUtils.smoothstep(distanceToWash(x, z), 1, 11);
    const bluff = T.MathUtils.smoothstep(y, 2, 9);
    colors.setXYZ(i, light, wash, bluff);
  }

  land.setAttribute("color", colors);
  land.computeVertexNormals();
  return land;
}

function createDesert(
  radius: number,
  load: (file: string, srgb?: boolean) => T.Texture,
  viewer: { value: T.Vector3 },
  levels: ((focus: T.Vector3) => void)[],
) {
  const half = radius + 44;
  const land = makeGround(radius, half);
  const paths = footpaths(3);
  const map = load("dry_ground_01");
  const normalMap = load("dry_ground_01-n", false);
  for (const tex of [map, normalMap]) {
    tex.repeat.setScalar((half * 2) / 5.6);
    tex.anisotropy = 8;
  }

  const material = new T.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new T.Vector2(0.48, 0.48),
    vertexColors: true,
    roughness: 0.97,
  });
  const sand = load("red_sand");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sand = { value: sand };
    shader.uniforms.viewer = viewer;
    shader.uniforms.trails = { value: paths.map };

    shader.vertexShader =
      `uniform vec3 viewer;
       attribute vec3 far_position,far_normal,far_color;
       varying vec3 canyonPoint;
      ` +
      shader.vertexShader
        .replace(
          "#include <uv_vertex>",
          `float morph=smoothstep(42.,${terrainBlendEnd}.,distance(viewer,far_position));
         canyonPoint=mix(position,far_position,morph);
         vec2 terrainUV=.5+canyonPoint.xz*vec2(1.,-1.)/${2 * half}.;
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
        .replace("#include <begin_vertex>", "vec3 transformed=canyonPoint;");

    shader.fragmentShader =
      "varying vec3 canyonPoint; uniform sampler2D sand,trails;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      vec2 p=vMapUv;
      vec2 wind=texture2D(sand,p.yx*.124).rg;
      vec2 grain=texture2D(map,p.yx*1.72).rg-vec2(.21);
      vec3 trail=texture2D(trails,(canyonPoint.xz+grain*.78)/${paths.span}.+.5).rgb;
      float wash=smoothstep(.27,.88,vColor.g+1.9*(wind.x-.196)+grain.x*.83);
      float drift=smoothstep(.13,.241,wind.x+grain.y*.15+.045*wash-.042*vColor.b);
      vec3 dust=texture2D(sand,p*.64).rgb;
      vec3 clay=diffuseColor.rgb*mix(vec3(1.12,.76,.62),vec3(1.26,.55,.31),vColor.b);
      vec3 soil=mix(clay,dust*vec3(1.93,2.1,1.94),drift);
      soil=mix(soil,clay*vec3(1.48,1.85,2.4),wash);
      soil*=vColor.r*clamp(.77+2.03*wind.y,.7,1.21);

      float edge=smoothstep(.018,.53,trail.r);
      float rut=1.-smoothstep(.035,.22,abs(trail.r-.55));
      vec3 road=mix(dust*vec3(2.45,3.26,2.47),diffuseColor.rgb*vec3(1.72,1.41,1.12),.41);
      soil=mix(soil,road*(1.-.32*rut),edge);
      float baked=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vec2 edgeUV=abs(vDirectionalShadowCoord[0].xy-.5);
        baked=smoothstep(.34,.495,max(edgeUV.x,edgeUV.y));
      #endif
      diffuseColor.rgb=soil*(1.-.36*trail.g)*(1.-.51*trail.b*baked);
    `,
      );
  };

  const floor = new T.Mesh(land, material);
  floor.receiveShadow = true;
  return tiledFloor(floor, 8, levels);
}

// Windblown sand stays low on the trail. Farther away, clusters of grit
// spiral up from the canyon floor in the afternoon heat.
function dust(
  scene: T.Scene,
  radius: number,
  random: () => number,
  clock: { value: number },
) {
  const air = new T.BufferGeometry();
  const motes = new T.BufferAttribute(new Float32Array(4880 * 3), 3);
  for (let i = 0; i < motes.count; i++)
    motes.setXYZ(i, random() * 2 - 1, random(), random() * 2 - 1);
  air.setAttribute("position", motes);

  const sand = new T.Points(
    air,
    new T.ShaderMaterial({
      uniforms: {
        radius: { value: radius },
        clock,
        terrainHeights: { value: groundMap(3) },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      ${elevationGLSL}
      uniform float radius,clock;
      varying vec3 tint;
      varying float strength;
      void main(){
        vec3 p=position;
        float size;
        float phase=position.z*19.;
        if(gl_VertexID<144){
          float i=floor(float(gl_VertexID)/48.);
          float a=i*2.094+.67+.28*sin(clock*.167+phase*.001);
          float t=fract(position.y+clock*.18);
          float spin=clock*3.4+phase+t*4.;
          p.xz=vec2(sin(a),-cos(a))*(radius+9.);
          p.xz+=vec2(cos(spin),sin(spin))*(.31+t*.91)+vec2(t*t*2.64,.52*t);
          p.y=t*6.2;
          size=1500.+t*2300.;
          strength=.14*(1.-t);
        }else{
          p.xz=mod(p.xz*radius+vec2(clock*(2.+.22*sin(phase)),.19*clock)+radius,2.*radius)-radius;
          p.y=.12+position.y*position.y*.91;
          size=gl_VertexID<2030?1200.:66.;
          strength=(gl_VertexID<2030?.073:.42)*(1.-smoothstep(radius-4.,radius,length(p.xz)));
        }
        p.y+=elevationAt(3,p.xz);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(size/-mv.z,1.,128.);
        float glow=pow(max(0.,dot(normalize(p-cameraPosition),normalize(vec3(-.28,.11,-1.)))),4.);
        tint=mix(vec3(.64,.27,.12),vec3(1.78,.92,.4),glow);
        strength*=smoothstep(2.,6.,-mv.z);
      }`,
      fragmentShader: `
      varying vec3 tint;
      varying float strength;
      void main(){
        vec2 st=gl_PointCoord-.5;
        st.y+=.038*sin(st.x*14.+st.y*7.);
        float fade=1.-smoothstep(.0,.48,length(st));
        gl_FragColor=vec4(tint,fade*strength);
        #include <colorspace_fragment>
      }`,
    }),
  );

  sand.frustumCulled = false;
  scene.add(sand);
}

export function makeMesa(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  radius: number,
) {
  let seed = 0x9c9781;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const key = new T.DirectionalLight(0xffdb9f, 4.28);
  key.position.set(-25, 37, -61);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const fill = new T.DirectionalLight(0xdcdeff, 1.35);
  fill.position.set(1, 2, 4);
  scene.add(
    key,
    key.target,
    fill,
    new T.HemisphereLight(0xb9dbff, 0xf0ac86, 1.69),
  );
  scene.fog = new T.FogExp2(0xe2a397, 0.00285);
  const follow = landscapeLight(key, radius, scene.fog, 0.32);

  const loader = new SceneTextures().setPath("/royale/mesa/");
  const textures = new Map<string, T.Texture>();
  const load = (file: string, srgb = true) => {
    const saved = textures.get(file);
    if (saved) return saved;
    const map = loader.load(file + ".webp");
    map.wrapS = map.wrapT = T.RepeatWrapping;
    if (srgb) map.colorSpace = T.SRGBColorSpace;
    textures.set(file, map);
    return map;
  };

  const clock = sunset(scene, loader);
  const viewer = { value: new T.Vector3() };
  const levels: ((focus: T.Vector3) => void)[] = [];
  const floor = createDesert(radius, load, viewer, levels);
  const cliffs = canyon(radius, random, load);
  cliffs.name = "Redrock cliffs";
  scene.add(floor, cliffs);
  plantDesert(scene, groves(3), load);
  const animate = ranch(scene, radius, random, load("../valley/botanic"));
  dust(scene, radius, random, clock);

  return {
    update(time: number, _dt: number, focus: T.Vector3) {
      follow(focus);
      clock.value = time;
      viewer.value.copy(focus);
      for (const adjust of levels) adjust(focus);
      animate(time, focus);
    },
  };
}
