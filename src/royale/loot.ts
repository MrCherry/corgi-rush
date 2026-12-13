import { approach, elevationAt, halfWidth, local } from "./ground";
import { firstTree, groves } from "./groves";
import type { Match, Pup } from "./match";
import { regions, type Patch } from "./regions";
import {
  covers,
  houseWorld,
  obstructed,
  shelters,
  type Shelter,
} from "./shelters";

export const prizes = [
  {
    key: "zoom",
    name: "Zoomies",
    hint: "Run faster",
    color: 0xffc448,
    seconds: 12,
  },
  {
    key: "bubble",
    name: "Pearl shield",
    hint: "Block hits",
    color: 0x62eaff,
    seconds: 14,
  },
  {
    key: "charge",
    name: "Full rage",
    hint: "Rage ready",
    color: 0xff7654,
    seconds: 0,
  },
  {
    key: "magnet",
    name: "Bone magnet",
    hint: "Collect within 6 m",
    color: 0xda9aff,
    seconds: 18,
  },
  {
    key: "power",
    name: "Power bite",
    hint: "+35% bite damage",
    color: 0xffab7a,
    seconds: 12,
  },
  {
    key: "bounce",
    name: "Spring paws",
    hint: "Jump higher · Recover stamina faster",
    color: 0xc3fa61,
    seconds: 14,
  },
  {
    key: "broth",
    name: "Bone broth",
    hint: "Recover 3 HP/s",
    color: 0x70ffae,
    seconds: 16,
  },
  {
    key: "aid",
    name: "First aid",
    hint: "Full health",
    color: 0xff6682,
    seconds: 0,
  },
  {
    key: "endless",
    name: "Endless stamina",
    hint: "Sprint without tiring",
    color: 0x54fcd2,
    seconds: 15,
  },
] as const;
export type Prize = (typeof prizes)[number];

type Point = { x: number; z: number };
export interface Snack extends Point {
  wait: number;
  golden?: boolean;
  pulled?: { by: number; time: number };
  y?: number;
}
export interface Gift extends Patch {
  wait: number;
  kind: number;
  house?: Shelter;
}
export const streetChests = (size: number) => 12 + Math.floor(size ** 2 / 1520);
export const streetBones = (size: number) => 30 + Math.ceil(size ** 2 / 230);
export const boneCapacity = Math.max(
  ...regions.map(({ size }, i) => streetBones(size) + shelters(i).length),
);
const square = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

// Draw complete sets without replacement to guarantee first aid both
// indoors and outdoors. Lodges also serve restorative broth.
function deck(home: boolean, random: () => number) {
  const cards: number[] = [];
  return () => {
    if (!cards.length) {
      prizes.forEach(({ key }, i) => {
        if (home || key !== "broth") cards.push(i);
      });
    }
    return cards.splice(Math.floor(random() * cards.length), 1)[0];
  };
}

// Pick the most isolated of several random sites. A candidate is rejected
// rather than accepted on timeout, so even crowded maps keep clear doorways.
export function distribute(
  m: Pick<Match, "size" | "region" | "snacks" | "terrain" | "pups">,
  random: () => number,
) {
  const { size, region, snacks, terrain } = m;
  const { gifts, posts, pads, pools } = terrain;
  const homes = shelters(region);
  const props = [...posts, ...pads, ...pools];
  const forest = groves(region);
  const spawns = m.pups.map((p) => p.pos);
  const inside = deck(true, random),
    outside = deck(false, random);
  for (const h of homes) {
    const sign = random() < 0.5 ? -1 : 1;
    const localSpot = h.loft?.prize ?? {
      x: sign * h.width * (0.18 + 0.087 * random()),
      z: (random() - 0.5) * h.depth * 0.38,
    };
    gifts.push({
      ...houseWorld(h, localSpot.x, localSpot.z),
      house: h,
      kind: inside(),
      wait: 0,
      r: 1,
    });
    // A second reward in the open ground-floor aisle. Stay inside the
    // banisters and clear of both the service counter and gallery prize.
    const spot = houseWorld(
      h,
      h.loft ? sign * 1.64 : -sign * h.width * 0.226,
      (random() - 0.5) * h.depth * 0.32,
    );
    snacks.push({ ...spot, wait: 0, y: h.y, golden: true });
  }
  function site(chest: boolean) {
    let best: Point | undefined;
    let bestGap = -Infinity;
    let choices = 0;
    for (let trial = 0; trial < 112; trial++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * (size - 2.2);
      const at = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      const lane = local(region, at.x, at.z);
      if (
        Math.abs(lane.x) < approach + 1.6 &&
        Math.abs(lane.z) < halfWidth + 1.25
      )
        continue;
      if (
        spawns.some((p) => square(at, p) < 3.1 ** 2) ||
        homes.some((h) => covers(h, at, chest ? 3.6 : 1.8)) ||
        props.some((p) => square(at, p) < (p.r + 1.45) ** 2) ||
        forest.some((t) => square(at, t) < (t.r + 1.48) ** 2)
      )
        continue;
      let gap = Infinity;
      for (const gift of gifts) gap = Math.min(gap, square(gift, at));
      if (gap < (chest ? Math.min(15, size * 0.145) : 4.65) ** 2) continue;
      if (!chest) {
        for (const bone of snacks) gap = Math.min(gap, square(bone, at));
        if (gap < Math.min(8.7, size * 0.082) ** 2) continue;
      }
      if (gap > bestGap) {
        bestGap = gap;
        best = at;
      }
      if (++choices === 7) break;
    }
    return best;
  }
  for (let i = 0; i < streetChests(size); i++) {
    const p = site(true);
    if (p) gifts.push({ ...p, kind: outside(), wait: 0, r: 1 });
  }
  for (let i = 0; i < streetBones(size); i++) {
    const p = site(false);
    if (p) snacks.push({ ...p, wait: 0, y: elevationAt(region, p.x, p.z) });
  }
}

export function giftHeight(region: number, gift: Gift) {
  const h = gift.house;
  return h ? h.y + (h.loft?.height ?? 0) : elevationAt(region, gift.x, gift.z);
}

export function collect(p: Pup, prize: Prize) {
  p.hp = prize.key === "aid" ? 100 : Math.min(100, p.hp + 8);
  if (prize.key === "aid") return;
  if (prize.key === "charge") p.charge = 100;
  else p[prize.key] = prize.seconds;
  if (prize.key === "endless") p.restoreStamina();
}

export function canReachBone(
  region: number,
  from: Point & { y: number },
  magnet: boolean,
  snack: Snack,
) {
  if (snack.wait || square(from, snack) > (magnet ? 36 : 0.94 ** 2))
    return false;
  const y = (snack.y ?? elevationAt(region, snack.x, snack.z)) + 0.55;
  if (Math.abs(from.y - y) > (magnet ? 1.55 : 1.05)) return false;
  if (!magnet) return true;
  if (
    obstructed(region, from, { ...snack, y }) ||
    firstTree(region, from, snack)
  )
    return false;
  // A magnet cannot reach through the closed sides of the flyover.
  const a = local(region, from.x, from.z);
  const b = local(region, snack.x, snack.z);
  if (Math.abs(a.x) > approach + 6 || Math.abs(a.z) > halfWidth + 6)
    return true;
  for (let i = 0; i < 12; i++) {
    const x = Math.abs(a.x + ((b.x - a.x) * i) / 12);
    if (
      x > 6.9 &&
      x < approach &&
      Math.abs(a.z + ((b.z - a.z) * i) / 12) < halfWidth
    )
      return false;
  }
  return true;
}
