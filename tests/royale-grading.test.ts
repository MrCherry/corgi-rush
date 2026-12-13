import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";
import {
  approach,
  elevationAt,
  fromLocal,
  halfWidth,
} from "../src/royale/ground";
import { createWorld } from "../src/royale/physics";
import { groundMap } from "../src/royale/height-map";
import { regions } from "../src/royale/regions";
import { houseWorld, shelters } from "../src/royale/shelters";

beforeAll(async () => {
  await R.init();
});

// The near terrain in Three is a regular grid split along the (0,1)-(1,0)
// diagonal. Interpolate the two triangles of the sampled cell.
function meshHeight(region: number, x: number, z: number) {
  const resolution = region === 0 ? 1 : region === 5 ? 3 : 2;
  const i = Math.floor(x * resolution),
    j = Math.floor(z * resolution);
  const u = x * resolution - i,
    v = z * resolution - j;
  const y = (a: number, b: number) =>
    elevationAt(region, (i + a) / resolution, (j + b) / resolution);
  return u + v <= 1
    ? (1 - u - v) * y(0, 0) + u * y(1, 0) + v * y(0, 1)
    : (u + v - 1) * y(1, 1) + (1 - u) * y(0, 1) + (1 - v) * y(1, 0);
}

for (const [region, map] of regions.entries()) {
  it(`keeps both approaches flush and matches the physical surface in ${map.name}`, () => {
    const world = createWorld(region);
    try {
      const land = world.colliders
        .getAll()
        .find((c) => c.shapeType() === R.ShapeType.HeightField)!;
      let thresholdError = 0,
        nearGrade = 0,
        meshError = 0,
        samplingError = 0,
        maxGrade = 0;
      for (const h of shelters(region)) {
        const edge = h.width / 2 - h.walls[1].w;
        for (const sign of [-1, 1]) {
          for (const lane of [-edge, 0, edge]) {
            let prev = h.y;
            for (let i = 0; i <= 32; i++) {
              const d = i * 0.25;
              const { x, z } = houseWorld(h, lane, sign * (h.depth / 2 + d));
              const y = elevationAt(region, x, z);
              const mesh = meshHeight(region, x, z);
              const ray = new R.Ray({ x, y: y + 1, z }, { x: 0, y: -1, z: 0 });
              const hit = y + 1 - land.castRay(ray, 2, true);
              meshError = Math.max(meshError, Math.abs(mesh - hit));
              samplingError = Math.max(samplingError, Math.abs(mesh - y));
              if (d <= 2)
                thresholdError = Math.max(thresholdError, Math.abs(hit - h.y));
              const grade = Math.abs(hit - prev) / 0.25;
              if (d <= 4) nearGrade = Math.max(nearGrade, grade);
              maxGrade = Math.max(maxGrade, grade);
              prev = hit;
            }
          }
        }
      }
      expect(meshError).toBeLessThan(0.001);
      expect(samplingError).toBeLessThan(0.015);
      expect(thresholdError).toBeLessThan(0.005);
      expect(nearGrade).toBeLessThan(0.1);
      expect(maxGrade).toBeLessThan(0.32);
    } finally {
      world.free();
    }
  });
}

it("uses the graded height samples for pool surfaces and contact shadows on every map", () => {
  for (const [region] of regions.entries()) {
    const { image } = groundMap(region);
    const density = region === 0 ? 1 : region === 5 ? 3 : 2;
    const center = (image.width - 1) / 2;
    // Rapier and the texture both store z at adjacent indices.
    for (const h of shelters(region)) {
      const { x, z } = houseWorld(h, 0, h.depth / 2 + 5);
      const i = Math.round(x * density);
      const j = Math.round(z * density);
      const index = (i + center) * image.width + (j + center);
      expect(image.data[index]).toBeCloseTo(
        elevationAt(region, i / density, j / density),
        5,
      );
    }
  }
});

it("supports each foundation and grades the streets smoothly around rotated corners", () => {
  for (const [region] of regions.entries()) {
    let worst = 0,
      offset = 0;
    for (const h of shelters(region)) {
      for (let lane = 0; lane < 64; lane++) {
        const a = (lane * Math.PI) / 32;
        const u = Math.cos(a) * h.width,
          v = Math.sin(a) * h.depth;
        const start =
          0.5 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        const length = Math.hypot(u, v);
        let prev = h.y;
        for (let i = 0; i <= 80; i++) {
          const t = start + (i * 0.1) / length;
          const { x, z } = houseWorld(h, u * t, v * t);
          const y = elevationAt(region, x, z);
          if (!i)
            offset = Math.max(offset, Math.abs(meshHeight(region, x, z) - h.y));
          worst = Math.max(worst, Math.abs(y - prev) / 0.1);
          prev = y;
        }
      }
    }
    expect(offset).toBeLessThan(0.001);
    expect(worst).toBeLessThan(0.33);
  }
});

it("keeps the valley clearing, both ramp ends and the shoreline at sea level", () => {
  for (const [region, { size }] of regions.entries()) {
    for (const sign of [-1, 1]) {
      for (const lane of [-halfWidth, 0, halfWidth]) {
        for (const d of [0, approach, approach + 0.6]) {
          const { x, z } = fromLocal(region, sign * d, lane);
          expect(elevationAt(region, x, z)).toBeCloseTo(0, 7);
        }
      }
    }
    for (let i = 0; i < 64; i++) {
      const a = (i * Math.PI) / 32,
        x = Math.sin(a),
        z = Math.cos(a);
      if (region === 0) {
        expect(elevationAt(0, 20 * x, 20 * z)).toBe(0);
        expect(elevationAt(0, 23 * x, 23 * z)).toBeCloseTo(0, 7);
      }
      expect(elevationAt(region, (size + 1) * x, (size + 1) * z)).toBeCloseTo(
        0,
        7,
      );
    }
  }
});
