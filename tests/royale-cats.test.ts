import R from "@dimforge/rapier3d-compat";
import { SkinnedMesh } from "three";
import { afterEach, beforeAll, expect, it } from "bun:test";
import { Match, still, type Command } from "../src/royale/match";
import { CatView } from "../src/royale/cat-view";
import { below } from "../src/royale/ground";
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
  const cat = m.cats.residents.find((c) => c.house.loft && c.y === c.house.y)!;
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
          expect(c.y).toBeCloseTo(below(region, c.x, c.z, c.y + 0.1));
          const h = c.house;
          const local = houseLocal(h, c);
          // Allow a sightline from the doorway. The central aisle stays clear.
          expect(Math.abs(local.x)).toBeGreaterThan(1.45);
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
  advance(10);
  expect(m.events.filter((e) => e.kind === "hiss" && !e.id)).toHaveLength(1);
  expect(cat.anger).toBeGreaterThan(0.5);
  expect(player.hp).toBe(100);
  const paws: number[] = [];
  for (let i = 0; i < 320 && player.alive; i++) {
    const before = player.hp;
    advance(1, { ...still, bite: true });
    if (player.hp < before) paws.push(cat.side);
  }
  expect(paws).toEqual([-1, 1]);
  expect(
    m.events.filter((e) => e.kind === "catHit" && !e.id).map((e) => e.value),
  ).toEqual([55, 45]);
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
  expect(player.hp).toBe(45);
  advance(12);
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
  place(houseWorld(h, 0, h.depth / 2 + 3.2));
  advance(154);
  expect(player.hp).toBe(100);
  expect(cat.anger).toBe(0);
  expect(Math.hypot(cat.x - home.x, cat.z - home.z)).toBeLessThan(0.02);
});

it("ignores dogs under parachute, on the roof or outside a solid wall", () => {
  const { cat, m, player, h, place } = encounter();
  const idle = () => {
    for (let i = 0; i < 120; i++) m.cats.step(m);
    expect(cat.anger).toBe(0);
  };
  player.descending = true;
  idle();
  player.descending = false;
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
  expect(m.events.filter((e) => e.kind === "catHit" && !e.id)).toHaveLength(2);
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
        (s) => s.kind === "counter",
      );
      const chest = m.terrain.gifts.find((g) => g.house === h)!;
      const tick = () => {
        cat.update(m, [{ p, pos: p.pos }]);
        const local = houseLocal(h, cat);
        if (
          !covers(h, cat, -0.5) ||
          obstacles.some((w) => contains(w, local, 0.6)) ||
          (!h.loft &&
            contains({ ...houseLocal(h, chest), w: 1.04, d: 0.9 }, local, 0.6))
        )
          throw new Error("cat overlapped a wall, counter or chest");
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
      expect(p.hp).toBe(45);
      expect(cat.crouch).toBe(0);
      expect(m.events.find((e) => e.kind === "hiss")).toBeTruthy();
      expect(m.events.find((e) => e.kind === "swipe")).toBeTruthy();
      place(h.depth / 2 + 3.2);
      for (let i = 0; i < 420; i++) tick();
      expect(cat.crouch).toBe(1);
      expect(cat.anger).toBe(0);
      expect(cat.x).toBeCloseTo(home.x);
      expect(cat.z).toBeCloseTo(home.z);
      expect(Math.cos(cat.yaw - home.yaw)).toBeCloseTo(1);
    }
  },
);

it("keeps every resident and paw shadow in the scene across both thresholds", () => {
  const match = round();
  const view = new CatView();
  const residents = match.cats.residents;
  const [cat] = residents;
  const h = cat.house;
  view.start(match.cats);
  view.update(match.cats, match.region, 0);
  const roots = view.group.children.filter((o) => o.visible);
  expect(roots).toHaveLength(10);
  expect(new Set(roots.map((root) => root.children[0])).size).toBe(
    residents.length,
  );
  const model = roots[0];
  for (const sign of [-1, 1]) {
    const z = (sign * h.depth) / 2;
    match.player.body.setTranslation(
      { ...houseWorld(h, 0, z + sign * 3.1), y: h.y + 0.52 },
      true,
    );
    for (const offset of [-1.4, -0.01, 0.01, 1.4]) {
      Object.assign(cat, houseWorld(h, 0, z + sign * offset));
      view.update(match.cats, match.region, 2 + offset);
      expect(model.visible).toBe(true);
      expect(model.position.x).toBeCloseTo(cat.x);
      expect(model.position.z).toBeCloseTo(cat.z);
      expect(model.children).toHaveLength(2);
      expect(model.children.every((child) => child.visible)).toBe(true);
    }
  }
  view.start();
  expect(view.group.children.every((o) => !o.visible)).toBe(true);
  view.start(match.cats);
  expect(view.group.children.filter((o) => o.visible)).toEqual(roots);
});

it.each([-1, 1])(
  "pursues up to exit %i and never strikes a dog across the threshold",
  (sign) => {
    const match = round();
    const cat = match.cats.residents.find((c) => !c.house.loft)!;
    const h = cat.house,
      p = match.player;
    const place = (gap: number) => {
      const at = houseWorld(h, 0, sign * (h.depth / 2 + gap));
      p.body.setTranslation({ ...at, y: h.y + 0.52 }, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    };
    p.facing = h.yaw + (sign === 1 ? 0 : Math.PI);
    const tick = () => cat.update(match, [{ p, pos: p.pos }]);
    place(1);
    for (let i = 0; i < 60; i++) tick();
    expect(cat.anger).toBe(0);
    place(-0.55);
    for (let i = 0; i < 140 && !cat.swipe; i++) {
      tick();
      expect(covers(h, cat, -0.8)).toBe(true);
    }
    expect(cat.swipe).toBeGreaterThan(0);
    expect(match.events.some((e) => e.kind === "hiss")).toBe(true);
    place(0.1);
    for (let i = 0; i < 360; i++) {
      tick();
      expect(covers(h, cat, -0.8)).toBe(true);
    }
    expect(cat.crouch).toBe(1);
    expect(p.hp).toBe(100);
  },
);

it("takes the stairs before hitting an intruder below the landing", () => {
  const m = round();
  const cat = m.cats.residents.find((c) => c.y > c.house.y + 2)!;
  const h = cat.house;
  const p = m.player;
  p.body.setTranslation({ x: h.x, y: h.y + 0.52, z: h.z }, true);
  let onStairs = false;
  for (let i = 0; i < 220 && p.hp === 100; i++) {
    const y = cat.y;
    cat.update(m, [{ p, pos: p.pos }]);
    expect(Math.abs(y - cat.y)).toBeLessThan(0.18);
    if (cat.y > h.y + 0.7 && cat.y < h.y + 2.25) onStairs = true;
    if (cat.y > h.y + 1) expect(p.hp).toBe(100);
  }
  expect(onStairs).toBe(true);
  expect(p.hp).toBe(45);
});

it("springs across the aisle, lands and catches a running dog before it gets out", () => {
  const match = round();
  match.snacks.length = match.terrain.gifts.length = 0;
  const cat = match.cats.residents.find((c) => !c.house.loft)!;
  const h = cat.house;
  const side = Math.sign(houseLocal(h, cat).z);
  const p = match.player;
  p.facing = h.yaw + (side > 0 ? 0 : Math.PI);
  const start = houseWorld(h, 0, -side * (h.depth / 2 + 1.8));
  p.body.setTranslation(
    { ...start, y: below(match.region, start.x, start.z, h.y + 1) + 0.52 },
    true,
  );
  p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  const view = new CatView();
  view.start(match.cats);
  const root = view.group.children[match.cats.residents.indexOf(cat)];
  let high = 0,
    flight = 0,
    hit = -1;
  for (let i = 0; i < 145 && p.alive; i++) {
    const before = { x: cat.x, z: cat.z };
    match.advance({ x: Math.sin(p.facing), z: Math.cos(p.facing) });
    expect(covers(h, cat, -0.8)).toBe(true);
    if (cat.lift > 0) {
      flight += Math.hypot(cat.x - before.x, cat.z - before.z);
      high = Math.max(high, cat.lift);
      view.update(match.cats, match.region, match.time);
      expect(root.position.y).toBeCloseTo(cat.y + 0.02 + cat.lift);
      expect(root.position.y + root.children[1].position.y).toBeCloseTo(
        cat.y + 0.042,
      );
    }
    if (hit < 0 && p.hp < 100) {
      hit = i;
      expect(cat.lift).toBe(0);
    }
  }
  expect(high).toBeGreaterThan(0.38);
  // The dog is running towards the launch, shortening the available flight.
  expect(flight).toBeGreaterThan(1.25);
  expect(flight).toBeLessThan(3.55);
  expect(hit).toBeGreaterThan(0);
  expect(hit * step).toBeLessThan(1.4);
  expect(p.alive).toBe(false);
  expect(covers(h, p.pos)).toBe(true);
});

it("skips distant indoor cats on Low but shows nearby threats immediately", () => {
  const match = round();
  const view = new CatView();
  view.start(match.cats);
  const [cat] = match.cats.residents;
  const [root] = view.group.children;
  const far = { x: cat.x, y: cat.y + 100, z: cat.z };

  view.update(match.cats, match.region, 0, far);
  expect(root.visible).toBe(false);
  view.update(match.cats, match.region, 1, cat);
  expect(root.visible).toBe(true);
  view.update(match.cats, match.region, 2, far);
  view.update(match.cats, match.region, 3);
  expect(root.visible).toBe(true);
});

it.each([false, true])(
  "reduces the cat mesh with distance while preserving its swipe, Low %p",
  (low) => {
    const match = round(92, 4);
    const view = new CatView();
    view.start(match.cats);
    const [cat] = match.cats.residents;
    cat.anger = 1;
    cat.swipe = swat.apex;
    const [root] = view.group.children;
    const [mesh] = root.children;
    if (!(mesh instanceof SkinnedMesh)) throw new Error("Missing cat skin");
    const update = (distance: number) => {
      const camera = { x: cat.x, y: cat.y, z: cat.z + distance };
      view.update(match.cats, match.region, 0.1, camera, low, 1.9);
      expect(root.visible).toBe(true);
      root.updateMatrixWorld(true);
      return mesh.geometry.index!.count / 3;
    };

    const close = update(2);
    const full = mesh.geometry;
    const pose = mesh.skeleton.bones.map((bone) => bone.matrixWorld.clone());
    expect(close).toBeGreaterThan(85_000);
    const medium = update(15);
    expect(medium).toBeLessThan(close / 2);
    const far = update(low ? 44 : 150);
    expect(far).toBeLessThan(medium / 2);
    expect(far).toBeGreaterThan(1_000);
    expect(mesh.geometry.attributes.position).toBe(full.attributes.position);
    expect(
      mesh.skeleton.bones.every((b, i) => b.matrixWorld.equals(pose[i])),
    ).toBe(true);

    update(2);
    expect(mesh.geometry).toBe(full);
    Reflect.apply(mesh.onBeforeShadow, mesh, []);
    expect(mesh.geometry.index!.count / 3).toBeLessThan(close / 4);
    Reflect.apply(mesh.onAfterShadow, mesh, []);
    expect(mesh.geometry.index!.count / 3).toBe(close);
  },
);
