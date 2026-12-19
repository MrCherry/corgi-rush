export function distanceToWash(x: number, z: number) {
  const north =
    -55 -
    0.164 * x +
    7 * Math.sin(0.05 * x + 0.2) +
    2.5 * Math.sin(0.083 * x - 0.1);
  const south =
    91 - 0.22 * x + 10 * Math.sin(0.046 * x) + 3 * Math.sin(0.13 * x);
  return Math.min(Math.abs(z - north), Math.abs(z - south));
}
