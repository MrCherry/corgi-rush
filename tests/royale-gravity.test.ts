import { afterEach, beforeAll, beforeEach, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still, type Pup } from "../src/royale/match";
import { below } from "../src/royale/ground";
import { prizes } from "../src/royale/loot";
import { step } from "../src/royale/physics";
import {
  houseLocal,
  houseWorld,
  obstructed,
  shelters,
} from "../src/royale/shelters";

let m: Match;
beforeAll(async () => {
  await R.init();
});
beforeEach(() => {
  m = new Match(92, 0);
  for (const p of m.pups) p.brain = 100;
  m.terrain.gifts.length = m.snacks.length = 0;
});
afterEach(() => m.dispose());

function place(p: Pup, x: number, height = 0) {
  const z = 20;
  const y = below(0, x, z, 90) + 0.52 + height;
  p.body.setTranslation({ x, y, z }, true);
  p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  return y;
}

it("lifts only the dog that takes the feather and restores gravity after 16 seconds", () => {
  const p = m.player,
    q = m.pups[1];
  const base = place(p, 0),
    otherBase = place(q, 4);
  const kind = prizes.findIndex((gift) => gift.key === "feather");
  m.terrain.gifts.push({ x: 0, z: 20, kind, r: 1, wait: 0 });
  m.advance(still);
  expect(p.feather).toBe(16);
  expect(q.feather).toBe(0);
  expect(p.body.gravityScale()).toBeCloseTo(0.4);
  expect(q.body.gravityScale()).toBe(1);
  expect(m.balls[0].body.gravityScale()).toBe(1);
  let high = 0,
    normal = 0,
    floating = 0,
    jumping = 0;
  for (let t = 0; t < 16 / step; t++) {
    q.input = { ...still, jump: !t };
    m.advance(q.input);
    high = Math.max(high, p.pos.y - base);
    normal = Math.max(normal, q.pos.y - otherBase);
    if (p.inAir) floating++;
    if (q.inAir) jumping++;
  }
  expect(high).toBeGreaterThan(normal * 2.3);
  expect(floating).toBeGreaterThan(jumping * 2.3);
  expect(p.hp).toBe(100);
  expect(p.feather).toBe(0);
  expect(p.body.gravityScale()).toBe(1);
});

it("combines with Moon paws and wears off even during a tumble", () => {
  const p = m.player,
    bot = m.pups[1];
  place(p, 0);
  place(bot, 1.55);
  bot.feather = 0.55;
  m.event = 0;
  m.eventLeft = 4;
  m.advance({ ...still, bite: true });
  for (let i = 0; i < 14; i++) m.advance(still);
  expect(m.world.gravity.y).toBe(-10.5);
  expect(bot.tumble).toBeDefined();
  for (const link of bot.tumble!.links)
    expect(link.gravityScale()).toBeCloseTo(0.4);
  for (let i = 0; i < 20; i++) m.advance(still);
  expect(bot.feather).toBe(0);
  for (const link of bot.tumble!.links) expect(link.gravityScale()).toBe(1);
  expect(bot.body.gravityScale()).toBe(1);
  expect(m.world.gravity.y).toBe(-10.5);
});

it("keeps a short drop safe and scales a single impact with the speed of each dog", () => {
  for (const [i, height] of [3.1, 6, 10, 10].entries())
    place(m.pups[i], i * 3, height);
  m.pups[3].bubble = 3;
  for (let i = 0; i < 90; i++) m.advance(still);
  const falls = m.events.filter((e) => e.kind === "fall");
  expect(falls.map((e) => e.id)).toEqual([1, 2]);
  expect(m.player.hp).toBe(100);
  expect(m.pups[1].hp).toBeLessThan(100);
  expect(m.pups[2].hp).toBeLessThan(m.pups[1].hp);
  expect(m.pups[3].hp).toBe(100);
  expect(falls[1].value).toBe(100 - m.pups[2].hp);
});

it.each([false, true])(
  "jumps off a two-storey roof with feather = %s",
  (light) => {
    const h = shelters(0)[28],
      p = m.player;
    expect(h.loft).toBeDefined();
    // Take the open side of the terrace beside the clock tower.
    const edge = houseWorld(h, -3.1, h.depth / 2 - 1.6);
    const y = below(0, edge.x, edge.z, 90);
    p.body.setTranslation({ ...edge, y: y + 0.52 }, true);
    p.facing = h.yaw;
    if (light) p.feather = 16;
    for (let i = 0; i < 210; i++) {
      m.advance(i < 34 ? { x: h.sin, z: h.cos, jump: i === 13 } : still);
      if (p.pos.y < y - 2 && !p.inAir) break;
      expect(p.hp).toBe(100);
    }
    expect(m.events.some((e) => e.id === 0 && e.kind === "jump")).toBe(true);
    expect(p.pos.y).toBeLessThan(y - 5);
    expect(p.inAir).toBe(false);
    if (light) {
      expect(p.hp).toBe(100);
      expect(p.sore).toBe(0);
    } else {
      expect(p.hp).toBeGreaterThan(45);
      expect(p.hp).toBeLessThan(85);
      expect(p.sore).toBe(0.9);
    }
    for (let i = 0; i < 60; i++) m.advance(still);
    expect(p.sore).toBe(0);
    expect(
      m.events.filter((e) => e.id === 0 && e.kind === "fall"),
    ).toHaveLength(light ? 0 : 1);
  },
);

it("reports a lethal fall separately from a chute failure, storm or bite", () => {
  const p = m.player;
  p.hp = 8;
  place(p, 0, 9);
  p.lastAttacker = 1;
  p.lastHurt = 0;
  for (let i = 0; i < 90; i++) m.advance(still);
  expect(p.alive).toBe(false);
  expect(m.pups[1].kos).toBe(0);
  expect(m.events.filter((e) => e.id === 0)).toMatchObject([
    { kind: "fall", value: 8 },
    { kind: "out", source: -4 },
  ]);
});

it("blocks a run through the clock tower while keeping the roof beside it playable", () => {
  const h = shelters(0)[28],
    p = m.player;
  const entry = houseWorld(h, 0, 1.5);
  const roof = below(0, entry.x, entry.z, 90);
  const start = { ...entry, y: roof + 0.52 };
  const beyond = { ...houseWorld(h, 0, h.depth / 2 + 1), y: start.y };
  expect(obstructed(0, start, beyond)).toBe(true);
  p.body.setTranslation(start, true);
  p.facing = h.yaw;
  for (let f = 0; f < 80; f++) m.advance({ x: h.sin, z: h.cos, sprint: true });
  const local = houseLocal(h, p.pos);
  expect(local.z).toBeGreaterThan(2.5);
  expect(local.z).toBeLessThan(h.depth / 2 - 1.85);
  expect(p.inAir).toBe(false);
  expect(p.hp).toBe(100);
});
