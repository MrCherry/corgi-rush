import R from "@dimforge/rapier3d-compat";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, expect, it } from "bun:test";
import { readyLine } from "../src/royale/air/layout";
import { doorsOpen } from "../src/royale/drop";
import { FlightView } from "../src/royale/flight-view";
import { Match, still } from "../src/royale/match";
import { Motion } from "../src/royale/motion";
import { createSession } from "../src/royale/online/sync";

beforeAll(async () => {
  await R.init();
});

function trackFlight(match: Match) {
  const motion = new Motion();
  const view = new FlightView();
  const plane = view.group.getObjectByName("Pelican Express")!;
  const camera = new PerspectiveCamera(55, 16 / 9);
  const aim = new Vector3();
  motion.capture(match, true);

  const flight = match.flight!;
  let previousZ = flight.z;
  const errors = { drift: 0, travel: 0 };

  function capture() {
    motion.capture(match);
    for (const alpha of [0, 0.37, 0.85]) {
      motion.sample(match, alpha);
      view.update(match, motion, alpha, camera, aim, 0, 0, 1, true);
      const expectedZ = previousZ + (flight.z - previousZ) * alpha;
      errors.travel = Math.max(
        errors.travel,
        Math.abs(plane.position.z - expectedZ),
      );
      measureDrift();
    }
    previousZ = flight.z;
  }

  function measureDrift() {
    for (const [i, seat] of flight.seats.entries()) {
      if (!seat.onDeck) continue;
      const dog = motion.dogs[i];
      const waiting = match.pups[i].human && flight.time > doorsOpen + 0.25;
      const row = waiting ? readyLine : dog.pose.rampDistance!;
      const error = Math.hypot(
        dog.at.x - seat.station.x,
        dog.at.y - plane.position.y - 0.52,
        dog.at.z - plane.position.z + row,
      );
      errors.drift = Math.max(errors.drift, error);
    }
  }

  return { capture, errors };
}

function connect(host: Match, guest: Match) {
  const frames: ArrayBuffer[] = [];
  const sender = createSession(
    host,
    0,
    2,
    true,
    () => {},
    (data) => frames.push(data),
  );
  const receiver = createSession(
    guest,
    1,
    2,
    true,
    (_, data) => sender.receive(1, data),
    () => {},
  );

  return function advance(tick: number) {
    sender.advance(still);
    if (tick % 12 === 0 || tick % 12 === 4)
      for (const frame of frames.splice(0)) receiver.receive(0, frame);
    receiver.advance(still);
  };
}

it("keeps the pack on the ramp when guest updates pause and arrive together", () => {
  const host = new Match(246, 0);
  const guest = new Match(246, 0);
  try {
    const advance = connect(host, guest);
    host.flyIn();
    guest.flyIn();
    expect(guest.player.pos).toEqual(host.pups[1].pos);
    expect(guest.pups[1].pos).toEqual(host.player.pos);

    const tracks = [trackFlight(host), trackFlight(guest)];
    for (let tick = 1; tick <= 540; tick++) {
      advance(tick);
      for (const track of tracks) track.capture();
    }

    expect(guest.flight!.time).toBeGreaterThan(8);
    for (const { errors } of tracks) {
      expect(errors.travel).toBeLessThan(1e-6);
      expect(errors.drift).toBeLessThan(1e-6);
    }
  } finally {
    host.dispose();
    guest.dispose();
  }
});
