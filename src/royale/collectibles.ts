import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { elevationAt } from "./ground";
import { boneCapacity } from "./loot";
import type { Match } from "./match";
import type { Motion } from "./motion";

// Hide pickups close to the chase camera and limit their apparent size
// when a wall moves the camera through a piece of loot.
export function pickupScale(
  camera: T.Vector3,
  x: number,
  y: number,
  z: number,
) {
  const d = Math.hypot(camera.x - x, camera.y - y, camera.z - z);
  return Math.min(T.MathUtils.smoothstep(d, 1.55, 3.54), d * 0.235);
}

// The beveled crust, paw stamp and docking holes read from either side.
export function biscuit() {
  const shape = new T.Shape();
  shape.moveTo(-0.21, 0.091);
  shape.bezierCurveTo(-0.12, 0.071, 0.12, 0.071, 0.21, 0.091);
  for (const s of [1, -1]) {
    shape.bezierCurveTo(
      0.26 * s,
      0.097 * s,
      0.25 * s,
      0.186 * s,
      0.336 * s,
      0.186 * s,
    );
    shape.bezierCurveTo(
      0.448 * s,
      0.186 * s,
      0.474 * s,
      0.071 * s,
      0.409 * s,
      0.016 * s,
    );
    shape.quadraticCurveTo(0.392 * s, 0, 0.409 * s, -0.016 * s);
    shape.bezierCurveTo(
      0.474 * s,
      -0.071 * s,
      0.448 * s,
      -0.186 * s,
      0.336 * s,
      -0.186 * s,
    );
    shape.bezierCurveTo(
      0.25 * s,
      -0.186 * s,
      0.26 * s,
      -0.097 * s,
      0.21 * s,
      -0.091 * s,
    );
    if (s === 1)
      shape.bezierCurveTo(0.12, -0.071, -0.12, -0.071, -0.21, -0.091);
  }
  const dough = new T.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelSegments: 3,
    bevelThickness: 0.032,
    bevelSize: 0.023,
    curveSegments: 7,
  }).translate(0, 0, -0.035);
  const position = dough.attributes.position;
  const colors: number[] = [];
  const uv = dough.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const toast = 1 - T.MathUtils.smoothstep(Math.abs(z), 0.035, 0.068);
    const color = new T.Color(0xffdf96).lerp(
      new T.Color(0xba561b),
      0.92 * toast,
    );
    color.multiplyScalar(0.94 + 0.05 * Math.sin(52 * x + 20 * y));
    colors.push(color.r, color.g, color.b);
    uv.setXY(i, x + 0.5, y + 0.5);
  }
  dough.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const parts: T.BufferGeometry[] = [dough];
  function stamp(x: number, y: number, w: number, h: number, c: number) {
    const piece = new T.SphereGeometry(1, 10, 6)
      .scale(w, h, 0.087)
      .translate(x, y, 0)
      .toNonIndexed();
    const color = new T.Color(c);
    const colors = [];
    for (let i = 0; i < piece.attributes.position.count; i++)
      colors.push(color.r, color.g, color.b);
    piece.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    parts.push(piece);
  }
  stamp(0, -0.028, 0.105, 0.068, 0xa74815);
  for (const s of [-1, 1]) {
    stamp(0.056 * s, 0.031, 0.039, 0.049, 0xb85819);
    stamp(0.139 * s, 0.014, 0.026, 0.043, 0xbf641d);
    for (const t of [-1, 1])
      stamp(0.335 * s, 0.091 * t, 0.036, 0.036, 0x96410d);
  }
  return mergeGeometries(parts);
}

function treats() {
  const grain = new T.TextureLoader().load("/royale/beach/grain.webp");
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.repeat.set(2.4, 2.4);
  return new T.InstancedMesh(
    biscuit(),
    new T.MeshStandardMaterial({
      roughness: 0.74,
      vertexColors: true,
      bumpMap: grain,
      bumpScale: 0.043,
      emissive: 0x9a390a,
      emissiveIntensity: 0.23,
    }),
    boneCapacity,
  );
}

// Glints are small world-space billboards. No screen-space flare leaks
// through the walls of a building or into a cutaway.
export class Biscuits extends T.Group {
  private models = treats();
  private shade = new T.InstancedMesh(
    new T.PlaneGeometry(1.38, 0.67).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 coord;void main(){gl_FragColor=vec4(.04,.023,.006,.56*pow(1.-smoothstep(.0,.5,distance(coord,vec2(.5))),1.6));}`,
    }),
    boneCapacity,
  );
  private gleam = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 coord;void main(){
      coord=uv-.5;
      vec4 p=modelViewMatrix*instanceMatrix[3];
      p.xy+=position.xy*instanceMatrix[0].x;
      gl_Position=projectionMatrix*p;
    }`,
      fragmentShader: `varying vec2 coord;void main(){
      vec2 p=abs(coord);
      float halo=exp(-dot(p,p)*37.);
      float spark=exp(-min(p.x,p.y)*104.-length(p)*8.);
      gl_FragColor=vec4(1.,.72+spark,.26+spark,halo*.47+spark*1.7);
    }`,
    }),
    boneCapacity,
  );
  private frame = new T.Object3D();
  private color = new T.Color();
  constructor() {
    super();
    for (const mesh of [this.shade, this.gleam, this.models]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.count = 0;
      this.add(mesh);
    }
    this.models.receiveShadow = true;
  }
  update(match: Match, time: number, camera: T.Vector3, motion: Motion) {
    const o = this.frame;
    let k = 0;
    for (const [i, s] of match.snacks.entries()) {
      const pulled = s.wait ? s.pulled : undefined;
      const t = pulled ? (match.time - pulled.time) / 0.27 : 0;
      if (
        (s.wait && (!pulled || t >= 1)) ||
        (camera.x - s.x) ** 2 + (camera.z - s.z) ** 2 > 56 ** 2
      )
        continue;
      let x = s.x,
        z = s.z,
        y = s.y ?? elevationAt(match.region, x, z);
      if (pulled) {
        const target = motion.dogs[pulled.by].at;
        x = T.MathUtils.lerp(x, target.x, t);
        z = T.MathUtils.lerp(z, target.z, t);
        y =
          T.MathUtils.lerp(y, target.y - 0.23, t) + 0.7 * Math.sin(t * Math.PI);
      }
      const phase = time * 2.8 + i * 2.39996;
      const scale = pickupScale(camera, x, y + 0.46, z);
      if (!scale) continue;
      const size = scale * (s.golden ? 1.19 : 1) * (1 - t * t);
      const spin = time * 0.83 + i * 1.71 + t * 5;
      o.position.set(x, y + 0.46 + 0.061 * Math.sin(phase), z);
      o.scale.setScalar(size);
      o.rotation.set(0.21, spin, 0.38 + 0.065 * Math.sin(phase * 0.81), "YXZ");
      o.updateMatrix();
      this.models.setMatrixAt(k, o.matrix);
      this.models.setColorAt(
        k,
        this.color
          .setHex(s.golden ? 0xffba39 : 0xfff8ea)
          .multiplyScalar(s.golden ? 1.68 : 1),
      );
      if (pulled) o.scale.setScalar(0);
      o.position.y = y + 0.052;
      o.rotation.set(0, spin, 0);
      o.updateMatrix();
      this.shade.setMatrixAt(k, o.matrix);
      const ray = 0.35 * Math.sin(phase * 0.45);
      o.position.set(
        x + ray * Math.cos(spin),
        y + 0.63 + 0.16 * Math.cos(phase),
        z - ray * Math.sin(spin),
      );
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(
        size * (0.16 + 0.63 * Math.pow(0.5 + 0.5 * Math.sin(phase * 1.21), 4)),
      );
      o.updateMatrix();
      this.gleam.setMatrixAt(k++, o.matrix);
    }
    for (const mesh of [this.shade, this.gleam, this.models]) {
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.models.instanceColor) this.models.instanceColor.needsUpdate = true;
  }
}

const film = new T.SphereGeometry(1.18, 48, 30);
export function pearl() {
  return new T.Mesh(
    film,
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, strength: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 n,eye,world;
      void main(){
        n=normalMatrix*normal;
        world=normal;
        vec4 p=modelViewMatrix*vec4(position,1.);
        eye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `
      uniform float time,strength;
      varying vec3 n,eye,world;
      void main(){
        vec3 N=normalize(n),V=normalize(eye);
        float grazing=1.-clamp(dot(N,V),0.,1.);
        vec3 R=reflect(-V,N);
        float angle=world.y*5.+sin(world.z*4.-time*.6)+sin(world.x*3.+time*.8);
        float oil=angle*.92+grazing*12.-time*.81;
        vec3 interference=.55+.45*cos(oil+vec3(0.,2.08,4.19));
        float rim=pow(grazing,2.6);
        float sweep=pow(max(0.,cos(oil)),12.)*grazing;
        float window=pow(max(0.,dot(R,normalize(vec3(-.72,.84,.12)))),48.);
        float sun=pow(max(0.,dot(R,normalize(vec3(-.57,.79,.41)))),205.);
        float glint=pow(max(0.,dot(R,normalize(vec3(.8,-.52,-.22)))),98.);
        float luster=window*.56+sun+glint*.76;
        vec3 tint=mix(vec3(.09,.69,1.),interference,.52)+rim*.67+luster;
        float opacity=.026+.18*grazing+.19*sweep+.86*rim+.77*luster;
        gl_FragColor=vec4(tint,clamp(opacity*strength,0.,.94));
        #include <colorspace_fragment>
      }`,
    }),
  );
}
