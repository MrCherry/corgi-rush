import { beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Vector3 } from "three";
import { FollowCamera } from "../src/royale/camera";
import { Match, still, type Command } from "../src/royale/match";
import { createSession } from "../src/royale/online/sync";
import { Motion } from "../src/royale/motion";
import { step } from "../src/royale/physics";
import { elevationAt } from "../src/royale/ground";
import { doorsOpen } from "../src/royale/drop";

beforeAll(async () => {
  await R.init();
});

function startRoom(humans: number, bots: boolean, fly = true) {
  const matches = Array.from({ length: humans }, () => new Match(246, 1));
  let peak = 0;

  const sessions = matches.map((match, id) =>
    createSession(
      match,
      id,
      humans,
      bots,
      (to, data) => sessions[to].receive(id, data),
      (data) => {
        peak = Math.max(peak, data.byteLength);
        for (const guest of sessions.slice(1)) guest.receive(id, data);
      },
    ),
  );
  if (fly) for (const m of matches) m.flyIn();

  function tick(commands: Command[] = []) {
    for (const m of matches) m.events.length = 0;
    sessions.forEach((s, i) => s.advance(commands[i] ?? still));
  }
  return {
    matches,
    sessions,
    tick,
    peak: () => peak,
    close: () => matches.forEach((m) => m.dispose()),
  };
}

it.each([
  [2, false],
  [2, true],
  [16, false],
  [16, true],
] as const)(
  "gives %i players independent exits, chutes and local views with fill %s",
  (humans, bots) => {
    const room = startRoom(humans, bots);
    const [host, guest] = room.matches;
    try {
      for (let i = 0; i < Math.ceil((doorsOpen + 1) * 60); i++) room.tick();
      expect(host.alive).toBe(bots ? 16 : humans);
      expect(host.flight!.seats.slice(0, humans).every((s) => s.aboard)).toBe(
        true,
      );

      room.tick(room.matches.map(() => ({ ...still, jump: true })));
      for (let i = 0; i < 120; i++) room.tick();
      expect(
        host.flight!.seats.slice(0, humans).every((s) => s.canDeploy),
      ).toBe(true);

      room.tick(room.matches.map((_, i) => ({ ...still, deploy: i !== 0 })));
      for (let i = 0; i < 60; i++) room.tick();
      for (const [id, m] of room.matches.entries()) {
        expect(m.flight!.player.canopy).toBe(id ? 1 : 0);
        expect(m.player.pos.x).toBeCloseTo(host.pups[id].pos.x, 1);
      }

      for (let i = 0; i < 180 && !host.done; i++) room.tick();
      expect(guest.pups[1].alive).toBe(false);
      expect(guest.player.alive).toBe(true);
      expect(guest.done).toBe(!bots && humans === 2);
      expect(room.peak()).toBeLessThan(4096);
    } finally {
      room.close();
    }
  },
);

it("applies guest bites once with player damage, remaps notices and shows the tumble", () => {
  const room = startRoom(2, false, false);
  const [host, guest] = room.matches;
  try {
    for (const [id, p] of host.pups.slice(0, 2).entries()) {
      p.body.setTranslation(
        {
          x: 0,
          y: elevationAt(host.region, 0, id * 1.25) + 0.52,
          z: id * 1.25,
        },
        true,
      );
      p.facing = id ? Math.PI : 0;
    }

    room.tick([still, { ...still, bite: true }]);
    const events = [];
    for (let i = 0; i < 20; i++) {
      room.tick();
      events.push(...guest.events);
    }

    expect(host.player.hp).toBe(75);
    expect(guest.pups[1].hp).toBe(75);
    expect(guest.pups[1].tumble?.pose().length).toBeGreaterThan(1);
    expect(events.filter((e) => e.kind === "hit")).toMatchObject([
      { id: 1, source: 0, value: 25 },
    ]);
    expect(host.pups[1].cooldown).toBeLessThan(0.54);
  } finally {
    room.close();
  }
});

function shoveGuest(room: ReturnType<typeof startRoom>, side: number) {
  const host = room.matches[0];
  const pup = host.pups[1];
  pup.facing = 0;
  pup.body.setTranslation(
    { x: 0, y: elevationAt(host.region, 0, 0) + 0.52, z: 0 },
    true,
  );
  for (let i = 0; i < 3; i++) room.tick();

  pup.body.applyImpulse({ x: side * 36, y: 0, z: 0 }, true);
  for (let i = 0; i < 3; i++) room.tick();
  return pup.balance.lean;
}

it.each([-1, 1])(
  "shows a guest bracing against a shove from side %i and recovering",
  (side) => {
    const room = startRoom(2, false, false);
    const guest = room.matches[1];
    try {
      const lean = shoveGuest(room, side);
      expect(lean * side).toBeGreaterThan(0.1);
      expect(guest.player.balance.lean).toBeCloseTo(lean / 3, 2);

      for (let i = 0; i < 2; i++) room.tick();
      const motion = new Motion();
      motion.capture(guest, true);
      motion.sample(guest, 1);
      expect(motion.dogs[0].pose.brace).toBeCloseTo(lean, 2);
      expect(motion.dogs[1].pose.brace).toBeCloseTo(0, 2);

      for (let i = 0; i < 60; i++) room.tick();
      motion.capture(guest);
      motion.sample(guest, 1);
      expect(motion.dogs[0].pose.brace).toBeCloseTo(0, 2);
    } finally {
      room.close();
    }
  },
);

it("shows the same moving ring and next destination across a storm phase boundary", () => {
  const room = startRoom(2, false);
  const [host, guest] = room.matches;
  try {
    const end = host.nextCircle!.end;
    for (let i = 0; i < end / step; i++) host.time += step;
    for (let i = 0; i < 3; i++) room.tick();
    expect(guest.nextCircle).toEqual(host.nextCircle);
    expect(guest.center).toEqual(host.center);
    expect(guest.radius).toBe(host.radius);

    host.time += step;
    for (let i = 0; i < 5; i++) room.tick();
    expect(guest.nextCircle).toEqual(host.nextCircle);
    expect(guest.center).toEqual(host.center);
    expect(guest.radius).toBe(host.radius);
  } finally {
    room.close();
  }
});

it.each([false, true])(
  "handles guest departure during the drop with fill %s",
  (bots) => {
    const room = startRoom(3, bots);
    const [host, guest] = room.matches;
    try {
      room.sessions[0].departed(2);
      for (let i = 0; i < 6; i++) room.tick();
      for (const m of [host, guest]) {
        expect(m.alive).toBe(bots ? 16 : 2);
        expect(m.pups[2].human).toBe(false);
        expect(m.flight!.seats[2].aboard).toBe(bots);
      }
      room.sessions[0].departed(1);
      room.tick();
      expect(host.done).toBe(!bots);
    } finally {
      room.close();
    }
  },
);

it("keeps an eliminated player in the results when they leave a room with bots", () => {
  const room = startRoom(3, true, false);
  const [host] = room.matches;
  try {
    host.crash(host.pups[1]);
    room.sessions[0].departed(1);
    room.tick();
    expect(host.pups[1].human).toBe(true);
    expect(host.pups[1].eliminatedBy).toBe(-3);
  } finally {
    room.close();
  }
});

it("moves between snapshots and replicates loot, balls and cats", () => {
  const room = startRoom(2, false, false);
  const [host, guest] = room.matches;
  try {
    host.snacks[0].wait = 10;
    host.snacks[0].pulled = { by: 1, time: 0 };
    host.terrain.gifts[0].wait = 12;
    host.balls[0].kicker = 1;
    const run = [still, { x: 1, z: 0, sprint: true }];
    for (let i = 0; i < 3; i++) room.tick(run);
    expect(guest.snacks[0].pulled?.by).toBe(0);
    for (let i = 3; i < 32; i++) room.tick(run);

    expect(guest.balls[0].kicker).toBe(0);
    expect(guest.snacks[0].pulled?.by).toBeUndefined();
    expect(guest.snacks[0].wait).toBeTruthy();
    expect(guest.terrain.gifts[0].wait).toBeTruthy();
    expect(guest.cats.residents[0].x).toBeCloseTo(host.cats.residents[0].x, 1);
    const motion = new Motion();
    motion.capture(guest, true);
    const before = guest.player.pos.x;
    room.tick(run);
    motion.capture(guest);
    motion.sample(guest, 0.5);
    expect(motion.dogs[0].at.x).toBeCloseTo((before + guest.player.pos.x) / 2);
    const after = host.pups[1].pos.x;
    expect(guest.player.pos.x).toBeGreaterThan(before);
    expect(guest.player.pos.x).toBeLessThan(after);
    room.tick(run);
    room.tick(run);
    expect(guest.player.pos.x).toBeCloseTo(after, 1);
  } finally {
    room.close();
  }
});

it.each([
  [2, false],
  [2, true],
  [16, false],
  [16, true],
] as const)(
  "finishes a storm with %i humans and fill %s after host elimination",
  (humans, bots) => {
    const room = startRoom(humans, bots, false);
    const [host] = room.matches;
    try {
      host.time = 1000;
      for (const p of host.pups) if (p.alive) p.hp = p.id === 1 ? 100 : 1;
      for (let i = 0; i < 120 && !host.done; i++) room.tick();
      for (const [id, m] of room.matches.entries()) {
        expect(m.done).toBe(true);
        expect(m.alive).toBe(1);
        expect(m.player.alive).toBe(id === 1);
        expect(m.player.place).toBe(host.pups[id].place);
      }
    } finally {
      room.close();
    }
  },
);

it("recovers a lost dance tap, notice and final frame without replaying duplicates", () => {
  const host = new Match(246, 1),
    guest = new Match(246, 1);
  const inputs: ArrayBuffer[] = [],
    frames: ArrayBuffer[] = [];

  const sender = createSession(
    host,
    0,
    2,
    false,
    () => {},
    (data) => frames.push(data),
  );
  const receiver = createSession(
    guest,
    1,
    2,
    false,
    (_, data) => inputs.push(data),
    () => {},
  );
  try {
    receiver.advance({ ...still, dance: true });
    for (let i = 0; i < 5; i++) receiver.advance(still);
    sender.receive(1, inputs[1]);
    sender.receive(1, inputs[1]);
    for (let i = 0; i < 6; i++) {
      host.events.length = 0;
      sender.advance(still);
    }
    expect(host.pups[1].dancing).toBeGreaterThan(0);

    receiver.receive(0, frames[1]);
    receiver.receive(0, frames[0]);
    receiver.receive(0, frames[1]);
    receiver.advance(still);
    expect(guest.events.filter((e) => e.kind === "dance")).toMatchObject([
      { id: 0 },
    ]);

    host.time = 1000;
    host.player.hp = 1;
    host.events.length = 0;
    sender.advance(still);
    for (const frame of frames.slice(3)) receiver.receive(0, frame);
    receiver.advance(still);
    expect(guest.done).toBe(true);
    expect(guest.player.alive).toBe(true);
  } finally {
    host.dispose();
    guest.dispose();
  }
});

function recoverFromBite(room: ReturnType<typeof startRoom>, winner: number) {
  const host = room.matches[0];
  const survivor = host.pups[winner];
  const attacker = host.pups[2];
  for (const [p, z] of [
    [survivor, 90],
    [attacker, 88.75],
  ] as const) {
    const y = elevationAt(host.region, 65, z) + 0.52;
    p.body.setTranslation({ x: 65, y, z }, true);
    p.facing = 0;
  }

  room.tick([still, still, { ...still, bite: true }]);
  for (let i = 0; i < 20; i++) room.tick();
  expect(room.matches[winner].player.tumble).toBeDefined();
  for (let i = 0; i < 90; i++) room.tick();
  expect(room.matches[winner].player.tumble).toBeUndefined();
}

function expectCameraAboveHill(match: Match, rig: FollowCamera) {
  const pos = new Vector3().copy(match.viewpoint.pos);
  rig.track(match.viewpoint, pos, step);
  const aim = rig.center.clone();
  aim.y += 0.46;
  const eye = aim.clone().add(new Vector3(0, 1, 4));
  rig.resolve(match.world, match.region, [], pos, aim, eye, step);

  expect(aim.distanceTo(pos)).toBeLessThan(1);
  const ground = elevationAt(match.region, eye.x, eye.z);
  expect(ground).toBeGreaterThan(3);
  expect(eye.y).toBeGreaterThan(ground + 0.1);
}

function expectFinishAboveHill(match: Match, won: boolean) {
  expect(match.done).toBe(true);
  expect(match.player.alive).toBe(won);

  const rig = new FollowCamera();
  for (let i = 0; i < 84; i++) {
    match.settle();
    expectCameraAboveHill(match, rig);
  }
}

it.each([0, 1])(
  "keeps spectators and winner %i above the hill after a bite and the final elimination",
  (winner) => {
    const room = startRoom(3, false, false);
    try {
      recoverFromBite(room, winner);

      const host = room.matches[0];
      const loser = 1 - winner;
      const spectator = room.matches[loser];
      const rig = new FollowCamera();
      rig.track(
        spectator.player,
        new Vector3().copy(spectator.player.pos),
        step,
      );

      host.time = 1000;
      host.pups[loser].hp = 1;
      for (let i = 0; i < 6; i++) room.tick();
      expect(spectator.player.alive).toBe(false);
      expect(spectator.done).toBe(false);
      expectCameraAboveHill(spectator, rig);

      host.pups[2].hp = 1;
      room.tick();
      for (const [id, m] of room.matches.entries())
        expectFinishAboveHill(m, id === winner);
    } finally {
      room.close();
    }
  },
);
