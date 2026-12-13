import * as THREE from "three";
import { panoramaGLSL } from "../panorama";

// Tile a spectrum of short, wind-aligned waves. Integer frequencies keep the
// phase and its derivatives continuous at the borders. Red and green hold
// surface slope, blue stores wave height, and alpha supplies sub-crest spray.
function ripples() {
  const n = 256,
    count = n * n;
  let seed = 9421;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dx = new Float32Array(count),
    dz = new Float32Array(count),
    height = new Float32Array(count);
  const sin = Float32Array.from({ length: n }, (_, i) =>
    Math.sin((i * 2 * Math.PI) / n),
  );
  for (let i = 0; i < 80; i++) {
    const length = 3 * 2 ** (i / 16);
    const theta = (rand() - 0.5) * 2.1;
    const a = Math.round(length * Math.sin(theta)),
      b = Math.round(length * Math.cos(theta));
    const phase = Math.floor(rand() * n);
    const slope = (0.5 + rand()) / length;
    for (let j = 0; j < n; j++) {
      let k = j * n;
      for (let x = 0; x < n; x++, k++) {
        const angle = (phase + x * a + j * b) & 255;
        const gradient = sin[(angle + 64) & 255] * slope;
        dx[k] += gradient * a;
        dz[k] += gradient * b;
        height[k] += sin[angle] * slope;
      }
    }
  }
  const bytes = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    bytes[4 * i] = 128 + dx[i] * 12;
    bytes[4 * i + 1] = 128 + dz[i] * 9;
    bytes[4 * i + 2] = 128 + height[i] * 66;
    bytes[4 * i + 3] = 255 * rand();
  }
  const map = new THREE.DataTexture(new Uint8Array(bytes.buffer), n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const air = `
  ${panoramaGLSL}
  uniform sampler2D beachSky, cumulus;
  uniform vec3 sun;
  uniform float time;
  vec3 horizon(vec3 d, float blur){
    float angle=atan(d.x,-d.z)*.15915494;
    float altitude=atan(max(0.,d.y),length(d.xz))*.63661977;
    vec3 coast=samplePanorama(beachSky,vec2(angle+.153,clamp(.015+altitude*.985,.012,.999)),blur);
    vec3 clouds=samplePanorama(cumulus,vec2(angle+.153+sin(.009*time)*.016,clamp(.032+altitude*1.14,.015,.999)),blur);
    float sunlight=max(0.,dot(d,sun));
    float white=smoothstep(.15,.55,clouds.r);
    clouds=mix(clouds*vec3(.34,1.08,1.47),clouds*vec3(1.09,1.065,1.05),white);
    float amount=smoothstep(.116,.26,altitude)*(.25+.51*white);
    vec3 color=mix(coast*vec3(.9,1.095,1.23),clouds,amount);
    color+=vec3(.1,.177,.225)*exp(-altitude*13.);
    color+=vec3(1.,.844,.63)*(.23*pow(sunlight,49.)+3.1*pow(sunlight,3750.));
    return color;
  }
`;

export function seaAndSky(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  radius: number,
  boats: THREE.Vector3[],
  sun: THREE.Vector3,
) {
  const read = (file: string) => {
    const map = loader.load(file + ".webp");
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    return map;
  };
  const light = read("ambient");
  light.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = light;
  scene.environmentIntensity = 0.68;
  scene.environmentRotation.y = 3.75;
  const time = { value: 0 };
  const atmosphere = {
    time,
    sun: { value: sun.clone().normalize() },
    beachSky: { value: read("mondello") },
    cumulus: { value: read("sky") },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: atmosphere,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=clip.xyww;
      }`,
      fragmentShader:
        air +
        `
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec3 color=horizon(d,0.);
        color=mix(vec3(.026,.159,.246),color,smoothstep(-.016,.002,d.y));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 99;
  scene.add(dome);
  const extent = radius + 4,
    far = 680;
  const geo = new THREE.RingGeometry(extent, far, 296, 96).rotateX(
    -Math.PI / 2,
  );
  const pos = geo.getAttribute("position");
  // Put most vertices close to the wave break where motion is visible.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      r = Math.hypot(x, z);
    const t = (r - extent) / (far - extent);
    const k = (extent + (far - extent) * t * (0.037 + 0.963 * t * t * t)) / r;
    pos.setXYZ(i, x * k, 0, z * k);
  }
  const ocean = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: {
        ...atmosphere,
        ripples: { value: ripples() },
        shore: { value: radius + 5 },
        boats: { value: boats },
      },
      vertexShader: `
      uniform float time,shore;
      varying vec3 world;
      varying vec2 gradient;
      void main(){
        world=position;
        vec2 p=world.xz;
        float r=length(p)-shore;
        float a=r*1.56+time*2.35+sin(p.x*.44)+.28*cos(p.y*.82);
        float b=dot(p,vec2(.6,1.35))+time*1.56;
        float c=dot(p,vec2(.94,-.46))+time*1.15;
        world.y=-.31+.11*sin(a)+.082*sin(b)+.055*sin(c);
        gradient=.11*cos(a)*(normalize(p)*1.56+vec2(.44*cos(p.x*.44),-.2296*sin(.82*p.y)))
                +.082*cos(b)*vec2(.6,1.35)+.055*cos(c)*vec2(.94,-.46);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader:
        air +
        `
      varying vec3 world;
      varying vec2 gradient;
      uniform float shore;
      uniform sampler2D ripples;
      uniform vec3 boats[4];
      void main(){
        vec2 p=world.xz;
        float r=length(p)-shore;
        float t=time;
        vec4 a=texture2D(ripples,p*.043+vec2(.009,-.016)*t)-.5;
        vec4 b=texture2D(ripples,p.yx*.124+vec2(-.023,.032)*t+a.rg*.03)-.5;
        vec4 c=texture2D(ripples,p*.34+vec2(.018,.056)*t-b.rg*.029)-.5;
        float distanceFade=smoothstep(42.,135.,length(cameraPosition-world));
        vec2 slope=(gradient*.73+a.rg*.54+b.gr*.37+c.rg*.24)*(1.-.73*distanceFade);
        vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
        float bottom=.53*sin(.63*p.x+.26*p.y)+.27*cos(.21*p.x-.33*p.y)+.18*cos(2.1*p.x-.41*p.y);
        float depth=max(.0,r*(.122+.024*bottom)+world.y);
        vec3 eye=normalize(cameraPosition-world);
        vec3 reflection=reflect(-eye,normal);
        reflection.y=abs(reflection.y);
        vec3 sky=horizon(reflection,2.4);
        // Screen-visible broken columns of colour below each moving yacht.
        vec2 sight=eye.xz/max(length(eye.xz),.001);
        for(int i=0;i<4;i++){
          vec2 offset=boats[i].xz-p;
          float y=-dot(sight,offset);
          float x=abs(dot(vec2(-sight.y,sight.x),offset)+slope.x*6.);
          float mast=y*max(.035,abs(eye.y+slope.y*.73));
          float mask=(1.-smoothstep(2.1,4.7,x+mast*.31))*smoothstep(-.7,.1,y)*(1.-smoothstep(20.,34.,y));
          sky=mix(sky,mix(vec3(.02,.07,.092),vec3(.89,.82,.69),smoothstep(.42,.93,mast)),mask*.82);
        }
        float ndv=clamp(dot(normal,eye),0.,1.);
        float fresnel=.022+.78*pow(1.-ndv,4.5);
        // Beer-Lambert absorption leaves bright sand visible in the shallows.
        vec3 bottomTint=vec3(.83,.78,.54)*(1.+a.z*.22+b.z*.16);
        vec3 transmission=exp(-vec3(1.62,.36,.25)*(depth+.16)/max(.55,ndv));
        vec3 scattering=mix(vec3(.002,.49,.5),vec3(.003,.084,.162),smoothstep(.2,5.3,depth));
        vec3 sea=mix(scattering,bottomTint,transmission);
        float caustic=pow(max(0.,1.-abs(a.z+b.z*.58+c.z*.35)*7.),4.);
        sea+=vec3(.19,.27,.25)*caustic*exp(-depth);
        sea=mix(sea,sky,fresnel);
        float spec=max(0.,dot(normal,normalize(eye+sun)));
        sea+=vec3(1.,.879,.68)*(pow(spec,750.)*4.85+pow(spec,69.)*.27);
        float froth=.72*a.z+.54*b.z+.64*c.z+c.w*.72;
        float swash=1.-smoothstep(.024,.23,depth+.135*froth);
        float wash=sin(r*2.51+t*2.97+sin(p.x*.65)+b.z*1.86);
        swash+=smoothstep(.62,1.27,wash+froth*.85)*(1.-smoothstep(.17,1.26,depth));
        float bubbles=clamp(swash*(.85+c.w*.64+froth*.33),.0,.95);
        sea=mix(sea,vec3(.88,.965,1.02),bubbles);
        // Curving shelves of shallow turquoise water read from altitude.
        float lagoon=sin(p.x*.109+sin(p.y*.171))*cos(p.y*.092-p.x*.035)+.46*sin(p.y*.28+.124*p.x);
        sea+=vec3(.008,.113,.1)*smoothstep(.42,1.21,lagoon)*smoothstep(21.,52.,cameraPosition.y)*(1.-smoothstep(23.,108.,r));
        sea=mix(sea,vec3(.026,.159,.246),smoothstep(66.,305.,r));
        gl_FragColor=vec4(sea,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  ocean.renderOrder = 3;
  scene.add(ocean);
  return time;
}
