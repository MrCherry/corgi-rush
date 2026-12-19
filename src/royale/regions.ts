import type { Gift } from "./loot";

export const regions = [
  {
    name: "Pinepeak Park",
    size: 192,
    feature: "Alpine villages & forest trails",
  },
  { name: "Biscuit Bay", size: 192, feature: "Palm groves & harbour terraces" },
  {
    name: "Frostbite Falls",
    size: 192,
    feature: "Snowy lodges & ski lifts",
  },
  {
    name: "Redrock Rodeo",
    size: 192,
    feature: "Frontier towns & canyons",
  },
  {
    name: "Sakura Sound",
    size: 192,
    feature: "Lakeside temples & cherry trees",
  },
  { name: "Lunar Landing", size: 192, feature: "Research bases & low gravity" },
];
export const events = [
  { name: "Moon paws", hint: "Low gravity" },
  { name: "Disco fever", hint: "Double dance power" },
  { name: "Ball blizzard", hint: "Look out above!" },
  { name: "Bone bonanza", hint: "Extra healing" },
];

export interface Patch {
  x: number;
  z: number;
  r: number;
}
export const inside = (at: { x: number; z: number }, s: Patch) =>
  (s.x - at.x) ** 2 + (s.z - at.z) ** 2 < s.r * s.r;

export function layout(region: number, random: () => number) {
  const size = regions[region].size;
  const phase = random() * Math.PI * 2;
  const point = (angle: number, dist: number, r: number) => ({
    x: Math.sin(angle) * dist,
    z: Math.cos(angle) * dist,
    r,
  });
  const posts = Array.from({ length: 5 }, (_, i) =>
    point(phase + (2 * Math.PI * i) / 5, (i % 2 ? 0.54 : 0.24) * size, 0.72),
  );
  const pads = Array.from({ length: 4 }, (_, i) =>
    point(phase + 0.75 + (i * Math.PI) / 2, (i % 2 ? 0.43 : 0.61) * size, 1.27),
  );
  const gifts: Gift[] = [];
  const pools =
    region === 1 || region === 2
      ? Array.from({ length: 6 }, (_, i) =>
          point(
            phase + 0.37 + (Math.PI * i) / 3,
            (i % 2 ? 0.62 : 0.35) * size,
            2.4 + random() * 1.7,
          ),
        )
      : [];
  return { posts, pads, gifts, pools };
}
