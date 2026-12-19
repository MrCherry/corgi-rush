import { groves } from "./groves";
import { incline } from "./ground";
import { regions } from "./regions";
import { covers, shelters } from "./shelters";
import type { Match } from "./match";

// The storm pauses between contractions to allow time for looting.
// Time begins on first touchdown.
export const dropDelay = 26;
export const stormPhases = [
  { start: dropDelay, end: 57, from: 1, to: 0.66 },
  { start: 69, end: 98, from: 0.66, to: 0.32 },
  { start: 108, end: 136, from: 0.32, to: 0 },
];
const largeStorm = [
  { start: 62, end: 105, from: 1, to: 0.69 },
  { start: 125, end: 162, from: 0.69, to: 0.39 },
  { start: 180, end: 216, from: 0.39, to: 0.17 },
  { start: 227, end: 257, from: 0.17, to: 0 },
];
export function stormPhase(
  time: number,
  region?: number,
  size = region === undefined ? 0 : regions[region].size,
) {
  const large = size >= 192 || region === 0;
  return (large ? largeStorm : stormPhases).find((p) => time < p.end);
}
export function stormRadius(time: number, size: number, region?: number) {
  const phase = stormPhase(time, region, size);
  if (!phase) return 0;
  const { start, end, from, to } = phase;
  const t = Math.max(0, (time - start) / (end - start));
  return size * (from + (to - from) * t);
}

export function chooseFinish(m: Match, random: () => number) {
  const obstacles = [
    ...m.terrain.posts,
    ...m.terrain.pads,
    ...m.terrain.pools,
    ...groves(m.region),
  ];
  const houses = shelters(m.region);
  for (let i = 0; i < 128; i++) {
    const a = random() * 2 * Math.PI;
    const r = m.size * (0.32 + random() * 0.43);
    const x = r * Math.sin(a),
      z = r * Math.cos(a);
    if (obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 3)) continue;
    if (houses.some((h) => covers(h, { x, z }, 3))) continue;
    const slope = incline(m.region, x, z, 0);
    if (Math.hypot(slope.dx, slope.dz) < 0.35) return { x, z };
  }
  return { x: 0, z: 0 };
}
