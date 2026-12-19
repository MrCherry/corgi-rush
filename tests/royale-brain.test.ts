import { afterEach, beforeAll, describe, expect, it, vi } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { covers, houseLocal, houseWorld } from "../src/royale/shelters";
import { decide } from "../src/royale/brain";
import { Match, still, type Pup } from "../src/royale/match";
import {
  below,
  fromLocal,
  local,
  elevationAt,
  deckHeight,
} from "../src/royale/ground";

beforeAll(async () => {
  await R.init();
});
let match: Match;
afterEach(() => match.dispose());

function duel(region = 0, seed = 773) {
  match = new Match(seed, region);
  match.snacks.length = 0;
  match.terrain.gifts.length = 0;
  match.terrain.pads.length = 0;
  match.alive = 2;
  for (const p of match.pups) {
    p.brain = 1000;
    if (p.id > 1) {
      p.place = p.id + 1;
      p.body.setEnabled(false);
    }
  }
  for (const b of match.balls) b.body.setEnabled(false);
  const [self, rival] = match.pups;
  return { self, rival };
}
function set(p: Pup, x: number, z: number, ground = false) {
  const pos = fromLocal(match.region, x, z);
  const y = ground
    ? elevationAt(match.region, pos.x, pos.z)
    : below(match.region, pos.x, pos.z, 99);
  p.body.setTranslation({ ...pos, y: y + 0.52 }, true);
  p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
}

describe("rival decisions", () => {
  it.each([0, 1, 2, 3, 4, 5])(
    "abandons loot and sprints through a nearby exit after a cat strikes in arena %i",
    (region) => {
      const { rival } = duel(region);
      const cat = match.cats.residents[0];
      const h = cat.house;
      const local = houseLocal(h, cat);
      // Start a few steps from the exit. From the middle of the house
      // the second swipe can now land before a rival reaches either door.
      const spawn = houseWorld(
        h,
        0,
        -Math.sign(local.z) * (h.depth / 2 - 1.65),
      );
      rival.body.setTranslation({ ...spawn, y: h.y + 0.52 }, true);
      rival.facing = Math.atan2(cat.x - spawn.x, cat.z - spawn.z);
      const bone = {
        ...houseWorld(h, Math.sign(local.x) * 2.1, local.z),
        y: h.y,
        wait: 0,
      };
      match.snacks.push(bone);
      for (let i = 0; i < 270 && rival.hp === 100; i++) match.advance(still);
      expect(rival.hp).toBe(45);
      for (let i = 0; i < 160 && covers(h, rival.pos, 1); i++)
        match.advance(still);
      expect(covers(h, rival.pos, 1)).toBe(false);
      expect(rival.hp).toBeGreaterThan(0);
      expect(bone.wait).toBe(0);
      expect(
        match.events.some((e) => e.id === rival.id && e.kind === "sprint"),
      ).toBe(true);
    },
  );
  it("charges a vulnerable rival but holds an attack against a shield", () => {
    const { self, rival } = duel();
    set(self, 0, 0);
    set(rival, 1.9, 0);
    self.charge = 100;
    expect(decide(match, self)).toMatchObject({ rage: true, bite: true });
    rival.bubble = 2;
    expect(decide(match, self).bite).toBeFalsy();
  });
  it("saves rage at range and leads a moving opponent", () => {
    const { self, rival } = duel();
    set(self, -4, 0);
    set(rival, 4, 0);
    self.charge = 100;
    rival.body.setLinvel({ ...fromLocal(0, 0, 5), y: 0 }, true);
    const input = decide(match, self);
    const direction = local(0, input.x, input.z);
    expect(input.rage).toBeFalsy();
    expect(direction.x).toBeGreaterThan(0);
    expect(direction.z).toBeGreaterThan(0.03);
  });
  it("picks a low-health counterattack over chasing the nearest healthy dog", () => {
    const { self, rival } = duel();
    set(self, 0, 0);
    set(rival, 3, 0);
    const weak = match.pups[2];
    weak.place = 0;
    weak.body.setEnabled(true);
    weak.hp = 11;
    set(weak, -4.2, 0);
    self.lastAttacker = weak.id;
    self.lastHurt = match.time;
    const input = decide(match, self);
    expect(local(0, input.x, input.z).x).toBeLessThan(0);
  });
  it("finds food while injured and switches back after the pickup disappears", () => {
    const { self, rival } = duel();
    set(self, 0, 0);
    set(rival, 5, 0);
    self.hp = 21;
    match.snacks.push({ ...fromLocal(0, -3.3, 0), wait: 0 });
    const eat = decide(match, self);
    expect(local(0, eat.x, eat.z).x).toBeLessThan(0);
    match.snacks[0].wait = 10;
    const chase = decide(match, self);
    expect(local(0, chase.x, chase.z).x).toBeGreaterThan(0);
  });
  it("breaks away from a target in the storm as the circle closes", () => {
    const { self, rival } = duel();
    set(self, 3, 0);
    set(rival, 7, 0);
    // Place the boundary between the two rivals regardless of map size.
    match.time = 12 + 66 * (1 - 4 / match.size);
    expect(match.radius).toBeCloseTo(4);
    const input = decide(match, self);
    expect(local(0, input.x, input.z).x).toBeLessThan(0);
  });
  it("takes a path around a bumper instead of running straight at it", () => {
    const { self, rival } = duel();
    match.terrain.posts.splice(0, match.terrain.posts.length, {
      ...fromLocal(0, 0, 10),
      r: 0.72,
    });
    set(self, -4, 10);
    set(rival, 4, 10);
    const input = decide(match, self);
    expect(Math.abs(local(0, input.x, input.z).z)).toBeGreaterThan(0.16);
  });
  it("finishes a safe dance but stops to defend against an approaching rival", () => {
    const { self, rival } = duel();
    set(self, 0, 0);
    set(rival, 6, 0);
    self.dancing = 0.9;
    expect(decide(match, self)).toEqual(still);
    set(rival, 1.7, 0);
    expect(decide(match, self).bite).toBe(true);
  });
  it("sidesteps a committed bite aimed at the dog", () => {
    const { self, rival } = duel();
    match.time = 1;
    set(self, 0, 9);
    set(rival, 2.4, 9);
    const v = fromLocal(0, -1, 0);
    rival.facing = Math.atan2(v.x, v.z);
    rival.bite = 0.31;
    match.terrain.posts.length = 0;
    vi.spyOn(match, "random").mockReturnValueOnce(0.5);
    const input = decide(match, self);
    const move = local(0, input.x, input.z);
    expect(input.bite).toBeFalsy();
    expect(move.z).toBeLessThan(-Math.abs(move.x));
  });
  it.each([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [3, 0, 0],
    [4, 0, 0],
    [5, 0, 0],
    [0, -10, 8],
    [1, 10, -10],
    [2, 0, -10],
    [3, -9, -10],
    [4, 9, 8],
    [5, 0, 12],
  ])(
    "runs up a ramp to reach an elevated rival in region %i from (%i, %i)",
    (region, x, z) => {
      const { self, rival } = duel(region);
      set(self, x, z, true);
      set(rival, 0, 0);
      self.charge = 100;
      let input = still;
      let reached = false;
      for (let i = 0; i < 60 * 15; i++) {
        if (i % 9 === 0) input = decide(match, self);
        match.advance(input);
        const pos = self.pos;
        if (pos.y > deckHeight + 0.38 && Math.hypot(pos.x, pos.z) < 2.7) {
          reached = true;
          break;
        }
      }
      expect(
        reached,
        JSON.stringify({
          pos: self.pos,
          at: local(region, self.pos.x, self.pos.z),
        }),
      ).toBe(true);
    },
  );
});
