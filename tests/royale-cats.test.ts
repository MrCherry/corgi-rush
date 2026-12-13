import R from "@dimforge/rapier3d-compat";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Match, still, type Command } from "../src/royale/match";
import { contains } from "../src/royale/lofts";
import {
  covers,
  houseLocal,
  houseWorld,
  shelters,
} from "../src/royale/shelters";
import { regions } from "../src/royale/regions";
import { swat } from "../src/royale/cat-swat";
import { step } from "../src/royale/physics";

beforeAll(async () => {
  await R.init();
});
const matches: Match[] = [];
afterEach(() => {
  for (const m of matches.splice(0)) m.world.free();
});

function round(seed = 92, region = 0) {
  const match = new Match(seed, region);
  matches.push(match);
  match.pups.forEach((p) => (p.brain = 100));
  return match;
}

function encounter() {
  const m = round();
  m.terrain.gifts.length = m.snacks.length = 0;
  const cat = m.cats.residents.find((c) => c.house.loft)!;
  const h = cat.house;
  const player = m.player;
  const place = (point: { x: number; z: number }, height = 0) => {
    player.body.setTranslation({ ...point, y: h.y + 0.52 + height }, true);
    player.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  };
  const advance = (n: number, command: Command = still) => {
    for (let i = 0; i < n && player.alive; i++) m.advance(command);
  };
  const home = { x: cat.x, z: cat.z };
  place({
    x: cat.x + 1.15 * Math.sin(cat.yaw),
    z: cat.z + 1.15 * Math.cos(cat.yaw),
  });
  player.facing = cat.yaw + Math.PI;
  return { m, player, cat, h, place, advance, home };
}

it.each(regions.map((r, i) => [i, r.name] as const))(
  "hides one resident in a subset of homes on map %i (%s)",
  (region) => {
    const homes = shelters(region);
    const draw = (seed: number) =>
      round(seed, region)
        .cats.residents.map((c) => {
          expect(covers(c.house, c, -0.75)).toBe(true);
          expect(c.y).toBe(c.house.y);
          const h = c.house;
          const local = houseLocal(h, c);
          const panel = h.walls.find((w) => w.z !== 0)!;
          const halfDoor = Math.abs(panel.x) - panel.w / 2;
          expect(Math.abs(local.x)).toBeGreaterThan(halfDoor + 0.5);
          expect(h.width / 2 - Math.abs(local.x)).toBeLessThan(1.5);
          const counter = h.loft?.solids.find((w) => w.kind === "counter");
          if (counter) {
            expect(Math.sign(local.x)).toBe(Math.sign(counter.x));
            expect(Math.abs(local.x)).toBeGreaterThan(
              Math.abs(counter.x) + counter.w / 2 + 0.6,
            );
          } else expect(Math.abs(local.z)).toBeGreaterThan(h.depth / 2 - 1.5);
          expect(c.crouch).toBe(1);
          expect(c.appearance).toBeGreaterThanOrEqual(0);
          expect(c.appearance).toBeLessThan(8);
          return homes.indexOf(c.house);
        })
        .sort((a, b) => a - b);
    const first = draw(143);
    expect(first).toHaveLength(Math.round(homes.length * 0.3));
    expect(new Set(first).size).toBe(first.length);
    expect(draw(143)).toEqual(first);
    expect(draw(723)).not.toEqual(first);
  },
);

it("warns before attacking, alternates paws and can eliminate a biting corgi", () => {
  const { m, cat, player, advance } = encounter();
  advance(26);
  expect(m.events.filter((e) => e.kind === "hiss" && !e.id)).toHaveLength(1);
  expect(cat.anger).toBeGreaterThan(0.5);
  expect(player.hp).toBe(100);
  const paws: number[] = [];
  for (let i = 0; i < 320 && player.alive; i++) {
    const before = player.hp;
    advance(1, { ...still, bite: true });
    if (player.hp < before) paws.push(cat.side);
  }
  expect(paws).toEqual([-1, 1, -1, 1]);
  expect(
    m.events.filter((e) => e.kind === "catHit" && !e.id).map((e) => e.value),
  ).toEqual([27, 27, 27, 19]);
  expect(player.alive).toBe(false);
  expect(m.events).toContainEqual(
    expect.objectContaining({ kind: "out", id: 0, source: -2 }),
  );
  expect(m.cats.residents).toContain(cat);
  expect(m.alive).toBe(m.pups.length - 1);
  expect(m.pups.every((p) => !p.kos)).toBe(true);
});

it("plays the swish at the top and applies one hit on the downstroke", () => {
  const { m, cat, player, advance } = encounter();
  for (let i = 0; i < 90 && player.hp === 100; i++) {
    const previous = cat.swipe;
    const start = m.events.length;
    advance(1);
    for (const e of m.events.slice(start)) {
      if (e.id !== 0 || (e.kind !== "swipe" && e.kind !== "catHit")) continue;
      const key = e.kind === "swipe" ? swat.apex : swat.contact;
      expect(previous).toBeLessThan(key);
      expect(cat.swipe).toBeGreaterThanOrEqual(key);
      expect(cat.swipe - key).toBeLessThanOrEqual(step / swat.duration);
    }
  }
  expect(player.hp).toBe(73);
  advance(17);
  expect(
    m.events
      .filter((e) => e.id === 0 && (e.kind === "swipe" || e.kind === "catHit"))
      .map((e) => e.kind),
  ).toEqual(["swipe", "catHit"]);
});

it("blocks swipes with a pearl shield and never makes a cat a dance or bite target", () => {
  const { m, player, advance, cat } = encounter();
  player.bubble = 5;
  advance(1, { ...still, dance: true });
  advance(125);
  advance(60, { ...still, bite: true });
  expect(m.events.some((e) => e.kind === "pulse" && !e.id)).toBe(true);
  expect(
    m.events.filter((e) => e.kind === "swipe" && !e.id).length,
  ).toBeGreaterThan(2);
  expect(player.hp).toBe(100);
  expect(cat.anger).toBe(1);
  expect(player.kos).toBe(0);
});

it("checks range on the contact frame and calms down after the dog escapes", () => {
  const { cat, player, advance, h, place, home } = encounter();
  for (let i = 0; i < 72 && !cat.swipe; i++) advance(1);
  expect(cat.swipe).toBeGreaterThan(0);
  place(houseWorld(h, 0, h.depth / 2 + 1));
  advance(154);
  expect(player.hp).toBe(100);
  expect(cat.anger).toBe(0);
  expect(Math.hypot(cat.x - home.x, cat.z - home.z)).toBeLessThan(0.02);
});

it("does not react to airborne dogs or attack through the roof, upper floor or exterior walls", () => {
  const { cat, m, player, h, place } = encounter();
  const idle = () => {
    for (let i = 0; i < 120; i++) m.cats.step(m);
    expect(cat.anger).toBe(0);
  };
  player.descending = true;
  idle();
  player.descending = false;
  place(cat, h.loft!.height);
  idle();
  place(cat, h.height + 0.5);
  idle();
  Object.assign(cat, houseWorld(h, h.width / 2 - 0.6, 0));
  place(houseWorld(h, h.width / 2 + 0.5, 0));
  idle();
  expect(m.events.some((e) => e.kind === "hiss" && !e.id)).toBe(false);
  expect(player.hp).toBe(100);
});

it("can finish a stationary dog after chasing it around the ground floor", () => {
  const { m, player, cat, h, place, advance, home } = encounter();
  place(h);
  advance(330);
  expect(player.alive).toBe(false);
  expect(m.events.filter((e) => e.kind === "catHit" && !e.id)).toHaveLength(4);
  expect(Math.hypot(cat.x - home.x, cat.z - home.z)).toBeGreaterThan(0.35);
  expect(covers(h, cat, -0.6)).toBe(true);
});

it("allows a timed jump over a swipe and checks for a new target after recovery", () => {
  const { cat, player, advance } = encounter();
  for (let i = 0; i < 72 && !cat.swipe; i++) advance(1);
  expect(cat.swipe).toBeGreaterThan(0);
  advance(1, { ...still, jump: true });
  advance(16);
  expect(player.inAir).toBe(true);
  expect(player.hp).toBe(100);
  advance(74);
  expect(player.hp).toBeLessThan(100);
});

it("shuffles eight coat variants without replacement using the round seed", () => {
  const order = (seed: number) =>
    round(seed).cats.residents.map((c) => c.appearance);
  const a = order(123);
  expect([...a.slice(0, 8)].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(new Set(a.slice(8)).size).toBe(a.length - 8);
  expect(order(123)).toEqual(a);
  expect(order(321)).not.toEqual(a);
});

it.each(regions.map((r, i) => [i, r.name] as const))(
  "leaves cover only for an intruder and returns around obstacles on map %i (%s)",
  (region) => {
    const m = round(619, region);
    const p = m.player;
    for (const cat of m.cats.residents) {
      const h = cat.house;
      const home = { x: cat.x, z: cat.z, yaw: cat.yaw };
      const place = (z: number) => {
        p.body.setTranslation({ ...houseWorld(h, 0, z), y: h.y + 0.52 }, true);
        p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      };
      const obstacles = (h.loft?.solids ?? []).filter(
        (s) => s.kind === "stair" || s.kind === "counter",
      );
      const chest = m.terrain.gifts.find((g) => g.house === h)!;
      const tick = () => {
        cat.update(m, [{ p, pos: p.pos }]);
        const local = houseLocal(h, cat);
        if (
          !covers(h, cat, -1) ||
          obstacles.some((w) => contains(w, local, 0.6)) ||
          (!h.loft &&
            contains({ ...houseLocal(h, chest), w: 1.04, d: 0.9 }, local, 0.6))
        )
          throw new Error("cat overlapped a wall, stair, counter or chest");
      };
      m.events.length = 0;
      p.hp = 100;
      for (const side of [-1, 1]) {
        place(side * (h.depth / 2 + 0.05));
        for (let i = 0; i < 60; i++) tick();
        expect(cat.crouch).toBe(1);
        expect(cat.anger).toBe(0);
      }
      expect(m.events).toHaveLength(0);
      place(0);
      for (let i = 0; i < 270 && p.hp === 100; i++) tick();
      expect(p.hp).toBe(73);
      expect(cat.crouch).toBe(0);
      expect(m.events.find((e) => e.kind === "hiss")).toBeTruthy();
      expect(m.events.find((e) => e.kind === "swipe")).toBeTruthy();
      place(h.depth / 2 + 1);
      for (let i = 0; i < 420; i++) tick();
      expect(cat.crouch).toBe(1);
      expect(cat.anger).toBe(0);
      expect(cat.x).toBeCloseTo(home.x);
      expect(cat.z).toBeCloseTo(home.z);
      expect(Math.cos(cat.yaw - home.yaw)).toBeCloseTo(1);
    }
  },
);

it("keeps residents, their shadows and fight cues private to the occupied house", () => {
  const m = round();
  const player = m.player;
  const [cat, other] = m.cats.residents;
  const h = cat.house;
  const listen = (kind: "swipe" | "hiss" | "catHit", source = cat) =>
    m.cats.audible(player, {
      kind,
      id: 2,
      x: source.x,
      y: source.y + 0.5,
      z: source.z,
    });
  const move = (x: number, z: number, level = 0.52) =>
    player.body.setTranslation(
      { ...houseWorld(h, x, z), y: h.y + level },
      true,
    );
  for (const sign of [-1, 1]) {
    for (const [x, z] of [
      [0, sign * (h.depth / 2 - 0.05)],
      [sign * (h.width / 2 + 0.1), 0],
    ]) {
      move(x, z);
      expect(m.cats.residentFor(player)).toBeUndefined();
      expect(listen("hiss")).toBe(false);
      expect(listen("swipe")).toBe(false);
      expect(listen("catHit")).toBe(false);
    }
    move(0, sign * (h.depth / 2 - 0.5));
    expect(m.cats.residentFor(player)).toBe(cat);
    expect(listen("hiss")).toBe(true);
    expect(listen("hiss", other)).toBe(false);
  }
  move(0, 0, h.height + 0.5);
  expect(m.cats.residentFor(player)).toBeUndefined();
  move(0, 0);
  player.descending = true;
  expect(m.cats.residentFor(player)).toBeUndefined();
});
