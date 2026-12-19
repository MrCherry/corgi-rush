import { afterEach, beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { stanceSlope } from "../src/royale/locomotion";
import {
  approach,
  cosines,
  crest,
  deckHeight,
  deckY,
  fromLocal,
  halfWidth,
  sines,
} from "../src/royale/ground";
import { houseLocal, houseWorld, shelters } from "../src/royale/shelters";
import { yaw } from "../src/royale/physics";

let match: Match | undefined;

beforeAll(async () => {
  await R.init();
});
afterEach(() => {
  match?.dispose();
  match = undefined;
});

function course(x = 0, z = 14, y = 0, angle = 0) {
  const m = new Match(92, 0);
  match = m;
  m.snacks.length = m.terrain.gifts.length = m.terrain.pads.length = 0;
  m.cats.residents.length = 0;
  for (const dog of m.pups) dog.brain = 100;
  const p = m.player;
  p.facing = angle;
  p.body.setRotation(yaw(angle), true);
  p.body.setTranslation({ x, z, y: y + 0.52 }, true);
  return m;
}

it("starts with a short step, brakes before a reversal and pushes off in the new direction", () => {
  const m = course(),
    p = m.player;
  const forward = { x: 0, z: 1 },
    back = { x: 0, z: -1 };
  m.advance(forward);
  expect(p.velocity.z).toBeGreaterThan(0);
  expect(p.velocity.z).toBeLessThan(1.25);
  for (let i = 1; i < 38; i++) m.advance(forward);
  expect(p.velocity.z).toBeGreaterThan(5.8);
  const start = p.pos;
  const spins: number[] = [];
  let slowest = Infinity,
    skid = 0;
  for (let i = 0; i < 38; i++) {
    m.advance(back);
    spins.push(Math.abs(p.spin));
    slowest = Math.min(slowest, Math.hypot(p.velocity.x, p.velocity.z));
    skid = Math.max(skid, p.pos.z - start.z);
    expect(Math.abs(p.pos.x - start.x)).toBeLessThan(0.45);
  }
  expect(spins[0]).toBeGreaterThan(0);
  expect(spins[0]).toBeLessThan(spins[3]);
  expect(spins[3]).toBeLessThan(spins[8]);
  expect(spins[22]).toBeLessThan(spins[17]);
  expect(slowest).toBeLessThan(0.3);
  expect(skid).toBeLessThan(0.28);
  expect(Math.cos(p.facing)).toBeCloseTo(-1);
  expect(p.velocity.z).toBeLessThan(-5.8);
});

it("walks on light stick input without drifting at rest or during a dead-zone nudge", () => {
  const m = course(),
    p = m.player;
  for (let i = 0; i < 60; i++) m.advance({ x: 0, z: i < 30 ? 0.07 : 0.11 });
  expect(p.pos.z - 14).toBeGreaterThan(0.1);
  expect(p.velocity.z).toBeLessThan(0.7);
  for (let i = 0; i < 60; i++) m.advance({ x: 0, z: 0.23 });
  expect(p.velocity.z).toBeGreaterThan(0.95);
  expect(p.velocity.z).toBeLessThan(1.3);
  for (let i = 0; i < 20; i++) m.advance(still);
  const rest = p.pos.z;
  for (let i = 0; i < 60; i++) m.advance({ x: 0.08, z: 0 });
  expect(p.pos.z).toBeCloseTo(rest, 3);
  expect(p.facing).toBe(0);
});

it("pitches along a ramp, banks across it and ignores the sheer drop at the deck edge", () => {
  const sample = (along: number, across: number, sin: number, cos: number) => {
    const floor = deckY(along);
    return stanceSlope(
      0,
      { ...fromLocal(0, along, across), y: floor + 0.52 },
      floor,
      sin,
      cos,
    );
  };
  const c = cosines[0],
    s = sines[0],
    angle = Math.atan(deckHeight / (approach - crest));
  const uphill = sample(-9, 0, c, -s),
    side = sample(-9, 0, s, c);
  expect(uphill.pitch).toBeCloseTo(-angle, 5);
  expect(uphill.roll).toBeCloseTo(0, 5);
  expect(side.pitch).toBeCloseTo(0, 5);
  expect(side.roll).toBeCloseTo(angle, 5);
  expect(side.dx).toBeCloseTo(uphill.dx, 5);
  expect(side.dz).toBeCloseTo(uphill.dz, 5);
  expect(sample(0, halfWidth - 0.04, s, c).pitch).toBeCloseTo(0, 5);
});

it("keeps running through a steep fast ascent and the transition onto the landing", () => {
  const h = shelters(0)[0],
    loft = h.loft!,
    stair = loft.stairs[0],
    dir = Math.sign(stair.slope);
  const at = houseWorld(h, stair.x, -dir * (stair.d / 2 + 1.23));
  const m = course(at.x, at.z, h.y, h.yaw + (dir === 1 ? 0 : Math.PI)),
    p = m.player;
  p.zoom = 8;
  let peak = 0;
  for (
    let i = 0;
    i < 85 && dir * houseLocal(h, p.pos).z < Math.abs(loft.landing) - 0.05;
    i++
  ) {
    m.advance({ x: dir * h.sin, z: dir * h.cos, sprint: true });
    peak = Math.max(peak, p.velocity.y);
    expect(p.inAir).toBe(false);
  }
  expect(peak).toBeGreaterThan(5);
  expect(p.pos.y - h.y).toBeCloseTo(loft.height + 0.52, 1);
  m.advance({ ...still, jump: true });
  expect(p.inAir).toBe(true);
  expect(p.velocity.y).toBeGreaterThan(5);
});
