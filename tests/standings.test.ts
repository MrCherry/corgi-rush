import { beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { below } from "../src/royale/ground";
import { rankRound } from "../src/royale/online/standings";

beforeAll(async () => {
  await R.init();
});

it("credits only HP removed by the bite and identifies the attacker", () => {
  const match = new Match(77);
  try {
    match.configureSeats(0, 2, false);
    match.snacks.length = 0;
    const [attacker, victim] = match.pups;
    attacker.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
    victim.body.setTranslation({ x: 0, y: 0.52, z: 22.35 }, true);
    attacker.facing = 0;
    victim.hp = 7;

    for (let i = 0; i < 20 && !match.done; i++)
      match.advance({ ...still, aim: 0, bite: i === 0 });
    expect(match.done).toBe(true);
    expect(rankRound(match)).toMatchObject([
      { slot: 0, kos: 1, damage: 7, cause: null },
      { slot: 1, kos: 0, damage: 0, cause: 0 },
    ]);
  } finally {
    match.dispose();
  }
});

it("keeps the survivor first and breaks same-tick ties by KOs, then damage", () => {
  const match = new Match(77);
  try {
    match.configureSeats(0, 5, false);
    const [winner, striker, biter, third, early] = match.pups;
    early.kos = 2;
    striker.kos = 1;
    biter.damage = 55;
    third.damage = 22;
    match.crash(early);
    match.advance(still);
    for (const p of [striker, biter, third]) {
      p.hp = 20;
      match.hurtByCat(p, 0, 0);
    }

    const rows = rankRound(match);
    expect(rows.map((r) => r.slot)).toEqual([
      winner.id,
      striker.id,
      biter.id,
      third.id,
      early.id,
    ]);
    expect(rows.map((r) => r.cause)).toEqual([null, -2, -2, -2, -3]);
    expect(rows[1].survived).toBeGreaterThan(rows[4].survived);
  } finally {
    match.dispose();
  }
});

it("distinguishes a fatal fall from the storm even if an attacker gets a KO", () => {
  const match = new Match(92, 0);
  try {
    match.configureSeats(0, 3, false);
    const [fallen, victim, attacker] = match.pups;
    fallen.hp = 8;
    fallen.body.setTranslation(
      { x: 0, y: below(0, 0, 20, 90) + 9.52, z: 20 },
      true,
    );
    for (let i = 0; i < 90; i++) match.advance(still);
    expect(fallen.alive).toBe(false);

    match.time = 600;
    victim.hp = 0.01;
    victim.lastHurt = match.time;
    victim.lastAttacker = attacker.id;
    match.advance(still);
    expect(rankRound(match)).toMatchObject([
      { slot: 2, kos: 1, cause: null },
      { slot: 1, cause: -1 },
      { slot: 0, cause: -4 },
    ]);
  } finally {
    match.dispose();
  }
});
