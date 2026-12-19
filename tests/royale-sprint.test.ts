import { beforeAll, expect, it, vi } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, maxStamina, still, type Command } from "../src/royale/match";
import { Controls } from "../src/royale/input";
import { prizes } from "../src/royale/loot";
import { step } from "../src/royale/physics";

beforeAll(async () => {
  await R.init();
});

it("holds both Shift keys and the touch button across frames and releases on cancel", () => {
  const win = Object.assign(new EventTarget(), {
    closest: () => ({ dataset: { key: "ShiftLeft" } }),
  });
  const doc = Object.assign(new EventTarget(), {
    getElementById: () => ({ contains: () => false }),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  try {
    const controls = new Controls(
      new EventTarget() as HTMLCanvasElement,
      () => true,
      () => false,
      () => {},
      () => false,
    );
    for (const code of ["ShiftLeft", "ShiftRight"]) {
      win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
      expect(controls.read().sprint).toBe(true);
      expect(controls.read().sprint).toBe(true);
      expect(controls.read(true).sprint).toBe(true);
      win.dispatchEvent(Object.assign(new Event("keyup"), { code }));
      expect(controls.read().sprint).toBe(false);
    }
    win.dispatchEvent(
      Object.assign(new Event("pointerdown"), { pointerId: 5 }),
    );
    expect(controls.read().sprint).toBe(true);
    expect(controls.read().sprint).toBe(true);
    win.dispatchEvent(
      Object.assign(new Event("pointercancel"), { pointerId: 5 }),
    );
    expect(controls.read().sprint).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

const run = { x: 0, z: -1 };
const sprint = { ...run, sprint: true };
function fixture() {
  const m = new Match(321, 0);
  for (const p of m.pups) p.brain = 100;
  m.terrain.gifts.length = m.snacks.length = 0;
  const p = m.player;
  // Stay on a flat stretch without pickups or obstacles while testing the motor.
  const advance = (input: Command, seconds = step) => {
    for (let i = 0; i < Math.round(seconds / step); i++) {
      p.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      m.advance(input);
    }
  };
  return { m, p, advance };
}

it("runs faster only while moving and requires recovery and release after exhaustion", () => {
  const { m, p, advance } = fixture();
  try {
    advance({ ...still, sprint: true }, 0.5);
    expect(p.sprinting).toBe(false);
    expect(p.stamina).toBe(maxStamina);
    advance(run, 0.5);
    const pace = -p.velocity.z;
    advance(sprint, 1);
    expect(-p.velocity.z).toBeGreaterThan(1.4 * pace);
    expect(p.stamina).toBeCloseTo(80);
    advance(sprint, 4);
    expect(p).toMatchObject({ sprinting: false, exhausted: true, stamina: 0 });
    advance(sprint, 0.5);
    expect(-p.velocity.z).toBeCloseTo(pace, 1);
    expect(p.stamina).toBe(0);
    advance(sprint, 2);
    expect(p.stamina).toBeGreaterThan(30);
    expect(p.sprinting).toBe(false);
    expect(m.events.filter((e) => e.kind === "sprint")).toHaveLength(1);
    advance(run);
    advance(sprint);
    expect(p.sprinting).toBe(true);
    advance(run, 0.4);
    expect(p.sprinting).toBe(false);
    expect(-p.velocity.z).toBeCloseTo(pace, 1);
  } finally {
    m.dispose();
  }
});

it("collects bones for stamina at full health and rage, and exhausts the chest timer", () => {
  const { m, p, advance } = fixture();
  try {
    p.charge = 100;
    advance(sprint, 5);
    for (const golden of [false, true]) {
      m.snacks.push({ x: 0, z: 20, golden, wait: 0 });
      advance(still);
      expect(p.stamina).toBe(golden ? 100 : 25);
      expect(p.exhausted).toBe(!golden);
      expect(m.events.at(-1)).toMatchObject({
        kind: "snack",
        stamina: golden ? 75 : 25,
      });
    }
    advance(sprint, 1);
    const kind = prizes.findIndex((p) => p.key === "endless");
    m.terrain.gifts.push({ x: 0, z: 20, kind, r: 1, wait: 0 });
    advance(sprint);
    expect(p.endless).toBe(15);
    advance(sprint, 6);
    expect(p.stamina).toBe(maxStamina);
    expect(p.sprinting).toBe(true);
    p.endless = step;
    advance(sprint);
    expect(p.stamina).toBeLessThan(maxStamina);
  } finally {
    m.dispose();
  }
});

it("applies the same drain to a rival and stops both runners on a cat strike", () => {
  const { m, p, advance } = fixture();
  const bot = m.pups[1];
  try {
    bot.input = sprint;
    advance(sprint, 0.5);
    expect(bot.stamina).toBeCloseTo(p.stamina);
    expect(bot.sprinting).toBe(true);
    for (const dog of [bot, p]) {
      const { x, z } = dog.pos;
      dog.bubble = 1;
      expect(m.hurtByCat(dog, x - 1, z)).toBe(false);
      expect(dog.hp).toBe(100);
      dog.bubble = 0;
      expect(m.hurtByCat(dog, x - 1, z)).toBe(true);
      expect(dog.hp).toBe(45);
      expect(dog.sprinting).toBe(false);
      expect(dog.tumble).toBeUndefined();
      expect(dog.velocity.x).toBeGreaterThan(0);
    }
    const start = p.pos.x;
    for (let i = 0; i < 20; i++) m.advance(still);
    expect(p.pos.x - start).toBeGreaterThan(0.34);
    expect(p.pos.x - start).toBeLessThan(0.7);
  } finally {
    m.dispose();
  }
});
