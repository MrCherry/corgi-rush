import { regions } from "./regions";

export const axes = [0.18, 1.14, -0.64, -1.34, 0.57, -0.29];
export const cosines = axes.map(Math.cos),
  sines = axes.map(Math.sin);
export function local(region: number, x: number, z: number) {
  const c = cosines[region],
    s = sines[region];
  return { x: x * c - z * s, z: x * s + z * c };
}
export function fromLocal(region: number, x: number, z: number) {
  const c = cosines[region],
    s = sines[region];
  return { x: x * c + z * s, z: z * c - x * s };
}

// Hills have broad, level crowns and a clear corridor beneath the flyover.
// The same radial profile drives the visual mesh, grass shader and colliders.
const hills = [
  // local center, radius, elevation. Scatter smaller mounds to break up the skylines.
  [
    [-0.33, 0.53, 0.44, 2.1],
    [0.42, -0.49, 0.47, 2.35],
    [-0.56, -0.39, 0.31, 1.22],
    [0.56, 0.36, 0.33, 1.55],
    [-0.07, -0.63, 0.24, 0.63],
  ],
  [
    [0.3, -0.56, 0.39, 1.44],
    [0.64, -0.42, 0.25, 0.96],
    [-0.27, 0.62, 0.43, 1.59],
    [-0.63, 0.32, 0.32, 0.96],
    [-0.61, -0.39, 0.32, 0.87],
    [0.43, 0.37, 0.31, 0.59],
  ],
  [
    [-0.38, 0.46, 0.39, 2.67],
    [-0.59, 0.48, 0.35, 0.78],
    [0.22, 0.55, 0.31, 1.21],
    [0.48, 0.46, 0.34, 1.33],
    [0.47, -0.5, 0.4, 1.87],
    [-0.28, -0.48, 0.47, 2.04],
  ],
  [
    [-0.41, 0.52, 0.36, 2.4],
    [0.59, 0.29, 0.26, 0.89],
    [0.28, 0.61, 0.41, 1.52],
    [0.35, -0.53, 0.39, 2.2],
    [0.02, -0.64, 0.27, 0.87],
    [-0.58, -0.38, 0.29, 1.59],
  ],
  [
    [-0.34, 0.54, 0.38, 1.85],
    [0.46, -0.49, 0.42, 2.28],
    [-0.56, -0.41, 0.295, 1.19],
    [0.59, 0.33, 0.28, 1.27],
    [-0.24, -0.36, 0.21, 0.56],
    [0.03, 0.63, 0.24, 0.7],
  ],
  [
    [-0.58, 0.38, 0.32, 1.66],
    [0.63, -0.43, 0.29, 1.84],
    [-0.31, -0.58, 0.44, 2.33],
    [0.28, 0.52, 0.32, 1.17],
    [0.04, -0.33, 0.2, 1.18],
    [-0.33, 0.64, 0.27, 0.78],
  ],
];
function smooth(lo: number, hi: number, v: number) {
  const a = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return a * a * (3 - 2 * a);
}
export function elevationAt(region: number, x: number, z: number) {
  const p = local(region, x, z);
  const size = regions[region].size;
  const side = Math.abs(p.z);
  if (region === 0 ? Math.hypot(x, z) < 23 : side < 2.8) return 0;
  let height = 0;
  const xx = p.x + 0.87 * Math.sin(p.z * 0.41) + 0.4 * Math.cos(p.x * 0.62);
  const zz = p.z + 0.75 * Math.sin(p.x * 0.57);
  for (const [u, v, r, h] of hills[region]) {
    const dx = xx / size - u,
      dz = zz / size - v;
    const radius = Math.sqrt(dx * dx + dz * dz);
    height += h * (1 - smooth(r * 0.21, r, radius));
  }
  if (region === 0) {
    const radius = Math.hypot(x, z);
    return (
      (height * 4.35 +
        1.7 +
        1.05 * Math.cos(0.081 * x + 0.025 * z) +
        0.64 * Math.sin(0.126 * z - 0.051 * x)) *
      smooth(23, 54, radius) *
      (1 - smooth(size - 23, size, radius))
    );
  }
  if (region === 3) height *= 1.6;
  if (region === 5)
    height =
      height * 1.35 + 0.46 * (1 + Math.cos(0.54 * p.x) * Math.cos(0.4 * p.z));
  return (
    height *
    smooth(2.8, 5.9, side) *
    (1 - smooth(size - 3, size + 1, Math.hypot(x, z)))
  );
}
const num = (n: number) => n.toFixed(7);
export const elevationGLSL = `
float elevationAt(int region,vec2 xz){
  float size=float[6](${regions.map((r) => num(r.size)).join(",")})[region];
  float a=float[6](${axes.map(num).join(",")})[region];
  vec2 p=mat2(cos(a),sin(a),-sin(a),cos(a))*xz;
  float h=0.;
  vec2 q=(p+vec2(.87*sin(p.y*.41)+.4*cos(p.x*.62),.75*sin(p.x*.57)))/size;
  ${hills
    .map(
      (list, i) => `if(region==${i}){
    ${list.map(([x, z, r, h]) => `h+=${num(h)}*(1.-smoothstep(${num(0.21 * r)},${num(r)},distance(q,vec2(${num(x)},${num(z)}))));`).join("\n")}
  }`,
    )
    .join("\n")}
  if(region==0) return (h*4.35+1.7+1.05*cos(.081*xz.x+.025*xz.y)+.64*sin(.126*xz.y-.051*xz.x))*smoothstep(23.,54.,length(xz))*(1.-smoothstep(size-23.,size,length(xz)));
  if(region==3)h*=1.6;
  if(region==5)h=h*1.35+.46*(1.+cos(.54*p.x)*cos(.4*p.y));
  return h*smoothstep(2.8,5.9,abs(p.y))*(1.-smoothstep(size-3.,size+1.,length(xz)));
}`;
