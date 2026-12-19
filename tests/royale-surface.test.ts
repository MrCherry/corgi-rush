import { expect, it } from "bun:test";
import { pawSurface } from "../src/royale/audio/surface";
import {
  below,
  deckY,
  elevationAt,
  fromLocal,
  halfWidth,
} from "../src/royale/ground";
import { groves } from "../src/royale/groves";
import { surface } from "../src/royale/lofts";
import { regions } from "../src/royale/regions";
import { houseWorld, shelters } from "../src/royale/shelters";

function bridge(region: number, along: number, across = 0) {
  const { x, z } = fromLocal(region, along, across);
  return pawSurface(region, x, deckY(along), z);
}

it.each(regions.map((r, i) => [i, r.name] as const))(
  "distinguishes the bridge, ramp and the ground underneath in %i (%s)",
  (region) => {
    const top = region === 5 ? "metal" : "wood";
    expect(bridge(region, 0)).toBe(top);
    for (const sign of [-1, 1]) expect(bridge(region, sign * 10)).toBe(top);
    expect(pawSurface(region, 0, below(region, 0, 0, 0.52), 0)).toBe(
      ["dirt", "dirt", "snow", "dirt", "water", "dirt"][region],
    );
  },
);

it("distinguishes recessed rails, winter verges and submerged ramp tips", () => {
  for (const sign of [-1, 1]) {
    expect(bridge(3, 6, sign * 0.872)).toBe("metal");
    expect(bridge(3, 6, sign * 1.1)).toBe("wood");
    expect(bridge(2, -7, sign * (halfWidth - 0.08))).toBe("snow");
    expect(bridge(2, -7, sign * (halfWidth - 0.35))).toBe("wood");
    expect(bridge(4, sign * 13.55)).toBe("water");
  }
});

it("matches lodge floors, sills, lofts, stairs and roofs on all six maps", () => {
  for (const region of regions.keys())
    for (const h of shelters(region)) {
      const floor = region === 5 ? "metal" : "wood";
      expect(pawSurface(region, h.x, h.y, h.z)).toBe(floor);
      for (const sign of [-1, 1]) {
        const sill = houseWorld(h, 0, sign * (h.depth / 2 + 0.06));
        expect(pawSurface(region, sill.x, h.y, sill.z)).toBe(floor);
      }
      const roof = below(region, h.x, h.z, h.y + h.height + 10);
      expect(pawSurface(region, h.x, roof, h.z)).toBe(
        region === 2
          ? "snow"
          : region === 5 || h.style === 1
            ? "metal"
            : "stone",
      );
      for (const s of h.loft?.solids ?? []) {
        if (s.kind !== "gallery" && s.kind !== "stair" && s.kind !== "counter")
          continue;
        const p = houseWorld(h, s.x, s.z);
        expect(pawSurface(region, p.x, h.y + surface(s, s.z), p.z)).toBe(
          "wood",
        );
      }
    }
});

it("uses the current round's pools and keeps the frozen ones hard", () => {
  for (const region of [1, 2]) {
    const p = fromLocal(region, 0, 9);
    const y = elevationAt(region, p.x, p.z);
    const pool = { ...p, r: 2.6 };
    expect(pawSurface(region, p.x, y, p.z, [pool])).toBe(
      region === 1 ? "water" : "stone",
    );
    expect(pawSurface(region, p.x, y, p.z, [])).toBe(
      region === 1 ? "dirt" : "snow",
    );
    expect(pawSurface(region, p.x + pool.r + 0.1, y, p.z, [pool])).toBe(
      region === 1 ? "dirt" : "snow",
    );
  }
});

it("uses the worn alpine paths, pasture and elevated rock surfaces", () => {
  const trail = fromLocal(0, 14, 0);
  const meadow = fromLocal(0, 0, 5);
  expect(pawSurface(0, trail.x, 0, trail.z)).toBe("dirt");
  expect(pawSurface(0, meadow.x, 0, meadow.z)).toBe("grass");
  for (const rock of groves(0))
    if (rock.kind === "rock") {
      const top = elevationAt(0, rock.x, rock.z) + rock.height;
      expect(pawSurface(0, rock.x, top, rock.z)).toBe("stone");
    }
});

it("uses Sakura Sound's waterline and its grassy banks", () => {
  const lake = fromLocal(4, 0, 9);
  const bank = fromLocal(4, 28, -40);
  expect(pawSurface(4, lake.x, 0.084, lake.z)).toBe("water");
  expect(pawSurface(4, lake.x, 0.085, lake.z)).not.toBe("water");
  expect(pawSurface(4, bank.x, elevationAt(4, bank.x, bank.z), bank.z)).toBe(
    "grass",
  );
});
