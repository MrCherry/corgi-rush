import { SceneTextures } from "./scene-textures";
import * as T from "three";
import { panoramaGLSL } from "./panorama";
import { waterGLSL } from "./water";
import { elevationGLSL, groundMap } from "./height-map";
import type { Patch } from "./regions";

// Both layers use world-space coordinates, so moving the camera changes
// refraction and reflected light without dragging the lake bed around.
const common = `
  #include <common>
  #include <packing>
  #include <bsdfs>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>

  uniform sampler2D substrate, grain;
  uniform float time;
  varying vec3 world;
  varying vec2 local;

  vec2 seed(vec2 p) {
    vec3 n=fract(p.xyx*vec3(.1031,.103,.0973));
    n+=dot(n,n.yzx+33.33);
    return fract((n.xx+n.yz)*n.zy);
  }
  float noiseAt(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    vec2 u=f*f*(3.-2.*f);
    return mix(mix(seed(i).x,seed(i+vec2(1.,0.)).x,u.x),
               mix(seed(i+vec2(0.,1.)).x,seed(i+vec2(1.)).x,u.x),u.y);
  }

  // Difference in distance from the closest and second closest sites.
  // Warp the sampling coordinates to bend the lines into connected filaments.
  float filaments(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    vec2 nearest=vec2(8.);
    for(int y=-1;y<=1;y++){
      for(int x=-1;x<=1;x++){
        vec2 cell=vec2(float(x),float(y));
        vec2 d=cell+.1+seed(i+cell)*.8-f;
        float ds=dot(d,d);
        nearest=vec2(min(nearest.x,ds),min(nearest.y,max(nearest.x,ds)));
      }
    }
    return sqrt(nearest.y)-sqrt(nearest.x);
  }
`;

const tide = `
  ${panoramaGLSL}
  ${waterGLSL}
  uniform sampler2D sky;
  vec3 water(vec2 p,vec3 eye,vec3 up,float shore,float shadow){
    vec2 wave=vec2(.045*sin(14.*p.x+time*2.),.045*cos(7.*p.y-time*3.));
    wave+=.049*sin(p.xy*vec2(3.1,5.6)+p.yx*vec2(-2.2,1.3)+time*vec2(1.3,-1.7));
    vec2 chop=texture2D(grain,p*.14+vec2(.016,.039)*time).rg-.5;
    chop+=texture2D(grain,p.yx*.067-vec2(.026,.017)*time).gr-.5;
    float detail=resolveRipples(p);
    vec2 slope=(wave+.55*chop)*detail;
    vec3 normal=normalize(up+vec3(slope.x,0.,slope.y));
    float ndv=clamp(dot(normal,eye),0.,1.);
    float fresnel=.022+.63*pow(1.-ndv,4.);
    vec3 reflected=reflect(-eye,normal);
    vec2 cloudUv=vec2(.712+atan(reflected.x,-reflected.z)*.15915494,.04+.91*max(reflected.y,0.));
    vec3 clouds=samplePanorama(sky,cloudUv,0.);
    vec3 skyLight=mix(vec3(.29,.69,.95),clouds*vec3(.83,1.19,1.5),smoothstep(.0,.33,reflected.y));

    float depth=(.39+.34*noiseAt(.59*p))*smoothstep(.018,.73,shore);
    vec3 path=refract(-eye,normal,.7502);
    float travel=depth/max(.42,-path.y);
    vec2 floorAt=p+path.xz*travel;
    vec2 tex=(floorAt*vec2(1.,-1.)+41.)/3.52;
    vec3 sand=texture2D(substrate,tex).rgb;
    sand*=.85+.22*texture2D(grain,tex).g;

    vec2 q=floorAt*2.39+time*vec2(.097,-.15);
    q+=.32*sin(q.yx*1.29+time*.83)+.115*cos(q*3.03+q.yx-time*1.16);
    float gap=filaments(q);
    float caustic=exp(-gap*14.)+.62*exp(-abs(sin(q.x*1.7+1.6*sin(q.y*1.93+time*.75)))*12.);
    vec3 transmission=exp(-travel*vec3(7.7,1.57,.82));
    vec3 scatter=mix(vec3(.007,.67,.64),vec3(.004,.18,.36),smoothstep(.22,.91,travel));
    vec3 col=mix(scatter,sand*vec3(.6,.81,.82),transmission);
    float submerged=smoothstep(.02,.23,shore);
    col+=vec3(.13,.5,.38)*mix(.22,caustic,detail)*submerged*exp(-travel*.92);
    col*=.47+.53*shadow;
    col=mix(col,skyLight,fresnel*submerged);

    vec3 halfway=normalize(eye+normalize(vec3(-32.,41.,-37.)));
    float alignment=max(0.,dot(normal,halfway));
    float spark=pow(alignment,254.)*2.9+.23*pow(alignment,34.);
    col+=spark*vec3(1.,.96,.79)*shadow*submerged;

    float wash=.048+.011*sin(3.*p.x+2.6*p.y+time*2.2)+.009*sin(p.y*8.-time*2.);
    float foam=1.-smoothstep(.001,.027,abs(shore-wash));
    foam*=smoothstep(.16,.76,noiseAt(p*14.+chop*3.+time*.22));
    float backwash=1.-smoothstep(.0,.013,abs(shore-wash*2.8-.018*sin(p.x*4.+time)));
    col=mix(col,vec3(.86,1.,1.)*(.56+.44*shadow),(.77*foam+.21*backwash)*detail);
    return mix(sand*(.52+.49*shadow),col,smoothstep(.0,.024,shore));
  }
`;

const glacier = `
  vec3 frozen(vec2 p,vec3 eye,vec3 up,float shore,float shadow){
    vec2 uv=(p*vec2(1.,-1.)+72.)/5.2;
    vec2 rough=texture2D(grain,uv).rg-.5;
    vec3 normal=normalize(up+vec3(rough.x,0.,rough.y)*.17);
    vec3 under=refract(-eye,normal,.76);
    vec2 deep=p+under.xz*.245;
    float fog=noiseAt(deep*.83)*.64+.36*noiseAt(deep*2.2);
    vec3 col=mix(vec3(.008,.066,.167),vec3(.081,.45,.6),fog);
    vec2 fracture=p*.82+.073*sin(p.yx*4.3)+.033*noiseAt(p*15.);
    float seam=filaments(fracture);
    float slit=1.-smoothstep(.001,.009+min(.01,fwidth(seam)),seam);
    float strength=smoothstep(.3,.72,noiseAt(p*.62+1.));
    col*=1.-.39*strength*exp(-seam*22.);
    col+=vec3(.32,.68,.85)*strength*slit;
    float vein=filaments(deep*1.53+.062*sin(deep.yx*6.4)+.034*rough);
    col+=vec3(.11,.38,.53)*exp(-vein*39.)*smoothstep(.43,.88,fog);
    vec2 cell=deep*9.;
    vec2 air=seed(floor(cell));
    float bubble=length(fract(cell)-.24-air*.5);
    col+=vec3(.31,.53,.59)*(1.-smoothstep(.017,.106,bubble))*smoothstep(.73,.96,air.y);

    vec3 reflected=reflect(-eye,normal);
    float aurora=.5+.5*sin(reflected.x*7.+reflected.z*3.+time*.135);
    float gloss=.065+.51*pow(1.-clamp(dot(eye,normal),0.,1.),4.);
    col=mix(col,mix(vec3(.23,.18,.64),vec3(.06,.68,.71),aurora),gloss);
    vec3 halfMoon=normalize(eye+normalize(vec3(-32.,39.,-44.)));
    col+=vec3(.57,.71,.85)*pow(max(0.,dot(normal,halfMoon)),135.);
    float crust=shore+.1*(noiseAt(p*2.4)-.5)+.043*(noiseAt(p*13.)-.5)+rough.x*.09;
    float frost=1.-smoothstep(.035,.21,crust);
    vec3 snow=texture2D(substrate,uv).rgb*vec3(.39,.65,.95)*(.94+rough.g);
    col=mix(col,snow,frost);
    col+=vec3(.35,.68,.7)*(1.-smoothstep(.0,.012,abs(crust-.1)));
    return col*(.52+.48*shadow);
  }
`;

export function makePools(scene: T.Scene, region: number) {
  const disc = new T.PlaneGeometry(2, 2, 40, 40).rotateX(-Math.PI / 2);
  const ice = region === 2;
  const loader = new SceneTextures().setPath(
    ice ? "/royale/frost/" : "/royale/beach/",
  );
  function tiled(file: string, srgb = true) {
    const map = loader.load(file);
    if (srgb) map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  }
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      terrainHeights: { value: groundMap(region) },
      time,
      substrate: { value: tiled(ice ? "snow.webp" : "sand.webp") },
      grain: { value: tiled(ice ? "snow-n.webp" : "grain.webp", false) },
      sky: { value: ice ? null : tiled("sky.webp") },
    },
    vertexShader: `
    #include <common>
    #include <shadowmap_pars_vertex>
    ${elevationGLSL}
    varying vec3 world;
    varying vec2 local;
    void main(){
      vec4 worldPosition=modelMatrix*vec4(position,1.);
      worldPosition.y+=elevationAt(${region},worldPosition.xz)+.015;
      world=worldPosition.xyz;
      local=position.xz;
      vec3 transformedNormal=normalMatrix*normal;
      #include <shadowmap_vertex>
      gl_Position=projectionMatrix*viewMatrix*worldPosition;
    }`,
    fragmentShader: `
    ${common}
    ${ice ? glacier : tide}
    void main(){
      vec2 p=world.xz;
      vec3 eye=normalize(cameraPosition-world);
      vec3 up=normalize(cross(dFdx(world),dFdy(world)));
      float shore=.982-length(local)+.062*(noiseAt(p*1.63)-.5)+.022*(noiseAt(p*8.6)-.5);
      if(shore<=0.)discard;
      vec3 color=${ice ? "frozen" : "water"}(p,eye,up,shore,getShadowMask());
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const pools = Array.from({ length: 6 }, (_, i) => {
    const mesh = new T.Mesh(disc, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
    mesh.position.y = 0.019 + 0.001 * i;
    return mesh;
  });
  return (elapsed: number, patches: Patch[]) => {
    time.value = elapsed;
    for (const [i, p] of patches.entries()) {
      pools[i].position.x = p.x;
      pools[i].position.z = p.z;
      pools[i].scale.setScalar(p.r);
    }
  };
}
