import * as THREE from "three";
import { panoramaGLSL } from "../panorama";

export function makeSky(scene: THREE.Scene, loader: THREE.TextureLoader) {
  const read = (name: string, srgb = false) => {
    const map = loader.load(name + ".webp");
    map.wrapS = THREE.RepeatWrapping;
    if (srgb) map.colorSpace = THREE.SRGBColorSpace;
    return { value: map };
  };
  const time = { value: 0 };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        space: read("space"),
        day: read("earth", true),
        night: read("night"),
        clouds: read("clouds"),
        time,
      },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=clip.xyww;
      }`,
      fragmentShader: `
      ${panoramaGLSL}
      varying vec3 ray;
      uniform sampler2D space,day,night,clouds;
      uniform float time;
      float hash(vec2 p) {
        vec3 p3=fract(p.xyx*vec3(.1031,.103,.0973));
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      vec3 stars(vec2 p){
        vec2 cell=floor(p);
        float h=hash(cell);
        vec2 pt=fract(p)-.2-.6*vec2(hash(cell+4.),hash(cell-2.));
        float r=dot(pt,pt);
        float sparkle=.75+.25*sin(2.4*time+180.*h);
        vec3 tint=mix(vec3(.32,.68,1.),vec3(1.,.72,.44),hash(cell+7.));
        return tint*step(.969,h)*sparkle*(exp(-r*137.)+.124*exp(-r*17.));
      }
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(atan(d.x,-d.z)*.15915494,asin(d.y)*.31830989);
        vec3 dust=samplePanorama(space,vec2(uv.x+.48,.53+uv.y),0.);
        vec3 col=vec3(.004,.006,.026)+dust*vec3(.56,.62,1.12)+stars(uv*vec2(783.,391.));
        col+=vec3(.04,.012,.14)*exp(-12.*abs(d.y-.04-.14*sin(d.x*3.)));
        // Shade an orthographic sphere in sky space so walking around the base
        // changes its occlusion against the peaks but never its parallax.
        vec3 axis=normalize(vec3(-.193,.104,-1.));
        vec3 tangent=normalize(cross(axis,vec3(0.,1.,0.)));
        vec2 xy=vec2(dot(tangent,d),dot(cross(tangent,axis),d))/.203;
        float r=length(xy);
        if(dot(d,axis)>0. && r<2.8){
          vec3 halo=vec3(.042,.32,1.);
          col+=halo*(.48*exp(-35.*abs(r-1.))+.18*exp(-3.6*abs(r-1.)));
          if(r<1.014){
            vec3 normal=vec3(xy,sqrt(max(.0,1.-dot(xy,xy))));
            vec2 tilted=mat2(.94,-.341,.341,.94)*xy;
            vec2 globe=vec2(.55+time*.00185+atan(tilted.x,max(normal.z,.001))*.15915494,
              .5+asin(clamp(tilted.y,-1.,1.))*.31830989);
            float light=dot(normal,normalize(vec3(-.8,.47,.42)));
            float lit=smoothstep(-.074,.12,light);
            vec3 earth=texture2D(day,globe).rgb;
            float ocean=smoothstep(.03,.13,earth.b-earth.r);
            float cloud=texture2D(clouds,globe+vec2(time*.00074,0.)).r;
            vec3 cities=texture2D(night,globe).rgb;
            earth=earth*vec3(1.05,1.39,1.38)+vec3(.018,.064,.136);
            earth=mix(earth,vec3(1.29,1.35,1.46),smoothstep(.067,.88,cloud));
            earth*=.27+max(light,0.)*1.08;
            earth+=vec3(1.,.91,.73)*ocean*pow(max(0.,dot(normal,normalize(vec3(-.8,.47,1.42)))),95.)*.68;
            vec3 globeColor=mix(vec3(.002,.006,.026)+cities*vec3(.74,.52,.33)*(1.-cloud),earth,lit);
            globeColor+=halo*pow(1.-normal.z,2.4)*(.16+lit*1.27);
            globeColor+=vec3(.51,.78,1.)*pow(1.-normal.z,7.)*lit;
            col=mix(col,globeColor,1.-smoothstep(.994,1.008,r));
          }
        }
        col=mix(vec3(.0075,.0091,.0395),col,smoothstep(-.048,.008,d.y));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 90;
  scene.add(dome);
  return time;
}
