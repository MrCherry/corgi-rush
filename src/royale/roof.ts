import type { Shelter } from "./shelters";

// The collision hull samples the two eaves and the centre. Both sides of
// the profile must be linear, including on the asymmetric workshop roofs.
export function roofVariant(h: Shelter) {
  return Math.abs(Math.round(h.x * 17 + h.z * 11)) % 4;
}

export function roofFinish(region: number, h: Shelter, z: number) {
  const shape = roofVariant(h);
  const half = h.depth * 0.5;
  if (region === 5)
    return h.style === 1 ? 0.08 : 0.2 + 0.16 * (half - Math.abs(z));
  if (h.style === 1) {
    if (shape === 0 || shape === 3) return 0.08;
    if (shape === 1) return 0.19 + 0.245 * (half - z);
    return 0.23 + 0.36 * (half - Math.abs(z));
  }
  const pitch = (h.style === 0 ? 0.62 : 0.46) + 0.082 * shape;
  const climate = region === 1 || region === 3 ? 0.68 : region === 4 ? 0.78 : 1;
  return 0.27 + pitch * climate * (half - Math.abs(z));
}
