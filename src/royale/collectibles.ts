import { SceneTextures } from "./scene-textures";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { elevationAt } from "./ground";
import { boneCapacity } from "./loot";
import type { Match } from "./match";
import type { Motion } from "./motion";

const treatRange = 56;
// Hide pickups close to the chase camera and limit their apparent size
// when a wall moves the camera through a piece of loot.
export function pickupScale(
  camera: T.Vector3,
  x: number,
  y: number,
  z: number,
  range = treatRange,
) {
  // Keep the drop view useful. Horizontal range controls the far fade
  // while true eye distance controls the close camera clearance.
  const horizontal = Math.hypot(camera.x - x, camera.z - z);
  if (horizontal >= range) return 0;
  const d = Math.hypot(horizontal, camera.y - y);
  return (
    Math.min(T.MathUtils.smoothstep(d, 1.55, 3.54), d * 0.235) *
    (1 - T.MathUtils.smoothstep(horizontal, range * 0.78, range))
  );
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
  const grain = new SceneTextures().load("/royale/beach/grain.webp");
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
      if (s.wait && (!pulled || t >= 1)) continue;
      if ((camera.x - s.x) ** 2 + (camera.z - s.z) ** 2 >= treatRange ** 2)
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

// A slightly cupped, bowed vane. Cut the barbs and the tapering shaft in
// the shader so small feathers keep a bright edge as they turn in flight.
function plumage() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float fade;
      varying float strength;
      varying vec2 coord;
      void main(){
        coord=uv;
        strength=fade;
        vec3 p=vec3(.11*position.x+.025*uv.y*uv.y,.29*position.y,
                    .034*abs(position.x)-.12*position.y*position.y);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying float strength;
      varying vec2 coord;
      void main(){
        float x=coord.x*2.-1., t=coord.y;
        float v=clamp((t-.18)/.82,0.,1.);
        float width=pow(max(0.,sin(3.14159*v)),.60)*(.99-.24*v);
        float barb=t-.12*abs(x);
        width*=.46+.54*smoothstep(.002,.028,abs(barb-(x>0. ? .45 : .60)));
        float aa=clamp(fwidth(x)*.68,.016,.28);
        float vane=(1.-smoothstep(width-aa,width+aa,abs(x)))*smoothstep(.17,.22,t);
        float shaft=1.-smoothstep(.10,.10+aa,abs(x)+t*.085);
        vec3 col=mix(vec3(.27,.73,1.),vec3(.86,.98,1.),.51+.39*x+.08*sin(barb*92.));
        gl_FragColor=vec4(mix(col,vec3(1.),shaft),strength*max(vane,shaft));
        #include <colorspace_fragment>
      }`,
  });
}

const featherLife = 0.58;
const featherPeriod = 0.12;
const perDog = Math.ceil(featherLife / featherPeriod);

export class FeatherTrail extends T.InstancedMesh<
  T.PlaneGeometry,
  T.ShaderMaterial
> {
  private frame = new T.Object3D();
  private trails;
  private fade;

  constructor(dogs: number) {
    super(new T.PlaneGeometry(1, 1, 2, 6), plumage(), dogs * perDog);
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.fade = new T.InstancedBufferAttribute(
      new Float32Array(this.count),
      1,
    ).setUsage(T.DynamicDrawUsage);
    this.geometry.setAttribute("fade", this.fade);
    this.frustumCulled = false;
    this.trails = Array.from({ length: dogs }, () => ({
      wait: 0,
      index: 0,
      motes: Array.from({ length: perDog }, () => ({
        age: featherLife,
        phase: 0,
        origin: new T.Vector3(),
        drift: new T.Vector3(),
      })),
    }));
    this.reset();
  }
  reset() {
    this.count = 0;
    this.visible = false;
    for (const trail of this.trails) {
      trail.wait = trail.index = 0;
      for (const f of trail.motes) f.age = featherLife;
    }
  }
  update(match: Match, dt: number, motion: Motion, camera: T.Vector3) {
    const o = this.frame;
    let count = 0;
    for (const p of match.pups) {
      const trail = this.trails[p.id];
      const { at, pose, heading } = motion.dogs[p.id];
      if (
        !p.feather ||
        !p.alive ||
        p.descending ||
        p.tumble ||
        !pose.airborne ||
        camera.distanceToSquared(at) > 28 ** 2
      ) {
        trail.wait = 0;
      } else if ((trail.wait -= dt) <= 0) {
        trail.wait = Math.max(0, trail.wait + featherPeriod);
        // Alternate hind paws. Keep each release in world space while the
        // dog moves on, with a little of its launch speed.
        const i = trail.index++,
          side = i % 2 ? 1 : -1;
        const f = trail.motes[i % perDog];
        const s = Math.sin(heading),
          c = Math.cos(heading);
        f.age = 0;
        f.phase = i * 2.4 + p.id;
        f.origin.set(
          at.x - 0.43 * s + side * 0.42 * c,
          at.y - 0.17,
          at.z - 0.43 * c - side * 0.42 * s,
        );
        const speed = pose.speed * 0.17;
        f.drift.set(
          speed * s + side * 0.54 * c,
          0.82 + 0.11 * T.MathUtils.clamp(pose.verticalSpeed ?? 0, -4, 5),
          speed * c - side * 0.54 * s,
        );
      }
      for (const f of trail.motes) {
        if (f.age >= featherLife) continue;
        const t = f.age,
          a = f.phase + 8 * t;
        f.age += dt;
        o.position.copy(f.origin).addScaledVector(f.drift, t);
        o.position.x += 0.13 * Math.sin(a);
        o.position.y += 0.05 * Math.sin(2 * a) - 2 * t * t;
        o.position.z += 0.13 * Math.cos(a);
        const d = camera.distanceTo(o.position);
        const opacity =
          T.MathUtils.smoothstep(d, 0.9, 1.9) *
          (1 - T.MathUtils.smoothstep(d, 17, 28)) *
          (1 - T.MathUtils.smoothstep(t, 0.19, featherLife));
        if (!opacity) continue;
        o.rotation.set(0.74 * Math.sin(a), a * 0.56, f.phase + 3 * t, "YXZ");
        o.scale.setScalar(
          (0.89 + 0.14 * Math.cos(f.phase)) * (0.5 + 0.5 * opacity),
        );
        o.updateMatrix();
        this.setMatrixAt(count, o.matrix);
        this.fade.setX(count++, 0.93 * opacity);
      }
    }
    this.count = count;
    this.visible = count > 0;
    if (count) this.instanceMatrix.needsUpdate = this.fade.needsUpdate = true;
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
