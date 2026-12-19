import * as T from "three";
import { panoramaGLSL } from "../panorama";
import { weatherHeight } from "./weather";

// Two broken ridgelines beyond the village frame the northern lights. The
// steeper faces expose bare stone, with thinner snow on the vertical flutes.
export function peaks(scene: T.Scene, radius: number, random: () => number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const sectors = 512;

  for (let layer = 0; layer < 2; layer++) {
    const first = positions.length / 3;
    for (let i = 0; i < sectors; i++) {
      const a = (i / sectors) * Math.PI * 2;
      const valley = 1 - 0.6 * T.MathUtils.smoothstep(Math.cos(a), 0.73, 1);
      const height =
        (13.1 +
          3.1 * layer +
          3.7 * Math.sin(a * 7 + layer) +
          2.1 * Math.sin(a * 17) +
          1.24 * Math.cos(a * 35) +
          random() * 1.97) *
        valley *
        (1.51 + layer * 0.71);
      const rib = 3.2 * Math.sin(a * 21 + layer) + random() * 3;

      for (let j = 0; j <= 7; j++) {
        const distance =
          radius + 23 + layer * 21 + 4.4 * j + rib + random() * 1.2;
        const y = (height + 2) * (j <= 4 ? j / 4 : (7 - j) / 3) - 2;
        positions.push(Math.sin(a) * distance, y, -Math.cos(a) * distance);
        const frost = T.MathUtils.smoothstep(y + random() * 5, 10, 17);
        const light = 0.67 + 0.19 * Math.sin(a * 29) + random() * 0.23;
        colors.push(
          light * (0.034 + frost * 0.52),
          light * (0.062 + frost * 0.57),
          light * (0.15 + frost * 0.61),
        );
        if (j > 0) {
          const b = first + i * 8 + j,
            c = first + ((i + 1) % sectors) * 8 + j;
          indices.push(b - 1, c - 1, c, b - 1, c, b);
        }
      }
    }
  }

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  scene.add(
    new T.Mesh(
      g,
      new T.MeshLambertMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        flatShading: true,
      }),
    ),
  );
}

export function chimneySmoke(
  scene: T.Scene,
  vents: T.Vector3[],
  time: { value: number },
) {
  const g = new T.BufferGeometry();
  const columns: number[] = [];
  for (const p of vents)
    for (let i = 0; i < 15; i++) columns.push(p.x, p.y, p.z);
  g.setAttribute("position", new T.Float32BufferAttribute(columns, 3));
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time },
    vertexShader: `
      uniform float time;
      varying float age;
      void main(){
        vec3 p=position;
        age=fract(time*.216+float(gl_VertexID)*.0666667+p.z);
        p.y+=age*3.2;
        p.x+=age*(1.46+age*2.7+.35*sin(p.y*3.+time));
        p.z+=age*.55*cos(p.x*3.+time);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((590.+age*1470.)/-mv.z,4.,110.);
      }`,
    fragmentShader: `
      varying float age;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float plume=(1.-smoothstep(.04,.5,length(p)))*(1.-age)*.14;
        gl_FragColor=vec4(mix(vec3(.81,.66,.54),vec3(.39,.54,.79),smoothstep(.0,.28,age)),plume);
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new T.Points(g, material));
}

export function winterSky(
  scene: T.Scene,
  loader: T.TextureLoader,
  random: () => number,
  weather: T.DataTexture,
  radius: number,
) {
  const stars = loader.load("midnight.webp");
  stars.colorSpace = T.SRGBColorSpace;
  stars.wrapS = T.RepeatWrapping;
  const time = { value: 0 };
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 14),
    new T.ShaderMaterial({
      uniforms: { stars: { value: stars }, time },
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
      uniform sampler2D stars;
      uniform float time;
      float curtain(float az,float el,float offset){
        float x=az+offset+time*.052;
        float base=.186+.079*sin(x*3.)+.042*sin(x*7.+time*.13)+.013*sin(x*16.);
        float h=el-base;
        float fold=.58+.23*sin(x*12.+time*.33)+.12*sin(39.*x+sin(25.*x)*2.);
        float strand=.88+.08*sin(x*211.+sin(x*14.)*5.)+.04*sin(x*341.);
        return smoothstep(-.034,.009,h)*exp(-max(0.,h)*8.8)*fold*strand;
      }
      void main(){
        vec3 d=normalize(ray);
        float az=atan(d.x,-d.z);
        float el=asin(clamp(d.y,-1.,1.));
        vec3 photo=samplePanorama(stars,vec2(.725+az*.15915494,.767+el*.143),0.);
        float glimmer=smoothstep(.34,.85,photo.r);
        vec3 color=mix(vec3(.073,.135,.32),vec3(.004,.009,.057),smoothstep(.0,.23,el));
        color+=photo*vec3(.025,.055,.12)+glimmer*vec3(.83,.94,1.);
        float green=curtain(az,el,0.);
        float violet=curtain(az,el-.13,2.1);
        color+=green*vec3(.014,.63,.36)+violet*vec3(.23,.044,.51);
        float halo=distance(d,normalize(vec3(-32.,39.,-44.)));
        color+=vec3(.06,.17,.27)*exp(-halo*12.)+vec3(.18,.26,.4)*exp(-halo*28.);
        color+=vec3(1.,.98,.85)*(1.-smoothstep(.023,.026,halo));
        float t=mod(time+6.,9.5);
        if(t < 1.4) {
          float side=cos(floor((time+6.)/9.5)*3.14159265);
          float dx=az*side-(t-.8)*.84;
          float dy=el-.24+t*.14+dx*.167;
          float streak=smoothstep(-.32,0.,dx)*(1.-smoothstep(0.,.004,dx));
          float flash=smoothstep(.0,.35,t)*(1.-smoothstep(.92,1.4,t));
          color+=vec3(.82,.94,1.)*flash*streak*(1.-smoothstep(.0,.0036,abs(dy)));
        }
        color=mix(vec3(.034,.089,.292),color,smoothstep(-.05,.006,el));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 99;
  scene.add(sky);

  // The flake field follows the lens. Wrapping happens beyond the fade-out
  // distance, so turning around doesn't reset the snow.
  const particles = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(2600 * 3), 3);
  for (let i = 0; i < positions.count; i++) {
    positions.setXYZ(i, random() * 36, random() * 14, random() * 36);
  }
  particles.setAttribute("position", positions);

  const snow = new T.Points(
    particles,
    new T.ShaderMaterial({
      uniforms: {
        time,
        weather: { value: weather },
        valleySpan: { value: radius * 2 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float time, valleySpan;
      uniform sampler2D weather;
      varying float strength;
      void main(){
        vec3 p=position;
        float phase=p.z*31.;
        float level=max(0.,cameraPosition.y-8.);
        p.y=level+mod(p.y-level-time*(.87+.34*sin(phase)),14.);
        p.x+=time*.65+sin(time*1.17+phase)*.52;
        p.z+=cos(time*1.39+phase)*.34;
        p.xz+=36.*floor((cameraPosition.xz-p.xz+18.)/36.);
        float roof=texture2D(weather,p.xz/valleySpan+.5).a*${weatherHeight}.;
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((21.+14.*cos(phase))/-view.z,1.,7.);
        strength=smoothstep(.0,.71,p.y-max(roof,level))*smoothstep(.52,1.3,-view.z)
                 *(1.-smoothstep(12.,14.,p.y-level))*(1.-smoothstep(10.,17.8,length(view.xyz)));
      }
    `,
      fragmentShader: `
      varying float strength;
      void main(){
        float alpha=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.76,.91,1.,alpha*.83*strength);
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  snow.frustumCulled = false;
  scene.add(snow);
  return time;
}

export class FairyLights {
  points: number[] = [];
  colors: number[] = [];
  sizes: number[] = [];
  add(p: T.Vector3, hex: number, size: number) {
    this.points.push(p.x, p.y, p.z);
    const color = new T.Color(hex);
    this.colors.push(color.r, color.g, color.b);
    this.sizes.push(size);
  }
  build(scene: T.Scene, time: { value: number }) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(this.points, 3),
    );
    geometry.setAttribute(
      "color",
      new T.Float32BufferAttribute(this.colors, 3),
    );
    geometry.setAttribute(
      "radius",
      new T.Float32BufferAttribute(this.sizes, 1),
    );
    scene.add(
      new T.Points(
        geometry,
        new T.ShaderMaterial({
          uniforms: { time },
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          vertexShader: `
        uniform float time;
        varying vec3 tint;
        attribute float radius;
        void main(){
          vec4 view=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp(850.*radius/-view.z,5.,132.);
          tint=color*(.91+.09*sin(time*2.7+position.x*9.));
        }
      `,
          fragmentShader: `
        varying vec3 tint;
        void main(){
          float r=2.*length(gl_PointCoord-.5);
          float glow=.34*pow(max(0.,1.-r),3.)+.82*(1.-smoothstep(.062,.16,r));
          gl_FragColor=vec4(tint,glow);
          #include <colorspace_fragment>
        }
      `,
        }),
      ),
    );
  }
}
