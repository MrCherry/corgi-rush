import { MathUtils } from "three";

export const basins = [
  [99, -17, 27],
  [-47, -137, 19],
  [-55, 137, 22],
  [58, 134, 14],
  [139, 49, 21],
  [-111, -29, 18],
  [61, -136, 20],
  [-117, 31, 16],
  [-51, 69, 13],
  [-53, -43, 17],
  [47, 77, 14],
  [51, -65, 11],
  [145, -65, 12],
  [-147, -69, 10],
  [-149, 65, 9],
  [-3, -103, 10],
  [89, 55, 8],
  [-161, -33, 7],
  [9, 47, 8],
  [39, -27, 9],
];

export function measureImpact(x: number, z: number, r: number) {
  const angle = Math.atan2(z, x);
  return (
    (Math.sqrt(x * x + z * z) / r) *
    (1 + 0.028 * Math.sin(7 * angle + r) + 0.016 * Math.cos(13 * angle))
  );
}

export function sampleBasins(x: number, z: number) {
  let height = 0;
  for (const [cx, cz, r] of basins) {
    const dx = x - cx,
      dz = z - cz;
    if (dx * dx + dz * dz > 2.25 * r * r) continue;

    const t = measureImpact(dx, dz, r);
    const rim = 1 - MathUtils.smoothstep(Math.abs(t - 1), 0, 0.42);
    const bowl = 1 - MathUtils.smoothstep(t, 0.21, 1);
    height += r * (0.052 * rim - 0.096 * bowl);
  }
  return height;
}
