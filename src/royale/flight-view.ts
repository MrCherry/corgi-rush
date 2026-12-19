import * as T from "three";
import { readyLine, transportScale as scale } from "./air/layout";
import { makeAircraft, makeChute } from "./aircraft";
import { scarves, packSize, type Match } from "./match";
import { restingPitch } from "./input";
import { step } from "./physics";
import { letterbox, floorContact, wingVortices } from "./air/cinema";
import { unfold, doorsOpen } from "./drop";
import type { Motion } from "./motion";
import type { Dog } from "./dog";

const { sin, cos, max, min } = Math;
const { lerp } = T.MathUtils;
const wingCut = 1.95;
const rampCut = 3.06;

// Two exterior tracking shots in aircraft space. Cut from the high rear
// quarter to just under the wing, with the propeller in the foreground.
function flyby(
  t: number,
  high: number,
  z: number,
  camera: T.PerspectiveCamera,
  aim: T.Vector3,
) {
  const portrait = unfold((1.28 - camera.aspect) / 0.77);
  camera.up.set(0, 1, 0);
  if (t < wingCut) {
    const u = t / wingCut;
    const wide = Math.sqrt(max(1, 1.34 / camera.aspect));
    const bearing = lerp(0.42, 1.145, u);
    const distance = scale * lerp(33.4, 23.5, u) * wide ** 1.53;
    aim.set(0, high + scale * lerp(2.28, 1.76, u), z - scale * 7.11);
    camera.position.set(
      distance * sin(bearing),
      high + scale * lerp(11.53, 7.58, u) * wide,
      aim.z + distance * cos(bearing),
    );
    camera.fov = lerp(44.5, 48.5, u) + portrait * 6;
  } else {
    const u = (t - wingCut) / (rampCut - wingCut);
    camera.position.set(
      scale * lerp(10.21, 8.48, u),
      high + scale * lerp(1.94, 1.23, u),
      z - scale * 9.37,
    );
    aim.set(
      scale * lerp(3.35, 4.27, u),
      high + scale * lerp(0.37, 0.84, u),
      z - scale * 14.08,
    );
    camera.fov = lerp(60, 55, u) + portrait * 18;
  }
}

function clearEdge(
  distance: number,
  dy: number,
  dz: number,
  down: number,
  aft: number,
) {
  const approach = down * dy - aft * dz;
  return approach > 0
    ? min(distance, (down * down + aft * aft) / approach)
    : distance;
}

export class FlightView {
  private matte = letterbox();
  private shade = floorContact(packSize);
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
    // The ramp finishes opening on the cut. In the static-camera mode
    // start with the dogs visible and only settle the last five degrees.
    if (plane.visible) {
      const ramp = cinematic
        ? unfold((t - 1.48) / (rampCut - 1.48))
        : 0.92 + 0.08 * unfold(t / 2.75);
      this.aircraft.update(t, ramp, t >= doorsOpen);
    }
    this.vapor.trail.visible = match.region !== 5;
    this.vapor.time.value = t;
    const player = flight.player;
    this.matte.set(
      camera.aspect,
      cinematic && player.aboard ? 1 - unfold((t - 4.61) / 0.92) : 0,
    );
    this.shade.start(z);
    for (let i = 0; i < flight.seats.length; i++) {
      if (match.pups[i].absent)
        this.chutes[flight.seats[i].id].root.visible = false;
      if (!flight.seats[i].onDeck) continue;
      const at = motion.dogs[i].at;
      this.shade.contact(at.x, high, at.z);
    }
    const patch = this.shade.patch;
    patch.visible = plane.visible && patch.count > 0;
    patch.instanceMatrix.needsUpdate = patch.visible;
    if (!player.flying) return;
    if (cinematic && player.aboard && t < rampCut) {
      flyby(t, high, z, camera, aim);
      return;
    }

    // A fixed three-quarter view off the starboard side. The entire sill,
    // the centre aisle and the first part of each leap share the frame.
    // Use the interpolated airframe, never a moving dog's position, as
    // the reference until the last paw has left the ramp.
    const portrait = unfold((1.6 - camera.aspect) / 1.04);
    const deckLens = 49 + 19 * portrait;
    const deckDistance = 10.25 * max(1, 1.48 / camera.aspect) ** 0.56;
    const deckYaw = 0.595;
    const deckPitch = 0.25;
    const view = motion.dogs[0];
    const elapsed = player.onDeck ? 0 : max(0, t - player.lifted);
    const follow = unfold(elapsed / 0.56);
    const swing = unfold(elapsed / 1.15);
    // Let the corgi clear the lip before a reverse orbit can reach it.
    const steer = unfold((elapsed - 0.39) / 0.31);
    this.target.set(
      lerp(0, view.at.x, follow),
      lerp(high + 0.94, view.at.y + 1.24 * player.canopy, follow),
      lerp(z - readyLine - 0.59, view.at.z, follow),
    );

    // Travel around the dog, not across it. Let the pivot catch the leap
    // before swinging behind the player and looking down into the valley.
    const yaw = deckYaw * (1 - swing) + steer * angle;
    const rise = restingPitch + tilt;
    const pitch =
      lerp(
        deckPitch,
        restingPitch + (0.44 - 0.13 * player.canopy) * cos(rise),
        swing,
      ) +
      tilt * steer;
    const wide = Math.sqrt(max(1, 1.34 / camera.aspect));
    // Hold close in freefall. Ease back a little longer than it takes the
    // cells to fill, keeping the opening wing and suspension lines in shot.
    const opening =
      player.deployed < 0 ? 0 : unfold((t - player.deployed) / 0.8);
    const glide = lerp(7.85, 12.25, opening) * wide * max(0.76, zoom);
    let distance = lerp(deckDistance, glide, swing);
    const dx = sin(yaw) * cos(pitch);
    const dy = sin(pitch);
    const dz = cos(yaw) * cos(pitch);
    // Keep a sudden reverse orbit clear of the cargo floor and tail boom.
    if (steer > 0 && plane.visible) {
      // Project the arm onto the normal at each closest edge. As the dog
      // drops below the floor or passes the tail the normals turn with it,
      // letting out the arm continuously instead of popping to full length.
      const behind = this.target.z - z;
      const below = high - this.target.y;
      distance = clearEdge(
        distance,
        dy,
        dz,
        max(0, below - 1.18),
        max(0, behind - 0.32),
      );
      distance = clearEdge(
        distance,
        dy,
        dz,
        below + 7.32,
        max(0, behind - 13.2),
      );
    }
    this.eye.set(
      this.target.x + dx * distance,
      this.target.y + dy * distance,
      this.target.z + dz * distance,
    );
    camera.up.set(-sin(yaw) * dy, cos(pitch), -cos(yaw) * dy);
    const weight = lerp(1, unfold((view.pose.clearance ?? 0) / 8), swing);
    camera.position.lerp(this.eye, weight);
    aim.lerp(this.target, weight);
    camera.fov = lerp(camera.fov, lerp(deckLens, 62, swing), weight);
  }
  pose(match: Match, id: number, dog: Dog, visibility: number) {
    const flight = match.flight;
    const s = flight?.seats[id];
    if (!flight || !s) return;
    const chute = this.chutes[s.id];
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
    const roll = air * land * (s.bank * 0.18 + 0.038 * sin(3 * t + s.id));
    const pitch =
      air *
      land *
      (0.46 * (1 - s.canopy) - 0.108 * s.canopy + 0.038 * cos(2 * t + s.id));
    dog.root.rotation.z = roll;
    dog.root.rotation.x = pitch;
    chute.root.position.copy(dog.root.position);
    chute.root.rotation.copy(dog.root.rotation);
    chute.update(t + 0.13 * s.id, s.canopy, s.bank);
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
