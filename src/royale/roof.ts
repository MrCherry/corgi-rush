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

export const ceiling = 0.18;

// The two passages and the walkable roof planes are shared with the
// collision model. Vary what hangs from those planes instead of moving them.
export function trade(h: Shelter, index: number) {
  if (h.style === 0)
    return h.loft ? "inn" : index % 9 === 0 ? "chalet" : "farm";
  if (h.style === 1)
    return h.loft || roofVariant(h) === 0 ? "hall" : "workshop";
  return h.loft ? "villa" : "cafe";
}

const sides = [-1, 1];

function towerLayout(
  x: number,
  z: number,
  base: number,
  variant: number,
  hall: boolean,
) {
  const tall = hall || variant % 2 === 0;
  const radius = hall ? 1.247 : tall ? 0.79 : 0.68;
  const top = base + (hall ? 3.516 : tall ? 2.45 : 1.55);
  const rise = hall ? (variant % 2 === 0 ? 2.54 : 1.482) : tall ? 1.84 : 0.894;
  return { x, z, base, variant, hall, tall, radius, top, rise };
}
export type Tower = ReturnType<typeof towerLayout>;

function workshopLayout(
  h: Shelter,
  height: (z: number) => number,
  index: number,
) {
  const half = h.depth / 2,
    width = h.width * 0.542;
  const x = h.width * (index % 2 ? 0.147 : -0.147);
  const z = -half * 0.407;
  const top = Math.max(height(z - 0.837), height(z + 0.837)) + 1.062;
  const kilnX = -Math.sign(x) * (h.width * 0.5 - 1.228);
  const kilns = sides.map((s) => {
    const z = -half * 0.505 + s * 0.78;
    return { z, floor: height(z), chimney: top + 1.164 + s * 0.488 };
  });
  return { x, z, width, top, kilnX, kilns };
}
export type Workshop = ReturnType<typeof workshopLayout>;

// The mesh and collision hulls share this layout. Dimensions and heights
// are in the unrotated building frame, relative to the ground floor.
export function roofLayout(region: number, h: Shelter, index: number) {
  const { width: W, style: kind } = h;
  const role = region === 0 ? trade(h, index) : undefined;
  const shape = roofVariant(h),
    top = h.height + ceiling,
    half = h.depth / 2;
  const height = (z: number) => top + roofFinish(region, h, z);
  const peak = height(0);
  const dormers: { side: number; x: number; bottom: number; width: number }[] =
    [];
  const stacks: { x: number; z: number; y: number; w: number }[] = [];
  let tower: Tower | undefined;
  let workshop: Workshop | undefined;
  const stack = (x: number, z: number, y: number) => {
    stacks.push({ x, z, y, w: kind === 1 ? 0.892 : 0.637 });
  };
  if (region !== 5 && kind !== 1) {
    for (const side of sides) {
      const dormer = (x: number, bottom: number, width: number) => {
        dormers.push({ side, x, bottom, width });
      };
      if (role === "farm") {
        if (side > 0) dormer(0, top + 0.152, 3.713);
      } else if (role === "inn" || role === "villa") {
        const triple = index % 2 === 0;
        for (const j of sides)
          dormer(
            j * W * (triple ? 0.31 : 0.244),
            top + 0.246,
            triple ? 2.119 : 3.219,
          );
        if (triple) dormer(0, top + 0.237, 3.349);
      } else if (shape % 2) {
        for (const j of sides) dormer(j * W * 0.283, top + 0.148, 1.635);
      } else if (side > 0) dormer(0, top + 0.154, Math.min(W * 0.414, 3.54));
    }
    if (role === "inn" || role === "villa") {
      stack((index % 2 ? 1 : -1) * W * 0.374, -0.416, peak + 0.155);
      if (index % 2 === 0) stack(W * 0.379, -0.531, peak - 0.109);
    } else if (role !== "farm" && shape !== 3) {
      stack(
        index % 2 ? W * 0.409 : -W * 0.409,
        -half * 0.287,
        height(-half * 0.287),
      );
    }
  } else if (role === "workshop") {
    workshop = workshopLayout(h, height, index);
  } else if (role === "hall") {
    const x = shape % 2 === 0 ? 0 : (W / 2 - 1.125) * (index % 2 ? 1 : -1);
    tower = towerLayout(x, half - 0.636, height(half - 0.636), shape, true);
    if (shape % 2 === 0)
      for (const s of sides)
        stack(s * (W / 2 - 0.709), -half * 0.79, height(-half * 0.79));
  } else {
    const side = index % 2 ? -1 : 1;
    tower = towerLayout(
      side * (W * 0.5 - 0.51),
      -half * 0.716,
      height(-half * 0.716),
      shape,
      false,
    );
    if (kind === 1 && shape === 2 && region !== 5)
      stack(-side * (W / 2 - 0.478), -half * 0.678, peak + 0.316);
  }
  return {
    role,
    top,
    half,
    height,
    peak,
    dormers,
    stacks,
    tower,
    workshop,
  } as const;
}

export type RoofObstacle = {
  x: number;
  z: number;
  w: number;
  d: number;
  top: number;
};

export function roofObstacles(
  region: number,
  h: Shelter,
  index: number,
): RoofObstacle[] {
  const { tower, workshop, stacks, dormers, half } = roofLayout(
    region,
    h,
    index,
  );
  const parts: RoofObstacle[] = [];
  if (tower) {
    const { x, z, radius, top, hall, rise } = tower;
    // Successively narrower sections keep the shaft solid without turning
    // the entire tower footprint into a column up to the weather finial.
    const section = (w: number, y: number) =>
      parts.push({ x, z, w, d: w, top: top + y });
    section(2 * radius, hall ? 0.55 : region === 5 ? 0.07 : rise * 0.32);
    if (hall) {
      section(1.38, 1.367 + rise * 0.33);
      section(0.42, 1.812 + rise);
    } else if (region === 5) section(0.14, 1.132);
    else section(0.51 * radius, rise + 0.415);
  }
  if (workshop) {
    const { x, z, width, top, kilnX, kilns } = workshop;
    parts.push({ x, z, w: width + 0.125, d: 1.84, top: top + 0.28 });
    for (const { z, chimney } of kilns)
      parts.push({ x: kilnX, z, w: 0.954, d: 0.954, top: chimney + 0.086 });
  }
  for (const { x, z, w, y } of stacks)
    parts.push({ x, z, w, d: w * 0.85, top: y + 1.432 });
  for (const { side, x, width, bottom } of dormers)
    parts.push({
      x: side * x,
      z: side * (half - 0.77),
      w: width,
      d: 1.91,
      top: bottom + 1.23 + width * 0.26,
    });
  return parts;
}
