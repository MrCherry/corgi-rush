// Normalised phases shared by animation, the air swish and the damage tick.
export const swat = {
  duration: 0.375,
  apex: 0.3,
  contact: 0.42,
  follow: 0.56,
} as const;

// A wrist track in cat-local space. Positive X is the striking side. The
// slope through contact matters: stopping on that key looks like a push.
// Phase, lateral, height, reach, wrist pitch, inward turn, roll.
const keys = [
  [0, 0.12, 0.078, 0.268, 0, 0, 0],
  [0.07, 0.175, 0.174, 0.328, 0.53, -0.08, -0.22],
  [0.17, 0.285, 0.677, 0.409, 0.39, -0.22, -0.51],
  [0.25, 0.345, 1.09, 0.434, -0.25, -0.36, -0.72],
  [swat.apex, 0.316, 1.22, 0.512, -0.44, -0.44, -0.64],
  [0.35, 0.232, 1.19, 0.644, -0.27, -0.38, -0.43],
  [swat.contact, 0.043, 1.02, 0.759, 0.1, -0.21, -0.18],
  [0.49, -0.134, 0.808, 0.692, 0.51, -0.46, 0.06],
  [swat.follow, -0.161, 0.642, 0.558, 0.79, -0.57, 0.23],
  [0.68, 0.043, 0.436, 0.472, 0.96, -0.35, 0.17],
  [0.82, 0.144, 0.175, 0.362, 0.52, -0.08, 0.04],
  [0.94, 0.12, 0.078, 0.268, 0, 0, 0],
  [1, 0.12, 0.078, 0.268, 0, 0, 0],
];

// Monotone cubic interpolation. The harmonic mean limits the tangent at
// the transition from a fast stroke to a much slower recovery.
function slope(a: number[], b: number[], c: number[], i: number) {
  if ((b[i] - a[i]) * (c[i] - b[i]) <= 0) return 0;
  const left = (b[i] - a[i]) / (b[0] - a[0]);
  const right = (c[i] - b[i]) / (c[0] - b[0]);
  return (2 * left * right) / (left + right);
}

export function sampleSwat(phase: number, out: number[]) {
  let k = 1;
  while (k < keys.length - 1 && phase > keys[k][0]) k++;
  const b = keys[k - 1],
    c = keys[k];
  const a = keys[k - 2] ?? b,
    d = keys[k + 1] ?? c;
  const span = c[0] - b[0];
  const t = (phase - b[0]) / span;
  const u = 1 - t;
  for (let i = 1; i < b.length; i++) {
    out[i - 1] =
      b[i] * u * u * (1 + 2 * t) +
      c[i] * t * t * (1 + 2 * u) +
      span * t * u * (u * slope(a, b, c, i) - t * slope(b, c, d, i));
  }
}
