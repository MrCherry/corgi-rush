// The aircraft mesh is authored in its own local frame. The transport and
// its wingtip trails use this scale, while the pack stays at gameplay size.
export const transportScale = 3.2;
export const rampDepth = 2.798 * transportScale;
export const rampWidth = 3.282 * transportScale;
export const readyLine = 0.93;
export const firstRow = rampDepth + 1.77;

// Leave a continuous centre aisle for the player. Stagger the pairs so a
// late jumper never has to pass through a dog waiting to use the same lane.
export function boardingSpot(id: number) {
  if (!id) return { x: 0, z: firstRow };
  const row = Math.floor((id - 1) / 4);
  const x =
    [1.73, -3.42, -1.73, 3.42][(id - 1) % 4] + 0.105 * Math.sin(id * 2.7);
  return { x, z: firstRow + 1.1 + row * 3.58 + 0.53 * Math.sin(id * 1.72) };
}
