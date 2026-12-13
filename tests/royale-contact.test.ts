import { describe, expect, it, beforeAll } from "vitest";
import R from "@dimforge/rapier3d-compat";
import { Vector3 } from "three";
import { biteContact, teeth, type Jaw } from "../src/royale/fangs";
import {
  below,
  fromLocal,
  elevationAt,
  deckHeight,
} from "../src/royale/ground";
import { Match, still } from "../src/royale/match";
import { regions } from "../src/royale/regions";
import { step } from "../src/royale/physics";
beforeAll(async () => {
  await R.init();
});

describe("canine contacts", () => {
  it.each([0, Math.PI])(
    "snaps only once at the end of a missed bite starting at %f radians",
    (heading) => {
      const match = new Match(77);
      try {
        for (const p of match.pups) p.brain = 100;
        match.snacks.length = 0;
        const self = match.player;
        self.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
        self.facing = heading;
        const snaps: number[] = [];
        for (let i = 0; i < 35; i++) {
          match.advance({ ...still, aim: 0, bite: i === 0 });
          for (const e of match.events) {
            if (e.kind !== "snap" || e.id !== self.id) continue;
            snaps.push(i);
            expect(e.contact).toBeUndefined();
            expect(self.bite).toBeLessThanOrEqual(0.08);
            expect(self.bite).toBeGreaterThan(0.08 - step);
          }
          match.events.length = 0;
        }
        expect(snaps).toHaveLength(1);
        if (heading) expect(snaps[0]).toBeGreaterThan(16);
        else expect(snaps[0]).toBe(16);
        expect(self.connected).toBe(false);
      } finally {
        match.dispose();
      }
    },
  );
  it.each([
    [Math.PI, 2.1],
    [Math.PI / 2, 1.49],
    [0, 1.87],
  ])("shortens the lunge at a target facing %f radians", (yaw, minimum) => {
    const match = new Match(77);
    try {
      for (const p of match.pups) p.brain = 100;
      const [self, target] = match.pups;
      self.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      self.facing = 0;
      target.body.setTranslation({ x: 0, y: 0.52, z: 22.45 }, true);
      target.facing = yaw;
      match.snacks.length = 0;
      for (let i = 0; i < 16 && !self.connected; i++)
        match.advance({ ...still, aim: 0, bite: i === 0 });
      expect(self.connected).toBe(true);
      expect(22.45 - self.pos.z).toBeGreaterThan(minimum);
      expect(self.pos.z).toBeGreaterThan(20.1);
    } finally {
      match.dispose();
    }
  });
  it("marks and bites the rival in view over a nearer one behind the player", () => {
    const match = new Match(77);
    try {
      for (const p of match.pups) p.brain = 100;
      const [self, ahead, behind] = match.pups;
      self.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      ahead.body.setTranslation({ x: 0, y: 0.52, z: 22.35 }, true);
      behind.body.setTranslation({ x: 0, y: 0.52, z: 18.3 }, true);
      match.snacks.length = 0;
      const input = { ...still, aim: 0, bite: true };
      expect(match.biteTarget(self, input)?.id).toBe(ahead.id);
      expect(match.biteTarget(self, { ...input, aim: Math.PI })?.id).toBe(
        behind.id,
      );
      match.advance(input);
      expect(self.lockedTarget).toBe(ahead.id);
      for (let i = 0; i < 20; i++) match.advance(still);
      expect(ahead.hp).toBeLessThan(100);
      expect(behind.hp).toBe(100);
      expect(
        match.events.some((e) => e.id === self.id && e.kind === "snap"),
      ).toBe(false);
      expect(
        match.events.filter(
          (e) => e.contact && e.source === self.id && e.id === ahead.id,
        ),
      ).toHaveLength(1);
    } finally {
      match.dispose();
    }
  });
  it("catches a glancing pass between simulation ticks and excludes a different level", () => {
    const row = (x: number): Jaw => [
      new Vector3(x, 0.66, 0.2),
      new Vector3(x, 0.66, 0.44),
    ];
    const target = { x: 0, y: 0.52, z: 0 };
    expect(biteContact(row(-1), row(-1), target, 0)).toBeUndefined();
    expect(biteContact(row(1), row(1), target, 0)).toBeUndefined();
    const hit = biteContact(row(-1), row(1), target, 0);
    expect(hit).toBeDefined();
    expect(hit!.y).toBeGreaterThan(0.52);
    expect(
      biteContact(row(-1), row(1), { ...target, y: deckHeight + 0.52 }, 0),
    ).toBeUndefined();
  });
  it("orients the teeth with the muzzle, preserving the gap between them", () => {
    const pair = teeth({ x: 1, y: 0.52, z: 1 }, Math.PI / 2, 0.5);
    expect(pair[0].x).toBeCloseTo(2.17);
    expect(pair[0].distanceTo(pair[1])).toBeCloseTo(0.252);
  });
  it("does not draw blood or award charge when a shield stops a bite", () => {
    const match = new Match(77);
    try {
      for (const p of match.pups) p.brain = 100;
      const [self, victim] = match.pups;
      self.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      victim.body.setTranslation({ x: 0, y: 0.52, z: 18.4 }, true);
      victim.bubble = 1;
      match.snacks.length = 0;
      match.advance({ ...still, bite: true });
      for (let i = 0; i < 20; i++) match.advance(still);
      expect(victim.hp).toBe(100);
      expect(self.charge).toBe(0);
      expect(match.events.some((e) => !!e.contact)).toBe(false);
    } finally {
      match.dispose();
    }
  });
});

describe.each(regions.map((r, i) => [r.name, i] as const))(
  "%s",
  (_name, region) => {
    it("matches solid ground, the elevated deck and the underpass to Rapier", () => {
      const match = new Match(5434, region);
      try {
        const center = fromLocal(region, 0, 0);
        expect(below(region, center.x, center.z, 1)).toBe(0);
        expect(below(region, center.x, center.z, 4)).toBe(deckHeight);
        match.world.step();
        for (const [x, z] of [
          [-8, 0],
          [3, 0],
          [11, 0],
          [-9, -10],
          [8, 11],
          [9, -11],
          [-7, 12],
          [-12, 6],
        ]) {
          const p = fromLocal(region, x, z);
          const height = below(region, p.x, p.z, 10);
          const hit = match.world.castRay(
            new R.Ray({ ...p, y: 8 }, { x: 0, y: -1, z: 0 }),
            10,
            true,
            R.QueryFilterFlags.ONLY_FIXED,
            undefined,
            undefined,
            undefined,
            (c) => c.shapeType() !== R.ShapeType.Cylinder,
          );
          expect(hit).toBeDefined();
          expect(Math.abs(8 - hit!.timeOfImpact - height)).toBeLessThan(0.03);
          if (z !== 0) expect(elevationAt(region, p.x, p.z)).toBe(height);
        }
      } finally {
        match.dispose();
      }
    });
    it("survives a complete battle with an active storm and no leaked ragdolls", () => {
      const match = new Match(7373 + region, region);
      try {
        const runners = match.world.bodies.len();
        for (let i = 0; i < 90 / step && !match.done; i++) match.advance();
        expect(match.done).toBe(true);
        expect(match.alive).toBe(1);
        expect(match.events.some((e) => e.kind === "storm")).toBe(true);
        expect(
          match.events.some((e) => e.contact && Number.isFinite(e.contact.y)),
        ).toBe(true);
        expect(match.events.filter((e) => e.kind === "out")).toHaveLength(15);
        for (let i = 0; i < 160; i++) match.settle();
        expect(match.world.impulseJoints.len()).toBe(0);
        expect(match.world.bodies.len()).toBe(runners);
      } finally {
        match.dispose();
      }
    });
  },
);
