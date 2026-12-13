import * as T from "three";
import { rampWidth, rampDepth, transportScale as scale } from "./air/layout";
import { makeAircraft, makeChute } from "./aircraft";
import { scarves, packSize, type Match } from "./match";
import { restingPitch } from "./input";
import { step } from "./physics";
import { letterbox, floorContact, wingVortices } from "./air/cinema";
import { unfold, doorsOpen, type Jumper } from "./drop";
import type { Motion } from "./motion";
import type { Dog } from "./dog";

const { sin, cos, max, min } = Math;
const { lerp } = T.MathUtils;

export class FlightView {
  private matte = letterbox();
  private shade = floorContact(packSize);
  private handoff = 0;
  private manualExit = false;
  private departure?: Jumper;
  private vapor = wingVortices();
  private aircraft = makeAircraft();
  private chutes = Array.from({ length: packSize }, (_, i) =>
    makeChute(scarves[i % scarves.length]),
  );
  private eye = new T.Vector3();
  private target = new T.Vector3();
  private packOffset = new T.Vector3();
  private packRotation = new T.Quaternion();
  readonly group = new T.Group();
  constructor() {
    this.aircraft.root.rotation.y = Math.PI;
    this.aircraft.root.add(this.vapor.trail);
    this.group.add(
      this.matte.bars,
      this.shade.patch,
      this.aircraft.root,
      ...this.chutes.map((c) => c.root),
    );
  }
  update(
    match: Match,
    motion: Motion,
    alpha: number,
    camera: T.PerspectiveCamera,
    aim: T.Vector3,
    angle: number,
    tilt: number,
    zoom: number,
    cinematic: boolean,
  ) {
    const flight = match.flight;
    this.group.visible = !!flight?.active;
    if (!flight || !this.group.visible) return;
    const t = max(0, flight.time - (1 - alpha) * step);
    const z = flight.z + flight.speed * (flight.time - t);
    const high = flight.altitude;
    const plane = this.aircraft.root;
    plane.position.set(0, high, z);
    plane.visible = z > -match.size * 1.95;
    if (plane.visible)
      this.aircraft.update(t, unfold((t - 1.48) / 1.58), t >= doorsOpen);
    this.vapor.trail.visible = match.region !== 5;
    this.vapor.time.value = t;
    const player = flight.player;
    const boarding = player.aboard;
    const view = motion.dogs[0],
      point = view.at;
    const elapsed = player.onDeck ? 0 : max(0, t - player.lifted);
    // Keep a player-selected orbit through the leap. Blending a rear view
    // straight into the scripted side shot can send the eye through the dog.
    if (boarding || this.departure !== player)
      this.manualExit = cos(angle) * cos(tilt) < 0.9998 || cos(tilt) < 0;
    const wide = Math.sqrt(max(1, 1.34 / camera.aspect));
    const portrait = unfold((1.28 - camera.aspect) / 0.77);
    const start = cinematic && boarding;
    this.matte.set(camera.aspect, start ? 1 - unfold((t - 4.61) / 0.92) : 0);
    this.shade.start(z);
    for (let i = 0; i < flight.seats.length; i++) {
      if (!flight.seats[i].onDeck) continue;
      const at = motion.dogs[i].at;
      this.shade.contact(at.x, high, at.z);
    }
    const patch = this.shade.patch;
    patch.visible = plane.visible && patch.count > 0;
    patch.instanceMatrix.needsUpdate = patch.visible;
    if (!player.flying) return;

    // The automatic flyby is level even if the player has already moved
    // the mouse. Once the ramp opens the yaw and pitch belong to the player.
    camera.up.set(0, 1, 0);
    let lens: number;
    // Cut on movement: from above the tail to a camera just under the
    // leading edge. The prop fills the near field as the valley comes up.
    if (start && t < 1.95) {
      const u = t / 1.95;
      const bearing = lerp(0.42, 1.145, u);
      const distance = scale * lerp(33.4, 23.5, u) * wide ** 1.53;
      this.target.set(0, high + scale * lerp(2.28, 1.76, u), z - scale * 7.11);
      this.eye.set(
        distance * sin(bearing),
        high + scale * lerp(11.53, 7.58, u) * wide,
        this.target.z + distance * cos(bearing),
      );
      lens = lerp(44.5, 48.5, u) + portrait * 6;
    } else if (start && t < 3.06) {
      const u = (t - 1.95) / 1.11;
      this.eye.set(
        scale * lerp(10.21, 8.48, u),
        high + scale * lerp(1.94, 1.23, u),
        z - scale * 9.37,
      );
      this.target.set(
        scale * lerp(3.35, 4.27, u),
        high + scale * lerp(0.37, 0.84, u),
        z - scale * 14.08,
      );
      lens = lerp(60, 55, u) + portrait * 18;
    } else if (!cinematic && boarding && t < doorsOpen) {
      // A single, stable view of the rear bulkhead when cutscenes
      // are disabled. The door itself reveals the pack.
      const watch = unfold((t - 2.67) / (doorsOpen - 2.67));
      const orbit = 0.59;
      this.eye.set(
        lerp(0.64, point.x + 8.8 * wide * sin(orbit), watch),
        high + lerp(4.22, 3.54, watch),
        z + lerp(10.7 * wide, point.z - z + 8.8 * wide * cos(orbit), watch),
      );
      this.target.set(
        0,
        high + lerp(2.4, 0.61, watch),
        z + lerp(-5.4, point.z - z - 0.49, watch),
      );
      lens = 55 + portrait * 7;
    } else {
      // Start outside the freight door. Dolly in along the free aisle,
      // then pull back to show the full sill and the pack behind the player.
      const clock = boarding ? t : player.exited;
      const track = cinematic ? unfold((clock - 3.06) / 2.17) : 1;
      const crane = cinematic ? unfold((clock - 4.92) / 2.18) : 1;
      const drift =
        cinematic && Math.abs(angle) + Math.abs(tilt) < 0.001
          ? sin(max(0, clock - 7.1) * 0.52) * unfold((clock - 7.1) / 0.92)
          : 0;
      const orbit = 0.59 + 0.17 * drift;
      const distance = (8.8 + 0.84 * drift) * wide * max(0.78, zoom);
      const x = lerp(lerp(-0.97, 0.36, track), distance * sin(orbit), crane);
      const height = lerp(lerp(3.16, 1.04, track), 3.54 + 0.34 * drift, crane);
      const back = lerp(
        lerp(12.96, 4.14, track) * wide,
        distance * cos(orbit),
        crane,
      );
      const aboardLens = lerp(lerp(56, 45.6, track), 55, crane) + portrait * 7;
      const low = lerp(lerp(2.39, 0.86, track), 0.61, crane);
      const lead = lerp(lerp(-1.78, -0.13, track), -0.49, crane);
      const rollOut = this.manualExit && !boarding ? 1 : unfold(elapsed / 1.49);
      const catchUp = unfold(elapsed / 1.13);
      const pitch = restingPitch + tilt + 0.23 * cos(tilt + restingPitch);
      const glide = (10 + 1.6 * player.canopy) * wide * max(0.76, zoom);
      // Move down beside the sill during the push. Keep the deck at a
      // fixed height in the shot so the upward part of the arc reads.
      const profile =
        cinematic && !boarding && !this.manualExit
          ? unfold((t - player.exited) / 0.48) *
            (1 - unfold((elapsed - 0.43) / 0.82)) *
            (1 - 0.65 * player.canopy)
          : 0;
      const reach = lerp(
        lerp(Math.hypot(x, back), glide * cos(pitch), rollOut),
        5.75 * wide,
        profile,
      );
      const azimuth = Math.atan2(x, back);
      if (boarding || this.departure !== player) {
        this.departure = boarding ? undefined : player;
        this.handoff = this.manualExit
          ? 0.59
          : Math.atan2(sin(azimuth - angle), cos(azimuth - angle));
      }
      const yaw = boarding
        ? azimuth
        : angle + this.handoff * (1 - catchUp) + (1.27 - azimuth) * profile;
      // The jump camera hangs for a fraction of a second as the dog
      // drops below the ramp, then accelerates into the descent.
      const pause =
        cinematic && !this.manualExit
          ? max(0, high + 0.52 - point.y) * (1 - unfold(elapsed / 0.94))
          : 0;
      const lift = lerp(height, 2.55 + sin(pitch) * glide, rollOut) + pause;
      this.eye.set(
        point.x + sin(yaw) * reach,
        lerp(point.y - 0.52 + lift + 0.52 * rollOut, high + 1.12, profile),
        point.z + cos(yaw) * reach,
      );
      this.target.set(
        point.x,
        lerp(
          point.y + lerp(low - 0.52, 1.24 * player.canopy, catchUp),
          high + 0.77 + 0.4 * (point.y - 0.52 - high),
          profile,
        ),
        point.z + lead * (1 - catchUp),
      );
      lens =
        lerp(aboardLens, 62, rollOut) +
        (cinematic ? 5.4 * sin(rollOut * Math.PI) : 0);
    }
    const weight = boarding
      ? 1
      : lerp(1, unfold((view.pose.clearance ?? 0) / 8), unfold(elapsed / 1.26));
    const pitch = restingPitch + tilt;
    const reveal = unfold((t - doorsOpen) / 0.54);
    const deck =
      reveal * (1 - unfold(elapsed / (this.manualExit ? 1.49 : 0.46)));
    if (deck > 0) {
      const orbit =
        angle + 0.59 * (this.manualExit ? 1 - unfold(elapsed / 1.13) : 1);
      const dx = sin(orbit) * cos(pitch),
        dy = sin(pitch),
        dz = cos(orbit) * cos(pitch);
      // The centre aisle has open air behind the lip. Keep the camera on
      // the deck side of the ramp, door frame and cargo bay roof.
      let arm = 8.8 * wide * zoom;
      const side = (rampWidth * 0.5 - 0.76) / max(0.001, Math.abs(dx));
      arm = lerp(min(arm, side), arm, unfold((dz - 0.02) / 0.34));
      if (dz < 0) arm = min(arm, (rampDepth - 0.98) / -dz);
      if (dy < 0) arm = min(arm, 0.69 / -dy);
      if (dy > 0) arm = min(arm, 5.75 / dy);
      const pivotY = point.y + 0.44;
      this.eye.set(
        lerp(this.eye.x, point.x + dx * arm, deck),
        lerp(this.eye.y, pivotY + dy * arm, deck),
        lerp(this.eye.z, point.z + dz * arm, deck),
      );
      this.target.set(
        lerp(this.target.x, point.x, deck),
        lerp(this.target.y, pivotY, deck),
        lerp(this.target.z, point.z, deck),
      );
      const bank =
        Math.atan2(sin(pitch), cos(pitch)) * (this.manualExit ? reveal : deck);
      camera.up.set(
        -sin(orbit) * sin(bank),
        cos(bank),
        -cos(orbit) * sin(bank),
      );
    } else if (!boarding) {
      const bank =
        Math.atan2(sin(pitch), cos(pitch)) * unfold((elapsed - 0.46) / 0.93);
      camera.up.set(
        -sin(angle) * sin(bank),
        cos(bank),
        -cos(angle) * sin(bank),
      );
    }
    camera.position.lerp(this.eye, weight);
    aim.lerp(this.target, weight);
    camera.fov = lerp(camera.fov, lens, weight);
  }
  pose(match: Match, id: number, dog: Dog, visibility: number) {
    const flight = match.flight;
    const chute = this.chutes[id],
      s = flight?.seats[id];
    if (!flight || !s) return;
    chute.material.opacity = visibility;
    if (!s.flying) {
      const fold = unfold((flight.time - s.landed) / 0.58);
      chute.root.visible = !s.crashed && fold < 1;
      if (chute.root.visible) {
        chute.root.position.copy(dog.root.position);
        chute.root.rotation.copy(dog.root.rotation);
        chute.update(flight.time, 1, s.bank, fold);
      }
      return;
    }
    chute.root.visible = true;
    const t = flight.time;
    const air = s.onDeck ? 0 : unfold((t - s.lifted - 0.21) * 1.54);
    const land = min(
      1,
      max(0, (dog.root.position.y - match.pups[id].floor) * 0.65),
    );
    const roll = air * land * (s.bank * 0.18 + 0.038 * sin(3 * t + id));
    const pitch =
      air *
      land *
      (0.46 * (1 - s.canopy) - 0.108 * s.canopy + 0.038 * cos(2 * t + id));
    dog.root.rotation.z = roll;
    dog.root.rotation.x = pitch;
    chute.root.position.copy(dog.root.position);
    chute.root.rotation.copy(dog.root.rotation);
    chute.update(t + 0.13 * id, s.canopy, s.bank);
  }

  // The packed rig is strapped to the torso, pivoting at the body's
  // bind position. Transfer support to the risers as the canopy fills.
  attach(id: number, dog: Dog, canopy: number) {
    const pack = this.chutes[id].root;
    const k = 1 - unfold(canopy);
    const rot = this.packRotation.identity().slerp(dog.body.quaternion, k);
    const offset = this.packOffset.set(0, -0.52, 0).applyQuaternion(rot);
    offset.x += k * dog.body.position.x;
    offset.y += lerp(0.52, dog.body.position.y, k);
    offset.z += k * dog.body.position.z;
    pack.position.add(offset.applyQuaternion(dog.root.quaternion));
    pack.quaternion.multiply(rot);
  }
}
