import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "bun:test";
import { Match } from "../src/royale/match";
import { createArenaPicker } from "../src/royale/menu";
import { regions } from "../src/royale/regions";

beforeAll(async () => {
  await R.init();
});

const arenas = regions.map((_, i) => i);

it.each(arenas)("can launch arena %i on the first Random draw", (arena) => {
  const pick = createArenaPicker(() => (arena + 0.5) / arenas.length);
  const match = new Match(12, pick(-1));
  match.flyIn();
  expect(match.region).toBe(arena);
  match.dispose();
});

it("visits every arena once per cycle without repeating across rematches", () => {
  let draw = 0;
  const pick = createArenaPicker(() => draw);
  const drawCycle = () => arenas.map(() => pick(-1));
  const first = drawCycle();
  draw = 0.99;
  const second = drawCycle();

  expect(new Set(first)).toEqual(new Set(arenas));
  expect(new Set(second)).toEqual(new Set(arenas));
  expect(second[0]).not.toBe(first.at(-1));
});

it("keeps a named arena for rematches and skips it when switching to Random", () => {
  const pick = createArenaPicker(() => 0);
  for (let i = 1; i < arenas.length; i++) pick(-1);

  expect(pick(5)).toBe(5);
  expect(pick(5)).toBe(5);
  expect(pick(-1)).not.toBe(5);
});
