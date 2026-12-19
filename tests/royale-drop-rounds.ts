import { beforeAll, describe, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Match, still } from "../src/royale/match";
import { step } from "../src/royale/physics";
import { regions } from "../src/royale/regions";

beforeAll(async () => {
  await R.init();
});

export function testDropRounds(group: 1 | 2 | 3) {
  for (let region = group - 1; region < regions.length; region += 3) {
    describe(regions[region].name, () => {
      it("completes a seeded airdrop round with a single winner", () => {
        const m = new Match(187 + region, region);
        m.flyIn();
        for (let i = 0; i < 310 / step && !m.done; i++) {
          const seat = m.flight!.player;
          m.advance(
            seat.canDeploy && seat.clearance < 44
              ? { ...still, deploy: true }
              : undefined,
          );
        }
        expect(m.done).toBe(true);
        expect(m.alive).toBe(1);
        for (let i = 0; i < 160; i++) m.settle();
        expect(m.world.impulseJoints.len()).toBe(0);
        m.dispose();
      }, 20000);
    });
  }
}
