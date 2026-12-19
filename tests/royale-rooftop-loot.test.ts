import { beforeAll, expect, it } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Mesh, Raycaster, Vector3 } from "three";
import { decide } from "../src/royale/brain";
import { below } from "../src/royale/ground";
import { skyline } from "../src/royale/lodges/skyline";
import { Structure } from "../src/royale/lodges/structure";
import { giftHeight, prizes } from "../src/royale/loot";
import { Match, still } from "../src/royale/match";
import { regions } from "../src/royale/regions";
import {
  covers,
  houseLocal,
  houseWorld,
  shelters,
} from "../src/royale/shelters";

beforeAll(async () => {
  await R.init();
});

it("leaves a clear touchdown area on the actual distant and close roof meshes", () => {
  for (const [region] of regions.entries()) {
    const m = new Match(7892 + region, region);
    try {
      for (const gift of m.terrain.gifts.filter((g) => g.roof)) {
        const h = gift.house!;
        expect(covers(h, gift, -2)).toBe(true);
        const b = new Structure(h.width, h.depth, h.height);
        skyline(b, h, region, shelters(region).indexOf(h), 0, 0);
        const { geo, cut, panes } = b.build();
        const roof = new Mesh(geo);
        const at = houseLocal(h, gift);
        const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
        for (const level of [0, 2]) {
          cut(0, level);
          for (const dx of [-0.75, 0, 0.75])
            for (const dz of [-0.72, 0, 0.72]) {
              const x = at.x + dx,
                z = at.z + dz;
              const p = houseWorld(h, x, z);
              const floor = below(region, p.x, p.z, 80);
              ray.ray.origin.set(x, 50, z);
              const hit = ray.intersectObject(roof)[0];
              expect(hit).toBeDefined();
              // Allow for the thin raised standing seams on metal panels.
              expect(Math.abs(hit.point.y + h.y - floor)).toBeLessThan(0.06);
            }
        }
        geo.dispose();
        panes.dispose();
        roof.material.dispose();
      }
    } finally {
      m.dispose();
    }
  }
});

it.each(regions.map((_, region) => region))(
  "can steer from the plane onto a roof cache and claim it on landing in arena %i",
  (region) => {
    const m = new Match(4281, region);
    try {
      const gift = m.terrain.gifts
        .filter((g) => g.roof)
        .sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      m.flyIn();
      const f = m.flight!;
      while (f.player.flying && f.time < 52) {
        const p = m.player.pos;
        const dx = gift.x - p.x,
          dz = gift.z - p.z;
        const range = Math.max(4, Math.hypot(dx, dz));
        m.advance({
          ...still,
          jump: f.z <= gift.z + 4,
          deploy: f.player.canDeploy,
          x: dx / range,
          z: dz / range,
        });
      }
      expect(f.player.flying).toBe(false);
      expect(f.player.crashed).toBe(false);
      expect(m.player.floor).toBeCloseTo(giftHeight(region, gift), 0);
      expect(gift.wait).toBeGreaterThan(0);
      expect(m.events).toContainEqual(
        expect.objectContaining({ kind: "bonus", id: 0, value: gift.kind }),
      );
    } finally {
      m.dispose();
    }
  },
);

it("rivals ignore loot above them in the street or indoors and can retrieve it on the roof", () => {
  const m = new Match(6900, 1);
  try {
    const gift = m.terrain.gifts.find((g) => g.roof)!;
    const h = gift.house!;
    m.terrain.gifts = [gift];
    m.snacks.length = 0;
    for (const p of m.pups) if (p !== m.player) p.place = 2;
    const bot = m.player;
    bot.hp = 10;
    bot.charge = 100;
    bot.body.setTranslation({ x: gift.x, y: h.y + 0.52, z: gift.z }, true);
    m.advance(still);
    expect(gift.wait).toBe(0);
    for (const at of [gift, houseWorld(h, 0, -h.depth / 2 - 1.5)]) {
      bot.body.setTranslation({ x: at.x, y: h.y + 0.52, z: at.z }, true);
      gift.wait = 0;
      const pursuing = decide(m, bot);
      gift.wait = 50;
      expect(pursuing).toEqual(decide(m, bot));
      expect(Math.hypot(pursuing.x, pursuing.z)).toBeGreaterThan(0);
    }
    const local = houseLocal(h, gift);
    const start = houseWorld(h, local.x + 1.9, local.z);
    bot.body.setTranslation({ ...start, y: giftHeight(1, gift) + 0.52 }, true);
    gift.wait = 0;
    for (let i = 0; i < 90 && !gift.wait; i++) m.advance();
    expect(gift.wait).toBeGreaterThan(0);
    expect(prizes[gift.kind].key).not.toBe("aid");
  } finally {
    m.dispose();
  }
});
