import * as T from "three";
import { elevationAt, incline } from "./ground";
import { inside } from "./regions";
import type { Match } from "./match";
import type { Dog } from "./dog";

const capacity = 340;
const foot = new T.Vector3(),
  normal = new T.Vector3(),
  up = new T.Vector3(0, 1, 0);
const stamp = new T.Object3D();

// A paw pad and four toes, with a bright lip on the edge of each depression.
const fragmentShader = `
varying vec2 p;
varying float strength;
float pad(vec2 p,vec2 size){return length(p/size)-1.;}
void main(){
  vec2 q=vec2(abs(p.x),p.y);
  float d=min(pad(q-vec2(.17,.48),vec2(.16,.233)),pad(q-vec2(.493,.233),vec2(.149,.21)));
  d=min(d,pad(q-vec2(.165,-.26-.29*q.x),vec2(.314,.29)));
  d=min(d,pad(q-vec2(0.,-.138),vec2(.216,.25)));
  float mask=1.-smoothstep(-.25,.25,d);
  float edge=smoothstep(-.18,.13,d)*(1.-smoothstep(.13,.41,d));
  gl_FragColor=vec4(mix(vec3(.021,.017,.041),vec3(.99,.88,.71),edge),strength*(mask+.31*edge));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class Tracks extends T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial> {
  private strength = new T.InstancedBufferAttribute(
    new Float32Array(capacity),
    1,
  );
  private history = new Float32Array(capacity);
  private raised = new WeakSet<T.Object3D>();
  private cursor = 0;
  constructor() {
    super(
      new T.PlaneGeometry(0.31, 0.36).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        depthWrite: false,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        vertexShader: `
        attribute float fade;
        varying vec2 p;
        varying float strength;
        void main(){
          strength=fade;
          p=vec2(uv.x,1.-uv.y)*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
        fragmentShader,
      }),
      capacity,
    );
    this.geometry.setAttribute("fade", this.strength);
    this.frustumCulled = false;
    this.reset();
  }
  reset() {
    this.history.fill(-100);
    this.raised = new WeakSet();
    this.count = this.cursor = 0;
  }
  update(match: Match, dogs: Dog[], time: number) {
    const region = match.region;
    if (region === 4 || region === 0) return;
    for (const pup of match.pups) {
      if (!pup.alive || pup.tumble || pup.inAir) continue;
      const dog = dogs[pup.id];
      if (
        pup.id &&
        dog.root.position.distanceToSquared(dogs[0].root.position) > 100
      )
        continue;
      dog.root.updateMatrixWorld();
      for (const leg of dog.paws) {
        foot.setFromMatrixPosition(leg.matrixWorld);
        const { x, y, z } = foot;
        const base = elevationAt(region, x, z);
        if (y - base > 0.14) {
          this.raised.add(leg);
          continue;
        }
        if (
          y - base > 0.119 ||
          !this.raised.delete(leg) ||
          match.terrain.pools.some((p) => inside(foot, p))
        )
          continue;
        const i = this.cursor++ % capacity;
        const { dx, dz } = incline(region, x, z, base);
        normal.set(-dx, 1, -dz).normalize();
        stamp.position.set(x, base + 0.014, z);
        stamp.quaternion.setFromUnitVectors(up, normal);
        stamp.rotateY(dog.root.rotation.y);
        stamp.updateMatrix();
        this.setMatrixAt(i, stamp.matrix);
        this.instanceMatrix.needsUpdate = true;
        this.history[i] = time;
      }
    }
    this.count = Math.min(this.cursor, capacity);
    for (let i = 0; i < this.count; i++) {
      const age = time - this.history[i];
      this.strength.setX(
        i,
        (region === 2 ? 0.35 : 0.285) *
          (1 - T.MathUtils.smoothstep(age, 1.8, 5.9)),
      );
    }
    this.strength.needsUpdate = true;
  }
}
