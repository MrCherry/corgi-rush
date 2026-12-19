import { SceneTextures } from "./scene-textures";
import * as T from "three";
import { Biscuits, FeatherTrail, pearl } from "./collectibles";
import type { Dog } from "./dog";
import { prizes } from "./loot";
import { below } from "./ground";
import { elevationGLSL, groundMap } from "./height-map";
import type { Motion } from "./motion";
import type { Match, Notice } from "./match";

const confetti = [0xffd600, 0xff3f46, 0x04c4fa, 0xff7655, 0xb950ff, 0xfffffb];
const tau = Math.PI * 2;
const floor = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const shade = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec2 v;void main(){gl_FragColor=vec4(.025,.047,.005,.66*pow(1.-smoothstep(.0,.5,distance(v,vec2(.5))),1.2));}`,
});
export function shadow(w: number, h: number) {
  const mesh = new T.Mesh(floor, shade);
  mesh.scale.set(w, 1, h);
  return mesh;
}

// Project the four contacts into the animal's existing shadow. The broad
// shadow alone leaves a strip of bright ground under the leading toes.
export function pawShadow(width: number, length: number, ankle: number) {
  const pads = Array.from({ length: 4 }, () => new T.Vector3());
  const opacity = { value: 1 },
    detail = { value: 1 };
  const mesh = shadow(width, length);
  mesh.material = new T.ShaderMaterial({
    uniforms: { pads: { value: pads }, opacity, detail },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: shade.vertexShader,
    fragmentShader: `
      varying vec2 v;
      uniform vec3 pads[4];
      uniform float opacity, detail;
      void main() {
        vec2 p = vec2(v.x-.5,.5-v.y);
        float shade = .52 * (1.-smoothstep(.015,.5,length(p)));
        if (detail > 0.) for(int i=0;i<4;i++) {
          float lift = smoothstep(.008,.165,pads[i].y);
          vec2 offset = (p-pads[i].xz)*vec2(11.5,14.)/(1.+.68*lift);
          shade += (1.-shade)*.86*detail*(1.-lift)*exp(-dot(offset,offset));
        }
        float edge = 1.-smoothstep(.43,.5,max(abs(p.x),abs(p.y)));
        gl_FragColor = vec4(0.,0.,0.,shade * opacity * edge);
      }`,
  });
  const inverse = new T.Matrix4();
  return {
    mesh,
    update(feet: T.Bone[], strength = 1, padDetail = 1) {
      opacity.value = strength;
      detail.value = padDetail;
      if (!padDetail || !strength) return;
      mesh.updateWorldMatrix(true, false);
      inverse.copy(mesh.matrixWorld).invert();
      for (const [i, foot] of feet.entries()) {
        foot.updateWorldMatrix(true, false);
        pads[i]
          .set(0, -ankle, 0.04)
          .applyMatrix4(foot.matrixWorld)
          .applyMatrix4(inverse);
      }
    },
  };
}

export function ball(distant = false) {
  // Sculpt two curved felt panels, with a recessed rubber seam and
  // thousands of short fibres following the simulated rotation.
  const geometry = new T.SphereGeometry(
    0.411,
    distant ? 64 : 160,
    distant ? 40 : 96,
  );
  const pos = geometry.attributes.position;
  const colors = [],
    v = new T.Vector3(),
    seam = new T.Color(0xe4ddbe);
  const c = new T.Color();
  const distance = (v: T.Vector3) =>
    Math.abs(v.y - 0.84 * (v.x * v.x - v.z * v.z));
  const points = [],
    strandTint = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const d = distance(v),
      bevel = 1 - T.MathUtils.smoothstep(d, 0.036, 0.091);
    c.set(0xa6af29).lerp(seam, 1 - T.MathUtils.smoothstep(d, 0.028, 0.058));
    c.multiplyScalar((0.91 + 0.17 * Math.random()) * (1 - bevel * 0.18));
    colors.push(c.r, c.g, c.b);
    v.multiplyScalar(0.411 - 0.009 * bevel);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const grain = distant
    ? null
    : new SceneTextures().load("/royale/beach/grain.webp");
  if (grain) {
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.repeat.set(2, 1);
  }
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      roughness: 1,
      vertexColors: true,
      bumpMap: grain,
      bumpScale: 0.061,
    }),
  );
  const fibers = distant ? 1000 : 7900;
  for (let i = 0; i < fibers; i++) {
    v.randomDirection();
    if (distance(v) < 0.068) continue;
    c.set(0xd0ce65).multiplyScalar(0.52 + Math.random() * 0.55);
    for (const radius of [0.406, 0.413 + Math.random() * 0.007]) {
      points.push(
        v.x * radius + 0.006 * Math.random(),
        v.y * radius,
        v.z * radius,
      );
      strandTint.push(c.r, c.g, c.b);
    }
  }
  const felt = new T.BufferGeometry();
  felt.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  felt.setAttribute("color", new T.Float32BufferAttribute(strandTint, 3));
  mesh.add(
    new T.LineSegments(
      felt,
      new T.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      }),
    ),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function storm() {
  const wall = new T.Mesh(
    new T.CylinderGeometry(1, 1, 7, 256, 1, true).translate(0, 3.5, 0),
    new T.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        radius: { value: 22 },
        region: { value: 0 },
        terrainHeights: { value: groundMap(0) },
      },
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      vertexShader: `${elevationGLSL}
      uniform int region;
      varying vec2 v;
      void main(){
        v=uv;
        vec4 p=modelMatrix*vec4(position,1.);
        p.y+=elevationAt(region,p.xz)-.05;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
      fragmentShader: `
        uniform float time,radius;
        varying vec2 v;
        void main(){
          float t=time*1.7;
          float y=v.y*6.;
          float x=v.x*6.283185*floor(3.*radius);
          float lines=sin(x+y*5.-t)*sin(x-y*5.+t);
          float wave=.16+.03*sin(x*.333+t*4.)+.06*sin(x*.091+t);
          float edge=1.-smoothstep(.0,.085,abs(y-wave));
          float haze=.19*exp(-y*1.3)+.05*(1.-v.y);
          float fleck=smoothstep(.9,1.,lines)*.17;
          vec3 color=mix(vec3(.27,.12,.43),vec3(.77,.74,.47),exp(-y*2.)+edge*.4);
          gl_FragColor=vec4(color,min(1.,haze+edge+fleck*(1.-v.y)));
          #include <colorspace_fragment>
        }`,
    }),
  );
  wall.renderOrder = 3;
  return wall;
}

export class Props extends T.Group {
  private wall = storm();
  private balls = Array.from({ length: 7 }, (_, i) =>
    i === 0 ? ball() : null,
  );
  private treats = new Biscuits();
  private shadowBalls = Array.from({ length: 7 }, () => shadow(1.1, 1.1));
  private bubbles = Array.from({ length: 16 }, pearl);
  private feathers = new FeatherTrail(this.bubbles.length);
  private object = new T.Object3D();
  private pieces = new T.InstancedMesh(
    new T.BoxGeometry(0.076, 0.14, 0.02),
    new T.MeshBasicMaterial(),
    420,
  );
  private sparks = Array.from({ length: 420 }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    life: 0,
  }));
  private sparkLimit = this.sparks.length;
  private next = 0;
  private waves = Array.from(
    { length: 6 },
    () =>
      new T.Mesh(
        new T.RingGeometry(0.94, 1, 64).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      ),
  );
  private wave = 0;
  constructor() {
    super();
    this.balls = this.balls.map((b) => b ?? this.balls[0]!.clone());
    this.pieces.frustumCulled = false;
    this.add(
      ...this.bubbles,
      this.wall,
      this.pieces,
      ...this.waves,
      ...this.balls.map((b) => b!),
      this.treats,
      this.feathers,
      ...this.shadowBalls,
    );
    this.reset();
  }
  reset() {
    this.feathers.reset();
    this.pieces.count = 0;
    this.waves.forEach((w) => (w.visible = false));
    this.sparks.forEach((s) => (s.life = 0));
  }
  setReducedEffects(low: boolean) {
    const limit = low ? Math.ceil(this.sparks.length / 4) : this.sparks.length;
    if (limit === this.sparkLimit) return;
    this.sparkLimit = limit;
    this.sparks.forEach((s) => (s.life = 0));
    this.pieces.count = this.next = 0;
  }
  burst(x: number, y: number, z: number, count: number, colors = confetti) {
    const amount = Math.ceil((count * this.sparkLimit) / this.sparks.length);
    for (let i = 0; i < amount; i++) {
      const index = this.next++ % this.sparkLimit;
      const s = this.sparks[index];
      const a = Math.random() * tau,
        speed = 1 + Math.random() * 4;
      s.p.set(x, y, z);
      s.v.set(
        Math.sin(a) * speed,
        1 + Math.random() * (count > 40 ? 9 : 5),
        Math.cos(a) * speed,
      );
      s.life = 0.4 + Math.random() * 0.55 + (count > 40 ? 1 : 0);
      s.p.setComponent(1, y + Math.random() * 0.3);
      this.pieces.setColorAt(index, new T.Color(colors[i % colors.length]));
    }
    this.pieces.instanceColor!.needsUpdate = true;
  }
  event(e: Notice) {
    const { x, y, z, kind } = e;
    if (
      kind === "pulse" ||
      kind === "rage" ||
      kind === "bonk" ||
      kind === "bonus"
    ) {
      const wave = this.waves[this.wave++ % this.waves.length];
      wave.visible = true;
      wave.position.set(x, y - 0.27, z);
      wave.material.color.setHex(
        kind === "bonus"
          ? prizes[e.value!].color
          : kind === "pulse"
            ? 0x71eaff
            : kind === "rage"
              ? 0xff3c16
              : 0xffd93c,
      );
      wave.material.opacity = 0.95;
      wave.scale.setScalar(0.3);
    }
    if (!e.contact && (kind === "hit" || kind === "bonk" || kind === "snack"))
      this.burst(x, y, z, 16, [0xffb200, 0xffffff, 0xffdf00]);
    if (kind === "out" || kind === "pulse" || kind === "spring")
      this.burst(x, y, z, kind === "out" ? 60 : 24);
    if (kind === "bonus")
      this.burst(x, y, z, 24, [prizes[e.value!].color, 0xfff3b5, 0xffffff]);
    if (kind === "rage") this.burst(x, y, z, 30, [0xff201a, 0xffba24]);
  }
  update(
    match: Match,
    time: number,
    dt: number,
    motion: Motion,
    camera: T.Vector3,
    dogs: Dog[],
  ) {
    const r = Math.max(0.15, match.radius);
    const center = match.center;
    this.wall.position.set(center.x, 0, center.z);
    this.wall.scale.set(r, 1, r);
    this.wall.material.uniforms.time.value = time;
    this.wall.material.uniforms.region.value = match.region;
    this.wall.material.uniforms.terrainHeights.value = groundMap(match.region);
    this.wall.material.uniforms.radius.value = r;

    for (const p of match.pups) {
      const bubble = this.bubbles[p.id];
      bubble.visible = p.alive && p.bubble > 0;
      if (bubble.visible) {
        // The long axis follows the chest through a turn or a dance spin.
        // Leave room behind the hips for a fully extended tail.
        const torso = dogs[p.id].body;
        torso.localToWorld(bubble.position.set(0, 0, -0.18));
        torso.getWorldQuaternion(bubble.quaternion);
        bubble.position.y += 0.23;
        const fade = T.MathUtils.smoothstep(
          camera.distanceTo(bubble.position),
          1.68,
          2.91,
        );
        bubble.visible = fade > 0;
        bubble.material.uniforms.time.value = time;
        bubble.material.uniforms.strength.value =
          fade *
          (p.bubble > 2 ? 1 : 0.73 + 0.27 * Math.sin(time * 13)) *
          Math.min(1, p.bubble * 3);
        bubble.scale
          .set(1.16, 1.08, 1.37)
          .multiplyScalar(1 + 0.012 * Math.sin(4 * time));
      }
    }

    for (const [i, ball] of motion.balls.entries()) {
      const mesh = this.balls[i]!;
      mesh.position.copy(ball.at);
      mesh.quaternion.copy(ball.q);
      this.shadowBalls[i].position.set(
        mesh.position.x,
        below(match.region, ball.at.x, ball.at.z, ball.at.y) + 0.042,
        mesh.position.z,
      );
    }
    this.treats.update(match, time, camera, motion);
    this.feathers.update(match, dt, motion, camera);
    for (const wave of this.waves) {
      if (!wave.visible) continue;
      wave.material.opacity -= dt * 1.8;
      wave.scale.addScalar(dt * 6.3);
      wave.visible = wave.material.opacity > 0;
    }
    this.updateSparks(match, time, dt, camera);
  }

  private updateSparks(
    match: Match,
    time: number,
    dt: number,
    camera: T.Vector3,
  ) {
    const o = this.object;
    let count = 0;
    for (let i = 0; i < this.sparkLimit; i++) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) o.scale.setScalar(0);
      else {
        count = i + 1;
        s.p.addScaledVector(s.v, dt);
        s.v.y -= 12 * dt;
        const land = below(match.region, s.p.x, s.p.z, s.p.y + 0.22) + 0.04;
        if (s.p.y < land) {
          s.p.y = land;
          s.v.multiplyScalar(0.45);
          s.v.y = Math.abs(s.v.y);
        }
        o.position.copy(s.p);
        o.rotation.set(time * 10 + i, 5 * s.life + i, i - time * 3);
        o.scale.setScalar(
          Math.min(1, s.life * 4) *
            T.MathUtils.smoothstep(s.p.distanceTo(camera), 0.8, 3),
        );
      }
      o.updateMatrix();
      this.pieces.setMatrixAt(i, o.matrix);
    }

    this.pieces.count = count;
    this.pieces.instanceMatrix.needsUpdate = true;
  }
}
