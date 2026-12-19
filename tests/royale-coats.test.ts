import { describe, expect, it } from "bun:test";
import { coats, markings } from "../src/royale/coats";

describe("Pembroke wardrobe", () => {
  it("keeps the existing wardrobe slots and varies dogs sharing a coat", () => {
    expect(coats.slice(0, 4).map((c) => c.name)).toEqual([
      "Ginger",
      "Tricolor",
      "Fawn",
      "Sable",
    ]);
    const pack = Array.from({ length: 16 }, (_, i) =>
      markings(i % coats.length, i),
    );
    expect(new Set(pack.map((p) => p.blaze)).size).toEqual(pack.length);
    for (const [id, p] of pack.entries()) {
      expect(markings(id % coats.length, id)).toEqual(p);
      expect(p.blaze).toBeGreaterThan(0.5);
      expect(p.blaze).toBeLessThan(2.4);
      expect(p.dye.every((v) => Number.isFinite(v) && v > 0)).toBe(true);
    }
  });
  it("reserves the solid saddle for tricolor and keeps the original ginger tint", () => {
    expect(coats.filter((c) => c.saddle > 0.96).map((c) => c.name)).toEqual([
      "Tricolor",
    ]);
    expect(markings(0, 0)).toMatchObject({
      dye: [1, 1, 1],
      blaze: 1,
      offset: 0,
      saddle: 0,
    });
    expect(markings(99, 0)).toEqual(markings(0, 0));
  });
});
