import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import {
  barks,
  Commentary,
  Rotation,
  type Call,
} from "../src/royale/audio/direction";
import { calls, lines } from "../src/royale/audio/announcer";
import { dogs } from "../src/royale/audio/dogs";
import { paws } from "../src/royale/audio/paws";
import { clips } from "../src/royale/audio/clips";

type Span = readonly [number, number];

function readFrames(file: string, bits: number) {
  const url = new URL(`../public/royale/audio/${file}.flac`, import.meta.url);
  const data = readFileSync(url);
  expect(data.toString("ascii", 0, 4)).toBe("fLaC");
  const packed = data.readBigUInt64BE(18);
  expect(Number(packed >> 44n)).toBe(48000);
  expect(Number((packed >> 41n) & 7n) + 1).toBe(1);
  expect(Number((packed >> 36n) & 31n) + 1).toBe(bits);
  return Number(packed & 0xfffffffffn);
}

function checkSpans(spans: Span[], count: number) {
  expect(spans).toHaveLength(count);
  let end = -0.03;
  for (const [start, length] of spans) {
    expect(start - end).toBeGreaterThanOrEqual(0.03);
    expect(length).toBeGreaterThan(0);
    end = start + length;
  }
  return end;
}

describe("Royale audio banks", () => {
  for (const [folder, bank, count, bits] of [
    ["voice", lines, 27, 16],
    ["effects", clips, 25, 24],
  ] as const) {
    it(`delivers each ${folder} cut as an independent 48 kHz recording`, () => {
      const directory = new URL(
        `../public/royale/audio/${folder}/`,
        import.meta.url,
      );
      const recordings = readdirSync(directory).filter((file) =>
        file.endsWith(".flac"),
      );
      const expected = Object.keys(bank).map((id) => id + ".flac");
      expect(recordings.sort()).toEqual(expected.sort());

      checkSpans(Object.values(bank), count);
      for (const [id, [, duration]] of Object.entries(bank)) {
        const frames = readFrames(folder + "/" + id, bits);
        expect(frames).toBe(Math.round(duration * 48000));
      }
    });
  }

  it("keeps all 73 paw samples intact in separate surface and movement files", () => {
    checkSpans(Object.values(paws).flat(), 73);
    for (const [id, takes] of Object.entries(paws)) {
      const [last, duration] = takes.at(-1)!;
      const frames = readFrames("paws/" + id, 24);
      expect(frames).toBe(Math.round((last + duration - takes[0][0]) * 48000));
    }
  });

  it("keeps all dog calls isolated and inside the 48 kHz master", () => {
    const end = checkSpans(Object.values(dogs), 15);
    expect(readFrames("dogs", 16)).toBeGreaterThanOrEqual(
      Math.round(end * 48000),
    );
  });

  it("uses every recorded take and provides several options per event", () => {
    for (const [events, bank] of [
      [calls, lines],
      [barks, dogs],
    ] as const) {
      const groups = Object.values(events);
      expect(new Set(groups.flat())).toEqual(new Set(Object.keys(bank)));
      for (const group of groups)
        expect(new Set(group).size).toBeGreaterThanOrEqual(3);
    }
  });

  it("rotates the dogs without repeats between consecutive shuffles", () => {
    const rotation = new Rotation<keyof typeof dogs>();
    for (const pool of Object.values(barks)) {
      let last;
      for (let i = 0; i < 10; i++) {
        const takes = pool.map(() => rotation.pick(pool));
        expect(takes[0]).not.toBe(last);
        expect(new Set(takes)).toEqual(new Set(pool));
        last = takes.at(-1);
      }
    }
  });
});

describe("Royale announcer", () => {
  it("queues important messages and leaves gaps between reactions", () => {
    const mc = new Commentary();
    const intro = mc.select("ready", 0)!;
    const jump = mc.select("go", 0.05)!;
    expect(jump.at).toBeCloseTo(intro.end + 0.21);
    expect(mc.select("hit", 1)).toBeUndefined();
    expect(mc.select("loot", jump.end + 5)).toBeUndefined();
    const reaction = mc.select("hit", 20)!;
    expect(reaction).toBeDefined();
    expect(mc.select("hit", 37)).toBeUndefined();
    expect(mc.select("hit", 45)!.id).not.toBe(reaction.id);
  });

  it("remembers full and partial takes across a pause, even across different events", () => {
    const mc = new Commentary();
    const played = new Set<string>();
    let time = 0;
    for (let pass = 0; pass < 6; pass++) {
      for (const event of Object.keys(calls) as Call[]) {
        const cue = mc.select(event, time);
        if (cue) {
          expect(played.has(cue.id)).toBe(false);
          played.add(cue.id);
        }
        if (pass === 5) expect(cue).toBeUndefined();
        time += 30;
      }
      mc.reset(false);
    }
    expect(played.size).toBeGreaterThan(15);
    for (const family of [
      ["takedown", "niceTakedown"],
      ["nice", "niceThings", "niceTakedown"],
      ["whoa", "gottaHurt", "whoaVictory"],
    ]) {
      expect(family.filter((id) => played.has(id)).length).toBeLessThanOrEqual(
        1,
      );
    }
  });

  it("opens consecutive rounds with different takes", () => {
    const mc = new Commentary();
    const intros = [],
      jumps = [];
    for (let round = 0; round < 3; round++) {
      mc.reset(true);
      intros.push(mc.select("ready", round * 100)!.id);
      jumps.push(mc.select("go", round * 100 + 5)!.id);
    }
    expect(new Set(intros).size).toBe(3);
    expect(new Set(jumps).size).toBe(3);
  });
});
