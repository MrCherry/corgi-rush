import * as T from "three";
import { panoramaGLSL } from "./panorama";
import { waterGLSL } from "./water";
import { elevationGLSL, groundMap } from "./height-map";
import { Reflector } from "three/addons/objects/Reflector.js";

export const soundGLSL = `
  ${panoramaGLSL}
  uniform sampler2D sky;
  vec3 soundHorizon(vec3 d){
    float a=atan(d.x,-d.z);
    vec2 uv=vec2(.5+(a+.58*sin(a))*.15915494,.465+atan(d.y*1.64,length(d.xz))*.31830989);
    vec3 rgb=samplePanorama(sky,uv,0.);
    float hot=smoothstep(.71,.99,rgb.r);
    rgb*=1.17+hot*.8;
    rgb+=vec3(3.,1.7,.58)*exp(-length((uv-vec2(.145,.535))*vec2(2.,1.))*52.);
    float haze=.31*(1.-smoothstep(.0,.13,abs(d.y)));
    return mix(rgb,vec3(.67,.35,.37),haze);
  }
`;

// Clip the mirrored camera at the waterline. The reflected scene includes
// objects outside the main view, including the sky behind the player.
function makeMirror(
  scene: T.Scene,
  loader: T.TextureLoader,
  radius: number,
  sky: T.Texture,
) {
  const water = new Reflector(new T.PlaneGeometry(1360, 1360), {
    textureWidth: 960,
    textureHeight: 600,
    multisample: 0,
    clipBias: 0.00002,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.085;
  const reflection = water.getRenderTarget().texture;
  reflection.generateMipmaps = true;
  reflection.minFilter = T.LinearMipmapLinearFilter;

  const m = water.material as T.ShaderMaterial;

  const bed = loader.load("/royale/mesa/cliff_side.webp");
  bed.wrapS = bed.wrapT = T.RepeatWrapping;
  bed.anisotropy = 8;
  bed.colorSpace = T.SRGBColorSpace;
  const grain = loader.load("/royale/beach/grain.webp");
  grain.wrapS = grain.wrapT = T.RepeatWrapping;

  const wakes = Array.from({ length: 10 }, () => new T.Vector3(0, 0, -10));
  Object.assign(m.uniforms, {
    terrainHeights: { value: groundMap(4) },
    sky: { value: sky },
    clock: { value: 0 },
    grain: { value: grain },
    bed: { value: bed },
    wakes: { value: wakes },
  });

  m.vertexShader = `
    varying vec4 refl;
    varying vec3 world;
    uniform mat4 textureMatrix;
    void main(){
      world=(modelMatrix*vec4(position,1.)).xyz;
      refl=textureMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`;
  m.fragmentShader = `
    ${elevationGLSL}
    ${soundGLSL}
    ${waterGLSL}
    uniform sampler2D tDiffuse, bed, grain;
    uniform float clock;
    uniform vec3 wakes[10];
    varying vec4 refl;
    varying vec3 world;
    void main(){
      vec3 view=cameraPosition-world;
      float farFade=smoothstep(9.,96.,length(view));
      view=normalize(view);
      vec2 p=world.xz;
      float detail=min(resolveRipples(p),1.-farFade);
      float t=clock;
      vec2 tilt=vec2(.0);
      float froth=0.;
      for(int i=0;i<10;i++){
        vec2 delta=p-wakes[i].xy;
        float age=t-wakes[i].z;
        float r=length(delta);
        float front=r-age*1.72;
        float amp=detail*(1.-smoothstep(.0,.32,abs(front+.1)))*(1.-smoothstep(.1,1.1,age));
        tilt+=amp*delta/max(.03,r)*sin(front*31.)*.13;
        froth+=amp*pow(max(0.,cos(front*31.)),6.)*.29;
      }
      vec2 drift=vec2(.045,-.024)*t;
      vec2 currents=texture2D(grain,p*.014+drift*.08).rg;
      vec2 cap=texture2D(grain,p*.125+drift).rg+texture2D(grain,p.yx*.067-drift).rg-1.;
      vec2 ripple=vec2(sin(dot(p,vec2(4.,2.))+t*1.7),sin(dot(p,vec2(1.,11.))+t*2.7));
      ripple+=vec2(cos(dot(p,vec2(-7.,9.))+t*2.),cos(p.y*18.-t*3.+cos(p.x*4.)));
      tilt+=mix((currents-.5)*.021,cap*.051+ripple*.013,detail);
      vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
      vec2 uv=refl.xy/refl.w;
      vec2 offset=tilt*vec2(.23,.41);
      vec3 reflection=textureLod(tDiffuse,clamp(uv+offset,.001,.999),1.6*(1.-detail)).rgb;
      float ndv=clamp(dot(view,n),0.,1.);
      float fresnel=.155+.845*pow(1.-ndv,3.8);
      vec3 refractRay=refract(-view,n,.748);
      vec2 gravel=p+.31*refractRay.xz;
      vec3 stones=texture2D(bed,gravel*.5,4.*(1.-detail)).rgb;
      float d=distance(world.xz,cameraPosition.xz);
      float caustic=mix(.3,pow(max(0.,1.-abs(cap.r+cap.g+ripple.y*.23)),6.),detail);
      vec3 deep=vec3(.012,.065,.09)+vec3(.27,.58,.7)*stones*(.66+.48*caustic);
      float shine=pow(max(0.,dot(normalize(view+normalize(vec3(-1.,.112,-.04))),n)),2800.);
      float basin=smoothstep(${radius + 2}.,${radius + 55}.,length(p));
      deep=mix(deep,vec3(.012,.065,.09)+vec3(.03,.13,.115)*currents.x,basin*.87);
      float depth=max(.0,world.y-elevationAt(4,p));
      float shore=1.-smoothstep(.0,.08,depth+.012*ripple.y*detail);
      deep=mix(deep,stones*vec3(.93,1.13,1.15),shore);
      deep+=vec3(.08,.14,.12)*shore*caustic;
      vec3 color=mix(deep,reflection,clamp(fresnel+farFade*.25,0.,1.)*(1.-.7*shore));
      color+=shine*vec3(3.,1.8,.73)+froth*vec3(.64,.74,1.);
      float horizon=smoothstep(${radius + 34}.,${radius + 278}.,d);
      color=mix(color,soundHorizon(-view),horizon);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  scene.add(water);

  let current = 0,
    last = -1;
  const at = new T.Vector3(99, 99, 99);
  function update(time: number, feet: T.Vector3) {
    m.uniforms.clock.value = time;
    const moving = feet.distanceToSquared(at) > 0.2;
    if (time - last > (moving ? 0.077 : 0.82) && feet.y < 0.14) {
      current = (current + 1) % wakes.length;
      last = time;
      at.copy(feet);
      wakes[current].set(feet.x + (current % 2 ? 0.18 : -0.18), feet.z, time);
    }
  }
  return { water, update };
}

export function lake(
  scene: T.Scene,
  loader: T.TextureLoader,
  radius: number,
  sky: T.Texture,
  reflections = true,
) {
  const clock = { value: 0 };
  const surface = new T.Mesh(
    new T.PlaneGeometry(1360, 1360),
    new T.ShaderMaterial({
      uniforms: { clock },
      vertexShader: `
        varying vec3 world;
        void main() {
          world = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        }`,
      fragmentShader: `
        uniform float clock;
        varying vec3 world;
        void main() {
          vec3 view = cameraPosition - world;
          float ripple = sin(world.z * 5. + sin(world.x * 2. + clock) + clock * 1.4);
          float drift = ripple * (1. - smoothstep(4., 25., length(view)));
          float glare = 1. - clamp(normalize(view).y + .04 * drift, 0., 1.);
          vec3 lake = mix(vec3(.032,.21,.23), vec3(.67,.35,.37), glare * glare);
          gl_FragColor = vec4(lake + .018 * drift, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = 0.085;
  scene.add(surface);

  let mirror: ReturnType<typeof makeMirror> | undefined;
  function setReflections(enabled: boolean) {
    surface.visible = !enabled;
    if (enabled) mirror ??= makeMirror(scene, loader, radius, sky);
    if (!mirror) return;
    if (!enabled && mirror.water.visible)
      mirror.water.getRenderTarget().dispose();
    mirror.water.visible = enabled;
  }
  setReflections(reflections);
  return {
    setReflections,
    update(time: number, feet: T.Vector3) {
      if (surface.visible) clock.value = time;
      else mirror?.update(time, feet);
    },
  };
}
