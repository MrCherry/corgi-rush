import { Vector3 } from "three";
import { expect, it } from "vitest";
import { Structure, light } from "../src/royale/lodges/structure";
import { decorateLodge } from "../src/royale/moon/architecture";
import { houseWorld, shelters } from "../src/royale/shelters";

function findThresholdLights(geo: ReturnType<Structure["build"]>["geo"]) {
  const { position, finish } = geo.attributes;
  const ends = new Set<number>();
  for (let i = 0; i < geo.drawRange.count; i++) {
    const vertex = geo.index!.getX(i);
    if (finish.getX(vertex) !== light || position.getY(vertex) > 0.08) continue;
    ends.add(Math.sign(position.getZ(vertex)));
  }
  return ends;
}

it.each(shelters(5))(
  "lights both airlocks and keeps the camera lane open on lunar station %#",
  (h) => {
    const b = new Structure(h.width, h.depth, h.height);
    decorateLodge(b, h, h.style, 0x48677a);
    const { bounds, geo, cut } = b.build();
    cut(0, 2);
    expect(findThresholdLights(geo)).toEqual(new Set([-1, 1]));

    const reach = h.depth + 4;
    const axis = new Vector3(h.sin, 0, h.cos);
    const half = h.width / 2 - h.walls.find((w) => w.z > 0)!.w;
    for (const x of [0, half - 0.23, -half + 0.23]) {
      const start = houseWorld(h, x, -reach / 2);
      const eye = new Vector3(start.x, h.y + 1.65, start.z);
      expect(bounds.limit(h, eye, axis, reach)).toBe(reach);
    }

    cut(1 << 3, 2);
    expect(findThresholdLights(geo)).toEqual(new Set([-1]));
    cut(1 << 4, 2);
    expect(findThresholdLights(geo)).toEqual(new Set([1]));
  },
);
