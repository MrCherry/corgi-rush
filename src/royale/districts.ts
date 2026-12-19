type Street = [number, number, number, number];
const plans: Street[][] = [
  [
    [-122, -84, -0.32, 4],
    [23, -137, 0.28, 3],
    [125, -50, -0.8, 4],
    [-59, -35, 0.43, 3],
    [47, 22, -0.47, 3],
    [-56, 90, 1.07, 4],
    [89, 117, -0.58, 3],
    [-146, 39, 1.3, 2],
    [-15, 157, 0.08, 2],
    [161, 29, 0.17, 1],
    [92, -122, 1.64, 1],
    [2, -69, 2.1, 1],
    [0, 56, 1.63, 1],
  ],
  [
    [-119, 79, 0.92, 4],
    [-50, 134, 0.24, 4],
    [42, 134, -0.27, 4],
    [131, 66, -0.88, 4],
    [-56, 29, 0.67, 3],
    [60, 33, -0.74, 3],
    [9, -88, 0.08, 3],
    [-134, -56, 1.15, 2],
    [114, -78, -1.16, 2],
    [-66, -134, 0.45, 1],
    [66, -134, -0.6, 1],
    [1, 62, 0, 1],
  ],
  [
    [-98, -96, -0.54, 4],
    [5, -131, 0.04, 4],
    [99, -87, 0.69, 4],
    [125, 36, 1.18, 3],
    [-117, 35, 0.86, 3],
    [-41, 77, -0.44, 4],
    [53, 103, 0.72, 3],
    [-35, -43, 0.28, 2],
    [53, -15, 0.6, 2],
    [-31, 151, 0.1, 1],
    [158, -35, 1.4, 1],
    [-156, -37, -1.38, 1],
  ],
  [
    [-115, -76, -0.3, 4],
    [-30, -105, -0.18, 3],
    [67, -116, 0.1, 4],
    [119, -16, 1.37, 3],
    [-87, 45, -0.04, 4],
    [5, 62, -0.09, 4],
    [92, 107, 0.67, 3],
    [-53, 131, 0.2, 2],
    [44, -27, 1.32, 2],
    [-159, 3, 0.48, 1],
    [7, 150, 0.7, 1],
    [-42, -18, 1.58, 1],
  ],
  [
    [-121, -37, 0.89, 3],
    [-54, -119, 0.65, 4],
    [59, -117, -0.24, 4],
    [121, -31, 1.29, 4],
    [113, 67, -1.24, 3],
    [20, 110, 0.12, 4],
    [-94, 98, -0.84, 3],
    [23, -54, -0.54, 2],
    [-58, 13, 1.17, 2],
    [52, 26, -0.32, 1],
    [-16, 157, 0.05, 1],
    [-147, 42, 0.2, 1],
  ],
  [
    [-96, -91, 0.7, 4],
    [101, -93, -0.7, 4],
    [-108, 95, -0.66, 4],
    [102, 99, 0.67, 4],
    [0, -55, 0, 3],
    [-57, 13, 1.57, 3],
    [49, 23, 1.57, 3],
    [0, 139, 0, 2],
    [5, -149, 0, 2],
    [155, 0, 1.57, 1],
    [-152, 0, 1.57, 1],
    [-7, 77, 0, 1],
  ],
];
export const districtNames = [
  [
    "West Ridge",
    "Pine Pass",
    "East Mill",
    "High Farm",
    "Bell Hill",
    "The Pines",
    "South End",
  ],
  [
    "Cape View",
    "The Quay",
    "Lido",
    "East Pier",
    "Salt Market",
    "Marina",
    "Olive Hill",
  ],
  [
    "North Lift",
    "Glacier",
    "Ice Ridge",
    "Ski Lodge",
    "Snowbank",
    "Village",
    "Lantern Hill",
  ],
  [
    "Old Mine",
    "Depot",
    "Copper Bluff",
    "Lookout",
    "Ranch",
    "Main Street",
    "Red Gulch",
  ],
  [
    "West Gate",
    "Tea Hill",
    "Temple",
    "East Gate",
    "Ferry",
    "Pagoda",
    "Orchard",
  ],
  ["Array", "Launch Pad", "Solar Farm", "Labs", "Control", "Hangar", "Habitat"],
];
export function getDistricts(region: number) {
  return plans[region];
}

export function layOutHomes(region: number) {
  return getDistricts(region).flatMap(([x, z, a, count]) =>
    Array.from({ length: count }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const across =
        count === 1
          ? 0
          : (count > 2 ? Math.floor(i / 2) * 25 - 12 : 0) + side * 2.7;
      const along = count === 1 ? 0 : side * (11.8 + 1.72 * Math.sin(x + i));
      return {
        x: x + Math.cos(a) * across + Math.sin(a) * along,
        z: z - Math.sin(a) * across + Math.cos(a) * along,
        yaw: a + (side === 1 ? Math.PI : 0) + 0.084 * Math.sin(z + i),
      };
    }),
  );
}
