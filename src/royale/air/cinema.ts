import * as T from "three";

// Draw at the near plane so the bars are included in captures but can
// never cover the interface. They retract before jump input opens.
export function letterbox() {
  const height = { value: 0 };
  const bars = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { height },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      vertexShader: `
      varying float screenY;
      void main(){
        screenY=abs(uv.y);
        gl_Position=vec4(position.xy,0.,1.);
      }
    `,
      fragmentShader: `
      varying float screenY;
      uniform float height;
      void main(){
        if(min(screenY,1.-screenY)>height) discard;
        gl_FragColor=vec4(.001,.002,.003,1.);
      }
    `,
    }),
  );
  bars.renderOrder = 5000;
  bars.frustumCulled = false;
  return {
    bars,
    set(aspect: number, amount: number) {
      const masking = Math.min(0.098, Math.max(0, 0.5 * (1 - aspect / 2.39)));
      height.value =
        masking * amount * T.MathUtils.smoothstep(aspect, 0.72, 1.48);
      bars.visible = height.value > 0.001;
    },
  };
}

// The scene's shadow atlas follows the terrain. Ground each dog on the
// moving floor with a cheap, soft occlusion patch, clipped at the sill.
export function floorContact(capacity: number) {
  const edge = { value: 0 };
  const patch = new T.InstancedMesh(
    new T.PlaneGeometry(1.34, 2.38).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: { edge },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 local;
        void main(){
          vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
          local=vec3(position.x,position.z,world.z);
          gl_Position=projectionMatrix*viewMatrix*world;
        }
      `,
      fragmentShader: `
        varying vec3 local;
        uniform float edge;
        void main(){
          if(local.z>edge) discard;
          vec2 uv=local.xy*vec2(1.56,.86);
          float pad=exp(-dot(uv,uv)*3.2);
          vec2 paw=abs(local.xy)-vec2(.23,.46);
          float toe=exp(-dot(paw,paw)*41.);
          gl_FragColor=vec4(.003,.008,.012,min(1.,.82*pad+.54*toe));
        }
      `,
    }),
    capacity,
  );
  patch.frustumCulled = false;
  patch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const local = new T.Matrix4();
  return {
    patch,
    start(z: number) {
      patch.count = 0;
      edge.value = z;
    },
    contact(x: number, y: number, z: number) {
      patch.setMatrixAt(patch.count++, local.makeTranslation(x, y + 0.019, z));
    },
  };
}

// A pair of narrow, wind-carried condensation ribbons. Both vortices
// share a draw, with the plume fading as its core expands downstream.
export function wingVortices() {
  const time = { value: 0 };
  const geometry = new T.PlaneGeometry(2, 1, 1, 56);
  const trail = new T.InstancedMesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      forceSinglePass: true,
      uniforms: { time },
      vertexShader: `
      uniform float time;
      varying vec3 coord;
      void main(){
        float d=uv.y;
        float side=float(gl_InstanceID)*2.-1.;
        float flow=d*13.4-time*11.18;
        float curl=flow*.9+.33*sin(flow*1.52)+side;
        vec3 p=vec3(12.203*side,3.825,7.613);
        p+=vec3(-side*d*d*.28,-d*.84,-d*13.4);
        p.xy+=d*(.13+.036*sin(flow*2.35))*vec2(side*cos(curl),sin(curl));
        vec4 v=modelViewMatrix*vec4(p,1.);
        vec3 tangent=normalize(mat3(modelViewMatrix)*vec3(0.,-.06,-1.));
        vec3 radial=cross(tangent,normalize(v.xyz));
        v.xyz+=normalize(radial+vec3(.00001))*position.x*(.085+.43*d);
        coord=vec3(position.x,d,flow);
        gl_Position=projectionMatrix*v;
      }
    `,
      fragmentShader: `
      varying vec3 coord;
      void main(){
        float x=coord.x,y=coord.y,t=coord.z;
        float core=exp(-x*x*10.4);
        float swirl=.71+.19*sin(t*1.69+x*3.)+.10*cos(t*4.3-x*2.2);
        float opacity=(.37*core+.059*exp(-x*x*3.))*swirl;
        opacity*=smoothstep(.0,.038,y)*(1.-smoothstep(.09,1.,y));
        gl_FragColor=vec4(.84,.924,.96,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    }),
    2,
  );
  trail.frustumCulled = false;
  return { trail, time };
}
