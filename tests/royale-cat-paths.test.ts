import { expect, it } from "bun:test";
import { CatRoom } from "../src/royale/cat-hideouts";
import { type Place } from "../src/royale/cat-paths";
import { regions } from "../src/royale/regions";
import { contains, surface } from "../src/royale/lofts";
import {
  crossesWall,
  houseLocal,
  houseWorld,
  shelters,
  type Shelter,
} from "../src/royale/shelters";
import type { Gift } from "../src/royale/loot";

function make(h: Shelter, roll: number) {
  const spot = h.loft?.prize ?? { x: h.width * 0.19, z: h.depth * 0.16 };
  const chest: Gift = {
    ...houseWorld(h, spot.x, spot.z),
    house: h,
    kind: 0,
    wait: 0,
    r: 1,
  };
  return { room: new CatRoom(h, [], [chest], () => roll), chest };
}

const dist = (a: Place, b: Place) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const at = (h: Shelter, x: number, z: number, y = 0) => ({
  ...houseWorld(h, x, z),
  y: h.y + y + 0.52,
});

function follow(
  h: Shelter,
  room: CatRoom,
  chest: Gift,
  start: Place,
  target: Place,
  goal = target === room.home ? target : { ...target, y: target.y - 0.52 },
) {
  const cat = { ...start };
  const loft = h.loft;
  const localChest = houseLocal(h, chest);
  for (let i = 0; i < 650; i++) {
    const next = room.next(cat, target);
    const length = dist(next, cat);
    if (length < 0.001) break;
    const before = { ...cat };
    const k = Math.min(1, 0.13 / length);
    cat.x += (next.x - cat.x) * k;
    cat.z += (next.z - cat.z) * k;
    cat.y += (next.y - cat.y) * k;
    cat.y = room.height(cat);
    const p = houseLocal(h, cat);
    if (
      Math.abs(p.z) > h.depth / 2 - 0.8599 ||
      Math.abs(cat.y - before.y) > 0.16 ||
      crossesWall(h, before, cat, 0.38)
    )
      throw Error("wall or jump " + JSON.stringify({ p, cat, next, before }));
    const level = cat.y - h.y;
    for (const s of loft?.solids ?? []) {
      if (s.kind !== "counter" && s.kind !== "banister" && s.kind !== "rail")
        continue;
      const top = surface(s, p.z);
      if (
        level < top &&
        level + 0.9 > top - s.thickness &&
        contains(s, p, 0.28)
      )
        throw Error("furniture " + JSON.stringify({ p, s, level }));
    }
    if (
      Math.abs(level - (loft?.height ?? 0)) < 0.6 &&
      Math.abs(p.x - localChest.x) < 0.8 &&
      Math.abs(p.z - localChest.z) < 0.72
    )
      throw Error("chest " + JSON.stringify({ p, localChest }));
    if (dist(cat, goal) < 0.002) break;
  }
  if (Math.hypot(cat.x - goal.x, cat.z - goal.z) > 0.02)
    throw Error(
      "stuck " +
        JSON.stringify({
          from: houseLocal(h, start),
          at: houseLocal(h, cat),
          goal: houseLocal(h, goal),
          next: houseLocal(h, room.next(cat, target)),
          level: cat.y - h.y,
          style: h.style,
          loft: !!h.loft,
        }),
    );
  return cat;
}

it.each(regions.map((r, i) => [i, r.name] as const))(
  "guards both doors without crossing the thresholds on map %i (%s)",
  (region) => {
    for (const h of shelters(region))
      for (const roll of [0.1, 0.55, 0.92]) {
        const { room, chest } = make(h, roll);
        const middle = at(h, 0, 0);
        let cat = follow(h, room, chest, room.home, middle);
        for (const sign of [-1, 1]) {
          const out = at(h, 0, sign * (h.depth / 2 + 1.6));
          const stop = {
            ...houseWorld(h, 0, sign * (h.depth / 2 - 0.86)),
            y: h.y,
          };
          cat = follow(h, room, chest, cat, out, stop);
          expect(dist(cat, stop)).toBeLessThan(0.01);
          expect(room.canPounce(cat, out)).toBe(false);
          cat = follow(h, room, chest, cat, room.home);
        }
        expect(dist(cat, room.home)).toBeLessThan(0.01);
      }
  },
);

it("uses the stair lane, including the return from an upper ambush", () => {
  for (const h of shelters(0)) {
    const loft = h.loft;
    if (!loft) continue;
    const { room, chest } = make(h, 0.1);
    expect(room.home.y - h.y).toBeCloseTo(loft.height);
    const stair = loft.stairs[0];
    const half = at(h, stair.x, 0, stair.top);
    const foot = at(h, 0, 0);
    let cat = follow(h, room, chest, room.home, half);
    expect(cat.y - h.y).toBeCloseTo(stair.top);
    cat = follow(h, room, chest, cat, foot);
    expect(cat.y).toBeCloseTo(h.y);
    cat = follow(h, room, chest, cat, room.home);
    expect(cat.y).toBeCloseTo(h.y + loft.height);
  }
});

it("can cross a gallery beyond its supply case and return to the nearest staircase", () => {
  for (const h of shelters(0)) {
    const loft = h.loft;
    if (!loft) continue;
    const { room, chest } = make(h, 0.1);
    const stair = loft.stairs[0];
    const otherSide = at(h, -stair.x, loft.landing, loft.height);
    let cat = follow(h, room, chest, room.home, otherSide);
    if (loft.stairs.length === 1) {
      const farSide = at(h, -stair.x, -loft.landing, loft.height);
      cat = follow(h, room, chest, cat, farSide);
    }
    cat = follow(h, room, chest, cat, at(h, 0, 0));
    expect(cat.y).toBeCloseTo(h.y);
  }
});

it("allows a direct pounce down an aisle up to the inside of a door", () => {
  for (const h of shelters(0)) {
    const { room } = make(h, 0.55);
    const from = { ...houseWorld(h, 0, 0), y: h.y };
    for (const sign of [-1, 1]) {
      const target = at(h, 0, sign * (h.depth / 2 - 0.4));
      expect(room.canPounce(from, target)).toBe(true);
      const projected = room.next(from, target);
      expect(houseLocal(h, projected).z).toBeCloseTo(
        sign * (h.depth / 2 - 0.86),
      );
    }
  }
});

it("rejects a pounce across chests, service counters, stairs and different floors", () => {
  for (const h of shelters(0)) {
    const { room, chest } = make(h, 0.1);
    const loft = h.loft,
      y = loft?.height ?? 0;
    const box = houseLocal(h, chest);
    const from = { ...houseWorld(h, box.x - 1.42, box.z), y: h.y + y };
    expect(room.canPounce(from, at(h, box.x + 1.42, box.z, y))).toBe(false);
    if (!loft) continue;
    const stair = loft.stairs[0];
    const middle = at(h, stair.x, 0, stair.top);
    const foot = { ...houseWorld(h, 0, 0), y: h.y };
    const landing = { ...houseWorld(h, stair.x, loft.landing), y: h.y + y };
    expect(room.canPounce(foot, at(h, 0, loft.landing, y))).toBe(false);
    expect(
      room.canPounce(landing, at(h, stair.x * 0.72, loft.landing, y)),
    ).toBe(true);
    expect(
      room.canPounce(
        { ...middle, y: middle.y - 0.52 },
        at(h, stair.x, 0.5, surface(stair, 0.5)),
      ),
    ).toBe(false);
    const counter = loft.solids.find((s) => s.kind === "counter");
    if (counter)
      expect(
        room.canPounce(foot, at(h, counter.x + Math.sign(counter.x) * 1.3, 0)),
      ).toBe(false);
  }
});
