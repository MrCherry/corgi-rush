import R from "@dimforge/rapier3d-compat";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Match, still, type Command } from "../src/royale/match";
import { covers, houseWorld, shelters } from "../src/royale/shelters";
import { regions } from "../src/royale/regions";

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
