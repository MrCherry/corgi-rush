import { CatPaths, type Place } from "./cat-paths";
import type { Gift, Snack } from "./loot";
import { covers, houseWorld, type Shelter } from "./shelters";

export class CatRoom {
  readonly home: Place;
  readonly yaw: number;
  private readonly paths: CatPaths;

  constructor(
    h: Shelter,
    snacks: Snack[],
    gifts: Gift[],
    random: () => number,
  ) {
    const chest = gifts.find((g) => g.house === h && !g.roof);
    const paths = new CatPaths(h, chest);
    this.paths = paths;
    const treats: Place[] = snacks
      .filter((s) => s.golden && covers(h, s))
      .map((s) => ({ ...s, y: h.y }));
    if (chest) treats.push({ ...chest, y: h.y + (h.loft?.height ?? 0) });
    const corners: Place[] = [],
      doors: Place[] = [],
      stairs: Place[] = [];
    const add = (spots: Place[], x: number, z: number, y = 0) => {
      if (!paths.free({ x, z, y })) return;
      spots.push({ ...houseWorld(h, x, z), y: h.y + y });
    };
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const z = end * (paths.halfDepth - 0.21);
        add(doors, side * (paths.door + 0.74), z);
        add(corners, side * (paths.halfWidth - 0.19), z);
      }
    const loft = h.loft;
    if (loft)
      for (const lane of loft.stairs) {
        add(stairs, lane.x, loft.landing, loft.height);
        add(
          stairs,
          lane.x + Math.sign(lane.x) * 0.46,
          loft.landing,
          loft.height,
        );
      }
    const roll = random();
    const group =
      stairs.length && roll < 0.3 ? stairs : roll < 0.76 ? doors : corners;
    const safe = (p: Place) =>
      treats.every((t) => Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) > 1.52);
    const clear = group.filter(safe);
    const pool = clear.length ? clear : [...doors, ...corners].filter(safe);
    const choices = pool.length ? pool : doors.length ? doors : corners;
    this.home = choices[Math.floor(random() * choices.length)];
    this.yaw =
      this.home.y > h.y && loft
        ? h.yaw + (loft.landing > 0 ? Math.PI : 0)
        : Math.atan2(h.x - this.home.x, h.z - this.home.z);
  }
  height(p: Place) {
    return this.paths.height(p);
  }
  canReach(a: Place, b: Place) {
    return this.paths.canReach(a, b);
  }
  canPounce(from: Place, target: Place) {
    return this.paths.canPounce(from, target);
  }
  next(from: Place, target: Place) {
    return this.paths.next(from, target, target !== this.home);
  }
}
