import { describe, expect, it } from "bun:test";
import { Match } from "../src/royale/match";
import { step } from "../src/royale/physics";
import { regions } from "../src/royale/regions";

export function testStormRounds(group: 1 | 2) {
  for (let region = group - 1; region < regions.length; region += 2) {
    describe(regions[region].name, () => {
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
    });
  }
}
