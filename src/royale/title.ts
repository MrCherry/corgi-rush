import * as T from "three";
import { transportScale } from "./air/layout";
import { makeAircraft } from "./aircraft";
import { ball, shadow } from "./props";
import type { Dog } from "./dog";

const { sin, cos, PI } = Math;
// Keep the hero on the sunny side of the tree line in both preview modes.
export const portraitX = 4.65;
// The title and wardrobe share the player's skinned model and the real
// valley. Nothing in this vignette advances the match or updates records.
export class TitleScene {
  readonly root = new T.Group();
  private plane = makeAircraft();
  private toy = ball(true);
  private contact = shadow(0.65, 0.65);
  private elapsed = 0;
  private gaze = 0;
  constructor() {
    this.root.add(this.plane.root, this.toy, this.contact);
    this.toy.scale.setScalar(0.52);
    this.root.visible = false;
  }
  reset() {
    this.elapsed = 0;
    this.root.visible = true;
  }
  update(
    dogs: Dog[],
    shadows: T.Object3D[],
    camera: T.PerspectiveCamera,
    dt: number,
  ) {
    const t = (this.elapsed += dt);
    const portrait = camera.aspect <= 1;
    const azimuth = -0.15 + 0.145 * sin(t * 0.31) + 0.032 * sin(0.62 * t);
    const reach =
      (portrait ? 4.18 : 3.64) +
      0.16 * sin(t * 0.45) +
      0.47 * Math.exp(-t * 1.1);
    camera.fov = portrait ? 53 : 39;
    camera.position.set(
      portraitX + sin(azimuth) * reach,
      0.76 + 0.065 * cos(0.57 * t),
      cos(azimuth) * reach,
    );
    camera.lookAt(portraitX, 0.82 + 0.025 * sin(0.52 * t), 0.05);
    camera.updateProjectionMatrix();

    // Two dogs round the bend after a bouncing felt ball. Slow down at
    // either end of the field and change lead on the way back.
    const a = t * 0.56 - 1.08;
    const bx = 12 * sin(a),
      bz = -6.4 + 1.32 * cos(a);
    const bounce = 0.5 + 0.5 * sin(7.84 * t);
    const y = 0.216 + 0.56 * (1 - (2 * bounce - 1) ** 2);
    this.toy.position.set(bx, y, bz);
    this.toy.rotation.z = -bx / 0.215;
    this.contact.position.set(bx, 0.032, bz);
    const shade = 0.75 - 0.38 * y;
    this.contact.scale.set(shade, 1, shade);
    const interest =
      Math.abs(bx - portraitX) < 4.8 ? -0.48 * Math.sign(cos(a)) : 0;
    this.gaze = T.MathUtils.damp(this.gaze, interest, 4.2, dt);
    for (let i = 0; i < 3; i++) {
      const dog = dogs[i],
        root = dog.root;
      root.visible = shadows[i].visible = true;
      const phase = a - i * 0.295;
      const vx = 6.72 * cos(phase),
        vz = -0.74 * sin(phase);
      const x = i ? 12 * sin(phase) : portraitX;
      const z = i ? -6.4 + 1.32 * cos(phase) - (i - 1) * 1.3 : 0;
      const yaw = i ? Math.atan2(vx, vz) : -0.62 + 0.047 * sin(t * 0.83);
      root.position.set(x, 0, z);
      root.rotation.set(0, yaw, 0, "YXZ");
      dog.setVisibility(1);
      const bow = (t + 8) % 14;
      dog.pose({
        dt,
        time: t,
        speed: i ? Math.hypot(vx, vz) : 0,
        turn: 0,
        bite: 0,
        dance: !i && bow < 1.17 ? bow : 0,
        limp: 0,
        airborne: false,
        angry: false,
        attentive: !i,
        gazeYaw: i ? 0 : azimuth - yaw + 0.14 * sin(t * 0.92) + this.gaze,
        gazePitch: i ? 0.1 : 0.09 * sin(t * 1.26) - 0.04,
      });
      shadows[i].position.set(x, 0.003, z);
      shadows[i].rotation.y = yaw;
    }
    const flyby = (t + 5) % 21;
    const plane = this.plane.root;
    plane.position.set(
      -80 + flyby * 12.7,
      11 + 0.81 * cos(t * 0.81),
      -47 + 11 * sin(flyby * 0.29),
    );
    plane.position.multiplyScalar(transportScale);
    plane.rotation.set(
      0,
      PI / 2 - 0.23 * cos(0.29 * flyby),
      -0.16 + 0.15 * sin(0.82 * t),
      "YXZ",
    );
    this.plane.update(t, 0);
  }
}
