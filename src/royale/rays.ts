import * as T from "three";
import { elevationGLSL, groundMap } from "./height-map";

// Raster primary visibility preserves skinned fur and grass. Trace secondary
// rays against the camera's depth field, including the moving characters.
const vertexShader = `
varying vec2 v;
void main(){
  v=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`;
const trace = `
${elevationGLSL}
varying vec2 v;
uniform sampler2D depth, hdr, sunDepth;
uniform vec3 sunlight, sunward;
uniform mat4 shadowSpace;
uniform float aerial;
uniform vec2 pixel;
uniform mat4 proj, invProj, toWorld;
uniform vec3 pools[6];
uniform int surface;
uniform float time;

vec3 unproject(vec2 uv) {
  vec4 p=invProj*vec4(uv*2.-1.,texture2D(depth,uv).r*2.-1.,1.);
  return p.xyz/p.w;
}
vec3 tangent(vec3 a,vec3 b,vec3 c) {
  vec3 d1=b-a, d2=c-b;
  return abs(d1.z)<abs(d2.z)?d1:d2;
}
float noise(vec2 p) {return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}

// Single scattering in air. Follow the view ray in the key light's
// orthographic shadow projection, including the bridge and moving pack.
vec3 shafts(vec3 p){
  if(aerial==0.)return vec3(0.);
  vec3 dir=normalize(mat3(toWorld)*p);
  float phase=pow(max(0.,dot(dir,sunward)),8.);
  float extent=min(26.,length(p));
  vec3 origin=(shadowSpace*toWorld[3]).xyz;
  vec3 stride=mat3(shadowSpace)*dir*extent/12.;
  vec3 q=origin+stride*noise(gl_FragCoord.xy);
  float visibility=0.;
  for(int i=0;i<12;i++){
    vec4 depthRGBA=texture2D(sunDepth,q.xy);
    float stored=dot(depthRGBA,vec4(.99609375,.003890991,.000015199,.00000006));
    // Outside the projection, sampling the last texel draws long stripes
    // of shadow in the sky. Match the sunlight fade at the atlas edge.
    vec2 edge=abs(q.xy-.5);
    float fade=smoothstep(.34,.495,max(edge.x,edge.y));
    visibility+=mix(step(q.z-.0004,stored),1.,fade);
    q+=stride;
  }
  return sunlight*(visibility/12.)*(.12+phase*1.98)*aerial*(1.-exp(-extent*.052));
}

vec4 ray(vec3 origin,vec3 direction,float stride,int steps) {
  // A positive gap means the ray has passed behind the visible surface.
  float t=stride;
  for(int i=0;i<24;i++){
    if(i>=steps)break;
    vec3 pt=origin+direction*t;
    vec4 clip=proj*vec4(pt,1.);
    vec2 uv=clip.xy/clip.w*.5+.5;
    if(clip.w<.05||min(uv.x,uv.y)<.001||max(uv.x,uv.y)>.999) break;
    float gap=unproject(uv).z-pt.z;
    if(gap>0. && gap<.07+.25*t){
      float border=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
      float hit=smoothstep(.0,.08,border);
      return vec4(min(vec3(2.),texture2D(hdr,uv).rgb),hit/(1.+t*t*.65));
    }
    t+=stride;
    stride*=1.24;
  }
  return vec4(0.);
}
void main() {
  vec3 p=unproject(v);
  vec3 air=shafts(p);
  if(p.z < -32.){gl_FragColor=vec4(air,1.);return;}
  vec2 x=vec2(pixel.x,0.), y=vec2(0.,pixel.y);
  vec3 dx=tangent(unproject(v-x),p,unproject(v+x));
  vec3 dy=tangent(unproject(v-y),p,unproject(v+y));
  vec3 n=normalize(cross(dx,dy)+vec3(0.,0.,1.e-10));
  vec3 u=normalize(cross(n,abs(n.y)<.99?vec3(0.,1.,0.):vec3(1.,0.,0.)));
  vec3 w=cross(n,u);
  vec3 origin=p+n*(.016-.001*p.z);
  float occlusion=0.;
  vec3 light=vec3(0.);
  float phase=noise(gl_FragCoord.xy)*6.2831853;
  for(int i=0;i<BOUNCES;i++){
    float angle=phase+float(i)*(6.2831853/float(BOUNCES));
    vec3 d=normalize(.63*n+cos(angle)*u+sin(angle)*w);
    vec4 hit=ray(origin,d,.045-.002*p.z,7);
    occlusion+=hit.a;
    light+=hit.rgb*hit.a;
  }
  float k=(1.-smoothstep(7.,32.,-p.z))/float(BOUNCES);
  light*=k*.43;
  occlusion*=k*.73;
  // The rays sample the emitter's radiance. A white paw next to a dark
  // trail must not light the trail as brightly as another patch of fur.
  // Bound diffuse bounce by the receiver before adding sky reflections.
  light=min(light,.55*texture2D(hdr,v).rgb);
  vec3 worldPos=(toWorld*vec4(p,1.)).xyz;
  if(surface>0&&worldPos.y<elevationAt(surface,worldPos.xz)+.14) {
    float reflectivity=surface==4?1.-smoothstep(.1,.13,worldPos.y):0.;
    if(surface!=4)for(int i=0;i<6;i++) {
      vec3 pool=pools[i];
      reflectivity=max(reflectivity,1.-smoothstep(.85,1.,distance(worldPos.xz,pool.xy)/pool.z));
    }
    if(reflectivity>.0){
      float wave=surface==2?.007:.045;
      vec3 up=vec3(wave*sin(14.*worldPos.x+time*2.),1.,wave*cos(7.*worldPos.z-time*3.));
      vec3 normalView=normalize(up*mat3(toWorld));
      vec3 mirror=reflect(normalize(p),normalView);
      vec4 hit=ray(p+.018*normalView,mirror,.038,24);
      float blend=reflectivity*(.16+.42*pow(1.-max(0.,dot(-normalize(p),normalView)),3.));
      vec3 sky=surface==2?vec3(.11,.35,.56):vec3(.21,.56,.81);
      if(surface==4){blend*=min(1.,hit.a*4.); light+=hit.rgb*blend;}
      else light+=mix(sky,hit.rgb,min(1.,hit.a*4.))*blend;
      occlusion+=blend;
    }
  }
  gl_FragColor=vec4(light+air,1.-min(.82,occlusion));
}`;

const combine = `
varying vec2 v;
uniform sampler2D hdr, depth, rays;
uniform vec2 pixel;
uniform float night, disco, time, focus;
uniform mat4 invProj;

float distanceAt(vec2 uv){
  vec4 p=invProj*vec4(0.,0.,texture2D(depth,uv).r*2.-1.,1.);
  return -p.z/p.w;
}
void main(){
  float dist=distanceAt(v);
  vec3 base=texture2D(hdr,v).rgb;
  vec4 bounce=texture2D(rays,v)*2.;
  float total=2.;
  vec3 glow=vec3(0.),blur=vec3(0.);
  for(int i=0;i<8;i++){
    float angle=float(i)*2.399963;
    vec2 offset=vec2(cos(angle),sin(angle));
    vec2 sampleUV=v+offset*pixel*2.7;
    float weight=1./(1.+24.*abs(dist-distanceAt(sampleUV)));
    bounce+=texture2D(rays,sampleUV)*weight;
    total+=weight;
    vec3 sampleLight=texture2D(hdr,v+offset*pixel*(3.+1.8*float(i))).rgb;
    glow+=max(vec3(0.),min(sampleLight,vec3(6.))-vec3(.85));
    blur+=texture2D(hdr,v+offset*pixel*(1.1+.65*float(i))).rgb;
  }
  bounce/=total;
  base=mix(base,blur/8.,mix(smoothstep(14.,55.,dist)*.12,smoothstep(5.,10.,dist)*.94,focus));
  vec3 color=base*bounce.w+bounce.rgb+glow*(.013+night*.015);
  color*=mix(vec3(1.055,1.016,.972),vec3(.99,1.,1.04),night);
  color+=disco*vec3(.12,.06,.12)*(.6+.4*sin(vec3(0.,2.,4.)+time*4.+v.x*10.));
  color*=1.035-.5*dot(v-.5,v-.5);
  float luma=dot(color,vec3(.2126,.7152,.0722));
  color*=mix(vec3(.81,.87,.94),vec3(1.055,1.023,1.),smoothstep(.0,.47,luma));
  color=mix(vec3(luma),color,.947);
  color+=.0018*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  gl_FragColor=vec4(max(vec3(0.),color),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Lighting {
  private full = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    type: T.HalfFloatType,
    samples: 4,
  });
  private bounce = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: T.HalfFloatType,
  });
  private surface = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial(),
  );
  private ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private dims = new T.Vector2();
  private density = 0;
  private uniforms = {
    aerial: { value: 0 },
    sunDepth: { value: null as T.Texture | null },
    sunlight: { value: new T.Color() },
    sunward: { value: new T.Vector3() },
    shadowSpace: { value: new T.Matrix4() },
    pixel: { value: new T.Vector2() },
    depth: { value: this.full.depthTexture },
    hdr: { value: this.full.texture },
    rays: { value: this.bounce.texture },
    invProj: { value: new T.Matrix4() },
    proj: { value: new T.Matrix4() },
    toWorld: { value: new T.Matrix4() },
    focus: { value: 0 },
    night: { value: 0 },
    disco: { value: 0 },
    time: { value: 0 },
    surface: { value: 0 },
    terrainHeights: { value: groundMap(0) },
    pools: {
      value: Array.from({ length: 6 }, () => new T.Vector3(500, 500, 1)),
    },
  };
  private shader = (fragmentShader: string, count = 4) =>
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      defines: { BOUNCES: count },
    });
  private high = this.shader(trace);
  private ultra = this.shader(trace, 6);
  private mix = this.shader(combine);
  constructor() {
    this.surface.frustumCulled = false;
  }
  terrain(surface: number, pools: { x: number; z: number; r: number }[]) {
    this.density = [0.086, 0.072, 0.036, 0.124, 0.12, 0][surface];
    this.uniforms.terrainHeights.value = groundMap(surface);
    this.uniforms.surface.value = surface === 3 || surface === 5 ? 0 : surface;
    this.uniforms.night.value = Number(surface === 2 || surface === 5);
    pools.forEach((p, i) => this.uniforms.pools.value[i].set(p.x, p.z, p.r));
  }
  dispose() {
    this.full.dispose();
    this.bounce.dispose();
    this.surface.geometry.dispose();
    this.high.dispose();
    this.ultra.dispose();
    this.mix.dispose();
  }
  draw(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    quality: number,
    time: number,
    focus: boolean,
    disco: boolean,
  ) {
    const { x, y } = renderer.getDrawingBufferSize(this.dims);
    const u = this.uniforms;
    u.time.value = time;
    u.focus.value = Number(focus);
    u.disco.value = Number(disco);
    u.invProj.value.copy(camera.projectionMatrixInverse);
    u.proj.value.copy(camera.projectionMatrix);
    u.toWorld.value.copy(camera.matrixWorld);
    u.pixel.value.set(1 / x, 1 / y);
    this.full.setSize(x, y);
    this.bounce.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    renderer.setRenderTarget(this.full);
    renderer.render(scene, camera);
    u.toWorld.value.copy(camera.matrixWorld);
    const key = scene.children.find(
      (c) => c instanceof T.DirectionalLight && c.castShadow,
    ) as T.DirectionalLight | undefined;
    u.aerial.value = 0;
    if (key?.shadow.map) {
      u.aerial.value = this.density;
      u.sunDepth.value = key.shadow.map.texture;
      u.shadowSpace.value.copy(key.shadow.matrix);
      u.sunward.value.copy(key.position).normalize();
      u.sunlight.value.copy(key.color);
    }
    this.surface.material = quality === 2 ? this.ultra : this.high;
    renderer.setRenderTarget(this.bounce);
    renderer.render(this.surface, this.ortho);
    this.surface.material = this.mix;
    renderer.setRenderTarget(null);
    renderer.render(this.surface, this.ortho);
  }
}
